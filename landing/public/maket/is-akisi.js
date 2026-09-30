/* ——— IS AKISI: SEMALARI GORUNURDE BIR KEZ OYNAT ———

   ⚠️⚠️ TEK YAPTIGI SEY SINIF EKLEMEK. Animasyonlarin tamami CSS'te;
      burasi yalniz "bolum ekrana girdi" anini yakaliyor. Boylece
      hareket sayfanin tepesinde, kimse gormeden bitmiyor.

   ⚠️ BASLANGIC HALI = BITMIS HALI: CSS'te oge varsayilan olarak son
      gorunumunde duruyor, animasyon `.oynat` ile basliyor. Betik hic
      calismazsa (JS kapali, gozlemci desteklenmiyor) sema dogru
      gorunuyor, yarim kalmiyor.

   ⚠️ KISIK HAREKETTE HIC OYNAMAZ: bunlar zamana bagli otonom
      animasyonlar. Projedeki kural: otonom hareket durur, kaydirma ve
      imlece bagli hareket calismaya devam eder. */

(function () {
  'use strict';

  var kok = document.querySelector('.is-akisi');
  if (!kok) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  if (!('IntersectionObserver' in window)) { kok.classList.add('oynat'); return; }

  /* ——— SAYACLAR ———
     ⚠️ HEDEF RAKAM HTML'DEN OKUNUYOR, ikinci bir yere yazilmiyor: iki
        kartta da ayni "38" duruyor (olcum kutusu ve telefon skoru) ve
        ayni sonucu anlatiyorlar. Buraya elle yazsaydim ayrisabilirlerdi.
     ⚠️ Gecikmeler kartin oteki hareketleriyle sirali:
        03 -> sayi (0,4 - 1,6 sn) - yildiz doner (1,1 - 2,5) - ok cikar (2,5)
        04 -> sayi (0,5 - 2,0 sn) egri cizilirken (0,5 - 2,3) ayni anda */
  function sayac(el, gecikme, sure) {
    if (!el) return;
    var hedef = parseInt(el.textContent, 10);
    if (!hedef) return;

    var t0 = null;

    function adim(t) {
      if (t0 === null) t0 = t;
      var gecen = t - t0;
      if (gecen < gecikme) { el.textContent = '0'; requestAnimationFrame(adim); return; }
      var o = Math.min(1, (gecen - gecikme) / sure);
      /* Yavaslayarak biten egri: son rakamlar tek tek okunuyor. */
      var y = 1 - Math.pow(1 - o, 3);
      el.textContent = String(Math.round(hedef * y));
      if (o < 1) requestAnimationFrame(adim);
      else el.textContent = String(hedef);
    }
    requestAnimationFrame(adim);

    /* ⚠️ EMNIYET SUPABI: `requestAnimationFrame` arka plandaki sekmede
       CALISMIYOR. Kullanici bolume gelip sekme degistirirse sayac ara bir
       rakamda donuyor ("38" yerine "6" gibi; olculdu). Bu zamanlayici
       suresi dolunca son rakami her halukarda yaziyor. */
    setTimeout(function () { el.textContent = String(hedef); }, gecikme + sure + 120);
  }

  function sayaclariBaslat() {
    sayac(kok.querySelector('.yol-girdi strong'), 400, 1200);
    sayac(kok.querySelector('.tel-skor'), 500, 1500);
  }

  var gozlemci = new IntersectionObserver(function (girisler) {
    girisler.forEach(function (g) {
      if (!g.isIntersecting) return;
      kok.classList.add('oynat');
      sayaclariBaslat();
      gozlemci.disconnect();      /* bir kez; her kaydirmada tekrar etmesin */
    });
  }, { threshold: 0.3 });

  gozlemci.observe(kok);
})();
