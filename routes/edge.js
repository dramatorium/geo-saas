/**
 * Routes — /api/edge (Cloudflare Worker köprüsü + tenant-scoped edge keys)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { edgeLimiter, beaconLimiter } from '../middleware/rateLimiters.js';
/* ⚠️ Kurulum sekmesi de panelin parçası (08-14): edge anahtarı üretme/listeleme
   e-posta doğrulaması beklemiyor. PLAN kapısı (`requireTenantInjectorAccess`)
   ve tenant sahipliği AYNEN duruyor; gevşeyen tek şey doğrulama koşulu. */
import { authenticateOnboarding as authenticate, requireTenantAccess } from '../middleware/auth.js';
import { requirePlanFeature, requireTenantInjectorAccess } from '../middleware/planAccess.js';
import {
  edgeAssetsHandler,
  edgeCoachingHandler,
  edgeContentDraftPublishedHandler,
  edgeContentDraftsHandler,
  edgeLlmsTxtHandler,
  edgePageHandler,
  edgeVisitHandler,
  edgeCrawlHandler,
  edgeConversionHandler,
  edgeGovdeHandler,
  edgeGovdeMakbuzHandler,
} from '../controllers/edgeController.js';
import {
  createTenantEdgeKey,
  listTenantEdgeKeys,
  revokeTenantEdgeKey,
  downloadWordpressInjector,
} from '../controllers/edgeKeyController.js';
import {
  edgeWordpressConnectorManifestHandler,
  edgeWordpressDeploymentReceiptHandler,
} from '../controllers/wordpressConnectorController.js';

const router = Router();

router.get('/injector/wordpress', authenticate, requirePlanFeature('injector'), downloadWordpressInjector);

// Anahtar OLUŞTURMA injector planına bağlı (edge-serving ile aynı kural; ADMIN rol
// bypass'ı injector'a uygulanmaz → dashboard ile edge tutarlı). Listeleme + silme
// yalnız ownership: plan düşse bile kullanıcı eski anahtarlarını görüp İPTAL
// edebilmeli (güvenlik hijyeni).
router.post(
  '/tenants/:tenantId/keys',
  authenticate,
  requireTenantAccess((req) => req.params.tenantId),
  requireTenantInjectorAccess((req) => req.params.tenantId),
  asyncHandler(createTenantEdgeKey)
);
router.get(
  '/tenants/:tenantId/keys',
  authenticate,
  requireTenantAccess((req) => req.params.tenantId),
  asyncHandler(listTenantEdgeKeys)
);
router.delete(
  '/tenants/:tenantId/keys/:keyId',
  authenticate,
  requireTenantAccess((req) => req.params.tenantId),
  asyncHandler(revokeTenantEdgeKey)
);

router.get('/assets/:tenantId', edgeLimiter, asyncHandler(edgeAssetsHandler));
router.get('/llms-txt/:tenantId', edgeLimiter, asyncHandler(edgeLlmsTxtHandler));
/* SAYFA seviyesinde Studio içeriği (Worker per-page yeniden yazma yolu).
   ⚠️ Koruma handler İÇİNDE (`assertEdgeAccess`), kardeş edge uçlarıyla aynı
      kalıp: bu yüzey JWT değil tenant-scoped x-edge-key ile korunuyor. */
router.get('/page/:tenantId', edgeLimiter, asyncHandler(edgePageHandler));
router.get('/coaching/:tenantId', edgeLimiter, asyncHandler(edgeCoachingHandler));
/* SAYFA GÖVDESİNE uygulanacak kod değişiklikleri (WordPress eklentisi çekiyor).
   ⚠️ Koruma handler İÇİNDE (`assertEdgeAccess`), kardeş edge uçlarıyla aynı
      kalıp: bu yüzey JWT değil tenant-scoped x-edge-key ile korunuyor.
   ⚠️⚠️ Bu uç, kardeşlerinden farklı olarak EKLEME değil DEĞİŞTİRME listesi
      veriyor; ayrıntı ve kapılar `edgeGovdeHandler` başlığında. */
router.get('/govde/:tenantId', edgeLimiter, asyncHandler(edgeGovdeHandler));
/* Eklentinin UYGULAMA SONUCUNU bildirdiği uç. Çekme kanalında bir satırın
   gerçekten uygulanıp uygulanmadığını yalnız eklenti bilebiliyor; bu makbuz o
   halkayı kapatıyor. ⚠️ Yazan bir uç ama kimlik yüzeyi kardeşleriyle aynı
   (`x-edge-key`, handler içinde). */
router.post('/govde/:tenantId/makbuz', edgeLimiter, asyncHandler(edgeGovdeMakbuzHandler));
router.get('/content-drafts/:tenantId', edgeLimiter, asyncHandler(edgeContentDraftsHandler));
router.post('/content-drafts/:tenantId/:draftId/published', edgeLimiter, asyncHandler(edgeContentDraftPublishedHandler));

// AI-kaynaklı ziyaret atfı (beacon): AI motorundan gelen ziyareti raporlar.
// beaconLimiter: tenant-scoped + düşük tavan (DB şişme/DoS koruması).
router.post('/visit/:tenantId', beaconLimiter, asyncHandler(edgeVisitHandler));

// AI tarayıcı izleme (beacon): GPTBot/ClaudeBot/PerplexityBot… sayfa çekimini raporlar.
router.post('/crawl/:tenantId', beaconLimiter, asyncHandler(edgeCrawlHandler));

// AI-atıflı dönüşüm (beacon, A2): AI ziyaretinin form/arama/satın almaya dönüşmesi.
router.post('/conversion/:tenantId', beaconLimiter, asyncHandler(edgeConversionHandler));

// Connector v2: tenant edge key + timestamped HMAC + persistent nonce replay guard.
// The manifest is private/deterministic; receipts are immutable declarations and
// never mutate BoostRun deployment/verification state.
router.get(
  '/connector/:tenantId/manifest',
  edgeLimiter,
  asyncHandler(edgeWordpressConnectorManifestHandler)
);
router.post(
  '/connector/:tenantId/deployments/:boostRunId/receipt',
  edgeLimiter,
  asyncHandler(edgeWordpressDeploymentReceiptHandler)
);

export default router;
