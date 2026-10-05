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

  var kaydirma = 0;
  var sarmal = document.getElementById('ustmenu-sarmal');
  if (!sarmal) return;
  var dugme = sarmal.querySelector('.menu-dugme');
  var baglar = document.getElementById('ustmenu-baglar');
  if (!dugme || !baglar) return;

  function ayarla(acik) {
    sarmal.classList.toggle('menu-acik', acik);
    dugme.setAttribute('aria-expanded', acik ? 'true' : 'false');
    dugme.setAttribute('aria-label', acik ? 'Menüyü kapat' : 'Menüyü aç');
    /* ⚠️⚠️ GOVDE KAYDIRMASI KILITLENIYOR (2026-10-05, menu tam ekran oldu).
       Kilitlenmezse menu acikken parmak arkadaki sayfayi kaydiriyor; menu
       tam ekran oldugu icin kullanici bunu GORMUYOR ve kapatinca kendini
       bambaska bir yerde buluyor.
       ⚠️ `overflow:hidden` TEK BASINA YETMIYOR iOS Safari'de: `position:fixed`
          + kaydirma konumunu saklayip geri vermek gerekiyor, yoksa menu
          kapaninca sayfa tepeye ziplar. */
    /* ⚠️ SINIF BELGE KOKUNDE: menu tam ekran oldugu icin sayfanin kendi
       yapiskan alt cagri cubugu (`.mobil-alt-cta`, z-50) menunun USTUNDE
       kaliyordu ve menunun kendi dugmesini ortuyordu. Kok sinifi o cubugu
       menu aciksa gizliyor (gerekcesi `taban.css`te). */
    document.documentElement.classList.toggle('menu-acik-govde', acik);
    if (acik) {
      kaydirma = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = '-' + kaydirma + 'px';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.overflow = 'hidden';
    } else if (document.body.style.position === 'fixed') {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.overflow = '';
      window.scrollTo(0, kaydirma);
    }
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
