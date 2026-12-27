// Run: node --test userscript/wingman-bazaar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
new Function('module', 'document', readFileSync(new URL('./wingman-bazaar.user.js', import.meta.url), 'utf8'))(mod, undefined);
const { lowest, toBeat, bestShop, shopDeals, shopSales, justSold, shopAt, sellHere, reprice, undercutPrice, ownedCount, cleanCfg } = mod.exports;

test('lowest price wins, whichever place it came from', () => {
  assert.equal(lowest([{ price: 900, from: 'item market' }, { price: 850, from: 'bazaar' }]).from, 'bazaar');
  assert.equal(lowest([{ price: 0, from: 'item value' }, { price: 900, from: 'item market' }]).price, 900);
  assert.equal(lowest([]), null);
});

test('a single listing far below the rest is skipped', () => {
  const beat = (...o) => { const b = toBeat(o.map(([price, qty]) => ({ price, qty }))); return b && [b.price, b.skipped]; };
  assert.deepEqual(beat([396, 2], [364, 1], [399, 5]), [396, 364]);
  assert.deepEqual(beat([240, 4], [262, 1]), [240, undefined]); // more than one for sale
  assert.deepEqual(beat([95, 1], [100, 1]), [95, undefined]); // close to the rest
  assert.deepEqual(beat([364, 1]), [364, undefined]); // nothing to compare with
  assert.deepEqual(beat([364, 1], [400]), [364, undefined]); // the item value isn't a listing
  assert.deepEqual(beat([364, 1], [380], [396, 2]), [380, 364]);
  assert.deepEqual(beat([1, 1], [364, 1], [396, 2]), [364, 1]); // only one is skipped
  assert.equal(beat(), null);
});

test('best shop is the top payer in Torn City only', () => {
  const shop = (country, name, sell_price) => ({ country, shop: name, sell_price });
  assert.equal(bestShop([shop('Mexico', 'Arms Dealer', 3150), shop('Torn', 'Pawn Shop', 2000), shop('Torn', "Big Al's Gun Shop", 3000)]).shop, "Big Al's Gun Shop");
  assert.equal(bestShop([shop('Japan', 'Black Market', 705363), shop('Torn', 'Docks', null)]), null);
});

test('shop deals keep only items cheaper than a city shop pays, best gain first', () => {
  const item = (id, sell_price, country = 'Torn') => ({ id, name: `i${id}`, value: { shops: [{ country, shop: 'Docks', sell_price }] } });
  const bazaar = [[1, 90], [2, 500], [3, 100], [4, null], [5, 10]].map(([item_id, lowest_price]) => ({ item_id, lowest_price }));
  assert.deepEqual(shopDeals(bazaar, [item(1, 100), item(2, 1000), item(3, 100), item(4, 50), item(5, 99, 'Japan'), item(6, 70)]).map(d => d.id), [2, 1]);
});

test('sell to shops lists only loose items a city shop pays more for, best total first', () => {
  const item = (id, sell_price, market_price) => ({ id, name: `i${id}`, value: { market_price, shops: [{ country: 'Torn', shop: 'Docks', sell_price }] } });
  const own = (id, amount, more) => ({ id, amount, equipped: false, faction_owned: false, ...more });
  const owned = [own(1, 2), own(1, 3), own(1, 1, { equipped: true }), own(2, 1), own(3, 1, { faction_owned: true }), own(4, 1), own(5, 1), own(6, 1), own(7, 1)];
  const bazaar = [[1, 91], [2, 500], [3, 10], [4, 1], [5, null], [6, 101], [7, 102]].map(([item_id, lowest_price]) => ({ item_id, lowest_price }));
  const torn = [item(1, 100, 95), item(2, 1000, 600), item(3, 100, 20), item(4, 100, 900), item(5, 100, 80), item(6, 101, 100), item(7, 100, 100), item(8, 100, 1)];
  const got = shopSales(owned, bazaar, torn, { undercut: 1, unit: '$' });
  assert.deepEqual(got.map(d => [d.id, d.qty, d.here]), [[2, 1, 499], [1, 5, 90], [5, 1, 80], [6, 1, 100]]);
});

test('a sold item is held back until the item list is newer than the sale', () => {
  assert.equal(justSold({ id: 1, seen: 1000 }, { 1: 1500 }), true);
  assert.equal(justSold({ id: 1, seen: 1560 }, { 1: 1500 }), true);
  assert.equal(justSold({ id: 1, seen: 1700 }, { 1: 1500 }), false);
  assert.equal(justSold({ id: 2, seen: 1000 }, { 1: 1500 }), false);
});

test('shop pages are recognized by their address', () => {
  assert.equal(shopAt('https://www.torn.com/shops.php?step=pawnshop'), 'Pawn Shop');
  assert.equal(shopAt('https://www.torn.com/shops.php?step=pawnshop&x=1#top'), 'Pawn Shop');
  assert.equal(shopAt('https://www.torn.com/bigalgunshop.php'), "Big Al's Gun Shop");
  assert.equal(shopAt('https://www.torn.com/shops.php'), undefined);
});

test('a shop shows only its own unsold items from a recent list', () => {
  const saved = { at: 1000, items: [{ id: 1, shop: 'Docks' }, { id: 2, shop: 'Docks' }, { id: 3, shop: 'Pawn Shop' }] };
  assert.deepEqual(sellHere(saved, 'Docks', { 1: 1100, 2: 900 }, 1200).map(i => i.id), [2]);
  assert.deepEqual(sellHere(saved, 'Docks', {}, 5000), []);
  assert.deepEqual(sellHere(null, 'Docks', {}, 1200), []);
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

test('updating a listed price undercuts the lowest, and leaves risky ones alone', () => {
  const cfg = { undercut: 1, unit: '$' };
  const found = { low: { price: 1000 }, worth: 1100, shop: null, missing: '' };
  assert.deepEqual(reprice(1200, found, cfg), { price: 999 });
  assert.deepEqual(reprice(500, found, cfg), { price: 999 }); // goes up too
  assert.match(reprice(1200, { ...found, missing: 'bazaar price' }, cfg).why, /couldn't check/);
  assert.match(reprice(1200, { ...found, low: null }, cfg).why, /no price/);
  assert.match(reprice(1200, found, { undercut: 5000, unit: '$' }).why, /undercut is bigger/);
  assert.match(reprice(1200, { ...found, shop: { shop: 'Docks', sell_price: 1000 } }, cfg).why, /Docks pays/);
  assert.match(reprice(1200, { ...found, worth: 5000 }, cfg).why, /market value/);
  assert.match(reprice(90000, found, cfg).why, /your price now/);
});
