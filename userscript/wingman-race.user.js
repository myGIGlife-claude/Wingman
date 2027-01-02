// ==UserScript==
// @name         Wingman Race Presets
// @namespace    wingman.torn
// @version      1.1.0
// @description  Torn PDA: saves the custom race form under a name and fills it in again with one tap. You start the race yourself.
// @match        https://www.torn.com/page.php?sid=racing*
// @match        https://www.torn.com/loader.php?sid=racing*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Only fills in boxes on the page you are viewing, when you tap a preset. It never submits the form and sends nothing anywhere.
 * Presets, with a race password if you typed one, are kept on this device.
 */

(function () {
  'use strict';

  const STORE = 'wmrp:presets', MAX = 20;

  /* ---- rules (tested in wingman-race.test.mjs) ---- */

  // fields: [{ key, value, text }]; text is the shown choice of a list.
  function nameFor(fields) {
    const find = re => fields.find(f => re.test(f.key));
    const own = find(/race-wrap|race.?name|title/i)?.value?.trim();
    const track = find(/track/i)?.text?.trim(), laps = find(/laps/i)?.value;
    return (own || [track, laps && `${laps} laps`].filter(Boolean).join(', ') || 'My race').slice(0, 40);
  }
  // A preset with the same name is replaced; the newest is first.
  const put = (list, p) => [p, ...list.filter(x => x.name !== p.name)].slice(0, MAX);
  function read(text) { try { const a = JSON.parse(text); return Array.isArray(a) ? a.filter(p => p && typeof p.name === 'string' && Array.isArray(p.fields)) : []; } catch { return []; } }

  if (typeof document === 'undefined') {
    module.exports = { nameFor, put, read };
    return;
  }
  if (window.wingmanRace) return;
  window.wingmanRace = true;

  const FORM = '.form-custom-wrap';
  const load = () => { try { return read(localStorage.getItem(STORE)); } catch { return []; } };
  function save(list) { try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch { return false; } }

  // The boxes and lists of the form, each with a name that stays the same between visits.
  function controls(form) {
    return [...form.querySelectorAll('select,input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="radio"])')].map((el, i) => {
      const wrap = el.closest('[class*="-wrap"]:not(.input-wrap)'), cls = [...(wrap && wrap !== form ? wrap.classList : [])].find(c => c.endsWith('-wrap') && c !== 'input-wrap');
      return { el, key: `${cls || ''}|${el.id || el.name || i}` };
    });
  }
  const snapshot = form => controls(form).map(({ el, key }) => ({ key, value: el.type === 'checkbox' ? el.checked : el.value, ...(el.tagName === 'SELECT' ? { text: el.selectedOptions[0]?.textContent.trim() } : {}) }));

  // Torn draws its own list over a <select>: tell it about the new choice. Its two versions know different words for that.
  function redraw(el) {
    const $ = window.jQuery;
    if (!$?.fn?.selectmenu) return;
    for (const args of [['value', el.selectedIndex], ['refresh']]) try { $(el).selectmenu(...args); } catch { /* the other version */ }
  }
  // Returns the names of choices that are gone, so the player can pick another.
  function fill(form, preset) {
    const gone = [];
    for (const { el, key } of controls(form)) {
      const f = preset.fields.find(x => x.key === key);
      if (!f) continue;
      if (el.tagName === 'SELECT') {
        const o = [...el.options].find(x => x.value === f.value) || [...el.options].find(x => x.textContent.trim() === f.text);
        if (!o) { gone.push(f.text || f.value); continue; }
        el.value = o.value;
      } else if (el.type === 'checkbox') el.checked = !!f.value;
      else Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, f.value);
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
      if (el.tagName === 'SELECT') redraw(el);
    }
    return gone;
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
  const row = el('div', { className: 'wmrp-row' }), note = el('p');
  note.setAttribute('role', 'status');
  const box = el('section', { className: 'wmrp' });
  box.append(foldable(box, 'Race presets', 'race'), row, note);
  const formNow = () => document.querySelector(FORM);
  const button = (text, cls, onclick) => el('button', { type: 'button', className: cls, textContent: text, onclick });
  let editing = false;

  function draw(say = '') {
    const list = load();
    if (!list.length) editing = false;
    row.replaceChildren(...list.map(p => button(editing ? `Remove ${p.name}` : p.name, editing ? 'wmrp-cut' : '', () => {
      if (editing) { save(load().filter(x => x.name !== p.name)); return draw(`${p.name} is removed.`); }
      const form = formNow();
      if (!form) return;
      const gone = fill(form, p);
      draw(gone.length ? `Filled in, but ${gone.join(' and ')} can't be picked now. Choose another.` : `${p.name} is filled in. Check it, then start the race yourself.`);
    })),
    ...(editing ? [] : [button('Save this form', 'wmrp-line', () => {
      const form = formNow();
      if (!form) return;
      const fields = snapshot(form), name = nameFor(fields);
      draw(save(put(load(), { name, fields })) ? `Saved as ${name}.` : "Couldn't save on this device.");
    })]),
    ...(list.length ? [button(editing ? 'Done' : 'Edit', 'wmrp-line', () => { editing = !editing; draw(); })] : []));
    note.textContent = say || (list.length ? '' : 'Fill in the form, then save it. Next time one tap fills it in for you.');
  }

  document.head.append(el('style', { textContent: `
.wmrp{box-sizing:border-box;margin:10px 0;padding:12px 14px;font:15px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmrp-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.wmrp button{min-height:44px;max-width:100%;padding:0 16px;font:bold 15px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer;overflow-wrap:anywhere}
.wmrp button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmrp .wmrp-line{color:#ffb627;background:none;box-shadow:inset 0 0 0 1px #ffb627}
.wmrp .wmrp-cut{background:#ff8f75}
.wmrp p{margin:10px 0 0;color:#b5ae98}
.wmrp p:empty{display:none}` }));

  // Torn loads the form into the page later, and again after each visit to it.
  function place() { const form = formNow(); if (form && form.previousElementSibling !== box) { form.before(box); draw(); } else if (!form) box.remove(); }
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
  place();
})();
