// ==UserScript==
// @name         Wingman Item Lock
// @namespace    wingman.torn
// @version      1.0.0
// @description  Torn PDA: a lock on every item you can put up for sale. A locked item can't get an amount or a price on the item market or in your bazaar, so you never sell it by mistake.
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @match        https://www.torn.com/bazaar.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Works only on the page you are viewing and sends nothing anywhere. It empties the boxes of a locked item and never fills in or submits anything.
 * The list of locked items is kept on this device.
 */

(function () {
  'use strict';

  const STORE = 'wmlk:items';

  /* ---- rules (tested in wingman-lock.test.mjs) ---- */

  const idFrom = src => Number(/\/(\d+)\/[^/]*$/.exec(src || '')?.[1]) || null;
  const filled = value => /[1-9]/.test(value || ''); // Torn writes an empty box as nothing or 0
  function read(text) { try { const a = JSON.parse(text); return new Set(Array.isArray(a) ? a.filter(n => Number.isInteger(n) && n > 0) : []); } catch { return new Set(); } }

  if (typeof document === 'undefined') {
    module.exports = { idFrom, filled, read };
    return;
  }
  if (window.wingmanLock) return;
  window.wingmanLock = true;

  const load = () => { try { return read(localStorage.getItem(STORE)); } catch { return new Set(); } };
  let locked = load();

  const MARKET = location.pathname.endsWith('/page.php');
  const ROWS = MARKET ? '[class*="itemRow___"]' : 'ul.items-cont li.clearfix';
  const BOXES = MARKET ? '[class*="amountInputWrapper___"],[class*="priceInputWrapper___"]' : '.amount,.price';
  const NAME = MARKET ? '[class*="title___"]' : '.title-wrap .name-wrap';
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0"/><path class="wmlk-shut" d="M16 8v3"/></svg>';

  function empty(input) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ''); // Torn's React boxes ignore a plain input.value = ''
    for (const type of ['input', 'keyup', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
  }

  function apply(row) {
    const id = idFrom(row.querySelector('img')?.getAttribute('src')), boxes = row.querySelectorAll(BOXES), name = row.querySelector(NAME);
    if (!id || !boxes.length || !name) return;
    const on = locked.has(id);
    let btn = row.querySelector('.wmlk');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'wmlk'; btn.innerHTML = ICON;
      btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggle(Number(btn.dataset.id)); }); // the row itself opens the item details
      name.append(btn);
    }
    // Torn reuses rows for other items, so this is set every time.
    if (btn.dataset.id !== String(id)) btn.dataset.id = id;
    if (btn.getAttribute('aria-pressed') !== String(on)) { btn.setAttribute('aria-pressed', on); btn.setAttribute('aria-label', on ? 'Locked. Unlock this item' : 'Lock this item'); }
    row.toggleAttribute('data-wmlk', on);
    for (const box of boxes) {
      const ticked = box.querySelector('input[type="checkbox"]:checked'); // a single item you already ticked: you untick it yourself
      if (on) for (const i of box.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"])')) if (filled(i.value)) empty(i);
      const shut = on && !ticked;
      if (shut) { if (!box.inert) { box.inert = true; box.dataset.wmlkBox = ''; } }
      else if ('wmlkBox' in box.dataset) { box.inert = false; delete box.dataset.wmlkBox; }
    }
  }

  function toggle(id) {
    locked = load(); // another open page may have changed it
    if (!locked.delete(id)) locked.add(id);
    try { localStorage.setItem(STORE, JSON.stringify([...locked])); } catch { /* lasts until you leave the page */ }
    draw();
  }

  // On "View my listings" a locked item can still be repriced or taken down.
  const draw = () => { if (!/viewListing/i.test(location.hash)) document.querySelectorAll(ROWS).forEach(apply); };

  document.head.append(Object.assign(document.createElement('style'), { textContent: `
.wmlk{display:inline-flex!important;align-items:center;justify-content:center;flex:none;width:36px;height:32px;margin:0 4px;padding:0;vertical-align:middle;color:#b5ae98;background:none;border:0;border-radius:4px;cursor:pointer}
.wmlk:focus-visible{outline:2px solid #fff}
.wmlk[aria-pressed=true]{color:#17160f;background:#ffb627}
.wmlk[aria-pressed=false] .wmlk-shut{display:none}
[data-wmlk-box]{opacity:.35}
[data-wmlk] .wmbz-btns{display:none!important}` }));

  let soon = 0;
  new MutationObserver(() => { soon ||= setTimeout(() => { soon = 0; draw(); }, 100); }).observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (!document.hidden) draw(); }, 1000); // Torn's own "fill all" changes boxes without changing the page
  draw();
})();
