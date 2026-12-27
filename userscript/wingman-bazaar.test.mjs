// Run: node --test userscript/wingman-bazaar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-bazaar.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { lowest, bestShop, undercutPrice, ownedCount, cleanCfg } = mod.exports;

test('lowest price wins, whichever place it came from', () => {
  assert.equal(lowest([{ price: 900, from: 'item market' }, { price: 850, from: 'bazaar' }]).from, 'bazaar');
  assert.equal(lowest([{ price: 0, from: 'item value' }, { price: 900, from: 'item market' }]).price, 900);
  assert.equal(lowest([]), null);
});

test('best shop is the top payer in Torn City only', () => {
  const shop = (country, name, sell_price) => ({ country, shop: name, sell_price });
  assert.equal(bestShop([shop('Mexico', 'Arms Dealer', 3150), shop('Torn', 'Pawn Shop', 2000), shop('Torn', "Big Al's Gun Shop", 3000)]).shop, "Big Al's Gun Shop");
  assert.equal(bestShop([shop('Japan', 'Black Market', 705363), shop('Torn', 'Docks', null)]), null);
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
