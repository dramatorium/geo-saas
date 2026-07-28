/* Okami — SSS sayfası JS (FAQ akordeon + reveal). CSP script-src 'self' için harici.
   07-26: KARANLIK TEMA KALDIRILDI — toggleTheme + #themeTg listener silindi (landing ile birlikte). */
(function () {
  'use strict';
  // FAQ akordeon
  document.querySelectorAll('.faq-q').forEach(function (q) {
    q.addEventListener('click', function () {
      var open = q.closest('.faq-item').classList.toggle('open');
      q.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // FAQ reveal (görünürce animasyonla belir)
  var faq = document.querySelector('.faq');
  if (faq) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { faq.classList.add('in'); io.disconnect(); } });
      }, { threshold: 0.08 });
      io.observe(faq);
    } else { faq.classList.add('in'); }
  }
})();
