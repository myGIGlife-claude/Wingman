// Run: node --test userscript/wingman-city.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-city.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { idFrom, tally, entries, rowFrom } = mod.exports;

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

test('items come from Torn\'s list without the ones picked up', () => {
  const list = [{ item_id: 206, row_id: 7, coordinates: [100, 200] }, { item_id: 180, row_id: 1000, coordinates: [1, 2] }, null];
  assert.deepEqual(entries(list, new Set()).map(i => i.row), [7, 1000]);
  const td = btoa([1, 2, 1000, 1798791227].map(n => n.toString(36)).join('O'));
  assert.deepEqual(entries(list, new Set([rowFrom(td)])), [{ id: 206, row: 7, x: 100, y: 200 }]);
  assert.equal(rowFrom('%%'), null);
});

test('an empty map is zero', () => assert.deepEqual(tally([], {}), { count: 0, total: 0, unpriced: false, list: [] }));
