/* Okami — "Karanlıktan çık" hikâye prototipi (prototype-story.html) — scroll motoru.
   08-02. Kanıtlanmış desenin kendi içinde kapalı hâli: her perde uzun bir PİST,
   içindeki sahne `position:sticky` ile ekrana çivilenir; pist boyunca kaydırma
   sahnenin İÇ ilerlemesine (--ap 0..1) çevrilir.

   ⚠️ GSAP YOK. gptagency.io ScrollTrigger + pin-spacer kullanıyor; aynı his sticky +
   uzun pistle kütüphanesiz elde ediliyor ve bu depo bu deseni bir kez zaten kurmuştu
   (07-12 AKT2: .act-problem{height:420vh} + .np-stage{position:sticky;height:100svh}).

   Üç değer yazılır:
     <html>        --p         sayfa ilerlemesi 0..1   (palet yayı: gece → gündüz)
     [data-act]    --ap        perde-içi ilerleme 0..1
     [data-act]    data-stage  perde-içi durak (eşikler data-stage-at="…")

   ⚠️ REDUCE-MOTION'DA YAŞAR (07-12 kararı): scroll-orantılı ilerleme otonom animasyon
   değil — kullanıcı kaydırdıkça işler, durunca durur. Reduce yalnız CSS transition'ları
   kapatır (o kural HTML'de). JS'siz/eski tarayıcıda: her perde son hâline basılır,
   sayfa normal uzun bir sayfa gibi okunur (aşağıdaki finalize).

   ⚠️ `svh` kullanılır, `dvh` YASAK — mobilde adres çubuğu dvh'yi değiştirip sticky
   sahneyi zıplatıyor (07-12'de ölçüldü).

   CSP script-src 'self' → ayrı dosya, inline yok. */
(function () {
  'use strict';

  var root = document.documentElement;
  var acts = Array.prototype.slice.call(document.querySelectorAll('[data-act]'));
  if (!acts.length) return;

  function parseStages(el) {
    return (el.getAttribute('data-stage-at') || '')
      .split(',').map(parseFloat).filter(function (n) { return !isNaN(n); });
  }

  var items = acts.map(function (el) {
    return { el: el, top: 0, span: 1, stages: parseStages(el), stage: -1, ap: -1 };
  });

  // Son hâl: JS koşmazsa CSS varsayılanı zaten okunur; bu yalnız IO'suz/hatalı durum için.
  function finalize() {
    root.style.setProperty('--p', '1');
    items.forEach(function (it) {
      it.el.style.setProperty('--ap', '1');
      it.el.setAttribute('data-stage', String(it.stages.length));
    });
  }
  if (!('requestAnimationFrame' in window)) { finalize(); return; }

  var pageSpan = 1;
  function measure() {
    pageSpan = Math.max(1, document.body.offsetHeight - window.innerHeight);
    items.forEach(function (it) {
      it.top = it.el.getBoundingClientRect().top + window.scrollY;
      // Pist = perdenin toplam boyu eksi sahnenin ekranda durduğu bir ekran.
      it.span = Math.max(1, it.el.offsetHeight - window.innerHeight);
    });
    onScroll();
  }

  var lastP = -1;
  function update() {
    ticking = false;
    var y = window.scrollY;

    // --- sayfa ilerlemesi (palet yayı). Kuantalı: 0.002'den küçük değişimde stile yazma.
    var p = y / pageSpan;
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    var qp = Math.round(p * 500) / 500;
    if (qp !== lastP) { lastP = qp; root.style.setProperty('--p', qp.toFixed(4)); }

    // --- perde-içi ilerleme + durak
    items.forEach(function (it) {
      var ap = (y - it.top) / it.span;
      ap = ap < 0 ? 0 : ap > 1 ? 1 : ap;
      var q = Math.round(ap * 500) / 500;
      if (q !== it.ap) { it.ap = q; it.el.style.setProperty('--ap', q.toFixed(4)); }
      var s = 0;
      for (var i = 0; i < it.stages.length; i++) if (ap >= it.stages[i]) s = i + 1;
      if (s !== it.stage) { it.stage = s; it.el.setAttribute('data-stage', String(s)); }
    });

    // --- ruh hâli: sabit nav perdelerin paletine uymalı, yoksa gündüz perdesinde
    //     beyaz metinli cam bir çubuk krem zeminde kayboluyor.
    //     Eşik AKT4'ün başladığı yer: kümülatif 900vh / kaydırılabilir 1300vh = .692.
    //     Biraz erken (.66) çevriliyor ki geçiş perde sınırında değil, sınıra GİRERKEN olsun.
    var mood = p >= 0.66 ? 'day' : 'night';
    if (root.getAttribute('data-mood') !== mood) root.setAttribute('data-mood', mood);

    paintCounters();
  }

  // ── Skor sayacı (AKT2). Sayı CSS ile animasyonlanamaz → metni JS yazar.
  //    ⚠️ Değer UYDURMA DEĞİL: hedef sayı HTML'de data-to ile veriliyor ve orada
  //    "örnek" etiketiyle birlikte duruyor. Sayacı gerçek bir müşteri sayısına
  //    bağlayacaksan data-to'yu değiştir, buradaki mantığı değil.
  var counters = Array.prototype.slice.call(document.querySelectorAll('[data-count-to]'));
  function paintCounters() {
    counters.forEach(function (el) {
      var act = el.closest('[data-act]');
      if (!act) return;
      var ap = parseFloat(act.style.getPropertyValue('--ap') || '0') || 0;
      var from = parseFloat(el.getAttribute('data-count-from') || '0');
      var to = parseFloat(el.getAttribute('data-count-to') || '0');
      // Sayaç perdenin ilk %62'sinde dolsun, kalan pist okuma payı olarak kalsın.
      var t = Math.min(1, ap / 0.62);
      var v = Math.round(from + (to - from) * t);
      if (el.textContent !== String(v)) el.textContent = String(v);
    });
  }

  var ticking = false;
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  window.addEventListener('load', measure);   // font/görsel yüklenince offsetler tazelenir
  measure();
})();
