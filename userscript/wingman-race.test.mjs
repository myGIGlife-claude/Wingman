// Run: node --test userscript/wingman-race.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-race.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { nameFor, put, read } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(|mouseup/));

test('a preset is named after the race, or its track and laps', () => {
  const track = { key: '|select-racing-track', value: '10', text: 'Docks' }, laps = { key: 'laps-wrap|laps', value: '100' };
  assert.equal(nameFor([{ key: 'race-wrap|title', value: ' Friday race ' }, track, laps]), 'Friday race');
  assert.equal(nameFor([{ key: 'race-wrap|title', value: '' }, track, laps]), 'Docks, 100 laps');
  assert.equal(nameFor([]), 'My race');
});

test('the same name replaces the old preset, and 20 are kept', () => {
  let l = []; for (let i = 0; i < 22; i++) l = put(l, { name: `r${i}`, fields: [] });
  assert.equal(l.length, 20); assert.equal(l[0].name, 'r21');
  const again = put(l, { name: 'r10', fields: [1] });
  assert.equal(again.length, 20); assert.deepEqual(again[0].fields, [1]);
});

test('a broken saved list is an empty one', () => {
  for (const t of [null, '', '{}', 'x', '[1,{"name":2}]']) assert.deepEqual(read(t), []);
});
