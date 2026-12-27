// ==UserScript==
// @name         Wingman Gear Compare
// @namespace    ocrp.torn
// @version      2.4.0
// @description  Torn PDA: adds a compare button to each weapon and armor piece in the auction house and on the item market. Shows it side by side with the gear you have equipped, cheaper ones that are as good as yours, and what the closest matches cost in bazaars, on the item market and at auction.
// @match        https://www.torn.com/amarket.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (your equipped gear, item market, auctions, item stats) and weav3r.dev (who sells the item, and which weapons match yours; only the item, bonus name, weapon slot and your weapon's damage and accuracy are sent).
 * It only reads the page you are viewing. It never clicks, bids, buys or submits anything. The buttons to listings are plain links.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-auction.test.mjs) ---- */

  const STATS = ['damage', 'accuracy', 'armor'];

  // Torn's hover text: "<b>Puncture</b><br/>17% chance of ignoring armor".
  function readBonus(title) {
    const m = (title || '').match(/<b>\s*([^<]+?)\s*<\/b>(.*)/is);
    if (!m) return null;
    const text = m[2].replace(/<[^>]+>/g, ' ').trim();
    const n = text.match(/\d+(\.\d+)?/);
    return { title: m[1], value: n ? Number(n[0]) : 0, description: text };
  }

  const readBid = text => Number(((text || '').match(/\$\s*([\d,]+)/) || ['', '0'])[1].replace(/,/g, ''));

  // One shape for the item on the page, equipped gear, listings and past sales.
  const spec = d => ({
    ...Object.fromEntries(STATS.map(k => [k, (d.stats && d.stats[k]) || 0])),
    bonuses: (d.bonuses || []).map(b => ({ title: b.title, value: b.value, description: b.description || '' })),
  });

  const bonusOf = (s, title) => s.bonuses.find(b => b.title.toLowerCase() === title.toLowerCase());

  // 0 is identical. A missing bonus outweighs any stat gap, and the bonus roll counts more than the stats.
  function distance(mine, other) {
    let d = 0;
    for (const b of mine.bonuses) {
      const o = bonusOf(other, b.title);
      d += o ? 3 * Math.abs(o.value - b.value) / Math.max(b.value, 1) : 100;
    }
    d += 100 * other.bonuses.filter(b => !bonusOf(mine, b.title)).length;
    for (const k of STATS) if (mine[k]) d += Math.abs(other[k] - mine[k]) / mine[k];
    return d;
  }

  // Closest first, and only ones that share a bonus (or have none, like the auction item).
  function closest(mine, offers, max) {
    return offers.filter(o => o.price > 0 && (mine.bonuses.length ? mine.bonuses.some(b => bonusOf(o.spec, b.title)) : !o.spec.bonuses.length))
      .map(o => ({ ...o, d: distance(mine, o.spec) })).sort((a, b) => a.d - b.d || a.price - b.price).slice(0, max);
  }

  // Names of the stats and shared bonuses where a is higher than b.
  const higher = (a, b) => [
    ...[...STATS, 'coverage'].filter(k => (a[k] || 0) > (b[k] || 0)),
    ...a.bonuses.filter(x => x.value > (bonusOf(b, x.title) || { value: Infinity }).value).map(x => x.title),
  ];

  // Cheaper than the price, with every stat at least as high as yours. The ones that also match your bonus come first.
  function cheaper(worn, offers, price) {
    const ok = offers.filter(o => o.price > 0 && o.price < price && [...STATS, 'coverage'].every(k => (o.spec[k] || 0) >= (worn[k] || 0))).sort((a, b) => a.price - b.price);
    const full = o => worn.bonuses.every(b => (bonusOf(o.spec, b.title) || { value: -1 }).value >= b.value);
    return { same: ok.filter(full), other: ok.filter(o => !full(o)) };
  }

  const and = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');

  // The table against your gear, in words.
  function gearSummary(item, worn) {
    const up = higher(item, worn), down = higher(worn, item);
    const differ = item.bonuses.some(b => !bonusOf(worn, b.title)) || worn.bonuses.some(b => !bonusOf(item, b.title));
    return [
      up.length && `This one has higher ${and(up)}.`,
      down.length && `Yours has higher ${and(down)}.`,
      !up.length && !down.length && (differ ? 'The stats are the same.' : 'Same stats and bonuses as yours.'),
      differ && 'The bonuses are different, so that part is your call.',
    ].filter(Boolean).join(' ');
  }

  const bonusText = b => `${b.title} ${b.value || ''}`.trim();

  const sameStats = (a, b) => STATS.every(k => Math.abs(a[k] - b[k]) < 0.011);
  const sameItem = (a, b) => sameStats(a, b) && !a.bonuses.concat(b.bonuses).some(x => (bonusOf(a, x.title) || {}).value !== (bonusOf(b, x.title) || {}).value);

  // Weapons say their slot. Armor doesn't, so it comes from the body part it covers most.
  const PARTS = { Head: 'head', Heart: 'body', Stomach: 'body', Chest: 'body', Arm: 'body', Throat: 'body', Groin: 'legs', Leg: 'legs', Hand: 'hands', Foot: 'feet' };
  const coverageOf = i => (i.details && i.details.coverage) || [];
  function slotOf(i) {
    const top = coverageOf(i).filter(c => PARTS[c.name]).reduce((a, b) => (a && a.value >= b.value ? a : b), null);
    return top ? PARTS[top.name] : (i.details && i.details.category) || null;
  }

  if (typeof document === 'undefined') { module.exports = { readBonus, readBid, spec, closest, cheaper, gearSummary, sameItem, slotOf }; return; }

  /* ---- data ---- */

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

  // A weapon with two bonuses is searched once for each. An item that turns up twice is kept once.
  async function perBonus(item, uidOf, search) {
    const lists = await Promise.all(item.spec.bonuses.map(b => search(encodeURIComponent(b.title))));
    return [...new Map(lists.flat().map(x => [String(uidOf(x)), x])).values()];
  }

  async function market(item) {
    // Torn filters by bonus for weapons only. Limit is Torn's maximum; listings come cheapest first.
    const search = bonus => torn(`market/${item.id}/itemmarket?limit=100${bonus ? `&bonus=${bonus}` : ''}`).then(d => d.itemmarket.listings.filter(l => l.item_details));
    const found = item.weapon && item.spec.bonuses.length ? await perBonus(item, l => l.item_details.uid, search) : await search();
    return found.map(l => ({
      uid: l.item_details.uid, price: l.price, spec: spec(l.item_details), from: 'Item market', url: `page.php?sid=ItemMarket#/market/view=search&itemID=${item.id}`,
    }));
  }

  // weav3r says which bazaars have it; Torn gives the exact stats.
  async function bazaars(item) {
    let found;
    if (item.weapon && item.spec.bonuses.length) {
      const weapons = await perBonus(item, w => w.uid, async bonus => {
        const d = await getJSON(`https://weav3r.dev/api/ranked-weapons?tab=weapons&weaponName=${encodeURIComponent(item.name)}&bonus1=${bonus}`);
        if (!Array.isArray(d.weapons)) throw new Error('Bazaar prices unavailable');
        return d.weapons;
      });
      found = weapons.filter(w => w.source === 'bazaar' && w.itemId === item.id).map(w => ({ uid: w.uid, price: w.price, player: w.playerId, seen: Date.parse(w.lastUpdated) / 1000 }));
    } else {
      const d = await getJSON(`https://weav3r.dev/api/marketplace/${item.id}`);
      if (d.error === 'Item not found') return [];
      if (!Array.isArray(d.listings)) throw new Error('Bazaar prices unavailable');
      found = d.listings.filter(l => l.uid).map(l => ({ uid: l.uid, price: l.price, player: l.player_id, seen: l.last_checked }));
    }
    found = found.slice(0, 25); // shortcut: Torn's limit for one stats request, add a second request if good matches go missing
    if (!found.length) return [];
    const { itemdetails } = await torn(`torn/${found.map(f => f.uid).join(',')}/itemdetails`);
    const byUid = new Map([].concat(itemdetails).map(i => [String(i.uid), i]));
    return found.filter(f => byUid.has(String(f.uid))).map(f => ({
      uid: f.uid, price: f.price, spec: spec(byUid.get(String(f.uid))), from: `Bazaar, seen ${ago(f.seen)}`, url: bazaarUrl(f.player, item.id),
    }));
  }

  const bazaarUrl = (player, id) => `bazaar.php?userId=${player}&itemId=${id}&highlight=1#/`;

  // Any weapon with a bonus in your weapon's slot, at least as strong as yours, cheapest 20.
  async function ranked(worn, bonus) {
    const d = await getJSON(`https://weav3r.dev/api/ranked-weapons?tab=weapons&weaponType=${worn.slot}&minDamage=${worn.spec.damage}&minAccuracy=${worn.spec.accuracy}${bonus ? `&bonus1=${encodeURIComponent(bonus)}` : ''}`);
    if (!Array.isArray(d.weapons)) throw new Error('Weapon search unavailable');
    return d.weapons.map(w => {
      const bazaar = w.source === 'bazaar';
      return {
        uid: w.uid, name: w.itemName, price: w.price,
        spec: spec({ stats: { damage: Number(w.damage), accuracy: Number(w.accuracy) }, bonuses: Object.values(w.bonuses || {}).map(b => ({ ...b, title: b.bonus })) }),
        from: `${bazaar ? 'Bazaar' : 'Item market'}, seen ${ago(Date.parse(w.lastUpdated) / 1000)}`,
        url: bazaar ? bazaarUrl(w.playerId, w.itemId) : `page.php?sid=ItemMarket#/market/view=search&itemID=${w.itemId}`,
      };
    });
  }

  // Everything on sale that could replace your gear.
  // shortcut: plain weapons and armor are only checked for the item you wear and the one you tapped, search each item in the slot if that finds too little
  async function likeYours(worn) {
    const own = { id: worn.id, name: worn.name, weapon: worn.spec.damage > 0, spec: worn.spec };
    const named = list => list.map(o => ({ ...o, name: worn.name, spec: { ...o.spec, coverage: worn.spec.coverage } }));
    const res = await Promise.allSettled([
      ...(own.weapon ? [ranked(worn), ...worn.spec.bonuses.map(b => ranked(worn, b.title))] : []),
      bazaars(own).then(named), market(own).then(named),
    ]);
    return { offers: res.flatMap(x => x.value || []), failed: res.some(x => x.status === 'rejected') };
  }

  async function sales(item) {
    const { auctionhouse } = await torn(`market/${item.id}/auctionhouse?limit=100`);
    return auctionhouse.filter(a => a.item.stats && a.bids > 0).map(a => ({ price: a.price, spec: spec(a.item), from: `Sold ${ago(a.timestamp)}` }));
  }

  const ongoing = item => torn(`market/${item.id}/auctionhouse?cat=ongoing&limit=100`).then(d => d.auctionhouse.filter(a => a.item.stats).map(a => ({
    price: a.price, spec: spec(a.item), from: `${a.bids ? `${a.bids} bid${a.bids === 1 ? '' : 's'}` : 'No bids yet'}, ends in ${span(a.timestamp - Date.now() / 1000)}`,
  })));

  // What you wear in the slot this item goes in, or null when that slot is empty.
  async function equipped(item) {
    const gear = (await torn('user/equipment')).equipment.filter(g => g.stats);
    if (!gear.length) return null;
    const { items } = await torn(`torn/${[...new Set([item.id, ...gear.map(g => g.id)])].join(',')}/items`);
    const info = id => items.find(i => i.id === id) || {};
    const slot = slotOf(info(item.id));
    if (!slot) throw new Error('Unknown slot');
    const mine = gear.find(g => slotOf(info(g.id)) === slot);
    const coverage = id => (coverageOf(info(id)).find(c => c.name === 'Full Body') || { value: 0 }).value;
    return mine ? { id: mine.id, slot, name: mine.name, spec: { ...spec(mine), coverage: coverage(mine.id) }, coverage: coverage(item.id) } : null;
  }

  /* ---- page ---- */

  const money = n => '$' + n.toLocaleString('en-US');

  function span(sec) {
    const h = sec / 3600;
    if (h < 1) return 'under an hour';
    const [n, unit] = h < 48 ? [Math.floor(h), 'hour'] : [Math.floor(h / 24), 'day'];
    return `${n} ${unit}${n === 1 ? '' : 's'}`;
  }
  const ago = sec => `${span(Date.now() / 1000 - sec)} ago`;

  const onMarket = location.pathname === '/page.php';
  const ROWS = onMarket ? '#item-market-root [class*="itemTile___"]' : '.items-list > li[id]';

  // An item market tile shows two numbers for a weapon (damage, accuracy) and one for armor.
  function readTile(tile) {
    const img = tile.querySelector('img[src*="/items/"]');
    const id = Number(((img && img.src.match(/\/items\/(\d+)\//)) || [])[1]);
    const n = [...tile.querySelectorAll('[class*="property___"] [class*="value___"]')].map(e => parseFloat(e.textContent) || 0);
    if (!id || !n[0]) return null;
    const bonuses = [...tile.querySelectorAll('[data-bonus-attachment-title]')].map(e => ({
      title: e.dataset.bonusAttachmentTitle, value: Number(((e.dataset.bonusAttachmentDescription || '').match(/\d+(\.\d+)?/) || [0])[0]), description: e.dataset.bonusAttachmentDescription,
    }));
    const name = tile.querySelector('[class*="name___"]');
    const price = tile.querySelector('[class*="priceAndTotal___"]');
    return {
      id, name: (name && name.textContent.trim()) || img.alt, weapon: n.length > 1, bid: readBid(price && price.textContent),
      spec: spec({ stats: n.length > 1 ? { damage: n[0], accuracy: n[1] } : { armor: n[0] }, bonuses }),
    };
  }

  function readRow(row) {
    if (onMarket) return readTile(row);
    const img = row.querySelector('img.torn-item, img[src*="/items/"]');
    const id = Number(((img && img.src.match(/\/items\/(\d+)\//)) || [])[1]);
    const name = row.querySelector('.item-name');
    const stat = k => { const e = row.querySelector(`.bonus-attachment-item-${k}-bonus + .label-value`); return e ? parseFloat(e.textContent) || 0 : 0; };
    const s = { damage: stat('damage'), accuracy: stat('accuracy'), armor: stat('defence') };
    if (!id || !name || !(s.damage || s.armor)) return null; // other items have no stats to compare
    const bonuses = [...row.querySelectorAll('.iconsbonuses [title]')].map(e => readBonus(e.getAttribute('title'))).filter(Boolean);
    const bid = row.querySelector('.c-bid-wrap, [class*="c-bid"]');
    return { id, name: name.textContent.trim(), weapon: s.damage > 0, bid: readBid(bid && bid.textContent), spec: spec({ stats: s, bonuses }) };
  }

  const REF = onMarket ? 'this one' : 'the bid';

  function gap(price, bid) {
    const diff = price - bid;
    return diff ? `${money(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${REF}` : `same as ${REF}`;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  const ui = el('dialog');
  ui.id = 'wmac';
  ui.setAttribute('aria-labelledby', 'wmac-title');
  ui.innerHTML = '<form method="dialog"><b id="wmac-title"></b><p class="wmac-mine"></p><div class="wmac-list" role="status"></div><button>Close</button></form>';
  const $ = sel => ui.querySelector(sel);

  const LABELS = { damage: 'Damage', accuracy: 'Accuracy', armor: 'Armor', coverage: 'Coverage' };
  const num = n => (n ? String(Math.round(n * 100) / 100) : '–');

  const info = el('dialog');
  info.setAttribute('aria-labelledby', 'wmac-info-title');
  info.innerHTML = '<form method="dialog"><b id="wmac-info-title">What the bonuses do</b><div class="wmac-list"></div><button>Back</button></form>';
  ui.append(info);

  // The bonus names as a button. It opens what they do, next to the other items in the list ([name, spec] each).
  function bonusButton(s, items) {
    if (!s.bonuses.length) return el('span', '', 'No bonus');
    const b = el('button', 'wmac-bonus', s.bonuses.map(bonusText).join(', '));
    b.type = 'button';
    b.addEventListener('click', () => {
      info.querySelector('.wmac-list').replaceChildren(...items.flatMap(([name, x]) => [
        el('h5', '', name),
        ...(x.bonuses.length ? x.bonuses.flatMap(y => [el('p', 'wmac-say', bonusText(y)), el('p', '', y.description || 'Torn gave no description.')]) : [el('p', '', 'No bonus')]),
      ]));
      info.showModal();
    });
    return b;
  }

  const wornPair = worn => (worn ? [[`Your ${worn.name}`, worn.spec]] : []);

  function table(head, rows) {
    const t = el('table');
    const tr = el('tr');
    tr.append(...head.map(h => { const c = el(h ? 'th' : 'td', '', h); if (h) c.scope = 'col'; return c; }));
    t.append(tr, ...rows);
    return t;
  }

  // One row per stat, the higher number marked.
  function gearTable(item, worn) {
    const line = (label, a, b, d) => {
      const tr = el('tr');
      const th = el('th', '', label);
      th.scope = 'row';
      tr.append(th, el('td', d > 0 ? 'up' : '', a), el('td', d < 0 ? 'up' : '', b));
      return tr;
    };
    const both = [['This one', item], ...wornPair(worn)];
    const bonus = line('Bonus', '', '', 0);
    bonus.children[1].append(bonusButton(item, both));
    bonus.children[2].append(bonusButton(worn.spec, both));
    return table(['', 'This one', `Your ${worn.name}`], [
      ...Object.keys(LABELS).filter(k => item[k] || worn.spec[k]).map(k => line(LABELS[k], num(item[k]), num(worn.spec[k]), (item[k] || 0) - (worn.spec[k] || 0))),
      bonus,
    ]);
  }

  // The tapped item on top, then the matches, so every column reads straight down.
  function offerTable(item, offers, worn, top = { price: item.bid, spec: item.spec, from: 'This one' }) {
    const stats = STATS.filter(k => top.spec[k]);
    const base = [['This one', item.spec], ...wornPair(worn)];
    const line = (o, cls) => {
      const tr = el('tr', cls);
      const price = el('td');
      const a = el(o.url ? 'a' : 'b', '', o.price ? money(o.price) : o.name || 'No price');
      if (o.url) {
        a.href = `https://www.torn.com/${o.url}`;
        a.target = '_blank'; // a new Torn PDA tab when tabs are on
      }
      price.append(a);
      if (o.price && o.name) price.append(el('span', '', o.name));
      price.append(bonusButton(o.spec, cls ? base : [[`${o.name ? `${o.name}, ` : ''}${money(o.price)}, ${o.from}`, o.spec], ...base]), el('small', '', o.from));
      tr.append(price, ...stats.map(k => el('td', '', num(o.spec[k]))));
      return tr;
    };
    return table(['Price and bonus', ...stats.map(k => LABELS[k])], [line(top, 'this'), ...offers.map(o => line(o))]);
  }

  let run;
  async function compare(row) {
    const mine = run = {}; // a slow answer must not land in a list opened later
    const item = readRow(row);
    const list = $('.wmac-list');
    if (!item) return;
    $('#wmac-title').textContent = item.name;
    const head = () => { $('.wmac-mine').textContent = item.bid ? (onMarket ? `Price: ${money(item.bid)}` : `Current bid: ${money(item.bid)} (it can still go up)`) : 'No price found.'; };
    head();
    list.textContent = 'Looking…';
    ui.showModal();
    let out;
    try {
      const missing = [];
      const running = ongoing(item);
      const wearing = equipped(item);
      wearing.catch(() => {}); // reported below
      running.catch(() => {}); // reported below
      if (!onMarket && !item.spec.bonuses.length) { // the page may hide the bonus text, so find this auction by its stats
        const hit = (await running.catch(() => [])).find(o => sameStats(o.spec, item.spec));
        if (hit) item.spec.bonuses = hit.spec.bonuses; else missing.push("this item's bonus (it may be too new), so these compare with plain ones");
      }
      const res = await Promise.allSettled([wearing, bazaars(item), market(item), running, sales(item), wearing.then(w => (w && item.bid ? likeYours(w) : null))]);
      if (res.every(r => r.status === 'rejected')) throw res[0].reason;
      ['your equipped gear', 'bazaars', 'the item market', 'other auctions', 'past auctions'].forEach((n, i) => { if (res[i].status === 'rejected') missing.push(n); });
      const [worn, baz, mkt, live, sold] = res.map((r, i) => r.value || (i ? [] : null));
      const like = res[5].value;
      if (like && like.failed) missing.push('every seller for cheaper ones');
      const isThis = o => sameItem(o.spec, item.spec);
      const onSale = [...baz, ...(onMarket ? mkt.filter(o => !(o.price === item.bid && isThis(o))) : mkt)];
      const auctions = onMarket ? live : live.filter(o => !isThis(o));
      out = [];
      if (missing.length) out.push(el('p', 'wmac-warn', `Couldn't check ${missing.join(' or ')}.`));
      if (res[0].status === 'fulfilled') {
        out.push(el('h4', '', 'Is it better than yours?'));
        if (worn) {
          const mineSpec = { ...item.spec, coverage: worn.coverage };
          out.push(el('p', 'wmac-say', gearSummary(mineSpec, worn.spec)), gearTable(mineSpec, worn));
        } else out.push(el('p', 'wmac-say', 'You have nothing equipped in this slot.'));
      }
      if (item.spec.bonuses.length || (worn && worn.spec.bonuses.length)) out.push(el('p', '', 'Tap any bonus to see what it does.'));
      if (like) {
        const here = onSale.map(o => ({ ...o, name: item.name, spec: { ...o.spec, coverage: worn.coverage } }));
        const { same, other } = cheaper(worn.spec, [...new Map([...like.offers, ...here].map(o => [String(o.uid), o])).values()], item.bid);
        const best = same[0];
        const yours = { name: `Your ${worn.name}`, spec: worn.spec, from: 'Equipped now' };
        out.push(el('h4', '', 'Cheaper and as good as yours'), el('p', 'wmac-say', best
          ? `Best deal: ${best.name} for ${money(best.price)}, ${gap(best.price, item.bid)}.`
          : `Nothing cheaper than ${REF} matches or beats your ${worn.name} on everything.`));
        if (best) out.push(offerTable(item, same.slice(0, 4), worn, yours));
        if (other.length) out.push(el('h5', '', 'Same or better stats, weaker or different bonus'), offerTable(item, other.slice(0, 4), worn, yours));
        if (best || other.length) out.push(el('p', '', 'Listings seen days ago may be gone.'));
      }
      const groups = [
        ['On sale now', 'on sale', onSale],
        ['In other auctions now', '', auctions],
        ['Already sold at auction', 'sold at auction', sold],
      ].map(([title, label, offers]) => ({ title, label, near: closest(item.spec, offers, 4) }));
      out.push(el('h4', '', 'Is the price good?'));
      const says = groups.filter(g => g.label && g.near.length && g.near[0].d < 100) // 100 or more: its bonuses differ, so the price says little
        .map(g => el('p', 'wmac-say', `Closest match ${g.label}: ${money(g.near[0].price)}${item.bid ? `, ${gap(g.near[0].price, item.bid)}` : ''}.`));
      out.push(...(says.length ? says : [el('p', 'wmac-say', `No ${item.name} with the same bonus found on sale or in recent sales.`)]));
      for (const g of groups) out.push(el('h5', '', g.title), g.near.length ? offerTable(item, g.near, worn) : el('p', '', 'None like this one.'));
      if (groups.some(g => g.near.some(o => o.url))) out.push(el('p', '', 'Closest matches come first. Tap a yellow price to see that listing.'));
    } catch (err) { out = [`${err.message}. Close this and try again.`]; }
    if (mine !== run) return;
    head();
    list.replaceChildren(...out);
  }

  function addButtons() {
    for (const row of document.querySelectorAll(ROWS)) {
      if (row.querySelector('.wmac-btn') || !readRow(row)) continue;
      const btn = el('button', onMarket ? 'wmac-btn wmac-tile' : 'wmac-btn', 'Compare');
      btn.setAttribute('aria-label', 'Compare with your gear and other listings');
      btn.type = 'button';
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation(); // the row itself may open the item details
        compare(row);
      });
      row.append(btn);
    }
  }

  const style = el('style');
  style.textContent = `
.wmac-btn{clear:both;display:block;box-sizing:border-box;width:calc(100% - 16px);min-height:36px;margin:4px 8px 8px;font:bold 13px/1 Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmac-btn.wmac-tile{position:absolute;left:8px;right:8px;bottom:6px;width:auto;min-height:30px;margin:0;color:#ffb627;background:#17160f;border:1px solid #ffb627}
/* room under the price; :has() because the page rewrites the tile's own classes */
[class*="itemTile___"]:has(>.wmac-tile){position:relative;height:auto!important;max-height:none!important;padding-bottom:42px!important}
:has(>[class*="itemTile___"]>.wmac-tile){height:auto!important;max-height:none!important}
#wmac,#wmac dialog{width:min(480px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;margin:auto;padding:16px;font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-radius:6px}
#wmac::backdrop,#wmac dialog::backdrop{background:rgba(0,0,0,.6)}
#wmac #wmac-title,#wmac #wmac-info-title{font-size:18px}
#wmac p{margin:4px 0 10px;color:#b5ae98}
#wmac .wmac-say{color:#ede7d3;font-size:15px}
#wmac .wmac-warn{color:#ff8f75}
#wmac h4{margin:18px 0 4px;font-size:17px;color:#ffb627}
#wmac h5{margin:14px 0 2px;font-size:14px;color:#ede7d3}
#wmac .wmac-list{max-height:62vh;overflow:auto;margin-bottom:14px}
#wmac table{width:100%;font-size:14px;border-collapse:collapse;font-variant-numeric:tabular-nums}
#wmac th,#wmac td{padding:8px 8px 8px 0;border-top:1px solid #2d2b22;text-align:left;vertical-align:top;color:#ede7d3;font-weight:normal}
#wmac th{color:#b5ae98}
#wmac tr:first-child>*{border-top:0;font-size:13px}
#wmac td.up{color:#b5e35c;font-weight:bold}
#wmac td.up::after{content:" ▲"}
#wmac tr.this td{background:#2d2b22}
#wmac tr.this td:first-child{box-shadow:-6px 0 #2d2b22}
#wmac td b,#wmac td a{font-weight:bold}
#wmac td a{display:block;margin:-8px 0 0;padding:8px 0 0;color:#ffb627;text-decoration:underline}
#wmac .wmac-bonus{display:block;min-height:36px;padding:4px 0;font:inherit;text-align:left;color:#ffb627;background:none;border:0;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}
#wmac td span,#wmac td small{display:block}
#wmac td small{font-size:12px;color:#b5ae98}
#wmac form>button{width:100%;height:44px;font:bold 14px/1 Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}`;
  document.head.appendChild(style);
  document.body.appendChild(ui);

  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
  addButtons();
})();
