/* ——— DAR EKRAN MENUSU ———
   Kapsulun kendisi aciliyor; ayri bir menu listesi YOK (bkz. index.html
   `.menu-acik` kurallari).

   ⚠️ SINIF SARMALDA, dugmede degil: acik haldeki zemin, golge ve izgara
      `.ustmenu-sarmal.menu-acik` uzerinden geliyor, cunku degisen sey
      dugme degil kapsulun tamami.
   ⚠️ GENISLERKEN KAPANIR: kullanici telefonu yan cevirdiginde ya da
      pencere buyudugunde menu aciksa, masaustu duzeninde `display: none`
      kalkiyor ve baglar ust uste biniyor. */

(function () {
  'use strict';

  var sarmal = document.getElementById('ustmenu-sarmal');
  if (!sarmal) return;
  var dugme = sarmal.querySelector('.menu-dugme');
  var baglar = document.getElementById('ustmenu-baglar');
  if (!dugme || !baglar) return;

  function ayarla(acik) {
    sarmal.classList.toggle('menu-acik', acik);
    dugme.setAttribute('aria-expanded', acik ? 'true' : 'false');
    dugme.setAttribute('aria-label', acik ? 'Menüyü kapat' : 'Menüyü aç');
  }

  dugme.addEventListener('click', function () {
    ayarla(dugme.getAttribute('aria-expanded') !== 'true');
  });

  /* Bir baga basinca menu kapansin: ayni sayfa icinde capaya gidiyoruz,
     menu acik kalirsa hedefin ustunu ortuyor. */
  sarmal.addEventListener('click', function (e) {
    if (e.target.closest('a')) ayarla(false);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (dugme.getAttribute('aria-expanded') !== 'true') return;
    ayarla(false);
    dugme.focus();          /* odak kaybolmasin, dugmeye geri dönsün */
  });

  /* Disariya tiklayinca kapanir. */
  document.addEventListener('click', function (e) {
    if (sarmal.contains(e.target)) return;
    if (dugme.getAttribute('aria-expanded') === 'true') ayarla(false);
  });

  var genis = window.matchMedia('(min-width: 901px)');
  (genis.addEventListener ? genis.addEventListener.bind(genis, 'change')
                          : genis.addListener.bind(genis))(function (e) {
    if (e.matches) ayarla(false);
  });
})();
