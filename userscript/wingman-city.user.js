// ==UserScript==
// @name         Wingman City Items
// @namespace    wingman.torn
// @version      1.0.0
// @description  Torn PDA: highlights the items lying on your city map, with how many there are, what they are worth together, and a list. Never picks anything up for you.
// @match        https://www.torn.com/city.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads the items Torn already put on the map you are viewing, and api.torn.com for their names and market values.
 * Nothing is sent anywhere else. You tap an item on the map to pick it up yourself.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-city.test.mjs) ---- */

  const idFrom = src => Number(/\/images\/items\/(\d+)\//.exec(src || '')?.[1]) || null;

  // ids: one per item on the map. info: id -> { name, price }; price is null when Torn gives no market value.
  function tally(ids, info) {
    const rows = new Map();
    for (const id of ids) {
      const r = rows.get(id) || { id, count: 0, name: info[id]?.name || `Item ${id}`, price: info[id]?.price ?? null };
      r.count++;
      rows.set(id, r);
    }
    const list = [...rows.values()].sort((a, b) => (b.price || 0) * b.count - (a.price || 0) * a.count || a.name.localeCompare(b.name));
    return { count: ids.length, total: list.reduce((n, r) => n + (r.price || 0) * r.count, 0), unpriced: list.some(r => r.price == null), list };
  }

  if (typeof document === 'undefined') {
    module.exports = { idFrom, tally };
    return;
  }
  if (window.wingmanCity) return;
  window.wingmanCity = true;

  /* ---- what is on the map ---- */

  let sawIcons = false;
  // The icons on the map, or Torn's own list while they are not drawn. Once icons were seen only they count: they go away when you pick something up.
  function onMap() {
    const icons = [...document.querySelectorAll('#map .leaflet-marker-pane img.map-user-item-icon')].map(i => idFrom(i.src)).filter(Boolean);
    if (icons.length) sawIcons = true;
    if (icons.length || sawIcons) return icons;
    try {
      const list = window.torn.model.get('territoryUserItems') || window.torn.model.get().territoryUserItems;
      return Array.isArray(list) ? list.map(i => Number(i.item_id)).filter(Boolean) : null;
    } catch { return null; }
  }

  /* ---- names and values ---- */

  const info = {};
  let asking = false, problem = '', retryAt = 0;
  async function learn(ids) {
    const need = [...new Set(ids)].filter(id => !info[id]);
    if (!need.length || asking || Date.now() < retryAt) return;
    asking = true;
    try {
      if (typeof window.PDA_httpGet !== 'function') throw new Error('this script needs Torn PDA or Wingman');
      const r = await Promise.race([
        window.PDA_httpGet(`https://api.torn.com/v2/torn/${need.join(',')}/items?key=${PDA_KEY}&comment=Wingman`),
        new Promise((_, no) => setTimeout(() => no(new Error('no answer in 15 seconds')), 15000)),
      ]);
      const d = JSON.parse(r.responseText);
      if (d.error) throw new Error(d.error.error);
      for (const i of d.items) info[i.id] = { name: i.name, price: i.value?.market_price ?? null };
      for (const id of need) info[id] ||= { name: `Item ${id}`, price: null };
      problem = '';
    } catch (e) {
      console.warn('Wingman City Items:', e);
      problem = `Values could not be loaded: ${e instanceof SyntaxError ? 'unexpected answer' : e.message}. Trying again in a minute.`;
      retryAt = Date.now() + 60000;
    }
    asking = false;
    draw();
  }

  /* ---- panel ---- */

  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const money = n => `$${Math.round(n).toLocaleString('en-US')}`;
  let open = false, drawn = '';
  const count = el('b'), total = el('b'), note = el('p'), list = el('ul', { id: 'wmci-list', hidden: true });
  note.setAttribute('role', 'status');
  const toggle = el('button', { type: 'button', onclick: () => { open = !open; drawn = ''; draw(); } });
  toggle.setAttribute('aria-controls', 'wmci-list');
  const box = el('section', { className: 'wmci' }, el('header', {}, el('div', {}, el('span', { textContent: 'Items found' }), count), el('div', {}, el('span', { textContent: 'Total value' }), total), toggle), note, list);
  box.setAttribute('aria-label', 'Items on your city map');

  function draw() {
    const map = document.getElementById('map');
    const ids = map && onMap();
    if (!ids) { box.remove(); return; }
    if (map.previousElementSibling !== box) map.before(box);
    learn(ids);
    const t = tally(ids, info), loading = ids.some(id => !info[id]);
    const now = JSON.stringify([t, loading, open, problem]);
    if (now === drawn) return;
    drawn = now;
    count.textContent = t.count;
    total.textContent = !loading ? money(t.total) : problem ? 'Unknown' : 'Loading…';
    note.textContent = !t.count ? 'Nothing on your map right now.' : loading ? problem : t.unpriced ? 'Items without a market value are not in the total.' : '';
    toggle.hidden = !t.count;
    toggle.textContent = open ? 'Hide list' : 'Show list';
    toggle.setAttribute('aria-expanded', open);
    list.hidden = !open || !t.count;
    list.replaceChildren(...t.list.map(r => el('li', {},
      el('img', { src: `/images/items/${r.id}/small.png`, alt: '' }),
      el('span', { textContent: r.count > 1 ? `${r.name} x${r.count}` : r.name }),
      el('b', { textContent: r.price == null ? (info[r.id] ? 'No value' : '') : money(r.price * r.count) }))));
  }

  document.head.append(el('style', { textContent: `
.wmci{box-sizing:border-box;padding:12px 14px;font:15px/1.4 Arial,sans-serif;text-align:left;color:#ede7d3;background:#17160f}
.wmci *{box-sizing:border-box}
.wmci [hidden]{display:none!important}
.wmci header{display:flex;align-items:center;gap:28px}
.wmci header span{display:block;font-size:13px;color:#b5ae98}
.wmci header b{font-size:20px;line-height:1.2;color:#ffb627}
.wmci button{min-height:44px;margin-left:auto;padding:0 16px;font:bold 15px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmci button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmci p{margin:8px 0 0;color:#b5ae98}
.wmci p:empty{display:none}
.wmci ul{margin:10px 0 0;padding:0;list-style:none}
.wmci li{display:flex;align-items:center;gap:12px;min-height:40px;border-top:1px solid #2d2b22}
.wmci li img{width:44px;height:22px;object-fit:contain}
.wmci li span{flex:1;min-width:0}
/* Torn draws the items 5 to 38px wide, by zoom. All get one size on a bright disc, kept on the same spot. */
#map .leaflet-marker-pane .map-user-item-icon{--w:5px;width:34px!important;height:34px!important;padding:4px;box-sizing:border-box;object-fit:contain;translate:calc((var(--w) - 34px)/2) calc((var(--w)/2 - 34px)/2);background:#ffb627;border-radius:50%;box-shadow:0 0 0 2px #17160f,0 0 12px 4px rgba(255,182,39,.75);z-index:9999!important}
#map .leaflet-marker-pane.zoom-2 .map-user-item-icon{--w:10px}
#map .leaflet-marker-pane.zoom-1 .map-user-item-icon{--w:19px}
#map .leaflet-marker-pane.zoom-0 .map-user-item-icon{--w:38px}` }));

  draw();
  setInterval(() => { if (!document.hidden) draw(); }, 1000);
})();
