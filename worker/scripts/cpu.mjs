// Estimates the CPU time the Workers limit would count for a tick, under Node.
//   node scripts/cpu.mjs record <uid|cron> <db.sqlite>   real network, saves every response to <db>.rec.json
//   node scripts/cpu.mjs replay <uid|cron> <db.sqlite>   replays them (no network) and reports process CPU per run
// <db.sqlite> is a copy of the local D1 file; it is restored before every run so each run redoes the same work.
// Run 1 of a replay is a cold isolate (fresh JIT, empty memory caches); later runs are warm.
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const [mode, who, file] = process.argv.slice(2);
const work = `${file}.work`, recFile = `${file}.rec.json`;
const strip = u => String(u).replace(/key=[^&]+/g, 'key=K'); // keys never go into the recording
const rec = mode === 'replay' ? JSON.parse(readFileSync(recFile, 'utf8')) : {};
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = strip(input instanceof Request ? input.url : input);
  if (mode === 'replay') { const r = rec[url]; if (!r) throw new Error(`not recorded: ${url}`); return new Response(r.body, { status: r.status }); }
  const res = await real(input, init), body = await res.text();
  rec[url] = { status: res.status, body };
  return new Response(body, { status: res.status });
};

let db;
const stmt = (sql) => {
  let args = [];
  const s = { bind: (...a) => { args = a.map(x => x === undefined ? null : x); return s; },
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) };
  return s;
};
const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const env = (globalThis.__wingmanEnv = {});
const app = (await import('../dist/node.mjs')).default;
Object.assign(env, vars, { DB: { prepare: stmt, batch: async list => Promise.all(list.map(s => s.run())) },
  SELF: { fetch: async () => new Response('{"ok":true}') } }); // cron runs measure the cron invocation only

const runs = mode === 'replay' ? Number(process.env.RUNS ?? 4) : 1;
for (let i = 1; i <= runs; i++) {
  copyFileSync(file, work); db?.close(); db = new DatabaseSync(work);
  const req = who === 'cron' ? new Request('http://w/tick', { method: 'POST', headers: { 'x-tick-key': vars.TICK_SECRET } })
    : new Request('http://w/internal/tick', { method: 'POST', headers: { 'x-tick-key': vars.TICK_SECRET }, body: JSON.stringify({ uid: who }) });
  const c0 = process.cpuUsage(), t0 = performance.now();
  const out = await (await app.fetch(req, env)).text();
  const c = process.cpuUsage(c0);
  console.log(`${mode} ${who} run ${i}: cpu ${((c.user + c.system) / 1000).toFixed(1)} ms, wall ${(performance.now() - t0).toFixed(0)} ms -> ${out.slice(0, 70)}`);
}
if (mode === 'record') writeFileSync(recFile, JSON.stringify(rec));
