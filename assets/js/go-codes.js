/* go-codes.js: draws each code on go/codes.html with the site's own QR generator (assets/js/share-kit.js). */
(function () {
  'use strict';
  function draw() {
    var K = window.TOLShareKit;
    if (!K || !K.qr || !K.qr.svg) return false;
    Array.prototype.forEach.call(document.querySelectorAll('.gc-qr[data-qr]'), function (el) {
      if (el.firstChild) return;
      var svg = K.qr.svg(el.getAttribute('data-qr'));
      if (svg) { svg.setAttribute('aria-hidden', 'true'); el.appendChild(svg); }
    });
    return true;
  }
  function go() { if (!draw()) setTimeout(go, 150); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
