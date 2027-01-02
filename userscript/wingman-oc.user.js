// ==UserScript==
// @name         Wingman OC Roles
// @namespace    wingman.torn
// @version      1.0.0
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
  const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSb0W9iwm3noNzJVoUArG4VSbeSzpgWlMB9ObhYxU8FdNMzWEhIC852N2SHSWbb-pKFdrBgMwxQr6x-/pub?gid=812446557&single=true&output=csv';
  let low = load('low', null), say = '';
  const note = el('p', { className: 'wmoc' });
  note.setAttribute('role', 'status');
  const set = (e, name, value) => { if (value == null) e.removeAttribute(name); else if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value); };

  function draw() {
    const crimes = document.querySelectorAll('[data-oc-id]');
    if (!crimes.length) { note.remove(); return; }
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
    if (!words) note.remove(); else if (crimes[0].parentElement.firstElementChild !== note) crimes[0].parentElement.prepend(note);
  }

  document.head.append(el('style', { textContent: `
.wmoc{box-sizing:border-box;margin:0 0 8px;padding:10px 12px;font:14px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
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
