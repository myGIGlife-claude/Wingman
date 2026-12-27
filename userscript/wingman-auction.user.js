// ==UserScript==
// @name         Wingman Auction Item Compare
// @namespace    ocrp.torn
// @version      1.0.0
// @description  Torn PDA: adds a Compare button to each weapon and armor piece in the auction house. Shows the closest matches on sale in bazaars and on the item market, what similar ones sold for at auction, and how far each price is from the current bid.
// @match        https://www.torn.com/amarket.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (item market, auctions, item stats) and weav3r.dev (which bazaars sell the item; only the item and bonus name are sent).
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
    const n = m[2].replace(/<[^>]+>/g, ' ').match(/\d+(\.\d+)?/);
    return { title: m[1], value: n ? Number(n[0]) : 0 };
  }

  const readBid = text => Number(((text || '').match(/\$\s*([\d,]+)/) || ['', '0'])[1].replace(/,/g, ''));

  // One shape for the auction row, listings and past sales.
  const spec = d => ({
    ...Object.fromEntries(STATS.map(k => [k, (d.stats && d.stats[k]) || 0])),
    rarity: d.rarity || '',
    bonuses: (d.bonuses || []).map(b => ({ title: b.title, value: b.value })),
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

  // Every bonus and stat at least as high as the auction item's.
  const asGood = (mine, s) => mine.bonuses.every(b => (bonusOf(s, b.title) || { value: -1 }).value >= b.value) && STATS.every(k => s[k] >= mine[k]);

  const cheapestAsGood = (mine, offers) => offers.filter(o => o.price > 0 && asGood(mine, o.spec)).reduce((a, b) => (a && a.price <= b.price ? a : b), null);

  if (typeof document === 'undefined') { module.exports = { readBonus, readBid, spec, closest, cheapestAsGood }; return; }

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
      price: l.price, spec: spec(l.item_details), from: 'Item market', url: `page.php?sid=ItemMarket#/market/view=search&itemID=${item.id}`,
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
      price: f.price, spec: spec(byUid.get(String(f.uid))), from: `Bazaar, seen ${ago(f.seen)}`, url: `bazaar.php?userId=${f.player}&itemId=${item.id}&highlight=1#/`,
    }));
  }

  async function sales(item) {
    const { auctionhouse } = await torn(`market/${item.id}/auctionhouse?limit=100`);
    return auctionhouse.filter(a => a.item.stats && a.bids > 0).map(a => ({ price: a.price, spec: spec(a.item), from: `Sold ${ago(a.timestamp)}` }));
  }

  // If the page hides the bonus text, find this auction in Torn's own list by its stats.
  async function bonusesFromTorn(item) {
    const { auctionhouse } = await torn(`market/${item.id}/auctionhouse?cat=ongoing&limit=100`);
    const hit = auctionhouse.map(a => spec(a.item)).find(s => STATS.every(k => Math.abs(s[k] - item.spec[k]) < 0.011));
    return hit ? hit.bonuses : null;
  }

  /* ---- page ---- */

  const money = n => '$' + n.toLocaleString('en-US');

  function ago(sec) {
    const h = (Date.now() / 1000 - sec) / 3600;
    if (h < 1) return 'under an hour ago';
    const [n, unit] = h < 48 ? [Math.floor(h), 'hour'] : [Math.floor(h / 24), 'day'];
    return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  }

  function readRow(row) {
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

  const describe = s => [
    ...s.bonuses.map(b => `${b.title} ${b.value || ''}`.trim()),
    s.damage && `${s.damage.toFixed(1)} damage`, s.accuracy && `${s.accuracy.toFixed(1)} accuracy`, s.armor && `${s.armor.toFixed(1)} armor`, s.rarity,
  ].filter(Boolean).join(', ');

  function gap(price, bid) {
    if (!bid) return '';
    const diff = price - bid;
    if (!diff) return 'same as the bid';
    const pct = Math.round(Math.abs(diff) / bid * 100);
    return `${money(Math.abs(diff))} (${pct}%) ${diff > 0 ? 'above' : 'below'} the bid`;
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

  function offerRow(o, bid) {
    const row = el('div', 'wmac-row');
    row.append(el('b', '', money(o.price)), el('i', bid && o.price < bid ? 'less' : 'more', gap(o.price, bid)), el('span', '', describe(o.spec)), el('span', '', o.from));
    if (o.url) {
      const a = el('a', '', 'See it');
      a.href = `https://www.torn.com/${o.url}`;
      a.target = '_blank'; // a new Torn PDA tab when tabs are on
      row.append(a);
    }
    return row;
  }

  let run;
  async function compare(row) {
    const mine = run = {}; // a slow answer must not land in a list opened later
    const item = readRow(row);
    const list = $('.wmac-list');
    if (!item) return;
    $('#wmac-title').textContent = item.name;
    const head = () => { $('.wmac-mine').textContent = `This one: ${describe(item.spec)}. ${item.bid ? `Bid: ${money(item.bid)}.` : 'No bid amount found.'}`; };
    head();
    list.textContent = 'Looking…';
    ui.showModal();
    let out;
    try {
      const missing = [];
      if (!item.spec.bonuses.length) {
        const b = await bonusesFromTorn(item).catch(() => null);
        if (b) item.spec.bonuses = b; else missing.push("this item's bonus (it may be too new), so these compare with plain ones");
      }
      const res = await Promise.allSettled([bazaars(item), market(item), sales(item)]);
      if (res.every(r => r.status === 'rejected')) throw res[0].reason;
      ['bazaars', 'the item market', 'past auctions'].forEach((n, i) => { if (res[i].status === 'rejected') missing.push(n); });
      const [baz, mkt, sold] = res.map(r => r.value || []);
      const onSale = [...baz, ...mkt];
      const best = cheapestAsGood(item.spec, onSale);
      out = [el('p', 'wmac-best', best
        ? `Cheapest on sale that's as good or better: ${money(best.price)}${item.bid ? `, ${gap(best.price, item.bid)}` : ''}.`
        : 'Nothing found on sale that matches or beats it on every stat.')];
      if (missing.length) out.push(el('p', 'wmac-warn', `Couldn't check ${missing.join(' or ')}.`));
      for (const [title, offers, none] of [['On sale now, closest first', onSale, 'No similar ones found.'], ['Sold at auction, closest first', sold, 'No similar ones in the last 100 sales.']]) {
        const near = closest(item.spec, offers, 6);
        out.push(el('h4', '', title), ...(near.length ? near.map(o => offerRow(o, item.bid)) : [el('p', '', none)]));
      }
    } catch (err) { out = [`${err.message}. Close this and try again.`]; }
    if (mine !== run) return;
    head();
    list.replaceChildren(...out);
  }

  function addButtons() {
    for (const row of document.querySelectorAll('.items-list > li[id]')) {
      if (row.querySelector('.wmac-btn') || !readRow(row)) continue;
      const btn = el('button', 'wmac-btn', 'Compare prices');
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
#wmac{width:min(480px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;margin:auto;padding:16px;font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-radius:6px}
#wmac::backdrop{background:rgba(0,0,0,.6)}
#wmac #wmac-title{font-size:18px}
#wmac p{margin:4px 0 10px;color:#b5ae98}
#wmac .wmac-best{color:#ede7d3;font-weight:bold}
#wmac .wmac-warn{color:#ff8f75}
#wmac h4{margin:14px 0 4px;font-size:15px;color:#ffb627}
#wmac .wmac-list{max-height:62vh;overflow:auto;margin-bottom:14px}
#wmac .wmac-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;padding:8px 0;border-top:1px solid #2d2b22}
#wmac .wmac-row b{font-size:16px}
#wmac .wmac-row i{font-style:normal;color:#ff8f75}
#wmac .wmac-row i.less{color:#b5e35c}
#wmac .wmac-row span{width:100%;color:#b5ae98}
#wmac .wmac-row a{display:flex;align-items:center;min-height:44px;margin-top:4px;padding:0 14px;box-sizing:border-box;font-weight:bold;color:#ffb627;border:1px solid #ffb627;border-radius:4px;text-decoration:none}
#wmac form>button{width:100%;height:44px;font:bold 14px/1 Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}`;
  document.head.appendChild(style);
  document.body.appendChild(ui);

  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
  addButtons();
})();
