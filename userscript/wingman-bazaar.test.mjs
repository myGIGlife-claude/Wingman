// Run: node --test userscript/wingman-bazaar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-bazaar.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { lowest, undercutPrice, ownedCount, cleanCfg } = mod.exports;

test('lowest price wins, whichever place it came from', () => {
  assert.equal(lowest([{ price: 900, from: 'item market' }, { price: 850, from: 'bazaar' }]).from, 'bazaar');
  assert.equal(lowest([{ price: 0, from: 'item value' }, { price: 900, from: 'item market' }]).price, 900);
  assert.equal(lowest([]), null);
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
  const from = ['bazaar', 'market'];
  assert.deepEqual(cleanCfg({}), { undercut: 1, unit: '$', keep: 1, from });
  assert.deepEqual(cleanCfg({ undercut: '2.5', unit: '%', keep: '0', from: ['value', 'junk'] }), { undercut: 2.5, unit: '%', keep: 0, from: ['value'] });
  assert.deepEqual(cleanCfg({ undercut: '150', unit: '%', keep: '-3', from: [] }), { undercut: 1, unit: '%', keep: 1, from });
});
