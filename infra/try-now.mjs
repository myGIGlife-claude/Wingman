// Prints the app's settings file with a made-up state for infra/try-app.sh. Times in the facts are seconds from now; the server address is dead on purpose.
const [, , ago, facts] = process.argv, t = Math.floor(Date.now() / 1000), f = JSON.parse(facts);
for (const k of ['flyOkUntil', 'ocReadyAt', 'leaveBy', 'hospitalUntil', 'landAt', 'landedAt']) if (f[k]) f[k] += t;
const all = { target: 'Japan', where: 'Japan', item: 'Counterfeit Manga', flySecs: 9450, stock: { qty: 3229, cost: 22955, seen: t - 240 },
  energy: { cur: 102, max: 150, fullAt: t + 5760 }, nerve: { cur: 31, max: 60, fullAt: t + 8700 }, life: { cur: 5125, max: 5125, fullAt: null },
  cooldowns: { drug: t + 9660, booster: null, medical: null }, npc: { state: 'set', at: t + 12840 }, ...f };
const foe = (id, name, level, ff, bs, until = null) => ({ id, name, level, state: until ? 'Hospital' : 'Okay', until, lastAction: t - 3600 * id, ff, bs });
const targets = { total: 3, source: 'ff', matches: [foe(5, 'Sample_Player_5', 31, 1.42, '1.2m'), foe(9, 'A_Very_Long_Name', 100, 2.31, '12.5m'), foe(30, 'Sam', 54, 2.95, null)], hosp: [foe(7, 'Sample_Player_7', 40, 1.8, '3.1m', t + 900), foe(8, 'Sample_Player_8', 22, null, null, t + 5400)] };
const inbox = [{ t: 'Fly to Japan now: 1h 14m to spare before your OC', u: 'https://www.torn.com/page.php?sid=travel', at: t - 240 }, { t: 'Energy is full', u: 'https://www.torn.com/gym.php', at: t - 1900 }, { t: 'Sample_Player_9 mugged you', u: '', at: t - 200000 }];
const prefs = { targets: JSON.stringify(targets), inbox: JSON.stringify(inbox), secret: 'try', url: 'http://127.0.0.1:9', layouts: '0', model_at: String(t - ago * 60), model: JSON.stringify({ phase: all.phase, title: '', primary: { label: '', url: null }, facts: all }) };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
console.log(`<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n${Object.entries(prefs).map(([k, v]) => `<string name="${k}">${esc(v)}</string>`).join('\n')}\n</map>`);
