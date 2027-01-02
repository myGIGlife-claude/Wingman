// Run: node --test userscript/wingman-stocks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-stocks.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { worth, sharesFor, blocks, mine, best } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/));
test('the key text is in the file once', () => assert.equal(source.split('###PDA-APIKEY###').length, 2));

const stock = (id, acronym, price, requirement, description, frequency = 7, passive = false) => ({ id, acronym, name: acronym, market: { price }, bonus: { passive, frequency, requirement, description } });
const stocks = [stock(1, 'TCT', 300, 100000, '$1,000,000', 31), stock(2, 'SYM', 750, 500000, '1x Drug Pack'), stock(3, 'MCS', 800, 350000, '100 energy'), stock(4, 'WLT', 800, 9000000, 'Private jet access', 7, true)];
const owned = [{ id: 1, shares: 300000, bonus: { available: false, progress: 21, frequency: 31 } }, { id: 2, shares: 499999, bonus: { available: false, progress: 0, frequency: 7 } }, { id: 3, shares: 350000, bonus: { available: true, progress: 7, frequency: 7 } }, { id: 4, shares: 9000000, bonus: { available: false, progress: 0, frequency: 7 } }];

test('a payout is worth its cash or its item price, and nothing when it has no price', () => {
  assert.equal(worth('$50,000,000', {}), 5e7); assert.equal(worth('2x Drug Pack', { 'Drug Pack': 4e6 }), 8e6);
  for (const t of ['100 energy', '1x Random Property', 'a 10% bank interest bonus']) assert.equal(worth(t, {}), null);
});

test('blocks double: 1, 3, 7 times the first one', () => {
  assert.deepEqual([1, 2, 3].map(n => sharesFor(100, n)), [100, 300, 700]);
  assert.deepEqual([99, 100, 299, 300, 699, 700].map(n => blocks(100, n)), [0, 1, 1, 2, 2, 3]);
});

test('your benefits: ready first, without passive ones and ones you hold too little of', () => {
  assert.deepEqual(mine(stocks, owned), [{ acr: 'MCS', what: '100 energy', times: 1, ready: true, days: 0 }, { acr: 'TCT', what: '$1,000,000', times: 2, ready: false, days: 10 }]);
});

test('the best buy pays back soonest and counts the shares you have', () => {
  const l = best(stocks, owned, { 'Drug Pack': 4e6 });
  assert.deepEqual(l.map(x => [x.acr, x.block, x.buy, x.days]), [['SYM', 1, 1, 657], ['TCT', 3, 400000, 3720]]);
  assert.equal(l[1].cost, 1.2e8);
});
