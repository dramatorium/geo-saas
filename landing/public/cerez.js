/* ——— ÇEREZ RIZA KAPISI ———
   Kullanıcı isteği (2026-08-07): "çerezleri yapalım".

   ⚠️⚠️ BU DOSYANIN İKİ KOPYASI VAR: public/cerez.js (Express, bugün yayında olan)
      ve landing/public/cerez.js (Next). AYRIŞMAMALILAR. Birini değiştirdiğinde
      diğerini de değiştir. Ayrı tutulma sebebi gtag-init.js ile aynı: iki uygulama
      ayrı public klasörlerine sahip ve dağıtım topolojisi henüz kararlaşmadı.

   ⚠️⚠️ BU DOSYA ÜÇ ETİKET TAŞIYOR: Google Ads, Google Analytics 4 ve
      (09-02'den beri) META PİKSELİ. Üçü de aynı rıza anahtarına ("reklam")
      ve aynı gecikmeli yükleyiciye bağlı. Meta'nın SUNUCU kanalı ayrı bir
      dosyada: `services/attribution/metaCapi.js`. İkisi aynı piksel kimliğini
      taşımak zorunda; ayrışırlarsa her dönüşüm iki kez sayılır.
      ⚠️ META'DA "ADVANCED" KİP KARŞILIĞI YOK. Aşağıdaki kip tartışması yalnız
         GOOGLE için geçerli: `fbq('consent','revoke')` durumunda piksel hiçbir
         olay göndermiyor (çerezsiz sinyal diye bir ara kip yok), yalnız betik
         dosyası iniyor. Yani Meta tarafında rıza öncesi aktarım, betiğin kendi
         isteğinden ibaret.

    "BASIC" KİP (09-19 kullanıcı kararı): ÜÇÜNCÜ TARAF BETİĞİ YALNIZ AÇIK
      RIZADAN SONRA YÜKLENİR. Rıza yokken googletagmanager.com'a ve
      connect.facebook.net'e TEK BİR İSTEK BİLE gitmez. Rıza gelince hem
      `consent` sinyalleri çevrilir hem de betikler yüklenir.

      ARADA "ADVANCED" KİP DENENDİ (08-15 -> 09-19) VE GERİ ALINDI. O kipte
      etiket rızadan bağımsız her sayfada yükleniyordu; `consent default` dört
      sinyalde de `denied` olduğu için çerez yazılmıyordu, ama:
        · Etiket googletagmanager.com'a istek atar; o istek tek başına IP +
          User-Agent + tam sayfa URL taşır, yani rıza öncesi yurt dışına
          kişisel veri aktarımıdır.
        · KVKK Çerez Rehberi (Yayın No: 69, Temmuz 2025) rıza gerektiren çerezin
          YERLEŞTİRİLMEDEN ÖNCE rıza alınmasını istiyor; "siteye girmiş olmak rıza
          sayılmaz" (s.28-29).
        · Kurul'un 08/08/2024 tarihli 2024/1361 sayılı kararı: "kesinlikle
          gerekli olmayan" çerezlerle yapılan işleme, geçerli açık rıza yoksa
          Kanun'un 5'inci maddesindeki hiçbir işleme şartına dayanmaz. Kendi
          reklam/analitik ölçümümüz "kesinlikle gerekli" değildir.
       SONRADAN KAPATMAK İHLALİ GERİ ALMAZ: ayar panelindeki anahtar
         kapatıldığında aktarım durur, ama rıza alınmadan önce gitmiş istek
         gitmiştir. Kapı bu yüzden `consent` sinyalinde DEĞİL, yüklemenin
         kendisinde.
       Kipi tekrar oynatırsan ÜÇ YASAL METNİ de oynat (aşağıdaki nota bak),
         yoksa yayınlanmış metin yalan olur. Kapının yeri: `basla()` içinde
         `etiketiSirala()` çağrısı ve `public/tesekkur.html` head'i.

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
     Şimdi eski rızalar geçersiz ve bant yeniden soruyor.
     ⚠️ SÜRÜM 2 -> 3 (09-02): kategoriye Meta (Facebook/Instagram) pikseli ve
     Conversions API eklendi. Aynı gerekçe, aynı zorunluluk: 2. sürümde rıza
     veren kullanıcı YALNIZ Google'a aktarımı onaylamıştı ve yasal metinler
     alıcı gruplarını tek tek sayıyor. Meta'yı sürüm yükseltmeden eklemek,
     verilmiş rızayı anlatılmamış bir alıcıya genişletmek olurdu.
     BEDELİ AÇIKÇA: mevcut ziyaretçilerin hepsine bant yeniden çıkar. */
  var SURUM = 3;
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

  /* ——— META (FACEBOOK/INSTAGRAM) PİKSELİ ———
     ⚠️⚠️ SUNUCU TARAFI AYNI KİMLİĞİ ENV'DEN OKUYOR (`META_PIXEL_ID`,
        `services/attribution/metaCapi.js`). İKİSİ AYRIŞIRSA tarayıcı bir
        piksele, sunucu başkasına yazar; `event_id` tekilleştirmesi çalışmaz ve
        HER DÖNÜŞÜM İKİ KEZ sayılır. Bu doğrudan teklif optimizasyonuna girer,
        yani sessiz bir ölçüm hatası değil, para kaybı. Birini değiştiren
        diğerini de değiştirmek zorunda.
     ⚠️ BOŞ BIRAKILABİLİR: kimlik yoksa piksel HİÇ yüklenmiyor ve
        `connect.facebook.net`e istek gitmiyor. Reklam hesabı açılana kadar
        dosya bu hâliyle güvenle yayında durur.
     ⚠️ Piksel kimliği gizli değil (her ziyaretçinin tarayıcısında görünür);
        gizli olan yalnız sunucudaki erişim jetonu. */
  var META_PIKSEL = '2262969127440917';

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
    abonelik: 'AW-18344712328/uDNLCLuFi9wcEIixuKtE',
    /* ⚠️ Ads'teki "Sayfa Görüntüleme" dönüşüm eylemi (2026-10-10'da eklendi).
       Google'ın verdiği blok her sayfanın head'ine yapıştırılmasını söylüyor;
       burada rıza kapısının arkasından, sayfa başına BİR KEZ gönderiliyor. */
    sayfa: 'AW-18344712328/tlWHCMet45YdEIixuKtE'
  };
  /* ⚠️⚠️ DEĞERSİZ DÖNÜŞÜMLER: `value`/`currency` GÖNDERİLMEZ.
     `donusumGonder` tutar verilmediğinde 1.0'a düşüyor; bu, satın almada
     makul bir yedek ama sayfa görüntülemede UYDURMA GELİR demek: her
     görüntüleme Ads'e ₺1 ciro yazar ve ROAS hesabı bozulur. Google'ın kendi
     "Sayfa Görüntüleme" bloğunda da `value` YOK, yalnız `send_to` var. */
  var ADS_DEGERSIZ = { sayfa: true };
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

  /* ——— PİKSEL KAPALI KİPİ ———
     ⚠️⚠️ PANEL İÇİN (`public/app.html`, 09-02). Panel bu dosyayı yüklüyor
        (Google etiketi oradan geliyor) ve hiçbir şey yapılmasa Meta pikseli de
        onunla birlikte yüklenir, her panel ekranı bir `PageView` üretirdi.
        İKİ AYRI SEBEPLE İSTENMEZ:
          1. ÖLÇÜM KALİTESİ. Panele giren kişi ZATEN müşteri. Onun
             görüntülemeleri yeniden pazarlama listesini kendi ödeyen
             müşterilerimizle doldurur, yani reklam bütçesi hâlihazırda
             satın almış kişilere harcanır. Benzer kitle (lookalike) tohumu da
             bozulur.
          2. DURUŞ. Ürünün içinde gezinen bir müşterinin hangi ekranda ne
             yaptığını reklam ağına raporlamak, dürüst ölçüm satan bir ürünün
             duruşuyla çelişir. Google etiketi bunu bugün yapıyor ve bu ayrı
             bir konu; yeni bir etiketi aynı yere KOYMAMAK ise bugün alınacak
             bir karar.
     ⚠️ SUNUCU KANALI ETKİLENMİYOR: `_fbp` ve `_fbc` birinci taraf çerezleri,
        landing'de yazılıyor ve panel isteklerinde de gönderiliyor. Yani
        panelden başlatılan ödemenin (`InitiateCheckout`) atfı kaybolmuyor.
     ⚠️ `data-bant`tan AYRI BİR BAYRAK, bilerek: `/odeme` sayfasında bant kapalı
        ama piksel AÇIK olmalı (orası dönüşüm huninin içi). İkisini tek
        bayrakta birleştirmek o sayfayı sessizce ölçüm dışına düşürürdü.
     ⚠️⚠️ İKİ DEĞER VAR, KARIŞTIRMA:
          `kapali`        -> hiçbir yerde yüklenmez
          `yalniz-giris`  -> YALNIZ oturumsuz ekranlarda yüklenir
        `app.html` ikincisini kullanıyor çünkü aynı kabuk hem paneli hem kayıt
        ekranını çiziyor; gerekçe `pikselKapaliMi` başında. */
  var PIKSEL_KIPI = (_betik && _betik.getAttribute('data-piksel')) || '';

  /* ——— OTURUM AÇMA EKRANLARI ———
     ⚠️⚠️ `app.html` YALNIZ PANELİ SUNMUYOR. Aynı kabuk `/login`, `/register`,
        `/forgot-password`, `/verify-email`, `/reset-password` ekranlarını da
        çiziyor (`server.js` rota listesi) ve ORASI HUNİNİN İÇİ, panel değil.
        İlk yazımda bayrak "app.html ise kapat" diye kurulmuştu ve KAYIT
        EKRANINI da ölçüm dışına düşürüyordu: Meta reklamından doğrudan
        `/register`e inen ziyaretçide `_fbp` ve `_fbc` HİÇ yazılmıyor, yani
        sunucudan giden `CompleteRegistration` olayı en güçlü iki eşleştirme
        sinyalini kaybediyordu. Landing üzerinden gelenlerde sorun görünmüyordu
        (çerezler orada yazılıyor), bu yüzden hata sessiz kalırdı.
     ⚠️ Liste `server.js`teki kabuk rotalarının OTURUMSUZ alt kümesi; oradaki
        `/dashboard`, `/kurulum`, `/admin` ve studio derin bağlantıları bilerek
        DIŞARIDA (gerekçe: girenler zaten müşteri).
     ⚠️ Yeni bir oturumsuz ekran eklenirse (`server.js` listesine) buraya da
        eklenmeli, yoksa o ekran sessizce ölçüm dışında kalır. */
  var GIRIS_YOLLARI = [
    '/login', '/register', '/forgot-password',
    '/resend-verification', '/verify-email', '/reset-password'
  ];

  /**
   * Piksel bu sayfada yüklenmeli mi.
   *
   * ⚠️⚠️ ÇAĞRI ANINDA ÖLÇÜLÜYOR, betik çözümlenirken DEĞİL. Fark, giriş yapmış
   *    dönen müşteride görünüyor: `/login` açılıyor, oturum bulunuyor ve panel
   *    `pushState` ile `/dashboard`a geçiyor. Yükleme gecikmeli olduğu için
   *    (load + 1200 ms + boşta kalma) o an adres ÇOKTAN `/dashboard` oluyor ve
   *    piksel hiç yüklenmiyor. Betik çözümlenirken ölçseydik o müşteri her
   *    oturumda bir `PageView` yazardı ve yeniden pazarlama listesi tam da
   *    kaçınmak istediğimiz kitleyle dolardı.
   * ⚠️ Ters yöndeki bedel kabul edildi: `/register`i 1,2 saniyeden önce terk
   *    eden ziyaretçi sayılmıyor. O ziyaretçi zaten kayıt olmuyor.
   */
  function pikselKapaliMi() {
    if (PIKSEL_KIPI === 'kapali') return true;
    if (PIKSEL_KIPI !== 'yalniz-giris') return false;
    var yol = String(location.pathname || '/').replace(/\/+$/, '') || '/';
    for (var i = 0; i < GIRIS_YOLLARI.length; i++) {
      if (GIRIS_YOLLARI[i] === yol) return false;
    }
    return true;
  }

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

  /* ——— 2b) META PİKSEL İSKELETİ + VARSAYILAN RET ———
     ⚠️⚠️ SIRA HAYATİ, GOOGLE'DAKİYLE AYNI SEBEP: `fbq('consent','revoke')`
        `fbq('init')`ten ÖNCE çalışmak zorunda. Sonra çalışırsa piksel init
        anında `_fbp` çerezini YAZAR ve ilk `PageView` gider; geri almak
        mümkün olmaz.
     ⚠️⚠️ META'NIN "REVOKE"U GOOGLE'IN "DENIED"INDEN DAHA SIKI VE BU FARK
        BİLEREK KORUNUYOR. Google Consent Mode rıza yokken ÇEREZSİZ sinyal
        göndermeye devam ediyor (advanced kip, kullanıcı kararı). Meta'nın
        böyle bir ara kipi yok: `revoke` durumunda piksel HİÇBİR olay
        göndermiyor, yalnız betik dosyası iniyor. Yani rıza vermeyen
        ziyaretçide Meta'ya giden tek şey `connect.facebook.net` isteğinin
        kendisi (IP + User-Agent + sayfa adresi taşır, dosyanın başındaki
        aktarım itirazı burada da geçerli).
     ⚠️ İSKELET RIZADAN BAĞIMSIZ KURULUYOR, betik yüklenmese bile: kuyruk
        (`fbq.queue`) burada oluşuyor ve `revoke` kuyruğun İLK elemanı olmak
        zorunda. Google tarafındaki `consent default` çağrısının hiç
        yüklenmeyen etiket için de yapılmasıyla aynı gerekçe.
     ⚠️ Bu blok Meta'nın verdiği kurulum betiğinin yükleyici satırı ÇIKARILMIŞ
        hâli. Yükleyici `pikseliYukle` içinde ve gecikmeli; ham bloğu buraya
        yapıştırma, ilk boyamanın ortasına 100+ KB düşürür. */
  if (!window.fbq) {
    var _fbq = function () {
      /* Meta'nın kendi kalıbı: `callMethod` varsa gerçek piksel yüklenmiştir,
         yoksa çağrı kuyruğa girer ve betik inince sırayla boşalır. */
      _fbq.callMethod
        ? _fbq.callMethod.apply(_fbq, arguments)
        : _fbq.queue.push(arguments);
    };
    _fbq.push = _fbq;
    _fbq.loaded = true;
    _fbq.version = '2.0';
    _fbq.queue = [];
    window.fbq = _fbq;
    window._fbq = _fbq;
  }
  /* ⚠️ KOŞULSUZ VE İLK: rıza kaydı okunmadan önce çalışıyor ki kuyruğun başında
     dursun. Kayıtlı rızası olan ziyaretçide `rizayiUygula` bunu birkaç satır
     sonra `grant` ile geçersizleştiriyor, yani kayıp yok. */
  window.fbq('consent', 'revoke');

  /* ——— REKLAM TIKLAMA KİMLİĞİ (`fbclid`) ———
     ⚠️⚠️ NEDEN VAR: ÖLÇÜLEBİLİR VE SESSİZ BİR ATIF KAYBI.
        Meta reklamına tıklayan ziyaretçi adrese `?fbclid=...` ile geliyor ve
        piksel normalde o kimlikten `_fbc` çerezini yazıyor. Ama rıza gelene
        kadar piksel HİÇBİR ŞEY yazmıyor (`consent revoke`, Meta'da çerezsiz
        ara kip yok). Ziyaretçi bandı cevaplamadan başka bir sayfaya geçip
        rızayı ORADA verirse adres artık `fbclid` taşımıyor: piksel `_fbc`yi
        kuramıyor ve tıklama kimliği KALICI OLARAK kayboluyor.
        Bedeli: `_fbc` reklam atfının en güçlü sinyali ve kaybı iki kanalı
        birden vuruyor (sunucu tarafı da çerezi istekten okuyor). Üstelik
        kayıp görünmüyor; dönüşüm yine sayılıyor, yalnız hangi reklamdan
        geldiği bilinmiyor.
        ⚠️ Sunucudaki `fbclidDenFbc` yedeği BURAYA YETMİYOR: o yedek isteğin
           kendi adresindeki `fbclid`e bakıyor, oysa form ve kayıt çağrıları
           `/api/*` adreslerine gidiyor ve reklam parametresini taşımıyor.

     ⚠️⚠️ BELLEKTE TUTULUYOR, DEPOLAMADA DEĞİL, VE BU AYRIM RIZA MESELESİ.
        Kimliği `sessionStorage`a yazmak sorunu tam çözerdi (tam sayfa
        yenilemesinde de yaşardı) ama rıza ÖNCESİ cihaza yazmak olurdu ve bu
        dosyanın tüm duruşu onun tersi. Değişken yalnız sayfanın ömrü boyunca
        yaşıyor: hiçbir şey cihaza yazılmıyor, hiçbir ağ isteği açılmıyor.
     ⚠️ KAPSAM SINIRI, AÇIKÇA: Next istemci-tarafı gezinmelerinde değişken
        yaşıyor (dosya `beforeInteractive` ile bir kez koşuyor), TAM SAYFA
        yenilemesinde ölüyor. Kısmi kapsam, hiç kapsamamaktan iyi. */
  var _tiklamaKimligi = (function () {
    try {
      var m = String(location.search || '').match(/[?&]fbclid=([^&#]+)/);
      if (!m) return null;
      var ham = decodeURIComponent(m[1]);
      /* ⚠️⚠️ BİÇİM DOĞRULAMASI GÜVENLİK MESELESİ, temizlik değil. Bu değer
         `document.cookie`ye yazılıyor ve adresten geliyor, yani saldırganın
         denetiminde. İçinde `;` geçen bir değer çerez ÖZNİTELİĞİ enjekte eder
         (`; domain=`, `; path=`). Aynı desen `metaCapi.fbclidDenFbc` içinde de
         var; ikisi ayrışmasın. */
      return /^[\w.-]{1,255}$/.test(ham) ? ham : null;
    } catch (e) { return null; }
  })();
  var _tiklamaAni = Date.now();

  /**
   * Rıza verildiğinde `_fbc` çerezini kurar.
   *
   * ⚠️ YALNIZ RIZADAN SONRA ÇAĞRILIYOR (`rizayiUygula`). Rıza öncesi çağrılırsa
   *    tam olarak kaçındığımız şey olur: rızasız çerez.
   * ⚠️ BİÇİM META'NIN TANIMI: `fb.<altAlanIndeksi>.<zamanMs>.<fbclid>`.
   *    İndeks 1 = çerez ikinci seviye alan adında (`okamihub.com`); pikselin
   *    kendisi de aynı indeksle yazıyor. Biçim yanlış olursa Meta alanı yok
   *    sayıyor, yani en kötü durum BUGÜNKÜ durum (kayıp), daha kötüsü değil.
   * ⚠️ AYNI TIKLAMA İKİ KEZ YAZILMIYOR ama YENİ tıklama eskisini EZİYOR:
   *    pikselin kendi davranışı da bu ("en son tıklama kazanır"). Ziyaretçi
   *    ikinci bir reklama tıklayıp geldiğinde atıf yeni kampanyaya gitmeli.
   * ⚠️ Piksel kapalı olan yüzeylerde (panel) yazılmıyor: orada Meta'yı
   *    bilerek çalıştırmıyoruz, çerezini de yazmayalım.
   */
  function tiklamaCereziniYaz() {
    if (!_tiklamaKimligi || pikselKapaliMi()) return false;
    var m = document.cookie.match(/(?:^|;\s*)_fbc=([^;]*)/);
    if (m && m[1].indexOf(_tiklamaKimligi) > -1) return false;
    var guvenli = location.protocol === 'https:' ? '; secure' : '';
    document.cookie = '_fbc=fb.1.' + _tiklamaAni + '.' + _tiklamaKimligi +
      '; path=/; max-age=' + 90 * 86400 + '; samesite=lax' + guvenli;
    return true;
  }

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

  /* ——— META PİKSEL YÜKLEYİCİSİ ———
     ⚠️⚠️ AYRI ZAMANLAYICI YOK, BİLEREK. Google etiketinin gecikmesi 08-21'de
        ölçülmüş bir mobil skor kaybının karşılığıydı (bkz. `etiketiSirala`
        başındaki tablo: etiket engellenince skor 69 -> 83, LCP 6,8 -> 4,0 sn).
        Meta pikseli de üçüncü taraf betiği ve ÖLÇÜLDÜ (09-02, canlı uçtan):
        `fbevents.js` 411.990 bayt ham, tarayıcının indirdiği sıkıştırılmış hâli
        **107.908 bayt**. Kıyas için aynı ölçümde `gtag/js` 159.879 bayt, yani
        piksel Google etiketinin üçte ikisi kadar. Kendi zamanlayıcısını kurup
        ilk boyamaya salmak o kazancın önemli bölümünü geri verirdi. Bu yüzden
        `etiketiSimdiYukle` altında, AYNI üç emniyet supabını paylaşarak
        yükleniyor (boşta kalma / ilk etkileşim / sekmenin gizlenmesi).
     ⚠️ `init` ve `track` betik İNMEDEN çağrılıyor ve bu doğru: çağrılar
        `fbq.queue`ya giriyor, betik inince sırayla boşalıyor. Meta'nın kendi
        kurulum bloğu da tam olarak böyle yapıyor.
     ⚠️ `consent revoke` kuyrukta bunlardan ÖNCE duruyor (2b bloğu), yani rıza
        yoksa `PageView` kuyruktan çıksa bile ağa gitmiyor.
     ⚠️ `PageView`e `eventID` VERİLMİYOR, bilerek: sunucu ikizi yok, yani
        tekilleştirilecek bir şey yok. Çift sayımı `pikselYuklendi` bayrağı
        engelliyor. Sunucudan da PageView göndermeye başlarsan buraya kimlik
        eklemek ZORUNLU olur. */
  var pikselYuklendi = false;

  function pikseliYukle() {
    if (pikselYuklendi || !META_PIKSEL || pikselKapaliMi()) return;
    pikselYuklendi = true;
    var f = document.createElement('script');
    f.async = true;
    f.src = 'https://connect.facebook.net/en_US/fbevents.js';
    /* ⚠️ Ağ hatasında bayrak geri alınıyor (Google yükleyicisindeki `onerror`
       ile aynı gerekçe): aksi hâlde tek bir başarısız istek pikseli oturum
       boyunca kilitler ve ayarlardan tekrar açmak hiçbir şey yapmaz. */
    f.onerror = function () { pikselYuklendi = false; };
    document.head.appendChild(f);
    window.fbq('init', META_PIKSEL);
    window.fbq('track', 'PageView');
  }

  function etiketiSimdiYukle() {
    etiketiYukle([ADS_KIMLIK, GA_KIMLIK]);
    pikseliYukle();
  }

  /* ——— ADS "SAYFA GÖRÜNTÜLEME" DÖNÜŞÜMÜ (2026-10-10) ———
     ⚠️⚠️ `etiketiSimdiYukle`İN İÇİNE KOYULAMAZ, İKİ SEBEPLE:
       1. ÖZYİNELEME. `donusumGonder` kendi içinde `etiketiSimdiYukle()`
          çağırıyor (etiket sırada bekliyorsa öne almak için). İlk yazımımda
          dönüşüm yükleyicinin içindeydi ve ikisi birbirini sonsuz çağırdı;
          yığın taşması çerez betiğini HER SAYFADA komple öldürürdü.
       2. YALITILMIŞ KAPSAM. `test/etiket-gecikmesi.test.js` bu fonksiyonun
          KAYNAĞINI kesip ayrı bir kapsamda koşturuyor; oraya dış bağımlılık
          eklemek o nöbetçiyi ReferenceError ile düşürüyor (düşürdü de,
          sekiz iddia birden).
     Yükleyici YALNIZ yüklüyor; dönüşümü rızanın verildiği ya da kayıttan
     okunduğu iki yol çağırıyor. */
  var sayfaDonusumuGitti = false;

  function sayfaDonusumunuGonder() {
    if (sayfaDonusumuGitti) return;
    /* ⚠️ Rıza yoksa `donusumGonder` `false` dönüyor ve bayrak KALKMIYOR:
       ziyaretçi sonradan rıza verirse olay o zaman gidiyor. */
    sayfaDonusumuGitti = donusumGonder('sayfa');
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
      sayfaDonusumunuGonder();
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
    /* ⚠️ META AYNI ANAHTARA BAĞLI (09-02). Ayrı bir dördüncü kategori açılmadı;
       GA4'ün 08-15'te mevcut anahtara eklenmesiyle aynı gerekçe: kategori
       başlığı "Reklam, pazarlama ve ölçüm" ve hem bant hem ayar paneli metni
       Google ile Meta'yı ADIYLA sayıyor. Rıza toplulaştırılmış ama gizli değil,
       reddetmek hâlâ tek tık. Buraya dokunan, o iki metni ve üç yasal sayfayı
       da güncellemek zorunda; ayrışırlarsa yasal metin yalan olur.
       ⚠️ Meta'da 'grant' dışında ara değer YOK (Google'ın çerezsiz kipinin
          karşılığı yok): ya hepsi ya hiçbiri. */
    window.fbq('consent', 'grant');
    /* ⚠️ SIRA: `grant`tan SONRA, piksel yüklemesinden ÖNCE. Piksel inince
       `_fbc`yi hazır buluyor ve kendi kuramadığı tıklamayı kullanabiliyor.
       Gerekçenin tamamı `tiklamaCereziniYaz` başında. */
    tiklamaCereziniYaz();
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
    /* ⚠️ META ÇEREZLERİ DE LİSTEDE (09-02). `_fbp` (tarayıcı kimliği) ve `_fbc`
       (reklam tıklama kimliği) ikisi de 90 gün yaşıyor ve ikisi de BİRİNCİ
       TARAF çerezi, yani bizim alan adımıza yazılıyor. `_gcl_au` dersinin
       aynısı geçerli: piksel bir daha yüklenmese bile yazılmış çerez cihazda
       kalır ve "rıza geri alınabilir" iddiası yalan olur.
       ⚠️ `_fbc` reklamdan gelen ziyaretçide TIKLAMA KİMLİĞİNİ taşıyor; geri
          çekmede en kritik silinecek olan o. */
    var adlar = ['_gcl_au', '_gcl_aw', '_gcl_dc', '_gcl_gb', '_gcl_gf', '_gcl_ha',
      '_ga', '_ga_' + String(GA_KIMLIK).replace(/^G-/, ''), '_gid',
      '_fbp', '_fbc'];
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
    /* ⚠️⚠️ 2026-09-30: BANT SITENIN DILINE ALINDI ve KOMPAKTLASTIRILDI.
       Once kendi basina duran bir kutuydu: system-ui yazi tipi, 16px yaricap,
       #1c1c1f zemin, 760px genislik. Sayfa Geist/Space Grotesk'e ve 22px
       yaricapli `--color-panel` yuzeyine gecince bant tek yabanci oge kaldi.
       ⚠️ JETONLAR YEDEKLI (`var(--x, duz-deger)`): bu betik landing'den
          BAGIMSIZ calisabilmeli (panel ve odeme sayfasinda da yukleniyor);
          jeton yoksa eski duz degerlere duser.
       ⚠️ METIN KISALTILMADI. Kompaktlik yalniz punto, dolgu ve genislikten
          geliyor; KVKK'nin zorunlu unsurlarina dokunulmadi. */
    /* ⚠️⚠️ BANT ACIK ZEMINLI (2026-09-30 kullanici karari, referans gorsel).
       Koyu bir sayfada acik bir bant bilerek: riza istegi sayfanin bir parcasi
       gibi gorunmemeli, ayri bir sistem bildirimi gibi durmali.
       ⚠️ Jetonlara BAGLANMADI, duz deger yazildi: bu bant koyu sayfada da acik
          kalacak, yani `--color-panel` izlememeli. */
    '.okc{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;' +
    'max-width:620px;margin-inline:auto;background:#ffffff;color:#17171a;' +
    'border:1px solid rgba(0,0,0,.1);border-radius:16px;padding:16px 18px;' +
    'box-shadow:0 20px 50px rgba(0,0,0,.35);' +
    'font:14px/1.5 var(--font-sans,system-ui),-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.okc p{color:#4a4842;font-size:12.5px;line-height:1.5}' +
    '.okc h2{font-family:var(--font-head,inherit);font-size:15px;font-weight:600;' +
    'letter-spacing:-0.01em;margin-bottom:6px;display:flex;align-items:center;gap:8px;color:#17171a}' +
    '.okc-simge{flex:none;color:#bf4d24}' +
    '.okc a{color:#17171a;font-weight:600;text-decoration:underline;text-underline-offset:2px}' +
    /* ⚠️ ÜÇ BUTON EŞİT: aynı zemin, aynı çerçeve, aynı punto, aynı dolgu.
       Rehber EK-5 "reddet"i soluk/ikincil yapmayı koyu desen sayıyor ve
       Kurul 2023/1645 bunu ihlal olarak cezalandırdı. Bu kuralı bozma. */
    /* ⚠️⚠️ "KABUL" ILE "RET" BIREBIR AYNI KALIYOR: ayni zemin, ayni cerceve,
       ayni punto, ayni dolgu, ayni genislik. Rehber EK-5 "reddet"i soluk ya da
       ikincil yapmayi koyu desen sayiyor ve Kurul 2023/1645 bunu ihlal olarak
       cezalandirdi. BAGLAYICI OLAN BU CIFT; bunu bozma.
       ⚠️⚠️ REFERANS GORSELDE "Customise" CERCEVELIYDI, BIZDE DEGIL. Denendi
          ve `test/cerez-bandi-mobil.test.js` reddetti; o nobetci UC butonun
          da ayni sinifi tasimasini sart kosuyor ve gerekcesini kendisi
          yaziyor: "bandi kuculturken tek bir butonu farklilastirmak en kolay
          kisayol; kapali". Referans muhtemelen Turkiye disi bir kilavuza
          gore tasarlandi. Gorsel tercih icin uyum nobetcisi gevsetilmedi.
       ⚠️ SIRA DEGISMEDI: kabul, ret, ayarlar. */
    '.okc-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}' +
    '.okc-btn{flex:1 1 150px;appearance:none;cursor:pointer;font:inherit;font-weight:600;' +
    'font-size:13.5px;padding:10px 14px;border-radius:10px;border:1px solid #17171a;' +
    'background:#17171a;color:#ffffff;transition:background .18s,color .18s}' +
    '.okc-btn:hover{background:#303036}' +
    '.okc-btn:focus-visible{outline:2px solid #bf4d24;outline-offset:2px}' +
        /* ⚠️ `inset:0` + `margin:auto` AÇIKÇA YAZILDI. `<dialog>`ın tarayıcı
       varsayılanı zaten ortalıyor ama `max-width` geçersiz kılınınca ortalama
       bozuluyor ve panel sol üste yapışıyor (ölçüldü). İkisini birlikte tut. */
    '.okc-dlg{border:none;padding:0;background:transparent;inset:0;margin:auto;' +
    'max-width:620px;width:calc(100% - 32px)}' +
    '.okc-dlg::backdrop{background:rgba(0,0,0,.62)}' +
    '.okc-kart{background:var(--color-panel,#232327);color:#f2efe9;border:1px solid rgba(255,255,255,.12);' +
    'border-radius:22px;padding:20px;' +
    'font:14px/1.5 var(--font-sans,system-ui),-apple-system,"Segoe UI",Roboto,sans-serif;' +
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
      sayfaDonusumunuGonder();
    } else {
      reklamIzleriniSil();
      /* Etiket bu oturumda yüklendiyse bellekten kaldırılamaz; temiz durum için
         sayfa yenileniyor. Yüklenmediyse yenilemeye gerek yok.
         ⚠️ PİKSEL DE SAYILIYOR (09-02): `fbq('consent','revoke')` yeni olayları
            durduruyor ama inmiş betik bellekte kalıyor ve `_fbp`yi yeniden
            yazabiliyor. Yalnız `etiketYuklendi`ye bakılsaydı, Google etiketi
            hiç yüklenmemişken piksel yüklenmiş olan durumda sayfa
            yenilenmezdi. */
      if (etiketYuklendi || pikselYuklendi) location.reload();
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
    /* 2026-09-19: "YALNIZCA AÇIK RIZANIZLA" ARTIK İSTİSNASIZ DOĞRU.
       08-14 ile 09-19 arasında ödeme onay sayfası (`/tesekkur`) Google Ads
       etiketini rıza kapısı olmadan yüklüyordu ve bant bu istisnayı açıkça
       söylemek zorundaydı. O koşulsuz etiket kaldırıldı, istisna cümlesi de
       bu yüzden düştü.
        İstisnayı geri getiren bir değişiklik yaparsan cümleyi de geri koy;
          ikisi birlikte durmak zorunda, yoksa bandın kendisi yanlış beyan olur
          (08-08'de tam bu sınıftan bir yalan temizlenmişti).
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
      'verileri yurt dışına aktarılır. Rıza vermezseniz bu sağlayıcılara hiçbir istek ' +
      'gönderilmez. Tercihinizi sonradan değiştirebilirsiniz. ' +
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
        /* ⚠️⚠️ ALICILAR ADIYLA SAYILIYOR, "iş ortaklarımız" gibi muğlak bir
           ifadeyle değil: Çerez Rehberi md.5/ı alıcı grubunun belirtilmesini,
           md.5/g de muğlaklık yasağını istiyor. 08-15'te gizlilik metninde tam
           bu sınıftan bir eksik düzeltilmişti. Yeni bir alıcı eklenirse hem
           burası hem `/cerezler`, `/gizlilik`, `/kvkk` birlikte değişir ve
           `SURUM` yükselir. */
        '<p>Google Ads dönüşüm ölçümü ve yeniden pazarlama; Google Analytics 4 ile site ' +
        'kullanım ölçümü (hangi sayfaların görüntülendiği, ziyaretin nereden geldiği); ' +
        'Meta pikseli ve Dönüşüm API\'si ile Facebook ve Instagram reklamlarının ölçümü. ' +
        'Hangi reklamın kayıtla sonuçlandığını ve sitenin nasıl kullanıldığını ölçmemizi ' +
        'sağlar. Sağlayıcılar Google Ireland Limited, Google LLC ve Meta Platforms Ireland ' +
        'Limited olup veriler yurt dışına aktarılır.</p>' +
        /* ⚠️ META İÇİN SUNUCU KANALI DA VAR VE BU CÜMLE ONU ANLATIYOR. Tarayıcı
           pikseli engellense bile sunucumuz aynı olayı Meta'ya iletebiliyor;
           söylenmezse kullanıcı "reklam engelleyicim var, ölçülmüyorum"
           sanır ve metin eksik kalırdı. İkinci cümle uygulamanın birebir
           karşılığı: sunucu kanalı `metaCapi.rizaVarMi` ile bu anahtara bağlı. */
        '<p>Meta tarafında ölçüm iki kanaldan yapılır: tarayıcınızdaki piksel ve ' +
        'sunucumuzdan gönderilen olaylar (e-posta adresiniz gönderilmeden önce geri ' +
        'döndürülemez biçimde şifrelenir). Bu tercih kapalıysa iki kanal da çalışmaz.</p>' +
        /* 09-19: İSTİSNA CÜMLESİ KALDIRILDI, YERİNE KAPSAM CÜMLESİ GELDİ.
           Ödeme onay sayfası 08-14 ile 09-19 arasında Google etiketini rıza
           kapısı olmadan yüklüyordu ve burada bu açıkça yazılmak zorundaydı.
           O koşulsuz etiket kaldırıldı; artık ödeme onay sayfası da bu
           tercihe tabi. Aşağıdaki cümle uygulamanın birebir karşılığı:
           tercih kapalıyken hiçbir sayfada üçüncü taraf betiği yüklenmiyor,
           yani sağlayıcıya tek bir istek bile gitmiyor.
            `/tesekkur`a yeniden koşulsuz etiket koyarsan bu cümleyi de geri
              al; metin uygulamadan GENİŞ kalırsa yanlış beyan olur. */
        '<p>Bu tercih ödeme onay sayfası dâhil sitenin tamamında geçerlidir: kapalıyken ' +
        'Google ve Meta betikleri hiç yüklenmez, bu sağlayıcılara hiçbir istek gitmez ve ' +
        'cihazınıza reklam çerezi yazılmaz.</p>' +
        '<p class="okc-sure">Birinci ve üçüncü taraf. _gcl_au 90 gün, _fbp ve _fbc 90 gün, ' +
        'test_cookie oturum süresince.</p></div>' +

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
    var yuk = { send_to: hedef };
    /* ⚠️ Tutar YALNIZ değer taşıyan dönüşümlerde. Gerekçe `ADS_DEGERSIZ`te. */
    if (!ADS_DEGERSIZ[ad]) {
      yuk.value = (typeof s.deger === 'number' && isFinite(s.deger) && s.deger > 0) ? s.deger : 1.0;
      yuk.currency = s.paraBirimi || ADS_PARA_BIRIMI;
    }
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

  /* ——— 4b) META OLAYI ———
     ⚠️⚠️ HANGİ OLAY HANGİ KANALDAN GİDİYOR (tam tablo, tek yer burası):

       PageView              tarayıcı  · sunucu YOK  · tekilleştirme gereksiz
       Lead                  tarayıcı  · sunucu VAR  · `event_id` ZORUNLU
       CompleteRegistration  tarayıcı YOK · sunucu VAR
       InitiateCheckout      tarayıcı YOK · sunucu VAR
       Purchase              tarayıcı YOK · sunucu VAR

     ⚠️⚠️ ÇOĞU OLAYIN TARAYICI KANALI BİLEREK YOK. Sezgi "iki kanal her zaman
        daha iyi" der, burada değil: sunucu kanalı `_fbp` ve `_fbc` çerezlerini
        ZATEN istekten okuyor (ikisi de birinci taraf, bizim alan adımızda), IP
        ve User-Agent'ı da alıyor, üstüne tarayıcının BİLMEDİĞİ hash'lenmiş
        e-postayı ekliyor. Yani eşleştirme kalitesi eşit ya da daha iyi.
        Karşılığında iki kanalın asıl riski (kimlikler ayrışırsa HER DÖNÜŞÜM
        İKİ KEZ sayılır ve teklif optimizasyonu bozulur) tamamen ortadan
        kalkıyor.
     ⚠️ `Purchase` İÇİN AYRICA ZORUNLU: ödeme onay sayfası (`/tesekkur`) bu
        dosyayı BİLEREK hiç yüklemiyor (gerekçe `public/tesekkur.html` başında),
        yani orada çağrılabilecek bir piksel zaten yok. Satın alma sinyali
        `POST /api/v1/billing/tesekkur/dogrula` içinden gidiyor; o uç ödemeyi
        zaten atomik olarak doğruluyor ve tutarı sunucudan biliyor.
     ⚠️ `Lead` İSTİSNA ÇÜNKÜ ANA DÖNÜŞÜM: iletişim formu bu üründe huninin
        tepesi ve iOS'ta piksel olayının kaybolma oranı en yüksek yer. İki
        kanal orada gerçekten kazandırıyor, bedeli de `event_id` sözleşmesini
        doğru kurmak.

     ⚠️ RIZA KAPISI BURADA, ÇAĞIRANDA DEĞİL (`donusumGonder` ile aynı gerekçe).
     ⚠️ `fbq` rıza olmasa da tanımlı (kuyruk), yani "fbq var" kontrolü rıza
        kontrolünün YERİNE GEÇMEZ.

     @param ad META_OLAYLARI anahtarı
     @param secenekler { deger, paraBirimi, olayKimligi, icerikAdi }
     @returns true = olay gönderildi */
  var META_OLAYLARI = {
    ilgi: 'Lead',
    kayit: 'CompleteRegistration',
    odemeBasladi: 'InitiateCheckout',
    abonelik: 'Purchase'
  };

  function metaOlayGonder(ad, secenekler) {
    var olay = META_OLAYLARI[ad];
    if (!olay || !META_PIKSEL) return false;
    var k = kararOku();
    if (!k || !k.reklam) return false;
    if (typeof window.fbq !== 'function') return false;

    var o = secenekler || {};
    var veri = {};
    if (typeof o.deger === 'number' && isFinite(o.deger) && o.deger > 0) {
      veri.value = o.deger;
      /* ⚠️ `currency` DEĞERSİZ GÖNDERİLMİYOR: Meta `value` olmadan gelen
         `currency`yi yok sayıyor ama Events Manager'da "eksik parametre"
         uyarısı basıyor ve o uyarı gerçek sorunları gizliyor. */
      veri.currency = o.paraBirimi || ADS_PARA_BIRIMI;
    }
    if (o.icerikAdi) veri.content_name = String(o.icerikAdi);

    /* Piksel hâlâ sıradaysa onu bekletme (Google tarafındaki aynı gerekçe:
       dönüşüm bu ürünün en pahalı sinyali, ziyaretçi sayfadan çıkabilir). */
    pikseliYukle();

    /* ⚠️⚠️ ÜÇÜNCÜ ARGÜMAN `{}` ATLANAMAZ. `fbq('track', ad, eventID)` yazarsan
       Meta ikinci parametreyi ÖZEL VERİ sanır ve `eventID` sessizce kaybolur;
       tekilleştirme çalışmaz, dönüşüm iki kez sayılır. İmza dört parçalı:
       track, olay adı, özel veri, seçenekler. */
    if (o.olayKimligi) window.fbq('track', olay, veri, { eventID: String(o.olayKimligi) });
    else window.fbq('track', olay, veri);
    return true;
  }

  /* Tekilleştirme kimliği üretir. Tarayıcı ile sunucunun AYNI dizgeyi
     kullanması şart olduğu için çağıran bunu üretip sunucuya taşımak zorunda
     (iletişim formunda gövdedeki `olayKimligi` alanı).
     ⚠️ `randomUUID` yalnız güvenli bağlamda (https / localhost) tanımlı;
        yedek yol zaman + rastgele, çakışma olasılığı pratikte sıfır. */
  function olayKimligiUret() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (e) {}
    return 'ok-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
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
    donusum: donusumGonder,
    /* Meta olayı (Google'ınkinden AYRI tutuldu: iki platformun olay adları,
       tekilleştirme kuralları ve rıza semantiği farklı; tek çağrıda birleştirmek
       birinin kuralını diğerine sessizce dayatırdı). */
    metaOlay: metaOlayGonder,
    /* Sunucuyla paylaşılacak tekilleştirme kimliği (bkz. metaOlayGonder notu). */
    olayKimligi: olayKimligiUret
  };

  /* ——— 6) BAŞLANGIÇ ——— */
  function basla() {
    /* ——— ETİKET YALNIZ AÇIK RIZADAN SONRA YÜKLENİR ("basic" kip, 09-19) ———
        BU KARAR 08-15'İN TERSİNE DÖNÜŞ. Arada etiket rızadan BAĞIMSIZ her
          sayfada yükleniyordu ("advanced" kip): `consent default` dört sinyalde
          de `denied` olduğu için çerez yazılmıyordu, ama etiketin kendisi
          googletagmanager.com'a bir istek atıyordu ve o istek tek başına IP,
          User-Agent ve tam sayfa adresi taşıyor. Yani ziyaretçi hiçbir şeye
          dokunmadan kişisel verisi yurt dışına aktarılmış oluyordu.
       NEDEN GERİ ALINDI: bu, rızaya tabi bir işlemeyi rızadan önce yapmak
          demek. KVKK Çerez Rehberi (Yayın No: 69, Temmuz 2025) rıza gerektiren
          çerezin YERLEŞTİRİLMEDEN ÖNCE rıza alınmasını istiyor ve "siteye
          girmiş olmak rıza sayılmaz" diyor (s.28-29). Kurul'un 08/08/2024
          tarihli 2024/1361 sayılı kararı da "kesinlikle gerekli olmayan"
          çerezler vasıtasıyla yapılan işlemenin geçerli açık rıza olmadan
          Kanun'un 5'inci maddesindeki hiçbir şarta dayanmadığını söylüyor.
          Sitenin kendi reklam ve analitik ölçümü "kesinlikle gerekli" değil.
        SONRADAN KAPATMAK İHLALİ GERİ ALMAZ. Ayar panelindeki anahtar
          kapatıldığında aktarım duruyor, ama rıza alınmadan önce gönderilmiş
          istek çoktan gitmiş oluyor. Kapı bu yüzden yüklemenin KENDİSİNDE.
       BEDELİ, AÇIKÇA: rıza vermeyen ziyaretçi hiçbir şekilde ölçülmüyor. GA4
          paneli yalnız rıza verenleri gösterir ve Google'ın etiket doğrulaması
          rıza verilmeden etiketi bulamaz. Bu kabul edilen bir bedel.
        YASAL METİNLER BUNA GÖRE GERİ ALINDI: `/cerezler`, `/gizlilik` ve
          `/kvkk` artık yeniden "rıza vermezseniz Google'a ve Meta'ya hiçbir
          istek gönderilmez" diyor. Kipi tekrar oynatırsan üç metni de oynat,
          ayrışırlarsa yayınlanmış metin yalan olur.
        `BANT_KAPALI` (yani `/odeme`) DAHİL: orada bant gösterilmiyor, yani
          ziyaretçi rızasını landing'de vermediyse o sayfada etiket de yok.
        `/tesekkur` ARTIK İSTİSNA DEĞİL (09-19): o sayfa kendi gtag betiğini
          head'de koşulsuz yüklüyordu, aynı gerekçeyle rıza kapısının arkasına
          alındı. Orayı değiştirirken burayı da oku. */
    var k = kararOku();
    if (k) {
      rizayiUygula(k.reklam);
      /* Etiket YALNIZ rıza varsa sıraya giriyor. `etiketiSirala` yüklemeyi
         ilk boyamadan sonraya atıyor (gerekçesi ve ölçümü o fonksiyonun
         başında); rıza kapısı ile zamanlama ayrı iki konu, ikisi de duruyor. */
      if (k.reklam) etiketiSirala();
      return;
    }
    /* Karar YOKSA: varsayılan `denied` yürürlükte kalır ve HİÇBİR üçüncü taraf
       betiği yüklenmez. Sessizce "kabul" saymak KVKK Rehberi'ne aykırı olurdu
       (s.28-29); bandı göstermek de bant kapalı kipte bilerek atlanıyor. */
    if (!BANT_KAPALI) bandiGoster();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', basla);
  } else {
    basla();
  }
})();
