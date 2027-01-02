// ==UserScript==
// @name         Wingman Jail
// @namespace    wingman.torn
// @version      1.1.0
// @description  Torn PDA: shows how hard each player in jail is to bust, and can put the easiest first. You press Bust yourself.
// @match        https://www.torn.com/jailview.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads the jail page you are viewing, and your own bust record from api.torn.com. It never busts or bails anyone.
 * Difficulty = level x (hours left + 3) is a formula players worked out. Torn does not show the real odds.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-jail.test.mjs) ---- */

  function readTime(text) {
    const n = unit => Number((new RegExp(`(\\d+)\\s*${unit}`, 'i').exec(text) || [0, 0])[1]);
    const hours = n('d') * 24 + n('h') + n('m') / 60;
    return hours > 0 || /\d+\s*[dhms]/i.test(text) ? hours : null;
  }
  const difficulty = (level, hours) => Math.round(level * (hours + 3));
  // Easy, medium or hard compared with the others on the page: a third each.
  function bands(scores) {
    const s = [...scores].sort((a, b) => a - b), at = f => s[Math.min(s.length - 1, Math.floor(s.length * f))];
    return scores.map(x => (x < at(1 / 3) || x === s[0] ? 'easy' : x < at(2 / 3) ? 'fair' : 'hard'));
  }
  function record(busts) {
    const won = busts?.success, lost = busts?.fails, all = won + lost;
    return all > 0 ? `Your record: ${won.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} busts worked, ${Math.round(won / all * 100)}%.` : '';
  }

  if (typeof document === 'undefined') {
    module.exports = { readTime, difficulty, bands, record };
    return;
  }
  if (window.wingmanJail) return;
  window.wingmanJail = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmja:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmja:${name}`, JSON.stringify(value)); } catch (e) { console.warn('Wingman Jail:', e); } };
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
  const WORDS = { easy: 'one of the easiest here', fair: 'in the middle', hard: 'one of the hardest here' };
  let sort = load('sort', true), mine = '';
  const note = el('p'), about = el('p', { textContent: 'Lower is easier. Many busts in a short time make each one harder.' });
  const toggle = el('button', { type: 'button', textContent: 'Easiest first', onclick: () => { sort = !sort; save('sort', sort); draw(); } });
  const box = el('section', { className: 'wmja' });
  box.append(el('header', {}, foldable(box, 'Bust difficulty', 'jail'), toggle), note, about);
  box.setAttribute('aria-label', 'Bust difficulty');
  const set = (e, name, value) => { if (value == null) e.removeAttribute(name); else if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value); };

  function draw() {
    const list = document.querySelector('ul.user-info-list-wrap');
    if (!list) { box.remove(); return; }
    const rows = [...list.children].flatMap(li => {
      const level = Number((li.querySelector('.level')?.textContent.match(/\d+/) || [])[0]), hours = readTime((li.querySelector('.time')?.textContent || '').replace(/time/i, ''));
      return level && hours != null ? [{ li, score: difficulty(level, hours) }] : [];
    });
    const level = bands(rows.map(r => r.score));
    rows.forEach((r, i) => {
      set(r.li, 'data-wmja', `Difficulty ${r.score.toLocaleString('en-US')}, ${WORDS[level[i]]}`);
      set(r.li, 'data-wmja-level', level[i]);
      const order = sort ? String(r.score) : '';
      if (r.li.style.order !== order) r.li.style.order = order; // moved by CSS only: Torn's own list stays as it is
    });
    list.classList.toggle('wmja-sorted', sort && rows.length > 0);
    toggle.setAttribute('aria-pressed', sort);
    if (note.textContent !== mine) note.textContent = mine;
    const top = list.parentElement.querySelector('.users-list-title') || list;
    if (rows.length && top.previousElementSibling !== box) top.before(box);
  }

  document.head.append(el('style', { textContent: `
.wmja{box-sizing:border-box;margin:0 0 10px;padding:12px 14px;font:15px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmja *{box-sizing:border-box}
.wmja header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.wmja header>b{flex:1;font-size:16px;color:#ffb627}
.wmja button{min-height:44px;padding:0 14px;font:bold 15px Arial,sans-serif;color:#ffb627;background:none;border:0;border-radius:4px;box-shadow:inset 0 0 0 1px #ffb627;cursor:pointer}
.wmja button[aria-pressed=true]{color:#17160f;background:#ffb627}
.wmja button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmja p{margin:8px 0 0;color:#b5ae98}
.wmja p:empty{display:none}
.wmja ul{margin:8px 0 0;padding:0;list-style:none}
.wmja li{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:9px 0;border-top:1px solid #2d2b22}
.wmja li small{grid-column:1/-1;font-size:14px;color:#b5ae98}
.wmja-sorted{display:flex!important;flex-direction:column}
li[data-wmja]::after{content:attr(data-wmja);display:block;clear:both;padding:6px 10px 8px;font:bold 14px/1.3 Arial,sans-serif;text-align:left;color:#ffb627}
li[data-wmja-level=easy]::after{color:#b5e35c}
li[data-wmja-level=hard]::after{color:#ff8f75}` }));

  let soon = 0;
  new MutationObserver(() => { soon ||= setTimeout(() => { soon = 0; draw(); }, 150); }).observe(document.body, { childList: true, subtree: true });
  draw();
  torn('user/personalstats?cat=jail').then(d => { mine = record(d.personalstats.jail.busts); draw(); }).catch(e => console.warn('Wingman Jail:', e)); // the list works without it
})();
