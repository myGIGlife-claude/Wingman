// Run: node --test userscript/wingman-auction.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-auction.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { readBonus, readBid, spec, closest, cheapestAsGood, versus, sameItem, slotOf } = mod.exports;

const gun = (damage, accuracy, ...bonuses) => spec({ stats: { damage, accuracy, armor: null }, bonuses: bonuses.map(([title, value]) => ({ title, value })), rarity: 'yellow' });

test('bonus name and roll come out of the hover text', () => {
  assert.deepEqual(readBonus('<b>Puncture</b><br/>17% chance of ignoring armor'), { title: 'Puncture', value: 17 });
  assert.deepEqual(readBonus('<b>Irradiate</b><br/>Applies radiation'), { title: 'Irradiate', value: 0 });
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

test('as good or better needs every bonus and stat', () => {
  const mine = gun(64, 57, ['Puncture', 17]);
  const offers = [
    { price: 10, spec: gun(70, 60, ['Puncture', 16]) },
    { price: 20, spec: gun(63, 60, ['Puncture', 20]) },
    { price: 40, spec: gun(64, 57, ['Puncture', 17]) },
    { price: 30, spec: gun(65, 58, ['puncture', 18]) },
  ];
  assert.equal(cheapestAsGood(mine, offers).price, 30);
  assert.equal(cheapestAsGood(mine, offers.slice(0, 2)), null);
});

test('versus lists what is better and what is lacking', () => {
  assert.deepEqual(versus(gun(64.1, 57, ['Puncture', 17], ['Warlord', 20]), gun(62, 58.5, ['puncture', 20], ['Deadeye', 27])),
    { better: ['+2.1 damage', 'has Warlord 20'], worse: ['−1.5 accuracy', 'Puncture 17 vs 20', 'lacks Deadeye 27'] });
  assert.deepEqual(versus(gun(64, 57), gun(64, 57)), { better: [], worse: [] });
  assert.deepEqual(versus({ ...gun(0, 0), coverage: 30 }, { ...gun(0, 0), coverage: 45.5 }).worse, ['−15.5 coverage']);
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
