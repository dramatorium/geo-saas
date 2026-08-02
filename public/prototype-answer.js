/* Okami — "Cevabın içine gir" prototipi (prototype-answer.html) — akış motoru.
   08-02, ikinci prototip.

   ⚠️ PROTOTİP 1'DEN (prototype-story.js) BİLEREK FARKLI MEKANİK:
   orada perdeler ekrana ÇİVİLENİYOR (sticky pin + uzun pist) ve sahne içinde
   duraklar dönüyor. Burada pin YOK — sayfa normal akıyor, ama CEVAP kaydırma
   ilerledikçe SATIR SATIR yazılıyor. İki prototip aynı hissi vermesin diye;
   kullanıcı ikisi arasında gerçek bir seçim yapabilsin.

   İki iş yapar:
   1) [data-stream] içindeki [data-line] öğeleri, öğe görüş alanına girdikçe
      sırayla açılır (IntersectionObserver, tek atış). Satır aralığı CSS'te.
   2) [data-regen] bölümünde --rp (0..1) yazılır: aynı cevabın yeniden
      üretilmesi bu değere bağlı (eski cevap silinir, yenisi yazılır).

   ⚠️ REVEAL, GÖRÜNÜR VARSAYILANI GÜÇLENDİRİR: çıplak CSS'te tüm satırlar AÇIK.
   Gizli başlangıç yalnız `html.js` altında tanımlı (index.html'in progressive-
   enhancement kalıbı). Prototip 1'de bu kural ihlal edilip başlık gizli sekmede
   %40 opaklıkta donmuştu — aynı hatayı tekrarlama.

   ⚠️ REDUCE-MOTION: satır akışı otonom bir animasyon DEĞİL (kaydırdıkça işler),
   07-12 kararınca yaşar; reduce yalnız transition süresini sıfırlar (CSS'te).

   CSP script-src 'self' → ayrı dosya. */
(function () {
  'use strict';

  var lines = Array.prototype.slice.call(document.querySelectorAll('[data-line]'));
  var regens = Array.prototype.slice.call(document.querySelectorAll('[data-regen]'));

  // IO yoksa (çok eski tarayıcı): her şey son hâlinde kalsın, hiçbir dinleyici takma.
  if (!('IntersectionObserver' in window)) {
    lines.forEach(function (el) { el.classList.add('is-on'); });
    regens.forEach(function (el) { el.style.setProperty('--rp', '1'); });
    return;
  }

  // ── 1) Cevap satırları: görüş alanına girince açılır, bir daha kapanmaz.
  //    rootMargin alt kenardan -12%: satır ekranın dibinde değil, okunacak
  //    yükseklikte açılsın (dipte açılırsa kullanıcı açılışı hiç görmüyor).
  if (lines.length) {
    var lio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-on');
        lio.unobserve(en.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -12% 0px' });
    lines.forEach(function (el) { lio.observe(el); });

    // ⚠️ GÖZCÜ: IntersectionObserver gizli sekmede ertelenir, headless render'da hiç
    // tetiklenmeyebilir — o durumda satırlar opacity:0'da donup içerik KAYBOLUR.
    // 1,2sn sonra hâlâ kapalı olan ne varsa zorla açılır. Normal kullanımda bu
    // satırlar zaten açılmış olur, gözcü hiçbir şey değiştirmez.
    // ⚠️ Sınıf eklemek TEK BAŞINA YETMEZ: kare üretilmeyen bir ortamda (gizli sekme)
    // opacity 0→1 geçişi ilerlemez ve metin sınıf doğru olmasına rağmen boyanmaz
    // (ölçüldü: is-on 10/10 iken hesaplanan opacity hâlâ 0). Gözcü bu yüzden
    // geçişi de kapatıp son değerleri DOĞRUDAN yazar.
    setTimeout(function () {
      lines.forEach(function (el) {
        el.classList.add('is-on');
        el.style.transition = 'none';
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
    }, 1200);
  }

  if (!regens.length) return;

  // ── 2) Yeniden üretim: bölüm-içi ilerleme --rp
  var items = regens.map(function (el) { return { el: el, top: 0, span: 1, v: -1, active: false }; });

  function measure() {
    items.forEach(function (it) {
      it.top = it.el.getBoundingClientRect().top + window.scrollY;
      it.span = Math.max(1, it.el.offsetHeight - window.innerHeight);
    });
    onScroll();
  }

  var aio = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      for (var i = 0; i < items.length; i++) if (items[i].el === en.target) items[i].active = en.isIntersecting;
    });
    onScroll();
  }, { rootMargin: '100% 0px 100% 0px' });
  items.forEach(function (it) { aio.observe(it.el); });

  var ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY;
    items.forEach(function (it) {
      if (!it.active) return;
      var p = (y - it.top) / it.span;
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      var q = Math.round(p * 500) / 500;          // ~0.002 kuanta, boşa stil yazma
      if (q !== it.v) { it.v = q; it.el.style.setProperty('--rp', q.toFixed(4)); }
    });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  window.addEventListener('load', measure);
  measure();
})();
