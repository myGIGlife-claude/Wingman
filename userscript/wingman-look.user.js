// ==UserScript==
// @name         Wingman Look
// @namespace    wingman.torn
// @version      1.10.0
// @description  Makes Torn's pages fit phones and open folding phones. Changes only how a page looks.
// @match        https://www.torn.com/*
// @run-at       document-end
// ==/UserScript==

// Pages are added one at a time, each from a real screenshot and layout.
(function () {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
/* Newspaper and bounties: the same letters as every other page. */
.newspaper-wrap,.bounties-wrap,.bounties-wrap li{font-family:Arial,sans-serif!important}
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
/* The Wingman app on a closed phone: one flat, warm surface instead of Torn's gray gradients, a shorter header, bigger numbers. */
@media (max-width:600px){
/* ".d" makes it stronger than the blue colors Torn sets while you are abroad. */
.wml-app body.d.dark-mode{background-color:#121210!important;--main-bg:#121210;--default-bg-panel-color:#1f1e1a;--default-bg-panel-active-color:#2b2923;--panel-bg-color:#1f1e1a;--bg-gray-e8-color:#2b2923;--default-panel-divider-outer-side-color:#121210;--default-panel-divider-inner-side-color:transparent;--panel-divider-outer-side-color:#121210;--panel-border-bottom-color:#2b2923;--divider-dark-color:#121210;--items-cont-description-bg-color:#191815;--items-cont-description-border-top-color:#2b2923;
--title-black-gradient:#2b2923;--title-black-linear-gradient:#2b2923;--default-panel-gradient:#2b2923;--default-panel-active-gradient:#3a372e;--title-gray-gradient:#3a372e;--tutorial-title-gradient:#2b2923;--tabs-bg-gradient:#2b2923;--tabs-active-bg-gradient:#1f1e1a;--tabs-dark-active-bg-gradient:#1f1e1a;--tabs-black-bg-gradient:#2b2923;--tabs-black-active-bg-gradient:#1f1e1a;--tabs-border-top-color:transparent;--tabs-border-bottom-color:#121210;
--default-divider-right-linear-gradient:none;--default-divider-left-linear-gradient:none;--title-text-shadow:none;--tabs-text-shadow:none;--input-background-color:#121210;--input-border-color:#3a372e;--sidebar-bars-divider-color:transparent;
--default-tabs-bg-gradient:#2b2923;--default-tabs-active-bg-gradient:#121210;--default-tabs-divider-left-gradient:none;--default-tabs-divider-right-gradient:none;--faction-war-notification-background:#2b2923;--info-dialog-msg-bg-gradient:#1f1e1a;
--btn-background:#3a372e;--btn-hover-background:#4a463a;--btn-active-background:#2b2923;--btn-disable-background:#1f1e1a;--btn-disable-color:#8a8578;--btn-border:1px solid #4a463a;--btn-text-shadow:none}
/* Header: no news line, flat bars. */
.wml-app .header-wrapper-bottom{display:none!important}
.wml-app .header-wrapper-top{background:#121210!important}
.wml-app #sidebarroot [class*="areas-mobile___"]{background:#121210!important;border:0!important;box-shadow:none!important}
/* Torn's links: all of them at once in two rows of icons, like the Items categories, instead of one row to swipe. Names stay for screen readers. */
.wml-app [class*="areas-mobile___"],.wml-app [class*="areas-mobile___"]>div,.wml-app [class*="areas-mobile___"] .swiper-container{height:auto!important;overflow:visible!important}
.wml-app [class*="areas-mobile___"] [class*="swiper-button___"]{display:none!important}
.wml-app [class*="areas-mobile___"] .swiper-wrapper{display:grid!important;grid-template-columns:repeat(12,minmax(0,1fr));gap:2px 0;width:auto!important;height:auto!important;padding:0 4px;box-sizing:border-box;transform:none!important}
/* While flying or in the hospital Torn shows fewer links: still two even rows. */
.wml-app [class*="areas-mobile___"] .swiper-wrapper:not(:has(>:nth-child(21))){grid-template-columns:repeat(10,minmax(0,1fr))}
.wml-app [class*="areas-mobile___"] .swiper-wrapper:not(:has(>:nth-child(17))){grid-template-columns:repeat(8,minmax(0,1fr))}
.wml-app [class*="areas-mobile___"] .swiper-wrapper:not(:has(>:nth-child(15))){grid-template-columns:repeat(7,minmax(0,1fr))}
/* The dark swipe fade of the status icons would lie on the chain bar; swiping still works. */
.wml-app [class*="user-information-mobile___"] [class*="swiperButton___"]{display:none!important}
.wml-app [class*="areas-mobile___"] .swiper-slide{width:auto!important;height:38px!important;margin:0!important;background:#2b2923}
.wml-app [class*="areas-mobile___"] [class*="area-mobile___"]{display:block!important;width:100%!important;height:38px!important;margin:0!important;padding:0!important}
.wml-app [class*="areas-mobile___"] [class*="area-mobile___"][class*="active___"]{background:#121210!important;box-shadow:inset 0 -3px #ffb627}
.wml-app [class*="areas-mobile___"] [class*="area-row___"]{width:100%!important;height:38px!important;margin:0!important;padding:0!important;top:0!important}
.wml-app [class*="areas-mobile___"] [class*="mobileLink___"]{display:flex!important;align-items:center;justify-content:center;width:100%!important;height:38px!important;margin:0!important;padding:0!important}
.wml-app [class*="areas-mobile___"] [class*="svgIconWrap___"]{display:flex!important;align-items:center;justify-content:center;width:auto!important;height:auto!important;margin:0!important;transform:scale(1.3)}
.wml-app [class*="areas-mobile___"] [class*="svgIconWrap___"]>*{margin:0!important}
.wml-app [class*="areas-mobile___"] [class*="mobileLink___"]>span:last-child:not([class*="svgIconWrap___"]){position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)}
.wml-app [class*="areas-mobile___"] [class*="mobileAmount___"]{top:2px!important;right:2px!important;left:auto!important}
/* Stocks: the same flat panels. */
.wml-app [class*="stockMarket___"] :is([class*="stockName___"],[class*="stockOwned___"],[class*="stockDividend___"]):not([class*="active___"]){background:#1f1e1a!important}
.wml-app #sidebarroot [class*="user-information-mobile___"]:not(.in-hospital,.in-jail){background:#121210!important}
.wml-app [class*="bars-mobile___"]{display:flex!important;gap:6px;height:34px!important;padding:0 12px!important}
.wml-app [class*="bars-mobile___"]>*{display:block!important;flex:1 1 auto;min-width:0!important;padding:0!important}
.wml-app [class*="bars-mobile___"] [class*="bar-value___"]{font:bold 12px/18px Arial,sans-serif!important;letter-spacing:-.3px;white-space:nowrap;overflow:visible!important}
.wml-app [class*="bars-mobile___"] [class*="bar-stats___"]{overflow:visible!important}
.wml-app [class*="bars-mobile___"] [class*="progress___"]{height:5px!important;border-radius:3px;overflow:hidden}
/* Page title: readable, and no empty band above it. */
.wml-app .content-wrapper{margin-top:4px!important}
.wml-app :is(.content-title>h4,[class*="titleContainer___"] h4,.crimes-app-header h4){font-size:19px!important;color:#ede7d3!important}
.wml-app :is(hr.page-head-delimiter,[class*="appHeaderWrapper___"] hr){visibility:hidden}
.wml-app .crimes-hub-crime [class*="crimeDetails___"]{background:#1f1e1a!important}
/* Travel: the same flat panels. */
.wml-app #travel-root :is([class*="inventoryPanel___"],[class*="itemControls___"],[class*="flightSelector___"],[class*="departPanel___"]){background:#1f1e1a!important}
.wml-app #travel-root [class*="inventoryPanel___"]{border-radius:10px 10px 0 0!important}
.wml-app #travel-root [class*="departPanel___"]{border-radius:0 0 10px 10px!important}
.wml-app #travel-root h5[class*="heading___"]{background:#2b2923!important;font-size:14px!important;border-radius:10px 10px 0 0!important}
/* In the air: the flight time and the speech bubble. */
.wml-app #travel-root :is([class*="flightProgressSection___"],[class*="fact___"]){background:#1f1e1a!important;border-color:#1f1e1a!important}
.wml-app #travel-root [class*="factWrapper___"] svg[class*="tail___"],.wml-app #travel-root [class*="factWrapper___"] svg[class*="tail___"] *{fill:#1f1e1a!important;stroke:none!important}
/* A crime's own page (Forgery and the others). */
.wml-app body.d.dark-mode .crimes-app{--crimes-crimeHeading-background:#2b2923;--crimes-crimeOption-bgColor:#1f1e1a;--crimes-crimeOption-hover-bgColor:#2b2923;--crimes-crimeOption-borderBottomColor:#121210;--crimes-crimeOption-image-bgGradient:none;--crimes-actionCallout-bgColor:#2b2923;--crimes-fullLock-panel-bgColor:#2b2923;--crimes-statsPanel-bgColor:#1f1e1a;--crimes-skeleton-element-color:#121210;--crimes-skeleton-group-dim-bg:rgba(31,30,26,.5)}
/* Missions: the picture stays, the gray behind it and the text goes. */
.wml-app #missionsMainContainer :is(.giver-wrap,.giver-tabs-wrap,.giver-tabs>li:not(.ui-state-active),.tab-cont>.info,.acc-header){background-color:#1f1e1a!important}
/* Profile: level, rank and age on flat plates instead of shiny ones. */
.wml-app .profile-wrapper .box-info :is(.box-value,.box-value>li,.l-ear,.r-ear){background:none!important}
.wml-app .profile-wrapper .box-info .block-value{background:#2b2923!important;border-radius:8px}
.wml-app .profile-wrapper .box-info :is(.reflection,.horizontal-divider){display:none!important}
/* Recruit Citizens: flat tabs, the open one marked. */
.wml-app .main-promotion-cont .tabs>li{background:#2b2923!important;border-color:#121210!important}
.wml-app .main-promotion-cont .tabs>li.ui-state-active{background:#121210!important;box-shadow:inset 0 -3px #ffb627}
.wml-app .main-promotion-cont .tabs>li.ui-state-active .title{background:#2b2923!important;border-color:#121210!important}
.wml-app .main-promotion-cont .t-delimiter{display:none!important}
/* Items: flat category buttons, the open one marked, larger names. */
.wml-app .items-wrap #categoriesList>li.ui-state-default{background:#2b2923!important;border-color:#121210!important}
.wml-app .items-wrap #categoriesList>li.ui-state-active{background:#121210!important;box-shadow:inset 0 -3px #ffb627}
.wml-app .items-wrap #categoriesList>li::before,.wml-app .items-wrap #categoriesList>li::after{display:none!important}
.wml-app .itemsList>li .name-wrap{font-size:14px!important}
/* Lists of players: room for "Traveling", and the fair fight number below the name instead of on it. */
.wml-app [class*="tableWrapper___"] [class*="status___wSCfg"]{padding:0 3px!important}
.wml-app .honor-text-wrap[data-wmtg-ff]{overflow:visible!important}
.wml-app .honor-text-wrap[data-wmtg-ff]::after{bottom:-7px;font-size:9px;line-height:11px}
/* Softer corners on every panel. */
.wml-app :is(.top-round,.title-black.top-round,[class*="eventsListWrapper___"]>header){border-radius:10px 10px 0 0!important}
.wml-app .bottom-round{border-radius:0 0 10px 10px!important}
.wml-app .border-round{border-radius:10px!important}
}
/* The Wingman app on an open Fold: Torn's full page (1003px or a little more), with the space at the sides given to Torn's links. The app makes all words 20% larger. */
@media (min-width:1001px) and (max-width:1060px){
.wml-app #mainContainer:has(>#sidebarroot){width:100%!important;max-width:none!important;box-sizing:border-box;margin:0!important;padding:0 2px!important;justify-content:space-between}
.wml-app #mainContainer>#sidebarroot{zoom:1.2;flex:none;margin:10px 0 0!important}
.wml-app #mainContainer>#sidebarroot~.content-wrapper{flex:none;width:784px!important;margin-left:0!important;margin-right:0!important;padding-bottom:80px!important}
/* Attack page: no links beside it, so it gets that room too. */
.wml-app #mainContainer .content-wrapper:has(.attack-root,#attack-root){zoom:1.15;float:none!important;margin-left:auto!important;margin-right:auto!important}
/* Words with no room to grow. */
.wml-app #sidebarroot :is([class*="bar-name___"],[class*="bar-value___"],[class*="bar-descr___"],[class*="point-block___"] *){font-size:10px!important;letter-spacing:0!important}
.wml-app .header-menu .menu-item-link .link-text{font-size:10px!important;letter-spacing:0!important}
.wml-app .ui-tabs-anchor .tab-name{font-size:.85em!important}
.wml-app :is(.bounties-list,.bounties-list-title) :is(li,a,span):not(.clear){font-size:12.5px!important}
.wml-app .quick-links-wrap .rows a>span{font-size:11.5px!important;letter-spacing:-.2px}
.wml-app #chatRoot{zoom:1.35}
.wml-app #chatRoot button *{white-space:nowrap}
}`;
  if (window.WingmanNative) document.documentElement.classList.add('wml-app');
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
  const soon = () => { if (!wait) wait = setTimeout(widen, 250); };
  widen();
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  fold.addEventListener('change', soon);
})();
