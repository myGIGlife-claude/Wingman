// Run: node --test userscript/wingman-city.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-city.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { idFrom, tally } = mod.exports;

test('the script never presses anything and holds the key text once', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/);
  assert.equal(source.split('###PDA-APIKEY###').length, 2);
});

test('the item number comes from its picture', () => {
  assert.equal(idFrom('https://www.torn.com/images/items/206/small.png'), 206);
  assert.equal(idFrom('https://www.torn.com/images/v2/pin.png'), null);
});

test('same items are added up, most valuable first, and the total covers them all', () => {
  const t = tally([1, 2, 1, 3], { 1: { name: 'Brick', price: 100 }, 2: { name: 'Xanax', price: 800000 }, 3: { name: 'Odd', price: null } });
  assert.deepEqual([t.count, t.total, t.unpriced], [4, 800200, true]);
  assert.deepEqual(t.list.map(r => [r.name, r.count]), [['Xanax', 1], ['Brick', 2], ['Odd', 1]]);
});

test('an empty map is zero', () => assert.deepEqual(tally([], {}), { count: 0, total: 0, unpriced: false, list: [] }));
