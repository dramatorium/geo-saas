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
   1 Gemini çağrısı; Gemini 429/5xx verirse OpenAI `gpt-4o-search-preview`
   (arama fiyatlı) ile 1 çağrı daha. Uçta KOTA YOK, yalnız 30/dk'lık JWT hız
   sınırı var → tek FREE hesap teoride 43.200 aramalı çağrı/gün açabilirdi.
   Bu, `contentDrafts` ve `boostRuns`ta üç turdur kapatılan kaçağın aynısı, o
   yüzden keşif FREE'de KAPALI; elle eklenen 1 rakip AÇIK (o bedava).
   ⚠️ Elle eklenen rakip de bedava DEĞİL, sadece FIRSAT MALİYETİ farklı: kurulumda
      rakip başına bir baseline atıf taraması kuyruğa giriyor (5 sorgu × etkin
      motor). FREE'de bu ömür boyu bir kez olur (1 site + zamanlanmış tarama yok).
   ⚠️ Kademede "hepsi" = `RAKIP_HEPSI`; paket daraltması `BILLING_PACKAGES`te
      (`seo-danismanlik` → 3). Kademeyi düşürürsen paket onu geri açamaz. */
export const PLAN_LIMITS = Object.freeze({
  FREE: Object.freeze({
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 1,
    competitorDiscovery: false,
    injector: false,
    contentDrafts: 0,
    boostRuns: 0,
    taramaSikligi: 'HAFTALIK',
  }),
  PRO: Object.freeze({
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
    taramaSikligi: 'HAFTALIK',
  }),
  AGENCY: Object.freeze({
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
 *    örneğin "SEO Danışmanlığı" YAPISAL SİNYAL DEPLOY İÇERMİYOR (landing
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
    name: 'SEO Danışmanlığı',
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
          kadar hiçbir paket sayı övergülemiyordu ve `Math.min` dalı ölü koddu. */
    limitler: Object.freeze({ injector: false, taramaSikligi: 'HAFTALIK', competitorsPerSite: 3 }),
  }),
  'yapay-zeka-danismanlik': Object.freeze({
    id: 'yapay-zeka-danismanlik',
    name: 'Yapay Zeka Danışmanlığı',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    /* ⚠️⚠️⚠️ GEÇİCİ TEST FİYATI (08-12) — GERÇEK FİYAT ₺15.000, İNDİRİMLİ
       ₺13.500. Kullanıcı ödeme akışını gerçek bir tahsilatla denemek için
       "bu paketi 1 lira yap" dedi. Landing kartı da (`landing/src/lib/
       paketler.ts` → `ayl`) aynı anda 1'e çekildi, çünkü
       `test/billing-landing-fiyat.test.js` ikisinin eşit olmasını
       şart koşuyor.
       ⚠️ BU CANLIDA GÖRÜNÜYOR: siteye giren herkes Yapay Zeka
          Danışmanlığı'nı ₺1 olarak görür. Test biter bitmez geri al.
       ⚠️ `indirimliTRY` de 1: indirim mantığı `indirimliTRY < priceTRY`
          koşuluna bakıyor, eşit olunca indirim satırı hiç görünmüyor.
          1 TL'lik pakette "₺13.500 indirim" yazması saçma olurdu.
       GERİ ALIRKEN: priceTRY 15000, indirimliTRY 13500, landing ayl 15000. */
    priceTRY: 1,
    indirimliTRY: 1,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_AI_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_AI_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: yapısal sinyal deploy ✓ · öncesi/sonrası ✓ · haftalık.
       ⚠️ RAKİP ÖVERGÜSÜ YOK, BİLEREK: karar "yapay zeka danışmanlığında hepsi".
          "Hepsi" kademeden (`RAKIP_HEPSI`) geliyor; buraya sayı yazmak yalnız
          KISITLAR. */
    limitler: Object.freeze({ injector: true, taramaSikligi: 'HAFTALIK' }),
  }),
  'kurumsal-danismanlik': Object.freeze({
    id: 'kurumsal-danismanlik',
    name: 'Kurumsal Danışmanlık',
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
 * ⚠️ `boostRuns` BİLEREK hiçbir paket övergüsünde yok. Övergü yalnız kısıtladığı
 *    için oraya yazmak "bugün verdiğimiz hakkı daraltmak" demek olurdu;
 *    `seo-danismanlik` deploy satmıyor ama müşteri üretilen llms.txt'i elle de
 *    kullanabiliyor, o kapıyı sessizce kapatmıyoruz. Daraltma kararı verilirse
 *    `limitler: { boostRuns: N }` yeter (sayı → Math.min).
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
  const pkg = packageId ? BILLING_PACKAGES[String(packageId).trim()] : null;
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

export default {
  BILLING_PACKAGES,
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
