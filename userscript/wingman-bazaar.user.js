// ==UserScript==
// @name         Wingman Bazaar
// @namespace    ocrp.torn
// @version      1.11.0
// @description  Torn PDA: adds Fill and All buttons to each item on "Add items to your bazaar". Finds the lowest price in bazaars, on the item market or the item value (you choose), skips a single cheap listing far below the rest, undercuts by your $ or %, and fills in all but the number you keep, or all of them. Tells you when a city shop pays more, with links to the shop and to the cheap listing. Shop deals lists everything selling in bazaars for less than a city shop pays. Sell to shops lists your own items that a city shop pays more for, and every shop page shows what to sell there. Update prices on "Manage your Bazaar" reprices what you already have listed. You check it and tap Torn's own button.
// @match        https://www.torn.com/bazaar.php*
// @match        https://www.torn.com/shops.php*
// @match        https://www.torn.com/bigalgunshop.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (item market, item value, shop prices, your player id, your inventory) and weav3r.dev (other players' bazaars; only the item number is sent).
 * It only fills in boxes on the page you are viewing. It never clicks, ticks or submits anything.
 * The shop and seller buttons are plain links: you do the selling and buying on Torn's own pages.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.
  const STORE = 'wmbz:cfg';
  const SPOT = 'wmbz:spot';
  const WENT = 'wmbz:went'; // item id -> when you sold it to a shop, in seconds
  const SHUT = 'wmbz:shut'; // the shop panel is folded
  const SALES = 'wmbz:sales'; // the last Sell to shops list, for the shop pages
  const REOPEN = 'wmbz:reopen'; // when you left that list for a shop, in seconds
  const DEFAULTS = { undercut: 1, unit: '$', keep: 1 };
  const SOURCES = { bazaar: 'bazaar', market: 'item market', value: 'item value' };
  const SHOPS = {
    "Big Al's Gun Shop": 'bigalgunshop.php', "Bits 'n' Bobs": 'shops.php?step=bitsnbobs', "Sally's Sweet Shop": 'shops.php?step=candy',
    'TC Clothing': 'shops.php?step=clothes', 'Cyber Force': 'shops.php?step=cyberforce', Docks: 'shops.php?step=docks',
    'Jewelry Store': 'shops.php?step=jewelry', 'Nikeh Sports': 'shops.php?step=nikeh', 'Pawn Shop': 'shops.php?step=pawnshop',
    Pharmacy: 'shops.php?step=pharmacy', 'Post Office': 'shops.php?step=postoffice', 'Print Shop': 'shops.php?step=printstore',
    'Recycling Center': 'shops.php?step=recyclingcenter', 'Super Store': 'shops.php?step=super',
  };

  // Torn's inventory categories, minus the ones no city shop buys: Collectible, Book, Artifact, Booster, Drug, Energy Drink.
  const INVENTORY = ['Alcohol', 'Candy', 'Car', 'Clothing', 'Defensive', 'Enhancer', 'Flower', 'Jewelry', 'Material', 'Medical', 'Melee',
    'Other', 'Plushie', 'Primary', 'Secondary', 'Special', 'Supply Pack', 'Temporary', 'Tool'];

  /* ---- rules (tested in wingman-bazaar.test.mjs) ---- */

  const money = n => '$' + n.toLocaleString('en-US');

  const lowest = offers => offers.filter(o => o.price > 0).reduce((a, b) => (a && a.price <= b.price ? a : b), null);

  // The offer to undercut: the lowest, unless it is a single item more than 5% below the next listing.
  function toBeat(offers) {
    const low = lowest(offers);
    const rest = offers.filter(o => o !== low);
    const next = lowest(rest.filter(o => o.qty)); // the item value has no qty: it isn't a listing
    return low && low.qty === 1 && next && low.price < next.price * 0.95 ? { ...lowest(rest), skipped: low.price } : low;
  }

  // Best-paying shop in Torn City. Overseas shops are left out: the item is in your hands here.
  const bestShop = shops => shops.filter(s => s.country === 'Torn' && s.sell_price > 0)
    .reduce((a, b) => (a && a.sell_price >= b.sell_price ? a : b), null);

  // Items whose cheapest bazaar price is below what a city shop pays, best gain first.
  function shopDeals(bazaarItems, tornItems) {
    const low = new Map(bazaarItems.map(i => [i.item_id, i.lowest_price]));
    return tornItems.map(i => ({ id: i.id, name: i.name, low: low.get(i.id), shop: bestShop(i.value.shops) }))
      .filter(d => d.low > 0 && d.shop && d.shop.sell_price > d.low)
      .sort((a, b) => (b.shop.sell_price - b.low) - (a.shop.sell_price - a.low));
  }

  function undercutPrice(price, cfg) {
    return Math.floor(cfg.unit === '%' ? price * (100 - cfg.undercut) / 100 : price - cfg.undercut);
  }

  // New price for something already in your bazaar, or why to leave it alone.
  function reprice(now, { low, worth, shop, missing }, cfg) {
    if (missing) return { why: `couldn't check the ${missing}` };
    if (!low) return { why: 'no price found in the places you picked' };
    const price = undercutPrice(low.price, cfg);
    if (price < 1) return { why: `your undercut is bigger than the lowest price, ${money(low.price)}` };
    if (shop && shop.sell_price > price) return { why: `${shop.shop} pays ${money(shop.sell_price)}, and you'd get ${money(price)} here` };
    if (price < worth / 2) return { why: `${money(price)} is under half the market value of ${money(worth)}` };
    if (price < now / 2) return { why: `${money(price)} is under half of your price now` }; // often a special weapon or armor
    return { price };
  }

  // Your items that a city shop pays more for than you'd get in your bazaar, best total first.
  // Skips what you're wearing or borrowing from your faction.
  function shopSales(owned, bazaarItems, tornItems, cfg) {
    const count = new Map();
    for (const o of owned) if (!o.equipped && !o.faction_owned) count.set(o.id, (count.get(o.id) || 0) + o.amount);
    const low = new Map(bazaarItems.map(i => [i.item_id, i.lowest_price]));
    return tornItems.filter(i => count.has(i.id)).map(i => {
      const worth = i.value.market_price;
      const price = low.get(i.id) > 0 ? undercutPrice(low.get(i.id), cfg) : 0;
      // Nobody selling, or one joke listing: go by the market value instead.
      return { id: i.id, name: i.name, qty: count.get(i.id), here: Math.max(0, price < worth / 2 ? worth : price), shop: bestShop(i.value.shops) };
    }).filter(d => d.shop && d.shop.sell_price > d.here)
      .sort((a, b) => (b.shop.sell_price - b.here) * b.qty - (a.shop.sell_price - a.here) * a.qty);
  }

  // Torn's item list can be 15 minutes old, so an item you just sold would still show.
  // Hold it back until the list is newer than the sale, plus 2 minutes to be safe.
  const justSold = (o, went) => went[o.id] > 0 && o.seen < went[o.id] + 120;

  // Which city shop this page is, or undefined.
  const shopAt = url => Object.keys(SHOPS).find(name => {
    const here = new URL(url), shop = new URL(SHOPS[name], here);
    return here.pathname === shop.pathname && here.searchParams.get('step') === shop.searchParams.get('step');
  });

  // What is left to sell in this shop from a list made in the last hour.
  const sellHere = (saved, shop, went, now) => (saved && now - saved.at < 3600 ? saved.items.filter(i => i.shop === shop && !(went[i.id] >= saved.at)) : []);

  // Phones show "x12 Xanax", wide screens "Xanax x12". No count shown means one.
  function ownedCount(text) {
    const t = text.trim().replace(/\s+/g, ' ');
    const m = t.match(/^x([\d,]+)(?!\S)/) || t.match(/\sx([\d,]+)$/);
    return m ? Number(m[1].replace(/,/g, '')) : 1;
  }

  function cleanCfg(c) {
    const num = (v, max, d) => (v !== '' && v != null && Number(v) >= 0 && Number(v) <= max ? Number(v) : d);
    const unit = c.unit === '%' ? '%' : '$';
    const from = Object.keys(SOURCES).filter(k => (c.from || []).includes(k));
    return {
      unit,
      from: from.length ? from : ['bazaar', 'market'],
      undercut: num(c.undercut, unit === '%' ? 99 : 1e12, DEFAULTS.undercut),
      keep: Math.floor(num(c.keep, 1e9, DEFAULTS.keep)),
    };
  }

  if (typeof document === 'undefined') { module.exports = { lowest, toBeat, bestShop, shopDeals, shopSales, justSold, shopAt, sellHere, reprice, undercutPrice, ownedCount, cleanCfg }; return; }

  /* ---- data ---- */

  function loadCfg() { try { return cleanCfg(JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { return cleanCfg({}); } }
  let cfg = loadCfg();
  let myId = null;

  function getJSON(url) {
    if (typeof window.PDA_httpGet !== 'function') return Promise.reject(new Error('This script needs Torn PDA'));
    return Promise.race([
      window.PDA_httpGet(url).then(r => JSON.parse(r.responseText)),
      new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 15 seconds')), 15000)),
    ]);
  }

  async function torn(path) {
    const d = await getJSON(`https://api.torn.com/v2/${path}${path.includes('?') ? '&' : '?'}key=${PDA_KEY}&comment=Wingman`);
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  async function inventory(cat, offset = 0) {
    const d = await torn(`user/inventory?cat=${encodeURIComponent(cat)}&limit=250&offset=${offset}`);
    const got = d.inventory.items.map(o => ({ ...o, seen: d.inventory.timestamp }));
    return got.length < 250 ? got : got.concat(await inventory(cat, offset + 250));
  }

  const items = {}; // item value and shops barely change, so one read per item per page visit
  function itemInfo(id) {
    items[id] ||= torn(`torn/${id}/items`).then(d => d.items[0].value);
    items[id].catch(() => { delete items[id]; });
    return items[id];
  }

  // Each source gives its offers, plus Torn's market value when the reply has it.
  const FETCH = {
    async bazaar(id) {
      const d = await getJSON(`https://weav3r.dev/api/marketplace/${id}`);
      if (d.error === 'Item not found') return { offers: [] };
      if (!Array.isArray(d.listings)) throw new Error('Bazaar prices unavailable');
      if (!myId) myId = await torn('user/basic').then(u => u.profile.id, () => null);
      const others = d.listings.filter(l => l.player_id !== myId); // never undercut yourself
      return {
        offers: others.map(l => ({ price: l.price, qty: l.quantity, url: `bazaar.php?userId=${l.player_id}&itemId=${id}&highlight=1#/` })),
        worth: d.market_price,
      };
    },
    async market(id) {
      const { itemmarket } = await torn(`market/${id}/itemmarket`);
      const url = `page.php?sid=ItemMarket#/market/view=search&itemID=${id}`;
      return { offers: itemmarket.listings.map(l => ({ price: l.price, qty: l.amount, url })), worth: itemmarket.item.average_price };
    },
    async value(id) {
      const price = (await itemInfo(id)).market_price;
      return { offers: [{ price }], worth: price };
    },
  };

  async function lookup(id) {
    const [info, ...res] = await Promise.allSettled([itemInfo(id), ...cfg.from.map(k => FETCH[k](id))]);
    if (res.every(r => r.status === 'rejected')) throw res[0].reason;
    const ok = res.map((r, i) => ({ ...r.value, from: SOURCES[cfg.from[i]] })).filter(r => r.offers);
    const missing = cfg.from.filter((k, i) => res[i].status === 'rejected').map(k => `${SOURCES[k]} price`);
    if (info.status === 'rejected') missing.push('city shops');
    const offers = ok.flatMap(r => r.offers.map(o => ({ ...o, from: r.from })));
    return {
      shop: info.value ? bestShop(info.value.shops) : null,
      low: toBeat(offers),
      cheapest: lowest(offers), // the one to buy when a shop pays more
      worth: Math.max(0, ...ok.map(r => r.worth || 0)),
      missing: missing.join(' or '),
    };
  }

  /* ---- page ---- */

  function setInput(el, value) {
    // The page's own setter: Torn's Manage page (React) ignores a plain el.value = x.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(value));
    for (const type of ['input', 'keyup', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  }

  function rowText(row) {
    const c = row.querySelector('.name-wrap').cloneNode(true);
    c.querySelectorAll('.wmbz-btns').forEach(e => e.remove());
    return c.textContent;
  }

  const skipNote = low => (low.skipped ? `, skipping a single one at ${money(low.skipped)}` : '');

  async function fill(row, btn, keep) {
    const id = Number((row.querySelector('.image-wrap img').src.match(/\/(\d+)\//) || [])[1]);
    const prices = row.querySelectorAll('.price input');
    const qty = row.querySelector('.amount input:not([type="checkbox"])'); // single items have a tick box instead
    if (!id || !prices.length) return say("Couldn't read this row. Torn may have changed the page.", true);
    if (row.querySelector('.image-wrap[class*="glow-"]')) return say('This item has a special bonus, so the normal price would be too low. Price it yourself.', true);

    const owned = ownedCount(rowText(row));
    const sell = owned - keep;
    if (qty && sell < 1) return say(`You have ${owned} and keep ${keep}. Tap All to sell ${owned > 1 ? 'them' : 'it'} anyway.`, true);

    const { low, cheapest, worth, shop, missing } = await lookup(id);
    const note = missing ? ` Couldn't check the ${missing}.` : '';
    const price = low ? undercutPrice(low.price, cfg) : 0;
    const shopWins = shop && shop.sell_price > price;
    const flip = shopWins && cheapest && cheapest.url && cheapest.price < shop.sell_price; // buy the cheap listing, sell it to the shop
    const links = [];
    if (shopWins && SHOPS[shop.shop]) links.push([`Go to ${shop.shop}`, SHOPS[shop.shop]]);
    if (flip) links.push([`See the ${money(cheapest.price)} listing`, cheapest.url]);
    const flipNote = flip ? ` Someone is selling ${cheapest.qty.toLocaleString('en-US')} at ${money(cheapest.price)}. Buying and selling to the shop makes ${money((shop.sell_price - cheapest.price) * cheapest.qty)}.` : '';
    const shopNote = shopWins ? ` ${shop.shop} buys it for ${money(shop.sell_price)}.${flipNote}` : '';
    if (!low) return say(`No price found in the places you picked.${shopNote}${note}`, true, links);
    if (price < 1) return say(`The lowest price is ${money(low.price)}. Your undercut is bigger than that.${shopNote}`, true, links);
    // Bad deals take a second tap: a shop pays more, or one joke listing dragged the price to almost nothing.
    const careful = shopWins
      ? `Better to sell this to ${shop.shop}: it pays ${money(shop.sell_price)} each, and you'd get ${money(price)} here.${flipNote}`
      : price < worth / 2 ? `Careful: ${money(price)} is under half the market value of ${money(worth)}.` : '';
    if (careful && btn.dataset.ok !== String(price)) {
      btn.dataset.ok = String(price);
      btn.textContent = 'Use it?';
      return say(`${careful} Tap again to use ${money(price)} anyway.${note}`, true, links);
    }

    prices.forEach(el => { el.value = String(price); }); // Torn keeps a hidden twin of the price box
    setInput(prices[0], price);
    if (qty) setInput(qty, sell);
    delete btn.dataset.ok;
    btn.textContent = 'Filled';
    say(`${qty ? `Selling ${sell.toLocaleString('en-US')} of ${owned.toLocaleString('en-US')} at ${money(price)}` : `${money(price)}. Tick the box to add it`}. Lowest: ${money(low.price)} (${low.from})${skipNote(low)}.${note}`, !!missing);
  }

  function button(row, label, keep) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = btn.dataset.label = label;
    btn.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation(); // the row itself opens the item details
      for (const b of btn.parentNode.children) { b.disabled = true; b.textContent = b.dataset.label; }
      btn.textContent = '…';
      tapped = btn;
      try { await fill(row, btn, keep()); } catch (err) { say(`${err.message}. Try again.`, true); }
      if (btn.textContent === '…') btn.textContent = label;
      for (const b of btn.parentNode.children) b.disabled = false;
    });
    return btn;
  }

  function addButtons() {
    for (const row of document.querySelectorAll('ul.items-cont li.clearfix:not(.disabled)')) {
      const name = row.querySelector('.title-wrap .name-wrap');
      if (!name || row.querySelector('.wmbz-btns') || !row.querySelector('.price input') || !row.querySelector('.image-wrap img')) continue;
      const box = document.createElement('span');
      box.className = 'wmbz-btns';
      box.append(button(row, 'Fill', () => cfg.keep));
      const stack = row.querySelector('.amount input:not([type="checkbox"])');
      if (stack) box.append(button(row, 'All', () => 0));
      // Torn's wide layout has empty space beside the item value; weapons use it for stats.
      const info = stack && window.innerWidth >= 785 && row.querySelector('.info-wrap');
      (info || name).classList.add('wmbz-host');
      (info || name).append(box);
    }
    placeLinks();
  }

  // These links sit in the title bar of "Add items to your Bazaar" or "Manage your Bazaar", or above the list if that bar is gone.
  function placeLinks() {
    const adding = document.querySelector('.wmbz-btns');
    const title = adding ? /add items to your bazaar/i : /^\s*manage your bazaar/i;
    const bar = [...document.querySelectorAll(adding ? '.title-black' : '[role="heading"], [class*="title"], [class*="panelHeader"]')]
      .filter(e => title.test(e.textContent)).pop(); // the innermost one
    const list = adding ? adding.closest('ul') : location.hash.startsWith('#/manage') && listed().length && document.querySelector('#bazaarRoot');
    if (!bar && !list) return links.remove();
    links.classList.toggle('wmbz-manage', !adding);
    if (links.isConnected) return;
    if (bar) bar.append(links); else list.before(links);
  }

  // Price boxes on "Manage your Bazaar", each with its item number. Torn loads more rows as you scroll.
  function listed() {
    return [...document.querySelectorAll('[class*="price___"] input:not([type="hidden"])')].flatMap(input => {
      let row = input.parentElement;
      while (row && !row.querySelector('img[src*="/items/"]')) row = row.parentElement;
      const ids = new Set([...(row ? row.querySelectorAll('img[src*="/items/"]') : [])].map(i => Number((i.src.match(/\/items\/(\d+)\//) || [])[1])));
      const [id] = ids;
      return ids.size === 1 && id ? [{ id, input, row }] : []; // more than one item means we climbed past the row
    });
  }

  async function updatePrices(btn) {
    if (!listed().length) return say("Couldn't find any prices here. Torn may have changed the page.", true);
    const [all, me] = await Promise.all([torn('torn/items'), torn('user/basic')]);
    myId = me.profile.id; // without it you'd undercut yourself
    const names = {};
    for (const i of all.items) { names[i.id] = i.name; items[i.id] = Promise.resolve(i.value); }

    const seen = new Set(), changed = [], left = [];
    let same = 0, next;
    while ((next = listed().find(l => !seen.has(l.id)))) {
      const { id } = next;
      seen.add(id);
      btn.textContent = `${seen.size} of ${new Set([...seen, ...listed().map(l => l.id)]).size}`;
      // One item a second stays under Torn's limit of 100 calls a minute.
      const [found] = await Promise.all([lookup(id).catch(err => ({ missing: `price (${err.message})` })), new Promise(ok => setTimeout(ok, 1000))]);
      for (const { input, row } of listed().filter(l => l.id === id)) { // looked up again: Torn may have redrawn the rows
        const old = Number(input.value.replace(/[^\d]/g, ''));
        const special = row.querySelector('[class*="glow-"], [class*="bonus-attachment-"]:not([class*="blank"])');
        const { price, why } = special ? { why: 'it has a special bonus, so price it yourself' } : reprice(old, found, cfg);
        if (why) left.push(`${names[id]}: ${why}.`);
        else if (price === old) same++;
        else { setInput(input, price); changed.push(`${names[id]}: ${money(old)} → ${money(price)}${skipNote(found.low)}`); }
      }
    }

    const line = text => { const p = document.createElement('p'); p.textContent = text; return p; };
    const head = text => { const b = document.createElement('b'); b.textContent = text; return b; };
    showList('Update prices', `${changed.length ? "Nothing is saved yet. Check the new prices, then tap Torn's Save Changes." : 'No prices changed.'}${same ? ` Already right: ${same}.` : ''} If your list is long, scroll to the bottom so Torn loads all of it, then update again.`,
      'Every price is already right.', async () => [
        ...(changed.length ? [head(`Changed (${changed.length})`), ...changed.map(line)] : []),
        ...(left.length ? [head(`Left alone (${left.length})`), ...left.map(line)] : []),
      ]);
  }

  const links = document.createElement('span');
  links.className = 'wmbz-top';
  links.innerHTML = '<button type="button"><span>Shop </span>deals</button><button type="button" aria-label="Sell to shops">Sell<i> to shops</i></button><button type="button">Update prices</button><button type="button" aria-label="Settings">⚙<span> Settings</span></button>';

  const ui = document.createElement('div');
  ui.id = 'wmbz';
  ui.innerHTML = `<div class="wmbz-msg" hidden><div class="wmbz-body"><span role="status"></span><div class="wmbz-links"></div></div><button type="button" aria-label="Close">✕</button></div>
    <dialog aria-label="Bazaar settings"><form method="dialog">
      <fieldset><legend>Get prices from</legend>
        <label><input type="checkbox" name="from" value="bazaar">Bazaars</label>
        <label><input type="checkbox" name="from" value="market">Item market</label>
        <label><input type="checkbox" name="from" value="value">Item value</label>
        <p>Your undercut comes off the lowest price found in the places you tick. A single item more than 5% below the next listing is skipped.</p>
        <p class="wmbz-err" role="alert" hidden>Tick at least one.</p></fieldset>
      <label>Undercut by<span><input name="undercut" type="number" inputmode="decimal" min="0" step="any" required>
        <select name="unit" aria-label="Dollars or percent"><option>$</option><option>%</option></select></span></label>
      <label>Keep this many of each item<input name="keep" type="number" inputmode="numeric" min="0" step="1" required></label>
      <p>Fill keeps this many. All sells every one.</p>
      <button>Save</button></form></dialog>
    <dialog class="wmbz-deals" aria-labelledby="wmbz-title"><form method="dialog">
      <b id="wmbz-title"></b>
      <p></p>
      <div class="wmbz-list"></div>
      <button>Close</button></form></dialog>`;
  const $ = sel => ui.querySelector(sel);

  const msg = $('.wmbz-msg');
  let tapped = null;
  function linkTo([label, path]) {
    const a = document.createElement('a');
    a.href = `https://www.torn.com/${path}`;
    a.target = '_blank'; // a new Torn PDA tab when tabs are on, so what you filled in stays
    a.textContent = label;
    return a;
  }

  async function prices() {
    const [b, t] = await Promise.all([getJSON('https://weav3r.dev/api/marketplace'), torn('torn/items')]);
    if (!Array.isArray(b.items)) throw new Error('Bazaar prices unavailable');
    return [b.items, t.items];
  }

  // Reads your items, works out what to sell to shops, and saves it for the shop pages.
  async function findSales() {
    const [[b, t], ...mine] = await Promise.all([prices(), ...INVENTORY.map(c => inventory(c))]);
    const went = loadWent();
    const [held, sales] = [true, false].map(h => shopSales(mine.flat().filter(o => justSold(o, went) === h), b, t, cfg));
    const saved = { at: now(), items: sales.map(d => ({ id: d.id, name: d.name, qty: d.qty, pays: d.shop.sell_price, gain: (d.shop.sell_price - d.here) * d.qty, shop: d.shop.shop })) };
    store(SALES, saved);
    return { held, sales, saved };
  }

  async function showList(title, intro, empty, load) {
    const list = $('.wmbz-list');
    $('#wmbz-title').textContent = title;
    $('.wmbz-deals p').textContent = intro;
    list.textContent = 'Looking…';
    if (!$('.wmbz-deals').open) $('.wmbz-deals').showModal();
    const run = showList.run = {}; // a slow answer must not land in a list opened later
    let rows;
    try {
      rows = await load();
    } catch (err) { rows = [`${err.message}. Close this and try again.`]; }
    if (run === showList.run) list.replaceChildren(...(rows.length ? rows : [empty]));
  }

  const showDeals = () => showList('Shop deals', 'Bazaar items that cost less than a Torn City shop pays. Tap one to see who is selling it.',
    'Nothing is selling below shop price right now.', async () => shopDeals(...await prices()).map(dealRow));

  const showSales = () => showList('Sell to shops', "Your items that a Torn City shop pays more for than you'd get in your bazaar. Tap one to check today's price and go to the shop, where this list shows everything to sell there. Weapons and armor with a special bonus can be worth much more, so check those first. Torn updates your item list about every 15 minutes, so something you just sold elsewhere can still show.",
    'No shop pays more for anything you have right now.', async () => {
      const { held, sales } = await findSales();
      const rows = sales.map(saleRow);
      if (held.length) {
        const p = document.createElement('p');
        p.textContent = `Hidden because you just sold them: ${held.map(d => d.name).join(', ')}. Any you still have come back when Torn updates your list, in about 15 minutes.`;
        rows.push(p);
      }
      return rows;
    });

  const now = () => Math.floor(Date.now() / 1000);
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* the lists just won't remember it */ } }
  const loadWent = () => load(WENT) || {};

  function listRow(name, gain, detail, open) {
    const row = document.createElement('div');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = '<b></b><i></i><span></span>';
    [name, gain, detail].forEach((t, i) => { btn.children[i].textContent = t; });
    const out = document.createElement('div');
    out.className = 'wmbz-links';
    out.setAttribute('role', 'status');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      out.textContent = 'Looking…';
      try { out.replaceChildren(...await open()); } catch (err) { out.textContent = `${err.message}. Try again.`; }
      btn.disabled = false;
    });
    row.append(btn, out);
    return row;
  }

  const shopLink = shop => (SHOPS[shop.shop] ? [linkTo([`Go to ${shop.shop}`, SHOPS[shop.shop]])] : []);

  function dealRow(d) {
    const pays = d.shop.sell_price;
    return listRow(d.name, `+${money(pays - d.low)} each`, `${money(d.low)} in a bazaar, ${money(pays)} at ${d.shop.shop}`, async () => {
      const cheap = (await FETCH.bazaar(d.id)).offers.filter(o => o.price > 0 && o.price < pays).slice(0, 5);
      if (!cheap.length) return ['Gone. Someone else got there first.'];
      return [...cheap.map(o => linkTo([`Buy ${o.qty.toLocaleString('en-US')} at ${money(o.price)}, make ${money((pays - o.price) * o.qty)}`, o.url])), ...shopLink(d.shop)];
    });
  }

  function saleRow(d) {
    const pays = d.shop.sell_price;
    return listRow(`${d.name} x${d.qty.toLocaleString('en-US')}`, `+${money((pays - d.here) * d.qty)}`, `${money(pays)} each at ${d.shop.shop}, about ${money(d.here)} in your bazaar`, async () => {
      const { low, worth, missing } = await lookup(d.id);
      const price = low ? undercutPrice(low.price, cfg) : 0;
      const note = missing ? ` Couldn't check the ${missing}.` : '';
      if (price >= pays) return [`Keep it for your bazaar: you'd get ${money(price)} each there now.${note}`];
      const today = price < 1 ? 'No bazaar price to compare right now.' : `You'd get ${money(price)} each in your bazaar now.`;
      const careful = worth > pays ? ` The market value is ${money(worth)}, so waiting for a buyer could pay more.` : '';
      const go = shopLink(d.shop);
      for (const a of go) {
        a.target = ''; // same tab, so going back from the shop lands on this list
        a.addEventListener('click', () => store(REOPEN, now()));
      }
      return [`${today}${careful}${note}`, ...go];
    });
  }

  // On a shop's own page: what to sell there, and the way back to the full list.
  function shopPanel(shop) {
    let saved = load(SALES);
    const panel = document.createElement('section');
    panel.className = 'wmbz-shop';
    panel.setAttribute('aria-label', 'Sell here');
    panel.innerHTML = '<button type="button" class="wmbz-head" aria-expanded="true"></button><div class="wmbz-list"></div><div class="wmbz-links"><a>Back to my list</a></div>';
    const [head, list, foot] = panel.children;
    const box = document.createElement('div');
    box.className = 'wmbz-in';
    box.append(panel);
    const place = () => { const page = document.querySelector('.content-wrapper'); if (page && !page.contains(box)) page.prepend(box); };
    foot.firstChild.href = 'https://www.torn.com/bazaar.php#/add'; // same tab: the bazaar reopens the list
    foot.firstChild.addEventListener('click', () => store(REOPEN, now()));
    head.addEventListener('click', () => {
      if (!saved) return find();
      list.hidden = !list.hidden;
      store(SHUT, list.hidden);
      head.setAttribute('aria-expanded', String(!list.hidden));
    });
    list.hidden = load(SHUT) === true;
    head.setAttribute('aria-expanded', String(!list.hidden));
    const sold = ids => { store(WENT, { ...loadWent(), ...Object.fromEntries(ids.map(id => [id, now()])) }); draw(); };

    function draw() {
      const left = sellHere(saved, shop, loadWent(), saved.at); // stays up for the whole visit
      const any = saved.items.some(i => i.shop === shop);
      head.textContent = !any ? 'Nothing of yours to sell here' : left.length ? `Sell here: ${left.length} item${left.length > 1 ? 's' : ''}, +${money(left.reduce((n, i) => n + i.gain, 0))}` : 'All sold here';
      list.replaceChildren(...left.map(i => {
        const row = document.createElement('div');
        row.innerHTML = '<b></b><i></i><span></span><button type="button">Sold</button>';
        [`${i.name} x${i.qty.toLocaleString('en-US')}`, `+${money(i.gain)}`, `Pays ${money(i.pays)} each`].forEach((t, n) => { row.children[n].textContent = t; });
        row.lastChild.setAttribute('aria-label', `${i.name} sold`);
        row.lastChild.addEventListener('click', () => sold([i.id]));
        return row;
      }));
      mark(left);
    }

    // Outline the matching rows in Torn's own list, and cross off an item once its row was there and is gone.
    const seen = new Set();
    function mark(left) {
      const theirs = document.querySelector('.sell-items-list');
      if (!theirs) return;
      const wanted = new Set(left.map(i => i.id));
      const here = new Set();
      for (const li of theirs.querySelectorAll('li[data-item]')) {
        const id = Number(li.dataset.item);
        here.add(id);
        li.classList.toggle('wmbz-pick', wanted.has(id));
      }
      const gone = [...seen].filter(id => wanted.has(id) && !here.has(id));
      here.forEach(id => seen.add(id));
      if (gone.length) sold(gone);
    }

    let timer;
    new MutationObserver(ms => {
      if (ms.every(m => panel.contains(m.target))) return;
      place();
      clearTimeout(timer);
      timer = setTimeout(() => saved && mark(sellHere(saved, shop, loadWent(), saved.at)), 1000); // let Torn finish redrawing its list
    }).observe(document.body, { childList: true, subtree: true });
    place();

    // No list from the last hour: make one here, so any way into the shop works.
    async function find() {
      if (head.disabled) return;
      head.disabled = true;
      head.textContent = 'Checking your items…';
      try { saved = (await findSales()).saved; draw(); } catch (err) { head.textContent = `${err.message}. Tap to try again.`; }
      head.disabled = false;
    }
    if (saved && now() - saved.at < 3600) draw();
    else { saved = null; find(); }
  }

  // Coming back from a shop: open the list again, without what was sold.
  function reopen() {
    if (document.hidden || !(now() - load(REOPEN) < 3600)) return;
    try { localStorage.removeItem(REOPEN); } catch (e) { return; }
    showSales();
  }

  let hideMs = 8000;
  const hideLater = () => { clearTimeout(say.timer); say.timer = setTimeout(() => { msg.hidden = true; }, hideMs); };

  function say(text, warn, links = []) {
    $('[role=status]').textContent = text;
    $('.wmbz-links').replaceChildren(...links.map(linkTo));
    hideMs = links.length ? 30000 : 8000;
    msg.classList.toggle('warn', !!warn);
    msg.hidden = false;
    msg.style.cssText = '';
    hideLater();
    try { const p = JSON.parse(localStorage.getItem(SPOT)); if (p) moveMsg(p.x, p.y); } catch (e) { /* keep the default spot */ }
    // Step aside if it would cover the button you may need to tap again.
    const m = msg.getBoundingClientRect(), b = tapped && tapped.getBoundingClientRect();
    if (b && m.left < b.right && m.right > b.left && m.top < b.bottom && m.bottom > b.top) {
      moveMsg(m.left, b.bottom + 8 + m.height > window.innerHeight ? b.top - m.height - 8 : b.bottom + 8);
    }
  }

  function moveMsg(x, y) {
    x = Math.max(0, Math.min(x, window.innerWidth - msg.offsetWidth));
    y = Math.max(0, Math.min(y, window.innerHeight - msg.offsetHeight));
    Object.assign(msg.style, { left: `${x}px`, top: `${y}px`, transform: 'none' });
    return { x, y };
  }

  msg.lastChild.addEventListener('click', () => { msg.hidden = true; });
  msg.addEventListener('pointerdown', e => {
    if (e.target.closest('a, button')) return;
    const r = msg.getBoundingClientRect();
    clearTimeout(say.timer);
    msg.setPointerCapture(e.pointerId);
    msg.onpointermove = m => {
      const spot = moveMsg(r.left + m.clientX - e.clientX, r.top + m.clientY - e.clientY);
      try { localStorage.setItem(SPOT, JSON.stringify(spot)); } catch (err) { /* it just won't be remembered */ }
    };
    msg.onpointerup = msg.onpointercancel = () => {
      msg.onpointermove = msg.onpointerup = msg.onpointercancel = null;
      hideLater();
    };
  });

  const style = document.createElement('style');
  style.textContent = `
.wmbz-host{display:flex!important;align-items:center;gap:4px}
.wmbz-host>.t-overflow{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wmbz-btns{display:flex;flex:none;gap:6px;margin:0 6px 0 auto;position:relative;z-index:5}
.wmbz-btns button,:is(#wmbz,.wmbz-in) form button{font:bold 13px/1 Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmbz-btns button{min-width:48px;height:30px;padding:0 8px}
.wmbz-btns button+button{color:#ffb627;background:#17160f;box-shadow:inset 0 0 0 1px #ffb627}
.wmbz-btns button:disabled{opacity:.6}
.wmbz-top i{font-style:normal}
.wmbz-top{float:right;white-space:nowrap}
.wmbz-top button{display:inline-block;min-width:32px;min-height:32px;padding:0 6px;font:bold 13px/1.2 Arial,sans-serif;color:#74c0fc;background:none;border:0;cursor:pointer}
.wmbz-top:not(.wmbz-manage) button:nth-child(3),.wmbz-manage button:nth-child(-n+2){display:none}
.wmbz-manage{display:flex;align-items:center;height:1lh}
.wmbz-manage button:nth-child(3){color:#17160f;background:#ffb627;border-radius:4px;padding:0 10px}
@media (max-width:480px){.wmbz-top button{padding:0 4px;font-size:12px}.wmbz-top span{display:none}.wmbz-top button:first-letter{text-transform:uppercase}}
@media (max-width:380px){.wmbz-top i{display:none}}
#wmbz,.wmbz-in{font:14px/1.4 Arial,sans-serif;color:#ede7d3}
:is(#wmbz,.wmbz-in) [hidden]{display:none!important}
:is(#wmbz,.wmbz-in) .wmbz-msg{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:99999;box-sizing:border-box;width:min(480px,calc(100vw - 24px));display:flex;align-items:center;gap:8px;padding:12px 6px 12px 16px;font-size:18px;background:#17160f;border:1px solid #57523f;border-left:5px solid #b5e35c;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.6);cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
:is(#wmbz,.wmbz-in) .wmbz-msg.warn{border-left-color:#ff5f3c}
:is(#wmbz,.wmbz-in) .wmbz-body{flex:1;min-width:0}
:is(#wmbz,.wmbz-in) .wmbz-links{display:flex;flex-wrap:wrap;gap:8px}
:is(#wmbz,.wmbz-in) .wmbz-links a{display:flex;align-items:center;min-height:44px;margin-top:10px;padding:0 12px;box-sizing:border-box;font:bold 15px/1.2 Arial,sans-serif;color:#17160f;background:#ffb627;border-radius:4px;text-decoration:none}
:is(#wmbz,.wmbz-in) .wmbz-msg a+a,:is(#wmbz,.wmbz-in) .wmbz-list a:last-child{color:#ffb627;background:none;box-shadow:inset 0 0 0 1px #ffb627}
:is(#wmbz,.wmbz-in) .wmbz-msg button{flex:none;width:44px;height:44px;font-size:18px;color:inherit;background:none;border:0;cursor:pointer}
:is(#wmbz,.wmbz-in) dialog{width:min(340px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;margin:auto;padding:16px;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-radius:6px}
:is(#wmbz,.wmbz-in) dialog::backdrop{background:rgba(0,0,0,.6)}
:is(#wmbz,.wmbz-in) fieldset{margin:0 0 14px;padding:0;border:0}
:is(#wmbz,.wmbz-in) legend{padding:0;font-weight:bold}
:is(#wmbz,.wmbz-in) p{margin:0 0 14px;color:#b5ae98}
:is(#wmbz,.wmbz-in) .wmbz-err{color:#ff8f75}
:is(#wmbz,.wmbz-in) label{display:block;margin-bottom:14px}
:is(#wmbz,.wmbz-in) fieldset label{display:flex;align-items:center;gap:10px;min-height:44px;margin:0}
:is(#wmbz,.wmbz-in) label span{display:flex;gap:8px}
:is(#wmbz,.wmbz-in) input,:is(#wmbz,.wmbz-in) select{box-sizing:border-box;width:100%;height:44px;margin-top:4px;padding:0 10px;font-size:16px;color:#17160f;background:#fff;border:0;border-radius:4px}
:is(#wmbz,.wmbz-in) input[type=checkbox]{width:22px;height:22px;margin:0;accent-color:#ffb627}
:is(#wmbz,.wmbz-in) select{width:72px;flex:none}
:is(#wmbz,.wmbz-in) form button{width:100%;height:44px}
:is(#wmbz,.wmbz-in) .wmbz-deals{width:min(480px,calc(100vw - 24px))}
:is(#wmbz,.wmbz-in) .wmbz-deals b{font-size:16px}
:is(#wmbz,.wmbz-in) .wmbz-list{max-height:55vh;overflow:auto;margin-bottom:14px}
:is(#wmbz,.wmbz-in) .wmbz-list>div{padding:4px 0 10px;border-top:1px solid #2d2b22}
:is(#wmbz,.wmbz-in) .wmbz-list button{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 10px;height:auto;min-height:44px;padding:8px 0;font:14px/1.3 Arial,sans-serif;text-align:left;color:#ede7d3;background:none}
:is(#wmbz,.wmbz-in) .wmbz-list i{font-style:normal;font-weight:bold;color:#b5e35c}
:is(#wmbz,.wmbz-in) .wmbz-list span{width:100%;color:#b5ae98}
:is(#wmbz,.wmbz-in) .wmbz-list a{margin-top:4px}
:is(#wmbz,.wmbz-in) .wmbz-shop{clear:both;box-sizing:border-box;margin:8px 0;padding:0 12px 10px;background:#17160f;border:1px solid #57523f;border-left:4px solid #ffb627;border-radius:5px}
:is(#wmbz,.wmbz-in) .wmbz-head{display:block;width:100%;min-height:44px;padding:0;font:bold 16px/1.3 Arial,sans-serif;text-align:left;color:#ffb627;background:none;border:0;cursor:pointer}
:is(#wmbz,.wmbz-in) .wmbz-head::after{content:'▴';float:right}
:is(#wmbz,.wmbz-in) .wmbz-head[aria-expanded=false]::after{content:'▾'}
:is(#wmbz,.wmbz-in) .wmbz-shop .wmbz-list{max-height:28vh;margin:0}
:is(#wmbz,.wmbz-in) .wmbz-shop .wmbz-list>div{display:grid;grid-template-columns:1fr auto;gap:0 12px;align-items:center;padding:6px 0}
:is(#wmbz,.wmbz-in) .wmbz-shop .wmbz-list i{text-align:right}
:is(#wmbz,.wmbz-in) .wmbz-shop .wmbz-list button{justify-content:center;align-content:center;min-width:72px;padding:0 12px;font-weight:bold;color:#ffb627;border:1px solid #ffb627;border-radius:4px;cursor:pointer}
:is(#wmbz,.wmbz-in) .wmbz-shop .wmbz-links a{flex:1;justify-content:center;margin-top:8px}
.wmbz-pick{outline:2px solid #ffb627!important;outline-offset:-2px}`;
  document.head.appendChild(style);
  document.body.appendChild(ui);

  if (!location.pathname.endsWith('/bazaar.php')) {
    const shop = shopAt(location.href);
    if (shop) shopPanel(shop);
    return;
  }

  [showDeals, showSales].forEach((show, i) => links.children[i].addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); show(); }));
  links.children[2].addEventListener('click', async e => {
    e.preventDefault();
    e.stopPropagation();
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '…';
    try { await updatePrices(btn); } catch (err) { say(`${err.message}. Try again.`, true); }
    btn.textContent = 'Update prices';
    btn.disabled = false;
  });
  links.lastChild.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    for (const k of Object.keys(DEFAULTS)) $(`[name=${k}]`).value = cfg[k];
    ui.querySelectorAll('[name=from]').forEach(b => { b.checked = cfg.from.includes(b.value); });
    $('.wmbz-err').hidden = true;
    $('dialog').showModal();
  });
  $('fieldset').addEventListener('change', () => { $('.wmbz-err').hidden = true; });
  $('form').addEventListener('submit', e => {
    const f = new FormData($('form'));
    if (!f.has('from')) { e.preventDefault(); $('.wmbz-err').hidden = false; return; }
    cfg = cleanCfg({ ...Object.fromEntries(f), from: f.getAll('from') });
    try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { say("Couldn't save. These settings last until you leave the page.", true); }
  });

  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
  addButtons();
  if (!location.search.includes('userId')) { // your own bazaar
    reopen();
    window.addEventListener('pageshow', reopen);
    document.addEventListener('visibilitychange', reopen);
  }
})();
