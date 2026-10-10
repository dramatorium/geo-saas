/* ——— SATILAN PAKETLER — TEK KAYNAK ———
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA: bu veri hem `Pricing.tsx`ten (istemci bileşeni) hem
 *    `/odeme/[paket]` sayfasından (sunucu bileşeni) okunuyor. Önce veri
 *    `Pricing.tsx`in içindeydi ve oradan import edildi — ÇALIŞMADI: `"use
 *    client"` modülünden sunucu bileşenine import edilen şey gerçek dizi
 *    değil bir istemci-referans vekili oluyor ve `PAKETLER.filter is not a
 *    function` hatası veriyor (React Server Components sınırı). Veri saf,
 *    yönergesiz bir modülde durmak zorunda.
 *
 * ⚠️⚠️ FİYATI BAŞKA YERE KOPYALAMA. Bu projede fiyat sürüklenmesi İKİ KEZ
 *    oldu (07-26 ve 08-08) ve ikisi de "ikinci bir yere yazıldığı" için
 *    sessizce ilerledi. `test/billing-landing-fiyat.test.js` BU DOSYAYI
 *    backend kataloğuyla (`config/plans.js`) karşılaştırıyor; üçüncü bir
 *    kaynak açarsan test onu görmez.
 *
 * ⚠️⚠️ CTA DOĞRUDAN KAYDA GİDİYOR, ARA ÖZET SAYFASI YOK (kullanıcı kararı,
 *    08-10). Bir ara `/odeme/<paket>` özet sayfası vardı ve kaldırıldı:
 *    müşteri fiyat kartında zaten fiyatı ve kapsamı görüyor, aynı bilgiyi
 *    bir daha göstermek akışa adım ekliyordu. Paket `?paket=` ile kayda
 *    taşınıyor, ödeme adımı sihirbazın içinde (Hesap'tan hemen sonra).
 *
 * ⚠️ `id` alanı YALNIZ self-servis satılan üç pakette var. `Deneme` (₺0) ve
 *    `Ajans Ortaklığı` (teklif usulü) kimliksiz — ödeme sayfası kimliği
 *    olanları süzüyor.
 */

export const YIL_CARPAN = 9.6;
export const AY_CARPAN = 0.9;
/* ⚠️ AYLIK İNDİRİM SÜRELİ, YILLIK DEĞİL. 4. aydan itibaren liste fiyatı
   işliyor. Yıllık %20 ise dönem boyunca geçerli.
   BURAYA FİYAT YAZMA. Bu not önce eski merdiveni (₺7.500 / 10.000 /
      15.000) anlatıyordu; düzeltilirken yazılan "gerçek liste 10.000 /
      15.000 / 20.000" de 2026-09-07 fiyat kararıyla eskidi ve 2026-09-14'e
      kadar öyle kaldı. Gerçek liste YALNIZ aşağıdaki fiyat alanlarında.
      İkinci bir yere yazılan fiyat bu dosyada iki kez sürüklendi; bu not
      üçüncüsüydü.
   YILLIK TOPLAM YUVARLANARAK YAZILIYOR (2026-09-14): kart notu
      `Math.round(ayl × YIL_CARPAN)` (`Pricing.tsx` fiyat notu), katalog da
      aynısını yapıyor (`config/plans.js:656`, `tekCekimTuret` ->
      `priceTRY: Math.round(...)`). Çarpanı değiştirirsen ikisi birlikte. */
export const AY_INDIRIM_AY = 3;

/* ⚠️⚠️ DIŞA AKTARILDI — `/odeme/[paket]` sayfası BURADAN okuyor. Fiyatı
   ikinci bir yere kopyalama: bu projede fiyat sürüklenmesi iki kez oldu ve
   `test/billing-landing-fiyat.test.js` bu dosyayı katalogla karşılaştırıyor.
   Üçüncü bir kaynak açarsan test onu görmez. */
export const PAKETLER = [
  {
    /* ⚠️ AD İKİ KEZ DEĞİŞTİ: "Ücretsiz" → "Deneme" → "Test et" (kullanıcı
       kararı). Kart fiyatla (₺0) değil KAPSAMLA adlandırılıyor; "ücretsiz"
       bilgisi büyük ₺0 rakamında ve CTA'da zaten var.
       ⚠️⚠️ DEĞİŞTİRİRSEN DÖRT YERİ BİRDEN DEĞİŞTİR: buradaki `ad`,
          `Pricing.tsx` → `SUTUNLAR` başlığı, `public/llms.txt` +
          `public/llms-full.txt` plan satırı ve `panel/02-hesap.js` →
          `PLAN_ADI.FREE`.
          ⚠️ Beşinci yer olan `devam` metni 2026-09-07'de kalktı: kartlar artık
             birbirine atıf yapmıyor, her biri kapsamının TAMAMINI yazıyor.
          ⚠️ Son ikisi 08-28'e kadar "Deneme"de KALMIŞTI; nöbetçi artık beşini
             karşılaştırıyor (`test/landing-yeniden-adlandirma.test.js`). */
    ad: "Test et",
    kitle: "Önce görmek isteyen herkes",
    ayl: 0,
    ikon: "/img/plan-lego-1.webp",
    /* ⚠️ Deneme kartının CTA'sı `/register` — o akış GERÇEKTEN çalışıyor (FREE
       planı katalogda var). Ücretli kademelerinki çalışmıyor, onlar görüşmeye
       gidiyor; gerekçe dosya başında. */
    cta: { et: "Ücretsiz dene", href: "/register" },
    /* ⚠️ TEKLİF SATIRI YALNIZ BU KARTTA (kullanıcı isteği, 08-08). Fiyat notu
       ile buton arasında duruyor; butonun etiketi kısa kalsın diye cümle
       butona değil üstüne konuldu (o günkü cümle 41 karakterdi ve dar kartta
       butonu üç satıra bölüyordu).
       ⚠️ Alan opsiyonel: diğer kartlarda `undefined`, o yüzden onlarda hiçbir
          şey render edilmiyor ve buton hizası bozulmuyor (kartlar `flex-col`
          + butonda `mt-auto` yok ama kart yüksekliği grid'den geliyor;
          ölçüldü, beş butonun üstü aynı hizada). Yeni bir karta eklersen
          hizayı YENİDEN ÖLÇ.
       METİN 2026-09-14'TE DEĞİŞTİ (ziyaretçi değerlendirmesi). Eskisi,
          geri almak için: "Ücretsiz AEO ve GEO Raporunuzu bugün alın". "AEO"
          ana sayfanın hiçbir yerinde açıklanmıyordu ve ziyaretçi ona tam
          karar anında takılıyordu.
          Dayanak: bu kartın fiyatı ₺0 (yukarıdaki fiyat alanı), kapsamı
          "Ömür boyu 1 ölçüm" (aşağıdaki `ozet`), fiyat notu "Ödeme gerekmez"
          (`Pricing.tsx` fiyat notunun ücretsiz dalı).
          40 karakter, eskisinden kısa. `Pricing.tsx` teklif yuvası iki
             satıra göre ayrılıyor (`min-h-[2.4rem]`). Ölçüldü (2026-09-14; 390, 1024,
             1280, 1400, 1440, 1512px): yeni cümle de altı genişlikte iki
             satır, yuva 38,4px ile eskisiyle aynı, düğme üstleri dört kartta
             aynı hizada (1024px'te iki sütunlu ızgaranın her satırında eşit).
          Eski notun "AEO ve GEO ikilisi Odak bölümüyle tutarlı" uyarısı bu
             değişiklikle bayatladı ve silindi. */
    teklif: "Yapay zekâdaki durumunuzu ücretsiz görün",
    /* ⚠️⚠️ "TÜM RAKİPLER" İDİ VE YALANDI (08-14 ölçümü). Kod ücretsiz kademede
       site başına 1 rakip takip ediyor (`config/plans.js` → `PLAN_LIMITS.FREE.
       competitorsPerSite: 1`); kart beş kademede de "Tüm rakipler" diyordu.
       Bu depoda "satılan ama karşılığı olmayan özellik" sınıfı üç kez çıktı,
       dördüncüsü bu olacaktı. Sayı yazmak en dürüst yol: "sınırsız" demek
       karşılığı olmayan ikinci bir vaat kurardı.
       ⚠️ Sayıyı değiştirirsen ÜÇ YERİ birden değiştir: burası, `Pricing.tsx`
          matrisindeki "Takip edilen rakip" satırı ve `config/plans.js`.
          `test/landing-paket-matrisi.test.js` üçünü karşılaştırıyor. */
    /* ⚠️ "Tek seferlik tarama" İDİ; kotanın gerçeği ÖMÜR BOYU 1
       (`PLAN_LIMITS.FREE.manualScans:1` + `manualScanPeriod:'LIFETIME'`).
       "Tek seferlik" ayda bir kez gibi de okunabiliyordu. */
    /* ⚠️⚠️ MOTOR SAYISI ARTIK HER PAKETTE 8 (2026-10-02 kullanıcı kararı: "tüm
       paketlerde 8 motor olsun"). Bu satır üç kez değişti: 8 -> 2 (09-03,
       pakete bağlı daraltma) -> 3 (09-07, ücretsize AI Modu eklendi) -> 8.
       Daraltmanın bedeli kıyaslanabilirlikti: müşteri paket değiştirince
       skoru da değişiyordu ve bu gerçek bir görünürlük değişimi DEĞİLDİ.
       Ayrım artık KREDİDE.
       Sayı `config/plans.js` -> `motorTavani` ile birebir olmak zorunda;
       `test/landing-motor-sayisi.test.js` bunu kolluyor. */
    /* ⚠️⚠️ MADDE İKİ KEZ DEĞİŞTİ: "Ömür boyu 1 ölçüm" -> "15 kredi (ömür boyu)"
       (kota kovaları kapı olmaktan çıktı) -> "Ayda 15 kredi" (2026-10-03
       kullanıcı kararı: "ücretsizde ayda 1 yenilensin").
       15 kredi tam olarak 1 ölçüm (10) + 1 rakip karşılaştırması (4) demek ve
       artık her ay yenileniyor.
       Sayıyı değiştirirsen `config/plans.js` -> FREE `aylikKredi` de
       değişmeli; nöbetçi ikisini karşılaştırıyor. */
    /* "1 rakip takibi" İDİ; "(kurulumda bir kez)" EKİ 2026-09-14'te geldi
       (ziyaretçi değerlendirmesi). Madde sürekli takip gibi okunuyordu.
       Gerçek: ücretsiz kademede haftalık nöbet kapalı ve tek ölçüm hakkı ömür
       boyu 1 (`config/plans.js:213-216`: `manualScans: 1`, `LIFETIME`,
       `scheduledScans: false`), yani rakip yalnız kurulumdaki ölçümde bir kez
       taranıyor (`config/plans.js:56-58`).
       "1 rakip takibi" parçası BİTİŞİK kalmalı: nöbetçiler maddeyi
          "N rakip takibi" ve "N rakip" kalıbıyla katalogla karşılaştırıyor
          (`test/landing-paket-merdiveni.test.js:108`,
          `test/landing-paket-matrisi.test.js:183`). Ek bu yüzden sona yazıldı.
       Ölçüldü (2026-09-14): madde 1024-1512px'te ve 390px'te açılan
          detayda tek satır. Kartta iki satıra inen tek madde zaten "Tanıtım
          kodlarını siteye yayınlama yok". Düğme maddelerin üstünde, hizayı
          etkilemez. */
    ozet: [
      "8 AI motorunda ölçüm",
      "AI görünürlük skoru",
      "1 site",
      "1 rakip takibi (kurulumda bir kez)",
      "Ayda 15 kredi",
    ],
    /* ⚠️ İKİ MADDE, ÇÜNKÜ İKİ AYRI ŞEY EKSİK. Rakip KEŞFİ (adayları bizim
       bulmamız) ücretli: istek başına arama-destekli bir LLM çağrısı yakıyor
       (`config/plans.js` → `competitorDiscovery`, FREE'de false). Ücretsiz
       kullanıcı rakibinin adresini kurulumda elle yazıyor; panel de tam
       bunu söylüyor, yani iki yüzey aynı cümleyi kuruyor. */
    yok: [
      "Otomatik tarama yok",
      "Tanıtım kodlarını siteye yayınlama yok",
      "Rakipleri sizin yerinize bulma yok",
      "İçerik taslağı üretimi yok",
    ],
  },
  /* ——— GİRİŞ BASAMAĞI (2026-10-02 kullanıcı kararı: "ekstra plan ekle 4 bin
     liralık") ———
     ⚠️⚠️ MERDİVENDEKİ YERİ: ücretsiz ile ₺10.000 arasında 10 katlık bir boşluk
        vardı. Ücretsiz kademeyi beğenen küçük işletmenin gidecek yeri yoktu.
     ⚠️ KART "kod yayınlama yok" DEMİYOR, `yok` listesinde söylüyor: kartın
        özeti ne ALDIĞINI yazar, almadığını ayrı liste söyler (ücretsiz kartla
        aynı kalıp).
     ⚠️ Fiyat `config/plans.js` -> `baslangic-paketi` `priceTRY` ile EŞİT olmak
        zorunda; `test/billing-landing-fiyat.test.js` şart koşuyor. */
  {
    id: "baslangic-paketi",
    ad: "Başlangıç Paketi",
    kitle: "Tek siteli işletmeler",
    /* ⚠️⚠️ GEÇİCİ TEST FİYATI (2026-10-10), gerçeği 4000. Gerekçe ve geri
       alma listesi `config/plans.js` -> `baslangic-paketi`. */
    ayl: 1,
    ikon: "/img/plan-lego-2.webp",
    cta: { et: "Hemen başla", href: "/register?paket=baslangic-paketi" },
    ozet: [
      "8 AI motorunda ölçüm",
      "AI görünürlük skoru",
      "1 site",
      "Site başına 5 rakip takibi",
      "Ayda 150 kredi",
      "Haftalık otomatik AI taraması",
      "Haftalık otomatik SEO taraması",
      "Genel SEO çalışması",
      "Rakipleri sizin yerinize bulma",
      "Öncesi ve sonrası",
    ],
    yok: [
      "Tanıtım kodlarını siteye yayınlama yok",
    ],
  },
  /* ⚠️⚠️ SEO PAKETİ (₺10.000) 2026-09-07'DE KALDIRILDI (kullanıcı kararı).
     Özellikleri kaybolmadı, AI SEO paketine taşındı: bu pakete ÖZEL tek şey
     haftalık otomatik teknik SEO taramasıydı ve o ölçüm artık üst paketlerde
     de koşuyor (`config/plans.js` -> `otomatikSeoTaramasi`). Kalan alanlarda
     AI SEO zaten daha cömertti.
     ⚠️ Kart kaldırılırken `Pricing.tsx` matrisindeki SÜTUN da aynı turda
        kaldırıldı; ikisi ayrışırsa site satmadığı paketi gösterir
        (`test/landing-paket-matrisi.test.js` üçünü karşılaştırıyor). */
  {
    id: "yapay-zeka-danismanlik",
    ad: "SEO + AI SEO Paketi",
    kitle: "KOBİ'ler ve büyüyen markalar",
    /* 08-15: 08-12'de konan geçici ₺1 test fiyatı geri alındı, liste fiyatı.
       ⚠️ Katalogla (`config/plans.js` → `priceTRY`/`indirimliTRY`) EŞİT olmak
          zorunda; `test/billing-landing-fiyat.test.js` şart koşuyor, tek
          taraflı değiştirilemez.
       ⚠️ Geri almayı tetikleyen şey Google Ads dönüşümüydü: değer katalogtan
          okunuyor, ₺1 kalsaydı her satış Ads'e `value: 1` gider ve teklif
          optimizasyonu ROAS'ı yanlış öğrenirdi. Gerekçenin tamamı
          `config/plans.js`teki aynı pakette yazılı. */
    /* ⚠️ 2026-09-20: 9.990 -> 10.000. `config/plans.js` -> `priceTRY` ile
       EŞİT olmak zorunda (`test/billing-landing-fiyat.test.js`); ekranda
       görünen büyük rakam bunun %90'ı, yani 9.000. */
    ayl: 10000,
    ikon: "/img/plan-lego-3.webp",
    cta: { et: "Hemen başla", href: "/register?paket=yapay-zeka-danismanlik" },
    /* ⚠️⚠️ MERDİVEN BİR ÜST BASAMAĞA BAĞLI. Bu satır "SEO Paketi'ndeki her
       şey" diyordu ve o paket 2026-09-07'de kaldırıldı: kart, var olmayan bir
       pakete atıf yapıyordu (canlıda görüldü). Basamak artık kendinden önceki
       kartın adını söylüyor. Nöbetçi: `test/landing-paket-merdiveni.test.js`. */
    populer: true,
    /* ⚠️⚠️ BU KADEMENİN ASIL FARKI ARTIK "AI ÖLÇÜMÜ VAR" DEĞİL, "OTOMATİK VE
       BOL": alt kademe de ölçüyor (ayda 2, talep üzerine). Kart bu yüzden
       otomasyonu ve kotayı yazıyor; "AI motorlarında alıntılanma" maddesi
       kaldırıldı, çünkü o artık SEO paketinde de var ve fark anlatmıyordu.
       ⚠️ Rakip sayısı da yazılı: alt kademe 3, bu kademe 25. Kümülatif başlık
          sayıları taşımıyor, o yüzden büyüyen limit kartta görünür olmalı.
       ⚠️ Sayılar katalogla eşit olmak zorunda (`config/plans.js` → PRO
          `manualScans:30`, `RAKIP_HEPSI:25`); nöbetçi test ikisini de
          karşılaştırıyor. */
    ozet: [
      "8 AI motorunda ölçüm",
      "AI görünürlük skoru",
      "3 site",
      "Site başına 25 rakip takibi",
      "Ayda 550 kredi",
      "Haftalık otomatik AI taraması",
      "Haftalık otomatik SEO taraması",
      "Genel SEO çalışması",
      "Rakipleri sizin yerinize bulma",
      /* "(JSON-LD · llms.txt)" EKİ 2026-09-14'te KALKTI (ziyaretçi
         değerlendirmesi): karar anında açıklanmayan yabancı terimdi. Eski
         madde, geri almak için: "Tanıtım kodlarını siteye yayınlama (JSON-LD ·
         llms.txt)". Aynı değişiklik Pro ve Ajans kartlarında ve `Pricing.tsx`
         matris satırında.
         Dayanak (maddenin kapsamı değişmedi): `config/plans.js:218` FREE
         `injector: false`, `:254` PRO ve `:288` AGENCY `injector: true`;
         eklenti indirme ucu `routes/edge.js:39` (`requirePlanFeature`).
         Teknik adların Türkçe açıklaması kartın değil SSS'in işi ve girdi
            VAR: `lib/sss.ts` `satin-alma-siteme-ne-kuruluyor` (JSON-LD ve
            llms.txt adlarıyla, /sss sayfasında). Teknik adları karta geri
            koyma; girdi bir gün kalkarsa açıklamayı yine SSS'e yaz. */
      "Tanıtım kodlarını siteye yayınlama",
      "İçerik taslağı üretimi",
      "Öncesi ve sonrası",
    ],
    yok: null,
  },
  {
    /* ⚠️ "SEO + AI SEO Paketi Pro" İDİ. "Pro" bu kademenin ne kattığını
       söylemiyordu (günlük tarama + öncelikli destek; o gün bir de "geniş
       içerik kapsamı" sayılıyordu, 2026-09-14'te karşılıksız olduğu için
       karttan kalktı) ve dört kelime kartta iki satıra sarıyordu. "Kurumsal"
       hepsini birden ima ediyor.
       ⚠️ 5. KADEMEDEN AYRIMI KORU: Kurumsal = kendi markası için yaptıran
          şirket, Ajans Ortaklığı = müşterisine satan ajans (25 site ve kendi
          markasıyla paylaşılan rapor onda). İkisini "kurumsal" diye
          birleştirme.
          Bu not 2026-09-14'e kadar ayrımı "çok kiracılı panel +
             white-label" diye anlatıyordu. Birincisinin kodda Ajans'a özel
             karşılığı yok, ikincisi yalnız paylaşılan raporu kapsıyor;
             gerekçeler Ajans kartının maddeleri arasında. */
    id: "kurumsal-danismanlik",
    ad: "SEO + AI SEO Paketi Pro",
    kitle: "Büyük ve kurumsal şirketler",
    /* ⚠️ 2026-09-20: 14.999 -> 15.000; ekrandaki indirimli rakam 13.500. */
    ayl: 15000,
    ikon: "/img/plan-lego-4.webp",
    cta: { et: "Hemen başla", href: "/register?paket=kurumsal-danismanlik" },
    /* ⚠️ "Günlük tarama" İDİ, neyin günlük olduğu belirsizdi; katalogda karşılığı
       `taramaSikligi:'GÜNLÜK'` ve o alan ATIF (AI) taramasını sürüyor. */
    ozet: [
      "8 AI motorunda ölçüm",
      "AI görünürlük skoru",
      "3 site",
      "Site başına 25 rakip takibi",
      "Ayda 1.100 kredi",
      "Günlük otomatik AI taraması",
      "Haftalık otomatik SEO taraması",
      "Genel SEO çalışması",
      "Rakipleri sizin yerinize bulma",
      "Tanıtım kodlarını siteye yayınlama",
      "İçerik taslağı üretimi",
      "Öncesi ve sonrası",
      /* "Daha geniş içerik kapsamı" MADDESİ 2026-09-14'te KALKTI (ziyaretçi
         değerlendirmesi). Kodda karşılığı yok: bu paket ile temel paket aynı
         kademe ve içerik kotası aynı (`config/plans.js:255` PRO
         `contentDrafts: 30`); bu paketin kısıtları yalnız `injector` ve günlük
         sıklık (`config/plans.js:432`). Tek iz bir yorumdu
         (`config/plans.js:422`). Geri almak için madde buraya, "Öncelikli
         destek"ten önceye yazılır; önce katalogda bir karşılığı olmalı. Matris
         satırı da aynı turda silindi.
         Kart artık 13 madde, temel paket 12: `test/landing-paket-merdiveni`
            üst paketin listesinin alttakinden kısa olmamasını istiyor.
         "Öncelikli destek" maddesinin de katalogda bir alanı yok (elle
            verilen bir hizmet olabilir). Bu tur ona dokunmadı; karar
            kullanıcıda. */
      "Öncelikli destek",
    ],
    yok: null,
  },
  {
    ad: "Ajans Ortaklığı",
    kitle: "Ajanslar ve dev kuruluşlar",
    ayl: null,
    ikon: "/img/plan-lego-5.webp",
    cta: { et: "Teklif al", href: "#iletisim" },
    ozet: [
      "8 AI motorunda ölçüm",
      "AI görünürlük skoru",
      "25 site",
      "Site başına 25 rakip takibi",
      "Ayda 5.500 kredi",
      "Haftalık otomatik AI taraması",
      "Haftalık otomatik SEO taraması",
      "Genel SEO çalışması",
      "Rakipleri sizin yerinize bulma",
      "Tanıtım kodlarını siteye yayınlama",
      "İçerik taslağı üretimi",
      "Öncesi ve sonrası",
      "Öncelikli destek",
      /* 2026-09-14 (ziyaretçi değerlendirmesi): ÜÇ MADDE KALKTI, BİRİ
         YENİDEN ADLANDI. Landing backend ile çelişiyordu, landing backend'e
         uyduruldu. Geri almak için eski maddeler sırasıyla: "Daha geniş içerik
         kapsamı", "Çok kiracılı panel", "Ekip & roller", "White-label rapor".
         · Daha geniş içerik kapsamı: gerekçe Pro kartında; bu kademede de
           içerik için ayrı bir kapsam alanı yok, kota zaten yukarıda yazılı.
         · Çok kiracılı panel: Ajans'a özel bir panel yok. Site seçici her
           pakette var (`panel/05-genel-bakis.js:1608`), erişim çalışma alanı
           genelinde (`middleware/auth.js:290-291`). Koddaki gerçek fark site
           hakkı, o da yukarıdaki site maddesinde.
         · Ekip & roller: davet her pakette açık, paket kapısı yok
           (`routes/auth.js:120`, `controllers/authController.js:624-660`);
           rol listesinde yalnız ADMIN ve CLIENT var
           (`prisma/schema.prisma:92-95`) ve davetli hep CLIENT
           (`controllers/authController.js:710`).
         · White-label rapor, aşağıdaki adla: marka ayarı yalnız AGENCY'de
           (`controllers/authController.js:497-503`) ve marka giriş
           gerektirmeyen paylaşılan rapora işleniyor
           (`services/growth/sharedReport.js:1-8`, `:34-40`; alanlar
           `prisma/schema.prisma:934-937`). Paylaşılan raporun kendisi her
           pakette açık (`routes/insights.js:138-145`), maddenin ayırt ettiği
           şey MARKA. Markalı panel, kendi alan adı ya da müşteri girişi YOK;
           yazma.
         Ajans teklifinde bunlar elle veriliyorsa kullanıcı söylesin, o
            durumda somut tanımla geri gelir. Matris satırları da aynı turda
            değişti (`Pricing.tsx` MATRIS). */
      "Kendi markanızla paylaşılan rapor",
    ],
    yok: null,
  },
];
