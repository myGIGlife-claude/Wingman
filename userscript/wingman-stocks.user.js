// ==UserScript==
// @name         Wingman Stocks
// @namespace    wingman.torn
// @version      1.1.0
// @description  Torn PDA: shows which stock benefits are ready to collect, when the next ones come, and which benefit pays itself back soonest. Never buys or sells.
// @match        https://www.torn.com/page.php?sid=stocks*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com only: stock prices, your shares and item values. It never buys, sells or collects.
 * Pay-back time leaves out price changes of the stock itself. You get the shares' money back when you sell.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-stocks.test.mjs) ---- */

  // What one payout is worth in dollars, or null when it has no market price (energy, nerve, a random property).
  function worth(text, prices) {
    const cash = /^\$([\d,]+)$/.exec(text);
    if (cash) return Number(cash[1].replace(/,/g, ''));
    const item = /^(\d+)x (.+)$/.exec(text);
    return item && prices[item[2]] > 0 ? item[1] * prices[item[2]] : null;
  }
  // Every next benefit block takes twice the shares of the one before.
  const sharesFor = (need, blocks) => need * (2 ** blocks - 1);
  const blocks = (need, shares) => Math.floor(Math.log2(shares / need + 1) + 1e-9);

  // Your stocks with a benefit, the ready ones first.
  function mine(stocks, owned) {
    return owned.flatMap(o => {
      const s = stocks.find(x => x.id === o.id);
      if (!s || s.bonus.passive || !(o.shares >= s.bonus.requirement)) return [];
      return [{ acr: s.acronym, what: s.bonus.description, times: blocks(s.bonus.requirement, o.shares), ready: o.bonus.available, days: Math.max(0, o.bonus.frequency - o.bonus.progress) }];
    }).sort((a, b) => b.ready - a.ready || a.days - b.days);
  }
  // The next block of each stock that pays money or items: what it still costs and after how many days it has paid that back.
  function best(stocks, owned, prices) {
    return stocks.flatMap(s => {
      const pay = s.bonus.passive ? null : worth(s.bonus.description, prices);
      if (!pay) return [];
      const have = owned.find(o => o.id === s.id)?.shares || 0, next = blocks(s.bonus.requirement, have) + 1;
      const buy = sharesFor(s.bonus.requirement, next) - have, full = (sharesFor(s.bonus.requirement, next) - sharesFor(s.bonus.requirement, next - 1)) * s.market.price;
      return [{ acr: s.acronym, name: s.name, what: s.bonus.description, pay, every: s.bonus.frequency, block: next, buy, cost: buy * s.market.price, days: Math.ceil(full / (pay / s.bonus.frequency)) }];
    }).sort((a, b) => a.days - b.days);
  }

  if (typeof document === 'undefined') {
    module.exports = { worth, sharesFor, blocks, mine, best };
    return;
  }
  if (window.wingmanStocks) return;
  window.wingmanStocks = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmst:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmst:${name}`, JSON.stringify(value)); } catch (e) { console.warn('Wingman Stocks:', e); } };
  async function read(url) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('this script needs Torn PDA or Wingman');
    const r = await Promise.race([window.PDA_httpGet(url), new Promise((_, no) => setTimeout(() => no(new Error('no answer in 20 seconds')), 20000))]);
    return r.responseText;
  }
  async function torn(path) {
    let d;
    const text = await read(`https://api.torn.com/v2/${path}${path.includes('?') ? '&' : '?'}key=${PDA_KEY}&comment=Wingman`);
    try { d = JSON.parse(text); } catch { throw new Error('unexpected answer'); }
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  /* ---- page ---- */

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
  const money = n => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}b` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}m` : `$${Math.round(n).toLocaleString('en-US')}`);
  const long = d => (d >= 730 ? `${(d / 365).toFixed(1)} years` : d >= 60 ? `${Math.round(d / 30.4)} months` : `${d} days`);
  const note = el('p', { textContent: 'Loading…' }), list = el('ul'), limit = el('input', { inputMode: 'numeric', value: load('limit', ''), placeholder: 'Any amount' });
  note.setAttribute('role', 'status');
  let data = null, tab = 'mine';
  const tabs = [['mine', 'Your benefits'], ['best', 'Best to buy']].map(([k, t]) => { const b = el('button', { type: 'button', textContent: t, onclick: () => { tab = k; draw(); } }); b.dataset.k = k; return b; });
  const ask = el('label', {}, 'I can spend, in millions', limit);
  limit.addEventListener('input', () => { save('limit', limit.value); draw(); });
  const box = el('section', { className: 'wmst' });
  box.append(el('header', {}, foldable(box, 'Stock benefits', 'stocks'), ...tabs), ask, note, list);
  box.setAttribute('aria-label', 'Stock benefits');

  function draw() {
    for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.k === tab);
    ask.hidden = tab !== 'best';
    if (!data) return;
    const row = (a, b, small, good) => { const li = el('li', {}, el('strong', { textContent: a }), el('b', { textContent: b }), el('small', { textContent: small })); if (good) li.className = 'wmst-go'; return li; };
    if (tab === 'mine') {
      const l = mine(data.stocks, data.owned), ready = l.filter(x => x.ready).length;
      note.textContent = !l.length ? 'None of your stocks has enough shares for a benefit you collect.' : ready ? `${ready} ready. Collect ${ready > 1 ? 'them' : 'it'} in the list below.` : '';
      list.replaceChildren(...l.map(x => row(x.acr, x.ready ? 'Ready' : `In ${x.days} day${x.days === 1 ? '' : 's'}`, `${x.what}${x.times > 1 ? `, ${x.times} times` : ''}`, x.ready)));
    } else {
      const max = Number(limit.value.replace(/[^\d.]/g, '')) * 1e6, l = best(data.stocks, data.owned, data.prices).filter(x => !max || x.cost <= max);
      note.textContent = l.length ? 'Soonest paid back first. Benefits without a market price, such as energy, are left out.' : 'Nothing fits that amount.';
      list.replaceChildren(...l.slice(0, 10).map(x => row(`${x.acr}${x.block > 1 ? `, block ${x.block}` : ''}`, money(x.cost), `${x.what}${x.what.startsWith('$') ? '' : ` (${money(x.pay)})`} every ${x.every} days. Paid back in ${long(x.days)}. Buy ${x.buy.toLocaleString('en-US')} shares.`)));
    }
  }

  document.head.append(el('style', { textContent: `
@media (max-width:600px){.wmst .wm-fold{flex:0 0 100%!important}}
.wmst{box-sizing:border-box;margin:0 0 10px;padding:12px 14px;font:15px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmst *{box-sizing:border-box}
.wmst header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.wmst header>b{flex:1;font-size:16px;color:#ffb627}
.wmst button{min-height:44px;padding:0 14px;font:bold 15px Arial,sans-serif;color:#ffb627;background:none;border:0;border-radius:4px;box-shadow:inset 0 0 0 1px #ffb627;cursor:pointer}
.wmst button[aria-pressed=true]{color:#17160f;background:#ffb627}
.wmst button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmst p{margin:8px 0 0;color:#b5ae98}
.wmst p:empty{display:none}
.wmst ul{margin:8px 0 0;padding:0;list-style:none}
.wmst li{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:9px 0;border-top:1px solid #2d2b22}
.wmst li small{grid-column:1/-1;font-size:14px;color:#b5ae98}
.wmst .wmst-go b{color:#b5e35c}
.wmst label{display:flex;align-items:center;gap:10px;margin-top:10px}
.wmst label[hidden]{display:none}
.wmst input{width:120px;height:44px;padding:0 10px;font-size:16px;color:#ede7d3;background:#211f19;border:1px solid #756e58;border-radius:4px}` }));

  function place() { const spot = document.querySelector('.content-wrapper'); if (spot && !box.isConnected) spot.prepend(box); }
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
  place();
  draw();
  Promise.all([torn('torn/stocks'), torn('user/stocks'), torn('torn/items')]).then(([s, u, i]) => {
    data = { stocks: s.stocks, owned: u.stocks, prices: Object.fromEntries(i.items.map(x => [x.name, x.value?.market_price || 0])) };
    draw();
  }).catch(e => { note.textContent = `Could not load your stocks (${e.message}). Reload the page to try again.`; });
})();
