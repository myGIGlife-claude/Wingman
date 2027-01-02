// ==UserScript==
// @name         Wingman City Items
// @namespace    wingman.torn
// @version      1.2.0
// @description  Torn PDA: highlights the items lying on your city map, with how many there are, what they are worth together, and a list. Never picks anything up for you.
// @match        https://www.torn.com/city.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads the items Torn already put on the map you are viewing, and api.torn.com for their names and market values.
 * Nothing is sent anywhere else. Tapping a marker or a list row only moves the map. You tap an item on the map to pick it up yourself.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-city.test.mjs) ---- */

  // Torn's own list: { item_id, row_id, coordinates: [x, y] }. taken: row numbers picked up since the page opened.
  const entries = (list, taken) => list.filter(i => i && Number(i.item_id) && !taken.has(Number(i.row_id)))
    .map(i => ({ id: Number(i.item_id), row: Number(i.row_id), x: Number(i.coordinates?.[0]), y: Number(i.coordinates?.[1]) }));
  // The row number inside the code Torn's page sends when you pick something up: x, y, row and time in base 36 with an O between.
  function rowFrom(td) {
    try { const n = parseInt(atob(td).split('O')[2], 36); return Number.isNaN(n) ? null : n; } catch { return null; }
  }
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
    module.exports = { idFrom, tally, entries, rowFrom };
    return;
  }
  if (window.wingmanCity) return;
  window.wingmanCity = true;

  /* ---- what is on the map ---- */

  const taken = new Set();
  const field = (body, k) => (typeof body === 'string' ? new URLSearchParams(body) : body)?.get?.(k);
  // Listens to the page's own pick-up reply, so the item leaves the count. Never sends one.
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (field(body, 'step') === 'uif') this.addEventListener('load', () => {
        try {
          const text = typeof this.response === 'string' ? this.response.trim() : this.response, d = typeof text === 'string' && text ? JSON.parse(text) : text, row = rowFrom(field(body, 'td'));
          if (row != null && (!d || ('success' in d ? [true, 1, 'true'].includes(d.success) : false))) { taken.add(row); draw(); }
        } catch { /* not an answer we know: the item stays listed */ }
      });
    } catch { /* never in the way of Torn's own request */ }
    return send.apply(this, arguments);
  };

  const ICONS = '#map .leaflet-marker-pane img.map-user-item-icon';
  // Torn's own list, or the icons it drew when that list can't be read.
  function onMap() {
    try {
      const list = window.torn.model.get('territoryUserItems') || window.torn.model.get().territoryUserItems;
      if (Array.isArray(list)) return entries(list, taken);
    } catch { /* see below */ }
    const icons = [...document.querySelectorAll(ICONS)].map(i => ({ id: idFrom(i.src) })).filter(i => i.id);
    return icons.length ? icons : null;
  }

  /* ---- markers: Torn draws the items only when zoomed in ---- */

  const markers = new Map(); // row -> Leaflet marker
  const lmap = () => window.torn?.map?.lmap;
  function place(i) {
    const t = window.torn.map, at = window.L.CRS.EPSG3857.pointToLatLng(t.getLPoint([i.x / 2, i.y / 2]), t.minZoom);
    return Number.isFinite(at.lat) && Number.isFinite(at.lng) ? at : null;
  }
  const goTo = at => { const m = lmap(); m.setView(at, m.getMaxZoom()); };
  let fitted = false;
  function mark(items) {
    const m = lmap(), L = window.L;
    if (!m || !L?.divIcon || !window.torn.map.getLPoint) return;
    for (const [row, k] of markers) if (!items.some(i => i.row === row) || k._map !== m) { k.remove(); markers.delete(row); }
    for (const i of items) {
      if (markers.has(i.row) || !Number.isFinite(i.x) || !Number.isFinite(i.y)) continue;
      const at = place(i);
      if (!at) continue;
      const k = L.marker(at, { icon: L.divIcon({ className: 'wmci-pin', html: `<img src="/images/items/${i.id}/small.png" alt="">`, iconSize: [44, 44], iconAnchor: [22, 22] }), keyboard: false, zIndexOffset: 10000 });
      k.on('click', () => goTo(at));
      markers.set(i.row, k.addTo(m));
    }
    // Zoomed in, a tap must reach Torn's own item under the marker.
    document.getElementById('map').classList.toggle('wmci-near', m.getZoom() >= m.getMaxZoom());
    // On a phone only the middle of the city shows at first: move to where the items are.
    if (!fitted && markers.size && m.getSize().x) {
      fitted = true;
      const b = L.latLngBounds([...markers.values()].map(k => k.getLatLng()));
      if (!m.getBounds().contains(b)) m.panTo(b.getCenter(), { animate: false });
    }
  }
  const turn = {}; // item -> which of several the next tap shows
  function find(id, items) {
    const same = items.filter(i => i.id === id && markers.has(i.row));
    if (!same.length) return;
    turn[id] = ((turn[id] ?? -1) + 1) % same.length;
    goTo(markers.get(same[turn[id]].row).getLatLng());
    document.getElementById('map').scrollIntoView({ block: 'center' });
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
  try { open = localStorage.getItem('wmci:open') === '1'; } catch { /* starts closed */ }
  const count = el('b'), total = el('b'), note = el('p'), list = el('ul', { id: 'wmci-list', hidden: true });
  note.setAttribute('role', 'status');
  const toggle = el('button', { type: 'button', onclick: () => { open = !open; try { localStorage.setItem('wmci:open', open ? '1' : ''); } catch { /* not kept */ } drawn = ''; draw(); } });
  toggle.setAttribute('aria-controls', 'wmci-list');
  const box = el('section', { className: 'wmci' }, el('header', {}, el('div', {}, el('span', { textContent: 'Items found' }), count), el('div', {}, el('span', { textContent: 'Total value' }), total), toggle), note, list);
  box.setAttribute('aria-label', 'Items on your city map');

  function draw() {
    const map = document.getElementById('map');
    const items = map && onMap();
    if (!items) { box.remove(); return; }
    try { mark(items); } catch (e) { console.warn('Wingman City Items:', e); }
    const ids = items.map(i => i.id), canFind = markers.size > 0;
    if (map.previousElementSibling !== box) map.before(box);
    learn(ids);
    const t = tally(ids, info), loading = ids.some(id => !info[id]);
    const now = JSON.stringify([t, loading, open, problem, canFind]);
    if (now === drawn) return;
    drawn = now;
    count.textContent = t.count;
    total.textContent = !loading ? money(t.total) : problem ? 'Unknown' : 'Loading…';
    note.textContent = !t.count ? 'Nothing on your map right now.' : loading ? problem : t.unpriced ? 'Items without a market value are not in the total.' : canFind && open ? 'Tap one to see it on the map.' : '';
    toggle.hidden = !t.count;
    toggle.textContent = open ? 'Hide list' : 'Show list';
    toggle.setAttribute('aria-expanded', open);
    list.hidden = !open || !t.count;
    list.replaceChildren(...t.list.map(r => el('li', {}, el('button', { type: 'button', disabled: !canFind, onclick: () => find(r.id, onMap() || []) },
      el('img', { src: `/images/items/${r.id}/small.png`, alt: '' }),
      el('span', { textContent: r.count > 1 ? `${r.name} x${r.count}` : r.name }),
      el('b', { textContent: r.price == null ? (info[r.id] ? 'No value' : '') : money(r.price * r.count) })))));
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
.wmci li{border-top:1px solid #2d2b22}
.wmci li button{display:flex;align-items:center;gap:12px;width:100%;padding:0;font-weight:normal;text-align:left;color:#ede7d3;background:none}
.wmci li img{width:44px;height:22px;object-fit:contain}
.wmci li span{flex:1;min-width:0}
/* Our marker: the item's picture on a bright disc with a ring that spreads. */
.wmci-pin{box-sizing:border-box;display:flex!important;align-items:center;justify-content:center;background:#ffb627;border:3px solid #17160f;border-radius:50%;box-shadow:0 0 0 3px #ffb627,0 2px 12px rgba(0,0,0,.8);cursor:pointer}
.wmci-pin img{flex:none;width:60px!important;max-width:none!important;height:30px!important;object-fit:contain}
.wmci-pin::after{content:'';position:absolute;inset:-6px;border:3px solid #ffb627;border-radius:50%;animation:wmci 1.8s ease-out infinite;pointer-events:none}
@keyframes wmci{from{opacity:1}to{transform:scale(1.9);opacity:0}}
@media (prefers-reduced-motion:reduce){.wmci-pin::after{animation:none;opacity:0}}
.wmci-near .wmci-pin{pointer-events:none!important}
#map:has(.map-user-item-icon) .wmci-pin{display:none!important}
/* Torn draws the items 5 to 38px wide, by zoom. All get one size on a bright disc, kept on the same spot. */
#map .leaflet-marker-pane .map-user-item-icon{--w:5px;width:34px!important;height:34px!important;padding:4px;box-sizing:border-box;object-fit:contain;translate:calc((var(--w) - 34px)/2) calc((var(--w)/2 - 34px)/2);background:#ffb627;border-radius:50%;box-shadow:0 0 0 2px #17160f,0 0 12px 4px rgba(255,182,39,.75);z-index:9999!important}
#map .leaflet-marker-pane.zoom-2 .map-user-item-icon{--w:10px}
#map .leaflet-marker-pane.zoom-1 .map-user-item-icon{--w:19px}
#map .leaflet-marker-pane.zoom-0 .map-user-item-icon{--w:38px}` }));

  draw();
  setInterval(() => { if (!document.hidden) draw(); }, 1000);
})();
