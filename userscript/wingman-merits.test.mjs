// Run: node --test userscript/wingman-merits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-merits.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { closest, left } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/));
test('the key text is in the file once', () => assert.equal(source.split('###PDA-APIKEY###').length, 2));

test('closest first, without finished ones and ones Torn gives no number for', () => {
  const a = (id, kind, current, target) => ({ id, kind, current, target });
  const l = [a(1, 'honors', 50, 100), a(2, 'medals', 9, 10), a(3, 'honors', 100, 100), a(4, 'honors', 0, 0), a(5, 'honors', 500, 1000)];
  assert.deepEqual(closest(l, '').map(x => x.id), [2, 1, 5]); // the same share: the smaller one first
  assert.deepEqual(closest(l, 'medals').map(x => x.id), [2]);
  assert.equal(left(a(1, 'honors', 1000, 5000)), '4,000 to go');
});
