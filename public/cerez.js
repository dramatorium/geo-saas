/* ——— ÇEREZ RIZA KAPISI ———
   Kullanıcı isteği (2026-08-07): "çerezleri yapalım".

   ⚠️⚠️ BU DOSYANIN İKİ KOPYASI VAR: public/cerez.js (Express, bugün yayında olan)
      ve landing/public/cerez.js (Next). AYRIŞMAMALILAR. Birini değiştirdiğinde
      diğerini de değiştir. Ayrı tutulma sebebi gtag-init.js ile aynı: iki uygulama
      ayrı public klasörlerine sahip ve dağıtım topolojisi henüz kararlaşmadı.

   ⚠️⚠️ "ADVANCED" KİP (08-15 kullanıcı kararı): ETİKET HER SAYFADA YÜKLENİR,
      RIZADAN BAĞIMSIZ; rıza yalnız `consent` sinyallerini çevirir.
      Varsayılan dört sinyalde de `denied`, yani rıza yokken çerez YAZILMAZ ve
      reklam kimliği/kullanıcı verisi işlenmez; çerezsiz sinyal gider.

      BU KİP ÖNCE BİLEREK SEÇİLMEMİŞTİ, itiraz hâlâ teknik olarak geçerli:
        · Etiket googletagmanager.com'a istek atar; o istek tek başına IP +
          User-Agent + tam sayfa URL taşır, yani rıza öncesi yurt dışına
          kişisel veri aktarımıdır.
        · KVKK Çerez Rehberi (Yayın No: 69, Temmuz 2025) rıza gerektiren çerezin
          YERLEŞTİRİLMEDEN ÖNCE rıza alınmasını istiyor; "siteye girmiş olmak rıza
          sayılmaz" (s.28-29).
      NEDEN YİNE DE GEÇİLDİ: kullanıcı Google'ın kurulum talimatını iki kez
      iletip "düzgün bir şekilde ekle, Google'ın dediği gibi" dedi. Basic kipte
      GA4 paneli rıza verilene kadar "veri yok" gösteriyor ve Google'ın etiket
      doğrulaması etiketi hiç bulamıyor. Hukuki risk bilerek alındı.
      ⚠️ Geri dönmek istersen: `basla()` içindeki koşulsuz `etiketiSirala()`
         çağrısını kaldırmak yeterli (08-21'de `etiketiYukle` yerine bu geldi;
         eski tarif eskimişti), ama ÜÇ YASAL METNİ de geri al (aşağıdaki nota
         bak), yoksa metin yalan olur.

   ⚠️ `consent default denied` YİNE DE ÇAĞRILIYOR (etiket yüklenmese bile). Sebep:
      etiket sonradan yüklendiğinde sıra bozulmasın. Google'ın kendi uyarısı:
      "kod sırası hayatidir, sıra bozulursa default'lar çalışmaz". Bu blok gtag.js
      script etiketinden ÖNCE çalışmak zorunda; bu dosya <head>'de ve async DEĞİL.

   ⚠️ TERCİH ÇEREZDE TUTULUYOR, localStorage'da DEĞİL. Hukuken fark yok, teknik
      olarak belirleyici: çerez sunucuya gider ve sayfa boyanmadan senkron
      okunur, yani bant "flash" etmiyor.
      ⚠️⚠️ BU NOT BİR TUR BOYUNCA FAZLASINI İDDİA ETTİ ("hydration uyuşmazlığı
         ÇIKMAZ") VE YANLIŞTI. 2026-08-28'de ölçüldü: çerezi temizlenmiş İLK
         ziyarette React 1 kurtarılabilir hidrasyon hatası veriyordu; tercih
         kaydedildikten sonraki dört yüklemede 0. Uyuşmazlığın kaynağı tercihin
         nerede tutulduğu DEĞİL, `alaniAyir()`ın `<html>` ve `<body>` üzerine
         yazdığı satır içi stillerdi. Düzeltildi (o fonksiyonun başındaki nota
         bak); çerez seçimi bu tespitten bağımsız olarak doğru kalıyor.
      ⚠️ Rıza tercihini saklayan çerezin KENDİSİ rıza gerektirmez (Rehber Kriter B,
         "Zorunlu Çerezler" kategorisi). Ömrü Rehber'in örnek tablosundaki gizlilik
         tercihi çereziyle aynı: 365 gün.

   ⚠️ EM DASH (—) VE EN DASH (–) KULLANMA. Kullanıcının açık kuralı, arayüz
      metinlerinin tamamı için geçerli.

   ⚠️ BU DOSYA CSP `script-src 'self'` ALTINDA ÇALIŞIR ve öyle kalmalı: inline
      script yok, tüm mantık burada. Enjekte edilen <style> `style-src` içindeki
      'unsafe-inline' sayesinde geçiyor (o zaten vardı). */
(function () {
  'use strict';

  var ANAHTAR = 'okami_cerez';
  /* ⚠️ SÜRÜM 1 -> 2 (08-15): kategoriye Google Analytics 4 ölçümü eklendi.
     Damga yükseltilmezse 1. sürümde "reklam" için rıza vermiş kullanıcıya
     ANLATILMAMIŞ bir amaç (site içi ölçüm) için de rıza verilmiş sayılırdı.
     Şimdi eski rızalar geçersiz ve bant yeniden soruyor. */
  var SURUM = 2;
  var OMUR_GUN = 365;
  var ADS_KIMLIK = 'AW-18344712328';
  /* ——— GOOGLE ANALYTICS 4 ———
     ⚠️⚠️ AYNI YÜKLEYİCİ, İKİNCİ `config`. Google'ın arayüzü "etiketi her
        sayfanın <head>'ine yapıştırın" diyor; O BLOK BURAYA YAPIŞTIRILMADI ve
        yapıştırılmamalı. İki sebep:
          1. O blok `gtag.js`i kendi başına yüklüyor ve `consent default`
             satırlarını ATLAR. ⚠️ Sitenin kipi 08-15'ten beri "advanced":
             etiket her sayfada yükleniyor ama `consent default` hepsini
             `denied` başlatıyor, yani çerez YAZILMIYOR (gerekçe dosyanın
             başında). Ham blok o rıza varsayılanlarını sessizce iptal ederdi.
             ⚠️⚠️ ESKİ YORUM "basic: rıza gelene kadar hiçbir istek gitmiyor"
                diyordu ve 2026-08-22 denetiminde ÖLÇÜLDÜ: `reklam:false`
                kayıtlıyken de, hiç karar verilmemişken de etiket betiği
                yükleniyor. Metin ile davranışın ayrışması, bir sonraki editörü
                YASAL METNİ yanlış yöne düzeltmeye davet ediyordu.
             ⚠️ Bu yorumda yükleyici adresini AÇIKÇA yazma: `ga4-riza-kapisi`
                nöbetçisi kaynak metninde o dizgeyi SAYIYOR ve "sayfa başına tek
                yükleyici" kuralını böyle koruyor.
          2. Google'ın kendi uyarısı: "sayfa başına birden fazla Google etiketi
             eklemeyin". Ads etiketi zaten var; doğru desen tek yükleyici ve
             ürün başına bir `config`, ki burada yapılan bu.
     ⚠️ GA4 bir ANALİZ çerezi, reklam çerezi değil: `analytics_storage` sinyaline
        bağlı ve o sinyal varsayılanda `denied`. */
  var GA_KIMLIK = 'G-CE74RCJY83';
  var METIN_YOLU = '/cerezler';

  /* ——— DÖNÜŞÜM ETİKETLERİ (Google Ads) ———
     ⚠️⚠️ TEK YER. Etiketi çağıran koda ("panel", "ödeme sayfası") serpiştirme:
        `send_to` değerleri Ads panelinden geliyor ve değiştiğinde tek satır
        değişmeli. Değer biçimi `AW-<hesap>/<etiket>`.
     ⚠️ `abonelik` = Ads'teki "Abonelik Başlatıldı" dönüşüm eylemi. Kullanıcının
        verdiği blok `value: 1.0` diyordu; o Google'ın ÖRNEK değeri, gerçek
        tutarlar ₺10.000 / ₺20.000 (ve bugün ₺1'lik test paketi). Sabit 1.0 ile
        Ads teklif optimizasyonu ROAS hesaplayamaz, üç paket aynı değerde
        görünür. Bu yüzden çağıran gerçek tutarı geçiyor; 1.0 yalnız tutar
        BİLİNMİYORSA yedek.
     ⚠️ KAYIT DÖNÜŞÜMÜ HENÜZ YOK: Ads'te ayrı bir dönüşüm eylemi ve ayrı bir
        etiket gerekiyor. Etiket gelince buraya `kayit: 'AW-.../...'` satırı
        eklenip çağrı yerine `okamiCerez.donusum('kayit')` yazmak yeterli;
        `donusum()` tanımadığı ada sessizce `false` dönüyor, yani yarım
        bağlanmış bir dönüşüm hata üretmiyor.
     ⚠️⚠️ `abonelik` DÖNÜŞÜMÜNÜ BUGÜN BU DOSYA GÖNDERMİYOR (2026-08-14). Olay,
        Google'ın kurulum talimatına birebir uymak için gerçek bir onay
        sayfasına taşındı: `public/tesekkur.html`, `<head>` içinde, Google
        etiketinin hemen ardından. O sayfa rıza kapısını BİLEREK atlıyor
        (gerekçe orada) ve bu yüzden bu dosyayı hiç yüklemiyor.
        Sonuç: `donusumGonder`in bugün çağıranı yok. Silinmedi çünkü rıza
        kapılı yol hâlâ doğru yol ve sıradaki dönüşüm (kayıt) buradan
        gidecek; `send_to` tablosunun tek yeri de burası. */
  var ADS_DONUSUMLERI = {
    abonelik: 'AW-18344712328/uDNLCLuFi9wcEIixuKtE'
  };
  var ADS_PARA_BIRIMI = 'TRY';

  /* ——— BANT KAPALI KİPİ ———
     ⚠️⚠️ `/odeme` SAYFASI İÇİN (08-14). Orada iyzico kart formu BİZİM DOM'umuza
        çiziliyor ve sayfa tek amaçlı: hiç rıza vermemiş bir kullanıcı doğrudan
        oraya düşerse bant ödeme akışının ortasına giriyor. Bu kipte bant HİÇ
        gösterilmiyor, yalnız KAYITLI karar uygulanıyor; rıza yoksa varsayılan
        (denied) geçerli kalır, yani ÇEREZ YAZILMAZ.
        ⚠️ ETİKET YİNE DE YÜKLENİYOR (08-15 advanced kip). Bu satır 08-22'ye
           kadar "pazarlama etiketi hiç yüklenmez" diyordu ve ölçüm tersini
           gösterdi; korunan şey çerez yazılmaması, betiğin inmemesi değil. Rızayı sormanın yeri diğer sayfalar ve footer'daki
        "Çerez tercihleri" bağlantısı.
     ⚠️ `document.currentScript` BURADA GEÇERLİ: dosya `<head>`de senkron
        yükleniyor (async DEĞİL, gerekçesi dosya başındaki consent-sıra notu).
        async yapılırsa bu satır null döner ve bant ödeme sayfasında geri gelir. */
  var _betik = document.currentScript;
  var BANT_KAPALI = !!(_betik && _betik.getAttribute('data-bant') === 'kapali');

  /* ——— 1) RIZA KAYDI ——— */

  function kararOku() {
    var m = document.cookie.match(new RegExp('(?:^|; )' + ANAHTAR + '=([^;]*)'));
    if (!m) return null;
    try {
      var k = JSON.parse(decodeURIComponent(m[1]));
      /* ⚠️ SÜRÜM KONTROLÜ: çerez politikası ya da kategoriler değişirse SURUM'u
         artır, eski rızalar geçersiz sayılır ve bant yeniden sorulur. */
      return k && k.v === SURUM ? k : null;
    } catch (e) {
      return null;
    }
  }

  function kararYaz(reklam) {
    var k = { v: SURUM, reklam: !!reklam, t: new Date().toISOString() };
    var guvenli = location.protocol === 'https:' ? '; secure' : '';
    document.cookie =
      ANAHTAR + '=' + encodeURIComponent(JSON.stringify(k)) +
      '; path=/; max-age=' + OMUR_GUN * 86400 + '; samesite=lax' + guvenli;
    return k;
  }

  /* ——— 2) GTAG İSKELETİ + VARSAYILAN RET ———
     ⚠️ Sıra: dataLayer ve gtag tanımı, sonra consent default, sonra global
        ayarlar. gtag.js yükleyicisi bunlardan SONRA gelecek. */
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  if (!window.gtag) window.gtag = gtag;

  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    /* ⚠️ Bu değer, rıza kararı asenkron geldiğinde etiketin ne kadar bekleyeceği.
       Google'ın CMP kılavuzundaki referans değer 500 ms. */
    wait_for_update: 500
  });
  /* Rıza yokken reklam tıklama kimliği ağ isteklerinde de kısıtlansın. */
  gtag('set', 'ads_data_redaction', true);
  /* ⚠️⚠️ `url_passthrough` BİLEREK KAPALI (08-20, tarayıcıda ölçüldü).
     Açıkken Google, çerez YAZAMADIĞI durumda ziyaretçi kimliğini ADRESE
     koyuyordu; her tam sayfa gezinmesi şuna dönüşüyordu:
       /sss?_gl=1*hs7mvf*_up*MQ..*_ga*MTc0MDE3NDY5Ny4xNzg3MjE4ODQ4*_ga_...
     Çözüldüğünde içinde ziyaretçi kimliği (`_ga`) ve oturum durumu duruyor.
     ÖLÇÜM (üç rıza durumu, gerçek Chrome): bant duruyorken VAR, "reddet"te VAR,
     "kabul"de YOK. Yani parametre tam olarak ÇEREZİ REDDEDEN kullanıcıda
     çıkıyordu ve onun kimliğini adres çubuğuna yazıyordu.
     ⚠️ NEDEN KAPATILDI, ÜÇ SEBEP:
       1. Adres, sırların en sızdıran yeri. Bu depo aynı gerekçeyi
          `services/payments/tesekkurJetonu.js` başlığında ölçmüş: gtag sayfanın
          TAM adresini `page_location` olarak gönderiyor, ters vekil erişim
          kaydı istek satırını ham yazıyor, tarayıcı geçmişi ve `Referer` de
          taşıyor. Kimliği adrese koymak o üç yolu birden açıyor.
       2. Kazanç zaten büyük ölçüde yok: bir üst satırdaki `ads_data_redaction`
          reklam tıklama kimliğini kısıtlıyor, ve ödeme akışı iyzico üzerinden
          döndüğü için adres parametreleri o hopta zaten kayboluyor.
       3. Rızayı REDDEDEN kullanıcının kimliğini başka bir kanaldan taşımak,
          dürüst ölçüm satan bir ürünün duruşuyla çelişiyor.
     Geri açmak isteyen: tek satır, ama önce yukarıdaki üçünü karşıla. */

  var etiketYuklendi = false;
  var yapilandirilan = {};

  /* Verilen kimlikleri yapılandırır. Yükleyici SAYFA BAŞINA BİR KEZ ekleniyor
     (Google'ın "birden fazla Google etiketi ekleme" uyarısı), sonraki çağrılar
     yalnız yeni `config` gönderiyor.
     ⚠️ Sonraki çağrı ŞART: kullanıcı önce yalnız birini onaylayıp sonra
        ayarlardan diğerini açabiliyor. `etiketYuklendi` bayrağı tek başına
        kullanılsaydı ikinci ürün hiç yapılandırılmazdı. */
  function etiketiYukle(kimlikler) {
    var liste = [];
    for (var i = 0; i < kimlikler.length; i++) {
      if (kimlikler[i] && !yapilandirilan[kimlikler[i]]) liste.push(kimlikler[i]);
    }
    if (!liste.length) return;

    /* ⚠️⚠️ İŞARET YÜKLEMEDEN ÖNCE KONUYOR (2026-08-22 denetim bulgusu).
       `yapilandirilan[id] = true` eskiden `yapilandir()` İÇİNDEYDİ, yani
       `onload`ta yazılıyordu. Rıza veren ziyaretçide sıra şuydu:
         karar(true) -> etiketiSimdiYukle() -> script eklendi, onload BEKLIYOR
         ziyaretci kaydiriyor -> vana -> etiketiSimdiYukle() tekrar
         -> `etiketYuklendi` true oldugu icin `yapilandir()` HEMEN kosuyor
         -> sonra `onload` gelip AYNI `yapilandir()`i bir kez daha kosuyor
       Ölçüldü (gerçek cerez.js, sahte DOM, altı vana yolu ayrı ayrı):
         kabul -> kaydirma / dokunma / tus / sekme terk / zamanlayici
           AW config: 2 | GA4 config: 2 | betik: 1
         kontrol (kabul, baska hicbir sey)
           AW config: 1 | GA4 config: 1 | betik: 1
       Her `config` bir `page_view` gönderiyor, yani GA4'te tam da ÖLÇÜLEN
       kitlenin (rıza verenlerin) sayfa görüntülemesi iki katına çıkıyordu.
       Ürünün konumu dürüst ölçüm; kendi analitiğimizin şişmesi kabul edilemez.
       ⚠️ Nöbetçi neden görmedi: test `etiketiYukle`yi STUB'lıyor ve BETİK
          sayısını sayıyordu; betik sayısı iki durumda da 1. Yeni test `config`
          sayısını sayıyor.
       ⚠️ Erken işaretleme, yükleme BAŞARISIZ olursa kimliği kilitler; o yüzden
          `onerror`da geri alınıyor (aksi halde ağ hatası sonrası ayarlardan
          tekrar açmak hiçbir şey yapmazdı). */
    for (var k = 0; k < liste.length; k++) yapilandirilan[liste[k]] = true;

    function yapilandir() {
      gtag('js', new Date());
      for (var j = 0; j < liste.length; j++) gtag('config', liste[j]);
    }

    if (etiketYuklendi) { yapilandir(); return; }
    etiketYuklendi = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + liste[0];
    /* ⚠️ `config` ÇAĞRISI onload İÇİNDE. Ayrı bir script bloğuna koyulursa iki
       script'in yükleme sırası garanti değil ve config kaybolabilir. */
    s.onload = yapilandir;
    s.onerror = function () {
      etiketYuklendi = false;
      for (var e = 0; e < liste.length; e++) yapilandirilan[liste[e]] = false;
    };
    document.head.appendChild(s);
  }

  /* ——— ETİKETİ İLK BOYAMADAN SONRAYA ALAN ZAMANLAYICI (08-21) ———
     ⚠️⚠️ NE DEĞİŞMİYOR: etiket hâlâ rızadan BAĞIMSIZ, HER sayfada yükleniyor
        ("advanced" kip — gerekçesi `basla()` içindeki nota yazılı, o bir
        kullanıcı kararı) ve `consent default` hâlâ dört sinyalde de `denied`.
        Değişen TEK şey ZAMANLAMA. Kipi geri almıyorum.
     ⚠️⚠️ NEDEN: gtag/js iki dosya, 329 KB. `DOMContentLoaded`ta çağrılınca
        (ölçülen: 637 ms) tam LCP penceresinin ortasına düşüyor ve Lighthouse'un
        1638 Kbps benzetiminde borunun ~1,9 saniyesini yiyor.
        ÖLÇÜLDÜ (Lighthouse mobil, canlı, `--blocked-url-patterns`):
          taban            skor 69 · LCP 6,8 sn
          etiket engelli   skor 83 · LCP 4,0 sn
          video engelli    skor 69 · LCP 6,9 sn   ← hero videosu MASUM
          font engelli     skor 73 · LCP 5,9 sn
        Yani mobil skorun tek büyük kalemi bu iki dosyanın ZAMANLAMASI.
     ⚠️⚠️ ÜÇ EMNİYET SUPABI VAR, ÜÇÜNÜ DE SİLME. Gecikme tek başına bırakılırsa
        sayfayı hemen terk eden ziyaretçi HİÇ sayılmaz:
          1) `load` + boşta kalma  → asıl yol (aşağıdaki iki sabit)
          2) ilk gerçek etkileşim  → okumadan kaydıran/dokunan ziyaretçi
          3) sekmenin gizlenmesi   → sayfayı terk etme
        Ayrıca rıza verildiğinde (`karar`) ve dönüşüm gönderilirken
        (`donusumGonder`) doğrudan çağrılıyor.
     ⚠️ BANT İÇİNDEKİ ETKİLEŞİM SUPAP DEĞİL, bilerek. "Reddet"e basmak da bir
        `pointerdown` üretiyor; supap ayrım yapmasaydı etiket tam da
        reddedilmeden ÖNCE yüklenir, ardından `karar()` içindeki
        `etiketYuklendi` dalı sayfayı gereksiz yere yenilerdi. */
  var ETIKET_BEKLEME = 1200; // ms — `load` sonrası ek bekleme
  var ETIKET_TAVAN = 2000; // ms — boşta kalma hiç gelmezse zorla yükle

  function etiketiSimdiYukle() {
    etiketiYukle([ADS_KIMLIK, GA_KIMLIK]);
  }

  function etiketiSirala() {
    var bitti = false;
    var OLAYLAR = ['pointerdown', 'keydown', 'touchstart', 'wheel'];

    function calistir() {
      if (bitti) return;
      bitti = true;
      for (var i = 0; i < OLAYLAR.length; i++) {
        document.removeEventListener(OLAYLAR[i], etkilesim, true);
      }
      document.removeEventListener('visibilitychange', gizlendi, true);
      etiketiSimdiYukle();
    }

    function etkilesim(e) {
      var h = e && e.target;
      /* Bant ve ayar penceresi HARİÇ (yukarıdaki nota bak). `bant`/`dlg` bu
         noktada henüz null olabilir — `var` hoisting'i yüzünden erişim güvenli,
         null kontrolü o yüzden var. */
      if (h && bant && bant.contains(h)) return;
      if (h && dlg && dlg.contains(h)) return;
      calistir();
    }

    function gizlendi() {
      if (document.visibilityState === 'hidden') calistir();
    }

    for (var i = 0; i < OLAYLAR.length; i++) {
      document.addEventListener(OLAYLAR[i], etkilesim, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', gizlendi, true);

    function bostaYukle() {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(calistir, { timeout: ETIKET_TAVAN });
      } else {
        setTimeout(calistir, ETIKET_TAVAN);
      }
    }
    function loadSonrasi() { setTimeout(bostaYukle, ETIKET_BEKLEME); }

    if (document.readyState === 'complete') loadSonrasi();
    else window.addEventListener('load', loadSonrasi, { once: true });
  }

  function rizayiUygula(reklam) {
    if (!reklam) return;
    gtag('consent', 'update', {
      /* ⚠️ Değer BİREBİR 'granted' olmalı. Google'ın API'sinde 'granted' dışındaki
         her değer (true, 1, 'yes') sessizce 'denied' sayılır. */
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      /* ⚠️⚠️ ANALİZ AYNI ANAHTARA BAĞLI (08-15, GA4 eklendi). Ayrı bir üçüncü
         kategori yerine mevcut anahtar GENİŞLETİLDİ ve etiketi de,
         banttaki/ayarlardaki metni de bunu söylüyor: "reklam, pazarlama ve
         ölçüm". Rıza toplulaştırılmış olabilir ama GİZLİ DEĞİL, ve reddetmek
         hâlâ tek tıklık. Metin ile davranış ayrışırsa yasal metin yalan olur,
         bu yüzden birini değiştiren diğerini de değiştirmek zorunda. */
      analytics_storage: 'granted'
    });
    /* ⚠️ ETİKET YÜKLEMESİ BURADAN ÇIKARILDI (08-21). Bu fonksiyon yalnız RIZA
       SİNYALİ gönderiyor; yüklemenin ne zaman olacağı `etiketiSirala`nın işi.
       Burada dururken kayıtlı rızası olan DÖNEN ziyaretçide `basla()` zinciri
       etiketi yine `DOMContentLoaded`ta yüklüyor, yani gecikme o ziyaretçi için
       hiç çalışmıyordu. Rıza YENİ verildiğinde beklemenin anlamı yok; oradaki
       hemen-yükleme çağrısı `karar()` içinde, tıklamanın yanında duruyor. */
  }

  /* ⚠️ RIZA GERİ ÇEKİLİRSE YAZILMIŞ ÇEREZİ TEMİZLE. Sadece etiketi bir daha
     yüklememek yetmez: yazılmış _gcl_au 90 gün cihazda kalır. Sayfa yeniden
     yükleniyor çünkü yüklenmiş etiket bellekten kaldırılamıyor. */
  function reklamIzleriniSil() {
    /* ⚠️ GA4 ÇEREZLERİ DE LİSTEDE (08-15). `_ga` iki yıl, `_ga_<ölçüm kimliği>`
       de öyle. Analiz aynı anahtara bağlandığı için geri çekme onları da
       düşürmek zorunda; yoksa "rıza geri alınabilir" iddiası reklam tarafında
       doğru, analiz tarafında yalan olurdu. `_ga_` biçimi kimliğin `G-` önekini
       düşürüyor, o yüzden elle kuruluyor. */
    var adlar = ['_gcl_au', '_gcl_aw', '_gcl_dc', '_gcl_gb', '_gcl_gf', '_gcl_ha',
      '_ga', '_ga_' + String(GA_KIMLIK).replace(/^G-/, ''), '_gid'];
    /* ⚠️⚠️ ÜST ALAN ADLARI DA DENENMELİ — SİLME BU YÜZDEN ÇALIŞMIYORDU.
       08-08'de uçtan uca test edildi: rıza geri çekilince kayıt `reklam:false`
       oluyor ve yeni istek gitmiyordu ama `_gcl_au` CİHAZDA KALIYORDU.
       Sebep: gtag o çerezi KAYIT EDİLEBİLİR ALAN ADINA yazıyor —
       `.okamihub.com` — oysa liste yalnız `www.okamihub.com` ve
       `.www.okamihub.com` deniyordu. Hiçbiri eşleşmediği için silme sessizce
       başarısız oluyordu; hata da vermiyor, bu yüzden gözden kaçmıştı.
       ⚠️ KVKK Çerez Rehberi rızanın GERÇEKTEN geri alınabilmesini istiyor;
          geri çekmeden sonra 90 gün cihazda kalan bir reklam çerezi bunu
          karşılamıyor. Bu satırları basitleştirme.
       ⚠️ Son etikete kadar YÜRÜNMÜYOR (`length - 1`): `com` gibi genel ekler
          için çerez zaten yazılamaz, denemek gereksiz. `.com.tr` gibi iki
          parçalı eklerde bir tur eksik kalır ama tarayıcı o denemeyi zaten
          reddederdi — zararsız. */
    var parcalar = location.hostname.split('.');
    var alanlar = [''];
    for (var k = 0; k < parcalar.length - 1; k++) {
      var alan = parcalar.slice(k).join('.');
      alanlar.push('; domain=' + alan, '; domain=.' + alan);
    }
    for (var i = 0; i < adlar.length; i++) {
      for (var j = 0; j < alanlar.length; j++) {
        document.cookie = adlar[i] + '=; path=/; max-age=0' + alanlar[j];
      }
    }
    try {
      localStorage.removeItem('_gcl_ls');
    } catch (e) {}
  }

  /* ——— 3) ARAYÜZ ——— */

  /* ——— ÇEREZ SİMGESİ ———
     ⚠️ Satır içi SVG, harici dosya DEĞİL: bu script her iki uygulamada da tek
        başına çalışmalı ve rıza öncesi ağ isteği sayısı sıfır kalmalı.
     ⚠️ `aria-hidden`: başlık metni zaten "çerez" diyor, ekran okuyucuya iki kez
        okutmanın anlamı yok.
     ⚠️ `currentColor` yerine sabit renk verilmedi; bant açık zeminli bir yüzeye
        taşınırsa simge de kendiliğinden uyar. */
  var CEREZ_SIMGE =
    '<svg class="okc-simge" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" ' +
    'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
    '<path d="M21 12a9 9 0 1 1-9-9 3.5 3.5 0 0 0 4 4 3.5 3.5 0 0 0 5 5Z"/>' +
    '<circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="14" cy="15" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none"/>' +
    '</svg>';

  var BICIM =
    '.okc,.okc *{box-sizing:border-box;margin:0}' +
    '.okc{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;' +
    'max-width:760px;margin-inline:auto;background:#1c1c1f;color:#f2efe9;' +
    'border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:20px;' +
    'box-shadow:0 18px 44px rgba(0,0,0,.45);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.okc p{color:#d4d0ca;font-size:14px}' +
    '.okc h2{font-size:15px;font-weight:650;margin-bottom:8px;display:flex;align-items:center;gap:8px}' +
    '.okc-simge{flex:none;color:#e8794a}' +
    '.okc a{color:#e8794a;text-decoration:underline;text-underline-offset:2px}' +
    /* ⚠️ ÜÇ BUTON EŞİT: aynı zemin, aynı çerçeve, aynı punto, aynı dolgu.
       Rehber EK-5 "reddet"i soluk/ikincil yapmayı koyu desen sayıyor ve
       Kurul 2023/1645 bunu ihlal olarak cezalandırdı. Bu kuralı bozma. */
    '.okc-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}' +
    '.okc-btn{flex:1 1 180px;appearance:none;cursor:pointer;font:inherit;font-weight:600;' +
    'font-size:14px;padding:11px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.22);' +
    'background:#26262a;color:#f2efe9;transition:background .18s}' +
    '.okc-btn:hover{background:#313136}' +
    '.okc-btn:focus-visible{outline:2px solid #e8794a;outline-offset:2px}' +
        /* ⚠️ `inset:0` + `margin:auto` AÇIKÇA YAZILDI. `<dialog>`ın tarayıcı
       varsayılanı zaten ortalıyor ama `max-width` geçersiz kılınınca ortalama
       bozuluyor ve panel sol üste yapışıyor (ölçüldü). İkisini birlikte tut. */
    '.okc-dlg{border:none;padding:0;background:transparent;inset:0;margin:auto;' +
    'max-width:620px;width:calc(100% - 32px)}' +
    '.okc-dlg::backdrop{background:rgba(0,0,0,.62)}' +
    '.okc-kart{background:#1c1c1f;color:#f2efe9;border:1px solid rgba(255,255,255,.14);' +
    'border-radius:16px;padding:22px;font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
    'max-height:82vh;overflow:auto}' +
    '.okc-kat{border-top:1px solid rgba(255,255,255,.12);padding:14px 0}' +
    '.okc-kat-ust{display:flex;align-items:center;justify-content:space-between;gap:14px}' +
    '.okc-kat h3{font-size:14px;font-weight:650}' +
    '.okc-kat p{font-size:13px;color:#d4d0ca;margin-top:5px}' +
    '.okc-sure{font-size:12px;color:#9d988f;margin-top:5px}' +
    '.okc-sabit{font-size:12px;color:#9d988f;white-space:nowrap}' +
    '.okc-sw{position:relative;display:inline-flex;align-items:center;cursor:pointer}' +
    '.okc-sw input{position:absolute;opacity:0;width:44px;height:26px;margin:0;cursor:pointer}' +
    '.okc-sw span{width:44px;height:26px;border-radius:13px;background:#3a3a40;' +
    'border:1px solid rgba(255,255,255,.18);position:relative;transition:background .18s}' +
    '.okc-sw span::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;' +
    'border-radius:50%;background:#f2efe9;transition:transform .18s}' +
    '.okc-sw input:checked+span{background:#bf4d24}' +
    '.okc-sw input:checked+span::after{transform:translateX(18px)}' +
    '.okc-sw input:focus-visible+span{outline:2px solid #e8794a;outline-offset:2px}' +
    /* ⚠️⚠️ 08-11: MOBİLDE ŞERİT HERO'NUN DÖNÜŞÜM BUTONUNU ÖRTÜYORDU.
       Eski kural `.okc-btn{flex:1 1 100%}` idi, yani üç buton ALT ALTA
       diziliyordu. ÖLÇÜLDÜ (375x812): şerit 368px = ekranın %45'i; hero'daki
       "Ücretsiz tara" butonu 487-535px aralığında, şeridin üst kenarı 428px →
       buton TAMAMEN şeridin altında kalıyordu. Google kılavuzu md. 9 (araya
       giren diyalog içeriğe erişimi zorlaştırmasın) ve sayfadaki tek dönüşüm
       yolu bu.
       ⚠️ ÜÇ BUTON EŞİT KALDI — yukarıdaki Kurul notu geçerli: aynı zemin,
          çerçeve, punto, dolgu. Değişen YALNIZ düzen (yan yana) ve ölçü.
          `flex:1 1 0` üçünü EŞİT genişliğe böler; birini öne çıkarmaz.
       ⚠️ AYDINLATMA METNİ KISALTILMADI, yalnız punto 14→13px ve satır
          yüksekliği düşürüldü. Metnin kendisine dokunma (KVKK).
       ⚠️ Kazanç dökümü: butonlar 153→52px, `.okc` dolgusu 20→16px, metin
          130→113px. Toplam ~126px → şerit ~242px ve buton görünür kalıyor. */
    /* ⚠️⚠️ 2026-08-24: BANT EKRANIN %43'ÜNÜ KAPLIYORDU VE 08-11'DEKİ KORUMA
       ARTIK TUTMUYORDU. Ölçüldü (canlı):
         iPhone 13 (664px): bant 284px = %43 · hero CTA y=456..504 · bant üstü 364
         iPhone SE (568px): bant 343px = %60 · hero CTA y=525..573 · bant üstü 209
       Yani sayfanın ilk ekranındaki TEK dönüşüm yolu bandın altında kalıyordu.
       08-11'de tam bu korunmuştu; araya giren metin ve buton sarması onu yedi.
       ⚠️ Kaynak buton düzeni DEĞİL metindi: 424 karakter metnin kendisi ~175px.
          Metin sıkıştırıldı (424 → 292) ama BEŞ ZORUNLU UNSUR ve ödeme onay
          istisnası KORUNDU (yukarıdaki nota bak); "Çerez Ayarlarını Yapılandır"
          etiketi "Çerez Ayarları" oldu ve üç satır sarması bitti (71 → 54px).
       ⚠️ ÜÇ BUTON HÂLÂ EŞİT: bu blok yalnız punto/dolgu/boşluk kısıyor, hiçbiri
          birini öne çıkarmıyor (Kurul 2023/1645). */
    '@media (max-width:520px){' +
    '.okc{padding:13px;left:10px;right:10px;bottom:10px}' +
    '.okc h2{font-size:14px;margin-bottom:5px}' +
    /* ⚠️ PUNTO 13px'İN ALTINA İNMEDİ. 12,5px denendi ve bant 7px daha kısaldı
       ama bu YASAL METİN: okunurluğu boy için feda etmek, "daha kolay" hedefinin
       tersi. Kazanç boşluklardan ve buton sarmasından alındı. */
    '.okc p{font-size:13px;line-height:1.45}' +
    '.okc-btns{margin-top:10px;gap:6px}' +
    /* ⚠️⚠️ `min-height:44px` ŞART. İlk denemede punto+dolgu kısılınca butonlar
       36px'e düştü, yani bandı küçültürken DOKUNMA HEDEFİ kuralı kırıldı
       (ölçüldü, iPhone 13). Bir kusuru düzeltirken ötekini açmamak için sınır
       burada açıkça yazılı. */
    '.okc-btn{flex:1 1 0;font-size:13px;padding:9px 4px;line-height:1.25;min-height:44px}' +
    '}' +
    '@media (prefers-reduced-motion:reduce){.okc-btn,.okc-sw span,.okc-sw span::after{transition:none}}';

  function bicimiEkle() {
    if (document.getElementById('okc-bicim')) return;
    var st = document.createElement('style');
    st.id = 'okc-bicim';
    st.textContent = BICIM;
    document.head.appendChild(st);
  }

  var bant = null;
  var dlg = null;
  var olcer = null;

  /* ——— BANDIN KAPLADIĞI KADAR YER AYIR ———
     ⚠️⚠️ BU BİR VARSAYIM İHLALİNİN KARŞILIĞI: bandın hemen altındaki not
        "bant modal değil, içeriği engellemiyor" diyor — 08-10'da ölçüm bunun
        YANLIŞ olduğunu gösterdi. Bant `position:fixed; bottom:16px` ve mobilde
        372px yüksekliğinde; canlıda ölçülen sonuç:
          375x812 /login → düğmenin merkezinde `elementFromPoint` BANDIN metnini
                           döndürüyor ve sayfanın kaydırma payı 0px
          390x844 /login → aynı
          1400x900 /register → ilk tık boşa gidiyor, kaydırınca kurtuluyor
        Yani mobilde ilk kez gelen kullanıcı bandı kapatmadan GİRİŞ YAPAMIYOR.
        Kaydırma payı sıfır olduğu için "aşağı kaydırıp tıklarım" da yok.

     ⚠️ ÇÖZÜM `z-index` DÜŞÜRMEK DEĞİL: bant görünmeye devam etmeli (rıza
        alınmadan reklam çerezi yerleşmiyor) ve altına düşerse bu kez bant
        tıklanamaz olur. Doğru olan, kapladığı alanı belgeden düşmek.

     ⚠️ YÜKSEKLİK SABİT YAZILAMAZ: metin sarması ekran genişliğine göre
        değişiyor (mobilde butonlar alt alta → 372px, masaüstünde 200px).
        Bu yüzden ölçülüyor ve `ResizeObserver` ile takip ediliyor.

     ⚠️ `padding-bottom` GÖVDEYE, satır-içi: kaldırması kolay olsun ve hiçbir
        stil dosyasıyla yarışmasın. Bant kapanınca geri alınıyor — kalıcı
        boşluk bırakmıyor. */
  /* ⚠️⚠️ GÖVDE DOLGUSU TEK BAŞINA YETMİYOR — ölçülerek öğrenildi. Auth ekranı
     (`.okami-auth`) `position:fixed; inset:0` ile ekranı kaplayıp kartı KENDİ
     içinde ortalıyor; gövdenin dolgusu onu hiç ilgilendirmiyor. İlk denemede
     gövdeye 397px dolgu verildi ve `/login` 390x844'te HÂLÂ engelliydi
     (kaydırma payı yine 0px). Bu yüzden yükseklik ayrıca `--okc-yer` olarak
     yayılıyor ve ortalayan kap kendi alt dolgusunda kullanıyor (app.html).
     ⚠️ Gövde dolgusu da KALIYOR: uzun/akan sayfalar için doğru olan o. */

  /* ⚠️⚠️ PAY SATIR İÇİ STİLLE DEĞİL, ENJEKTE EDİLEN BİR <style> KURALIYLA
     VERİLİYOR (2026-08-28 düzeltmesi). Eski hâli şunu yapıyordu:
       document.body.style.setProperty('padding-bottom', ...)
       document.documentElement.style.setProperty('--okc-yer', ...)
     ÖLÇÜM (Next landing, çerezi temizlenmiş ilk ziyaret): React her ilk
     ziyarette 1 KURTARILABİLİR HİDRASYON HATASI veriyordu; tercih kaydedildikten
     sonraki dört yüklemede 0. Sebep: `<html>` ve `<body>` Next'te React'in
     RENDER ETTİĞİ öğeler; sunucudan gelen HTML'de `style` özniteliği yok, bu
     betik hidrasyondan ÖNCE (DOMContentLoaded) o iki öğeye satır içi stil
     yazıyor ve React uyuşmazlık bildiriyordu.
     ⚠️ ÜÇ YOL DENENDİ, BU SEÇİLDİ:
       (a) `suppressHydrationWarning` — hatayı gizler, sebebini bırakır. Reddedildi.
       (b) Payı hidrasyondan sonraya (`window.load`) ertelemek — bant görsel
           olarak geç geliyor ve bu dosya Express tarafında da (panel, ödeme)
           çalışıyor; oralarda gereksiz gecikme.
       (c) SEÇİLEN: kuralı `<head>`e enjekte edilen bir `<style>` içine yazmak.
           React `<html>`/`<body>` özniteliklerine dokunmadığımız için uyuşmazlık
           kalmıyor; `<head>`e sonradan eklenen düğümleri React zaten hoş görüyor
           (bandın kendisi de gövdeye ekleniyor ve tek başına hata üretmiyordu).
     ⚠️ KURAL KATMANSIZ (`@layer` YOK) ve `<head>`in SONUNA ekleniyor: Tailwind'in
        taban katmanı katmanlı olduğu için katmansız kural onu yeniyor, aynı
        özgüllükteki katmansız kurallarda da sonuncu kazanıyor. Yani satır içi
        stilden düşülen öncelik pratikte geri alınmış oluyor.
     ⚠️ `!important` KULLANILMADI, bilerek: sayfanın kendi düzeni gerekirse payı
        ezebilmeli. Bir sayfada pay tutmuyorsa oradaki kuralı gözden geçir,
        buraya `!important` ekleme. */
  var payBicim = null;
  function payKuraliYaz(kurallar) {
    if (!payBicim) {
      payBicim = document.createElement('style');
      payBicim.id = 'okc-pay';
      document.head.appendChild(payBicim);
    }
    payBicim.textContent = kurallar;
  }

  function alaniAyir() {
    if (!bant) return;
    var y = Math.ceil(bant.getBoundingClientRect().height) + 24; /* 16px alt boşluk + 8px nefes */
    payKuraliYaz(':root{--okc-yer:' + y + 'px}body{padding-bottom:' + y + 'px}');
  }

  function alaniBirak() {
    payKuraliYaz('');
  }

  function bandiKapat() {
    if (olcer) { olcer.disconnect(); olcer = null; }
    if (bant && bant.parentNode) bant.parentNode.removeChild(bant);
    bant = null;
    alaniBirak();
  }

  function karar(reklam) {
    kararYaz(reklam);
    bandiKapat();
    if (dlg && dlg.open) dlg.close();
    if (reklam) {
      rizayiUygula(true);
      /* Rıza AZ ÖNCE verildi: beklemenin anlamı kalmadı, etiketi hemen yükle.
         `consent update` bir üstteki satırda kuyruğa girdi, yani etiket açılır
         açılmaz doğru sinyalle başlıyor. */
      etiketiSimdiYukle();
    } else {
      reklamIzleriniSil();
      /* Etiket bu oturumda yüklendiyse bellekten kaldırılamaz; temiz durum için
         sayfa yenileniyor. Yüklenmediyse yenilemeye gerek yok. */
      if (etiketYuklendi) location.reload();
    }
  }

  function bandiGoster() {
    bicimiEkle();
    bant = document.createElement('div');
    /* ⚠️ `role="dialog"` DEĞİL: bant modal değil, içeriği engellemiyor.
       Rehber çerez duvarını (rıza vermeden içeriğe erişememe) yasaklıyor. */
    bant.className = 'okc';
    bant.setAttribute('role', 'region');
    bant.setAttribute('aria-label', 'Çerez tercihleri');
    /* ⚠️⚠️ METİN KISALTILDI AMA BEŞ ZORUNLU UNSUR KORUNDU (Çerez Rehberi, 1. katman
       bandın asgari içeriği): (a) çerezler yoluyla kişisel veri işlendiği,
       (b) zorunlu çerezlerin hizmet için kullanıldığı, (c) diğer çerezlerin amacı,
       (d) bunların açık rızaya tabi olduğu, (e) tercihin sonradan değiştirilebileceği
       ve aydınlatma metnine bağlantı. Daha fazla kısaltırsan bunlardan biri düşer. */
    /* ⚠️⚠️ 2026-08-14: "YALNIZCA AÇIK RIZANIZLA" ARTIK TEK BAŞINA DOĞRU DEĞİL.
       Ödeme onay sayfası (`/tesekkur`) Google Ads etiketini rıza kapısı olmadan
       yüklüyor (kullanıcı kararı; gerekçe tesekkur.html başında). Metin bu
       yüzden istisnayı AÇIKÇA söylüyor: söylemeseydik bandın kendisi yanlış
       beyan olurdu ve 08-08'de tam olarak bu sınıftan bir yalan temizlenmişti.
       ⚠️ İstisna cümlesini silmek istiyorsan önce `/tesekkur`daki koşulsuz
          etiketi kaldır; ikisi birlikte durmak zorunda.
       ⚠️⚠️ CÜMLE KISA TUTULDU, SÜSLEME DEĞİL BOY MESELESİ: bant `position:fixed`
          ve mobilde ekranın üçte birini kaplıyor; 08-11'de hero'nun dönüşüm
          butonunu ÖRTTÜĞÜ ölçülmüştü. Ölçüm (375x812): eski metin 269px, ilk
          uzun taslak 308px (+39), bu hâli 288px (+19). Uzatacaksan önce
          `alaniAyir` payını ve hero'yu 375x812'de ÖLÇ. */
    bant.innerHTML =
      '<h2>' + CEREZ_SIMGE + 'Bu sitede çerez kullanılıyor</h2>' +
      /* ⚠️⚠️ "SİTE KULLANIM ÖLÇÜMÜ" KISALTILAMAZ. 2026-08-24'te kısaltma turunda
         "ölçüm çerezleri"ne indirildi ve iki nöbetçi birden kırmızıya döndü:
         GA4 rıza kategorisi 1. sürümde yalnız "reklam" diye anlatılmıştı ve
         SURUM tam bu yüzden yükseltilmişti. "Ölçüm" tek başına belirsiz;
         kullanıcının neye rıza verdiği (site içi kullanım analizi) düşüyor.
         Kısaltma kazancı buradan DEĞİL, cümle sıkılığından alındı. */
      '<p>Çerezlerle kişisel veriniz işlenir. Zorunlu çerezler siteyi çalıştırır; ' +
      'reklam, pazarlama ve site kullanım ölçümü çerezleri açık rızanızla yerleştirilir, ' +
      'verileri yurt dışına aktarılır. Ödeme onay sayfasında ölçüm rızanızdan bağımsız ' +
      'çalışır. Tercihinizi sonradan değiştirebilirsiniz. ' +
      '<a href="' + METIN_YOLU + '">Çerez Aydınlatma Metni</a></p>' +
      '<div class="okc-btns">' +
      '<button type="button" class="okc-btn" data-okc="kabul">Hepsini Kabul Et</button>' +
      '<button type="button" class="okc-btn" data-okc="ret">Hepsini Reddet</button>' +
      '<button type="button" class="okc-btn" data-okc="ayar">Çerez Ayarları</button>' +
      '</div>';
    document.body.appendChild(bant);
    /* ⚠️ ÖLÇÜM BİR KARE SONRA: `appendChild` anında yükseklik henüz kesin değil
       (yazı tipi/sarma yerleşmemiş olabiliyor) → erken ölçüm eksik pay bırakır. */
    if (window.requestAnimationFrame) window.requestAnimationFrame(alaniAyir);
    else alaniAyir();
    /* Ekran döndürme / pencere boyutu → bant sarması değişiyor, pay da değişmeli.
       ResizeObserver yoksa (çok eski tarayıcı) tek seferlik ölçüm kalır: eski
       davranışa göre yine iyileşme, bozulma yok. */
    if (window.ResizeObserver) {
      olcer = new ResizeObserver(alaniAyir);
      olcer.observe(bant);
    }

    bant.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-okc]') : null;
      if (!t) return;
      var a = t.getAttribute('data-okc');
      if (a === 'kabul') karar(true);
      else if (a === 'ret') karar(false);
      else if (a === 'ayar') paneliAc();
    });
  }

  function paneliAc() {
    bicimiEkle();
    var mevcut = kararOku();
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'okc-dlg';
      dlg.setAttribute('aria-labelledby', 'okc-baslik');
      dlg.innerHTML =
        '<div class="okc-kart">' +
        '<h2 id="okc-baslik" style="font-size:17px;font-weight:650">Çerez ayarları</h2>' +
        '<p style="font-size:13px;color:#d4d0ca;margin-top:6px">' +
        'Her amaç için ayrı ayrı tercih belirtebilirsiniz. Ayrıntılı liste ' +
        '<a href="' + METIN_YOLU + '">Çerez Aydınlatma Metni</a> sayfasındadır.</p>' +

        /* ⚠️ ZORUNLU KATEGORİDE TOGGLE YOK. Rehber EK-3'ün iyi örneğinde zorunlu
           satırda anahtar hiç gösterilmiyor; kilitli açık anahtar da rıza
           isteniyormuş izlenimi veriyor. Zorunlu çerez için rıza istemek
           dürüstlük kuralına aykırı sayılıyor. */
        '<div class="okc-kat"><div class="okc-kat-ust">' +
        '<h3>Zorunlu çerezler</h3><span class="okc-sabit">Her zaman etkin</span></div>' +
        '<p>Oturumun sürdürülmesi, güvenlik ve tema tercihi gibi sitenin çalışması için ' +
        'gereken kayıtlar. Bu kayıtlar olmadan site düzgün çalışmaz, bu nedenle rızaya ' +
        'tabi değildir.</p>' +
        '<p class="okc-sure">Birinci taraf. Oturum süresince ya da 365 güne kadar.</p></div>' +

        /* ⚠️ VARSAYILAN KAPALI. Önceden işaretli kutu Rehber EK-5'te açıkça kötü
           örnek; kullanıcı hiçbir şey yapmadan kaydederse sonuç "kapalı" olmalı. */
        '<div class="okc-kat"><div class="okc-kat-ust">' +
        '<h3>Reklam, pazarlama ve ölçüm çerezleri</h3>' +
        '<label class="okc-sw"><input type="checkbox" id="okc-reklam" ' +
        'aria-label="Reklam, pazarlama ve ölçüm çerezleri"><span></span></label></div>' +
        '<p>Google Ads dönüşüm ölçümü ve yeniden pazarlama; Google Analytics 4 ile site ' +
        'kullanım ölçümü (hangi sayfaların görüntülendiği, ziyaretin nereden geldiği). ' +
        'Hangi reklamın kayıtla sonuçlandığını ve sitenin nasıl kullanıldığını ölçmemizi ' +
        'sağlar. Sağlayıcı Google Ireland Limited ve Google LLC olup veriler yurt dışına ' +
        'aktarılır.</p>' +
        /* ⚠️ İSTİSNA BURADA DA YAZIYOR (bandda kısa hâli var). Anahtarı kapalı
           bırakan kullanıcı ödeme onay sayfasında da hiçbir şey olmadığını
           sanmamalı. İkinci cümle uygulamanın birebir karşılığı: o sayfa
           reddedilmiş tercihi Consent Mode ile `denied` yazıyor, yani olay
           çerezsiz gidiyor ve cihaza reklam çerezi yazılmıyor. */
        '<p>Ödeme onay sayfası bu tercihin dışındadır: satın alma tamamlandığında dönüşüm ' +
        'etiketi orada rızadan bağımsız çalışır. Bu tercih kapalıysa etiket çerezsiz ' +
        'çalışır, cihazınıza reklam çerezi yazılmaz.</p>' +
        '<p class="okc-sure">Birinci ve üçüncü taraf. _gcl_au 90 gün, test_cookie oturum süresince.</p></div>' +

        '<div class="okc-btns">' +
        '<button type="button" class="okc-btn" data-okc="hepsi">Hepsine İzin Ver</button>' +
        '<button type="button" class="okc-btn" data-okc="hicbiri">Hepsini Reddet</button>' +
        '<button type="button" class="okc-btn" data-okc="kaydet">Ayarları Kaydet</button>' +
        '</div></div>';
      document.body.appendChild(dlg);

      dlg.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-okc]') : null;
        if (!t) return;
        var a = t.getAttribute('data-okc');
        var kutu = dlg.querySelector('#okc-reklam');
        if (a === 'hepsi') { kutu.checked = true; karar(true); }
        else if (a === 'hicbiri') { kutu.checked = false; karar(false); }
        else if (a === 'kaydet') karar(kutu.checked);
      });
    }
    dlg.querySelector('#okc-reklam').checked = !!(mevcut && mevcut.reklam);
    /* ⚠️ `showModal` odak hapsini, Esc ile kapanmayı ve arka planın inert olmasını
       tarayıcıdan hazır getiriyor; elle focus trap yazmak hata kaynağı. Panel
       modal olabilir çünkü bant zaten görünür ve içeriği engellemiyor. */
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  /* ——— 4) DÖNÜŞÜM OLAYI ———
     ⚠️⚠️ RIZA KAPISI BURADA, ÇAĞIRANDA DEĞİL. Çağıran taraf (panel) kendi
        bayrağını tutmaya kalkarsa iki kaynak ayrışır ve rıza geri çekilmiş bir
        kullanıcıya olay gönderilir. Tek soru şu: kayıtlı kararda `reklam` true mu.
     ⚠️ `window.gtag` rıza olmasa da tanımlı (dataLayer kuyruğu), yani "gtag var"
        kontrolü rıza kontrolünün YERİNE GEÇMEZ. Rıza yoksa olay kuyruğa bile
        girmemeli: etiket sonradan yüklenirse kuyruk boşalır ve olay geç de olsa
        gider.
     ⚠️ TEK KULLANIM ÇAĞIRANDA: hangi işlemin bir kez sayılacağını (ödeme kimliği,
        abonelik başlangıcı) yalnız çağıran bilir. Burada damga tutmuyoruz.
     ⚠️ BUGÜN ÇAĞIRANI YOK (gerekçe ADS_DONUSUMLERI notunda): abonelik dönüşümü
        `/tesekkur` sayfasına taşındı. Buraya yeni bir çağıran eklerken damgayı
        `localStorage['okami:ads-donusum']` listesiyle paylaş, yoksa aynı ödeme
        iki yerden sayılır.
     @param ad ADS_DONUSUMLERI anahtarı ('abonelik')
     @param secenekler { deger:number, paraBirimi:string, islemKimligi:string }
     @returns true = olay gönderildi */
  function donusumGonder(ad, secenekler) {
    var hedef = ADS_DONUSUMLERI[ad];
    if (!hedef) return false;
    var k = kararOku();
    if (!k || !k.reklam) return false;
    if (typeof window.gtag !== 'function') return false;
    var s = secenekler || {};
    var deger = (typeof s.deger === 'number' && isFinite(s.deger) && s.deger > 0) ? s.deger : 1.0;
    var yuk = {
      send_to: hedef,
      value: deger,
      currency: s.paraBirimi || ADS_PARA_BIRIMI
    };
    /* Google tarafında da yinelenen dönüşümü elemek için (aynı işlem kimliği
       iki kez gelirse Ads ikincisini saymaz). Çağıranın damgası birinci savunma,
       bu ikincisi. */
    if (s.islemKimligi) yuk.transaction_id = String(s.islemKimligi);
    /* ⚠️ ETİKET HÂLÂ SIRADAYSA ONU BEKLETME (08-21). Olay `dataLayer` kuyruğuna
       giriyor ve etiket yüklenince gidiyor, yani veri kaybolmuyor; ama dönüşüm
       bu ürünün en pahalı sinyali ve kullanıcı `/tesekkur` sayfasında birkaç
       saniye kalıp çıkabilir. Yüklemeyi öne almanın maliyeti yok: bu noktada
       LCP çoktan geçti. */
    etiketiSimdiYukle();
    window.gtag('event', 'conversion', yuk);
    return true;
  }

  /* ——— 5) DIŞ ARAYÜZ ———
     ⚠️ Footer'daki "Çerez tercihleri" bağlantısı bunu çağırıyor. Rehber rızanın
        her zaman ve kolayca geri alınabilmesini istiyor; kalıcı bir erişim noktası
        olmadan rıza geçerli sayılmaz. Bağlantıyı kaldırma. */
  window.okamiCerez = {
    ac: paneliAc,
    durum: kararOku,
    /* Pazarlama rızası var mı (çağıranın okuması gereken TEK bayrak). */
    rizaVar: function () { var k = kararOku(); return !!(k && k.reklam); },
    donusum: donusumGonder
  };

  /* ——— 6) BAŞLANGIÇ ——— */
  function basla() {
    /* ——— ETİKET HER SAYFADA YÜKLENİYOR ("advanced" kip, 08-15) ———
       ⚠️⚠️ BU BİR KULLANICI KARARI VE ÖNCEKİNİN TERSİ. Dosyanın başındaki nota
          bak: kip önce "basic"ti, yani rıza gelene kadar googletagmanager.com'a
          HİÇBİR istek gitmiyordu. Kullanıcı Google'ın kurulum talimatını iki kez
          iletip "düzgün bir şekilde ekle, Google'ın dediği gibi" dedi.
       NE DEĞİŞTİ: etiket artık rızadan bağımsız, her sayfada yükleniyor.
       NE DEĞİŞMEDİ: `consent default` hâlâ dört sinyalde de `denied`. Yani rıza
          yokken Google çerez YAZMIYOR, reklam kimliği ve kullanıcı verisi
          işlenmiyor; yalnız çerezsiz (cookieless) sinyal gidiyor.
       BEDELİ, AÇIKÇA: rıza vermeyen ziyaretçi için de Google'a bir istek gidiyor
          ve o istek tek başına IP, User-Agent ve tam sayfa adresi taşıyor, yani
          rıza öncesi yurt dışına aktarım anlamına geliyor. Eski notun bu kipe
          itirazı buydu ve itiraz teknik olarak hâlâ geçerli; karar hukuki riski
          bilerek almak yönünde verildi.
       ⚠️⚠️ YASAL METİNLER BUNA GÖRE DÜZELTİLDİ. `/cerezler`, `/gizlilik` ve
          `/kvkk` "rıza vermezseniz Google'a hiçbir istek gönderilmez" diyordu;
          bu kipte o cümle YALAN olurdu. Üçü birden değiştirildi. Kipi geri
          alırsan metinleri de geri al, ayrışmasınlar.
       ⚠️ `BANT_KAPALI` (yani `/odeme`) DAHİL: Google "her sayfa" diyor ve o sayfa
          da bir sayfa. Orada yalnız BANT gösterilmiyor, etiket yükleniyor.
       ⚠️ 08-21: ÇAĞRI `etiketiSirala`YA DÖNDÜ. "Her sayfada yüklenir" kuralı
          aynen duruyor, yalnız yükleme ilk boyamadan sonraya alındı; gerekçe ve
          ölçüm o fonksiyonun başında. */
    etiketiSirala();

    var k = kararOku();
    if (k) { rizayiUygula(k.reklam); return; }
    /* Karar YOKSA: varsayılan `denied` yürürlükte kalır. Sessizce "kabul"
       saymak KVKK Rehberi'ne aykırı olurdu (s.28-29); bandı göstermek de
       bant kapalı kipte bilerek atlanıyor. */
    if (!BANT_KAPALI) bandiGoster();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', basla);
  } else {
    basla();
  }
})();
