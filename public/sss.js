/* Okami — SSS sayfası JS (tema toggle + FAQ akordeon + reveal). CSP script-src 'self' için harici. */
(function () {
  'use strict';
  // Tema değiştir — iris geçişi (varsa), landing ile aynı davranış
  var tg = document.getElementById('themeTg');
  function toggleTheme(cx, cy) {
    var el = document.documentElement, next = el.dataset.theme === 'dark' ? 'light' : 'dark';
    var apply = function () { el.dataset.theme = next; try { localStorage.setItem('geo-theme', next); } catch (e) {} };
    if (document.startViewTransition && typeof cx === 'number') {
      el.style.setProperty('--vt-x', cx + 'px'); el.style.setProperty('--vt-y', cy + 'px');
      document.startViewTransition(apply);
    } else { apply(); }
  }
  if (tg) tg.addEventListener('click', function () {
    var r = tg.getBoundingClientRect(); toggleTheme(r.left + r.width / 2, r.top + r.height / 2);
  });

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
