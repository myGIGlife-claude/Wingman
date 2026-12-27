// Run: node --test userscript/wingman-auction.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-auction.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { readBonus, readBid, spec, closest, cheaper, gearSummary, sameItem, slotOf } = mod.exports;

const gun = (damage, accuracy, ...bonuses) => spec({ stats: { damage, accuracy, armor: null }, bonuses: bonuses.map(([title, value]) => ({ title, value })) });

test('bonus name and roll come out of the hover text', () => {
  assert.deepEqual(readBonus('<b>Puncture</b><br/>17% chance of ignoring armor'), { title: 'Puncture', value: 17, description: '17% chance of ignoring armor' });
  assert.deepEqual(readBonus('<b>Irradiate</b><br/>Applies radiation'), { title: 'Irradiate', value: 0, description: 'Applies radiation' });
  assert.equal(readBonus('Quality 50%'), null);
  assert.equal(readBonus(null), null);
});

test('bid is the first dollar amount', () => {
  assert.equal(readBid('Bid: $59,566,623 (5 bids)'), 59566623);
  assert.equal(readBid('No bids'), 0);
  assert.equal(readBid(null), 0);
});

test('closest keeps the same bonus, nearest roll and stats first', () => {
  const mine = gun(64, 57, ['Puncture', 17]);
  const offers = [
    { price: 1, spec: gun(64, 57, ['Specialist', 17]) },
    { price: 2, spec: gun(64, 57, ['Puncture', 25]) },
    { price: 3, spec: gun(62, 56, ['Puncture', 17]) },
    { price: 4, spec: gun(64, 57, ['Puncture', 17], ['Warlord', 20]) },
    { price: 0, spec: mine },
  ];
  assert.deepEqual(closest(mine, offers, 5).map(o => o.price), [3, 2, 4]);
  assert.deepEqual(closest(gun(64, 57), [...offers, { price: 5, spec: gun(50, 50) }], 5).map(o => o.price), [5]);
});

test('cheaper needs a lower price and every stat of yours; your bonus decides the group', () => {
  const worn = gun(67.48, 60.2, ['Double-edged', 13]);
  const offers = [
    { price: 60, spec: gun(68, 61, ['Double-edged', 13]) },
    { price: 54, spec: gun(68.25, 60.31, ['double-edged', 15]) },
    { price: 45, spec: gun(69.3, 60.61, ['Double-edged', 10]) },
    { price: 40, spec: gun(69, 59, ['Double-edged', 20]) },
    { price: 100, spec: gun(80, 80, ['Double-edged', 20]) },
    { price: 30, spec: gun(67.48, 60.2) },
  ];
  const { same, other } = cheaper(worn, offers, 100);
  assert.deepEqual([same.map(o => o.price), other.map(o => o.price)], [[54, 60], [30, 45]]);
  assert.equal(cheaper(gun(67, 60), offers, 100).same[0].price, 30);
  assert.equal(cheaper({ ...gun(0, 0), coverage: 40 }, [{ price: 1, spec: { ...gun(0, 0), coverage: 30 } }], 9).same.length, 0);
});

test('the summary against your gear says who is higher in what', () => {
  assert.equal(gearSummary(gun(58.65, 59.87, ['Motivation', 18]), gun(67.48, 60.2, ['Double-edged', 13])),
    'Yours has higher damage and accuracy. The bonuses are different, so that part is your call.');
  assert.equal(gearSummary(gun(64, 57, ['Puncture', 20]), gun(62, 58, ['puncture', 17])), 'This one has higher damage and Puncture. Yours has higher accuracy.');
  assert.equal(gearSummary(gun(64, 57), gun(64, 57)), 'Same stats and bonuses as yours.');
  assert.equal(gearSummary({ ...gun(0, 0), coverage: 30 }, { ...gun(0, 0), coverage: 45.5 }), 'Yours has higher coverage.');
});

test('the same item needs the same stats and bonuses', () => {
  assert.ok(sameItem(gun(64, 57, ['Puncture', 17]), gun(64.01, 57, ['Puncture', 17])));
  assert.ok(!sameItem(gun(64, 57, ['Puncture', 17]), gun(64, 57)));
  assert.ok(!sameItem(gun(64, 57), gun(64.2, 57)));
});

test('slot comes from the weapon category or the body part covered most', () => {
  const armor = (...c) => ({ details: { coverage: c.map(([name, value]) => ({ name, value })) } });
  assert.equal(slotOf({ details: { category: 'Secondary' } }), 'Secondary');
  assert.equal(slotOf(armor(['Full Body', 100], ['Throat', 100], ['Arm', 100], ['Head', 4])), 'body');
  assert.equal(slotOf(armor(['Full Body', 26], ['Groin', 100], ['Leg', 100], ['Foot', 33])), 'legs');
  assert.equal(slotOf(armor(['Full Body', 3], ['Head', 27])), 'head');
  assert.equal(slotOf({}), null);
});
