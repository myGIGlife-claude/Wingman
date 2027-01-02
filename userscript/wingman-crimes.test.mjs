// Run: node --test userscript/wingman-crimes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-crimes.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { readTarget, rateTarget, letterOf, wordsByLength, suggest, matchRows, readProfits, readCracking, money } = mod.exports;

test('target name is read with the time left behind it', () => {
  assert.equal(readTarget('Police officer 5m 10s'), 'police officer');
  assert.equal(readTarget('Businesswoman'), 'businesswoman');
  assert.equal(readTarget('Somebody new'), null);
});

test('targets are rated against your skill', () => {
  assert.equal(rateTarget('cyclist', 89.9, '').text, 'Too hard');
  assert.equal(rateTarget('cyclist', 90, '').text, 'Best');
  assert.equal(rateTarget('student', 40, 'Average').text, 'Easy');
  assert.equal(rateTarget('junkie', 40, '').text, 'Very easy');
  assert.equal(rateTarget('mobster', 100, '').text, 'Best');
  assert.equal(rateTarget('thug', 100, `Muscular 5'10" 200 lbs`).text, 'Avoid: muscular');
  assert.equal(rateTarget('thug', NaN, ''), null);
});

test('slot letters', () => {
  assert.deepEqual(['A', ' ø ', '', '*', null, 7].map(letterOf), ['a', '0', null, null, null, '7']);
});

const by = wordsByLength('Monkey\nmonkey\r\nmonday\ndonkey\nabc\nhas space\ndragon\n');

test('word list drops repeats, short words and odd characters', () => {
  assert.deepEqual([...by], [[6, ['monkey', 'monday', 'donkey', 'dragon']]]);
});

test('suggests the most common letter and skips wrong guesses', () => {
  const s = suggest(by, ['m', 'o', 'n', null, null, 'y'], []);
  assert.deepEqual([s.count, s.exact, s.slots[3].letter], [2, true, 'k']);
  const after = suggest(by, ['m', 'o', 'n', null, null, 'y'], ['3:k']);
  assert.deepEqual([after.words, after.next], [['monday'], { slot: 3, letter: 'd', chance: 1 }]);
});

test('falls back to similar words, and says so', () => {
  const s = suggest(by, ['z', 'o', 'n', 'k', null, 'y'], []);
  assert.deepEqual([s.exact, s.next.letter], [false, 'e']);
  assert.equal(suggest(by, [null, null, null], []), null);
  assert.equal(suggest(by, [...'monkey'], []), null);
  assert.equal(suggest(wordsByLength('dragon'), [null, 'r', 'a', 'g', 'o', 'n'], ['0:d']), null);
});

test('rows find their target when the page draws only some of them', () => {
  const targets = [{ id: '1', known: [null, null, null, null] }, { id: '2', known: ['a', null, null, null, null] }, { id: '3', known: [null, 'b', null, null] }];
  assert.deepEqual(matchRows([['a', null, null, null, null], [null, 'b', null, null]], targets), ['2', '3']);
  assert.deepEqual(matchRows([[null, null]], targets), [null]);
});

test('profit sheets', () => {
  const p = readProfits('"crime","target","$/N"\n"Graffiti","West Side",""\n"Search For Cash","Search the Trash","$1,794"\n"Burglary","Market (Focused)","$1,533"\n"Disposal","Vehicle : Abandon","-$3,845"\n"Disposal","Vehicle : Burn","$1,400"');
  assert.deepEqual(p, {
    'searchforcash|search the trash': { value: 1794, how: '' },
    'burglary|market': { value: 1533, how: '' },
    'disposal|vehicle': { value: 1400, how: 'Burn' },
  });
  assert.deepEqual(readCracking('"a","b","c","d","e","f","g","h"\n"Ex-wife","Personal blog","$15,115","6.37","2","1","$796","$1,260"'), { 'ex-wife|personal blog': [796, 1260] });
  assert.deepEqual([794, 11441, -6391].map(money), ['$794', '$11.4k', '-$6.4k']);
});

test('never acts for the player and never uses the API key', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent|PDA-APIKEY/);
});

test('arson: a job gets its own advice, what it asks for and the time you have', () => {
  const { arsonTip } = mod.exports;
  assert.equal(arsonTip('Dental Surgery', 'A Bitter Taste', []).startsWith('Plenty of Gasoline. Skill 5 or more.'), true);
  assert.equal(arsonTip('Bazaar', 'Some job', ['Insurance claim required', 'Vendetta']), 'Keep suspicion low: Kerosene, Oxygen or Saltpetre. Firefighters after 1 minute.');
  assert.equal(arsonTip('Moon', 'Some job', []), '');
});
