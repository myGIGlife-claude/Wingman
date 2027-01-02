// ==UserScript==
// @name         Wingman Company
// @namespace    ocrp.torn
// @version      1.1.0
// @description  Torn PDA: a Fill button on your company's stock page that splits the free storage so everything lasts the same number of days, and how long each employee has been away. Never orders for you.
// @match        https://www.torn.com/companies.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (your company's employees) with your Torn PDA key. Nothing is sent anywhere else.
 * Fill only types amounts into the boxes when you tap it. You check them and tap Order yourself.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-company.test.mjs) ---- */

  // The last number in a cell: phone rows put a label in front ("Sold daily: 1,234").
  function lastNumber(text) {
    const m = String(text ?? '').match(/\d[\d,]*/g);
    return m ? Number(m.at(-1).replace(/,/g, '')) : NaN;
  }

  // How many of each to order so that all of them run out on the same day. Items already above that get none.
  // items: [{ stock, sold }], sold = sold yesterday.
  function fillPlan(items, free) {
    const none = { days: 0, amounts: items.map(() => 0) };
    if (!(free > 0)) return none;
    let group = items.filter(i => i.sold > 0);
    let days = 0;
    while (group.length) {
      days = (free + group.reduce((n, i) => n + i.stock, 0)) / group.reduce((n, i) => n + i.sold, 0);
      const low = group.filter(i => i.stock <= i.sold * days);
      if (low.length === group.length) break;
      group = low;
    }
    if (!group.length) return none;
    return { days, amounts: items.map(i => (group.includes(i) ? Math.max(0, Math.floor(i.sold * days - i.stock + 1e-6)) : 0)) };
  }

  const DAY = 86400;
  function away(seconds) {
    const s = Math.max(0, seconds), n = s >= DAY ? [Math.floor(s / DAY), 'day'] : s >= 3600 ? [Math.floor(s / 3600), 'hour'] : [Math.floor(s / 60), 'minute'];
    return {
      text: n[0] ? `${n[0]} ${n[1]}${n[0] === 1 ? '' : 's'}` : '',
      level: s >= 2 * DAY ? 'no' : s >= DAY ? 'fair' : 'easy',
    };
  }

  if (typeof document === 'undefined') {
    module.exports = { lastNumber, fillPlan, away };
    return;
  }
  if (window.wingmanCompany) return;
  window.wingmanCompany = true;

  /* ---- helpers ---- */

  const now = () => Math.floor(Date.now() / 1000);

  async function torn(path) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('This script needs Torn PDA');
    const r = await Promise.race([
      window.PDA_httpGet(`https://api.torn.com/v2/${path}?key=${PDA_KEY}&comment=Wingman`),
      new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 15 seconds')), 15000)),
    ]);
    let d;
    try { d = JSON.parse(r.responseText); } catch { throw new Error('Unexpected answer'); }
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  // Every panel folds: tap its title and only that line stays. The choice is kept. Same code in each script, since each one installs alone.
  function foldable(box, name, key) {
    if (!document.getElementById('wm-fold-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'wm-fold-css', textContent: `
.wm-fold{flex:1!important;width:100%;min-width:max-content;min-height:44px!important;margin:0!important;padding:0!important;font:bold 16px/1.3 Arial,sans-serif!important;justify-content:flex-start!important;text-align:left!important;color:#ffb627!important;background:none!important;border:0!important;box-shadow:none!important;cursor:pointer}
.wm-fold::before{content:'\\25BE';display:inline-block;width:20px}
.wm-shut .wm-fold::before{content:'\\25B8'}
.wm-shut{padding-top:0!important;padding-bottom:0!important}
.wm-shut>:not(.wm-fold,:has(>.wm-fold)),.wm-shut>*>.wm-fold~*{display:none!important}` }));
    const title = Object.assign(document.createElement('button'), { type: 'button', className: 'wm-fold', textContent: name });
    const show = shut => { box.classList.toggle('wm-shut', shut); title.setAttribute('aria-expanded', String(!shut)); };
    title.onclick = () => {
      const shut = !box.classList.contains('wm-shut');
      try { localStorage.setItem(`wmfold:${key}`, shut ? '1' : ''); } catch { /* private mode: folds for now only */ }
      show(shut);
    };
    let shut = false;
    try { shut = localStorage.getItem(`wmfold:${key}`) === '1'; } catch { /* starts open */ }
    show(shut);
    return title;
  }
  function panel(name, ...kids) {
    const note = el('p');
    note.setAttribute('role', 'status');
    const box = el('section', { className: 'wmco' });
    box.append(el('header', {}, foldable(box, name, name), ...kids), note);
    box.setAttribute('aria-label', name);
    return { box, say: text => { if (note.textContent !== text) note.textContent = text; } };
  }
  function mark(e, name, value) {
    if (e.getAttribute(name) !== value) e.setAttribute(name, value);
  }

  /* ---- stock ---- */

  const stock = panel('Wingman stock', el('button', { type: 'button', textContent: 'Fill', onclick: () => {
    try { fill(); } catch (err) { console.warn('Wingman Company:', err); stock.say('Could not read this page. Nothing more was filled in.'); }
  } }));
  const stockForm = () => [...document.querySelectorAll('form')].find(f => f.querySelector('.storage-capacity') && f.querySelector('.stock-list'));

  function setInput(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    for (const type of ['input', 'keyup', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
  }

  function fill() {
    const form = stockForm();
    // Torn adds what is typed to the shown amount; data-initial is the amount without it.
    const [used, max] = [...form.querySelectorAll('.storage-capacity > *')].map(e => lastNumber(e.dataset.initial || e.textContent)).filter(n => !Number.isNaN(n));
    const rows = [...form.querySelectorAll('.stock-list > li:not(.total):not(.quantity)')].map(li => ({
      input: li.querySelector('.quantity input:not([type=hidden])') || li.querySelector('input:not([type=hidden])'),
      stock: lastNumber(li.querySelector('.stock')?.textContent),
      sold: lastNumber(li.querySelector('.sold-daily')?.textContent),
    })).filter(r => r.input);
    if (max === undefined || !rows.length || rows.some(r => Number.isNaN(r.sold))) { stock.say('Could not read the stock list. Nothing was filled in.'); return; }
    const blind = rows.some(r => Number.isNaN(r.stock)); // then split by sales alone
    if (blind) rows.forEach(r => { r.stock = 0; });
    const free = max - used;
    if (free <= 0) { stock.say('Your storage is full.'); return; }
    if (!rows.some(r => r.sold > 0)) { stock.say('Nothing sold yesterday, so there is nothing to go by.'); return; }
    const plan = fillPlan(rows, free);
    rows.forEach((r, i) => setInput(r.input, plan.amounts[i] ? String(plan.amounts[i]) : ''));
    const total = plan.amounts.reduce((a, b) => a + b, 0).toLocaleString();
    stock.say(`${total} filled in, ${blind ? 'split by yesterday\'s sales' : `about ${plan.days.toFixed(1)} days of stock`}. Check it, then order.`);
  }

  /* ---- employees ---- */

  const staff = panel('Wingman activity');
  const staffRows = () => [...document.querySelectorAll('#employees li[data-user], .employee-list > li[data-user]')].filter(li => li.dataset.user);
  let people = null;
  let tried = 0;
  let failed = '';

  async function readStaff() {
    tried = now();
    try {
      people = new Map((await torn('company/employees')).employees.map(e => [String(e.id), { name: e.name, last: e.last_action.timestamp }]));
      failed = '';
    } catch (err) { failed = `Could not read activity (${err.message}).`; }
    later();
  }

  function drawStaff(rows) {
    if (now() - tried >= 300) readStaff();
    const list = rows[0].parentNode;
    if (staff.box.nextSibling !== list) list.before(staff.box);
    const gone = [];
    for (const li of people ? rows : []) {
      const p = people.get(li.dataset.user);
      if (!p) continue;
      const a = away(now() - p.last);
      mark(li, 'data-wmco-away', a.text ? `Active ${a.text} ago` : 'Active now');
      mark(li, 'data-wmco-level', a.level);
      if (a.level !== 'easy') gone.push({ ...p, text: a.text });
    }
    gone.sort((a, b) => a.last - b.last);
    staff.say(failed || (!people ? 'Loading…' : gone.length ? `Away a day or more: ${gone.map(p => `${p.name} (${p.text})`).join(', ')}` : 'Everyone was active in the last day.'));
  }

  /* ---- start ---- */

  document.head.append(el('style', { textContent: `
.wmco{font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;box-sizing:border-box;text-align:left;margin:0 0 10px;padding:10px 12px;border-left:4px solid #ffb627;border-radius:4px;clear:both}
.wmco *{box-sizing:border-box}
.wmco header{display:flex;align-items:center;gap:8px}
.wmco p{margin:6px 0 0;color:#ede7d3;overflow-wrap:anywhere}
.wmco p:empty{display:none}
.wmco button{min-height:44px;padding:0 22px;font:bold 14px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmco button:focus-visible{outline:2px solid #fff;outline-offset:2px}
[data-wmco-away]::after{content:attr(data-wmco-away);display:block;clear:both;padding:3px 10px;font:bold 12px/1.3 Arial,sans-serif;color:#10240a;background:#8fd07c}
[data-wmco-level=fair]::after{color:#2a1d00;background:#ffd166}
[data-wmco-level=no]::after{color:#fff;background:#b3261e}` }));

  function draw() {
    const form = stockForm();
    if (form && stock.box.nextSibling !== form) form.before(stock.box);
    const rows = staffRows();
    if (rows.length && rows.some(li => li.offsetParent)) drawStaff(rows);
  }
  let timer = 0;
  function later() { timer ||= setTimeout(() => { timer = 0; try { draw(); } catch (err) { console.warn('Wingman Company:', err); } }, 200); }
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('hashchange', later);
  setInterval(() => { if (!document.hidden) later(); }, 60000);
  later();
})();
