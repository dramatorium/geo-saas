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
   ⚠️ BURAYA FİYAT YAZMA. Bu not bir tur boyunca eski merdiveni
      (₺7.500 / 10.000 / 15.000) anlatıyordu; gerçek liste 10.000 / 15.000 /
      20.000 ve aşağıdaki `ayl` alanlarında yazılı. İkinci bir yere yazılan
      fiyat bu dosyada iki kez sürüklendi. */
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
       ⚠️⚠️ DEĞİŞTİRİRSEN BEŞ YERİ BİRDEN DEĞİŞTİR: buradaki `ad`, SEO kartının
          `devam` metni ("Test et'teki her şey"), `Pricing.tsx` → `SUTUNLAR`
          başlığı, `public/llms.txt` + `public/llms-full.txt` plan satırı ve
          `panel/02-hesap.js` → `PLAN_ADI.FREE`.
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
       butona değil üstüne konuldu ("Ücretsiz AEO ve GEO Raporunuzu bugün alın"
       41 karakter, dar kartta butonu üç satıra bölüyordu).
       ⚠️ Alan opsiyonel: diğer kartlarda `undefined`, o yüzden onlarda hiçbir
          şey render edilmiyor ve buton hizası bozulmuyor (kartlar `flex-col`
          + butonda `mt-auto` yok ama kart yüksekliği grid'den geliyor;
          ölçüldü, beş butonun üstü aynı hizada). Yeni bir karta eklersen
          hizayı YENİDEN ÖLÇ.
       ⚠️ "AEO ve GEO" ikilisi Odak bölümüyle tutarlı; orada da iki terim
          birlikte anlatılıyor. Birini kaldırırsan diğerine de bak. */
    teklif: "Ücretsiz AEO ve GEO Raporunuzu bugün alın",
    devam: null,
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
    /* ⚠️⚠️ MOTOR SAYISI PAKETE BAĞLI (09-03 kullanıcı kararı). Burada "8" yazıyordu
       ve ücretsiz kademe artık 2 motor kullanıyor: satılan ile verilen ayrışıyordu.
       Sayı `config/plans.js` -> `motorTavani` ile birebir olmak zorunda;
       `test/landing-motor-sayisi.test.js` bunu kolluyor. */
    /* ⚠️ 2026-09-07: 2 -> 3. Ücretsiz pakete Google AI Mode eklendi (kullanıcı
       kararı); `config/plans.js` -> FREE `motorlar` listesi açık liste, sayı da
       o listenin uzunluğu. */
    ozet: ["3 AI motorunda ölçüm", "AI görünürlük skoru", "1 rakip takibi", "Ömür boyu 1 ölçüm"],
    /* ⚠️ İKİ MADDE, ÇÜNKÜ İKİ AYRI ŞEY EKSİK. Rakip KEŞFİ (adayları bizim
       bulmamız) ücretli: istek başına arama-destekli bir LLM çağrısı yakıyor
       (`config/plans.js` → `competitorDiscovery`, FREE'de false). Ücretsiz
       kullanıcı rakibinin adresini kurulumda elle yazıyor; panel de tam
       bunu söylüyor, yani iki yüzey aynı cümleyi kuruyor. */
    yok: ["Tanıtım kodlarını siteye yayınlama yok", "Rakipleri sizin yerinize bulma yok"],
  },
  {
    id: "seo-danismanlik",
    ad: "SEO Paketi",
    kitle: "Kuruluş aşamasındaki ekipler",
    ayl: 10000,
    ikon: "/img/plan-lego-2.webp",
    cta: { et: "Hemen başla", href: "/register?paket=seo-danismanlik" },
    /* ⚠️⚠️ İKİ TURDA İKİ FARKLI KARAR, BU İKİNCİSİ (kullanıcının birebir sözü:
       "SEO pakette ai ölçüm olmalı freedeki gibi"). Birinci turda bu kart
       "AI görünürlük ölçümü yok" diyordu ve `devam` kaldırılmıştı, çünkü
       katalog o gün `aiVisibility:false` taşıyordu. Karar reddedildi: ₺0
       Deneme ölçüp ₺10.000'lik paketin hiç ölçmemesi merdiveni ters çeviriyordu.
       Bugünkü model: ÖLÇÜM VAR, SINIRLI (ayda 2, `config/plans.js` →
       `seo-danismanlik.limitler.manualScans`) ve OTOMATİK DEĞİL
       (`otomatikAiTaramasi:false`; haftalık nöbet bu pakette teknik SEO
       taraması koşturuyor).
       ⚠️ Bu yüzden "Deneme'deki her şey +" başlığı GERİ GELDİ ve doğru: Deneme
          ömür boyu 1 ölçüm veriyor, bu paket ayda 2 veriyor. */
    devam: "Test et'teki her şey",
    ozet: [
      "Genel SEO çalışması",
      "Ayda 2 AI görünürlük ölçümü",
      "Haftalık otomatik SEO taraması",
      "1 rakip takibi",
      "Rakipleri sizin yerinize bulma",
      /* ⚠️ 09-03 kullanıcı kararı: içerik üretimi ve siteye yayınlama bu pakete
         AÇILDI. Paket "sorunları görürsün ama düzeltemezsin" diyordu; kartın
         `yok` listesindeki "yayınlama yok" satırı da aynı turda kalktı. */
      "Ayda 15 içerik üretimi",
      "Bulunan eksikleri sitenize yayınlama",
    ],
    /* ⚠️ DEPLOY YOK — kullanıcı açıkça belirtti. Bu kademe insan işi; yapısal
       sinyal deploy'u (injector) GEO tarafı ve üst kademelerde.
       ⚠️ OTOMATİK AI TARAMASI DA YOK: ölçüm talep üzerine çalışıyor. Bunu
          yazmazsak müşteri haftalık AI takibi satın aldığını sanır; üst pakete
          geçmenin başlıca sebebi tam olarak bu (haftalık nöbet + trend).
       ⚠️ NE OLMADIĞINI DA YAZ: yazmazsak ₺5.000'lik farkın nedeni anlaşılmıyor.
          Fark büyüdükçe bu kural daha da geçerli. */
    /* ⚠️⚠️ "Tanıtım kodlarını siteye yayınlama yok" SATIRI KALDIRILDI (09-03):
       enjektör bu pakete açıldı ve cümle yalan hâle gelmişti. Geri koymadan
       önce `config/plans.js` -> `seo-danismanlik` övergüsüne bak.
       ⚠️ NE OLMADIĞINI YAZMA KURALI DURUYOR: fark artık AI ölçümünde
          (otomatik tarama + rakip AI ölçümü) ve üretim hacminde. */
    yok: ["Otomatik AI taraması yok, ölçümü siz başlatırsınız", "Rakiplerinizin AI görünürlüğü ölçülmez"],
  },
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
    ayl: 15000,
    ikon: "/img/plan-lego-3.webp",
    cta: { et: "Hemen başla", href: "/register?paket=yapay-zeka-danismanlik" },
    devam: "SEO Paketi'ndeki her şey",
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
      "Haftalık otomatik AI taraması",
      "Ayda 30 AI görünürlük ölçümü",
      "Tanıtım kodlarını siteye yayınlama (JSON-LD · llms.txt)",
      "Öncesi ve sonrası",
      "25 rakip takibi",
    ],
    yok: null,
  },
  {
    /* ⚠️ "SEO + AI SEO Paketi Pro" İDİ. "Pro" bu kademenin ne kattığını
       söylemiyordu (geniş içerik kapsamı + günlük tarama + öncelikli destek)
       ve dört kelime kartta iki satıra sarıyordu. "Kurumsal" üçünü birden
       ima ediyor.
       ⚠️ 5. KADEMEDEN AYRIMI KORU: Kurumsal = kendi markası için yaptıran
          şirket, Ajans Ortaklığı = müşterisine satan ajans (çok kiracılı
          panel + white-label onda). İkisini "kurumsal" diye birleştirme. */
    id: "kurumsal-danismanlik",
    ad: "SEO + AI SEO Paketi Pro",
    kitle: "Büyük ve kurumsal şirketler",
    ayl: 20000,
    ikon: "/img/plan-lego-4.webp",
    cta: { et: "Hemen başla", href: "/register?paket=kurumsal-danismanlik" },
    devam: "SEO + AI SEO Paketi'ndeki her şey",
    /* ⚠️ "Günlük tarama" İDİ, neyin günlük olduğu belirsizdi; katalogda karşılığı
       `taramaSikligi:'GÜNLÜK'` ve o alan ATIF (AI) taramasını sürüyor. */
    ozet: ["Daha geniş içerik kapsamı", "Günlük otomatik AI taraması", "Öncelikli destek"],
    yok: null,
  },
  {
    ad: "Ajans Ortaklığı",
    kitle: "Ajanslar ve dev kuruluşlar",
    ayl: null,
    ikon: "/img/plan-lego-5.webp",
    cta: { et: "Teklif al", href: "#iletisim" },
    devam: "SEO + AI SEO Paketi Pro'daki her şey",
    ozet: ["Çok kiracılı panel", "Ekip & roller", "White-label rapor", "Müşteri sayısına göre kapsam"],
    yok: null,
  },
];
