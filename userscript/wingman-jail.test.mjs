// Run: node --test userscript/wingman-jail.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-jail.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { readTime, difficulty, bands, record } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/));
test('the key text is in the file once', () => assert.equal(source.split('###PDA-APIKEY###').length, 2));

test('time left is read in hours', () => {
  assert.equal(readTime('2h 30m'), 2.5); assert.equal(readTime(' 1d 1h 0m '), 25); assert.equal(readTime('45m'), 0.75); assert.equal(readTime('30s'), 0); assert.equal(readTime(''), null);
});

test('difficulty grows with level and time, and a third of the page is easy', () => {
  assert.equal(difficulty(10, 1), 40); assert.equal(difficulty(100, 0.5), 350);
  assert.deepEqual(bands([300, 10, 200, 20, 400, 100]), ['hard', 'easy', 'fair', 'easy', 'hard', 'fair']);
  assert.deepEqual(bands([5]), ['easy']); assert.deepEqual(bands([]), []);
});

test('your record needs at least one bust', () => {
  assert.equal(record({ success: 1500, fails: 500 }), 'Your record: 1,500 of 2,000 busts worked, 75%.');
  assert.equal(record({ success: 0, fails: 0 }), ''); assert.equal(record(undefined), '');
});
