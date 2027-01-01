// ==UserScript==
// @name         Wingman Look
// @namespace    wingman.torn
// @version      1.0.0
// @description  Makes Torn's pages fit phones and open folding phones. Changes only how a page looks.
// @match        https://www.torn.com/*
// @run-at       document-end
// ==/UserScript==

// Pages are added one at a time, each from a real screenshot and layout.
(function () {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
/* Flight page: the time left comes first, clear of the chat buttons. */
.content-wrapper.travelling [class*="flightProgressSection___"]{order:-1;margin:0 0 10px}
.content-wrapper.travelling{padding-bottom:56px}
/* Torn keeps the page 386px wide from 601px up. Use the whole screen instead. */
@media (min-width:601px) and (max-width:1000px){
.content-wrapper.travelling{width:auto!important;max-width:none!important;flex:1 1 auto;min-width:0;margin-left:12px!important;margin-right:12px!important}
}`;
  document.head.append(style);
})();
