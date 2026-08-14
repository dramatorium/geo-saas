/**
 * Server-side billing catalog.
 *
 * Client-supplied prices, limits, or plan values are never trusted. Checkout
 * and provisioning always resolve packageId through this catalog.
 */

/* ⚠️ `contentDrafts` (08-14): içerik taslağı üretimi GERÇEK LLM parası harcıyor
   (site metni çıkarımı + tek üretim çağrısı, taslak başına). Uç eskiden ne plan
   ne kota kapısı taşıyordu; ömür boyu 1 tarama hakkı olan FREE hesap "Toplu
   taslak" düğmesine arka arkaya basarak sınırsız üretim tetikleyebiliyordu.
   FREE 0 = ücretli özellik (requirePlanFeature falsy'de 403 verir); ücretli
   kademelerde manuel tarama ile AYNI sayı ama AYRI kova, çünkü müşterinin
   sattığımız "manuel tarama" hakkını taslak üretimiyle yemesi şikâyet konusu
   olurdu (COMPARISON'da ortak kova bilinçli, orada ikisi de tarama).
   ⚠️ `taramaSikligi` kademede HER ZAMAN 'HAFTALIK'; 'GÜNLÜK' yalnız Kurumsal
   PAKETİNDE var (aşağıdaki `limitler`). Zamanlayıcı bu alana bakıyor
   (`services/scheduler/dailyScanHeartbeat.js`), yani artık gösterim değil. */
export const PLAN_LIMITS = Object.freeze({
  FREE: Object.freeze({
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 0,
    injector: false,
    contentDrafts: 0,
    taramaSikligi: 'HAFTALIK',
  }),
  PRO: Object.freeze({
    sites: 3,
    manualScans: 30,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    competitorsPerSite: 5,
    injector: true,
    contentDrafts: 30,
    taramaSikligi: 'HAFTALIK',
  }),
  AGENCY: Object.freeze({
    sites: 25,
    manualScans: 300,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    competitorsPerSite: 10,
    injector: true,
    contentDrafts: 300,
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
    /* Landing matrisi: genel SEO ✓ · yapısal sinyal deploy ✗ · haftalık tarama */
    limitler: Object.freeze({ injector: false, taramaSikligi: 'HAFTALIK' }),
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
    /* Landing matrisi: yapısal sinyal deploy ✓ · öncesi/sonrası ✓ · haftalık */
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
          Ortaklığı'nda var ve o paket self-servis DEĞİL (teklif usulü). */
    /* ⚠️ 'GÜNLÜK' TÜRKÇE KARAKTERLİ YAZILIR, 'GUNLUK' DEĞİL. Bu değer panelde
       ham gösteriliyor (`app.js` → `String(...).toLocaleLowerCase('tr')`) ve
       ASCII hâli ekranda "gunluk otomatik tarama" diye çıkıyordu. Kardeşi
       'HAFTALIK' doğru: Türkçe yerelde I → ı olduğu için "haftalık" veriyor.
       ⚠️ Bu alan hiçbir yerde string KARŞILAŞTIRMASINA girmiyor (yalnız
          tanım + görüntüleme); değiştirmeden önce yine de grep'le. */
    limitler: Object.freeze({ injector: true, taramaSikligi: 'GÜNLÜK' }),
  }),
});

/**
 * Paketin etkin limitleri: kademe limitleri + paketin kendi övergüleri.
 * ⚠️ `packageId` yoksa (eski abonelikler) yalnız kademe limitleri döner.
 */
export function getPaketLimitleri(plan, packageId) {
  const taban = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
  const pkg = packageId ? BILLING_PACKAGES[String(packageId).trim()] : null;
  return pkg && pkg.limitler ? { ...taban, ...pkg.limitler } : { ...taban };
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
  getBillingPackage,
  listBillingPackages,
  getPaketLimitleri,
  getPlanLimits,
  formatTRY,
};
