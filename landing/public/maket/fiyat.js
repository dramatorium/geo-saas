/* ——— FIYAT: DONEM SECICI + KARSILASTIRMA TABLOSU ———
   Kaynak: landing/src/components/sections/Pricing.tsx

   ⚠️⚠️ CARPANLAR KAYNAKTAN, elle yazilmis rakam YOK:
        aylik  = liste x AY_CARPAN (0,9)   -> ilk 3 ay %10
        yillik = liste x YIL_CARPAN / 12   -> 9,6 / 12 = x0,8, yani %20
      Kartta gorunen BUYUK rakam her zaman indirimli tutar; liste fiyati
      ustunde ustu cizili duruyor. Ikisini ters cevirme.

   ⚠️ 100 TL ALTINDA INDIRIM UYGULANMIYOR (`Pricing.tsx` -> `hedef`):
      carpanlar binlik fiyatlar icin; 1 TL'lik test fiyatinda "₺0,90" gibi
      anlamsiz bir rakam ve olmayan bir indirim iddiasi uretiyorlardi.

   ⚠️ ALT NOT DORT DALLI, kaynaktaki sirayla: Kapsama gore / Odeme gerekmez /
      Aylik abonelik (<100 TL) / Yillik toplam / Ilk 3 ay sonra liste.
      Yillik toplam `Math.round(ayl x 9,6)`: katalog da ayni tutari
      yuvarliyor, kusuratli "₺143.990,4" bir kez yayina cikmisti. */

(function () {
  'use strict';

  var AY_CARPAN = 0.9;
  var YIL_CARPAN = 9.6;
  var AY_INDIRIM_AY = 3;

  var kok = document.querySelector('.fiyat');
  if (!kok) return;

  function tl(n) { return '₺' + Math.round(n).toLocaleString('tr-TR'); }

  var dugmeler = [].slice.call(kok.querySelectorAll('.fiyat-donem button'));
  var kartlar = [].slice.call(kok.querySelectorAll('.fkart'));

  function ciz(donem) {
    var yillik = donem === 'yil';

    kartlar.forEach(function (kart) {
      var tutar = kart.querySelector('.fkart-tutar');
      var ham = tutar.dataset.ayl;
      if (ham === '') return;                 /* Enterprise: "Özel fiyat" sabit */
      var ayl = Number(ham);
      if (ayl === 0) return;                  /* Ücretsiz: ₺0 sabit */

      var hedef = ayl < 100 ? ayl : Math.round(yillik ? (ayl * YIL_CARPAN) / 12 : ayl * AY_CARPAN);
      tutar.textContent = tl(hedef);

      var not = kart.querySelector('.fkart-donem-not');
      not.textContent = ayl < 100
        ? 'Aylık abonelik'
        : yillik
          ? 'Yıllık ' + tl(ayl * YIL_CARPAN)
          : 'İlk ' + AY_INDIRIM_AY + ' ay, sonra ' + tl(ayl) + '/ay';
    });

    dugmeler.forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.donem === donem ? 'true' : 'false');
    });
  }

  dugmeler.forEach(function (b) {
    b.addEventListener('click', function () { ciz(b.dataset.donem); });
  });

  /* ——— karsilastirma tablosu: varsayilan KAPALI ——— */
  var acKapa = kok.querySelector('.fiyat-karsilastir');
  var tablo = kok.querySelector('.fiyat-tablo');
  if (acKapa && tablo) {
    acKapa.addEventListener('click', function () {
      var acik = acKapa.getAttribute('aria-expanded') === 'true';
      acKapa.setAttribute('aria-expanded', acik ? 'false' : 'true');
      tablo.hidden = acik;
      acKapa.querySelector('i').textContent = acik ? '+' : '−';
    });
  }

  ciz('ay');
})();
