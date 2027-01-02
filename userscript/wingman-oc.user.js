// ==UserScript==
// @name         Wingman OC Roles
// @namespace    wingman.torn
// @version      1.1.0
// @description  Torn PDA: shows the lowest success chance each organized crime role asks for, next to yours. You join a role yourself.
// @match        https://www.torn.com/factions.php?step=your*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads the crimes tab you are viewing and the public FORGE sheet with the lowest chance per role (docs.google.com). Nothing about you is sent.
 * Marks are drawn with CSS only. It never joins or leaves a crime.
 */

(function () {
  'use strict';

  /* ---- rules (tested in wingman-oc.test.mjs) ---- */

  // Crime,Role,lowest chance -> { crime: { role: number } }
  function readSheet(csv) {
    const out = {};
    for (const line of csv.split(/\r?\n/).slice(1)) {
      const [crime, role, low] = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] ?? m[2] ?? '').trim());
      if (crime && role && /^\d+$/.test(low)) (out[crime.toLowerCase()] ||= {})[role.toLowerCase()] = Number(low);
    }
    return Object.keys(out).length ? out : null;
  }
  const rate = (chance, low) => (chance >= low ? 'ok' : chance >= low - 5 ? 'near' : 'low');

  if (typeof document === 'undefined') {
    module.exports = { readSheet, rate };
    return;
  }
  if (window.wingmanOC) return;
  window.wingmanOC = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmoc:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmoc:${name}`, JSON.stringify(value)); } catch (e) { console.warn('Wingman OC Roles:', e); } };
  async function read(url) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('this script needs Torn PDA or Wingman');
    const r = await Promise.race([window.PDA_httpGet(url), new Promise((_, no) => setTimeout(() => no(new Error('no answer in 20 seconds')), 20000))]);
    return r.responseText;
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
  const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSb0W9iwm3noNzJVoUArG4VSbeSzpgWlMB9ObhYxU8FdNMzWEhIC852N2SHSWbb-pKFdrBgMwxQr6x-/pub?gid=812446557&single=true&output=csv';
  let low = load('low', null), say = '';
  const note = el('p'), box = el('section', { className: 'wmoc' });
  box.append(foldable(box, 'OC roles', 'oc'), note);
  note.setAttribute('role', 'status');
  const set = (e, name, value) => { if (value == null) e.removeAttribute(name); else if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value); };

  function draw() {
    const crimes = document.querySelectorAll('[data-oc-id]');
    if (!crimes.length) { box.remove(); return; }
    let found = 0;
    for (const crime of crimes) {
      const roles = low?.list[crime.querySelector('[class*="panelTitle"]')?.textContent.trim().toLowerCase()];
      for (const head of crime.querySelectorAll('[class*="slotHeader"]')) {
        const chance = head.querySelector('[class*="successChance"]'), need = roles?.[head.querySelector('[class*="title___"]')?.textContent.trim().toLowerCase()];
        if (!chance) continue;
        const have = parseInt(chance.textContent, 10), ok = need != null && have >= 0;
        if (ok) found++;
        set(chance, 'data-wmoc', ok ? `needs ${need}` : null);
        set(head, 'data-wmoc-level', ok ? rate(have, need) : null);
      }
    }
    const words = say || (found ? 'Green: the chance is high enough for the role. Yellow: up to 5 short. Red: too low. From the FORGE sheet.' : '');
    if (note.textContent !== words) note.textContent = words;
    if (!words) box.remove(); else if (crimes[0].parentElement.firstElementChild !== box) crimes[0].parentElement.prepend(box);
  }

  document.head.append(el('style', { textContent: `
.wmoc{box-sizing:border-box;margin:0 0 8px;padding:10px 12px;font:14px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmoc p{margin:0}
[data-wmoc]::after{content:" " attr(data-wmoc);margin-left:4px;font:bold 11px/1.2 Arial,sans-serif;white-space:nowrap;color:#ffb627}
[data-wmoc-level=ok]{box-shadow:inset 0 -4px #b5e35c}
[data-wmoc-level=near]{box-shadow:inset 0 -4px #ffb627}
[data-wmoc-level=low]{box-shadow:inset 0 -4px #ff5f3c}` }));

  async function refresh() {
    try {
      const list = readSheet(await read(SHEET));
      if (!list) throw new Error('unexpected answer');
      low = { at: now(), list };
      save('low', low);
    } catch (e) { if (!low) say = `The lowest chances did not load (${e.message}).`; }
    draw();
  }
  let soon = 0, asked = false;
  function later() {
    soon ||= setTimeout(() => {
      soon = 0;
      if (!asked && document.querySelector('[data-oc-id]')) { asked = true; if (!low || now() - low.at > 3600) refresh(); } // only when you open the crimes tab
      draw();
    }, 150);
  }
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  later();
})();
