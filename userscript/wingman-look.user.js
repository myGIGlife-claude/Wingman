// ==UserScript==
// @name         Wingman Look
// @namespace    wingman.torn
// @version      1.5.0
// @description  Makes Torn's pages fit phones and open folding phones. Changes only how a page looks.
// @match        https://www.torn.com/*
// @run-at       document-end
// ==/UserScript==

// Pages are added one at a time, each from a real screenshot and layout.
(function () {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
@media (max-width:1000px){
/* Every page: the last lines stay clear of the chat buttons, and the menu names stop running into each other. */
.content-wrapper{padding-bottom:56px!important}
[class*="area-mobile___"] [class*="mobileLink___"]>span:last-child{text-transform:none!important;letter-spacing:-.2px}
/* Lists of people: plain names instead of banners. */
:is(.users-list,.user-info-list-wrap) .honor-text-wrap{width:auto!important;height:auto!important;background:none!important}
:is(.users-list,.user-info-list-wrap) .honor-text-wrap :is(img,.honor-text-svg){display:none!important}
:is(.users-list,.user-info-list-wrap) .honor-text-wrap .honor-text:not(.honor-text-svg){position:static!important;width:auto!important;color:#74c0fc!important;font:bold 14px/20px Arial,sans-serif!important;letter-spacing:0!important;text-shadow:none!important;text-transform:none!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
/* The fair fight number stands after the name, large enough to read. */
:is(.users-list,.user-info-list-wrap) .honor-text-wrap[data-wmtg-ff]{display:inline-flex!important;align-items:center;gap:8px;max-width:100%}
:is(.users-list,.user-info-list-wrap) .honor-text-wrap[data-wmtg-ff]::after{position:static;flex:none;padding:2px 6px;font-size:13px;line-height:16px;border-radius:3px}
:is(.users-list,.user-info-list-wrap) .user.name{box-sizing:border-box;padding-left:10px!important;text-align:left!important}
.user-info-list-wrap .user-name{text-align:left!important}
}
/* Flight page: the time left comes first. Our own flight timer would only repeat it. */
.content-wrapper.travelling [class*="flightProgressSection___"]{order:-1;margin:0 0 10px}
.content-wrapper.travelling:has([class*="flightProgressSection___"]) #ocrp-root:not(.is-open,.alarm){display:none}
/* Torn lays pages out 386px wide from 601px up. Use the whole screen instead. */
@media (min-width:601px) and (max-width:1000px){
#mainContainer .content-wrapper.travelling{width:auto!important;max-width:none!important;flex:1 1 auto;min-width:0;margin-left:12px!important;margin-right:12px!important}
.travelling .gallery-wrapper.pagination{width:auto!important}
.travelling .info-msg .msg{width:auto!important;max-width:none!important}
/* Hospital: the reason ends before the revive button. */
.travelling .hospital-list-wrapper .reason{box-sizing:border-box;padding-right:56px!important}
/* People abroad: one line each instead of two. */
.travel-people .users-list>li{display:flex;align-items:center}
.travel-people .left-right-wrapper{display:flex;flex:1;min-width:0}
.travel-people .left-side{display:flex;flex:1;min-width:0;width:auto!important}
.travel-people .left-side .user.name{flex:1;min-width:0;width:auto!important;overflow:hidden}
.travel-people .left-side .level{order:1;flex:none;width:52px!important}
.travel-people .left-side .level::before{content:'Lv '}
.travel-people .right-side{display:flex;flex:none;width:auto!important}
.travel-people .right-side .status{width:112px!important}
.travel-people .right-side .attack{width:64px!important}
.travel-people .center-side-bottom{flex:none;width:190px!important;border:0!important}
/* Other pages: larger, and as wide as the screen. The script below works out the widths. */
#mainContainer .content-wrapper.wml-wide{zoom:1.25;width:auto!important;max-width:none!important;flex:1 1 auto;min-width:0;margin-left:10px!important;margin-right:10px!important}
.wml-wide [data-wml-w]{width:var(--wml-w)!important;max-width:none!important}
/* Pages with a map or a game measure themselves: only larger, in Torn's own proportions. */
#mainContainer .content-wrapper.wml-zoom{zoom:1.75}
}
/* The Wingman app on an open Fold: Torn's full page (1003px or a little more), with the space at the sides given to Torn's links. The app makes all words 20% larger. */
@media (min-width:1001px) and (max-width:1060px){
.wml-app #mainContainer:has(>#sidebarroot){width:100%!important;max-width:none!important;box-sizing:border-box;margin:0!important;padding:0 2px!important;justify-content:space-between}
.wml-app #mainContainer>#sidebarroot{zoom:1.2;flex:none;margin:10px 0 0!important}
.wml-app #mainContainer>#sidebarroot~.content-wrapper{flex:none;width:784px!important;margin-left:0!important;margin-right:0!important;padding-bottom:80px!important}
/* Words with no room to grow. */
.wml-app #sidebarroot :is([class*="bar-name___"],[class*="bar-value___"],[class*="bar-descr___"],[class*="point-block___"] *){font-size:10px!important;letter-spacing:0!important}
.wml-app .header-menu .menu-item-link .link-text{font-size:10px!important;letter-spacing:0!important}
.wml-app .ui-tabs-anchor .tab-name{font-size:.85em!important}
.wml-app :is(.bounties-list,.bounties-list-title) :is(li,a,span):not(.clear){font-size:12.5px!important}
.wml-app .quick-links-wrap .rows a>span{font-size:11.5px!important;letter-spacing:-.2px}
.wml-app #chatRoot{zoom:1.35}
.wml-app #chatRoot button *{white-space:nowrap}
/* City map: as tall as the screen allows. */
.wml-app #map-cont :is(#map,.leaflet-container){height:calc(100vh - 190px)!important}
}`;
  if (window.WingmanNative) document.documentElement.classList.add('wml-app');
  // A map measures itself once, so it is told to look again after it got taller.
  const maps = new WeakSet();
  const wakeMap = () => { const m = document.querySelector('.wml-app #map-cont .leaflet-container'); if (m && m.offsetHeight && !maps.has(m)) { maps.add(m); dispatchEvent(new Event('resize')); } };
  document.head.append(style);

  const fold = matchMedia('(min-width:601px) and (max-width:1000px)');
  const SMALL = 70; // icons, thumbnails and the like keep their size next to wider neighbors
  const KEEP = /^(IMG|CANVAS|IFRAME|VIDEO|INPUT|BUTTON|SELECT|TEXTAREA|BR|SCRIPT|STYLE)$/;
  const px = (s, ...names) => names.reduce((n, k) => n + (parseFloat(s[k]) || 0), 0);
  const seen = new WeakMap(); // box -> its inner width and its rows of children, in Torn's own layout
  let wait = 0, failed = '';

  function measure(box, depth) {
    const s = getComputedStyle(box), rows = [];
    seen.set(box, { was: box.clientWidth - px(s, 'paddingLeft', 'paddingRight'), rows });
    for (const el of box.children) {
      if (el instanceof HTMLElement && !el.offsetWidth) continue; // a closed tab: measured when it opens
      if (!seen.get(el)) seen.set(el, null);
      if (!(el instanceof HTMLElement) || KEEP.test(el.tagName) || el.id === 'ocrp-root') continue;
      const c = getComputedStyle(el);
      if (/absolute|fixed/.test(c.position) || c.display === 'inline' || c.display.startsWith('table')) continue;
      const k = { el, w: el.offsetWidth, gap: px(c, 'marginLeft', 'marginRight'), edge: c.boxSizing === 'border-box' ? 0 : px(c, 'paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'), x: el.offsetLeft, y: el.offsetTop, h: el.offsetHeight };
      // Side by side means: starts where the one before it ends, above that one's bottom.
      const last = rows.at(-1)?.at(-1);
      if (last && k.x >= last.x + last.w - 3 && k.y < last.y + last.h - 2) rows.at(-1).push(k); else rows.push([k]);
      if (depth < 16) measure(el, depth + 1);
    }
  }

  // Every row that filled its box before fills it again, each part in proportion.
  function share(box) {
    const old = seen.get(box);
    if (!old || old.was < 60) return;
    const now = box.clientWidth - px(getComputedStyle(box), 'paddingLeft', 'paddingRight'), sizes = new Map();
    if (now < old.was + 10) return;
    for (const row of old.rows) {
      const sum = row.reduce((n, k) => n + k.w, 0), gaps = row.reduce((n, k) => n + k.gap, 0);
      const big = row.filter(k => k.w > SMALL), parts = big.length ? big : row, total = parts.reduce((n, k) => n + k.w, 0);
      const full = sum + gaps >= old.was - 24 && sum + gaps <= old.was + 2;
      for (const k of row) {
        if (full && parts.includes(k)) sizes.set(k.w, Math.floor((now - (old.was - total)) * k.w / total));
        const w = full && !parts.includes(k) ? 0 : sizes.get(k.w); // a last, half-empty row follows the rows above it
        if (w) { k.el.style.setProperty('--wml-w', w - k.edge + 'px'); k.el.dataset.wmlW = ''; }
        share(k.el);
      }
    }
  }

  function widen() {
    wait = 0;
    const page = document.querySelector('.content-wrapper');
    if (!page) return;
    const on = fold.matches && !page.matches('.travelling'), zoom = on && (failed === location.href || /[?&]sid=(crimes|travel)\b/.test(location.search));
    if (on && !zoom && (!seen.has(page) || [...page.querySelectorAll('*')].some(e => !seen.has(e) && seen.get(e.parentElement) && e.offsetWidth))) {
      const y = scrollY;
      page.classList.remove('wml-wide', 'wml-zoom'); // back to Torn's layout for a moment, never drawn
      measure(page, 0);
      page.classList.add('wml-wide');
      share(page);
      if (scrollY !== y) scrollTo({ top: y, behavior: 'instant' });
    } else if (on && !zoom && !page.classList.contains('wml-wide')) { page.classList.add('wml-wide'); share(page); }
    page.classList.toggle('wml-zoom', zoom);
    page.classList.toggle('wml-wide', on && !zoom);
    // A page that would run off the side keeps Torn's proportions.
    if (on && !zoom && document.documentElement.scrollWidth > innerWidth + 4) { failed = location.href; widen(); }
  }
  const soon = () => { if (!wait) wait = setTimeout(() => { widen(); wakeMap(); }, 250); };
  widen();
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  fold.addEventListener('change', soon);
})();
