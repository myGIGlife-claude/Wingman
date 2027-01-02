// Run: node --test userscript/wingman-oc.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-oc.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { readSheet, rate } = mod.exports;

test('the script never presses anything', () => assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/));

test('the sheet gives each role its lowest chance, whatever the quotes', () => {
  assert.deepEqual(readSheet('Crime,Role,CPR,Difficulty\r\nBreak the Bank,Thief #1,50,8\r\n"Big, Bad Job","Muscle #1","65",8\r\nX,Y,,8\r\n'), { 'break the bank': { 'thief #1': 50 }, 'big, bad job': { 'muscle #1': 65 } });
  for (const t of ['', '<html>Sorry</html>', 'Crime,Role,CPR']) assert.equal(readSheet(t), null);
});

test('up to 5 short is near', () => assert.deepEqual([70, 69, 65, 64].map(c => rate(c, 70)), ['ok', 'near', 'near', 'low']));
