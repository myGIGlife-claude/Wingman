// FCM HTTP v1 for Workers (firebase-admin does not run here).
import { env } from 'cloudflare:workers';
import { listDevices, removeDevice } from './store.ts';
import { signJwt } from './jwt.ts';
import type { Widget } from '../../backend/src/model.ts';

let token: { value: string; exp: number } | null = null; // per-isolate copy; the D1 copy lets other isolates skip minting

async function accessToken(sa: any): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (token && token.exp - 60 > now) return token.value;
  const row = await env.DB.prepare(`SELECT json FROM shared WHERE k = 'fcmToken'`).first<{ json: string }>().catch(() => null);
  const saved = row ? JSON.parse(row.json) : null;
  if (saved?.exp - 60 > now) return (token = saved).value;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signJwt(sa, 'https://www.googleapis.com/auth/firebase.messaging', now) }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`fcm token mint failed: ${r.status} ${j.error ?? ''}`);
  token = { value: j.access_token, exp: now + Number(j.expires_in ?? 3600) };
  await env.DB.prepare(`INSERT INTO shared (k, json, at) VALUES ('fcmToken', ?, ?) ON CONFLICT(k) DO UPDATE SET json = excluded.json, at = excluded.at`)
    .bind(JSON.stringify(token), now).run().catch(() => {});
  return token.value;
}

// Sends the widget model as a high-priority data message; alerts go as their own data messages.
// Reports what reached none of the player's phones, so the caller can try that again. Throws when nothing could be delivered.
export async function push<A extends { text: string; url: string | null }>(uid: string, model: Widget | undefined, alerts: A[]): Promise<{ model: boolean; unsent: A[] }> {
  const tokens = await listDevices(uid);
  const msgs = tokens.flatMap(t => {
    const base = { token: t, android: { priority: 'high' as const } };
    const list: { part: A | 'model'; message: any }[] = model ? [{ part: 'model', message: { ...base, data: { model: JSON.stringify(model) } } }] : [];
    for (const a of alerts) list.push({ part: a, message: { ...base, data: { alert: a.text, url: a.url ?? '' } } });
    return list;
  });
  if (!msgs.length) return { model: true, unsent: [] };
  if (!env.FCM_SERVICE_ACCOUNT) { console.log('push skipped: FCM_SERVICE_ACCOUNT not set', uid, msgs.length, 'messages'); return { model: true, unsent: [] }; }
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const bearer = await accessToken(sa);
  // FCM_VALIDATE_ONLY (a plain var, for local tests) makes FCM check each message without delivering it.
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let failed = 0;
  const arrived = new Set<A | 'model'>(), missed = new Set<A | 'model'>();
  await Promise.all(msgs.map(async ({ part, message: m }) => {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: m, ...(env.FCM_VALIDATE_ONLY ? { validate_only: true } : {}) }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (r?.ok) { arrived.add(part); return; }
    const e: any = ((await r?.json().catch(() => null)) as any)?.error;
    const code = e?.details?.find((d: any) => d?.errorCode)?.errorCode ?? e?.status;
    console.error('fcm send failed', r?.status ?? 'network', code, e?.message);
    if (code === 'UNREGISTERED' || code === 'NOT_FOUND') await removeDevice(uid, m.token).catch(() => {});
    else { failed++; missed.add(part); }
  }));
  if (failed === msgs.length) throw new Error('all pushes failed');
  const lost = (x: A | 'model') => missed.has(x) && !arrived.has(x);
  return { model: !lost('model'), unsent: alerts.filter(lost) };
}
