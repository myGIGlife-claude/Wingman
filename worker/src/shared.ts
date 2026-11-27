// D1 version of backend/src/shared.ts: same exports. Data that is the same for every player is fetched once and kept in
// the `shared` table, with a per-isolate memory copy. Unlike the Cloud Run version there is no background refresh: a
// Worker may not finish work for one request inside another, so a stale value is refreshed inline (the cron warms
// everything first, so player ticks normally only read).
import { env } from 'cloudflare:workers';
import { fetchYata, type YataSnapshot } from '../../backend/src/yata.ts';
import { observe, type Hist } from '../../backend/src/restock.ts';
import { fetchLoot, type LootFact } from '../../backend/src/loot.ts';
import { get } from './torn.ts';
import { parsePrices } from '../../backend/src/more.ts';

const API = 'https://api.torn.com';
const nowSecs = () => Math.floor(Date.now() / 1000);

interface Row<T> { val: T; at: number; json: string }
const mem = new Map<string, Row<any>>();
const failedAt = new Map<string, number>();

async function read<T>(k: string): Promise<Row<T> | undefined> {
  const r = await env.DB.prepare('SELECT json, at FROM shared WHERE k = ?').bind(k).first<{ json: string; at: number }>();
  if (!r) return undefined;
  const row = { val: JSON.parse(r.json) as T, at: r.at, json: r.json };
  mem.set(k, row);
  return row;
}
// Skips the write when nothing changed (D1 free writes are the scarce resource).
async function write<T>(k: string, val: T, at: number) {
  const json = JSON.stringify(val), old = mem.get(k);
  mem.set(k, { val, at, json });
  if (old?.json === json) return;
  await env.DB.prepare('INSERT INTO shared (k, json, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET json = excluded.json, at = excluded.at').bind(k, json, at).run()
    .catch((e: any) => console.error(`shared ${k} save failed`, e?.message));
}

// Memory, then D1, then the source. A failed fetch keeps the last copy and waits a minute before trying again.
function cached<T>(k: string, ttl: number, load: (now: number) => Promise<T>) {
  return async (now: number, maxAge = ttl): Promise<T | null> => {
    let row = mem.get(k) as Row<T> | undefined;
    if (row && now - row.at < maxAge) return row.val;
    row = (await read<T>(k).catch(() => undefined)) ?? row;
    if (row && now - row.at < maxAge) return row.val;
    if (now - (failedAt.get(k) ?? 0) < 60) return row?.val ?? null;
    try { const val = await load(now); await write(k, val, now); return val; }
    catch (e: any) { failedAt.set(k, now); console.warn(`shared ${k} refresh failed`, e?.message ?? e); return row?.val ?? null; }
  };
}

// ---- Restock history: learned from each new YATA copy ----
async function loadHist(): Promise<Record<string, Hist>> {
  const m = mem.get('hist');
  if (m && nowSecs() - (m as any).readAt < 60) return m.val;
  const row = (await read<Record<string, Hist>>('hist').catch(() => undefined)) ?? m ?? { val: {}, at: 0, json: '{}' };
  mem.set('hist', { ...row, readAt: nowSecs() } as any);
  return row.val;
}
async function learn(y: YataSnapshot) {
  const hist = { ...(await loadHist()) };
  for (const [cc, c] of Object.entries(y.stocks)) {
    for (const it of c.stocks ?? []) { const k = `${cc}:${String(it.name).toLowerCase()}`; hist[k] = observe(hist[k], it.quantity, c.update); }
  }
  await write('hist', hist, y.fetchedAt);
  (mem.get('hist') as any).readAt = nowSecs();
}

export const sharedYata = cached<YataSnapshot>('yata', 55, async now => { const y = await fetchYata(now); await learn(y); return y; });
export const sharedHist = async (): Promise<Record<string, Hist>> => loadHist().catch(() => ({}));
// Older versions kept restock history per player; the first one seen seeds the shared copy.
export async function seedHistFrom(old: Record<string, Hist> | undefined) {
  if (!old || Object.keys(await sharedHist()).length) return;
  await write('hist', old, nowSecs());
}

export const sharedLoot = cached<LootFact | null>('loot', 60, () => fetchLoot());
const torn = (path: string) => () => {
  if (!env.TORN_KEY) throw new Error('TORN_KEY not set');
  return get(`${API}${path}${path.includes('?') ? '&' : '?'}comment=Wingman&key=${env.TORN_KEY}`);
};
export const sharedGyms = cached('gyms', 86400, torn('/torn/?selections=gyms'));
export const sharedCalendar = cached('calendar', 21600, torn('/v2/torn/calendar'));
export const sharedBounties = cached('bounties', 300, torn('/v2/torn/bounties?limit=100'));

// Stock prices every 30 minutes, with a week of history for the dip alert.
export async function getStockHist(): Promise<Record<string, [number, number][]>> {
  return (mem.get('stockhist')?.val ?? (await read<Record<string, [number, number][]>>('stockhist').catch(() => undefined))?.val) ?? {};
}
export const sharedStocks = cached('stocks', 1800, async now => {
  const j = await torn('/torn/?selections=stocks')();
  const h = { ...(await getStockHist()) };
  for (const [id, p] of Object.entries(parsePrices(j))) h[id] = [...(h[id] ?? []), [now, p.price] as [number, number]].slice(-336);
  await write('stockhist', h, now);
  return j;
});

// Called by the cron before it fans out, so player ticks find everything fresh.
export async function warmShared(now: number) {
  await Promise.allSettled([sharedYata(now), sharedLoot(now), sharedGyms(now), sharedCalendar(now), sharedBounties(now), sharedStocks(now)]);
}
