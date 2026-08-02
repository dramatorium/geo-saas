/* Okami — ağırlıklı ("yağ gibi") kaydırma motoru.
   08-02, kullanıcı: "smooth kaydırma olmadı, yağ gibi kaymalı".

   ★ YÖNTEM SEÇİMİ — NEDEN SARMALAYICI TRANSFORM DEĞİL:
   Yaygın "virtual scroll" yaklaşımı gövdeyi bir kaba alıp `transform:translate3d`
   ile kaydırır. O yöntem BU SAYFAYI BOZAR: `position:sticky` transform'lu bir
   atanın içinde çalışmaz → hibritin üç pinli perdesi ölür. Ayrıca IntersectionObserver
   ve çapa atlamaları da bozulur.
   Bunun yerine NATIVE SCROLL KORUNUR: tekerlek olayı yakalanır, hedef konum
   biriktirilir, her karede `window.scrollTo` ile hedefe doğru yumuşatılır.
   Böylece scrollY gerçek kalır → sticky, IO, çapa, scrollbar, klavye hepsi çalışır.

   ⚠️ KARE HIZINDAN BAĞIMSIZ yumuşatma: `k = 1 - e^(-SPEED*dt)`. Sabit çarpan
   (current += diff*0.1) 60Hz'de doğru, 120Hz ekranda İKİ KAT hızlı hissettirir.

   ⚠️ DOKUNMA HİÇ DOKUNULMAZ: iOS/Android'in kendi momentum'u zaten yumuşak ve
   ondan daha iyisini taklit etmek gecikme üretir. Yalnız `wheel` yakalanır.

   ⚠️ DIŞARIDAN GELEN KAYDIRMA (klavye, çapa, scrollbar sürükleme) hedefi bozardı;
   `scroll` olayında gerçek konum bizim `current`imizden saparsa hedef SENKRONLANIR.

   ⚠️ REDUCE-MOTION: bu prototipte VARSAYILAN AÇIK, çünkü kullanıcı (Reduce Motion
   açık bir makinede) bunu açıkça istedi — kapalı olsaydı hiç göremezdi.
   ⛔ ÜRETİME ALINIRSA: kaydırma ele geçirme, vestibüler rahatsızlığı olan
   ziyaretçilerde tam da reduce-motion'ın koruduğu şeydir. Canlıda
   `prefers-reduced-motion: reduce` olanlara NATIVE bırakılmalı — aşağıdaki
   RESPECT_REDUCE bayrağı `true` yapılarak.
   Önizleme/kapatma: `?smooth=0` → motor hiç kurulmaz.

   CSP script-src 'self' → ayrı dosya, inline yok. */
(function () {
  'use strict';

  var RESPECT_REDUCE = false;   // ⛔ üretimde true (yukarıdaki nota bak)
  var SPEED = 7.5;              // zaman sabiti ≈ 1/SPEED ≈ 133ms. TEK AYAR DÜĞMESİ:
                              // küçült → daha ağır/uzun süzülme, büyüt → daha çabuk yetişir.
  var SETTLE = 0.4;             // px — bu farkın altında hedefe yapış, döngüyü durdur

  try {
    if (new URLSearchParams(location.search).get('smooth') === '0') return;
  } catch (e) { /* URLSearchParams yoksa devam */ }

  if (RESPECT_REDUCE) {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) { /* matchMedia yoksa devam */ }
  }

  // Dokunmatik birincil cihazlarda hiç kurulma — native momentum daha iyi.
  try {
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  } catch (e) { /* devam */ }

  var doc = document.documentElement;

  // ⚠️ CSS `scroll-behavior:smooth` ile ÇAKIŞIR: tarayıcı da yumuşatmaya çalışır,
  // iki yumuşatıcı üst üste binince hareket "sünüyor" ve çapalar geç oturuyor.
  // Motor kurulduğu an native yumuşatma kapatılır; çapaları biz taşıyoruz.
  doc.style.scrollBehavior = 'auto';

  var target = window.scrollY || 0;
  var current = target;
  var running = false;
  var last = 0;

  function maxScroll() {
    return Math.max(0, doc.scrollHeight - window.innerHeight);
  }
  function clamp(v) {
    var m = maxScroll();
    return v < 0 ? 0 : v > m ? m : v;
  }

  function loop(now) {
    if (!last) last = now;
    var dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;            // sekme arkaplandan dönerse sıçratma

    // Kare hızından bağımsız üstel yumuşatma.
    var k = 1 - Math.exp(-SPEED * dt);
    current += (target - current) * k;

    if (Math.abs(target - current) < SETTLE) {
      current = target;
      running = false;
      last = 0;
    }

    window.scrollTo(0, current);
    if (running) requestAnimationFrame(loop);
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    requestAnimationFrame(loop);
  }

  // deltaMode: 0=piksel, 1=satır, 2=sayfa. Normalize edilmezse trackpad ile
  // fare tekerleği arasında uçurum olur.
  function deltaOf(e) {
    var d = e.deltaY;
    if (e.deltaMode === 1) d *= 16;
    else if (e.deltaMode === 2) d *= window.innerHeight;
    return d;
  }

  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey) return;                       // pinch-zoom — dokunma
    if (e.defaultPrevented) return;
    // Kendi kaydırma alanı olan bir öğenin (modal, kod bloğu) içindeysek karışma.
    var n = e.target;
    while (n && n !== document.body) {
      if (n.scrollHeight - n.clientHeight > 2) {
        var st = getComputedStyle(n).overflowY;
        if (st === 'auto' || st === 'scroll') return;
      }
      n = n.parentElement;
    }
    e.preventDefault();
    target = clamp(target + deltaOf(e));
    start();
  }, { passive: false });

  // Dışarıdan gelen kaydırma (klavye, scrollbar sürükleme, çapa, programatik):
  // gerçek konum bizimkinden saptıysa hedefi ona senkronla, yoksa kavga ederiz.
  window.addEventListener('scroll', function () {
    if (running) return;                          // kendi hareketimiz
    var y = window.scrollY || 0;
    if (Math.abs(y - current) > 2) { current = y; target = y; }
  }, { passive: true });

  window.addEventListener('resize', function () {
    target = clamp(target);
  }, { passive: true });

  // Çapa bağlantıları: native smooth kapalı olduğu için kendimiz yumuşatıyoruz.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var id = a.getAttribute('href');
    if (!id || id === '#') return;
    var el = document.querySelector(id);
    if (!el) return;
    e.preventDefault();
    target = clamp(el.getBoundingClientRect().top + window.scrollY);
    start();
  });
})();
