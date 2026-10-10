/**
 * Routes — /api/tenants (JWT korumalı + workspace-scoped + plan-kotalı)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { dashboardLimiter, onboardingLimiter, tenantWriteLimiter as writeLimiter } from '../middleware/rateLimiters.js';
import { authenticate, authenticateOnboarding, requireTenantAccess } from '../middleware/auth.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
import { findTenantLogos, saveTenantLogo } from '../controllers/tenantLogoController.js';
import {
  validateTenantUrl,
  discoverTenantCompetitors,
  getOnboardingStatus,
  createTenant,
  listTenants,
  deleteTenant,
  getTenant,
  updateTenantProfile,
  triggerScan,
  getScanStatus,
  triggerComparison,
} from '../controllers/tenantController.js';
import {
  getQueries,
  saveQueries,
  regenerateQueries,
  restoreQueries,
} from '../controllers/queryController.js';
import {
  getBoostRun,
  listBoostRuns,
  rollbackBoostRunHandler,
  verifyBoostRunHandler,
} from '../controllers/boostController.js';

const router = Router();

/* ——— KAYIT-SONRASI SİHİRBAZ UÇLARI ———
   ⚠️⚠️ BU DÖRDÜ `router.use(authenticate)` SATIRININ ÜSTÜNDE DURMAK ZORUNDA:
      Express ara katmanları sırayla işliyor, alta koyarsan blanket kapı önce
      çalışır ve buradaki gevşetme hiç devreye girmez. `authenticateOnboarding`
      gerekçesi middleware/auth.js'te — özeti: kayıt otomatik giriş yaptırıyor,
      e-posta doğrulaması bilerek NON-BLOCKING, ama global kapı sihirbazın
      tamamını kilitliyordu (08-10, canlıda ölçüldü).
   ⚠️ Limitleyiciler ve plan/kullanım korumaları AYNEN duruyor — gevşetilen tek
      şey e-posta doğrulama koşulu. */
router.post('/validate-url', authenticateOnboarding, writeLimiter, asyncHandler(validateTenantUrl));
/* ⚠️⚠️ KAPI `competitorsPerSite` DEĞİL `competitorDiscovery` (08-14 rakip turu).
   FREE artık 1 rakip takip edebiliyor (`competitorsPerSite: 1`), ama bu uç
   RAKİBİ BİZİM BULMAMIZ demek: istek başına Google Search grounding'li 1 Gemini
   çağrısı, Gemini 429 verirse OpenAI'ın arama fiyatlı modeliyle 1 çağrı daha.
   Uçta kota yok, yalnız 30/dk hız sınırı var. Sayıya bakan kapı bıraksaydık FREE
   hesap bunu sınırsız çağırabilirdi (contentDrafts/boostRuns'ta üç turdur
   kapatılan kaçağın aynısı). Elle rakip eklemek AÇIK, keşif ücretli. */
router.post('/discover-competitors', authenticateOnboarding, writeLimiter, requirePlanFeature('competitorDiscovery'), asyncHandler(discoverTenantCompetitors));
/* ⚠️⚠️ LİMİTLEYİCİ BURADA AÇIKÇA YAZILI OLMAK ZORUNDA. Aşağıdaki
   `router.use(dashboardLimiter)` bu satırın ALTINDA duruyor ve Express ara
   katmanları sırayla işlediği için bu rotayı KAPSAMIYOR. Alttaki gerekçe
   bloğu limitleyicinin sebebi olarak tam bu ucu gösteriyordu, ama uç sınırın
   dışında kalmıştı: sihirbaz burayı 4 saniyede bir yokluyor ve her istek
   `citationMetric.findMany take:100` koşturuyor.
   ⚠️ Rotayı `router.use(dashboardLimiter)` satırının altına TAŞIMA: o zaman
      blanket `authenticateOnboarding` kapısı da devreye girer ve bu ucun
      üstündeki gevşetme gerekçesi (kayıt sonrası e-postası doğrulanmamış
      kullanıcı sihirbazı bitirebilmeli) bozulur. */
router.get('/onboarding/:trackerId', authenticateOnboarding, dashboardLimiter, asyncHandler(getOnboardingStatus));

// Pahalı işlemler abonelik kullanım limitleriyle korunur. Erişim workspace-scoped.
router.post(
  '/',
  authenticateOnboarding,
  onboardingLimiter,
  usageGuard(USAGE_OPERATIONS.ONBOARDING, { reason: 'api:onboarding' }),
  asyncHandler(createTenant)
);

/* ⚠️⚠️ `authenticate` DEĞİL `authenticateOnboarding` (08-14). Site listesi,
   site detayı, tarama ve sorgu yönetimi panelin parçası; e-posta doğrulaması
   artık bunları bloklamıyor. Gerekçenin tamamı `routes/dashboard.js`te ve
   `middleware/auth.js`te. Plan/kota/tenant-sahipliği kapıları AYNEN duruyor. */
router.use(authenticateOnboarding);
/* ⚠️⚠️ OKUMA UÇLARINDA HIZ SINIRI (08-17 hata düzeltmesi). Bu yönlendiricide
   limitleyici YALNIZ yazma uçlarındaydı; kardeşlerinin (`routes/dashboard.js`,
   `routes/insights.js`) hepsi okumalarda da `dashboardLimiter` uyguluyor.
   `GET /:id` hafif de değil: `Promise.all` ile altı sorgu açıyor ve slug yoksa
   bir de `prisma.tenant.update` YAZIYOR. Sihirbaz `onboarding/:trackerId` ucunu
   saniyede bir yokluyor ve o uç `citationMetric.findMany take:100` koşuyor.
   ⚠️ `dashboardLimiter` JWT konusuna göre anahtarlı (300/dk), yani aynı ofis
      IP'sinden çalışan ajans cezalandırılmıyor. */
router.use(dashboardLimiter);

router.get('/', asyncHandler(listTenants));
router.get('/:id/logo-candidates', requireTenantAccess((req) => req.params.id), asyncHandler(findTenantLogos));
router.patch('/:id/logo', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(saveTenantLogo));
router.get('/:id/boost-runs', requireTenantAccess((req) => req.params.id), asyncHandler(listBoostRuns));
router.get('/:id/boost-runs/:runId', requireTenantAccess((req) => req.params.id), asyncHandler(getBoostRun));
router.post(
  '/:id/boost-runs/:runId/rollback',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  asyncHandler(rollbackBoostRunHandler)
);
/* "Öncesi ve sonrası" = SEO + AI SEO Paketi'nın vaadi (landing matrisi).
   ⚠️ 08-14 ÜRÜN KARARI: SEO Paketi'nda KAPALI. Uç iki şey yapıyor ve
      ikisi de bu pakette satılmıyor: canlı dağıtımı doğrulamak (injector yok)
      ve atıf ölçümüyle etki hesaplamak (AI ölçümü yok).
   ⚠️ Kapı `aiVisibility` üzerinden: 403 gövdesi `kapatan:'PAKET'` + paket adını
      taşıyor, yani panel "planınızı yükseltin" demiyor (müşteri zaten ödüyor).
   ⚠️ Nöbetin otonom doğrulaması AYRI kapıda (`services/scheduler/otonomAdimlar.js`);
      bu rota kapısı yalnız elle tetiklemeyi kesiyor. */
router.post(
  '/:id/boost-runs/:runId/verify',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  requirePlanFeature('aiVisibility'),
  asyncHandler(verifyBoostRunHandler)
);
router.get('/:id', requireTenantAccess((req) => req.params.id), asyncHandler(getTenant));
router.delete('/:id', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(deleteTenant));
// Zengin schema için marka/otorite profili (author/hizmet/kuruluş). Kota-bağımsız, workspace-scoped.
router.put('/:id/profile', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(updateTenantProfile));
/* Manuel ATIF taraması = AI görünürlük ölçümü.
   ⚠️⚠️ 08-14 ÜRÜN KARARI ("Seo paketinde SEO ölçümü olur ai ölçüm yerine"):
      SEO Paketi'nda kapalı. Kapı SIRASI önemli: `requirePlanFeature`
      `usageGuard`tan ÖNCE, çünkü aynı pakette `manualScans` kotası da 0 ve
      kota kapısı 402 "kotanız dolu" derdi. Doğru cümle "bu paket AI ölçümü
      içermiyor" (403, `kapatan:'PAKET'`), çünkü kullanıcının dolduracağı bir
      kota yok, satın aldığı ürün farklı.
   ⚠️ Kota 0 ikinci katman olarak DURUYOR: yarın bu satır silinirse ölçüm yine
      açılmaz (bu depoda "tek kapı yeter sanmak" iki kez para kaybettirdi).
   ⚠️ ADMIN muaf (`requirePlanFeature` içinde): destek taraması kapanmamalı. */
router.post(
  '/:id/scan',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  requirePlanFeature('aiVisibility'),
  usageGuard(USAGE_OPERATIONS.MANUAL_SCAN, {
    tenantId: (req) => req.params.id,
    reason: (req) => `api:citation-scan:${req.params.id}`,
  }),
  asyncHandler(triggerScan)
);
/* Tarama durumu: OKUMA ucu, kota YOK ve plan kapısı YOK, bilerek.
   ⚠️ Kapı koymak, planı AI ölçümü içermeyen müşteriye "taraman atlandı, çünkü
      paketin kapsamıyor" cümlesini GÖSTEREMEMEK demekti; oysa `SKIPPED`
      gerekçesini görmesi gereken tam olarak o kullanıcı.
   ⚠️ `writeLimiter` değil okuma limiti: panel bunu saniyede değil birkaç
      saniyede bir yokluyor ve yazma limiti paylaşılırsa tarama tetikleme
      hakkını yiyordu. */
router.get('/:id/scan-durumu', requireTenantAccess((req) => req.params.id), asyncHandler(getScanStatus));

router.post(
  '/:id/compare',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  /* ⚠️ 08-14 ÜRÜN KARARI: rakip GÖRÜNÜRLÜK karşılaştırması da AI ölçümünün
     parçası, SEO Paketi'nda kapalı. Gerekçe ölçüldü, tahmin değil:
     `ComparisonMetric`in tek tüketicisi AI görünürlük zaman çizgisinin RAKİP
     çizgisi (`controllers/insightsController.js` → `buildVisibilityTimeline`).
     AI alanları boşaltılmış bir pakette bu iş yalnız kimsenin bakmadığı satır
     üretirdi. SEO paketinin rakip kıyası ayrı uçta ve AÇIK:
     `GET /api/v1/insights/:id/competitor-seo` (on-page + SERP + teknik crawl).
     ⚠️ İkinci etki: `COMPARISON` kotası `manualScans` kovasını paylaşıyor ve o
        kova bu pakette 0; kapı olmasaydı kullanıcı 402 "kotanız dolu" görürdü. */
  requirePlanFeature('aiVisibility'),
  /* Karşılaştırma SAYIYA bakıyor (FREE 1 → geçer). Ölçüm: bu iş LLM çağırmıyor,
     `services/analytics/competitorEngine.js` sayfayı çekip deterministik GEO
     skoru hesaplıyor (istek başına 1 + rakip sayısı kadar HTTP çekimi) ve
     zaten `usageGuard(COMPARISON)` ile manuel tarama kovasından düşüyor
     (FREE: ömür boyu 1). Yani FREE'ye açmak yeni bir maliyet kalemi açmıyor. */
  requirePlanFeature('competitorsPerSite'),
  usageGuard(USAGE_OPERATIONS.COMPARISON, {
    tenantId: (req) => req.params.id,
    reason: (req) => `api:comparison:${req.params.id}`,
  }),
  asyncHandler(triggerComparison)
);

// Sorgu yönetimi (#10): düzenle/sil/ağırlıklandır + versiyon. Kota-bağımsız, workspace-scoped.
router.get('/:id/queries', requireTenantAccess((req) => req.params.id), asyncHandler(getQueries));
router.put('/:id/queries', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(saveQueries));
/* ⚠️⚠️ BU UÇ 08-19'A KADAR KAPISIZDI VE DOSYANIN EN PAHALI UCUYDU.
   Ölçüm (istek başına): `generateAll` Gemini + OpenAI'ı PARALEL çağırıyor (2
   ücretli çağrı) + `classifyQueriesFunnel` 1 çağrı; huni 429'da OpenAI'a
   düşerse 4. Tek fren `tenantWriteLimiter` (30/dk) idi, yani dakikada 90-120
   ücretli LLM çağrısı. Aynı dosyada 20 satır yukarıdaki `discover-competitors`
   TAM BU gerekçeyle (`competitorDiscovery`) kapatılmıştı; istek başına 1-4
   çağrı yapan uç kapatılıp 3-4 çağrı yapan bu uç atlanmıştı.
   ⚠️ SIRA `content-drafts/generate` kalıbının aynısı: limitleyici → plan kapısı
      → kota rezervasyonu → `settleUsage`. Limitleyici en önde ki reddedilen
      istek plan/kota sorgularını hiç açmasın.
   ⚠️ KAPI `aiVisibility`, kova `MANUAL_SCAN`:
      · Bu uç ÖLÇÜMÜN GİRDİSİNİ (`Tenant.trackedQueries`) değiştiriyor, yani
        AI görünürlük ölçümünün parçası. AI ölçümü satmayan bir pakette sorgu
        setini yeniden üretmek anlamsız (o pakette ölçüm hiç koşmuyor).
      · Kova ayrımı YENİ AÇILAMIYOR: `USAGE_OPERATIONS` ve kota eşlemesi
        `services/billing/usageService.js`te ve o dosya bu turda kapsam dışı.
        Var olan kovalar içinde anlamca en yakını ölçüm kovası; `CONTENT_DRAFT`
        kovası SEO paketinde 0 olduğu için "Planınız içerik taslağı üretimi
        içermiyor" gibi ALAKASIZ bir cümle üretirdi.
   ⚠️⚠️ ÜRÜN DAVRANIŞI DEĞİŞTİ: sorgu yeniden üretimi artık AI görünürlük
      taraması hakkından düşüyor (`manualScans`; FREE ömür boyu 1, SEO ayda 2,
      Yapay Zeka 30). Bedava değil, çünkü hiçbir zaman bedava değildi; bedeli
      şimdiye kadar bize yazılıyordu. */
router.post(
  '/:id/queries/regenerate',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  requirePlanFeature('aiVisibility'),
  usageGuard(USAGE_OPERATIONS.MANUAL_SCAN, {
    tenantId: (req) => req.params.id,
    reason: (req) => `api:queries-regenerate:${req.params.id}`,
  }),
  asyncHandler(settleUsage(regenerateQueries, { reason: 'queries-regenerate-failed' })),
);
router.post('/:id/queries/restore', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(restoreQueries));

export default router;
