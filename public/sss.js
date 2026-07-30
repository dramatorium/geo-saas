/* Okami — SSS sayfası JS (FAQ akordeon + beliriş + içindekiler scroll-spy).
   CSP script-src 'self' için harici dosya.
   07-26: KARANLIK TEMA KALDIRILDI — toggleTheme + #themeTg listener silindi (landing ile birlikte).
   07-30: sayfa kategorili iki-kolon düzene geçti (Flighty referansı) → iki değişiklik:
     (1) beliriş artık TEK `.faq` yerine HEPSİNİ gözlüyor — eskiden `querySelector` ile
         yalnız ilki bulunuyordu; kategoriler çoğalınca alttakiler `opacity:0` KALIRDI;
     (2) sağdaki içindekiler için scroll-spy eklendi. */
(function () {
  'use strict';

  // ── FAQ akordeon ─────────────────────────────────────────────────────────
  document.querySelectorAll('.faq-q').forEach(function (q) {
    q.addEventListener('click', function () {
      var open = q.closest('.faq-item').classList.toggle('open');
      q.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // ── Beliriş: her kategori kendi görüş alanına girince ────────────────────
  var gruplar = document.querySelectorAll('.faq');
  if (gruplar.length) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
        });
      }, { threshold: 0.08 });
      gruplar.forEach(function (g) {
        // ⚠️ Görüş alanının ÜSTÜNDE kalan gruplar IO'ya göre "kesişmiyor" — hiç
        // gözlenmezlerse `opacity:0` KALIRLAR. Bu, sayfa ortasından açıldığında
        // gerçekleşiyor: tarayıcı yenilemede kaydırma konumunu geri yüklüyor ya da
        // kullanıcı #hash ile derin bağlantıyla giriyor. Zaten "geçilmiş" oldukları
        // için doğrudan görünür yapılır; yalnız aşağıdakiler animasyonla belirir.
        if (g.getBoundingClientRect().bottom < 0) { g.classList.add('in'); return; }
        io.observe(g);
      });
    } else {
      gruplar.forEach(function (g) { g.classList.add('in'); });
    }
  }

  // ── İçindekiler scroll-spy ───────────────────────────────────────────────
  // Kural: EN ALTTAKİ, tepesi eşiğin üstünde kalan bölüm aktiftir. Eşik nav yüksekliği
  // kadar aşağıda (140px) — yoksa bir bölüme tıklayınca hedef nav'ın ARKASINA gider ve
  // spy bir önceki bölümü aktif sanır.
  var baglar = [].slice.call(document.querySelectorAll('.faq-toc a'));
  var bolumler = baglar.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  if (baglar.length && bolumler.every(Boolean)) {
    var son = -1;
    var guncelle = function () {
      var esik = 140, aktif = 0;
      for (var i = 0; i < bolumler.length; i++) {
        if (bolumler[i].getBoundingClientRect().top <= esik) aktif = i;
      }
      // Sayfa dibindeyken son bölüm aktif olsun — kısa son bölüm eşiği hiç geçemeyebilir.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 60) {
        aktif = bolumler.length - 1;
      }
      if (aktif !== son) {
        if (son >= 0) baglar[son].classList.remove('is-active');
        baglar[aktif].classList.add('is-active');
        son = aktif;
      }
    };
    var bekliyor = false;
    window.addEventListener('scroll', function () {
      if (bekliyor) return;
      bekliyor = true;
      requestAnimationFrame(function () { guncelle(); bekliyor = false; });
    }, { passive: true });
    window.addEventListener('resize', guncelle, { passive: true });
    guncelle();
  }
})();
