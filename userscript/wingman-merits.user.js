// ==UserScript==
// @name         Wingman Merits
// @namespace    wingman.torn
// @version      1.1.0
// @description  Torn PDA: lists the honors and medals you are closest to, with how much is left, on top of your awards page.
// @match        https://www.torn.com/page.php?sid=awards*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com only: your honors and medals with Torn's own progress numbers. That takes 24 small reads, one a second, kept for 12 hours.
 * It presses nothing and your key goes nowhere else.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-merits.test.mjs) ---- */

  // Awards not earned yet that Torn gives a number for, the closest first. Secret ones have no number and are left out.
  const closest = (list, kind) => list.filter(a => (!kind || a.kind === kind) && a.target > 0 && a.current < a.target)
    .sort((a, b) => b.current / b.target - a.current / a.target || a.target - b.target);
  const left = a => `${(a.target - a.current).toLocaleString('en-US')} to go`;

  if (typeof document === 'undefined') {
    module.exports = { closest, left };
    return;
  }
  if (window.wingmanMerits) return;
  window.wingmanMerits = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmmr:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmmr:${name}`, JSON.stringify(value)); } catch (e) { console.warn('Wingman Merits:', e); } };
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
  const HONORS = ['attacking', 'weapons', 'education', 'crimes', 'drugs', 'jail', 'hospital', 'travel', 'gym', 'level', 'competitions', 'money', 'items', 'commitment', 'casino', 'missions', 'misc'];
  const MEDALS = ['general', 'attacking', 'crimes', 'commitment', 'rank', 'level', 'networth'];
  let data = load('data', null), kind = '', shown = 10, busy = false, say = '';

  async function refresh() {
    if (busy) return;
    busy = true;
    const list = [], jobs = [...HONORS.map(c => ['honors', c]), ...MEDALS.map(c => ['medals', c])];
    try {
      for (const [i, [what, cat]] of jobs.entries()) {
        say = `Reading your awards, ${i + 1} of ${jobs.length}`;
        draw();
        const [d] = await Promise.all([torn(`user/${what}?cat=${cat}`), new Promise(ok => setTimeout(ok, 1000))]); // Torn allows 100 reads a minute for all your apps together
        for (const a of d[what]) if (a.progress && !list.some(x => x.kind === what && x.id === a.id)) list.push({ kind: what, id: a.id, name: a.name, about: a.description, current: a.progress.current, target: a.progress.target });
      }
      data = { at: now(), list };
      save('data', data);
      say = '';
    } catch (e) { say = `Could not read your awards (${e.message}).${data ? ' Showing the last ones.' : ''}`; }
    busy = false;
    draw();
  }

  const note = el('p'), list = el('ul'), more = el('button', { type: 'button', textContent: 'Show more', onclick: () => { shown += 20; draw(); } });
  note.setAttribute('role', 'status');
  const tabs = [['', 'All'], ['honors', 'Honors'], ['medals', 'Medals']].map(([k, t]) => { const b = el('button', { type: 'button', textContent: t, onclick: () => { kind = k; shown = 10; draw(); } }); b.dataset.k = k; return b; });
  let open = load('open', true);
  const fold = el('button', { type: 'button', className: 'wmmr-fold', textContent: 'Closest awards', onclick: () => { open = !open; save('open', open); showFold(); } });
  const showFold = () => { fold.setAttribute('aria-expanded', open); box.classList.toggle('wmmr-closed', !open); };
  const box = el('section', { className: 'wmmr' }, el('header', {}, fold, ...tabs, el('button', { type: 'button', textContent: 'Refresh', onclick: refresh })), note, list, more);
  box.setAttribute('aria-label', 'Closest awards');
  showFold();

  function draw() {
    const all = data ? closest(data.list, kind) : [];
    for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.k === kind);
    note.textContent = say || (all.length ? '' : 'Nothing with a number to count is left here.');
    list.replaceChildren(...all.slice(0, shown).map(a => {
      const bar = el('i');
      bar.style.setProperty('--w', `${a.current / a.target * 100}%`);
      return el('li', {}, el('strong', { textContent: a.name }), el('b', { textContent: left(a) }), bar, el('small', { textContent: `${a.about} (${a.current.toLocaleString('en-US')} of ${a.target.toLocaleString('en-US')})` }));
    }));
    more.hidden = all.length <= shown;
  }

  document.head.append(el('style', { textContent: `
.wmmr{box-sizing:border-box;margin:0 0 10px;padding:12px 14px;font:15px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmmr *{box-sizing:border-box}
.wmmr header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.wmmr .wmmr-fold{flex:1;padding:0;font-size:16px;text-align:left;box-shadow:none}
.wmmr-fold::before{content:'\\25BE';display:inline-block;width:20px}
.wmmr-fold[aria-expanded=false]::before{content:'\\25B8'}
.wmmr button{min-height:44px;padding:0 14px;font:bold 15px Arial,sans-serif;color:#ffb627;background:none;border:0;border-radius:4px;box-shadow:inset 0 0 0 1px #ffb627;cursor:pointer}
.wmmr button[aria-pressed=true]{color:#17160f;background:#ffb627}
.wmmr button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmmr p{margin:8px 0 0;color:#b5ae98}
.wmmr p:empty{display:none}
.wmmr ul{margin:8px 0 0;padding:0;list-style:none}
.wmmr li{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:9px 0;border-top:1px solid #2d2b22}
.wmmr li small{grid-column:1/-1;font-size:14px;color:#b5ae98}
.wmmr li i{grid-column:1/-1;height:6px;border-radius:3px;background:linear-gradient(#b5e35c,#b5e35c) 0/var(--w) 100% no-repeat #302d24}
@media (max-width:600px){.wmmr .wmmr-fold{flex:0 0 100%}}
.wmmr.wmmr-closed{padding:0 14px}
.wmmr-closed>:not(header),.wmmr-closed .wmmr-fold~button{display:none}
.wmmr>button{width:100%;margin-top:8px}
.wmmr>button[hidden]{display:none}` }));

  function place() { const spot = document.querySelector('.content-wrapper'); if (spot && !box.isConnected) spot.prepend(box); } // Torn redraws the page when you change tabs
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
  place();
  draw();
  if (!data || now() - data.at > 12 * 3600) refresh();
})();
