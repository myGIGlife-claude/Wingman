// Run: node --test userscript/wingman-lock.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-lock.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { idFrom, filled, read } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(/));

test('the item number comes from its picture', () => {
  assert.equal(idFrom('/images/items/206/large.png'), 206);
  assert.equal(idFrom('https://www.torn.com/images/items/1012/large.png?v=1'), 1012);
  assert.equal(idFrom('/images/v2/lock.png'), null); assert.equal(idFrom(undefined), null);
});

test('only a real number counts as filled, so an empty box is left alone', () => {
  assert.deepEqual(['', '0', '$0', undefined, '5', '1,000', '$20'].map(filled), [false, false, false, false, true, true, true]);
});

test('a broken saved list is an empty one', () => {
  assert.deepEqual([...read('[206,"x",-1,5]')], [206, 5]);
  for (const t of [null, '', '{}', 'x']) assert.equal(read(t).size, 0);
});
