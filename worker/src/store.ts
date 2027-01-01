// Everything kept in D1.
import { env } from 'cloudflare:workers';
import { ALERT_DEFAULTS, sanitizeSettings, SETTING_DEFAULTS, type Settings } from '../../backend/src/settings.ts';

const db = () => env.DB;
const first = <T = any>(sql: string, ...b: unknown[]) => db().prepare(sql).bind(...b).first<T>();
const run = (sql: string, ...b: unknown[]) => db().prepare(sql).bind(...b).run();
const parse = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : undefined);

export const OWNER = 'owner';
export const MAX_DEVICES = 5;

export async function getSettings(uid: string): Promise<Settings> {
  const saved = sanitizeSettings(parse((await first('SELECT json FROM settings WHERE uid = ?', uid))?.json));
  return { ...SETTING_DEFAULTS, ...saved, alerts: { ...ALERT_DEFAULTS, ...saved.alerts } };
}
// Nested merge: a partial alerts object only changes the switches it names.
export async function putSettings(uid: string, s: unknown) {
  const old = sanitizeSettings(parse((await first('SELECT json FROM settings WHERE uid = ?', uid))?.json)), add = sanitizeSettings(s);
  const next = { ...old, ...add, ...(old.alerts || add.alerts ? { alerts: { ...old.alerts, ...add.alerts } } : {}) };
  await run('INSERT INTO settings (uid, json) VALUES (?, ?) ON CONFLICT(uid) DO UPDATE SET json = excluded.json', uid, JSON.stringify(next));
}
export const getState = async (uid: string): Promise<any> => parse((await first('SELECT json FROM state WHERE uid = ?', uid))?.json) ?? {};
// YATA stock and restock history are shared (see shared.ts); never store them per user.
export const saveState = async (uid: string, s: any) => {
  const { yata, hist, ...rest } = s;
  // Only for an account that still exists: a tick that was running while the player deleted it must not bring the data back.
  await run(`INSERT INTO state (uid, json) SELECT ?1, ?2 WHERE ?1 = '${OWNER}' OR EXISTS (SELECT 1 FROM users WHERE uid = ?1)
    ON CONFLICT(uid) DO UPDATE SET json = excluded.json`, uid, JSON.stringify(rest));
};
// One statement, so a BOUGHT tap during a tick is never lost to a read-modify-write.
export const setBought = async (uid: string, bought: boolean) => {
  await run(`INSERT INTO state (uid, json) VALUES (?1, json_object('bought', json(?2)))
    ON CONFLICT(uid) DO UPDATE SET json = json_set(json, '$.bought', json(?2))`, uid, String(bought));
};

// Keeps the newest MAX_DEVICES tokens per player. A phone belongs to whoever signed in on it last, so it leaves any other account.
export async function addDevice(uid: string, token: string, platform: string) {
  const stmts = [
    db().prepare('UPDATE users SET has_device = EXISTS (SELECT 1 FROM devices d WHERE d.uid = users.uid AND d.token <> ?1) WHERE uid IN (SELECT uid FROM devices WHERE token = ?1 AND uid <> ?2)').bind(token, uid),
    db().prepare('DELETE FROM devices WHERE token = ? AND uid <> ?').bind(token, uid),
    db().prepare('INSERT INTO devices (uid, token, platform, seen) VALUES (?, ?, ?, ?) ON CONFLICT(uid, token) DO UPDATE SET platform = excluded.platform, seen = excluded.seen').bind(uid, token, platform, Date.now()),
    db().prepare('DELETE FROM devices WHERE uid = ?1 AND token NOT IN (SELECT token FROM devices WHERE uid = ?1 ORDER BY seen DESC LIMIT ?2)').bind(uid, MAX_DEVICES),
  ];
  if (uid !== OWNER) stmts.push(db().prepare('UPDATE users SET has_device = 1 WHERE uid = ? AND has_device = 0').bind(uid));
  await db().batch(stmts);
}
export async function listDevices(uid: string): Promise<string[]> {
  return (await db().prepare('SELECT token FROM devices WHERE uid = ?').bind(uid).all<{ token: string }>()).results.map(r => r.token);
}
// A player whose last token died stops being ticked until the app registers again.
export async function removeDevice(uid: string, token: string) {
  await db().batch([
    db().prepare('DELETE FROM devices WHERE uid = ? AND token = ?').bind(uid, token),
    db().prepare('UPDATE users SET has_device = EXISTS (SELECT 1 FROM devices WHERE uid = ?1) WHERE uid = ?1').bind(uid),
  ]);
}

// ---- Accounts (everyone except the owner) ----
export interface UserRec { uid: string; name: string; tornKeyEnc: string; ffKeyEnc?: string; tokenHash: string; keyLast4?: string; keyLevel?: string; active: boolean; hasDevice: boolean; lastTickAt: number; createdAt: number; backoffUntil?: number }
const COLS: Record<string, string> = { name: 'name', tornKeyEnc: 'torn_key_enc', ffKeyEnc: 'ff_key_enc', tokenHash: 'token_hash', keyLast4: 'key_last4', keyLevel: 'key_level', active: 'active', hasDevice: 'has_device', lastTickAt: 'last_tick_at', createdAt: 'created_at', backoffUntil: 'backoff_until' };
const fromRow = (r: any): UserRec | undefined => r ? {
  uid: r.uid, name: r.name, tornKeyEnc: r.torn_key_enc, ffKeyEnc: r.ff_key_enc || undefined, tokenHash: r.token_hash, keyLast4: r.key_last4 ?? undefined, keyLevel: r.key_level ?? undefined,
  active: !!r.active, hasDevice: !!r.has_device, lastTickAt: r.last_tick_at, createdAt: r.created_at, backoffUntil: r.backoff_until,
} : undefined;

export const getUser = async (uid: string) => fromRow(await first('SELECT * FROM users WHERE uid = ?', uid));
// Writes only the fields given.
export async function putUser(u: Partial<UserRec> & { uid: string }) {
  const keys = Object.keys(u).filter(k => k in COLS && (u as any)[k] !== undefined);
  const val = (k: string) => { const v = (u as any)[k]; return typeof v === 'boolean' ? Number(v) : v; };
  const cols = keys.map(k => COLS[k]);
  const sql = `INSERT INTO users (uid${cols.map(c => `, ${c}`).join('')}) VALUES (?${cols.map(() => ', ?').join('')})`
    + (cols.length ? ` ON CONFLICT(uid) DO UPDATE SET ${cols.map(c => `${c} = excluded.${c}`).join(', ')}` : ' ON CONFLICT(uid) DO NOTHING');
  await run(sql, u.uid, ...keys.map(val));
}
// An update only, so it cannot bring back an account deleted during the tick.
export const setBackoff = (uid: string, until: number) => run('UPDATE users SET backoff_until = ? WHERE uid = ?', until, uid);
export const userByTokenHash = async (hash: string) => fromRow(await first('SELECT * FROM users WHERE token_hash = ? LIMIT 1', hash));
// Only players the cron should tick: active, with a phone, not backing off after a key problem.
export async function listDueUsers(now: number): Promise<UserRec[]> {
  return (await db().prepare('SELECT * FROM users WHERE active = 1 AND has_device = 1 AND backoff_until <= ? ORDER BY uid').bind(now).all()).results.map(r => fromRow(r)!);
}
export async function deleteUser(uid: string) {
  await db().batch(['users', 'settings', 'state', 'devices'].map(t => db().prepare(`DELETE FROM ${t} WHERE uid = ?`).bind(uid)));
}

// One tick per minute: the lease runs out on its own, so nothing has to release it (saves a write a minute).
export async function takeTickLease(now: number, secs: number): Promise<boolean> {
  const r = await run(`INSERT INTO shared (k, json, at) VALUES ('tickLease', '{}', ?1) ON CONFLICT(k) DO UPDATE SET at = excluded.at WHERE shared.at <= ?2`, now + secs, now);
  return r.meta.changes === 1;
}

export const addTester = async (email: string) => { await run('INSERT INTO testers (email, at) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET at = excluded.at', email, Math.floor(Date.now() / 1000)); };

// The newest app build, written by the release step (see README); the APK sits in the private R2 bucket.
export interface Release { code: number; name: string; size: number; sha: string; object: string; bucket?: string; notes: string }
export const getRelease = async (): Promise<Release | undefined> => parse((await first(`SELECT json FROM shared WHERE k = 'release'`))?.json);

// Fixed-window counter shared by every isolate. True when this attempt is over the limit.
export async function tooMany(key: string, limit: number, windowSecs: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const r = await first<{ n: number }>(`INSERT INTO ratelimit (k, n, reset) VALUES (?1, 1, ?2 + ?3)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN reset <= ?2 THEN 1 ELSE n + 1 END, reset = CASE WHEN reset <= ?2 THEN ?2 + ?3 ELSE reset END
    RETURNING n`, key, now, windowSecs);
  return (r?.n ?? 0) > limit;
}
export const sweepRateLimits = async (now: number) => { await run('DELETE FROM ratelimit WHERE reset <= ?', now); };
