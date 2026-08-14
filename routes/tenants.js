/**
 * Routes — /api/tenants (JWT korumalı + workspace-scoped + plan-kotalı)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { onboardingLimiter, tenantWriteLimiter as writeLimiter } from '../middleware/rateLimiters.js';
import { authenticate, authenticateOnboarding, requireTenantAccess } from '../middleware/auth.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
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
router.get('/onboarding/:trackerId', authenticateOnboarding, asyncHandler(getOnboardingStatus));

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
router.get('/', asyncHandler(listTenants));
router.get('/:id/boost-runs', requireTenantAccess((req) => req.params.id), asyncHandler(listBoostRuns));
router.get('/:id/boost-runs/:runId', requireTenantAccess((req) => req.params.id), asyncHandler(getBoostRun));
router.post(
  '/:id/boost-runs/:runId/rollback',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  asyncHandler(rollbackBoostRunHandler)
);
router.post(
  '/:id/boost-runs/:runId/verify',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  asyncHandler(verifyBoostRunHandler)
);
router.get('/:id', requireTenantAccess((req) => req.params.id), asyncHandler(getTenant));
router.delete('/:id', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(deleteTenant));
// Zengin schema için marka/otorite profili (author/hizmet/kuruluş). Kota-bağımsız, workspace-scoped.
router.put('/:id/profile', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(updateTenantProfile));
router.post(
  '/:id/scan',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
  usageGuard(USAGE_OPERATIONS.MANUAL_SCAN, {
    tenantId: (req) => req.params.id,
    reason: (req) => `api:citation-scan:${req.params.id}`,
  }),
  asyncHandler(triggerScan)
);
router.post(
  '/:id/compare',
  writeLimiter,
  requireTenantAccess((req) => req.params.id),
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
router.post('/:id/queries/regenerate', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(regenerateQueries));
router.post('/:id/queries/restore', writeLimiter, requireTenantAccess((req) => req.params.id), asyncHandler(restoreQueries));

export default router;
