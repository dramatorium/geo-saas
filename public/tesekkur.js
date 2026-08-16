/* ═══ ÖDEME ONAY SAYFASI: MAKBUZ + DÖNÜŞÜM ÇAĞRISI ═══
   İki iş yapıyor:
     1. Adresteki tek kullanımlık jetonu sunucuya doğrulatıp makbuzu alıyor
        (POST /api/v1/billing/tesekkur/dogrula, jetonu TÜKETİYOR).
     2. Makbuz geçerliyse Google Ads dönüşümünü BİR KEZ gönderiyor ve özeti
        ekrana basıyor.

   ⚠️⚠️ DÖNÜŞÜM YÜKÜ BURADA DEĞİL: gtag çağrısı tesekkur.html'in head'inde,
      Google etiketinin hemen ardındaki "Event snippet" bloğunda duruyor
      (Google'ın kurulum talimatı orayı şart koşuyor). Buradan yalnız
      window.okamiAbonelikDonusumu(deger, islemKimligi) çağrılıyor. Yükü buraya
      kopyalama: iki yerde iki farklı send_to ile yaşamaya başlar.

   ⚠️⚠️ TEK KULLANIM ÜÇ KATLI:
      1. Sunucu jetonu ilk doğrulamada yakıyor (GETDEL, atomik) → yenileme
         "geçersiz" alır.
      2. Buradaki damga (localStorage okami:ads-donusum, biçim odeme:<kimlik>)
         sunucu tarafı bir gün iki kez GECERLI dönerse ikinciyi eliyor. BİÇİM
         SÖZLEŞME: dağıtım anında açık kalmış eski bir panel sekmesi aynı
         listeyi aynı biçimle okuyordu, yani onun gönderimi de eleniyor.
      3. transaction_id Google tarafında yinelenenleri eliyor.

   ⚠️ UZUN TİRE (em dash) ve "kanıt" kelimesi yasak (deponun genel kuralı);
      yerine virgül, noktalı virgül, parantez. Boş değer yer tutucusu olarak
      kullanılan tire ayrı bir şey, o kalıyor. */
(function () {
  'use strict';

  var UC = '/api/v1/billing/tesekkur/dogrula';
  var DAMGA_ANAHTARI = 'okami:ads-donusum';
  var DAMGA_TAVANI = 20;

  var onay = document.getElementById('tkOnay');
  var bilgi = document.getElementById('tkBilgi');
  var yukleniyor = document.getElementById('tkYukleniyor');
  if (!onay || !bilgi || !yukleniyor) return;

  function goster(dugum) {
    onay.hidden = dugum !== onay;
    bilgi.hidden = dugum !== bilgi;
    yukleniyor.hidden = dugum !== yukleniyor;
  }

  /* ═══ Tek kullanım damgası ═══ */
  function damgaVar(anahtar) {
    try {
      var liste = JSON.parse(localStorage.getItem(DAMGA_ANAHTARI) || '[]');
      return Array.isArray(liste) && liste.indexOf(anahtar) >= 0;
    } catch (e) { return false; }
  }
  function damgaYaz(anahtar) {
    try {
      var cozulen = JSON.parse(localStorage.getItem(DAMGA_ANAHTARI) || '[]');
      var liste = Array.isArray(cozulen) ? cozulen : [];
      liste.push(anahtar);
      /* Son N damga yeter; liste sınırsız büyürse depolama kotasını yer. */
      localStorage.setItem(DAMGA_ANAHTARI, JSON.stringify(liste.slice(-DAMGA_TAVANI)));
    } catch (e) { /* depolama kapalı: sunucunun jeton yakması tek savunma kalır */ }
  }

  function paraYaz(tutar, paraBirimi) {
    var n = Number(tutar);
    if (!isFinite(n) || n <= 0) return null;
    var birim = typeof paraBirimi === 'string' && /^[A-Z]{3}$/.test(paraBirimi) ? paraBirimi : 'TRY';
    try {
      return new Intl.NumberFormat('tr-TR', {
        style: 'currency', currency: birim, minimumFractionDigits: 2, maximumFractionDigits: 2,
      }).format(n);
    } catch (e) {
      /* Bilinmeyen para birimi kodu Intl'i fırlatır; sayı yine de görünsün. */
      return n.toLocaleString('tr-TR') + ' ' + birim;
    }
  }

  /**
   * Dönüşümü gönderir. `deger` yoksa 1.0 yedeği kullanılır (olay kaybolmasın).
   *
   * ⚠️⚠️ ADS'TE SAYIM YÖNTEMİ "HER" (Every), "Bir" DEĞİL. Yani Ads aynı
   *    tıklamaya bağlı ikinci bir olayı KENDİLİĞİNDEN YUTMUYOR; raporlanan her
   *    olay ayrı dönüşüm sayılıyor ve doğrudan teklif optimizasyonuna giriyor.
   *    Tekilleştirmenin tek Google tarafı güvencesi `transaction_id`.
   * ⚠️⚠️ BU YÜZDEN ÖDEME KİMLİĞİ YOKSA OLAY HİÇ GÖNDERİLMİYOR. Uydurma ya da
   *    her yüklemede değişen bir kimlik göndermek, "Her" ayarında yinelenen
   *    elemeyi kapatmak demek: kaçırılan bir dönüşüm ölçümü eksiltir, sayılan
   *    bir sahte dönüşüm teklifi bozar. Sunucu kimliksiz makbuz üretmiyor
   *    (makbuzNormalize kimlik yoksa null dönüyor), yani bu dal savunma.
   * @returns true = olay gönderildi
   */
  function donusumGonder(makbuz) {
    var kimlik = makbuz.odemeKimligi ? String(makbuz.odemeKimligi) : '';
    if (!kimlik) return false;
    var anahtar = 'odeme:' + kimlik;
    if (damgaVar(anahtar)) return false;
    if (typeof window.okamiAbonelikDonusumu !== 'function') return false;

    var tutar = Number(makbuz.tutar);
    var deger = (isFinite(tutar) && tutar > 0) ? tutar : 1.0;
    window.okamiAbonelikDonusumu(deger, kimlik);
    damgaYaz(anahtar);
    return true;
  }

  function ozetiYaz(makbuz) {
    var paketAlan = document.getElementById('tkPaket');
    var tutarAlan = document.getElementById('tkTutar');
    var kimlikAlan = document.getElementById('tkKimlik');
    var kimlikSatir = document.getElementById('tkKimlikSatir');
    var panelBtn = document.getElementById('tkPanel');

    /* ⚠️ textContent, innerHTML DEĞİL: paket adı sunucudan geliyor ve bir gün
       operatörün yazdığı bir katalog alanı olacak; HTML olarak basmanın hiçbir
       kazancı yok.
       ⚠️ Alan gelmezse "—" kalıyor: uydurma değer yazmıyoruz (deponun kuralı:
       veri yokluğunu ölçüm gibi sunma). */
    var ad = typeof makbuz.paket === 'string' ? makbuz.paket.trim() : '';
    if (!ad && typeof makbuz.paketKimligi === 'string') ad = makbuz.paketKimligi.trim();
    if (ad && paketAlan) paketAlan.textContent = ad;

    var yazi = paraYaz(makbuz.tutar, makbuz.paraBirimi);
    if (yazi && tutarAlan) tutarAlan.textContent = yazi;

    var kimlik = makbuz.odemeKimligi ? String(makbuz.odemeKimligi) : '';
    if (kimlik && kimlikAlan && kimlikSatir) {
      kimlikAlan.textContent = kimlik;
      kimlikSatir.hidden = false;
    }

    /* ⚠️⚠️ `?status=success` YALNIZ SUNUCU MAKBUZU DOĞRULADIYSA. Panel bu
       parametreyi "ödendi" hızlı yolu olarak okuyor (app.js odemeDonusunuIsle);
       düğmeye sabit yazılsaydı, sayfayı adresten açan biri de tek tıkla
       sihirbazda "Ödeme ✓" görürdü ve 08-14'te kapatılan yalan geri gelirdi. */
    if (panelBtn) panelBtn.href = '/dashboard?status=success';
  }

  function bilgiYaz(baslik, metin) {
    var b = document.getElementById('tkBilgiBaslik');
    var m = document.getElementById('tkBilgiMetin');
    if (b) b.textContent = baslik;
    if (m) m.textContent = metin;
  }

  /* KRİTİK: JETON ARTIK ÖNCE DEĞİŞKENDEN OKUNUYOR (08-15). tesekkur.html'in ilk
     satır içi bloğu jetonu adresten SİLİYOR ve buraya değişkenle veriyor;
     sebep: gtag config satırı head'de koşuyor ve o an adres hâlâ ?jeton=...
     taşıyorsa jeton Google'a sayfa adresi olarak gidiyordu. Bu betik defer,
     yani o pencereyi buradan kapatmak mümkün değildi.
     UYARI: Adres yedeği DURUYOR: replaceState desteklemeyen (ya da fırlatan)
        tarayıcıda blok jetonu değişkene yazamamış olabilir. */
  function jetonuOku() {
    try {
      var tasinan = window.okamiOdemeJetonu;
      if (typeof tasinan === 'string' && tasinan) return tasinan;
    } catch (e) { /* değişken yok: adrese düşülüyor */ }
    try {
      return new URLSearchParams(location.search).get('jeton') || '';
    } catch (e) { return ''; }
  }

  /* ⚠️ Jeton adresten SİLİNİYOR (doğrulama isteği gittikten sonra): yenilemede
     yakılmış bir jetonla ikinci istek atılmasın, jeton geçmişte/ekran
     görüntüsünde durmasın. `replaceState` geçmişe yeni kayıt eklemiyor, yani
     geri tuşu ödeme sağlayıcısına dönmüyor. */
  function adresiTemizle() {
    try {
      if (location.search) history.replaceState(null, '', location.pathname);
    } catch (e) { /* eski tarayıcı: adres kalsın, zararsız */ }
  }

  var jeton = jetonuOku();
  if (!jeton) {
    /* Jeton yok: doğrudan bilgi dalı. İstek atmıyoruz, bekleme de göstermiyoruz. */
    goster(bilgi);
    return;
  }

  goster(yukleniyor);
  fetch(UC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jeton: jeton }),
    /* Kimlik doğrulama yok (kapı jetonun kendisi); çerez de göndermiyoruz. */
    credentials: 'omit',
  })
    .then(function (y) { return y.ok ? y.json() : Promise.reject(new Error('http ' + y.status)); })
    .then(function (govde) {
      adresiTemizle();
      if (!govde || govde.dogrulandi !== true || !govde.makbuz) {
        /* ⚠️ İKİ AYRI SEBEP, İKİ AYRI CÜMLE: `DOGRULANAMADI` sunucunun
           soramadığı hâl (Redis kesintisi). Kullanıcı ödemiş olabilir; ona
           "bu sayfa ödeme sonrası açılır" demek yanlış olurdu. */
        if (govde && govde.kod === 'DOGRULANAMADI') {
          bilgiYaz(
            'Ödeme özetini şu an gösteremiyoruz',
            'Ödemen alınmış olabilir; bu ekran onu doğrulayamadı. Planını ve ödeme geçmişini '
            + 'Faturalandırma ekranından kontrol edebilirsin.',
          );
        }
        goster(bilgi);
        return;
      }
      ozetiYaz(govde.makbuz);
      goster(onay);
      donusumGonder(govde.makbuz);
    })
    .catch(function () {
      adresiTemizle();
      /* Ağ hatası: jeton tüketilmiş olabilir de olmayabilir de. Ödeme yapmış
         kullanıcıya "buraya doğrudan geldin" demiyoruz. */
      bilgiYaz(
        'Ödeme özetini şu an gösteremiyoruz',
        'Bağlantı sırasında bir sorun oldu. Ödemen alındıysa planın panelde görünür; '
        + 'Faturalandırma ekranından kontrol edebilirsin.',
      );
      goster(bilgi);
    });
})();
