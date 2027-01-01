// Prints the app's settings file with a made-up state for infra/try-app.sh. Times in the facts are seconds from now; the server address is dead on purpose.
const [, , ago, facts] = process.argv, t = Math.floor(Date.now() / 1000), f = JSON.parse(facts);
for (const k of ['flyOkUntil', 'ocReadyAt', 'leaveBy', 'hospitalUntil', 'landAt', 'landedAt']) if (f[k]) f[k] += t;
const all = { target: 'Japan', where: 'Japan', item: 'Counterfeit Manga', flySecs: 9450, stock: { qty: 3229, cost: 22955, seen: t - 240 },
  energy: { cur: 102, max: 150, fullAt: t + 5760 }, nerve: { cur: 31, max: 60, fullAt: t + 8700 }, life: { cur: 5125, max: 5125, fullAt: null },
  cooldowns: { drug: t + 9660, booster: null, medical: null }, npc: { state: 'set', at: t + 12840 }, ...f };
const prefs = { secret: 'try', url: 'http://127.0.0.1:9', layouts: '0', model_at: String(t - ago * 60), model: JSON.stringify({ phase: all.phase, title: '', primary: { label: '', url: null }, facts: all }) };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
console.log(`<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n${Object.entries(prefs).map(([k, v]) => `<string name="${k}">${esc(v)}</string>`).join('\n')}\n</map>`);
