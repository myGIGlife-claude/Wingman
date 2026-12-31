// Wingman on Cloudflare Workers: the same routes, headers, status codes and JSON as backend/src/app.ts (Fastify),
// plus a cron trigger that replaces Cloud Scheduler's POST /tick.
import { AsyncLocalStorage } from 'node:async_hooks';
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { tick, currentModel, type Ctx } from '../../backend/src/tick.ts';
import { DESTS } from '../../backend/src/plan.ts';
import { encrypt, decrypt, hashToken, newToken } from '../../backend/src/crypto.ts';
import { checkKey } from '../../backend/src/keycheck.ts';
import { fetchFFTargets, FFError } from '../../backend/src/ff.ts';
import { verifyKey, TornError } from './torn.ts';
import { push } from './fcm.ts';
import { layoutKey, shotKey } from './layout.ts';
import { sharedYata, warmShared } from './shared.ts';
import {
  OWNER, getRelease, addTester, addDevice, getSettings, putSettings, setBought, getState, getUser, putUser, userByTokenHash, deleteUser,
  listDueUsers, takeTickLease, tooMany, sweepRateLimits, type UserRec,
} from './store.ts';

const same = (a: unknown, b: string) => {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const SITE = 'https://wingman.mygig.life';
const KEY_BACKOFF_SECS = 600;
// Free plan: 32 Worker invocations per request (the cron itself is one), 50 subrequests per invocation.
const MAX_FANOUT = 30;
const SUBREQ_SOFT = 40, SUBREQ_HARD = 48; // Torn/YATA/FF calls stop at 40 so the pushes at the end still fit

// Per-invocation subrequest budget. Over budget, fetch throws; tick.ts treats that like a network error for the optional parts.
const budget = new AsyncLocalStorage<{ n: number }>();
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const b = budget.getStore();
  if (b) {
    const url = String(input instanceof Request ? input.url : input);
    const cap = /^https:\/\/(fcm|oauth2)\.googleapis\.com\//.test(url) ? SUBREQ_HARD : SUBREQ_SOFT;
    if (b.n >= cap) return Promise.reject(new Error('subrequest budget used up'));
    b.n++;
  }
  return realFetch(input as any, init);
}) as typeof fetch;

const ownerCtx = (env: Env): Ctx => ({ uid: OWNER, key: env.TORN_KEY, ffKey: env.FFSCOUTER_KEY ?? '' });
function userCtx(u: UserRec, env: Env): Ctx | null {
  if (!env.KEY_ENC_SECRET) return null;
  try { return { uid: u.uid, key: decrypt(u.tornKeyEnc, env.KEY_ENC_SECRET), ffKey: u.ffKeyEnc ? decrypt(u.ffKeyEnc, env.KEY_ENC_SECRET) : '' }; } catch { return null; }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
const fail = (status: number, error: string, extra: object = {}) => json({ error, ...extra }, status);
class HttpError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
const STATUS: Record<number, string> = { 400: 'Bad Request', 404: 'Not Found', 500: 'Internal Server Error' };

async function body(req: Request): Promise<any> {
  const text = await req.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'invalid JSON'); }
}

// ---- The tick ----

// Cron: warm the shared data once, then one service-binding call per player so each tick has its own budget.
// More than MAX_FANOUT players: a rotating window, so everyone is ticked within a few minutes.
async function tickAll(env: Env) {
  const now = Math.floor(Date.now() / 1000);
  if (!(await takeTickLease(now, 50))) return { ok: true, note: 'another tick is running' };
  if (now % 3600 < 60) await sweepRateLimits(now).catch(() => {});
  await warmShared(now);
  const uids = [...(env.TORN_KEY ? [OWNER] : []), ...(await listDueUsers(now)).map(u => u.uid)];
  const total = uids.length, start = total > MAX_FANOUT ? (Math.floor(now / 60) * MAX_FANOUT) % total : 0;
  const batch = total > MAX_FANOUT ? [...uids, ...uids].slice(start, start + MAX_FANOUT) : uids;
  const res = { total, done: 0, failed: 0, left: total - batch.length };
  await Promise.all(batch.map(async uid => {
    try {
      const r = await env.SELF.fetch('https://wingman.internal/internal/tick', { method: 'POST', headers: { 'x-tick-key': env.TICK_SECRET, 'content-type': 'application/json' }, body: JSON.stringify({ uid }) });
      const j: any = await r.json().catch(() => ({}));
      if (r.ok && j.ok) res.done++; else res.failed++;
    } catch (e: any) { res.failed++; console.error('tick call failed', uid, e?.message ?? e); }
  }));
  return { ok: true, ...res };
}

// One player's tick, inside its own invocation.
async function tickOne(env: Env, uid: string) {
  let c: Ctx | null;
  let rec: UserRec | undefined;
  if (uid === OWNER) c = env.TORN_KEY ? ownerCtx(env) : null;
  else { rec = await getUser(uid); c = rec && rec.active ? userCtx(rec, env) : null; }
  if (!c) return { ok: false, note: 'no such player' };
  const t0 = Date.now();
  const r = await budget.run({ n: 0 }, () => tick(c!));
  // tick() has already sent the once-a-day warning; stop spending calls on a broken key for 10 minutes (PUT /key clears it).
  if (rec && r.note === 'key problem') await putUser({ uid, backoffUntil: Math.floor(Date.now() / 1000) + KEY_BACKOFF_SECS }).catch(() => {});
  console.log(JSON.stringify({ msg: 'tick', uid, ...r, ms: Date.now() - t0 }));
  return r;
}

// ---- Routes ----

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname, method = req.method, ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };

  if (path === '/health') return json({ ok: true }); // public liveness check (new; reveals nothing)

  if (path === '/tick' || path === '/internal/tick') {
    if (!env.TICK_SECRET || !same(req.headers.get('x-tick-key'), env.TICK_SECRET)) return fail(401, 'unauthorized');
    if (method !== 'POST') return notFound(method, path);
    if (path === '/tick') return json(await tickAll(env));
    const b = await body(req);
    return json(await tickOne(env, String(b.uid ?? '')));
  }

  // Invite-only: closed unless an invite code is configured on the server.
  if (path === '/signup') {
    if (method !== 'POST') return notFound(method, path);
    if (!env.INVITE_CODE || !env.KEY_ENC_SECRET) return fail(403, 'sign-up is closed');
    if (await tooMany(`signup:${ip}`, 10, 3600)) return fail(429, 'too many attempts, try later');
    const b = await body(req);
    if (!same(req.headers.get('x-invite-code'), env.INVITE_CODE)) return fail(403, 'invalid invite code');
    const key = String(b.tornKey ?? '').trim();
    if (!/^[A-Za-z0-9]{16}$/.test(key)) return fail(400, 'enter your 16-character Torn API key');
    let p: { id: number; name: string };
    try { p = await verifyKey(key); } catch (e: any) {
      if (e instanceof TornError) return fail(400, `Torn rejected the key: ${e.message}`);
      return fail(502, 'could not reach Torn, try again');
    }
    if (!Number.isInteger(p.id) || p.id <= 0) return fail(502, 'unexpected reply from Torn');
    const uid = `p${p.id}`, token = newToken(), old = await getUser(uid);
    // Signing up again with the same key replaces the token (lost phone), turns the account back on and clears a key backoff.
    await putUser({ uid, name: p.name, tornKeyEnc: encrypt(key, env.KEY_ENC_SECRET), tokenHash: hashToken(token), keyLast4: key.slice(-4), active: true, hasDevice: old?.hasDevice ?? false, lastTickAt: old?.lastTickAt ?? 0, createdAt: old?.createdAt ?? Math.floor(Date.now() / 1000), backoffUntil: 0 });
    return json({ token, name: p.name });
  }

  // Test-APK list for the website form. Public: plausible address only, honeypot, limited per address.
  if (path === '/testers') {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (method !== 'POST') return withHeaders(notFound(method, path), cors);
    if (await tooMany(`testers:${ip}`, 5, 3600)) return withHeaders(fail(429, 'too many attempts, try later'), cors);
    const b = await body(req), email = String(b.email ?? '').trim().toLowerCase();
    if (b.website) return withHeaders(json({ ok: true }), cors);
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return withHeaders(fail(400, 'enter a valid email address'), cors);
    await addTester(email);
    return withHeaders(json({ ok: true }), cors);
  }

  // Who is asking: the owner's shared secret, or a personal token from /signup.
  const k = req.headers.get('x-wingman-key') ?? '';
  let c: Ctx | null = null;
  if (k && env.APP_SECRET && same(k, env.APP_SECRET) && env.TORN_KEY) c = ownerCtx(env);
  else if (k.length >= 32) { const u = await userByTokenHash(hashToken(k)); c = u && u.active !== false ? userCtx(u, env) : null; }

  // A signed-in player checks their stored key (or a new one); before sign-up it needs the invite code.
  if (path === '/keycheck') {
    if (method !== 'POST') return notFound(method, path);
    const b = await body(req);
    let key = String(b.tornKey ?? '').trim();
    if (c) {
      if (!key) key = c.key;
      if (await tooMany(`keycheck:${c.uid}`, 6, 60)) return fail(429, 'too many checks, wait a minute');
    } else {
      // Counted before the code is compared, in the same bucket as /signup, so the code cannot be guessed here instead.
      if (await tooMany(`signup:${ip}`, 10, 3600)) return fail(429, 'too many attempts, try later');
      if (!env.INVITE_CODE || !same(req.headers.get('x-invite-code'), env.INVITE_CODE)) return fail(403, 'invalid invite code');
    }
    if (!/^[A-Za-z0-9]{16}$/.test(key)) return fail(400, 'enter your 16-character Torn API key');
    return json(await checkKey(key));
  }

  if (!c) return fail(401, 'unauthorized');
  const r = `${method} ${path}`;

  if (r === 'GET /me') {
    const u = c.uid === OWNER ? undefined : await getUser(c.uid);
    return json({ id: c.uid, name: u?.name ?? null, ffKey: !!c.ffKey, keyLast4: u?.keyLast4 ?? null, keyLevel: u?.keyLevel ?? null });
  }

  if (r === 'POST /ffcheck') {
    const b = await body(req), typed = typeof b.ffKey === 'string' ? b.ffKey.trim() : '';
    if (await tooMany(`ffcheck:${c.uid}`, 6, 60)) return fail(429, 'too many checks, wait a minute');
    const key = typed || c.ffKey;
    if (!key) return json({ ok: false, reason: 'none', message: 'No FF Scouter key yet. Register at ffscouter.com, then paste your key here.' });
    try {
      const rows = await fetchFFTargets(key, { maxff: 3, limit: 5 });
      return json(rows.length ? { ok: true, reason: 'ok', message: `The key works and FF Scouter returned data (${rows.length} players).` }
        : { ok: true, reason: 'empty', message: 'The key works, but FF Scouter returned no players right now.' });
    } catch (e: any) {
      if (e instanceof FFError) return json({ ok: false, reason: e.code === 6 ? 'unregistered' : 'error', message: e.code === 6 ? 'FF Scouter does not know this key. Register your key at ffscouter.com first.' : `FF Scouter said: ${e.message}` });
      return json({ ok: false, reason: 'unreachable', message: 'Could not reach FF Scouter. Try again in a minute.' });
    }
  }

  // Replace the stored Torn key: same player, passes the core checks. Clears a key-problem backoff.
  if (r === 'PUT /key') {
    if (c.uid === OWNER) return fail(400, 'the owner key is set on the server');
    const b = await body(req), key = String(b.tornKey ?? '').trim();
    if (!/^[A-Za-z0-9]{16}$/.test(key)) return fail(400, 'enter your 16-character Torn API key');
    const report = await checkKey(key);
    if (!report.ok || !report.player) return fail(400, 'Torn rejected the key or it cannot read what Wingman needs', { report });
    if (`p${report.player.id}` !== c.uid) return fail(400, 'that key belongs to a different player', { report });
    await putUser({ uid: c.uid, tornKeyEnc: encrypt(key, env.KEY_ENC_SECRET), keyLast4: key.slice(-4), keyLevel: report.level, active: true, backoffUntil: 0 });
    return json({ ok: true, report });
  }
  if (r === 'DELETE /account') {
    if (c.uid === OWNER) return fail(400, 'the server owner cannot be deleted here');
    for (;;) { // their screenshots first, 1000 at a time
      const l = await env.RELEASES.list({ prefix: `shots/${c.uid}/` });
      if (!l.objects.length) break;
      await env.RELEASES.delete(l.objects.map(o => o.key));
    }
    await deleteUser(c.uid);
    return json({ ok: true });
  }
  if (r === 'PUT /account') {
    const b = await body(req);
    if (c.uid === OWNER) return fail(400, 'the owner uses the server FF Scouter key');
    if (typeof b.ffKey !== 'string' || b.ffKey.length > 100) return fail(400, 'ffKey must be a string');
    await putUser({ uid: c.uid, ffKeyEnc: b.ffKey.trim() ? encrypt(b.ffKey.trim(), env.KEY_ENC_SECRET) : '' });
    return json({ ok: true });
  }

  // App updates, for signed-in players only. /update says what is newest; /update/apk streams it from the private bucket.
  if (r === 'GET /update') {
    const rel = await getRelease();
    return json(rel ? { code: rel.code, name: rel.name, size: rel.size, sha: rel.sha, notes: rel.notes } : {});
  }
  if (r === 'GET /update/apk') {
    const rel = await getRelease();
    if (!rel) return fail(404, 'no release published');
    const obj = await env.RELEASES.get(rel.object);
    if (!obj) return fail(404, 'no release published');
    return new Response(obj.body, { headers: { 'content-type': 'application/vnd.android.package-archive', 'content-length': String(rel.size), 'x-sha256': rel.sha, 'cache-control': 'private, no-store' } });
  }

  // How a Torn page is laid out, with all text blanked out on the phone. Kept per page and screen width, never per player.
  if (r === 'POST /layout') {
    if (await tooMany(`layout:${c.uid}`, 60, 3600)) return fail(429, 'too many layouts, try later');
    const text = await req.text(), key = layoutKey(text);
    if (!key) return fail(400, 'invalid layout');
    await env.RELEASES.put(key, text, { httpMetadata: { contentType: 'application/json' } });
    return json({ ok: true });
  }

  // Developer mode: a screenshot of the page the player has open. Private bucket, removed with the account.
  if (r === 'POST /shot') {
    if (Number(req.headers.get('content-length') ?? 0) > 8_000_000) return fail(413, 'too large');
    if (await tooMany(`shot:${c.uid}`, 300, 3600)) return fail(429, 'too many screenshots, try later');
    const pic = new Uint8Array(await req.arrayBuffer()), key = shotKey(c.uid, url.searchParams, pic, Date.now());
    if (!key) return fail(400, 'invalid screenshot');
    await env.RELEASES.put(key, pic, { httpMetadata: { contentType: 'image/jpeg' } });
    return json({ ok: true });
  }

  if (r === 'POST /register') {
    const b = await body(req), token = b?.fcmToken;
    // FCM registration tokens are long strings of URL-safe characters and colons.
    if (typeof token !== 'string' || token.length < 32 || token.length > 4096 || !/^[A-Za-z0-9_:\-]+$/.test(token)) return fail(400, 'invalid fcmToken');
    const platform = String(b.platform ?? 'android').slice(0, 20);
    await addDevice(c.uid, token, platform);
    return json({ ok: true });
  }
  if (r === 'GET /state') return json(await currentModel(c, url.searchParams.get('fresh') === '1'));
  if (r === 'GET /settings') return json(await getSettings(c.uid));
  if (r === 'PUT /settings') { const b = await body(req); await putSettings(c.uid, b); return json(await getSettings(c.uid)); }
  if (r === 'POST /bought') { await setBought(c.uid, true); return json({ ok: true }); }
  if (r === 'POST /unbought') { await setBought(c.uid, false); return json({ ok: true }); }
  if (r === 'POST /test') {
    if (await tooMany(`test:${c.uid}`, 1, 30)) return fail(429, 'wait 30 seconds between test notifications');
    const st = await getState(c.uid);
    await push(c.uid, st.model, [{ text: 'Wingman test notification', url: null }]);
    return json({ ok: true });
  }
  if (r === 'GET /items') {
    const dest = url.searchParams.get('dest') ?? '';
    if (!DESTS.some(d => d.id === dest)) return json([]);
    const y = (await sharedYata(Math.floor(Date.now() / 1000), 120))?.stocks?.[dest]?.stocks ?? [];
    return json(y.map((s: any) => ({ name: s.name, cost: s.cost, qty: s.quantity })));
  }
  return notFound(method, path);
}

const notFound = (method: string, path: string) => json({ message: `Route ${method}:${path} not found`, error: 'Not Found', statusCode: 404 }, 404);
function withHeaders(res: Response, h: Record<string, string>) { for (const [k, v] of Object.entries(h)) res.headers.set(k, v); return res; }

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    try { return await route(req, env, url); } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error('request failed', req.method, url.pathname, e?.stack ?? e);
      return json({ statusCode: status, error: STATUS[status] ?? 'Error', message: status === 500 ? 'Internal Server Error' : e.message }, status);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(tickAll(env).then(r => console.log(JSON.stringify({ msg: 'cron', ...r }))));
  },
} satisfies ExportedHandler<Env>;
