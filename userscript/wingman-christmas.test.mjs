// Run: node --test userscript/wingman-christmas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./wingman-christmas.user.js', import.meta.url), 'utf8');
const mod = { exports: {} };
new Function('module', 'document', source)(mod, undefined);
const { goalOf, turnOf, WORDS, CODES, GLOBES, check, codesLeft, nextGuess, unscramble, hangman, garland, kindOf, wayTo, guideFor, stepAfter, corners, passed } = mod.exports;

test('never plays for you and never calls torn.com', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent|KeyboardEvent/);
  assert.equal(source.match(/PDA_httpGet\(/g).length, 1);
  assert.match(source, /PDA_httpGet\(`https:\/\/api\.torn\.com\/v2\//);
  assert.equal(source.split('###PDA-APIKEY###').length, 2);
});

test('chest answers: 2 right place, 1 wrong place, 0 not in the code', () => {
  assert.deepEqual(check([1, 5, 9], [1, 9, 3]), [2, 0, 1]);
});

test('chest guesses open 485 of the 504 codes in four tries', () => {
  // Codes with the same answers so far get the same next guess, so walk the tree once instead of 504 times.
  const wins = (tries, codes, left) => {
    const guess = nextGuess(tries, left);
    const groups = new Map();
    for (const c of codes) { const k = check(guess, c).join(); groups.set(k, [...(groups.get(k) || []), c]); }
    let n = 0;
    for (const [k, group] of groups) n += k === '2,2,2' ? 1 : left > 1 ? wins([...tries, { guess, check: k.split(',').map(Number) }], group, left - 1) : 0;
    return n;
  };
  assert.equal(wins([], CODES, 4), 485);
});

test('chest: contradicting answers give no guess, a missed guess still gives one', () => {
  const no = { guess: [1, 2, 3], check: [0, 0, 0] };
  const yes = { guess: [1, 2, 3], check: [2, 2, 2] };
  assert.equal(codesLeft([no, yes]).length, 0);
  assert.equal(nextGuess([no, yes], 2), null);
  assert.equal(nextGuess([{ guess: [1, 2, 3], check: [0, 0, 1] }], 2).length, 3);
});

test('word fixer', () => {
  assert.deepEqual(unscramble('PAGNEAT'), ['PAGEANT']);
  assert.deepEqual(unscramble('zzz'), []);
  assert.equal(new Set(WORDS).size, WORDS.length);
});

test('hangman narrows by length, hits, misses and count', () => {
  assert.deepEqual(hangman([5, 3, 3], []).words, ['HOLLY AND IVY']);
  const { words, best } = hangman([5], [{ letter: 'L', positions: [2, 3] }, { letter: 'O', positions: [] }]);
  assert.ok(words.every(w => w[2] === 'L' && w[3] === 'L' && !w.includes('O')));
  assert.ok(!best.includes('L') && !best.includes('O'));
  assert.deepEqual(hangman([1], []).best.slice(0, 3), ['E', 'T', 'A']); // nothing fits: most common letters
});

test('garland: taps connect both ends', () => {
  const p = (imageName, rotation) => ({ imageName, rotation });
  const none = [null, null, null, null, null];
  // left end, straight, corner down, corner right, right end
  const tails = [[p('straight', 90), p('angle', 0), null, null, null], [null, p('angle', 270), p('cross', 0), p('straight', 0), p('straight', 450)], [null, null, p('straight', 90), null, null], none, none];
  const ends = [{ position: [0, 0], side: 'l' }, { position: [1, 4], side: 'r' }];
  assert.equal(garland({ tails, ends }), null); // the cross has no neighbor above
  tails[1][2] = p('straight', 180);
  tails[2][2] = null;
  assert.deepEqual(garland({ tails, ends }), { '0_0': 1, '0_1': 2, '1_1': 1, '1_2': 0, '1_3': 0, '1_4': 1 });
  assert.equal(garland({ tails: [[p('star', 0)]], ends: [] }), null);
});

test('chests and keys come from the picture address', () => {
  assert.equal(kindOf('/images/christmas_town/library/chests/1.gif').kind, 'gold');
  assert.equal(kindOf('/images/christmas_town/library/combinationChest/1.gif').kind, 'combo');
  assert.equal(kindOf('/images/christmas_town/library/keys/silver.gif').name, 'Silver key');
  assert.equal(kindOf('/images/items/gift.png').kind, 'gift');
});

test('directions: up is a higher y', () => {
  assert.deepEqual(wayTo({ x: 0, y: 0 }, { x: -3, y: 5 }), { steps: 5, text: '5 up, 3 left' });
  assert.equal(wayTo({ x: 1, y: 1 }, { x: 1, y: 1 }).text, 'here');
});

test('guide is found by map name, also by its other names', () => {
  assert.equal(guideFor('CHRISTMAS TOWN').o, 'Candy Cane');
  assert.equal(guideFor('Tinseltown').o, 'Angel');
  assert.equal(guideFor('Word Fixer'), undefined);
});

test('guide moves on when you get there, waits on hold steps, skips ahead unless strict', () => {
  const s = [[0, 0, ''], [10, 0, ''], [null, null, ''], [20, 0, '']];
  assert.equal(stepAfter({ s }, 0, { x: 5, y: 5 }), 0);
  assert.equal(stepAfter({ s }, 0, { x: 1, y: 1 }), 1);
  assert.equal(stepAfter({ s }, 0, { x: 10, y: 0 }), 2);
  assert.equal(stepAfter({ s, strict: true }, 0, { x: 10, y: 0 }), 0);
  assert.equal(stepAfter({ s, hold: [0] }, 0, { x: 0, y: 0 }), 0);
  assert.equal(stepAfter({ s, hold: [1] }, 0, { x: 10, y: 0 }), 0);
  assert.equal(stepAfter({ s }, 3, { x: 20, y: 0 }), 3); // stays on the last one
});

test('maze corners, from a list or from moves', () => {
  const points = corners('u3 l2 d1', { x: 10, y: 10 });
  assert.deepEqual(points, [[10, 13], [8, 13], [8, 12]]);
  assert.equal(passed(points, 0, { x: 10, y: 12 }), 0);
  assert.equal(passed(points, 0, { x: 8, y: 13 }), 2);
  assert.equal(passed([[5, 5, 1]], 0, { x: 6, y: 6 }), 1);
});

test('globe data is well formed and links are https', () => {
  for (const g of GLOBES) {
    for (const s of g.s) {
      assert.equal(typeof s[2], 'string', g.o);
      assert.ok((s[0] === null) === (s[1] === null), g.o);
      for (const url of s[3] || []) assert.match(url, /^https:\/\//);
      for (const p of corners(s[4], { x: 0, y: 0 })) assert.ok(p.every(Number.isFinite), g.o);
    }
    for (const l of g.g) assert.ok(l.id || /^https:\/\//.test(l.url), g.o);
    assert.ok(!g.join || /^[0-9a-f]{24}$/.test(g.join), g.o);
  }
});

test('big arrow: which way, and what it points at', () => {
  const o = { x: 0, y: 0 };
  assert.deepEqual([[1, 26], [3, 5], [4, 0], [2, -2], [0, -1], [-1, 0]].map(([x, y]) => turnOf(o, { x, y })), [0, 45, 90, 135, 180, -90]);
  const at = (id, more) => ({ id, way: { steps: 3 }, ...more });
  const gift = at('1,1');
  const globe = at('globe', { seen: true });
  const old = at('9,9', { seen: true });
  const locked = at('2,2', { locked: true });
  assert.equal(goalOf([gift, globe, old], ''), gift);
  assert.equal(goalOf([gift, globe, old], '9,9'), old);
  assert.equal(goalOf([old, globe, locked], ''), globe);
  assert.equal(goalOf([gift, { ...globe, maze: true }], '').id, 'globe'); // never pull you out of a maze
  assert.equal(goalOf([locked], ''), null);
  assert.equal(goalOf([locked], '2,2'), locked);
});
