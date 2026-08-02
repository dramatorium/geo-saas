/* Okami — scrollytelling motoru (landing). İki primitif:
   [data-reveal] → görününce .is-in (IntersectionObserver, tek atış). Çıplak CSS varsayılanı
                   DAİMA görünür; "gizli başlangıç" yalnız html.js + prefers-reduced-motion:
                   no-preference altında tanımlı (index.html <style>).
   [data-scrub]  → bölüm-içi scroll ilerlemesi: --p (0..1, kuantalı) + data-stage
                   (eşikler HTML'de: data-stage-at="0.18,0.42,0.68"). Tek tüketici: .act-problem.
   Reduce-motion (07-12 kararı): yalnız [data-reveal] son hâle basılır; [data-scrub] YAŞAR —
   scroll-orantılı ilerleme otonom animasyon değildir (kullanıcı kaydırdıkça işler, durunca durar);
   kart geçiş transition'ları CSS'te no-preference'a bağlı kaldığından reduce'ta değişimler ANLIK.
   IO'suz tarayıcı: her şey son hâline basılır, hiçbir listener takılmaz.
   CSP script-src 'self' için harici dosya (defer). tour.js'in rAF+passive deseninin genellemesi. */
(function () {
  'use strict';
  var doc = document;

  // emekli ürün turunun bayrağını temizle (tour.js/tour-gate.js kaldırıldı; eski ziyaretçide kalmasın)
  try { localStorage.removeItem('okami-tour-seen'); } catch (e) {}

  var reveals = Array.prototype.slice.call(doc.querySelectorAll('[data-reveal]'));
  var scrubs = Array.prototype.slice.call(doc.querySelectorAll('[data-scrub]'));
  if (!reveals.length && !scrubs.length) return;

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function parseStages(el) {
    var raw = el.getAttribute('data-stage-at') || '';
    return raw.split(',').map(parseFloat).filter(function (n) { return !isNaN(n); });
  }
  // kısa devre: her şey açık/son aşamada, dinleyici yok.
  // data-p-final: "son hâl" her bölüm için p=1 DEĞİL — hero'da p=1 filmin sonu + metnin ERİMİŞ hâli
  // (opacity --p'ye bağlı), yani IO'suz tarayıcıda başlık/CTA görünmez kalırdı. Hero data-p-final="0"
  // ile başlangıç karesinde + metin tam görünür donar. Varsayılan (öznitelik yoksa) eskisi gibi 1.
  function finalize() {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
    scrubs.forEach(function (el) {
      el.style.setProperty('--p', el.getAttribute('data-p-final') || '1');
      el.setAttribute('data-stage', String(parseStages(el).length));
    });
  }
  if (!('IntersectionObserver' in window)) { finalize(); return; }

  // --- [data-reveal]: tek atışlık giriş (reduce'ta anında son hâl — giriş animasyonu yok)
  if (reduce) {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); rio.unobserve(en.target); }
      });
    }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { rio.observe(el); });
  }

  if (!scrubs.length) return;

  // --- [data-scrub]: --p + data-stage (offsetTop önbellekli; yalnız görünüre-yakın bölümler ölçülür)
  // SAYFA-BOYU SCRUB İSTİSNASI (08-02): <body>/<html> hedef olduğunda aktiflik kapısı
  // atlanır ve öğe daima aktif sayılır. Gerekçe MANTIKSAL: kapının işi "görüş alanına
  // yakın olmayan bölümleri ölçme" — sayfanın tamamını kaplayan bir öğe her zaman
  // görüş alanındadır, dolayısıyla orada gözlemci hem gereksiz hem de doğrulanması zor.
  // ⚠️ DÜRÜSTLÜK NOTU: bu istisnayı ilk yazarken gerekçe olarak "IO body için hiç
  // tetiklenmiyor, ölçtüm" denmişti — o ölçüm GEÇERSİZDİ: test, tarayıcı paneli gizliyken
  // (document.hidden=true) yapılmıştı ve gizli sayfada IO callback'leri ertelenir,
  // requestAnimationFrame de hiç koşmaz (ölçüldü: 300ms'de 0 kare). Yani IO'nun body ile
  // gerçekte ne yaptığı BU KODDA DOĞRULANMADI. İstisna yukarıdaki mantıksal gerekçeyle
  // duruyor; kaldırılırsa görünür bir sayfada body scrub'ının hâlâ çalıştığı test edilmeli.
  function isPageLevel(el) {
    return el === document.body || el === document.documentElement;
  }
  var items = scrubs.map(function (el) {
    var page = isPageLevel(el);
    return { el: el, top: 0, span: 1, stages: parseStages(el), stage: -1, p: -1, active: page, page: page };
  });
  function measure() {
    items.forEach(function (it) {
      it.top = it.el.getBoundingClientRect().top + window.scrollY;
      it.span = Math.max(1, it.el.offsetHeight - window.innerHeight);
    });
    onScroll();
  }
  var aio = new IntersectionObserver(function (entries) {   // aktiflik kapısı (1 ekran pay)
    entries.forEach(function (en) {
      for (var i = 0; i < items.length; i++) if (items[i].el === en.target) items[i].active = en.isIntersecting;
    });
    onScroll();
  }, { rootMargin: '100% 0px 100% 0px' });
  items.forEach(function (it) { if (!it.page) aio.observe(it.el); });   // sayfa-boyu öğe gözlenmez (yuk. istisna)

  var ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY;
    items.forEach(function (it) {
      if (!it.active) return;
      var p = (y - it.top) / it.span;
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      var q = Math.round(p * 500) / 500;                    // ~0.002 kuanta — değişmediyse stile yazma
      if (q !== it.p) { it.p = q; it.el.style.setProperty('--p', q.toFixed(4)); }
      var s = 0;
      for (var i = 0; i < it.stages.length; i++) if (p >= it.stages[i]) s = i + 1;
      if (s !== it.stage) { it.stage = s; it.el.setAttribute('data-stage', String(s)); }  // yalnız değişimde yaz
    });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  window.addEventListener('load', measure);                 // font/görsel yüklenince offset tazele
  measure();
})();
