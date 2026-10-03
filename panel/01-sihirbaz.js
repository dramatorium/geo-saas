/* ═══════════ PANEL KAYNAĞI · PARÇA 1/9 · SİHİRBAZ ═══════════
   Kurulum sihirbazı: adım içerikleri, URL doğrulama, rakip keşfi, gönderim ve durum yoklaması.

   ⚠️⚠️ BU DOSYA TEK BAŞINA SERVİS EDİLMİYOR. `panel/` altındaki dokuz parça
      sunucu açılışında SIRAYLA birleştirilip tek adresten veriliyor:
      `/app.js`. Birleştirme `server.js` -> `PANEL_PARCALARI` listesinde.
      Tarayıcıya giden dosya bölünmeden önceki `public/app.js` ile birebir
      aynı; bölme yalnız KAYNAĞI okunur kılmak için.

   ⚠️⚠️ SIRA ANLAMLI, DOSYA ADINDAKİ NUMARA SÜS DEĞİL. Parçalar tek bir küresel
      kapsamı paylaşıyor (import/export YOK) ve dosyanın en sonundaki açılış
      bloğu (`route()`, `sadeDogrulamaKur()`) her şeyin tanımlı olmasına
      güveniyor. Yeni parça eklersen numarayı ve `server.js` listesini
      birlikte güncelle; nöbetçi test ikisinin eşleştiğini kolluyor.

   ⚠️ KLASÖR `public/` ALTINDA DEĞİL, BİLEREK: `express.static` orayı olduğu
      gibi yayınlıyor; parçalar public'te olsaydı aynı kaynak ikinci bir
      adresten de (robots'ta yasaklanmamış hâlde) okunabilirdi.
*/
/**
 * Ödeme özetindeki özellik listesi — PAKETİN GERÇEK LİMİTLERİNDEN türetiliyor.
 *
 * ⚠️⚠️ ESKİ HÂLİ SATIN ALMA ANINDA YANLIŞ VAAT VERİYORDU (08-20 bulgusu).
 *    Liste üç sabit satırdı ve yalnız `injector`a bakıyordu; sonuç, SEO
 *    Danışmanlığı paketini alan müşteriye kartını girmeden hemen önce iki
 *    olmayan şeyin söylenmesiydi:
 *      · "haftalık otomatik tarama, 6 AI motoru" → o pakette
 *        `otomatikAiTaramasi:false`. Nöbet koşuyor ama TEKNİK SEO taraması
 *        koşturuyor; AI ölçümü TALEP ÜZERİNE (ayda 2 manuel tarama).
 *      · "Öncesi ve sonrası ölçümü" → `boostRuns:0` + `injector:false`, yani
 *        yayınlanacak bir değişiklik yok, dolayısıyla öncesi/sonrası da yok.
 *    Bu deponun tekrar eden en pahalı hata sınıfı ("ölçülmemişi ölçülmüş gibi
 *    sunma") ve burada parayla birleşiyor: satış vaadi ile ürün ayrışıyor.
 *
 * ⚠️ MOTOR SAYISI ARTIK METİNDE SABİT DEĞİL. "6 AI motoru" katalogda hiçbir
 *    yerde yazmıyordu; `services/citation/engines/index.js` sekiz motor
 *    tanımlıyor ve kaçının ETKİN olduğu anahtarlara bağlı. Sayıyı ödeme
 *    ekranında iddia etmek, doğrulanamayan bir sayıyı satmaktı.
 *
 * ⚠️⚠️ BU FONKSİYON `panel/01-sihirbaz.js` İLE `public/odeme.js` ARASINDA İKİZ.
 *    Panel derlenmeden servis ediliyor, `/odeme` ise bağımsız bir sayfa; ortak
 *    modül import edilemiyor. `test/ikiz-senkronu.test.js` İKİZ 14 ikisini
 *    GERÇEK katalog üzerinde çalıştırıp çıktıları karşılaştırıyor. Burada
 *    değiştirirsen orada da değiştir.
 */
function paketOzellikleri(lim) {
  if (!lim) return [];
  const siklik = lim.taramaSikligi ? String(lim.taramaSikligi).toLocaleLowerCase('tr') : '';
  const sayi = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return [
    lim.injector ? 'Yapısal sinyaller sitene yayınlanır' : 'Genel SEO danışmanlığı',
    /* ⚠️ Nöbet AÇIKSA koşuyor ve koştuğu ŞEY pakete göre değişiyor: AI ölçümü
       kapalıysa nöbet teknik SEO taraması yapıyor. `scheduledScans` false ise
       (FREE) otonom döngü hiç yok, satır da yazılmıyor. */
    lim.scheduledScans === false ? ''
      : (lim.otomatikAiTaramasi
        ? (siklik ? siklik + ' otomatik AI taraması' : 'Otomatik AI taraması')
        : (siklik ? siklik + ' teknik SEO taraması' : '')),
    sayi(lim.manualScans) ? 'Ayda ' + sayi(lim.manualScans) + ' manuel AI taraması' : '',
    /* Öncesi/sonrası ancak bir değişiklik YAYINLANABİLİYORSA var. */
    (lim.injector && sayi(lim.boostRuns)) ? 'Öncesi ve sonrası ölçümü' : '',
  ].filter(Boolean);
}

function wizardStepContent() {
  if (onboardingWizard.step === 0) return accountStepContent();

  /* ——— ÖDEME ADIMI — HESAPTAN SONRA, SİTEDEN ÖNCE ———
     ⚠️⚠️ SIRA KULLANICI KARARI (08-10): fiyat kartından gelen müşteri önce
        hesabını açıyor, HEMEN ARDINDAN ödüyor, sonra site kurulumuna
        geçiyor. Ücretsiz kaydolan bu adımı hiç görmüyor.
     ⚠️⚠️ İYZİCO'YA GİDİP DÖNÜNCE SİHİRBAZ DURUMU KAYBOLUYOR — ve bu
        BİLEREK böyle bırakıldı. Ödeme başarılı olunca kullanıcı
        `BILLING_RESULT_URL` ile `/dashboard`a düşüyor; orada tenant'ı
        olmadığı için onboarding paneli zaten açılıyor ve kurulum Site
        adımından devam ediyor. Yani round-trip'i localStorage ile
        taşımaya gerek yok — hesap ve abonelik kalıcı, kaybolan tek şey
        henüz doldurulmamış form alanları.
        ⚠️ `BILLING_RESULT_URL`i değiştirirsen bu varsayım çöker; dönüşün
           panele düştüğünden emin ol.
     ⚠️ Bu adımda "İleri" YOK: ödeme atlanıp sonraki adıma geçilemiyor.
        ⚠️ VAZGEÇENİN ÇIKIŞI "Sonra ödeyeceğim" düğmesi (09-03'te eklendi;
           öncesinde yalnız paket satın alınamazken basılıyordu ve alınabilir
           durumda ekranın tek çıkışı üst çubuktaki logoydu).
        ⚠️ Üst çubuktaki logo da 09-03'ten beri `/dashboard`a DEĞİL ana sayfaya
           gidiyor (kullanıcı kararı; gerekçe `onbLogoAdresi` başında).
        ⚠️ ARTIK GÖRÜNÜR BİR ÇIKIŞ OLDUĞU İÇİN logo istenirse tıklanamaz
           yapılabilir; 09-03'te yapılamamasının tek sebebi başka çıkış
           olmamasıydı (kafes riski). Kaldırmadan önce bu düğmenin HER
           durumda basıldığından emin ol. */
  if (onboardingWizard.odemeBekliyor) {
    /* ═══════════ KART TİPİ: KREDİ (abonelik) / BANKA (tek çekim) ═══════════
       ⚠️⚠️ BU BİR AYAR DEĞİL, İKİ AYRI İYZİCO ÜRÜNÜ. Kartın tipini bizim
          kodumuz seçmiyor; hangi kartın kabul edildiğini kullanılan ürün
          belirliyor. Abonelik ürünü (`/v2/subscription/checkoutform`) yinelenen
          çekim yapıyor, yinelenen çekim saklanabilir kart istiyor ve banka
          kartı bunun için saklanamıyor. Banka kartını kabul eden yol tek çekim
          formu (`/payment/iyzipos/checkoutform`). Gerekçenin tamamı
          `config/plans.js` ve `services/payments/iyzicoClient.js` başlıklarında.
       ⚠️⚠️ SEÇİM ÜRÜNÜ DEĞİL PAKETİ DEĞİŞTİRİYOR. Sunucu ödeme ürününü
          KATALOGDAN belirliyor (`test/unit/odeme-uc-dagitimi.test.js`: "adres
          TİP BELİRLEMİYOR, katalog belirliyor"). Yani istemci bir bayrak
          göndermiyor, kardeş paketin kimliğini gönderiyor; ürün seçimi
          sunucuda kalıyor.
       ⚠️ Banka kartı seçilince giriş indirimi DÜŞÜYOR ve bu gizlenmiyor: o
          indirim aboneliğin ilk 3 ay kurgusuna bağlı (`recurrenceCount: 3`) ve
          tek çekimde karşılığı yok. Özet bugün ödenecek tutarı olduğu gibi
          yazıyor. */
    const abonelikPaketId = onboardingWizard.paket;
    const tekCekimId = `${abonelikPaketId}-tek-aylik`;
    const bul = (id) => (billingPaketleri || []).find((x) => x.id === id) || null;
    /* ⚠️ `available === false` = iyzico plan referansı tanımlı değil (abonelik
       modülü hesapta kapalıyken TÜM abonelik paketleri böyle geliyor). Paket
       katalogda hiç yoksa da ödeme başlatılamaz, o yüzden ikisi aynı kefede. */
    const alinir = (x) => Boolean(x) && x.available !== false;
    const abonelikAlinir = alinir(bul(abonelikPaketId));
    const tekCekimAlinir = alinir(bul(tekCekimId));
    /* ⚠️⚠️ SEÇİM KAPISI, ABONELİĞİN DURUMUNA BAKMIYOR (08-20 düzeltmesi).
       Eski kapı `alinabilir && tekCekimVar` idi ve `alinabilir` o an SEÇİLİ
       paketten geliyordu; varsayılan seçim abonelik olduğu için, abonelik
       kapalıyken kart tipi seçicisi de KAYBOLUYORDU. Yani banka kartı yolu tam
       olarak TEK ödeme yolu olduğu durumda görünmez oluyordu ve ekranda kalan
       tek şey "Online abonelik şu anda kapalı" cümlesiydi.
       ⚠️ Seçici yalnız GERÇEK bir seçim varken çiziliyor (ikisi de alınabilir);
          tek seçenek varken radyo göstermek, birini ölü düğme yapardı. */
    const secimSunulsun = abonelikAlinir && tekCekimAlinir;
    /* Abonelik kapalı ama tek çekim açıksa seçim kullanıcıya bırakılmıyor,
       çalışan yola geçiliyor; başlık ve özet zaten tek çekim diline dönüyor. */
    const bankaKarti = tekCekimAlinir && (onboardingWizard.kartTipi === 'banka' || !abonelikAlinir);
    const secilenId = bankaKarti ? tekCekimId : abonelikPaketId;
    const p = bul(secilenId);
    const alinabilir = alinir(p);
    /* ⚠️⚠️ ÖDEME KENDİ EKRANI, HİÇBİR ŞEY ÜSTE AÇILMIYOR (08-13, kullanici:
       "odeme ekrani olsun bir yerden cikmasin"). Ekranin iki fazi var ve
       IKISI DE AYNI YUZEYDE:
         faz 1 (fatura) : sol fatura alanlari + sag siparis ozeti
         faz 2 (kart)   : ayni ekran tek sutuna gecer, fatura formu kapanir,
                          iyzico kart formu YUVAYA gomulu cizilir
       Yani kullanici hep ayni sayfada kalir; overlay/modal yok.
       ⚠️ Faz gecisini `mountCheckoutForm` yapiyor (kartModunaGec).

       ⚠️⚠️ POPUP KIPI DENENDI VE GERI ALINDI. Yuva 08-13'te bir sure
          kaldirilmisti; yuva yoksa `mountCheckoutForm` "popup" kipine
          dusuyor ve iyzico KENDI tam ekran modalini aciyor, yani form
          "bir yerden cikiyor". Kullanici bunu istemedi. Yuvanin
          kaldirilma gerekcesi olan uc sorunun UCU DE baska turlu cozulu:
            · yeniden cizim formu siliyordu  -> `odemeKilidi` + render
              korumasi (#iyzipay-checkout-form varsa cizme) zaten var,
              ayrica mount aninda durum yoklamasi durduruluyor;
            · yuva bos kutu gibi duruyordu   -> `hidden`, yalnizca
              checkout basladiginda aciliyor;
            · hata gorunmuyordu              -> `odemeHatasiGoster` artik
              yuvaya bagli degil, ekrana yaziyor.
          Yani popup kipine donmek icin bir sebep KALMADI.

       ⚠️⚠️ BU YORUM BIR TEMPLATE LITERAL'IN ICINDE: TERS TIRNAK KULLANMA
          (backtick). Ilk ters tirnak dizeyi kapatir ve app.js'in TAMAMI
          ayristirilamaz hale gelir; 08-13'te tam olarak bu oldu. */
    const ozellikler = paketOzellikleri(p && p.limitler ? p.limitler : null);
    /* ⚠️ BAŞLIK SEÇİME BAĞLI. Banka kartı tek çekim, yani abonelik DEĞİL;
       "Aboneliğini başlat" demek müşteriye almadığı bir şeyi satmak olurdu
       (özet zaten "otomatik yenileme yok" diyor, başlık onunla çelişmemeli). */
    return `<div class="whead">
        <h1>${bankaKarti ? 'Paketini başlat' : 'Aboneliğini başlat'}</h1>
        <p>Hesabın hazır. Fatura bilgilerini gir, kart adımı bu ekranda açılacak.</p>
      </div>
      <div class="odeme-grid" id="odemeGrid">
        <div class="odeme-sol">
          <form id="billingProfileForm">
            ${faturaAlanlariSihirbaz()}
          </form>
          <!-- Kart formu BURAYA gömülüyor (iyzico "responsive" kip).
               Bos kaldiginda gorunmuyor: hidden, mount aninda aciliyor. -->
          <div id="iyzicoYuva" class="odeme-yuva" hidden></div>
          <!-- ⚠️⚠️ ODEME DUVARI (08-12, kullanici: "odeme yapilmadan hesap
               acilmasin"). Eskiden burada KOSULSUZ bir "Simdilik ucretsiz
               devam et" dugmesi vardi; ucretli paket secen kisi odemeyi
               atlayip kuruluma geciyordu.
               ⚠️ DUVAR KOSULLU, ve bu SART: paket satin alinamiyorken
                  (available:false, yani iyzico abonelik modulu kapaliyken)
                  atlama yolunu da kaldirirsak kayit olmus kullanici HICBIR
                  yere gidemez, panel tamamen kilitlenir. O durumda odeme
                  zaten teknik olarak mumkun degil, dolayisiyla cikis yolu
                  aciik kalir ve sebebi yazilir.
               ⚠️ Hesap her kosulda FREE aciliyor (authController), yani
                  atlayan kisi ucretli ozelliklere ZATEN erisemiyordu; bu
                  degisiklik akisi netlestiriyor, bir guvenlik acigini
                  kapatmiyor. -->
          /* ⚠️ SİHİRBAZDA PANEL EKRANI YOK, o yüzden burada data-screen değil
             dogrudan e-posta (09-03). Sihirbaz kabugu kendi yuzeyi; panelin
             ekran sistemi orada calismiyor ve /#iletisim de kullaniciyi
             pazarlama sayfasina atiyordu. */
          ${alinabilir ? '' : `<p class="oz-not" style="margin:0 0 10px">Online abonelik şu anda kapalı. Paketi başlatmak için <a href="mailto:info@okamihub.com">bizimle iletişime geçin</a>; bu arada ücretsiz kademeyle devam edebilirsiniz.</p>`}
          <!-- ⚠️ Devir uyarisi: iyzico'nun kart formu KENDI beyaz yuzeyini
               getiriyor ve onu markalayamayiz (bizim DOM'umuzda cizilse de
               destekledikleri bir arayuz degil). Yapabilecegimiz tek sey
               kullaniciyi hazirlamak; surpriz olmasin. Dugme metni de bunu
               soyluyor: "Odemeye gec" degil "Kart bilgilerine gec". -->
          <!-- ⚠️⚠️ SEÇİM ÖDEME EKRANINDA, LANDING'DE DEĞİL. Landing'de sormak
               kart tipini paket kararının içine karıştırırdı; oysa aynı paketi
               iki kartla da alabiliyorsun, değişen tek şey yenilemenin kimde
               olduğu. Kullanıcı kartını cüzdanından çıkarırken karar veriyor.
               ⚠️ Kardeş paket katalogda yoksa seçim HİÇ basılmıyor. -->
          ${secimSunulsun ? `
          <div class="kart-tipi" role="radiogroup" aria-label="Ödeme yöntemi">
            <label class="kt-sec${bankaKarti ? '' : ' is-secili'}">
              <input type="radio" name="kartTipi" value="kredi" ${bankaKarti ? '' : 'checked'}>
              <span class="kt-ad">Kredi kartı</span>
              <span class="kt-alt">Her ay otomatik yenilenir${p && p.indirimliTRY && Number(p.indirimliTRY) < Number(p.priceTRY) ? ', giriş indirimi geçerli' : ''}</span>
            </label>
            <label class="kt-sec${bankaKarti ? ' is-secili' : ''}">
              <input type="radio" name="kartTipi" value="banka" ${bankaKarti ? 'checked' : ''}>
              <span class="kt-ad">Banka kartı</span>
              <span class="kt-alt">Tek seferlik, 1 ay. Otomatik yenileme yok</span>
            </label>
          </div>
          <!-- ⚠️ Fark AÇIKÇA yazılıyor: banka kartı seçeneği giriş indirimini
               düşürüyor (indirim aboneliğin ilk 3 ay kurgusuna bağlı). Bunu
               gizleyip sepette sürpriz tutar göstermek olmazdı. -->
          ` : ''}
          ${alinabilir ? `<p class="oz-not oz-devir">Devam edince <b>iyzico'nun güvenli kart formu bu ekranda açılır</b>. Kart bilgilerin bize hiç ulaşmaz.</p>` : ''}
          <!-- ⚠️⚠️ ÇIKIŞ DÜĞMESİ ARTIK HER DURUMDA VAR (09-03 kullanıcı isteği:
               "ödeme ekranında geri dönme butonu ekle"). Eskiden YALNIZ paket
               satın alınamazken basılıyordu; paket alınabilirken bu ekranın tek
               çıkışı üst çubuktaki logoydu ve o da bir marka işareti, çıkış
               düğmesi değil. Kullanıcı vazgeçtiğinde ne yapacağını bulamıyordu.
               ⚠️⚠️ 08-14 KARARINI BOZMUYOR. O karar ("o kısmı kaldır komple")
                  DİĞER adımlardaki "Panele dön / Sonra tamamla" düğmeleri
                  içindi ve orada geçerli: o adımlarda zaten "Devam et" var,
                  yani ekran çıkışsız değil. Ödeme adımı tek istisna, çünkü
                  orada "İleri" de yok. Bu düğmeyi diğer adımlara YAYMA.
               ⚠️ ETİKET "Geri dön" DEĞİL, bilerek: odemeyiAtla sihirbazı
                  kapatmıyor, odemeBekliyor bayragini dusurup site kurulum
                  adimina geciriyor. Yani hareket ileri; "Geri don" yazsaydik
                  dugme yaptigi isi yanlis anlatirdi.
               ⚠️ BU YORUMDA TERS TIRNAK YOK ve olmayacak: blok bir sablon
                  dizesinin icinde, ters tirnak dizeyi erken kapatiyor. Ayni
                  tuzaga 09-03'te dusuldu, nobetci yakaladi.
               ⚠️ Paket satın ALINAMAZKEN etiket farklı kalıyor: orada mesele
                  vazgeçmek değil, ödemenin teknik olarak mümkün olmaması. -->
          <div class="wnav">
            <button type="button" id="odemeAtla" class="btn btn-ghost">${alinabilir ? 'Sonra ödeyeceğim' : 'Ücretsiz kademeyle devam et'}</button>
            <button type="button" data-checkout-package="${esc(secilenId)}" class="btn btn-ink"${alinabilir ? '' : ' disabled style="opacity:.55; cursor:not-allowed"'}>Kart bilgilerine geç</button>
          </div>
        </div>
        <aside class="odeme-ozet">
          <h4>Sipariş özeti</h4>
          ${p ? `
            <div class="oz-paket">
              <span class="oz-ad">${esc(p.name)}</span>
              <span class="oz-alt">${bankaKarti ? 'Otomatik yenilenmez' : 'Aylık abonelik'}</span>
            </div>
            ${ozellikler.length ? `<ul class="oz-ozellik">${ozellikler.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
            ${p.indirimliTRY && Number(p.indirimliTRY) < Number(p.priceTRY) ? `
              <div class="oz-satir"><span>Liste fiyatı</span><span class="oz-ustu-cizili">${tryPrice(p.priceTRY)}</span></div>
              <div class="oz-satir"><span>İlk ${p.indirimAySayisi} ay indirimi</span><span class="oz-indirim">−${tryPrice(p.priceTRY - p.indirimliTRY)}</span></div>
              <div class="oz-toplam"><span>Bugün ödenecek</span><strong>${tryPrice(p.indirimliTRY)}</strong></div>
              <p class="oz-not">${p.indirimAySayisi} ay boyunca ${tryPrice(p.indirimliTRY)}/ay, sonra ${tryPrice(p.priceTRY)}/ay.</p>
            ` : `
              <div class="oz-toplam"><span>Bugün ödenecek</span><strong>${tryPrice(p.priceTRY)}</strong></div>
              <p class="oz-not">${bankaKarti
                ? 'Tek seferlik tahsilat. Otomatik yenileme yok; süre bitince paketi yeniden başlatırsın.'
                : `Her ay ${tryPrice(p.priceTRY)} tahsil edilir.`}</p>
            `}
          ` : `<div class="oz-paket"><span class="oz-ad">${esc(onboardingWizard.paket)}</span></div>`}
          <p class="oz-not">
            Kart bilgilerin bize ulaşmaz; tahsilat iyzico üzerinden yapılır.
            <a href="/iade">İptal ve iade koşulları</a>
          </p>
        </aside>
      </div>`;
  }
  if (onboardingWizard.step === 1) {
    return `<div class="whead"><h1>Hoş geldiniz</h1><p>Başlamak için web sitenizin adresini girin; profilinizi sizin için çıkaralım.</p></div>
    <form id="wizardUrlForm">
      ${wizardField({ label: 'Web siteniz', name: 'url', type: 'url', value: onboardingWizard.url || onboardingWizard.normalizedUrl, placeholder: 'https://siteniz.com', required: true })}
      ${validationNote()}
      <!-- 08-14 KULLANICI KARARI: adimlarda "Panele don" / "Sonra tamamla"
           CIKIS DUGMESI YOK ("o kismi kaldir komple"). Bir sure basildi ve geri
           alindi; yerine geri yukleme daraltildi. Kullanicinin panele ulasma
           yolu artik dogrudan panel adresi: /dashboard sihirbazi GERI ACMIYOR,
           kayitli durum yalnizca /register yolunda geri yukleniyor (gerekcesi
           route icindeki geri yukleme notunda). Bu ikisi birlikte durmak
           zorunda: dugme yokken geri yukleme genis birakilirsa kullanici
           panele hic ulasamaz.
           UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
      <div class="wnav"><span class="sp">Adım ${onboardingWizard.signup ? 2 : 1} / ${WIZARD_STEPS.length + (onboardingWizard.signup ? 1 : 0)}</span><button class="btn btn-ink" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Doğrulanıyor…' : 'Devam et'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
    </form>`;
  }

  if (onboardingWizard.step === 2) {
    return `<div class="whead"><h1>Marka profilinizi inceleyin</h1><p>Web sitenize dayalı bir marka profili oluşturduk. İnceleyip düzenleyebilirsiniz.</p></div>
    <form id="wizardBusinessForm">
      <div class="onb-note">Bilgiler markanızı tam yansıtmıyorsa düzenleyin. Cloudflare gibi bot koruması erişimimizi kısıtlamış olabilir.</div>
      ${wizardField({ label: 'Marka adı', name: 'businessName', value: onboardingWizard.businessName, placeholder: 'Acme Diş Kliniği', required: true })}
      ${wizardSectorField()}
      ${wizardKonumField()}
      <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button class="btn btn-ink">Devam et <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
    </form>`;
  }

  if (onboardingWizard.step === 3) {
    /* ——— MANUEL ALAN ARTIK PLAN KAPALIYKEN DE BASILIYOR (08-14) ———
       ⚠️⚠️ Eski kural "plan kapalıysa alanı hiç basma" idi ve o gün DOĞRUYDU:
          FREE'nin hakkı 0'dı, girilen URL'ler sunucuda `slice(0, 0)` ile
          sessizce siliniyordu. Sunucu değişti (FREE 1 rakip takip ediyor,
          yalnız KEŞİF ücretli); aynı kural bugün kullanıcının hakkını
          elinden alıyor. Alan artık HAK BİTİNCE kapanıyor, plan yüzünden
          değil.
       ⚠️ Hak bilinmiyorsa (yanıt alan taşımadı) alan AÇIK kalıyor: bilmediğimiz
          için kapatmak, olmayan bir sınırı ilan etmek olurdu. Fazlası girilirse
          sunucu keser ve kesileni yanıtta söyler (`competitorLimit.detail`),
          panel de o cümleyi basar. */
    const rakipHak = rakipHakkiSayisi();
    const alanAcik = !rakipHakkiDoldu();
    /* ⚠️⚠️ SAYAÇ VE FORM YENİDEN ÇİZİMLE DEĞİL, YERİNDE GÜNCELLENİYOR
       (`rakipSayaciniTazele`). Kutucuk işaretlemesi sihirbazı yeniden
       çizmiyor (bilerek: yeniden çizim odağı kaybediyor, klavye kullanıcısı
       her tıkta listenin başına düşerdi). O yüzden sayaç bir kimlik taşıyor
       ve form hak dolunca SİLİNMİYOR, yalnız gizleniyor: silinseydi kullanıcı
       bir rakibin işaretini kaldırdığında geri gelmezdi. */
    const sayacMetni = rakipHak === null || rakipHak === 0
      ? ''
      : `<div class="onb-note" id="rakipSayaci" style="margin-top:10px">${rakipSayacMetni()}</div>`;
    return `<div class="whead"><h1>Rakiplerinizi inceleyin</h1><p>${onboardingWizard.rakipKapali ? 'Rakipleri sizin yerinize bulmamız ücretli paketlerde; adreslerini kendiniz yazabilirsiniz.' : 'Bu rakipler pazar konumunuzu analiz etmemize yardımcı olur. İnceleyip düzenleyebilirsiniz.'}</p></div>
    ${competitorRows()}
    ${sayacMetni}
    ${rakipHak === 0 ? '' : `<form id="manualCompetitorForm" class="addrow"${alanAcik ? '' : ' style="display:none"'}>
      <!-- POSTEL: type="url" DEGIL. Tarayici semasiz girdiyi reddediyor ve
           "rakip-site.com" yazan kisi neden eklenmedigini anlamiyor.
           Sema gonderimde normalizeWizardUrl ile tamamlaniyor. -->
      <input name="url" type="text" inputmode="url" placeholder="rakip-site.com" class="input">
      <button class="btn btn-ghost">Ekle</button>
    </form>`}
    <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button type="button" id="wizardCompetitorNext" class="btn btn-ink">Devam et <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`;
  }

  if (onboardingWizard.step === 4) {
    return `<div class="whead"><h1>Kurulumu tamamlayın</h1><p>Sitenizi nasıl bağlayacağınızı seçin ve ilk taramayı başlatın.</p></div>
    <div id="installMethodChoices">
      ${Object.entries(INSTALL_METHODS).map(([key, label]) => {
        const active = onboardingWizard.installMethod === key;
        const desc = key === 'wordpress' ? 'Eklenti ile bağlanır' : key === 'cloudflare' ? 'Worker üzerinden bağlanır' : 'API çıktıları manuel alınır';
        return `<button type="button" data-install-method="${key}" class="opt" style="width:100%;text-align:left;font-family:inherit;${active ? 'border-color:var(--accent);background:var(--accent-soft);' : ''}"><span class="ot">${esc(label)}<span class="od">${desc}</span></span></button>`;
      }).join('')}
    </div>
    <div style="margin-top:18px;">
      <div class="sumrow"><span class="k">Site</span><span class="v">${esc(domainLabel(onboardingWizard.normalizedUrl || onboardingWizard.url))}</span></div>
      <div class="sumrow"><span class="k">Marka</span><span class="v">${esc(onboardingWizard.businessName) || '—'}</span></div>
      <div class="sumrow"><span class="k">Sektör · kapsam</span><span class="v">${esc([onboardingWizard.sector, onboardingWizard.city].filter(Boolean).join(' · ')) || '—'}</span></div>
      ${/* ⚠️ ÖZET ARTIK SEÇİLENİ SAYIYOR. "otomatik keşif kapalı" yazıyordu ve
            elle rakip giren ücretsiz kullanıcıya girdiği rakip HİÇ görünmüyordu
            (adım kapalı sanılıyordu, bkz. competitorRows notu). Hak biliniyorsa
            "1 / 1" biçiminde, bilinmiyorsa yalnız sayı. */''}
      <div class="sumrow"><span class="k">Rakip</span><span class="v">${rakipHakkiSayisi() === null ? `${selectedCompetitors().length || 0} seçili` : `${selectedCompetitors().length || 0} / ${rakipHakkiSayisi()} seçili`}</span></div>
    </div>
    <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button type="button" id="wizardSubmit" class="btn btn-accent" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Başlatılıyor…' : 'İlk taramayı başlat'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></button></div>`;
  }

  // Adım 5 — gerçek onboarding/tarama durumu (poll ile güncellenir); prototip tarama→bitti görünümü
  const status = onboardingWizard.status;
  const scanState = status?.scan?.state;
  /* ⚠️⚠️ `status.onboarding.state` DİYE BİR ALAN YOK, `status` VAR. Eski kod
     `onboarding.state` okuyordu ve HER ZAMAN `undefined` dönüyordu; sonucu
     aşağıdaki `stage` hep 0 kalıyor, yani ilerleme listesi iş bitmiş olsa
     bile sonsuza kadar "Site içeriği taranıyor"da duruyordu (08-13, kullanıcı
     "burada takılıp kaldı" diye bildirdi; sunucuda onboarding COMPLETED,
     ilk tarama ACTIVE idi, yani takılan tek şey EKRANDI).
     ⚠️ `scan.state` GERÇEKTEN var (`scanState()` üretiyor), `onboarding` ve
        `firstScan` ise ham Prisma durumunu (`PENDING/ACTIVE/COMPLETED/...`)
        taşıyor. İkisini karıştırma; sözleşme `tenantController.getOnboardingStatus`. */
  const onbStatus = status?.onboarding?.status;
  const ilkTaramaStatus = status?.firstScan?.status;
  if (scanState === 'completed') {
    const score = status?.latestMetric ? pct(status.latestMetric.score) : '—';

    return `<div class="done">
      <span class="badge ok"><span style="width:6px;height:6px;border-radius:50%;background:var(--pos);display:inline-block"></span> Tarama tamamlandı</span>
      <div class="bigscore">${score}</div>
      <h1 style="margin:0 0 6px;font-size:20px;letter-spacing:-.02em;color:var(--ink);">Panelin hazır 🎉</h1>
      <p style="color:var(--sub);margin:0 0 22px;font-size:14px;">İlk görünürlük skorun <b style="color:var(--ink);">${score}</b>. Şimdi yapısal sinyalleri yayınlayıp yükseltebilirsin.</p>
      ${status?.tenant ? `<a class="btn btn-ink" href="/tenant/${status.tenant.id}" style="text-decoration:none;">${esc(domainLabel(onboardingWizard.normalizedUrl || onboardingWizard.url))} paneline git <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` : ''}
      <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeni site ekle</button></div>
    </div>`;
  }
  if (scanState === 'failed' || onbStatus === 'FAILED' || onbStatus === 'PAUSED') {
    return `<div class="scan">
      <h1>Tarama tamamlanamadı</h1>
      <p>${esc(status?.onboarding?.label || status?.scan?.label || 'Bir hata oluştu.')}</p>
      ${status?.onboarding?.errorLog ? `<div class="onb-note" style="margin-top:14px;text-align:left;white-space:pre-wrap;">${esc(status.onboarding.errorLog)}</div>` : ''}
      <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeniden dene</button></div>
    </div>`;
  }
  /* İlerleme dört satırın hangisinde olduğumuzu GERÇEK iş durumundan türetiyor:
       0 site içeriği   → onboarding henüz bitmedi (scrape + profil çıkarımı orada)
       1 sorgular       → onboarding bitti, ilk tarama daha kuyrukta
       2 motorlar       → ilk tarama çalışıyor (asıl uzun adım, dakikalar sürer)
       3 skor           → tarama bitti, metrik yazılıyor
     ⚠️ Metrik gelince `scanState === 'completed'` yukarıda devreye girip
        "tamamlandı" ekranını çiziyor, buraya hiç düşmüyor. */
  const stage = ilkTaramaStatus === 'COMPLETED' ? 3
    : (ilkTaramaStatus === 'ACTIVE' ? 2
      : (onbStatus === 'COMPLETED' ? 1 : 0));
  const stages = ['Site içeriği taranıyor', 'Türkçe sorgular üretiliyor', 'AI motorlarında anılma aranıyor', 'Görünürlük skoru hesaplanıyor'];
  return `<div class="scan">
    <div class="halka"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="42" fill="none" stroke="var(--hair)" stroke-width="9"/><circle cx="48" cy="48" r="42" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="264" stroke-dashoffset="${(264 * (1 - (stage + 1) / 4)).toFixed(0)}" style="transition:stroke-dashoffset .4s linear"/></svg><div class="rv"><span class="spin"></span></div></div>
    <h1>Görünürlüğün ölçülüyor…</h1>
    <p>Bu birkaç dakika sürebilir, sayfada kalman gerekmez.</p>
    <div class="slog">
      ${stages.map((s, i) => `<div class="si ${i < stage ? 'ok' : (i === stage ? 'on' : '')}"><span class="ic">${i < stage ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>' : (i === stage ? '<span class="spin"></span>' : '')}</span> ${esc(s)}</div>`).join('')}
    </div>
    <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeni site ekle</button></div>
  </div>`;
}

/* ⚠️⚠️ GÖMÜLÜ CHECKOUT FORMU VARKEN YENİDEN ÇİZME (08-12).
   Kullanıcı "checkout formu açılıyor sonra kayboluyor" diye bildirdi ve
   sebebi tam olarak aşağıdaki `innerHTML` ataması: iyzico formu `#iyzicoYuva`
   içine gömülüyor, o da bu kabın İÇİNDE. Sihirbazı yeniden çizen HER çağrı
   (20'den fazla var: durum yoklaması, paket kataloğu yüklenmesi, adım
   geçişleri) formu sessizce siliyordu. Kullanıcı kart bilgilerini girerken
   ekranın boşalması demek.
   ⚠️ `zorla` KAPISI ŞART: ödemeden vazgeçen kullanıcı (`odemeyiAtla`)
      sihirbazı gerçekten yeniden çizmek zorunda, yoksa ekran donuk kalır.
      Yalnız o yol true geçiyor.
   ⚠️ Formu silmek `window.iyziInit`i SIFIRLAMIYOR; bu yüzden silinen bir
      formdan sonra ikinci deneme sayfayı yeniliyor (bkz. `mountCheckoutForm`).
      Yani bu koruma olmadan kullanıcı hem formu kaybediyor hem de yeniden
      denediğinde sayfa yenileniyordu. */
function renderOnboardingWizard(zorla = false) {
  const el = $('#onboardingWizard');
  if (!el) return;
  /* ⚠️ KAYIT BURADA, tek tek adım geçişlerinde DEĞİL: durumu değiştiren her yol
     (adım ilerletme, URL doğrulama, rakip keşfi, kurulum yöntemi seçimi, ödeme
     atlama) sonunda bu fonksiyona uğruyor. Tek huni olduğu için yeni bir adım
     eklendiğinde kaydı yazmayı unutmak mümkün değil. Erken dönüş kapısının
     ÜSTÜNDE: çizim atlansa bile durum yazılmalı. */
  sihirbazDurumunuYaz();
  /* Adres düzeltmesi de aynı huniden geçiyor (08-15). Sihirbazın üç girişi var
     (kayıt, panelden yeni site, ödeme dönüşü) ve hepsi buraya uğruyor; girişlerin
     her birine tek tek koysaydık yeni bir giriş eklendiğinde unutulurdu. */
  sihirbazAdresiniKoru();
  /* ⚠️⚠️ İKİ AYRI KOŞUL, İKİSİ DE GEREKLİ (08-12, kullanıcı: "checkout
     sayfası sabit kalsın"):
       · `odemeKilidi` → "Ödemeye geç"e basıldığı ANDAN itibaren donuyoruz.
         Yalnız forma bakmak yetmiyordu: istek uçarken (ya da başarısız
         olduğunda form hiç gömülmediği için) sihirbaz yeniden çizilip
         ekranı sıfırlıyordu.
       · form varlığı → kilit bir şekilde sıfırlanırsa gömülü form yine de
         korunsun. */
  if (!zorla && (odemeKilidi || document.getElementById('iyzipay-checkout-form'))) return;
  /* E-posta gönderilemediyse KALICI satır (gerekçe: kayıt akışındaki
     `epostaGitmedi` atamasında). Adım içeriğinin ÜSTÜNDE duruyor ki
     kullanıcı gelmeyen e-postayı beklemesin. */
  const epostaUyarisi = onboardingWizard.epostaGitmedi
    ? `<div class="onb-note" style="color:var(--warn)">Doğrulama e-postası şu anda gönderilemedi (posta servisimiz yanıt vermedi). Kurulumun etkilenmez; adresini sonra <a href="/resend-verification" class="flink">yeniden gönder</a> ile doğrulayabilirsin.</div>`
    : '';
  /* ⚠️⚠️ İKİ SÜTUN: adım rayı solda, içerik sağda (tasarım referansı C).
     Ray eskiden içeriğin ÜSTÜNDE yatay bir şeritti; dikeye dönünce iki kutu
     yan yana gelmek zorunda, yoksa ray tek başına bir sütun yüksekliği kadar
     yer kaplar ve içerik ekranın altına iner.
     ⚠️ Dar ekranda tek sütuna iniyor ve ray yatayda kalıyor (kural app.html'de);
       telefonda yan yana iki sütun 170px'lik bir içerik sütunu demekti. */
  el.innerHTML = `<div class="onb-duzen">${wizardProgress()}<div class="onb-card"><div class="ostep">${epostaUyarisi}${wizardStepContent()}</div></div></div>`;
  /* ⚠️ Kabuk YALNIZ ödeme adımında genişliyor: `.okami-onb` 760px, iki sütun +
     iyzico formu için dar. Diğer adımlar dar kalmalı — tek alanlı formlar 1040px
     içinde ortada yüzer gibi duruyor. Sınıf burada, `wizardStepContent()` içinde
     değil: o yalnız kabın İÇİNİ döndürüyor, kabuğa erişemiyor. */
  document.querySelector('.okami-onb')?.classList.toggle('is-odeme', Boolean(onboardingWizard.odemeBekliyor));
  wireOnboardingWizard();
}

async function validateWizardUrl() {
  onboardingWizard.loading = true;
  onboardingWizard.reachable = null;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants/validate-url', {
      method: 'POST',
      body: { url: onboardingWizard.url },
    });
    onboardingWizard.normalizedUrl = result.url;
    onboardingWizard.reachable = result.reachable;
    onboardingWizard.businessName ||= result.profile?.businessName || '';
    onboardingWizard.sector ||= result.profile?.sector || '';
    onboardingWizard.city ||= result.profile?.city || '';
    onboardingWizard.step = 2;
  } catch (err) {
    toast(err.message, 'error');
  }
  onboardingWizard.loading = false;
  renderOnboardingWizard();
}

async function discoverWizardCompetitors() {
  onboardingWizard.loadingCompetitors = true;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants/discover-competitors', {
      method: 'POST',
      body: {
        url: onboardingWizard.normalizedUrl || onboardingWizard.url,
        businessName: onboardingWizard.businessName,
        sector: onboardingWizard.sector,
        city: onboardingWizard.city,
      },
    });
    onboardingWizard.competitors = (result.competitors || []).map((c) => ({
      name: c.name || domainLabel(c.url),
      url: normalizeWizardUrl(c.url),
    })).filter((c) => c.url);
    onboardingWizard.selectedCompetitorUrls = onboardingWizard.competitors.map((c) => c.url);
  } catch (err) {
    onboardingWizard.competitors = [];
    onboardingWizard.selectedCompetitorUrls = [];
    /* ⚠️⚠️ 403 "PLAN_UPGRADE_REQUIRED" BAŞARISIZ KEŞİF DEĞİL, KAPALI ÖZELLİK.
       İstemci bunu bir ara "Otomatik rakip bulunamadı, aşağıdan manuel URL
       ekleyebilirsiniz." diye gösteriyordu; o gün FREE'nin hakkı 0'dı, yani
       kullanıcı veri giriyor ve sunucu `slice(0, 0)` ile sessizce siliyordu.
       ⚠️⚠️ 08-14: SUNUCU DEĞİŞTİ, SEBEP DE DEĞİŞTİ. Reddedilen özellik artık
          `competitorDiscovery` (adayları BİZİM bulmamız, arama destekli LLM
          çağrısı) ve aynı yanıt kalan hakkı da söylüyor:
          `details.limits.competitorsPerSite` (FREE'de 1). Adımı komple kapalı
          göstermek bu yüzden ARTIK YANLIŞ: kullanıcının hakkı olan rakibi
          girmesini engellerdi.
       ⚠️ Hakkı yanıttan okuyoruz, istemcide sabit yazmıyoruz: paket bazında
          değişiyor (`seo-danismanlik` 3) ve iki kaynak ayrışırsa ekran yanlış
          sayı basar.
       ⚠️ Toast basmıyoruz: bu bir hata değil, plan sınırı. */
    if (err && err.code === 'PLAN_UPGRADE_REQUIRED') {
      onboardingWizard.rakipKapali = true;
      const hak = err.details && err.details.limits && err.details.limits.competitorsPerSite;
      onboardingWizard.rakipHakki = typeof hak === 'number' && hak >= 0 ? hak : null;
    } else {
      onboardingWizard.rakipKapali = false;
      toast(err.message, 'error');
    }
  }
  onboardingWizard.loadingCompetitors = false;
  renderOnboardingWizard();
}

async function submitOnboardingWizard() {
  onboardingWizard.loading = true;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants', {
      method: 'POST',
      body: {
        url: onboardingWizard.normalizedUrl || onboardingWizard.url,
        businessName: onboardingWizard.businessName,
        sector: onboardingWizard.sector,
        city: onboardingWizard.city,
        competitors: selectedCompetitors(),
        competitorsReviewed: true,
        installMethod: onboardingWizard.installMethod,
      },
    });
    onboardingWizard.trackerId = result.trackerId || '';
    onboardingWizard.status = null;
    /* ——— KESİLEN RAKİP SESSİZCE DÜŞMÜYOR (08-14 sunucu sözleşmesi) ———
       ⚠️⚠️ `competitorLimit` yanıtta HER ZAMAN var:
            { plan, packageId, limit, accepted, dropped, droppedDomains, reason, detail }
          `dropped > 0` ise sunucunun hazır Türkçe cümlesi (`detail`) basılıyor;
          panel kendi cümlesini KURMUYOR (iki yüzey ayrışmasın).
       ⚠️ TOAST DEĞİL: bu satırdan hemen sonra `/dashboard`a gidiyoruz ve toast
          4 saniyede kayboluyor; kullanıcı ekran değişirken onu okuyamaz.
          Bilgi kurulum izleyicisiyle birlikte taşınıyor ve panelde "Kurulumun
          hazırlanıyor" kutusunun altında KALICI olarak duruyor.
       ⚠️ `dropped === 0` iken satır hiç basılmıyor: kesme yokken "3 rakipten
          3'ü alındı" demek gürültü. */
    const kesme = result && result.competitorLimit;
    const kesmeNotu = (kesme && Number(kesme.dropped) > 0 && kesme.detail) ? String(kesme.detail) : '';
    /* ⚠️⚠️ ARTIK BEKLEME EKRANI YOK, DOĞRUDAN PANEL (08-14 kullanıcı kararı).
       Eskiden `step = 5` yapılıp sihirbazın içinde dakikalarca dönen bir
       tarama ekranı gösteriliyordu. Tarama zaten arka planda koşuyor ve
       panelde görünüyor; kullanıcıyı orada tutmanın bir kazancı yok.
       ⚠️⚠️ BURADA `loadOperations()` + `pollTenants()` ÇAĞRILIYORDU VE İKİSİ DE
          SESSİZ NO-OP: ikisi de `#operationList` / `#tenantList` arıyor, o
          kimlikler yalnız artık çağrılmayan `renderDashboard()` içinde. Yani
          "panel kendini tazeler" varsayımı YANLIŞTI ve kullanıcı 202'nin
          ardından boş panele düşüyordu (uç Tenant'ı asenkron yaratıyor).
       ⚠️ Yerine `trackerId` sessionStorage'a yazılıyor; panelin boş dalı onu
          okuyup `GET /api/tenants/onboarding/:trackerId` ile yokluyor ve
          "kurulumun hazırlanıyor" durumunu gösteriyor (gerekçe:
          kurulumIzleyicisiniIsle). */
    if (onboardingWizard.trackerId) kurulumIzleyicisiniYaz(onboardingWizard.trackerId, kesmeNotu);
    /* ⚠️ İzleyici yoksa (uç `trackerId` döndürmedi) kalıcı satırın yeri de yok;
       bilgiyi büsbütün kaybetmemek için toast'a düşüyoruz. Kısa ömürlü, ama
       sessizce yutmaktan iyi. */
    toast(kesmeNotu || 'Kurulum tamam. Tarama arka planda başladı.', kesmeNotu ? 'info' : 'ok');
    onboardingWizard.loading = false;
    /* ⚠️⚠️ KAYIT BURADA SİLİNMEK ZORUNDA. Sihirbaz bitti; kayıt kalırsa
       `route()` bir sonraki `/dashboard` ziyaretinde kullanıcıyı 4. adıma geri
       fırlatır ve panele HİÇ ulaşamaz (yenilemeye dayanıklılık, panele
       girememeye dönerdi). */
    sihirbazDurumunuSil();
    refreshPlan();
    navigate('/dashboard', { replace: true });
    return;
  } catch (err) {
    toast(err.message, 'error');
  }
  onboardingWizard.loading = false;
  refreshPlan();
  renderOnboardingWizard();
}

/* ⚠️ Ödemeyi atlayan kullanıcı KAYBEDİLMİYOR: ücretsiz kademede kurulum
   adımlarına devam ediyor, paketi sonradan panelden başlatabiliyor.
   Zorunlu ödeme duvarı koymak, hesabı açmış ama tereddüt eden müşteriyi
   tamamen kaybetmek olurdu. */
function odemeyiAtla() {
  onboardingWizard.odemeBekliyor = false;
  onboardingWizard.paket = '';
  odemeKilidi = false; // vazgeçildi: sihirbaz yeniden çizilebilsin
  /* ⚠️ `zorla: true` — gömülü checkout formu varken sihirbaz kendini
     çizmiyor (gerekçesi `renderOnboardingWizard` başında). Vazgeçen
     kullanıcının ekranı o korumaya takılıp donuk kalmasın diye tek
     bypass burası. */
  renderOnboardingWizard(true);
}

function resetOnboardingWizard() {
  /* ÖDEME ALANLARI DA SIFIRLANIYOR (08-15 denetim bulgusu). Üçü listede yoktu
     ve `wizardStepContent` ödeme adımını `step`ten ÖNCE kontrol ettiği için,
     ödeme ekranını bir kez görmüş kullanıcının "Siteni ekle"si site formunu
     değil ÖDEME ekranını açıyordu. O ekranda "İleri" yok; üst çubuk da
     basılmadığı için (o da bu sette düzeltildi) hiçbir çıkış kalmıyordu.
     Eskiden zararsızdı çünkü adres `/dashboard`ta kalıyor ve ödeme adımı
     kaydedilmiyordu, yani F5 kullanıcıyı panele çıkarıp durumu temizliyordu;
     sihirbaz kendi adresine taşınınca o iki emniyet de kalktı. */
  Object.assign(onboardingWizard, {
    signup: false,
    step: 1,
    odemeBekliyor: false,
    paket: '',
    odendi: false,
    url: '',
    normalizedUrl: '',
    reachable: null,
    businessName: '',
    sector: '',
    city: '',
    competitors: [],
    selectedCompetitorUrls: [],
    rakipKapali: false,
    rakipHakki: null,
    epostaGitmedi: false,
    installMethod: 'wordpress',
    loading: false,
    loadingCompetitors: false,
    trackerId: '',
    status: null,
  });
  renderOnboardingWizard();
}

function wireOnboardingWizard() {
  // Hesap adımı (signup, step 0): register → otomatik giriş → onboarding step 1.
  $('#wizardAccountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!f.consent) { toast('Devam etmek için Kullanım Şartları onayı gerekli.', 'error'); return; }
    onboardingWizard.loading = true; renderOnboardingWizard();
    try {
      const result = await api('/api/auth/register', { method: 'POST', auth: false, body: { email: f.email, password: f.password, name: f.name, phone: f.phone, heardFrom: f.heardFrom } });
      store.token = result.token; store.refreshToken = result.refreshToken; store.role = result.role;
      onboardingWizard.loading = false;
      /* Fatura formu bunları prefill eder (aynı bilgiyi iki kez sordurma). */
      onboardingWizard.hesapAdi = String(f.name || '').trim();
      onboardingWizard.hesapTelefonu = String(f.phone || '').trim();
      /* ⚠️ Paketle gelindiyse Site'ye DEĞİL ödemeye git. `odemeBekliyor`
         ayrı bir bayrak: adım numaralarını kaydırmak `step === 2/3/4`
         kontrollerinin hepsini bozardı. */
      onboardingWizard.step = 1;
      onboardingWizard.odemeBekliyor = Boolean(onboardingWizard.paket);
      /* ⚠️⚠️ DOĞRULAMA E-POSTASI GİDEMEDİYSE SÖYLE (08-14). Sunucu bunu ZATEN
         raporluyor (`verificationEmailSent` + `emailDelivery.sent/configured`)
         ama istemci yanıtın yalnız token alanlarını okuyordu: SMTP düşükse
         kullanıcı hiç gelmeyecek bir e-postayı bekliyordu.
         ⚠️ Toast DEĞİL kalıcı satır: toast 4 saniyede kayboluyor ve sihirbaz
            zaten yeniden çiziliyor. Satır `renderOnboardingWizard` içinde
            basılıyor ki adım değişse de kalsın.
         ⚠️ `=== false` KONTROLÜ ŞART: alan hiç gelmeyen bir sürümde
            `undefined` olur ve o zaman uyarı basmak yanlış olurdu. */
      onboardingWizard.epostaGitmedi = (result && result.verificationEmailSent === false);
      /* ⚠️ Paket özeti için katalog. Hata YUTULUYOR: özet gösterilemese bile
         ödeme düğmesi çalışmalı — `startCheckout` paketi sunucuda doğruluyor.
         ⚠️ Fiyat sunucudan; istemcide sabit rakam yazma. */
      if (onboardingWizard.odemeBekliyor && !billingPaketleri.length) {
        try {
          const b = await api('/api/v1/billing/status');
          billingPaketleri = b?.packages || [];
        } catch { /* özet olmadan devam */ }
      }
      renderOnboardingWizard();
    } catch (err) {
      toast(err.message, 'error');
      onboardingWizard.loading = false; renderOnboardingWizard();
    }
  });
  document.querySelectorAll('.okami-onb [data-pw-toggle]').forEach((btn) => {
    btn.onclick = () => { const inp = btn.parentElement.querySelector('input'); if (inp) inp.type = inp.type === 'password' ? 'text' : 'password'; };
  });

  /* Ödeme adımı her yeniden çizimde formu SIFIRDAN basıyor; son denemedeki
     değerleri geri koyuyoruz ve `/odeme` bir düzeltme notu bıraktıysa onu
     gösteriyoruz (gerekçe `faturaFormunuDoldur` / `faturaDuzeltmeNotu`). */
  const faturaFormu = $('#billingProfileForm');
  if (faturaFormu) { faturaFormunuDoldur(faturaFormu); faturaDuzeltmeNotu(faturaFormu); }

  $('#wizardUrlForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    onboardingWizard.url = new FormData(e.target).get('url');
    validateWizardUrl();
  });

  $('#wizardBusinessForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    onboardingWizard.businessName = data.businessName;
    onboardingWizard.sector = data.sector;
    onboardingWizard.city = data.city;
    onboardingWizard.step = 3;
    renderOnboardingWizard();
    discoverWizardCompetitors();
  });

  $('#manualCompetitorForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = normalizeWizardUrl(new FormData(e.target).get('url'));
    if (!url) return;
    /* ⚠️⚠️ HAK DOLUYSA EKLEME (08-14). Sunucu fazlasını zaten kesiyor ve
       kestiğini söylüyor, ama kullanıcının 5 rakip girip 4'ünün "eklenmedi"
       cümlesiyle karşılaşması kötü bir sıra: sınırı ekleme ANINDA söylemek
       daha dürüst. Zaten seçiliyse (tekrar) sessizce geçiyoruz, o bir kesme
       değil yinelenen kayıt.
       ⚠️ Hak bilinmiyorsa ENGELLEMİYORUZ (bkz. rakipHakkiDoldu): olmayan bir
          sınırı ilan etmektense sunucunun kesme cümlesine güveniyoruz. */
    const zatenVar = onboardingWizard.selectedCompetitorUrls.includes(url);
    if (!zatenVar && rakipHakkiDoldu()) {
      const hak = rakipHakkiSayisi();
      toast(`Bu pakette site başına ${hak} rakip takip edilebiliyor; fazlası eklenmiyor.`, 'info');
      return;
    }
    if (!onboardingWizard.competitors.some((c) => c.url === url)) {
      onboardingWizard.competitors.push({ name: domainLabel(url), url });
    }
    if (!zatenVar) onboardingWizard.selectedCompetitorUrls.push(url);
    renderOnboardingWizard();
  });

  document.querySelectorAll('[data-competitor-url]').forEach((input) => {
    input.addEventListener('change', () => {
      const url = input.dataset.competitorUrl;
      const selected = new Set(onboardingWizard.selectedCompetitorUrls);
      /* ⚠️ HAK DOLUYKEN YENİ İŞARET ALINMIYOR: sunucu fazlasını keserdi ve
         kullanıcı ancak kurulumdan SONRA öğrenirdi. İşaret geri alınıyor
         (kutucuk kendi durumunu değiştirdi, DOM'u da geri çeviriyoruz). */
      if (input.checked && !selected.has(url) && rakipHakkiDoldu()) {
        input.checked = false;
        toast(`Bu pakette site başına ${rakipHakkiSayisi()} rakip takip edilebiliyor.`, 'info');
        return;
      }
      if (input.checked) selected.add(url);
      else selected.delete(url);
      onboardingWizard.selectedCompetitorUrls = [...selected];
      /* ⚠️ Durum yazımı burada ELLE: bu yol `renderOnboardingWizard`a
         uğramıyor (odak kaybı), yani tek huni kuralının bilinçli istisnası.
         Yazmazsak yenilemeden sonra seçim geri gelmez. */
      sihirbazDurumunuYaz();
      rakipSayaciniTazele();
    });
  });

  document.querySelectorAll('[data-install-method]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.installMethod = btn.dataset.installMethod;
      renderOnboardingWizard();
    };
  });

  /* ⚠️⚠️ CHECKOUT DİNLEYİCİSİ BURADA DA BAĞLANMALI. `data-checkout-package`
     düğmeleri faturalandırma ekranının render'ında bağlanıyordu; sihirbaz
     ayrı bir render olduğu için oradaki düğme DİNLEYİCİSİZ kalıyordu ve
     "Ödemeye geç" hiçbir şey yapmıyordu (kullanıcı bildirdi). */
  document.querySelectorAll('[data-checkout-package]').forEach((btn) => {
    btn.onclick = () => startCheckout(btn.dataset.checkoutPackage, btn);
  });
  document.getElementById('odemeAtla')?.addEventListener('click', odemeyiAtla);
  document.querySelectorAll('[data-wizard-back]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.step = Math.max(1, onboardingWizard.step - 1);
      renderOnboardingWizard();
    };
  });
  /* Üst çubuktaki logonun adresi. Kabuk BİR KEZ basıldığı için (adım geçişleri
     yalnız `#onboardingWizard` içeriğini çiziyor) adres burada, her turda
     tazeleniyor.
     ⚠️⚠️ HESAP `onbLogoAdresi()` İÇİNDE, BURADA DEĞİL. İfade 09-03'e kadar bu
        satırda kopyalanmış hâlde duruyordu ve kabuktaki eşiyle ayrışma riski
        taşıyordu; üç hâlin gerekçesi (özellikle ödeme ekranının neden ana
        sayfaya gittiği ve logonun neden tıklanamaz YAPILAMADIĞI) o fonksiyonun
        başında yazılı.
     ⚠️ Özel bir dinleyici YOK: belge düzeyindeki bağlantı yakalayıcısı
        `/dashboard`ı zaten SPA içinde çözüyor ve o adres sihirbazı geri
        AÇMIYOR (geri yükleme yalnız `/register`de). Bağlantının normal bir
        bağlantı olması yeterli. */
  const onbLogo = document.getElementById('onbLogo');
  if (onbLogo) onbLogo.setAttribute('href', onbLogoAdresi());

  $('#wizardCompetitorNext')?.addEventListener('click', () => {
    onboardingWizard.step = 4;
    renderOnboardingWizard();
  });
  $('#wizardSubmit')?.addEventListener('click', submitOnboardingWizard);
  $('#wizardReset')?.addEventListener('click', resetOnboardingWizard);
}

// ───────────────────────── Plan rozeti ─────────────────────────
async function refreshPlan() {
  if (store.role === 'ADMIN') {
    const badge = $('#planBadge');
    if (badge) badge.innerHTML = '<span class="text-amber-300 font-semibold">ADMIN</span>';
    return;
  }
  try {
    const { workspace, usage } = await api('/api/v1/billing/status');
    const remaining = usage?.manualScans?.remaining;
    $('#planBadge').innerHTML = `<span class="text-cyan-300 font-semibold">${esc(workspace.plan)}</span>${Number.isInteger(remaining) ? ` · ${remaining} tarama kaldı` : ''}`;
  } catch { /* sessiz */ }
}

// ───────────────────────── Görünüm: Giriş / Kayıt ─────────────────────────
// Okami login — prototip tasarımı (split-screen: koyu kurt paneli + açık form). Login-only;
// kayıt /register'a (onboarding) gider. Form mantığı/2FA korunur.
function renderLogin() {
  chrome(false);
  forceLightSurface();
  view().innerHTML = `
    <div class="okami-auth">
      <div class="fcard">
        <div class="fbody">
          <a class="f-brand" href="/" aria-label="Okami"><img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30"></a>
          <div class="f-head"><h1>Tekrar hoş geldin</h1><p>Hesabına giriş yap ve panele dön.</p></div>
          ${googleDugmesi()}
          <form id="authForm">
            <div class="frow"><label class="fl" for="lgEmail">E-posta</label><input id="lgEmail" class="input" name="email" type="email" required autocomplete="email" placeholder="adiniz@eposta.com"></div>
            <div class="frow"><label class="fl" for="lgPass">Şifre</label>
              <div class="pw"><input id="lgPass" class="input" name="password" type="password" required autocomplete="current-password" placeholder="Şifren">
                <button class="pwtog" type="button" data-pw-toggle aria-label="Şifreyi göster"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
              </div>
            </div>
            <div class="frow-flex">
              <label class="rem"><input type="checkbox" name="remember" checked><span class="box"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span> Beni hatırla</label>
              <a href="/forgot-password" class="flink">Şifremi unuttum?</a>
            </div>
            <button type="submit" class="btn btn-ink">Giriş yap</button>
          </form>
          <div id="loginVerifyHint" class="vhint hidden"><span class="vhint-warn">E-postanız henüz doğrulanmamış.</span> <a href="/resend-verification" class="flink">Doğrulama e-postasını yeniden gönder</a></div>
        </div>
        <div class="fstrip">Hesabın yok mu? <a href="/register">Ücretsiz dene →</a></div>
      </div>
      <div class="fmeta">
        <span>© ${new Date().getFullYear()} Okami</span>
        <a href="/kvkk.html">KVKK</a>
        <a href="/gizlilik.html">Gizlilik</a>
        <a href="/sozlesme">Kullanım Şartları</a>
      </div>
    </div>`;
  bindThemeControls(view());
  view().querySelectorAll('[data-pw-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const inp = btn.parentElement.querySelector('input');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Şifreyi gizle' : 'Şifreyi göster');
      btn.innerHTML = show
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7M6.6 6.6A13 13 0 0 0 2 12s3 8 10 8a9 9 0 0 0 4.4-1.1"/><path d="m2 2 20 20"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
    };
  });
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      const resp = await api('/api/auth/login', { method: 'POST', auth: false, body: { email: f.email, password: f.password } });
      if (resp.totpRequired) { render2faPrompt(f.email, f.password); return; }
      store.token = resp.token; store.refreshToken = resp.refreshToken; store.role = resp.role;
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      if (err.status === 403 || err.code === 'EMAIL_NOT_VERIFIED') $('#loginVerifyHint')?.classList.remove('hidden');
      btn.disabled = false; btn.textContent = 'Giriş yap';
    }
  };
}

// Dönen 3B ASCII kurt (prosedürel nokta-bulutu + z-buffer gölgeleme). prototype-login.html'den.

