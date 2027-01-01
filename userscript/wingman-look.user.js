// ==UserScript==
// @name         Wingman Look
// @namespace    wingman.torn
// @version      1.1.0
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
}`;
  document.head.append(style);
})();
