import { rowFor } from './ffestimate.ts';

// Attack list: offline players that are not too strong and can be attacked right now.
// Other players' battle stats are private, so "not too strong" means level at most yours plus a margin you choose.
export interface Target { id: number; name: string; level: number; state: string; until: number | null; lastAction: number; ff?: number | null; bs?: string | null }

// Keep only the fields we use when saving the raw list.
export function compact(list: any[]): Target[] {
  return list.map(x => ({
    id: x.id, name: String(x.name ?? ''), level: Number(x.level ?? 0), state: String(x.status?.state ?? ''),
    until: x.status?.until > 0 ? x.status.until : null, lastAction: Number(x.last_action?.timestamp ?? 0),
  }));
}

type Limits = { myLevel: number; maxAbove: number; minOfflineSecs: number; now: number; useFF?: boolean };
const fits = (t: Target, o: Limits) =>
  (o.useFF || t.level <= o.myLevel + o.maxAbove) && // FF Scouter already judged difficulty, so level is not used
  t.lastAction > 0 && o.now - t.lastAction >= o.minOfflineSecs;

// Players who match but are in hospital, the first one out on top.
export const inHospital = (list: Target[], o: Limits): Target[] =>
  list.filter(t => t.state === 'Hospital' && t.until != null && t.until > o.now && fits(t, o)).sort((a, b) => a.until! - b.until!).slice(0, 20);

export function pickTargets(list: Target[], o: { myLevel: number; maxAbove: number; minOfflineSecs: number; now: number; limit: number; useFF?: boolean }): { matches: Target[]; total: number } {
  const ok = list.filter(t => t.state === 'Okay' && fits(t, o)); // hospital, jail, travel and federal players are left out
  // With difficulty data, easiest first; otherwise most recently active first.
  const hasFF = ok.some(t => t.ff != null);
  ok.sort((a, b) => hasFF ? (a.ff ?? 99) - (b.ff ?? 99) || b.lastAction - a.lastAction : b.lastAction - a.lastAction);
  return { matches: ok.slice(0, o.limit), total: ok.length };
}

// What the widget gets: the best matches, how many matched, where they came from, and any problem with the source.
// hosp is only in GET /state: in the tick's model it would change all the time and send a push each minute.
export interface TargetsView { matches: Target[]; hosp?: Target[]; total: number; source: 'list' | 'ff'; error?: string }

export function targetsView(cfg: any, st: any, level: number, now: number, ffKey: string, withHosp = false): TargetsView | undefined {
  const o = { myLevel: level, maxAbove: cfg.targetMaxLevelAbove, minOfflineSecs: cfg.targetMinOfflineMin * 60, now, limit: 40 };
  const view = (list: Target[], lim: typeof o & { useFF?: boolean }) => ({ ...pickTargets(list, lim), ...(withHosp ? { hosp: inHospital(list, lim) } : {}) });
  if (cfg.ffEnabled && ffKey && st.ff) return { ...view(st.ff.list, { ...o, useFF: true }), source: 'ff', ...(st.ff.error ? { error: st.ff.error } : {}) };
  if (cfg.ffEnabled && !ffKey) return { matches: [], total: 0, source: 'ff', error: 'FF Scouter key is not set up on the server' };
  // Without FF Scouter, rows get the fair fight you last got against that player and a floor for their stats (see ffestimate.ts).
  const mine: number | null = st.ffSeen?.mine ?? null;
  return st.targets ? { ...view(st.targets.list.map((x: any) => ({ ...x, ...rowFor(st.ffSeen?.byId?.[x.id], mine) })), o), source: 'list' } : undefined;
}
