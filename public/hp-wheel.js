/* Okami — hero-proof ÇARK KARUSELİ.
   Kaynak kalıp: spencergabor.work "Featured Work". Slaytlar büyük bir dairenin üstünde durur;
   tepedeki dik ve merkezde, komşular sabit açı adımıyla eğilip yayı takip ederek aşağı-dışa kayar.
   Konumu CSS yapar (transform-origin kartın çok altında + tek rotate); bu dosya yalnız
   "hangi slayt merkezde" bilgisini yazar.

   ⚠️ --o SARMALI (wrap) ŞART: ham (i - aktif) farkı kullanılırsa 5 slaytlı çarkta en uzak slayt
   -4 adım = -52° ile ekranın çok dışına savrulur ve bir yan hep BOŞ kalır. Fark, [-n/2, +n/2]
   aralığına sarılınca slaytlar merkezin İKİ YANINA dengeli dağılır.
   ⚠️ z-index |o| ile ters: merkez en üstte olmalı, yoksa komşu kart videonun üstüne biner.
   ⚠️ OTONOM DÖNÜŞ reduce-motion'da KAPALI (07-12 kararı) — o durumda video merkezde kalır,
   ki zaten istenen varsayılan. Önizleme: ?anim=1 → html.anim-on (anim-gate.js).
   ⚠️ Görüş dışındayken zamanlayıcı durur: arka planda boşuna reflow/compositing yapmasın.
   CSP: script-src 'self' — bu yüzden inline değil, ayrı dosya. */
(function () {
  var wheel = document.querySelector('[data-hp-wheel]');
  if (!wheel) return;

  var slots = Array.prototype.slice.call(wheel.querySelectorAll('.hp-slot'));
  var label = document.querySelector('[data-hp-label]');
  var n = slots.length;
  if (n < 2) return;

  var active = 0;

  function render() {
    for (var i = 0; i < n; i++) {
      // merkeze göre en KISA yönlü fark: -2,-1,0,1,2 (5 slayt için)
      var d = i - active;
      d -= n * Math.round(d / n);
      slots[i].style.setProperty('--o', d);
      slots[i].dataset.o = d;                 // CSS d==0 kancası (gölge, video object-position)
      slots[i].style.zIndex = String(10 - Math.abs(d));
      slots[i].setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
    }
    if (label) label.textContent = slots[active].dataset.label || '';
  }

  render();

  var motionOK = !window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
                 document.documentElement.classList.contains('anim-on');
  if (!motionOK) return;                      // video merkezde kalır, çark dönmez

  var timer = null;
  function start() { if (!timer) timer = setInterval(function () { active = (active + 1) % n; render(); }, 4200); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      entries[0].isIntersecting ? start() : stop();
    }, { threshold: 0.25 }).observe(wheel);
  } else {
    start();
  }
})();
