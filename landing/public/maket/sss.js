/* ——— SSS AKORDIYONU ———
   Kaynak: landing/src/components/sections/Faq.tsx (`open === i` kalibi).

   ⚠️ AYNI ANDA TEK SORU ACIK. Hepsini birden acilabilir yapmak on dort
      soruda iki ekranlik bir duvar uretiyor; kaynakta da tek acik. */

(function () {
  'use strict';

  var kok = document.querySelector('.sss-liste');
  if (!kok) return;

  var ogeler = [].slice.call(kok.querySelectorAll('.sss-oge'));
  var dugmeler = ogeler.map(function (o) { return o.querySelector('.sss-soru'); });

  function ac(i) {
    ogeler.forEach(function (o, j) {
      var acik = j === i;
      o.classList.toggle('acik', acik);
      dugmeler[j].setAttribute('aria-expanded', acik ? 'true' : 'false');
      /* ⚠️ Kapali cevap `inert`: ekran okuyucu ve Tab tusu kapali metne
         girmesin. `display: none` kullanamiyoruz, cunku yukseklik gecisi
         gercek yuksekligi olcuyor. */
      var cevap = o.querySelector('.sss-cevap');
      if (acik) cevap.removeAttribute('inert');
      else cevap.setAttribute('inert', '');
    });
  }

  dugmeler.forEach(function (b, i) {
    b.addEventListener('click', function () {
      ac(ogeler[i].classList.contains('acik') ? -1 : i);
    });
    b.addEventListener('keydown', function (e) {
      var y = null;
      if (e.key === 'ArrowDown') y = (i + 1) % dugmeler.length;
      else if (e.key === 'ArrowUp') y = (i - 1 + dugmeler.length) % dugmeler.length;
      else if (e.key === 'Home') y = 0;
      else if (e.key === 'End') y = dugmeler.length - 1;
      if (y === null) return;
      e.preventDefault();      /* yoksa ok tusu sayfayi da kaydirir */
      dugmeler[y].focus();
    });
  });

  ac(-1);
})();
