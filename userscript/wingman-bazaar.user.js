// ==UserScript==
// @name         Wingman Bazaar
// @namespace    ocrp.torn
// @version      1.0.0
// @description  Torn PDA: adds a Fill button to each item on "Add items to your bazaar". Finds the lowest price on the item market and in bazaars, undercuts it by your $ or %, and fills in all but the number you keep. You check it and tap Torn's own button.
// @match        https://www.torn.com/bazaar.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (item market, your player id) and weav3r.dev (other players' bazaars; only the item number is sent).
 * It only fills in boxes on the page you are viewing. It never clicks, ticks or submits anything.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.
  const STORE = 'wmbz:cfg';
  const DEFAULTS = { undercut: 1, unit: '$', keep: 1 };

  /* ---- rules (tested in wingman-bazaar.test.mjs) ---- */

  // Lowest price over both sources; bazaar listings of your own don't count, or you'd undercut yourself.
  function findLowest(market, bazaar, myId) {
    const all = [
      ...market.map(l => ({ price: l.price, from: 'item market' })),
      ...bazaar.filter(l => l.player_id !== myId).map(l => ({ price: l.price, from: 'bazaar' })),
    ].filter(l => l.price > 0);
    return all.reduce((a, b) => (a && a.price <= b.price ? a : b), null);
  }

  function undercutPrice(price, cfg) {
    return Math.floor(cfg.unit === '%' ? price * (100 - cfg.undercut) / 100 : price - cfg.undercut);
  }

  // Phones show "x12 Xanax", wide screens "Xanax x12". No count shown means one.
  function ownedCount(text) {
    const t = text.trim().replace(/\s+/g, ' ');
    const m = t.match(/^x([\d,]+)(?!\S)/) || t.match(/\sx([\d,]+)$/);
    return m ? Number(m[1].replace(/,/g, '')) : 1;
  }

  function cleanCfg(c) {
    const num = (v, max, d) => (v !== '' && v != null && Number(v) >= 0 && Number(v) <= max ? Number(v) : d);
    const unit = c.unit === '%' ? '%' : '$';
    return {
      unit,
      undercut: num(c.undercut, unit === '%' ? 99 : 1e12, DEFAULTS.undercut),
      keep: Math.floor(num(c.keep, 1e9, DEFAULTS.keep)),
    };
  }

  if (typeof document === 'undefined') { module.exports = { findLowest, undercutPrice, ownedCount, cleanCfg }; return; }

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
    const d = await getJSON(`https://api.torn.com/v2/${path}?key=${PDA_KEY}&comment=Wingman`);
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  async function bazaars(id) {
    const d = await getJSON(`https://weav3r.dev/api/marketplace/${id}`);
    if (d.error === 'Item not found') return { listings: [] };
    if (!Array.isArray(d.listings)) throw new Error('Bazaar prices unavailable');
    return d;
  }

  async function lookup(id) {
    if (!myId) myId = await torn('user/basic').then(d => d.profile.id, () => null);
    const [m, b] = await Promise.allSettled([torn(`market/${id}/itemmarket`), bazaars(id)]);
    if (m.status === 'rejected' && b.status === 'rejected') throw m.reason;
    const im = m.value && m.value.itemmarket;
    return {
      low: findLowest((im && im.listings) || [], (b.value && b.value.listings) || [], myId),
      worth: (b.value && b.value.market_price) || (im && im.item && im.item.average_price) || 0,
      missing: m.status === 'rejected' ? 'item market' : b.status === 'rejected' ? 'bazaars' : '',
    };
  }

  /* ---- page ---- */

  const money = n => '$' + n.toLocaleString('en-US');

  function setInput(el, value) {
    el.value = String(value);
    for (const type of ['input', 'keyup', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  }

  function rowText(row) {
    const c = row.querySelector('.name-wrap').cloneNode(true);
    c.querySelectorAll('.wmbz-fill').forEach(e => e.remove());
    return c.textContent;
  }

  async function fill(row, btn) {
    const id = Number((row.querySelector('.image-wrap img').src.match(/\/(\d+)\//) || [])[1]);
    const prices = row.querySelectorAll('.price input');
    const qty = row.querySelector('.amount input:not([type="checkbox"])'); // single items have a tick box instead
    if (!id || !prices.length) return say("Couldn't read this row. Torn may have changed the page.", true);
    if (row.querySelector('.image-wrap[class*="glow-"]')) return say('This item has a special bonus, so the normal price would be too low. Price it yourself.', true);

    const owned = ownedCount(rowText(row));
    const sell = owned - cfg.keep;
    if (qty && sell < 1) return say(`You have ${owned} and keep ${cfg.keep}, so there is nothing to sell.`, true);

    const { low, worth, missing } = await lookup(id);
    const note = missing ? ` Couldn't check ${missing}.` : '';
    if (!low) return say(`Nobody is selling this right now, so there is no price to undercut.${note}`, true);
    const price = undercutPrice(low.price, cfg);
    if (price < 1) return say(`The lowest price is ${money(low.price)}. Your undercut is bigger than that.`, true);
    // One joke listing could make you sell for almost nothing, so a very low price takes a second tap.
    if (price < worth / 2 && btn.dataset.ok !== String(price)) {
      btn.dataset.ok = String(price);
      btn.textContent = 'Use it?';
      return say(`Careful: ${money(price)} is under half the market value of ${money(worth)}. Tap again to use it anyway.${note}`, true);
    }

    prices.forEach(el => { el.value = String(price); }); // Torn keeps a hidden twin of the price box
    setInput(prices[0], price);
    if (qty) setInput(qty, sell);
    delete btn.dataset.ok;
    btn.textContent = 'Filled';
    say(`${qty ? `${sell.toLocaleString('en-US')} at ${money(price)}` : `${money(price)}. Tick the box to add it`}. Lowest: ${money(low.price)} (${low.from}).${note}`, !!missing);
  }

  function addButtons() {
    const rows = document.querySelectorAll('ul.items-cont li.clearfix:not(.disabled)');
    for (const row of rows) {
      const name = row.querySelector('.title-wrap .name-wrap');
      if (!name || row.querySelector('.wmbz-fill') || !row.querySelector('.price input') || !row.querySelector('.image-wrap img')) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wmbz-fill';
      btn.textContent = 'Fill';
      btn.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation(); // the row itself opens the item details
        btn.disabled = true;
        btn.textContent = '…';
        try { await fill(row, btn); } catch (err) { say(`${err.message}. Try again.`, true); }
        if (btn.textContent === '…') btn.textContent = 'Fill';
        btn.disabled = false;
      });
      name.appendChild(btn);
    }
    ui.hidden = !document.querySelector('.wmbz-fill');
  }

  const ui = document.createElement('div');
  ui.id = 'wmbz';
  ui.hidden = true;
  ui.innerHTML = `<div class="wmbz-msg" role="status" hidden></div>
    <button type="button" class="wmbz-open"></button>
    <dialog aria-label="Bazaar settings"><form method="dialog">
      <label>Undercut by<span><input name="undercut" type="number" inputmode="decimal" min="0" step="any" required>
        <select name="unit" aria-label="Dollars or percent"><option>$</option><option>%</option></select></span></label>
      <label>Keep this many of each item<input name="keep" type="number" inputmode="numeric" min="0" step="1" required></label>
      <button>Save</button></form></dialog>`;
  const $ = sel => ui.querySelector(sel);

  function say(text, warn) {
    const m = $('.wmbz-msg');
    m.textContent = text;
    m.classList.toggle('warn', !!warn);
    m.hidden = false;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { m.hidden = true; }, 8000);
  }

  function showCfg() {
    const under = cfg.unit === '%' ? `${cfg.undercut}%` : money(cfg.undercut);
    $('.wmbz-open').textContent = `⚙ ${under} under · keep ${cfg.keep}`;
  }

  const style = document.createElement('style');
  style.textContent = `
.wmbz-fill,#wmbz button{font:bold 13px/1 Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmbz-fill{float:right;min-width:52px;height:30px;padding:0 8px;margin:1px 6px 0;position:relative;z-index:5}
.wmbz-fill:disabled{opacity:.6}
#wmbz{position:fixed;left:10px;right:10px;bottom:120px;z-index:99999;pointer-events:none;font:14px/1.4 Arial,sans-serif;color:#ede7d3}
#wmbz[hidden],#wmbz [hidden]{display:none}
#wmbz>*{pointer-events:auto}
#wmbz .wmbz-msg{max-width:420px;margin-bottom:8px;padding:10px 12px;background:#17160f;border:1px solid #2d2b22;border-left:3px solid #b5e35c;border-radius:4px}
#wmbz .wmbz-msg.warn{border-left-color:#ff5f3c}
#wmbz .wmbz-open{min-height:44px;padding:0 12px;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-left:3px solid #ffb627}
#wmbz dialog{width:min(320px,calc(100vw - 32px));box-sizing:border-box;margin:auto;padding:16px;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-radius:6px}
#wmbz dialog::backdrop{background:rgba(0,0,0,.6)}
#wmbz label{display:block;margin-bottom:14px}
#wmbz label span{display:flex;gap:8px}
#wmbz input,#wmbz select{box-sizing:border-box;width:100%;height:44px;margin-top:4px;padding:0 10px;font-size:16px;color:#17160f;background:#fff;border:0;border-radius:4px}
#wmbz select{width:72px;flex:none}
#wmbz form button{width:100%;height:44px}`;
  document.head.appendChild(style);
  document.body.appendChild(ui);
  showCfg();

  $('.wmbz-open').addEventListener('click', () => {
    for (const k of Object.keys(DEFAULTS)) $(`[name=${k}]`).value = cfg[k];
    $('dialog').showModal();
  });
  $('form').addEventListener('submit', () => {
    cfg = cleanCfg(Object.fromEntries(new FormData($('form'))));
    try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { say("Couldn't save. These settings last until you leave the page.", true); }
    showCfg();
  });

  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
  addButtons();
})();
