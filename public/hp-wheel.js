/* Okami — hero-proof ÇARK KARUSELİ (kullanıcı sürüklemesiyle döner).
   Kaynak kalıp: spencergabor.work "Featured Work". Slaytlar büyük bir dairenin üstünde durur;
   tepedeki dik ve merkezde, komşular sabit açı adımıyla eğilip yayı takip ederek aşağı-dışa kayar.
   Konumu CSS yapar (transform-origin kartın çok altında + tek rotate); bu dosya yalnız
   "çark ne kadar döndü" bilgisini (--o) yazar.

   ★ 07-29 "otomatik kendiliğinden dönmesin, kullanıcı döndürsün": ZAMANLAYICI KALDIRILDI.
   Artık üç girdi var: sürükleme (fare + dokunma), ok tuşları, yan karta tıklama.

   ⚠️ --o KESİRLİ OLABİLİR: sürüklerken çark parmağı BİREBİR takip etsin diye ara değerler yazılır
   (0.37 gibi). CSS `calc(var(--o) * var(--hw-step))` zaten kesirle çalışıyor. Bırakınca en yakın
   slayta yuvarlanır. Bu yüzden sürüklerken CSS geçişi kapatılmalı (.is-dragging), yoksa her
   pointermove bir geçiş başlatır ve hareket lastik gibi gecikir.
   ⚠️ --o SARMALI (wrap) ŞART: ham (i - aktif) farkı kullanılırsa 5 slaytlı çarkta en uzak slayt
   -4 adım = -44° ile ekranın çok dışına savrulur ve bir yan hep BOŞ kalır.
   ⚠️ z-index |o| ile ters: merkez en üstte olmalı, yoksa komşu kart videonun üstüne biner.
   ⚠️ touch-action:pan-y (CSS) — dokunmada DİKEY kaydırma sayfaya kalır, yatayı biz alırız.
     Bu olmadan mobilde sayfa kaydırmak isteyen kullanıcı çarkı döndürür.
   ⚠️ Sürükleme reduce-motion'da da AÇIK: bu otonom hareket değil, kullanıcının kendi eylemi.
     Kapatılan şey (07-12 kararı) kendiliğinden dönen zamanlayıcıydı ve o zaten artık yok.
   CSP: script-src 'self' — bu yüzden inline değil, ayrı dosya. */
(function () {
  var wheel = document.querySelector('[data-hp-wheel]');
  if (!wheel) return;

  var slots = Array.prototype.slice.call(wheel.querySelectorAll('.hp-slot'));
  var label = document.querySelector('[data-hp-label]');
  var n = slots.length;
  if (n < 2) return;

  var active = 0;
  var frac = 0;        // sürükleme sırasındaki ara konum (slayt cinsinden)

  function render() {
    for (var i = 0; i < n; i++) {
      // ⚠️ İŞARET: `+frac`. Parmağı SAĞA çekince (frac>0) SOL komşu merkeze gelmeli, yani onun
      // ofseti -1 → 0 yönünde artmalı. `-frac` yazılırsa çark parmağın TERSİNE döner (yaşandı).
      var d = i - active + frac;
      d -= n * Math.round(d / n);                 // en kısa yön
      slots[i].style.setProperty('--o', d.toFixed(4));
      var near = Math.abs(d) < 0.5;
      slots[i].dataset.o = near ? '0' : (d > 0 ? '1' : '-1');
      slots[i].style.zIndex = String(10 - Math.round(Math.abs(d)));
      slots[i].setAttribute('aria-hidden', near ? 'false' : 'true');
    }
    if (label) label.textContent = slots[((active % n) + n) % n].dataset.label || '';
  }

  function goTo(i) {
    active = ((i % n) + n) % n;
    frac = 0;
    render();
  }

  render();

  /* ---- sürükleme ---- */
  var dragging = false, startX = 0, moved = 0, unit = 1, pid = null;

  function down(e) {
    if (e.button != null && e.button !== 0) return;
    dragging = true; moved = 0; startX = e.clientX; pid = e.pointerId;
    unit = Math.max(180, wheel.getBoundingClientRect().width * 0.55); // 1 slayt = kart genişliğinin ~yarısı
    wheel.classList.add('is-dragging');
    try { wheel.setPointerCapture(pid); } catch (err) {}
  }

  function move(e) {
    if (!dragging) return;
    moved = e.clientX - startX;
    frac = moved / unit;                 // sağa sürükle → önceki slayt merkeze gelir
    render();
  }

  function up() {
    if (!dragging) return;
    dragging = false;
    wheel.classList.remove('is-dragging');
    try { wheel.releasePointerCapture(pid); } catch (err) {}
    // 0.18 slayttan azı "tıklama/titreme" sayılır, yerine geri oturur
    var step = Math.abs(frac) < 0.18 ? 0 : Math.max(-2, Math.min(2, Math.round(frac)));
    goTo(active - step);
  }

  wheel.addEventListener('pointerdown', down);
  wheel.addEventListener('pointermove', move);
  wheel.addEventListener('pointerup', up);
  wheel.addEventListener('pointercancel', up);

  /* ---- yan karta tıklayınca merkeze gelsin (sürükleme değilse) ---- */
  slots.forEach(function (s, i) {
    s.addEventListener('click', function () {
      if (Math.abs(moved) > 6) return;   // sürüklemenin bitişi tıklama sayılmasın
      if (s.dataset.o !== '0') goTo(i);
    });
  });

  /* ---- klavye: çark odaklanabilir, ok tuşlarıyla döner ---- */
  wheel.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { goTo(active + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { goTo(active - 1); e.preventDefault(); }
  });
})();
