/* ——— HERO ANA EYLEMI: DUGME -> ADRES CUBUGU ———
   2026-09-30 kullanici karari. Kapali haldeyken sayfadaki oteki dolu
   dugmelerden farksiz; tiklayinca ayni hapin icinde bir adres alani
   aciliyor ve girilen adres `/register?url=...` olarak on dolduruluyor.

   ⚠️⚠️ ILERLEMELI IYILESTIRME: isaretlemede zaten calisan bir form var
      (`action="/register" method="get"`). Bu betik yuklenmezse dugmeye
      basmak dogrudan kayit sayfasina goturuyor. O yuzden burada hicbir
      sey "kurulmuyor", yalnizca acilma davranisi EKLENIYOR.
   ⚠️ GIRDI KAPALIYKEN `disabled`: iki isi birden goruyor, Tab sirasindan
      cikariyor ve formun bos `?url=` gondermesini engelliyor. Acarken
      kaldiriliyor, kapanirken geri konuyor.
   ⚠️ ILK TIK GONDERMEZ: kapaliyken `preventDefault`. Yoksa kullanici
      adresini yazamadan kayit sayfasina gidiyor.
   ⚠️ BOS GONDERIM DE GECERLI: kullanici acip bir sey yazmadan gonderirse
      form bos `url` ile gitmesin diye girdi tekrar `disabled` ediliyor;
      hedef sade `/register` oluyor. */

(function () {
  'use strict';

  var form = document.getElementById('hero-cta');
  if (!form) return;
  var girdi = form.querySelector('.hero-cta-girdi');
  var dugme = form.querySelector('.hero-cta-dugme');
  if (!girdi || !dugme) return;

  function ac() {
    form.classList.add('acik');
    girdi.disabled = false;
    dugme.setAttribute('aria-label', 'Adresi gönder');
    /* ⚠️ Odak GECIS BITMEDEN veriliyor: beklenirse mobilde klavye gec
       aciliyor ve arada bir kare bos hap goruluyor. */
    girdi.focus();
  }

  function kapa() {
    form.classList.remove('acik');
    girdi.disabled = true;
    girdi.value = '';
    dugme.removeAttribute('aria-label');
  }

  dugme.addEventListener('click', function (e) {
    if (form.classList.contains('acik')) return;   /* acikken normal gonderim */
    e.preventDefault();
    ac();
  });

  form.addEventListener('submit', function () {
    /* Bos birakildiysa parametreyi hic gonderme. */
    if (!girdi.value.trim()) girdi.disabled = true;
  });

  girdi.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    kapa();
    dugme.focus();
  });

  /* Disariya tiklayinca kapanir, ama YAZILMISSA kapanmaz: kullanicinin
     yazdigi adresi sessizce silmek kotu. */
  document.addEventListener('click', function (e) {
    if (!form.classList.contains('acik')) return;
    if (form.contains(e.target)) return;
    if (girdi.value.trim()) return;
    kapa();
  });
})();
