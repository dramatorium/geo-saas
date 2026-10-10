/* ——— ILETISIM FORMU ———
   Kaynak: landing/src/components/sections/Contact.tsx

   ⚠️⚠️ DOGRULAMA KURALLARI KAYNAKTAN BIREBIR, yeniden yorumlanmadi:
        ad         : bos olamaz
        eposta/tel : IKISINDEN EN AZ BIRI (secili kanal hangisiyse o istenir)
        eposta     : doluysa bicim denetimi
        mesaj      : bos olamaz
        onay       : isaretli olmali (KVKK)
      Bir kurali degistirirsen `Contact.tsx` ve backend dogrulamasi da
      degismeli; makette gevsetmek canliyla ayrisma uretir.

   ⚠️ TARAYICININ KENDI BALONU KAPALI (`novalidate`): hata alanin hemen
      altinda ciplak kirmizi satir olarak yaziliyor (kaynakta 08-08
      kullanici istegi). `required` yine duruyor, cunku ekran okuyucu
      alanin zorunlulugunu oradan okuyor.

   ⚠️ ILK HATALI ALANA ODAK: kullanici formun neresinde takildigini
      aramasin. Kaynakta da ayni.

   Canli form POST /api/contact kullanir; basari yalniz sunucu onayindan
   sonra gosterilir. */

(function () {
  'use strict';

  var kok = document.querySelector('.iletisim');
  if (!kok) return;

  /* ——— BASLANGICTA GIZLI, BAGA TIKLAYINCA ACILIR ———
     ⚠️⚠️ GIZLEME ISARETLEMEDE DEGIL BURADA: HTML'de `hidden` yazsaydim JS
        calismayan tarayicida form HIC gorunmezdi ve iletisim yolu tamamen
        kapanirdi. Betik calisiyorsa gizliyoruz, calismiyorsa form aciktir.
     ⚠️ Bolum yapiskan ve footer onun uzerine kayiyor (`--bindirme`).
        Gizliyken `.son-bosluk` yine 92svh yol aciyor, footerin negatif
        marji ayni kadar geri kapatiyor; yani sayfa boyu iki durumda da
        dogru. Bosluk kutusunu buraya bagli yapma. */
  var tetikler = [].slice.call(document.querySelectorAll('a[href="#iletisim"]'));

  function ac(odakla) {
    /* ⚠️ ERKEN CIKIS YOK: bolum zaten acikken bag tekrar kullanilirsa da
       odak tasinmali. Once `if (!kok.hidden) return` vardi ve ikinci kez
       Enter'a basan klavye kullanicisi hicbir sey hissetmiyordu
       (olculdu: odak hic tasinmadi). */
    if (kok.hidden) {
      kok.hidden = false;
      tetikler.forEach(function (t) { t.setAttribute('aria-expanded', 'true'); });
    }
    /* ⚠️ Odak basliga tasiniyor: klavye kullanicisi acilan bolumun neresinde
       oldugunu anlamali. `tabindex="-1"` yalniz programla odaklanmak icin,
       Tab sirasina girmiyor. */
    if (odakla) {
      var baslik = kok.querySelector('h2');
      if (baslik) { baslik.setAttribute('tabindex', '-1'); baslik.focus({ preventScroll: true }); }
    }
  }

  kok.hidden = true;
  tetikler.forEach(function (t) {
    t.setAttribute('aria-expanded', 'false');
    t.setAttribute('aria-controls', 'iletisim');
    t.addEventListener('click', function (e) {
      e.preventDefault();
      /* ⚠️ ODAK YALNIZ KLAVYEDE: `detail` fare tiklamasinda >=1, Enter ya da
         Space ile gelindiginde 0. Tarayicinin `:focus-visible` sezgisine
         birakmak yetmiyor; programla verilen odagi Chrome cogu durumda
         "gorunur odak" sayip fareyle tiklayana da halka ciziyor
         (olculdu: `matches(':focus-visible')` true). */
      ac(e.detail === 0);
      /* ⚠️ Adres cubugu HEMEN guncelleniyor, `requestAnimationFrame`in
         ICINDE degil: rAF gecikirse (arka plan sekmesi, yogun kare) adres
         hic degismiyordu (olculdu: tiklamadan 600ms sonra hash bostu). */
      if (history.replaceState) history.replaceState(null, '', '#iletisim');
      /* Kaydirma ise bir kare SONRA: bolum gizliyken yuksekligi 0, o anda
         kaydirirsak yanlis yere gidiyor. */
      requestAnimationFrame(function () {
        kok.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  });

  /* Sayfa dogrudan #iletisim ile aciliyorsa bolum acik gelsin. */
  if (location.hash === '#iletisim') { ac(false); }

  var form = kok.querySelector('.iletisim-form');
  var kanal = kok.querySelector('#cf-kanal');
  var epostaAlani = kok.querySelector('[data-kanal="eposta"]');
  var telefonAlani = kok.querySelector('[data-kanal="telefon"]');
  var durum = kok.querySelector('.iletisim-durum');
  var gonder = kok.querySelector('.iletisim-gonder');
  var gonderEtiket = gonder.querySelector('.iletisim-gonder-etiket');

  function hataYaz(ad, metin) {
    var alan = form.querySelector('[name="' + ad + '"]');
    var kutu = form.querySelector('#' + ad + '-hata');
    if (!kutu) return;
    kutu.textContent = metin || '';
    if (alan) {
      if (metin) {
        alan.setAttribute('aria-invalid', 'true');
        alan.setAttribute('aria-describedby', ad + '-hata');
      } else {
        alan.removeAttribute('aria-invalid');
        alan.removeAttribute('aria-describedby');
      }
    }
  }

  function kanalCiz() {
    var t = kanal.value === 'telefon';
    telefonAlani.hidden = !t;
    epostaAlani.hidden = t;
    /* ⚠️ Gizli alan gonderilmemeli: `disabled` olmazsa bos deger yine
       forma giriyor ve "ikisinden biri" kurali yaniltiyor. */
    telefonAlani.querySelector('input').disabled = !t;
    epostaAlani.querySelector('input').disabled = t;
    hataYaz('phone', '');
    hataYaz('email', '');
  }

  function dogrula(d) {
    var h = {};
    function al(k) { return String(d[k] || '').trim(); }

    if (al('name').length < 2) h.name = 'Adınızı yazın.';

    var eposta = al('email');
    var telefon = al('phone');
    if (!eposta && !telefon) {
      if (kanal.value === 'telefon') h.phone = 'Telefon numaranızı yazın.';
      else h.email = 'E-posta adresinizi yazın.';
    } else if (eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(eposta)) {
      h.email = 'Geçerli bir e-posta adresi yazın.';
    }

    if (al('message').length < 10) h.message = 'Mesajınız en az 10 karakter olmalı.';
    if (!d.consent) h.consent = 'Devam etmek için aydınlatma metnini onaylayın.';
    return h;
  }

  kanal.addEventListener('change', kanalCiz);

  ['name', 'email', 'phone', 'message'].forEach(function (ad) {
    var alan = form.querySelector('[name="' + ad + '"]');
    if (alan) alan.addEventListener('input', function () { hataYaz(ad, ''); });
  });
  var onay = form.querySelector('[name="consent"]');
  if (onay) onay.addEventListener('change', function () { hataYaz('consent', ''); });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();

    var veri = {};
    new FormData(form).forEach(function (v, k) { veri[k] = v; });

    var h = dogrula(veri);
    ['name', 'email', 'phone', 'message', 'consent'].forEach(function (ad) {
      hataYaz(ad, h[ad]);
    });

    var ilkAd = Object.keys(h)[0];
    if (ilkAd) {
      var ilk = form.querySelector('[name="' + ilkAd + '"]');
      if (ilk) ilk.focus();
      return;
    }

    durum.className = 'iletisim-durum';
    durum.textContent = '';
    gonder.disabled = true;
    gonderEtiket.textContent = 'Gönderiliyor…';

    var cerez = window.okamiCerez;
    var olayKimligi = cerez && cerez.olayKimligi && cerez.olayKimligi();
    if (olayKimligi) veri.olayKimligi = olayKimligi;
    try {
      var yanit = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(veri)
      });
      if (!yanit.ok) throw new Error('contact request failed');
      durum.className = 'iletisim-durum olumlu';
      durum.textContent = 'Aldık. En kısa sürede dönüş yapacağız.';
      if (cerez && cerez.metaOlay) {
        try { cerez.metaOlay('ilgi', { olayKimligi: olayKimligi }); } catch (_) { /* Olcum gonderimi formu bozamaz. */ }
      }
      form.reset();
      kanalCiz();
    } catch (hata) {
      durum.className = 'iletisim-durum olumsuz';
      durum.textContent = 'Gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsiniz.';
    } finally {
      gonder.disabled = false;
      gonderEtiket.textContent = 'Gönder';
    }
  });

  kanalCiz();
})();
