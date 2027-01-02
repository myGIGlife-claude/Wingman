// Run: node --test userscript/wingman-health.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-health.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { short, gymPlan, gymWords, pointsAt, lossAt, rehabPlan, nextDecay, waitUntil, xanaxLeft, lossFrom, perksFrom, medPlan, medWords, span, odPlans } = mod.exports;

test('the script never presses anything and holds the key text once', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/);
  assert.equal(source.split('PDA-APIKEY').length, 2);
});

const stats = (strength, defense, speed, dexterity) => ({ strength, defense, speed, dexterity });

test('two-stat gym: the pair must stay 25% above the other two', () => {
  const p = gymPlan(stats(100, 400, 100, 100), 'balboas', '');
  assert.equal(p.strength.room, 200);
  assert.equal(p.defense.need, 0);
  assert.equal(p.defense.room, Infinity);
  assert.equal(gymPlan(stats(200, 100, 200, 100), 'balboas', '').defense.need, 300);
});

test('one-stat gym: compared with the highest other stat', () => {
  const p = gymPlan(stats(80, 90, 40, 20), '', 'isoyamas');
  assert.equal(p.defense.need, 10);
  assert.equal(p.strength.room, -8);
  assert.equal(p.dexterity.room, 52);
});

test('both gyms: the tighter limit wins, and a stat can need more and have a limit', () => {
  const p = gymPlan(stats(100, 120, 60, 10), 'frontline', 'isoyamas'); // Str + Spd 160 against Def + Dex 130
  assert.equal(p.defense.need, 5);
  assert.equal(p.defense.room, -2);
  assert.equal(p.dexterity.roomFor, 'Frontline Fitness');
  assert.equal(p.speed.room, 36);
});

test('gym words', () => {
  const say = (p, stat = 1e6) => gymWords({ need: 0, needFor: 'A', room: Infinity, roomFor: 'B', ...p }, stat);
  assert.deepEqual(say({}), { mark: 'easy', text: 'Train freely' });
  assert.deepEqual(say({ room: 1500000 }), { mark: 'easy', text: 'Stop after 1.5m more to keep B' });
  assert.equal(say({ room: 10000 }).mark, 'fair');
  assert.deepEqual(say({ room: -2500 }), { mark: 'no', text: "Don't train: already 2.5k too high for B" });
  assert.deepEqual(say({ need: 10, room: 50000 }), { mark: 'need', text: 'Train 10 more for A, stop after 50k more to keep B' });
  assert.equal(short(1234567890), '1.23b');
});

test('addiction estimates', () => {
  assert.equal(Math.round(lossAt(pointsAt(8)) * 1000), 8000);
  assert.equal(lossAt(100), 0);
  assert.deepEqual(rehabPlan(4, 4, 0).count <= 1, true);
  assert.equal(rehabPlan(8, 4, 0).count, 1);           // 279 to 200 points, 87 a rehab
  assert.equal(rehabPlan(8, 4, 1000).count, 5);        // 79 points at about 16 a rehab
  assert.equal(xanaxLeft(0, 8, 0), 3);
  assert.equal(xanaxLeft(0, 8, 50), 7);
  assert.equal(xanaxLeft(9, 8, 50), 0);
});

test('decay is at 03:30 Torn time', () => {
  const day = 86400 * 20000;
  assert.equal(nextDecay(day), day + 12600);
  assert.equal(nextDecay(day + 12600), day + 86400 + 12600);
  assert.equal(waitUntil(8, 4, day), day + 12600 + 3 * 86400); // 79 points, 4 decays
  assert.equal(waitUntil(3, 4, day), day);
});

test('what Torn says about addiction and perks', () => {
  assert.equal(lossFrom([{ title: 'Minor Drug Addiction', description: 'Your battle stats in combat are slightly reduced (-2%)' }]), 2);
  assert.equal(lossFrom([{ title: 'Education', description: null }]), 0);
  assert.equal(lossFrom(undefined), null);
  assert.deepEqual(perksFrom({ faction: ['+ 24 hours maximum booster cooldown', '+ 30% drug addiction mitigation and side effects reduction', '+ 50% drug addiction gain reduction'], merit: ['+ 8% addiction mitigation'] }), { cut: 50, effect: 0, room: 360 });
  assert.deepEqual(perksFrom({ faction: ['+ 2 hours maximum medical cooldown', '+ 20% medical item effectiveness'] }), { cut: 0, effect: 20, room: 480 });
});

test('med plan: least cooldown that gets you out, within the limit', () => {
  const perks = { room: 360, effect: 0 };
  assert.equal(medWords(medPlan(60, 0, perks, false)), '1 Morphine');
  assert.equal(medWords(medPlan(100, 0, perks, true)), '1 blood bag');
  assert.equal(medWords(medPlan(110, 0, perks, false)), '1 Morphine + 1 First Aid Kit');
  assert.equal(medPlan(60, 360, perks, false), null);
  const last = medPlan(500, 359, perks, false); // room for one item, which may run over
  assert.deepEqual([last.out, medWords(last)], [false, '1 Morphine']);
  const long = medPlan(3000, 0, perks, false);
  assert.deepEqual([long.out, long.off], [false, 18 * 70 + 40]); // 375 minutes of cooldown, the last Morphine runs over
});

test('time spans', () => assert.deepEqual([30, 3700, 90000].map(span), ['1m', '1h 2m', '1d 1h']));

test('insurance: only complete plans for the chosen drug are shown', () => {
  const plan = (item, more = {}, pay = {}) => ({ name: '2 Hour', max_multiplier: 20, duration_label: '2 hours', standard_payout_xanax: 33, overdose_payout_xanax: 39, covered_item: { item_id: item }, payment: { recipient_player_id: 5, recipient_name: 'Ann', xanax_quantity: 1, message: 'insurance:xanax', ...pay }, ...more });
  const good = odPlans({ plans: [plan(206), plan(197)] }, 206);
  assert.deepEqual(good, [{ name: '2 Hour', lasts: '2 hours', most: 20, pays: 33, paysMore: 39, cost: 1, to: 'Ann', toId: 5, message: 'insurance:xanax' }]);
  for (const bad of [plan(206, {}, { recipient_player_id: null }), plan(206, {}, { xanax_quantity: 0 }), plan(206, {}, { message: '' }), plan(206, { payment: null }), null]) assert.deepEqual(odPlans({ plans: [bad] }, 206), []);
  assert.deepEqual(odPlans({ error: 'x' }, 206), []);
});

test('overdose chance comes from your own record', () => {
  const { odds } = mod.exports;
  assert.equal(odds(0, 0), null); assert.equal(odds(40, 0).value, 'None so far');
  const o = odds(1000, 10); assert.equal(o.value, 'About 1 in 100'); assert.match(o.text, /next 10: 10%\.$/);
  assert.match(odds(100, 1).text, /^From your record: 1 overdose in 100 drugs.*rough\.$/);
});
