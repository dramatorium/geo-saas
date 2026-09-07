/**
 * Server-side billing catalog.
 *
 * Client-supplied prices, limits, or plan values are never trusted. Checkout
 * and provisioning always resolve packageId through this catalog.
 */

/* ⚠️ `contentDrafts` (08-14): içerik taslağı üretimi GERÇEK LLM parası harcıyor
   (site metni çıkarımı + tek üretim çağrısı). Uç eskiden ne plan ne kota kapısı
   taşıyordu; ömür boyu 1 tarama hakkı olan FREE hesap "Toplu taslak" düğmesine
   arka arkaya basarak sınırsız üretim tetikleyebiliyordu.
   ⚠️⚠️ BİRİMİ "ÜRETİM", "TASLAK" DEĞİL (08-14 ikinci tur, denetim bulgusu).
   Bir üretim çağrısı `TASLAK_URETIM_BASINA_TAVAN` kadar taslak yaratır, yani
   PRO'nun 30'u = ayda 30 üretim = en fazla 90 taslak. Sayacı taslağa çevirmedik
   çünkü PARA ÜRETİM BAŞINA yanıyor (üretim başına 1 site çıkarımı + 1 LLM
   çağrısı; taslak sayısı aynı çağrının içinde). Panelde "10 / 30 taslak" yazan
   etiket yanlıştı; kullanım yanıtı artık birimi kendisi söylüyor
   (`services/billing/usageService.js` → `getWorkspaceUsage().contentDrafts.unitLabel`).
   FREE 0 = ücretli özellik (requirePlanFeature falsy'de 403 verir); ücretli
   kademelerde manuel tarama ile AYNI sayı ama AYRI kova, çünkü müşterinin
   sattığımız "manuel tarama" hakkını taslak üretimiyle yemesi şikâyet konusu
   olurdu (COMPARISON'da ortak kova bilinçli, orada ikisi de tarama).
   ⚠️ `taramaSikligi` kademede HER ZAMAN 'HAFTALIK'; 'GÜNLÜK' yalnız Kurumsal
   PAKETİNDE var (aşağıdaki `limitler`). Zamanlayıcı bu alana bakıyor
   (`services/scheduler/dailyScanHeartbeat.js`), yani artık gösterim değil. */
/* Bir içerik-taslağı ÜRETİMİNİN yaratabileceği en fazla taslak sayısı.
   Burada duruyor (services/content/contentDrafts.js'te değil) çünkü hem üretici
   hem kullanım/kota yanıtı okuyor; contentDrafts ↔ usageService arasında karşılıklı
   import (döngü) kurmamak için tek ev bu katalog. */
export const TASLAK_URETIM_BASINA_TAVAN = 3;

/* ───── "HEPSİ" = SONLU BİR SAYI (08-14, rakip kararı) ─────
   Ürün kararı: `yapay-zeka-danismanlik` ve `kurumsal-danismanlik` paketlerinde
   rakip sayısı "hepsi". Kodda BUNU SONSUZ YAPMADIK; gerekçeler ölçüldü:
     ⚠️ `Infinity` JSON'da `null`a dönüyor (`JSON.stringify(Infinity) === 'null'`).
        Limitler panele `/api/tenants/:id` → `planAccess.limits` ve
        `/api/billing/status` → `usage.limits` ile aynen gidiyor; panel aynı alanı
        bazen sayı bazen null görürdü.
     ⚠️ `Number.MAX_SAFE_INTEGER` (usageService'in zamanlanmış tarama için
        kullandığı gösterim) JSON'da sağlam ama `slice(0, MAX)` demek "istekte ne
        gelirse hepsini al" demek: 10.000 satırlık bir gövde 10.000 Competitor
        kaydı + 10.000 tarama işi açardı.
     ⚠️ `0`ı "sınırsız" yapmak İMKÂNSIZ: bu depoda 0 = "hak yok" ve kapılar
        (`middleware/planAccess.js`, `services/billing/usageService.js` →
        `sayisalKota`) 0'ı kapalı sayıyor.
   ÖLÇÜLEN GERÇEK TAVANLAR (bugünkü kod, tahmin değil):
     - otomatik keşif           : en fazla 3 aday (`services/analytics/discoveryEngine.js`)
     - karşılaştırma işi        : yalnız İLK 3 rakibi skorluyor
                                  (`services/analytics/competitorEngine.js` → `slice(0, 3)`)
     - Rakipler ekranı / insights: TAVANSIZ (tarama bitmiş her Competitor satırı)
     - haftalık nöbet           : her Competitor satırı için ayrı atıf taraması
   MALİYET (rakip BAŞINA, haftalık nöbette): 5 sorgu × etkin motor sayısı sağlayıcı
   çağrısı. Prod'da 8 motor tanımlı (Gemini, OpenAI, Perplexity, Claude, AI
   Overview, AI Mode, Copilot, Grok) → rakip başına ~40 çağrı/hafta. 25 rakip =
   ~1.000 çağrı/hafta/site. Sayıyı büyütmeden önce bu çarpımı yeniden yap.
   ⚠️ FREE'de haftalık nöbet zaten kapalı (`scheduledScans:false` →
      `enqueueScheduledCitationScan` rezervasyon alamıyor), yani FREE'nin 1 rakibi
      YALNIZ kurulumda bir kez taranıyor, her hafta değil. */
export const RAKIP_HEPSI = 25;

/* ⚠️ `boostRuns` (08-14 üçüncü tur): Boost/varlık ÜRETİMİ de gerçek LLM parası
   harcıyor ve taslak üretiminde kapatılan sınıf burada AÇIK kalmıştı.
   ÖLÇÜM (enstrümante koşum, sahte sağlayıcı + sahte site; tahmin değil):
     - asset-gen işi (variation YOK) : 1 LLM `generate` (llms.txt) + 9 HTTP çekim
       (robots.txt + 2 sitemap adayı + 6 sayfa; `MAX_SITEMAP_PAGES=6`).
     - asset-gen işi (variation VAR) : 2 LLM çağrısı (varyant anahtar kelime +
       llms.txt) + aynı 9 çekim.
     - haftalık nöbette içerik değiştiyse ek 1 LLM (`refreshTenantFaqs`) + 9 çekim
       (`monitorTenantContent` kendi taramasını yapıyor, asset işi bir daha tarıyor).
     - trend yolu re-boost açarsa ek 1 LLM (`aiStrategist.decideStrategy`).
   Yani tek bir haftalık tur, tenant başına 2-3 LLM çağrısı + ~19 sayfa çekimi
   demek ve bu, ömür boyu 1 tarama hakkı olan FREE hesapta da HER HAFTA dönüyordu.
   ⚠️ BİRİM "ÜRETİM KOŞUSU" (asset-gen işi), varlık sayısı değil: para koşu
      başına yanıyor (bir koşu JSON_LD + LLMS_TXT + META_TAGS'i birlikte yazar).
   ⚠️ FREE 0 = ücretli özellik. FREE'de `scheduledScans:false` ve `injector:false`
      zaten var, yani FREE hesabın haftalık yeniden üretilen varlığı dağıtması
      mümkün değil; üretmek saf maliyetti. Kurulumda üretilen İLK varlık seti
      etkilenmez: `source:'ONBOARDING'` bu kotadan MUAF, çünkü o koşu site
      slotuyla (ONBOARDING kovası) zaten ölçülüyor ve yeni kullanıcı ilk günden
      JSON-LD + llms.txt'siz kalmamalı (bkz. services/boost/boostQuota.js).
   ⚠️ PRO 30 / AGENCY 300 tavanları ölçülen tüketimin üstünde: nöbet tenant
      başına haftada en fazla 1 koşu açıyor (içerik değiştiyse trend re-boost'u
      `suppressReboost` ile susuyor), yani PRO 3 site × ~4,3 hafta ≈ 13,
      AGENCY 25 site × ~4,3 ≈ 108. Tavan normal kullanımı kesmez, kaçak döngüyü
      (retry fırtınası, elle kuyruğa basma) keser. */
/* ⚠️⚠️ RAKİP TAKİBİ İKİ AYRI ANAHTAR (08-14, ürün kararı + maliyet ölçümü):
     `competitorsPerSite` (SAYI)      : kaç rakip TAKİP edilebilir.
     `competitorDiscovery` (BAYRAK)   : rakipleri BİZ mi buluyoruz (LLM parası).
   Neden ayrıldı: karar "FREE pakette sadece ilk 1 rakip görünmeli" idi. Sayıyı
   1 yapmak tek başına `POST /api/tenants/discover-competitors` ucunu da FREE'ye
   AÇARDI, çünkü o uç `competitorsPerSite`e bakıyordu ve falsy kontrolü (0)
   kapıyı tutan tek şeydi.
   ÖLÇÜM (enstrümante koşum, sahte sağlayıcı; gerçek motora çıkılmadı): keşif ucu
   istek başına 1 `generate(..., { grounding:true })` = Google Search grounding'li
   1 Gemini çağrısı; Gemini 429/5xx verirse OpenAI arama modeli
   (arama fiyatlı) ile 1 çağrı daha. Uçta KOTA YOK, yalnız 30/dk'lık JWT hız
   sınırı var → tek FREE hesap teoride 43.200 aramalı çağrı/gün açabilirdi.
   Bu, `contentDrafts` ve `boostRuns`ta üç turdur kapatılan kaçağın aynısı, o
   yüzden keşif FREE'de KAPALI; elle eklenen 1 rakip AÇIK (o bedava).
   ⚠️ Elle eklenen rakip de bedava DEĞİL, sadece FIRSAT MALİYETİ farklı: kurulumda
      rakip başına bir baseline atıf taraması kuyruğa giriyor (5 sorgu × etkin
      motor). FREE'de bu ömür boyu bir kez olur (1 site + zamanlanmış tarama yok).
   ⚠️ Kademede "hepsi" = `RAKIP_HEPSI`; paket daraltması `BILLING_PACKAGES`te
      (`seo-danismanlik` → 3). Kademeyi düşürürsen paket onu geri açamaz. */
/* ⚠️⚠️ AI ÖLÇÜMÜ İKİ AYRI ANAHTAR (08-14, ÜRÜN KARARI, İKİNCİ TUR).
   Kullanıcının SON kararı birebir: **"SEO pakette ai ölçüm olmalı freedeki gibi"**.
   Bir önceki tur "SEO paketinde AI ölçümü YOK" diye kurulmuştu ve reddedildi;
   merdivenin monoton olmaması (₺0 FREE ölçüyor, ₺10.000 SEO ölçmüyor) kabul
   edilmedi. Yeni kural: SEO paketi AI ölçümünü ALIR ama FREE gibi SINIRLI alır.

     `aiVisibility` (BAYRAK)        : AI görünürlük ölçümü BU PLANDA VAR MI.
        Üç kademede de `true`; bugün hiçbir paket kapatmıyor. Kapıların sorduğu
        soru bu: manuel atıf taraması, rakip atıf kıyası, insights'ın AI alanları.
        ⚠️ SİLME: FREE kotası bitmiş kullanıcı ve ileride "ölçümsüz" bir paket
           için tek kapı bu; `aiVisibilityLocked` sözleşmesi de buna bağlı
           (panel ona göre yazıldı, bkz. controllers/insightsController.js).
     `otomatikAiTaramasi` (BAYRAK)  : ATIF taraması HAFTALIK/GÜNLÜK NÖBETTE
        kendiliğinden koşar mı. `seo-danismanlik` bunu `false` yapıyor: o pakette
        AI ölçümü TALEP ÜZERİNE (manuel tarama) çalışıyor, nöbet ise teknik SEO
        taraması koşturuyor (`services/scheduler/nobetKapisi.js` → `olcumModu`).
        ⚠️ AYRI BAYRAK ŞART: tek bayrakla "ölçüm var ama otomatik değil" hâli
           ifade edilemiyordu; `aiVisibility`ye bakan nöbet, SEO paketine haftada
           240 ücretli çağrı açardı (ölçüm aşağıda).
     `rakipAiOlcumu` (BAYRAK)       : RAKİPLERİN atıf skoru ölçülüyor mu (rakip
        başına ayrı tarama). `seo-danismanlik`te `false`.
     `taramaTekrari` (SAYI)         : bir sorgunun MOTOR BAŞINA kaç kez sorulacağı
        (`runsPerQuery`). Kademe 3, `seo-danismanlik` 2. Paket yalnız KISAR
        (`Math.min`), yani buraya 5 yazmak tekrar sayısını artırmaz.
   ÖLÇÜLEN MALİYET (sayaç stub'ı, gerçek motora çıkılmadı; prod'da 8 motor):
     tenant atıf taraması = 5 sorgu × 3 tekrar × 8 motor = 120 sağlayıcı çağrısı
     rakip baseline       = 5 sorgu × 1 tekrar × 8 motor = 40 çağrı (rakip başına)
     kurulum anı          = 120 + (3 rakip × 40) = 240 çağrı, TEK SEFER
     otomatik nöbet açık  = 240 çağrı/HAFTA/site (yani ayda ~1.030)
   ⚠️⚠️ SEO PAKETİNDE TARAMA BAŞINA MALİYET DE DÜŞÜRÜLDÜ (kullanıcı: "seo'da
      çağrıyı azaltsak"). DÖRT KALDIRAÇ ÖLÇÜLDÜ, YALNIZ BİRİ UYGULANDI:
      ✔ UYGULANDI, rakip AI baseline YOK (`rakipAiOlcumu:false`)
          → 3 rakip × 40 = 120 çağrı tasarrufu (tarama başına 240 → 120) ve
            tenant'ın KENDİ skorunun kalitesine ETKİSİ SIFIR. Kalite bedeli
            olmayan tek kaldıraç bu olduğu için önce o seçildi.
          → Rakip kıyası kaybolmuyor, SEO tarafından geliyor
            (`…/competitor-seo`: on-page + SERP + teknik crawl; rakip başına
            1 HTTP çekimi, LLM yok). Kaybolan tek veri "rakip AI'da ne kadar
            alıntılanıyor".
      ✘ UYGULANMADI, tekrar 3 → 2 (`taramaTekrari`): 120 → 80 çağrı kazandırırdı.
          ÖLÇÜLEN BEDEL (Wilson %95, havuzlanmış): gerçek %50'de bant 18 → 21
          puan, gerçek %20'de 14 → 17 puan, MOTOR BAŞINA kırılımda 45 → 53 puan.
          KARAR: 40 çağrı için ürünün en çok bakılan kartını (motor kırılımı)
          bulanıklaştırmaya değmez; birinci kaldıraç zaten maliyeti yarıya
          indirdi. Ayrıca eşit tekrar, paket değiştiren müşterinin ESKİ SKORUYLA
          kıyaslanabilirliğini koruyor (bu depoda motor-seti tuzağı tam olarak
          bu sınıftan). Mekanizma KODDA DURUYOR (kademe 3, paket kısabilir) ve
          kısılırsa panel `measurementScope.narrowedByPlan` ile söylüyor; maliyet
          fırlarsa kaldıraç hazır, sessiz uygulanamaz.
          ⚠️ Tekrar 1 ölçüldü ve ELENDİ: bant 30 puana (motor başına 65) çıkıyor,
             o sayı "ölçüm" adını hak etmiyor.
      ✘ UYGULANMADI, sorgu 5 → 3: yalnız 48 çağrı kazandırıyor ama ürünün ANA
          DEĞERİNİ ("hangi sorguda kaybediyorsun") %40 kısıyor. Kötü takas.
          ⚠️ Sorgu sayısının ZATEN TAVANI VAR: `controllers/queryController.js`
             → `MAX_USER_QUERIES = 8`, yani müşteri listeyi büyütüp maliyeti
             sınırsız artıramıyor (en kötü hâl 8 sorgu).
      ✘ UYGULANMADI, motor 8 → 3: 75 çağrı kazandırırdı, KIYASLANABİLİRLİĞİ
          BOZUYOR (kullanıcı bu riski almadı). Bu depoda ölçülmüş tuzak
          (2026-06-17): motor seti eksilince skor %38'den %20'ye "düştü"
          sanıldı, gerçekte kota bitmişti. Paket kaynaklı daraltma aynı hatayı
          KALICI yapardı: müşteri üst pakete geçince skoru artmış ya da azalmış
          gibi görünür, yükseltme kararını yanlış veriye dayandırırdı.
   PAKET FARKI (bu ayrımın satış karşılığı, aylık ve site başına):
     SEO Paketi  : 2 manuel tarama × 120 = 240 çağrı/ay/site (otomatik YOK;
                         5 sorgu varsayımıyla, tavan 8 sorguda 384)
     Yapay Zeka/Kurumsal: haftalık otomatik (120 + 3 rakip × 40) ≈ 1.030
                         çağrı/ay/site + 30 manuel tarama hakkı
     → site başına ~4,3 kat fark; üst pakete geçme sebebi (otomatik haftalık
       ölçüm + rakip AI ölçümü + öncesi/sonrası + deploy) duruyor.
   ⚠️ FREE (₺0) hâlâ ömür boyu 1 tarama alıyor (`manualScanPeriod:'LIFETIME'` +
      `scheduledScans:false`) ve RAKİP baseline'ı da alıyor: "rakibin %70, sen
      %20" karşılaştırması dönüşümü sağlayan şey ve ömürde BİR KEZ oluyor. SEO
      paketinde aynı satır AYLIK TEKRARLAYAN maliyet olurdu, o yüzden kapalı. */
export const PLAN_LIMITS = Object.freeze({
  FREE: Object.freeze({
    /* ⚠️⚠️ PAKET BAŞINA MOTOR TAVANI (09-03 kullanıcı kararı). Tarama, etkin
       motor listesinden (öncelik sırası: gemini, openai, perplexity, claude,
       ai_overview, ai_mode, copilot, grok) İLK `motorTavani` tanesini
       kullanıyor.
       ⚠️⚠️ BU KARAR DAHA ÖNCE REDDEDİLMİŞTİ VE GEREKÇESİ HÂLÂ GEÇERLİ, bilerek
          alındı: motor seti pakete göre değişince müşterinin skoru PAKET
          DEĞİŞTİRDİĞİNDE de değişiyor ve bu gerçek bir görünürlük değişimi
          DEĞİL. Depoda ölçülmüş tuzak (2026-06-17): motor eksilince skor
          %38'den %20'ye "düştü" sanılmıştı, gerçekte kota bitmişti.
       ⚠️⚠️ BEDELİ KARŞILANIYOR, SESSİZ DEĞİL: tarama kaydı `motorTavani` ve
          `enginesNarrowedByPlan` yazıyor, panel bunu söylüyor. Daraltmayı
          söylemeden yapmak bu üründe kabul edilemez (dürüst ölçüm satıyoruz).
       ⚠️ SIRA ANLAMLI: `ALL_ENGINES` öncelik sırasında ve tavan o sırayı
          kesiyor. Sırayı değiştiren, hangi paketin hangi motoru gördüğünü de
          değiştirir. */
    motorTavani: 3,
    /* ⚠️⚠️ AÇIK LİSTE, TAVAN DEĞİL (2026-09-07 kullanıcı kararı: "ücretsiz
       planda google ai mod da olsun"). Tavan yalnız "öncelik sırasının ilk
       N'i" diyebiliyor ve `ai_mode` o sırada 6.; tavanla vermenin tek yolu
       ücretsiz pakete altı motor açmaktı.
       ⚠️ SIRAYI DEĞİŞTİRMEK ELENDİ: `ai_mode`ı yukarı almak ÜCRETLİ paketlerin
          içeriğini de değiştirirdi (SEO paketi Perplexity'yi kaybederdi).
       ⚠️ `motorTavani` LİSTEYLE TUTARLI KALMAK ZORUNDA (3 = liste uzunluğu):
          o sayı siteye ve fiyat matrisine birebir yansıyor
          (`test/landing-motor-sayisi.test.js`) ve nöbetçi tutarlılığı da
          kolluyor.
       ⚠️⚠️ MALİYET UYARISI: `ai_mode` SerpApi üzerinden çalışıyor ve o hesap
          `ai_overview` + `copilot` ile PAYLAŞILIYOR, yani ücretsiz kayıtlar
          ücretli müşterilerle aynı kotayı yiyor. Ömür boyu 1 tarama x 5 sorgu
          x 3 tekrar = kayıt başına 15 SerpApi çağrısı. `saglayiciFreni.js`
          zaten bu sağlayıcı için yazılmıştı. */
    motorlar: ['gemini', 'openai', 'ai_mode'],
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 1,
    competitorDiscovery: false,
    injector: false,
    contentDrafts: 0,
    boostRuns: 0,
    /* Ömür boyu TEK tarama, haftalık nöbet kapalı → mıknatıs açık, tekrar yok. */
    aiVisibility: true,
    /* FREE'de zaten `scheduledScans:false`, yani otonom döngü yok. Bayrak yine de
       DÜRÜST yazılıyor (`false`): "kademede tanımlı olmayan bayrak kapalı sayılır"
       kuralının okunur hâli, ve bir gün FREE'ye nöbet açılırsa ücretli atıf
       taraması sessizce açılmasın. */
    otomatikAiTaramasi: false,
    /* FREE'nin tek taraması RAKİPLİ: "rakibin %70, sen %20" karşılaştırması
       dönüşümü sağlayan şey ve ömürde bir kez oluyor (1 rakip × 40 çağrı). */
    rakipAiOlcumu: true,
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
  PRO: Object.freeze({
    /* Kademe tavanı: tüm motorlar. Paketler bunu `motorTavani` övergüsüyle
       KISABİLİR (övergü tek yönlü, `Math.min`); büyütemez. */
    motorTavani: 8,
    sites: 3,
    manualScans: 30,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    /* "Hepsi" burada; `seo-danismanlik` bunu paket övergüsüyle 3'e KISIYOR.
       Tersi mümkün değil (`kisitlayiciBirlesim` sayı dalı `Math.min`), yani
       yeni bir paketle 3'ten fazlasını satmak istersen kademe tavanı yeterli
       olmalı, paket satırına büyük sayı yazmak işe yaramaz. */
    competitorsPerSite: RAKIP_HEPSI,
    competitorDiscovery: true,
    injector: true,
    contentDrafts: 30,
    boostRuns: 30,
    aiVisibility: true,
    /* Kademe TAVAN: `seo-danismanlik` bunu paket övergüsüyle false'a çekiyor
       (o pakette AI ölçümü var ama TALEP ÜZERİNE, nöbetten değil). */
    otomatikAiTaramasi: true,
    rakipAiOlcumu: true,
    /* TAVAN: `seo-danismanlik` 2'ye kısıyor (`Math.min`). Büyütmek istersen
       BURAYI yükselt; paket satırına büyük sayı yazmak işe yaramaz. */
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
  AGENCY: Object.freeze({
    /* Kademe tavanı: tüm motorlar. Paketler bunu `motorTavani` övergüsüyle
       KISABİLİR (övergü tek yönlü, `Math.min`); büyütemez. */
    motorTavani: 8,
    sites: 25,
    manualScans: 300,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    /* ⚠️ Eskiden 10'du; PRO "hepsi"ye çıkınca AGENCY'nin 10'da kalması ÜST
       KADEMEYİ ALT KADEMEDEN KÖTÜ yapardı (ajans 25 sitede site başına 10 rakip,
       PRO 3 sitede 25). Ajans paketi self-servis değil (teklif usulü), tavanı
       kademede eşitledik. */
    competitorsPerSite: RAKIP_HEPSI,
    competitorDiscovery: true,
    injector: true,
    contentDrafts: 300,
    boostRuns: 300,
    aiVisibility: true,
    otomatikAiTaramasi: true,
    rakipAiOlcumu: true,
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
});

/* ——— SATILAN PAKETLER — LANDING İLE BİREBİR ———
 * ⚠️⚠️ FİYAT SÜRÜKLENMESİ BU PROJEDE İKİ KEZ ISIRDI. Burada `plan-pro` ₺2.990
 *    ve `plan-agency` ₺9.990 duruyordu; landing ise ₺10.000/15.000/20.000
 *    satıyordu. Yani self-servis checkout açılsaydı müşteri ekranda ₺10.000
 *    görüp ₺2.990 ödeyecekti (ya da eşleşen paket olmadığı için hiç
 *    ödeyemeyecekti). Adlar ve fiyatlar artık `landing/src/components/
 *    sections/Pricing.tsx`teki `PAKETLER` ile birebir.
 * ⚠️⚠️ `test/billing-landing-fiyat.test.js` bu eşitliği HER KOŞUDA doğruluyor.
 *    Fiyatı burada ya da landing'de değiştirirsen test kırılır — ikisini
 *    birden güncelle. Testi silme; sürüklenmeyi yakalayan tek şey o.
 *
 * ⚠️⚠️ `plan` (iç yetki kademesi) İLE `limitler` AYRI ŞEYLER, karıştırma.
 *    Prisma'daki `Plan` enum'u FREE/PRO/AGENCY ve veritabanında kullanılıyor;
 *    landing ise 5 basamaklı bir merdiven satıyor. İkisi birebir oturmuyor:
 *    örneğin "SEO Paketi" YAPISAL SİNYAL DEPLOY İÇERMİYOR (landing
 *    matrisinde ✗) ama `PLAN_LIMITS.PRO` `injector: true` veriyor. Paketi
 *    körlemesine kademeye eşlemek, ₺10.000 ödeyen müşteriye satın almadığı
 *    injector'ı açardı. Bu yüzden her paket kendi `limitler` övergüsünü
 *    taşıyor ve `getPaketLimitleri()` onu kademenin ÜSTÜNE biniyor.
 *    `BillingSubscription.packageId` zaten kayıtlı, yani hangi paketin
 *    alındığı biliniyor.
 * ⚠️⚠️ ÖVERGÜ TEK YÖNLÜ: YALNIZ KISITLAR. `limitler` içine `injector:true`
 *    yazmak o hakkı AÇMAZ; kademe zaten vermiyorsa kapalı kalır (gerekçe ve
 *    ölçüm `kisitlayiciBirlesim` başlığında). Bir paketle yeni bir hak satmak
 *    istiyorsan önce kademeyi (`PLAN_LIMITS`) yükselt.
 * ⚠️⚠️ 08-14'E KADAR BU ÖVERGÜ HİÇBİR KAPIDA KULLANILMIYORDU. `getPaketLimitleri`
 *    yalnız `controllers/billingController.js`te GÖSTERİM için çağrılıyordu;
 *    yetki kapılarının tamamı `getPlanLimits(plan)` ile kademeye bakıyordu →
 *    `seo-danismanlik` alan müşteri PRO kademesine geçtiği için injector
 *    indirmesi ve edge anahtarı üretimi AÇILIYORDU (yukarıdaki uyarının
 *    gerçekleşmiş hâli). Artık kapılar `services/billing/planLimits.js` →
 *    `getWorkspacePlanAccess()` üzerinden ETKİN limitleri okuyor: kademe +
 *    (aboneliği terminal değilse) paketin övergüsü.
 * ⚠️ `planAllowsInjector(plan)` KASTEN SİLİNDİ: imzası yalnız kademeyi aldığı
 *    için pakete bakması imkânsızdı ve bu deliği yaratan çağrı oydu. Yeni kod
 *    workspace-farkında kapıyı kullanmak zorunda (import hatası alır).
 *
 * ⚠️⚠️ HER PAKETİN İKİ PLANI VAR — İNDİRİM MODELİ BÖYLE ÇALIŞIYOR. Landing
 *    "ilk 3 ay %10 indirim" satıyor; iyzico abonelik planı sabit tutarlı
 *    olduğu için tek planla yapılamıyor. Kurgu:
 *      GİRİŞ planı  → indirimli tutar, `recurrenceCount: 3` (3 kez çekip biter)
 *      LİSTE planı  → liste tutarı, tekrar sınırı yok
 *    3. ödemeden sonra `services/payments/abonelikYukseltme.js` aboneliği
 *    liste planına taşıyor. İkisi iyzico'da AYNI ÜRÜNÜN altında olmalı.
 * ⚠️ Referanslar kodda değil ortam değişkeninde: sandbox ve canlıda farklı.
 * ⚠️ `indirimliTRY` landing'deki `AY_CARPAN` (0,9) ile birebir olmalı;
 *    `test/billing-landing-fiyat.test.js` bunu da doğruluyor. */
export const BILLING_PACKAGES = Object.freeze({
  'seo-danismanlik': Object.freeze({
    id: 'seo-danismanlik',
    name: 'SEO Paketi',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    priceTRY: 10000,
    indirimliTRY: 9000,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_SEO_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_SEO_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: genel SEO ✓ · yapısal sinyal deploy ✗ · haftalık tarama.
       ⚠️ RAKİP 3 (08-14 ürün kararı: "seoda 3 rakip sadece"). Kademe (PRO)
          `RAKIP_HEPSI` veriyor, bu satır onu 3'e kısıyor (`Math.min`). Övergü
          TEK YÖNLÜ olduğu için burayı büyütmek hak AÇMAZ; büyütmek istersen
          kademeyi yükselt. Bu, sayı dalının canlıda İLK kullanımı: 08-14'e
          kadar hiçbir paket sayı övergülemiyordu ve `Math.min` dalı ölü koddu.

       ⚠️⚠️ 08-14 ÜRÜN KARARI, İKİNCİ TUR: "SEO pakette ai ölçüm olmalı freedeki
          gibi" (kullanıcının birebir sözü). BİR ÖNCEKİ TUR `aiVisibility:false`
          ve `manualScans:0` yazmıştı, yani bu pakette AI ölçümü HİÇ yoktu; karar
          reddedildi. Yeni kural: ÖLÇÜM VAR, SINIRLI; DÜZELTME YOK.
          Kalan kilitler kullanıcının ilk kararının ("YZ ve kurumsalda verilen
          hizmetler SEO'da kilitli olsun") karşılığı ve DEĞİŞMEDİ.

          `manualScans:2`         AYDA 2 AI görünürlük ölçümü (kademe 30 →
              `Math.min`). SAYININ GEREKÇESİ, ölçülerek:
                · bir tarama = 120 sağlayıcı çağrısı → 2 × 120 = 240 çağrı/ay/site,
                  3 site = 720/ay. Yapay Zeka paketi haftalık otomatik nöbetle
                  ~1.030 çağrı/ay/site yakıyor (+30 manuel hak), yani üst pakete
                  geçme sebebi (otomatik + trend + öncesi/sonrası) korunuyor.
                · NEDEN 1 DEĞİL: kova `COMPARISON` ile PAYLAŞILIYOR
                  (`services/billing/usageService.js` → `MANUAL_OPERATIONS`), yani
                  tek bir rakip kıyası ayın TEK ölçümünü yerdi. Ölçülmüş tuzak,
                  tahmin değil.
                · NEDEN 4 DEĞİL: 4 × 120 × 3 site = 1.440 çağrı/ay, üst paketin
                  otomatik hattına yaklaşır ve fark satılamaz hâle gelir.
                · Dönem AYLIK (kademeden gelen `manualScanPeriod:'MONTHLY'`);
                  FREE'nin LIFETIME'ı aylık abonelikte anlamsız olurdu.
          `otomatikAiTaramasi:false`  Ölçüm TALEP ÜZERİNE. Haftalık nöbet bu
              pakette atıf taraması AÇMIYOR, teknik SEO taraması koşturuyor
              (`services/scheduler/nobetKapisi.js` → `olcumModu`). Açık olsaydı
              haftada 240 ücretli çağrı = ayda ~1.030 olurdu; satılan sayı 2.
              ⚠️ `aiVisibility` BURADA YOK (bilerek): bayrak kademeden `true`
                 geliyor, yani manuel tarama / rakip atıf kıyası / insights'ın AI
                 alanları AÇIK.
          `rakipAiOlcumu:false`   Rakiplerin ATIF skoru ölçülmüyor (rakip başına
              40 çağrı; 3 rakiple 120, yani tarama maliyetinin YARISI). Rakip
              TAKİBİ duruyor (3 rakip) ve kıyas SEO tarafından geliyor:
              `GET /api/v1/insights/:id/competitor-seo` (on-page + SERP + teknik
              crawl, rakip başına 1 HTTP çekimi, LLM yok).
              ⚠️ Kurulumdaki rakip baseline taraması da kapanıyor; işlemci kapısı
                 (`citationScannerProcessor`) bunu ATLANDI olarak damgalıyor,
                 rakip satırı `PENDING` kalıyor.
          ⚠️ `taramaTekrari` ÖVERGÜSÜ BİLEREK YOK: kademe 3 aynen geçiyor. Kısma
             kaldıracı ölçüldü (120 → 80 çağrı) ama kalite bedeli seçilmedi;
             gerekçe yukarıdaki kaldıraç listesinde. Buraya `taramaTekrari: 2`
             yazmak tek satırlık bir karar, ama panelin `measurementScope.
             narrowedByPlan` yüzeyi olmadan YAPILMAMALI (daraltılmış ölçümü tam
             ölçüm gibi sunmak bu deponun tekrarlayan hatası).
          `boostRuns:0`          Boost/varlık ÜRETİMİ. Bu paket deploy satmıyor
              (`injector:false`), yani üretilen JSON-LD/llms.txt yayınlanamıyor:
              her hafta 1-2 LLM çağrısı + ~9 sayfa çekimi karşılıksız yanıyordu.
              Ürün mantığı: bu paket "neyi kaybediyorsun"u ÖLÇER, DÜZELTMESİ üst
              pakette.
              ⚠️ KURULUMDAKİ İLK ÜRETİM ETKİLENMEZ: `source:'ONBOARDING'` kotadan
                 MUAF (services/boost/boostQuota.js), müşteri llms.txt'i elle
                 kullanabilsin diye bilerek bırakıldı. Kapanan şey HAFTALIK
                 yeniden üretim.
          `contentDrafts:0`      İçerik taslağı üretimi Yapay Zeka paketinin
              vaadi ("Daha geniş içerik kapsamı" Kurumsal'ın). Landing SEO kartı
              içerik VAAT ETMİYOR, yani bugün satılmayan bir şey kapanıyor. Aynı
              "ölç ama düzeltme" ayrımı: taslak bir DÜZELTME aracı. */
    limitler: Object.freeze({
      /* ⚠️ 3 MOTOR (09-03 kullanıcı kararı). Kademe 8 veriyor, bu satır kısıyor
         (`Math.min`, tek yönlü). Daraltma tarama kaydına ve panele yazılıyor;
         gerekçe ve bedeli PLAN_LIMITS.FREE üstündeki notta. */
      motorTavani: 3,
      /* ⚠️⚠️ ENJEKTÖR AÇILDI (09-03 kullanıcı kararı). `injector: false` satırı
         KALDIRILDI, yani paket kademenin (PRO) değerini miras alıyor. Sebep:
         paket "sitendeki sorunları görürsün ama düzeltemezsin" diyordu; dört
         SEO kapısının hepsi düzeltme tarafındaydı ve ekranın denetim uçlarının
         hiçbiri zaten plana kapılı değildi.
         ⚠️ Panelde iki kartı canlandırıyor: "WordPress bağlantısı" ve
            "Yayın Kanalı". Kapalıyken ikisi de ölü duruyordu.
         ⚠️ BOOST'LA BİRLİKTE ANLAM KAZANIYOR: üretilen JSON-LD/llms.txt siteye
            enjektörle gidiyor. Biri açık diğeri kapalı olsaydı müşteri
            "üretildi ama yayınlanamıyor" ekranı görürdü. */
      taramaSikligi: 'HAFTALIK',
      /* ⚠️ RAKİP 3 -> 1 (09-03 kullanıcı kararı: "seo paketinde rakip takibi
         1 olsun"). Bu satır 08-14'te 3'e ("seoda 3 rakip sadece") çekilmişti;
         aynı sınıf karar, yeni sayı. Kademe (PRO) `RAKIP_HEPSI` veriyor, övergü
         `Math.min` ile kısıyor.
         ⚠️ Ücretsiz kademe de 1 rakip veriyor; bu iki kademe artık bu alanda
            eşit. Fark diğer kalemlerde (içerik 15, iyileştirme 5, site
            bağlantısı, aylık 2 ölçüm) duruyor. */
      competitorsPerSite: 1,
      manualScans: 2,
      otomatikAiTaramasi: false,
      rakipAiOlcumu: false,
      /* ⚠️ BOOST 0 -> 5 (09-03 kullanıcı kararı). Bir koşu JSON-LD + llms.txt +
         meta etiketleri BİRLİKTE yazıyor, yani 5 koşu ayda 5 yayın turu demek.
         Maliyet koşu başına 1-2 LLM çağrısı + 9 HTTP çekim.
         ⚠️ AI paketi 30'da kalıyor: hacim farkı üst pakete geçme sebebi. */
      boostRuns: 5,
      /* ⚠️ İÇERİK ÜRETİMİ 0 -> 15 (09-03 kullanıcı kararı). Sayaç ÜRETİM
         başına, taslak başına değil: bir üretim çağrısı en fazla
         `TASLAK_URETIM_BASINA_TAVAN` (3) taslak yaratıyor, yani 15 üretim =
         en fazla 45 taslak. Para üretim başına yanıyor (1 site çıkarımı +
         1 LLM çağrısı), o yüzden sayaç orada.
         ⚠️ AI paketi 30'da kalıyor. */
      contentDrafts: 15,
    }),
  }),
  'yapay-zeka-danismanlik': Object.freeze({
    id: 'yapay-zeka-danismanlik',
    name: 'SEO + AI SEO Paketi',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    /* 08-15: GEÇİCİ TEST FİYATI GERİ ALINDI. 08-12'de kullanıcı ödeme akışını
       gerçek bir tahsilatla denemek için bu paketi ₺1 yapmıştı; test bitti,
       liste fiyatına dönüldü (priceTRY 15000, indirimliTRY 13500, landing
       `ayl` 15000).
       ⚠️ GERİ ALMAYI TETİKLEYEN ŞEY: 08-14'te Google Ads dönüşümü bağlandı ve
          dönüşüm değeri katalogtan okunuyor (`makbuzHazirla` → `indirimliTRY`).
          Fiyat ₺1 kalsaydı o paketin her satışı Ads'e `value: 1` olarak
          giderdi; teklif optimizasyonu ROAS'ı yanlış öğrenir ve sonradan
          fiyat düzeltilse bile GEÇMİŞ dönüşümler düzelmezdi.
       ⚠️ Landing kartı (`landing/src/lib/paketler.ts` → `ayl`) bu değerle EŞİT
          olmak zorunda; `test/billing-landing-fiyat.test.js` şart koşuyor,
          tek taraflı değiştirilemez.
       ⚠️ Bir daha geçici fiyat konacaksa: iyzico plan referansları da
          (`IYZICO_AI_GIRIS_PLAN_REFERENCE`, `IYZICO_AI_LISTE_PLAN_REFERENCE`)
          o tutarla kurulmuş olmalı, yoksa abonelik yanlış tutarla çekilir. */
    priceTRY: 15000,
    indirimliTRY: 13500,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_AI_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_AI_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: yapısal sinyal deploy ✓ · öncesi/sonrası ✓ · haftalık.
       ⚠️ RAKİP ÖVERGÜSÜ YOK, BİLEREK: karar "yapay zeka danışmanlığında hepsi".
          "Hepsi" kademeden (`RAKIP_HEPSI`) geliyor; buraya sayı yazmak yalnız
          KISITLAR. */
    limitler: Object.freeze({
      /* ⚠️ 4 MOTOR (09-03 kullanıcı kararı: "geo 1. paket 4"). Kurumsal pakette
         övergü YOK, yani orası kademenin tamamını (8) alıyor. */
      motorTavani: 4, injector: true, taramaSikligi: 'HAFTALIK' }),
  }),
  'kurumsal-danismanlik': Object.freeze({
    id: 'kurumsal-danismanlik',
    name: 'SEO + AI SEO Paketi Pro',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    priceTRY: 20000,
    indirimliTRY: 18000,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_KURUMSAL_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_KURUMSAL_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: + geniş içerik kapsamı · öncelikli destek · GÜNLÜK tarama.
       ⚠️ Kademe yine PRO: çok kiracılı panel / ekip / white-label YALNIZ Ajans
          Ortaklığı'nda var ve o paket self-servis DEĞİL (teklif usulü).
       ⚠️ RAKİP ÖVERGÜSÜ YOK, BİLEREK: karar "kurumsalda da aynı" (= hepsi). */
    /* ⚠️ 'GÜNLÜK' TÜRKÇE KARAKTERLİ YAZILIR, 'GUNLUK' DEĞİL. Bu değer panelde
       ham gösteriliyor (`app.js` → `String(...).toLocaleLowerCase('tr')`) ve
       ASCII hâli ekranda "gunluk otomatik tarama" diye çıkıyordu. Kardeşi
       'HAFTALIK' doğru: Türkçe yerelde I → ı olduğu için "haftalık" veriyor.
       ⚠️ Bu alan hiçbir yerde string KARŞILAŞTIRMASINA girmiyor (yalnız
          tanım + görüntüleme); değiştirmeden önce yine de grep'le. */
    limitler: Object.freeze({ injector: true, taramaSikligi: 'GÜNLÜK' }),
  }),
});

/* Tarama sıklığı merdiveni: büyük sayı = daha çok hak. Tanınmayan bir değer
   (yazım hatası) 0 alır ve kademeye düşer, sessizce hak açmasın. */
const TARAMA_SIKLIGI_SIRASI = Object.freeze({ HAFTALIK: 1, 'GÜNLÜK': 2 });

/**
 * Paket övergüsünü kademe limitlerinin üstüne TEK YÖNLÜ uygular: paket bir hakkı
 * yalnız KAPATABİLİR/DARALTABİLİR, asla açamaz. Kademe (`Workspace.plan`) TAVAN.
 *
 * ⚠️⚠️ NEDEN TEK YÖNLÜ (08-14 ikinci tur, denetimde ÖLÇÜLDÜ): birleşim
 *    `{...taban, ...pkg.limitler}` idi ve simetrikti, yani paket kademeyi iki
 *    yönde de eziyordu. Ters ibraz / kötüye kullanım / tahsilat sorunu yüzünden
 *    FREE'ye indirilen bir müşteride ACTIVE `kurumsal-danismanlik` satırı
 *    duruyorsa ölçüm şuydu: plan=FREE → `limits.injector = true`,
 *    `taramaSikligi = 'GÜNLÜK'`, `injectorAllowed = true`. Yani injector .zip
 *    indirmesi + edge anahtarı üretimi plan düşürüldüğü hâlde AÇIK kalıyordu.
 *    (`planAllowsInjector('FREE')` döneminde bu delik YOKTU; simetrik birleşim
 *    onu ayna görüntüsüyle geri getirmişti.)
 * ⚠️ Kurallar tip bazında:
 *    - bayrak (boolean): `taban && paket` → paket yalnız kapatır.
 *      Kademede HİÇ tanımlı olmayan bir bayrak KAPALI sayılır: yeni bir yetki
 *      anahtarını önce `PLAN_LIMITS`e yazmak zorunludur, yoksa paket tek başına
 *      açamaz (sessiz hak açılmasını imkânsız kılan taraf bu).
 *    - sayı: `Math.min` → paket yalnız daraltır.
 *    - `taramaSikligi`: yükseltme (HAFTALIK → GÜNLÜK) YALNIZ kademe zamanlanmış
 *      taramayı zaten veriyorsa geçer. FREE'de `scheduledScans:false`, yani
 *      satmadığımız günlük tarama açılmaz ve panel de "günlük" yazmaz.
 *    - `manualScanPeriod`: LIFETIME, MONTHLY'den daha kısıtlıdır; hangisi
 *      LIFETIME ise o kazanır.
 *    - tanınmayan anahtar: kademe kazanır; kademede karşılığı yoksa hiç eklenmez.
 * ⚠️ HAK KAPATMIYOR: üç paketin de kademesi PRO ve övergüleri PRO tabanında
 *    aynen çıkıyor (seo → injector false, yapay-zeka → true, kurumsal → GÜNLÜK).
 *    Değişen tek şey FREE/eksik kademe altındaki davranış.
 * ⚠️ `boostRuns` ARTIK `seo-danismanlik` ÖVERGÜSÜNDE 0 (08-14 ürün kararı). Önceki
 *    tur onu bilerek açık bırakmıştı ("müşteri üretilen llms.txt'i elle de
 *    kullanabilir"); karar değişti çünkü o hak yalnız KURULUMDAKİ üretimle
 *    karşılanıyor (`source:'ONBOARDING'` kotadan muaf) ve HAFTALIK yeniden üretim
 *    deploy edilemediği için karşılıksız LLM parası yakıyordu. Aynı satır
 *    `contentDrafts:0` ve `manualScans:0` için de geçerli: övergü yalnız kısıtlar,
 *    yani bu kararı geri almak için burayı değil PAKET satırını düzeltmek gerekir.
 *
 * ⚠️⚠️ TİP UYUŞMAZLIĞI ARTIK FIRLATIYOR, SESSİZCE ZORLAMIYOR (08-14 kapanış
 *    denetimi). Eski kod "taraflardan HERHANGİ BİRİ boolean ise boolean dalı"
 *    diyordu; o gün hiçbir paket sayı övergüsü tanımlamadığı için `Math.min` dalı
 *    canlıda hiç koşmuyordu, yani kural yalnız yorumla ve katalogla ayakta
 *    duruyordu. (Aynı günün rakip turunda `seo-danismanlik` →
 *    `competitorsPerSite: 3` ile sayı dalı ARTIK CANLIDA KOŞUYOR.)
 *    Tek harflik bir katalog hatası (`boostRuns: true`) sayı beklenen yere boolean
 *    koyar; eski birleşim `Boolean(30) && Boolean(true)` = `true` üretir,
 *    `services/billing/usageService.js` → `operationQuota` onu `limits.boostRuns || 0`
 *    ile aynen geçirir ve `used + 1 > true` karşılaştırması AYLIK KOTAYI 1'E
 *    DÜŞÜRÜR (JS `1 > true` = false, `2 > true` = true). Sessiz ve tam olarak
 *    ödeme yapan müşteride patlayan cinsten. Artık `TypeError` fırlıyor ve aşağıdaki
 *    açılış öz-denetimi kataloğu MODÜL YÜKLENİRKEN gezdiği için hata deploy'da
 *    (ve `npm test`te) çıkar, istekte değil.
 * ⚠️ Kademede KARŞILIĞI OLMAYAN anahtar fırlatmaz: bayrak `false`, sayı `0` olur
 *    (satılmamış hak açılmasın kuralının aynısı). Fırlatmak için kademede aynı adlı
 *    ama BAŞKA TİPTE bir değer olması gerekir; o hâl daima yazım hatasıdır.
 */
export function kisitlayiciBirlesim(taban, overgu, kaynak = 'paket') {
  const sonuc = { ...taban };
  for (const [anahtar, deger] of Object.entries(overgu || {})) {
    if (deger === undefined) continue;
    const tabanDeger = taban[anahtar];
    const tabanTipi = typeof tabanDeger;
    const degerTipi = typeof deger;

    /* Kademede yok: hak açılamaz. Bayrak kapalı, sayı 0; başka tip yok sayılır. */
    if (tabanDeger === undefined) {
      if (degerTipi === 'boolean') sonuc[anahtar] = false;
      else if (degerTipi === 'number') sonuc[anahtar] = 0;
      continue;
    }
    if (tabanTipi !== degerTipi) {
      throw new TypeError(
        `plans: ${kaynak} övergüsünde "${anahtar}" tipi uyuşmuyor `
        + `(kademe ${tabanTipi}, övergü ${degerTipi}). Sessiz zorlama kotayı bozar.`,
      );
    }

    if (degerTipi === 'boolean') {
      sonuc[anahtar] = tabanDeger && deger; // paket yalnız KAPATIR
      continue;
    }
    if (degerTipi === 'number') {
      sonuc[anahtar] = Math.min(tabanDeger, deger); // paket yalnız DARALTIR
      continue;
    }
    if (anahtar === 'taramaSikligi') {
      const paketSira = TARAMA_SIKLIGI_SIRASI[deger] || 0;
      const tabanSira = TARAMA_SIKLIGI_SIRASI[tabanDeger] || 0;
      if (!paketSira) continue; // tanınmayan sıklık → kademe değeri kalsın
      sonuc[anahtar] = (paketSira > tabanSira && !taban.scheduledScans) ? tabanDeger : deger;
      continue;
    }
    if (anahtar === 'manualScanPeriod') {
      sonuc[anahtar] = (tabanDeger === 'LIFETIME' || deger === 'LIFETIME') ? 'LIFETIME' : tabanDeger;
      continue;
    }
    // Tanınmayan anahtar: bilinçli olarak yok sayılır (kademe ne diyorsa o).
  }
  return sonuc;
}

/* AÇILIŞ ÖZ-DENETİMİ: katalogtaki her paket × her kademe birleşimi modül
   yüklenirken bir kez koşuyor. Tek amacı, yukarıdaki `TypeError`ı ödeme yapan
   müşterinin isteğinde değil AÇILIŞTA patlatmak; sonuç kullanılmıyor.
   ⚠️ Bu döngü patlarsa süreç HİÇ kalkmaz (bilinçli): `npm test` de bu modülü
      import ettiği için bozuk katalog CI'da kırmızı verir, prod'a gidemez.
   ⚠️ Maliyet: bugünkü katalogda 3 kademe × 3 paket = 9 sığ nesne birleşimi,
      süreç ömründe TEK SEFER. */
for (const [plan, taban] of Object.entries(PLAN_LIMITS)) {
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    if (pkg?.limitler) kisitlayiciBirlesim(taban, pkg.limitler, `${pkg.id}@${plan}`);
  }
}

/**
 * Paketin etkin limitleri: kademe limitleri + paketin (yalnız kısıtlayan) övergüsü.
 * ⚠️ `packageId` yoksa (eski abonelikler) yalnız kademe limitleri döner.
 */
export function getPaketLimitleri(plan, packageId) {
  const taban = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
  /* ⚠️⚠️ İKİ KATALOGDA DA ARANIYOR (08-17). Eskiden yalnız `BILLING_PACKAGES`e
     bakıyordu; tek çekim paketleri eklenince o katalogda bulunamayacakları için
     övergü ÇÖZÜLEMEZ ve müşteri kademenin TAMAMINI alırdı. Yani banka kartıyla
     ödeyen bir SEO Paketi müşterisi, kredi kartıyla ödeyenin alamadığı
     injector'ı açardı: 08-14'te ölçülerek kapatılan deliğin birebir aynısı,
     bu sefer ödeme yöntemine göre.
     ⚠️ Tek çekim paketleri `limitler`i abonelik kardeşinden AYNEN devralıyor
        (`tekCekimTuret`), yani aynı hizmet aynı yetkiyi veriyor. */
  const pkg = packageId ? getAnyPackage(packageId) : null;
  return pkg && pkg.limitler
    ? kisitlayiciBirlesim(taban, pkg.limitler, `${pkg.id}@${plan}`)
    : { ...taban };
}

export function getBillingPackage(packageId) {
  return BILLING_PACKAGES[String(packageId || '').trim()] || null;
}

export function listBillingPackages() {
  return Object.values(BILLING_PACKAGES).map((pkg) => ({ ...pkg }));
}

/**
 * YALNIZ kademe limitleri (paket övergüsü YOK).
 * ⚠️ Yetki kapısı yazarken bunu KULLANMA; `services/billing/planLimits.js` →
 *    `getWorkspacePlanAccess(workspaceId)` etkin limitleri (kademe + paket)
 *    döner. Bu fonksiyon katalog/gösterim ve ADMIN tavanı içindir.
 */
export function getPlanLimits(plan) {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
}

export function formatTRY(amount) {
  return Number(amount).toFixed(2);
}

/* ═══════════ TEK ÇEKİM PAKETLERİ (banka kartı yolu, 08-17) ═══════════
 *
 * ⚠️⚠️ NEDEN AYRI PAKETLER, NEDEN BİR BAYRAK DEĞİL. Kartın tipini BİZİM kodumuz
 *    seçmiyor: kart formu iyzico'nun kendi formu ve hangi kartı kabul ettiğini
 *    KULLANILAN İYZİCO ÜRÜNÜ belirliyor. Yukarıdaki üç paket
 *    `/v2/subscription/checkoutform` (Abonelik) ürününü kullanıyor; yinelenen
 *    çekim saklanabilir kart istediği için banka kartı o formda kabul
 *    edilmiyor. Banka kartı kabul etmek bir ayar değil, İKİNCİ BİR ÖDEME ÜRÜNÜ
 *    eklemek demek: `/payment/iyzipos/checkoutform` (tek çekim).
 *
 * ⚠️⚠️ TEK ÇEKİMDE OTOMATİK YENİLEME YOK. Sağlayıcı bir daha aramıyor; süreyi
 *    biz takip ediyoruz (`Workspace.planPaidUntil`) ve süre bitince planı biz
 *    düşürüyoruz (`services/billing/planExpiry.js`). O dosya olmadan tek çekim
 *    "bir kez öde, sonsuza kullan" demek.
 *
 * ⚠️⚠️ YILLIK PEŞİNDE %20 İNDİRİM VAR (2026-08-28, kullanıcı kararı).
 *    `YILLIK_AY_CARPANI` 12'den 9,6'ya indirildi, yani 12 ayın parasına değil
 *    9,6 ayın parasına bir yıl. Fiyatlar: ₺96.000 / ₺144.000 / ₺192.000.
 *
 *    ⚠️ BU SAYI LANDING İLE TEK KAYNAKTAN BAĞLI. `landing/src/lib/paketler.ts`
 *       -> `YIL_CARPAN` aynı değeri taşıyor ve landing yıllık fiyatı onunla
 *       hesaplıyor. İkisi ayrışırsa landing SATILMAYAN bir fiyat ilan eder;
 *       tam bu ayrışma 08-28'de ölçüldü (landing 9,6 ilan ediyordu, katalog
 *       12 uyguluyordu, fark paket başına ₺24.000-48.000). Nöbetçi:
 *       `test/billing-landing-fiyat.test.js`. Birini değiştiren ötekini de
 *       değiştirmek zorunda.
 *
 *    ⚠️⚠️ AMA BU PAKETLER BUGÜN SATIN ALINAMIYOR ve sebebi FİYAT DEĞİL
 *       SAĞLAYICI: iyzico işlem limiti 20.000 TL, indirimli yıllık fiyatlar bile
 *       onun 4,8-9,6 katı. `controllers/billingController.js` -> `tekCekimKardesleri`
 *       onları bu yüzden listelemiyor. Limit yükseltilene kadar yıllık talep
 *       elle karşılanıyor. Fiyatı hizalamak yine de doğru: ilan edilen sayı ile
 *       yapısal verinin ayrışması, satılabilirlikten AYRI bir kusurdu.
 *
 * ⚠️ `plan` alanı abonelik kardeşiyle AYNI kademeyi vermek zorunda: aynı
 *    hizmeti farklı kartla alan müşteri farklı yetki almasın.
 */
export const YILLIK_AY_CARPANI = 9.6;

/** Tek çekim paketleri, abonelik kardeşlerinden türetiliyor: fiyat/limit sapmasın. */
function tekCekimTuret(kaynakId, { donem, ayAdedi }) {
  const kaynak = BILLING_PACKAGES[kaynakId];
  if (!kaynak) throw new Error(`plans: tek çekim kaynağı yok (${kaynakId})`);
  const carpan = donem === 'YILLIK' ? YILLIK_AY_CARPANI : 1;
  return Object.freeze({
    id: `${kaynakId}-tek-${donem === 'YILLIK' ? 'yillik' : 'aylik'}`,
    /* ⚠️ "aylık tek çekim" KENDİ İÇİNDE ÇELİŞKİLİYDİ (kullanıcı bildirdi):
       "aylık" yinelenen bir şey ima ediyor, "tek çekim" ise tam tersini. Oysa
       anlatılmak istenen basit: bir kez ödüyorsun, şu kadar süre alıyorsun.
       "peşin" bunu çelişkisiz söylüyor ve iki dönem de aynı kalıba oturuyor. */
    name: `${kaynak.name} (${donem === 'YILLIK' ? '1 yıl peşin' : '1 ay peşin'})`,
    billingType: 'ONE_TIME',
    interval: donem,
    ayAdedi,
    plan: kaynak.plan,
    priceTRY: kaynak.priceTRY * carpan,
    /* ⚠️ Tek çekimde giriş indirimi YOK: o indirim aboneliğin ilk 3 ay
       kurgusuna bağlı (`recurrenceCount: 3`) ve tek çekimde karşılığı yok. */
    kaynakPaketId: kaynakId,
    limitler: kaynak.limitler,
  });
}

/**
 * ⚠️⚠️ SEMBOLİK TEST PAKETİ — ₺100'e PRO. YALNIZ `BILLING_TEST_PAKETI=true` iken.
 *
 * NİYE VAR: ödeme hattının gerçekten para alıp almadığını düşük tutarla
 * denemek. Banka kartı yolunun sağlayıcı tarafında çalışıp çalışmadığı ancak
 * GERÇEK bir tahsilatla kesinleşir; sandbox bunu tam göstermiyor.
 *
 * ⚠️ KAPALIYKEN KATALOGDA HİÇ YOK. Bayrak kapalıysa bu id ile uç çağrılsa bile
 *    `getOneTimePackage` null döner ve 400 alınır. "Gizli ama var" bırakmak,
 *    kaynağı gören herkes için ₺100'e PRO demek olurdu.
 * ⚠️ Limitleri `yapay-zeka-danismanlik`ten AYNEN geliyor: test paketi gerçek
 *    paketten farklı yetki verirse test ettiğin şey ürün olmaz.
 * ⚠️ SÜRESİ 1 AY. Tek çekim yolu süre bitiriciye bağlı olduğu için yanlışlıkla
 *    satılsa bile erişim bir ay sonra kendiliğinden kapanır.
 * ⚠️ TEST BİTİNCE BAYRAĞI KAPAT. Açık kaldığını açılış logu söylüyor.
 */
export const TEST_PAKETI_ID = 'yapay-zeka-danismanlik-test-100';

function testPaketi() {
  const kaynak = BILLING_PACKAGES['yapay-zeka-danismanlik'];
  return Object.freeze({
    id: TEST_PAKETI_ID,
    name: 'SEO + AI SEO Paketi (₺100 sembolik test)',
    billingType: 'ONE_TIME',
    interval: 'AYLIK',
    ayAdedi: 1,
    plan: kaynak.plan,
    priceTRY: 100,
    kaynakPaketId: 'yapay-zeka-danismanlik',
    testPaketi: true,
    limitler: kaynak.limitler,
  });
}

/**
 * ⚠️⚠️ SEMBOLİK ABONELİK TEST PAKETİ — ₺100/ay, YİNELENEN.
 *
 * NİYE VAR: banka kartının ABONELİKTE (yinelenen çekim) çalışıp çalışmadığını
 * ₺9.000 riske atmadan denemek. Tek çekimde banka kartı 08-18'de doğrulandı;
 * abonelik ayrı bir soru çünkü kartın SAKLANMASINI gerektiriyor.
 *
 * ⚠️ ÜÇ KOŞUL BİRDEN: `BILLING_TEST_PAKETI=true` VE iki plan referansı dolu.
 *    Biri eksikse paket katalogda HİÇ YOK. Referanssız bir abonelik paketi
 *    checkout anında `201052` verirdi; sessiz kalmaktansa hiç görünmesin.
 * ⚠️ Planlar iyzico'da ELLE kurulur (`scripts/ops/iyzico-plan-ekle.js`), çünkü
 *    abonelik tutarı sağlayıcı tarafındaki plandan geliyor, bizden değil.
 * ⚠️ Kademesi PRO ve limitleri `yapay-zeka-danismanlik`ten: test paketi gerçek
 *    paketten farklı yetki verirse test edilen şey ürün olmaz.
 * ⚠️ YİNELENEN: iptal edilmezse HER AY ₺100 çeker. Test bitince aboneliği
 *    iyzico panelinden iptal et, yalnız bayrağı kapatmak yetmez.
 */
export const TEST_ABONELIK_ID = 'yapay-zeka-danismanlik-abonelik-test-100';

function testAbonelikPaketi() {
  const giris = process.env.IYZICO_TEST_GIRIS_PLAN_REFERENCE;
  const liste = process.env.IYZICO_TEST_LISTE_PLAN_REFERENCE;
  if (!giris || !liste) return null;
  const kaynak = BILLING_PACKAGES['yapay-zeka-danismanlik'];
  return Object.freeze({
    id: TEST_ABONELIK_ID,
    name: 'SEO + AI SEO Paketi (₺100 sembolik abonelik testi)',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: kaynak.plan,
    priceTRY: 100,
    indirimliTRY: 100,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_TEST_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_TEST_LISTE_PLAN_REFERENCE',
    kaynakPaketId: 'yapay-zeka-danismanlik',
    testPaketi: true,
    limitler: kaynak.limitler,
  });
}

/** Bayrak + referanslar tamamsa test aboneliğini döndürür, yoksa `null`. */
export function getTestAbonelikPaketi() {
  if (String(process.env.BILLING_TEST_PAKETI) !== 'true') return null;
  return testAbonelikPaketi();
}

export const ONE_TIME_PACKAGES = Object.freeze({
  ...Object.fromEntries(
    ['seo-danismanlik', 'yapay-zeka-danismanlik', 'kurumsal-danismanlik'].flatMap((id) => [
      [`${id}-tek-aylik`, tekCekimTuret(id, { donem: 'AYLIK', ayAdedi: 1 })],
      [`${id}-tek-yillik`, tekCekimTuret(id, { donem: 'YILLIK', ayAdedi: 12 })],
    ]),
  ),
  /* Bayrak kapalıyken bu anahtar HİÇ eklenmiyor (yayılan nesne boş). */
  /* ⚠️ `process.env` DOĞRUDAN OKUNUYOR, `config/env.js` üzerinden DEĞİL. İki
     sebep: (1) bu dosya başka hiçbir şey import etmiyor ve o özelliği korumak
     istiyoruz; (2) `env.js` modül önbelleğinde bir kez değerleniyor, yani
     bayrağı test içinde değiştirip katalogu yeniden yüklemek işe yaramıyordu.
     Davranış aynı: tanımsızken de 'false'ken de kapalı. */
  ...(String(process.env.BILLING_TEST_PAKETI) === 'true' ? { [TEST_PAKETI_ID]: testPaketi() } : {}),
});

/** Tek çekim paketini id ile getirir; yoksa `null`. */
export function getOneTimePackage(packageId) {
  return ONE_TIME_PACKAGES[String(packageId || '').trim()] || null;
}

/**
 * Hem abonelik hem tek çekim kataloğunda arar.
 *
 * ⚠️ Yetki kapıları bunu kullanmalı: iki katalog ayrı tutulup tek yerden
 *    çözülmezse, tek çekimle ödeyen müşteri paket övergüsünden kaçar ve
 *    kademenin TAMAMINI alır — 08-14'te kapatılan deliğin aynısı.
 */
export function getAnyPackage(packageId) {
  const id = String(packageId || '').trim();
  /* ⚠️ Test aboneliği `BILLING_PACKAGES`te DEĞİL (bayrağa bağlı), o yüzden
     ayrıca aranıyor. Buraya eklenmezse checkout paketi bulamaz ve makbuzda
     paket adı boş kalırdı. */
  if (id === TEST_ABONELIK_ID) return getTestAbonelikPaketi();
  return getBillingPackage(id) || getOneTimePackage(id);
}

export default {
  BILLING_PACKAGES,
  ONE_TIME_PACKAGES,
  YILLIK_AY_CARPANI,
  getOneTimePackage,
  getTestAbonelikPaketi,
  TEST_ABONELIK_ID,
  getAnyPackage,
  PLAN_LIMITS,
  RAKIP_HEPSI,
  TASLAK_URETIM_BASINA_TAVAN,
  getBillingPackage,
  listBillingPackages,
  getPaketLimitleri,
  getPlanLimits,
  kisitlayiciBirlesim,
  formatTRY,
};
