// Run: node --test userscript/wingman-bazaar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-bazaar.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { findLowest, undercutPrice, ownedCount, cleanCfg } = mod.exports;

test('lowest price comes from either source, or the only one that has it', () => {
  assert.deepEqual(findLowest([{ price: 900 }], [{ price: 850, player_id: 2 }], 1), { price: 850, from: 'bazaar' });
  assert.deepEqual(findLowest([{ price: 800 }], [{ price: 850, player_id: 2 }], 1), { price: 800, from: 'item market' });
  assert.deepEqual(findLowest([{ price: 900 }], [], 1), { price: 900, from: 'item market' });
  assert.deepEqual(findLowest([], [{ price: 850, player_id: 2 }], 1), { price: 850, from: 'bazaar' });
  assert.equal(findLowest([], [], 1), null);
});

test('your own bazaar listing is ignored', () => {
  assert.equal(findLowest([], [{ price: 700, player_id: 1 }, { price: 850, player_id: 2 }], 1).price, 850);
});

test('undercut in dollars and percent', () => {
  assert.equal(undercutPrice(857000, { undercut: 1, unit: '$' }), 856999);
  assert.equal(undercutPrice(857000, { undercut: 2, unit: '%' }), 839860);
  assert.equal(undercutPrice(400, { undercut: 1000, unit: '$' }), -600);
});

test('owned count on phone and wide layouts', () => {
  assert.equal(ownedCount(' x12  Xanax '), 12);
  assert.equal(ownedCount('Xanax x1,234'), 1234);
  assert.equal(ownedCount('Hammer'), 1);
  assert.equal(ownedCount('Box x2000 Deluxe'), 1);
});

test('bad settings fall back to safe ones', () => {
  assert.deepEqual(cleanCfg({}), { undercut: 1, unit: '$', keep: 1 });
  assert.deepEqual(cleanCfg({ undercut: '2.5', unit: '%', keep: '0' }), { undercut: 2.5, unit: '%', keep: 0 });
  assert.deepEqual(cleanCfg({ undercut: '150', unit: '%', keep: '-3' }), { undercut: 1, unit: '%', keep: 1 });
});
