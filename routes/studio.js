/**
 * Routes — /api/v1/studio (Okami Cloud Content Studio)
 *
 * ⚠️⚠️ HER ROTA ÜÇ KAPIDAN GEÇER: kimlik (authenticate) → tenant sahipliği
 *    (requireTenantAccess) → hız sınırı. Sahiplik kapısı `:tenantId`
 *    parametresine bağlı; yeni bir rota eklerken bu üçlüyü kopyalamak ŞART,
 *    yoksa tenant kimliğini tahmin eden biri başka bir hesabın içeriğini okur.
 *
 * ⚠️ YAZMA ve OKUMA farklı limitlere bağlı. AI üretimi ayrıca kendi kotasını
 *    (CONTENT_DRAFT) servis katmanında rezerve ediyor; hız sınırı onu
 *    değiştirmez, yalnız ani yığılmayı frenler.
 *
 * ⚠️ `authenticateOnboarding` takma adı: panelin tamamı bu kalıbı kullanıyor
 *    (bkz. routes/insights.js) — e-postası henüz doğrulanmamış kullanıcı da
 *    panelini görebilmeli. Tenant sahipliği kapısı DEĞİŞMİYOR.
 */

import { Router } from 'express';

import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticateOnboarding as authenticate, requireTenantAccess } from '../middleware/auth.js';
/* ⚠️⚠️ OKUMALARDA `dashboardLimiter` (08-17 hata düzeltmesi). Eskiden
   `apiReadLimiter` kullanılıyordu: dakikada 60 ve anahtar JWT DEĞİL IP
   (`keyGenerator` verilmemiş, express-rate-limit varsayılanı `req.ip`).
   Ölçüm: Studio ekranını açmak 6 okuma, bir doküman açmak 2, bir AI görevi
   1 + 20 yoklama = tek kullanıcı tek dakikada ~29 istek. İki kişi aynı ofis
   IP'sinden girince (hedef segment AJANS) kova kesin doluyordu. Dolduğunda
   panel bölümleri "Yuklenemedi" gösteriyor, AI yoklaması 429'u `catch`le
   yutup "üretim hâlâ sürüyor" diyordu.
   Kova ayrıca public `GET /api/deployments` ile PAYLAŞILIYORDU.
   `dashboardLimiter` panelin ölçülmüş maliyetine göre ayarlanmış (300/dk) ve
   JWT konusuna göre anahtarlanıyor; panelin geri kalanı zaten onu kullanıyor.
   ⚠️ `apiReadLimiter` yerinde DEĞİŞTİRİLMEDİ: onu public `routes/api.js` de
      kullanıyor, sınırını büyütmek orayı da gevşetirdi. */
import { dashboardLimiter as apiReadLimiter, tenantWriteLimiter } from '../middleware/rateLimiters.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import {
  analyzeStudioDocument,
  approveStudioRevision,
  createStudioInstallation,
  createStudioRevision,
  createStudioTarget,
  deliverStudioRevision,
  discoverStudioDocuments,
  discoverViaConnector,
  discoverViaSitemap,
  generateStudioDraft,
  getStudioSchemaTemplate,
  getStudioBrandProfile,
  getStudioDocument,
  getStudioOverview,
  getStudioJobStatus,
  getStudioRevision,
  getStudioTargetHealth,
  listStudioConnectors,
  listStudioDeployments,
  listStudioDocuments,
  listStudioInstallations,
  listStudioTargets,
  measureStudioImpact,
  previewStudioDelivery,
  revokeStudioInstallation,
  rollbackStudioDeployment,
  runStudioSiteGraph,
  submitStudioRevision,
  updateStudioBrandLocks,
  updateStudioBrandProfile,
  validateStudioRevision,
  validateStudioSchema,
  verifyStudioDeployment,
} from '../controllers/studioController.js';

const router = Router();

/**
 * Tenant sahiplik kapısı.
 *
 * ⚠️⚠️ TAKMA AD OLARAK YAZILDI, DİZİ SPREAD"İ OLARAK DEĞİL. Kapıyı
 *    `const gate = [authenticate, requireTenantAccess(...)]` diye paketleyip
 *    `...gate` ile yaymak ÇALIŞIR ama yapısal güvenlik testini
 *    (test/tenant-route-guard.test.js) KÖR EDER: o test dosyayı metin olarak
 *    tarıyor ve korumayı rota çağrısının içinde görmek zorunda. Tarayıcı
 *    `const X = requireTenantAccess(` takma adını tanıyor, spread"i tanımıyor.
 *    Güvenlik nöbetçisini kendi yazım tercihime uydurmak yerine yazımı
 *    nöbetçiye uyduruyorum.
 */
const tenantAccess = requireTenantAccess((req) => req.params.tenantId);

// ── Genel bakış ────────────────────────────────────────────────────────
router.get('/:tenantId/overview', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioOverview));

// ── Dokümanlar ─────────────────────────────────────────────────────────
router.get('/:tenantId/documents', authenticate, tenantAccess, apiReadLimiter, asyncHandler(listStudioDocuments));
router.post('/:tenantId/documents', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(discoverStudioDocuments));
router.get('/:tenantId/documents/:documentId', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioDocument));
router.post('/:tenantId/documents/:documentId/analyze', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(analyzeStudioDocument));
/* Connector tabanlı keşif: bağlı CMS'ten sayfaları listeler ve doküman defterine yazar. */
router.post('/:tenantId/discover', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(discoverViaConnector));
/* Site graph koşusu (C++ motoru). Ücretli API harcamıyor, kendi sitemizin
   verisiyle çalışıyor; bu yüzden kota kapısı yok, yalnız yazma limiti. */
router.post('/:tenantId/site-graph', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(runStudioSiteGraph));
/* Sitemap keşfi: mevcut SSRF korumalı sitemap servisini yeniden kullanıyor. */
router.post('/:tenantId/discover-sitemap', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(discoverViaSitemap));

// ── Schema yardımcıları ────────────────────────────────────────────────
/* ⚠️ Doğrulama ucu OKUMA limitine bağlı: panel her tuş vuruşunda değil,
   alan odaktan çıkınca çağırıyor; yine de yazma limiti burada fazla sıkı
   olurdu (hiçbir şey DEĞİŞTİRMİYOR). */
router.post('/:tenantId/schema/validate', authenticate, tenantAccess, apiReadLimiter, asyncHandler(validateStudioSchema));
router.get('/:tenantId/schema/template/:type', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioSchemaTemplate));

// ── Revision üretimi ───────────────────────────────────────────────────
router.post('/:tenantId/documents/:documentId/revisions', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(createStudioRevision));
/* AI üretimi: kota rezervasyonu servis katmanında (USAGE_OPERATIONS.CONTENT_DRAFT).
   ⚠️ Burada `usageGuard` KULLANILMIYOR, bilerek: rezervasyon üretimden hemen
      önce açılıp başarıda tüketiliyor, hatada bırakılıyor. Middleware katmanında
      rezerve etmek, model çağrısı hiç yapılmadan hata verilen yollarda (bozuk
      görev adı, doküman yok) kotayı gereksiz meşgul ederdi. */
/* ⚠️⚠️ PLAN KAPISI (08-17 hata düzeltmesi). Bu uçta plan denetimi YOKTU: kota
   kontrolü yalnız kuyruk işçisinde (`writerService`) koşuyordu. FREE planda
   `contentDrafts: 0` olduğu için uç 202 + "kuyruğa alındı" diyor, işçi 429 alıp
   işi `{skipped}` olarak BAŞARIYLA bitiriyor, panel 20 tur × 3 sn yoklayıp
   "Uretim hala suruyor" yazıyordu. Asla görünmeyecek. Kullanıcı kotasının
   dolduğunu Studio ekranında hiç öğrenemiyordu: FREE kademesinin tamamı için
   AI Writer sessizce ölüydü.
   ⚠️ Kardeş uç `routes/insights.js` bu kapıyı zaten taşıyor ve oradaki yorum
      aynı olayın 08-14'te yaşandığını yazıyor. Panel `PLAN_UPGRADE_REQUIRED`
      403'ünü zaten işliyor, yani kullanıcı artık NEDEN olmadığını görüyor. */
router.post('/:tenantId/documents/:documentId/ai-draft', authenticate, tenantAccess, tenantWriteLimiter, requirePlanFeature('contentDrafts'), asyncHandler(generateStudioDraft));

// ── Revision yaşam döngüsü ─────────────────────────────────────────────
router.get('/:tenantId/revisions/:revisionId', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioRevision));
/* ⚠️ Kuyruk işinin durumu. Panel bunu yoklamadan "üretim ne oldu" sorusunu
   dürüstçe cevaplayamıyor: atlanan iş (kota/plan) hiç revision üretmiyor. */
router.get('/:tenantId/jobs/:trackerId', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioJobStatus));
router.post('/:tenantId/revisions/:revisionId/validate', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(validateStudioRevision));
router.post('/:tenantId/revisions/:revisionId/submit', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(submitStudioRevision));
router.post('/:tenantId/revisions/:revisionId/approve', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(approveStudioRevision));

// ── Connector"lar ve dağıtım hedefleri ─────────────────────────────────
router.get('/:tenantId/connectors', authenticate, tenantAccess, apiReadLimiter, asyncHandler(listStudioConnectors));
router.get('/:tenantId/targets', authenticate, tenantAccess, apiReadLimiter, asyncHandler(listStudioTargets));
router.post('/:tenantId/targets', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(createStudioTarget));
router.get('/:tenantId/targets/:targetId/health', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioTargetHealth));

// ── Teslim ve doğrulama ────────────────────────────────────────────────
/* ⚠️ "Yayınla" diye TEK bir uç YOK, bilerek: onay (approve) ve teslim
   (deliver) ayrı fiiller ve ayrı yetki/denetim noktaları. Tek uca indirmek,
   doğrulama kapısını atlayan bir kısayol yaratmanın en kolay yolu olurdu. */
router.post('/:tenantId/revisions/:revisionId/preview', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(previewStudioDelivery));
router.post('/:tenantId/revisions/:revisionId/deliver', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(deliverStudioRevision));

router.get('/:tenantId/deployments', authenticate, tenantAccess, apiReadLimiter, asyncHandler(listStudioDeployments));
router.post('/:tenantId/deployments/:deploymentId/verify', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(verifyStudioDeployment));
router.post('/:tenantId/deployments/:deploymentId/measure-impact', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(measureStudioImpact));
router.post('/:tenantId/deployments/:deploymentId/rollback', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(rollbackStudioDeployment));

// ── Connector kurulumları (paylaşılan sır) ─────────────────────────────
/* ⚠️ Sır ÜRETME ucu yazma limitine bağlı: her istek yeni bir sır üretiyor ve
   eski kurulumu iptal etmeden bırakıyor. Sınırsız çağrı, tabloyu şişirmenin
   ve hangi sırrın geçerli olduğunu bulanıklaştırmanın yolu olurdu. */
router.get('/:tenantId/installations', authenticate, tenantAccess, apiReadLimiter, asyncHandler(listStudioInstallations));
router.post('/:tenantId/installations', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(createStudioInstallation));
router.delete('/:tenantId/installations/:installationId', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(revokeStudioInstallation));

// ── Marka Profili ──────────────────────────────────────────────────────
router.get('/:tenantId/brand-profile', authenticate, tenantAccess, apiReadLimiter, asyncHandler(getStudioBrandProfile));
router.put('/:tenantId/brand-profile', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(updateStudioBrandProfile));
router.put('/:tenantId/brand-profile/locks', authenticate, tenantAccess, tenantWriteLimiter, asyncHandler(updateStudioBrandLocks));

export default router;
