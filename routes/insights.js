/**
 * Routes — /api/v1/insights (JWT korumalı + RBAC)
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
/* ⚠️⚠️ PANEL SEKMELERİNİN TAMAMI BURADAN BESLENİYOR, o yüzden bu dosyadaki
   `authenticate` adı `authenticateOnboarding`e bağlandı (08-14 kullanıcı
   kararı): e-postası doğrulanmamış kullanıcı da panelini görebilmeli.
   ⚠️ Takma ad bilinçli — 25 rotayı tek tek değiştirmek yerine kapı TEK YERDEN
      seçiliyor, yani ileride sıkılaştırmak da tek satır. `checkRole` ve
      `requireTenantAccess` kapıları değişmedi.
   ⚠️ Gerekçenin tamamı `routes/dashboard.js` ve `middleware/auth.js`te. */
import { authenticateOnboarding as authenticate, checkRole, requireTenantAccess } from '../middleware/auth.js';
import { dashboardLimiter, tenantWriteLimiter, apiWriteLimiter } from '../middleware/rateLimiters.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { requireCrawlCooldown } from '../middleware/crawlCooldown.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
import {
  approveContentDraftHandler,
  connectWordpressHandler,
  disconnectWordpressHandler,
  generateContentDrafts,
  getAiTraffic,
  getAiCrawlers,
  getContentDrafts,
  getInsights,
  getKpis,
  getPilot,
  getSerpRank,
  getCompetitorSeo,
  runCompetitorCrawl,
  createSharedReportHandler,
  getTechnicalCrawl,
  getEntityAudit,
  getSectorBenchmark,
  getHoldout,
  getRobotsAudit,
  getDirectoryPresence,
  getSectorQueries,
  getMetricsCsv,
  createCaseStudyHandler,
  publishTechnicalFix,
  getWordpress,
  publishContentDraftHandler,
  runTechnicalCrawl,
  sendPilot,
  trackSerpRank,
  updateActionProgress,
  firsatBaslatHandler,
  firsatTahminHandler,
} from '../controllers/insightsController.js';

const router = Router();

router.get(
  '/:tenantId',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getInsights)
);

// Dönem-pencereli KPI'lar (overview Günlük/Haftalık/Aylık toggle): taranan/atıf/gap aggregate.
router.get(
  '/:tenantId/kpis',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getKpis)
);

// Pilot / Growth raporu (önce/sonra + ilk 7 gün hedefleri + koçluk direktifi).
router.get(
  '/:tenantId/pilot',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getPilot)
);

// AI-kaynaklı trafik atfı (ChatGPT/Perplexity/Gemini… → ziyaret).
router.get(
  '/:tenantId/ai-traffic',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getAiTraffic)
);

// AI tarayıcı izleme (GPTBot/ClaudeBot/PerplexityBot… site taraması) — öncü gösterge.
router.get(
  '/:tenantId/ai-crawlers',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getAiCrawlers)
);

// SERP rank takibi (#Faz 3): tracked sorgular için Google sıralaması (SerpApi, ücretli).
router.get(
  '/:tenantId/serp-rank',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getSerpRank)
);

// Rank'i şimdi ölç (ADMIN — her sorgu bir SerpApi araması harcar).
router.post(
  '/:tenantId/serp-rank/track',
  authenticate,
  checkRole(['ADMIN']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(trackSerpRank)
);

// Rakip SEO karşılaştırması (#12): tenant + rakip on-page audit + SERP rank yan yana.
router.get(
  '/:tenantId/competitor-seo',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getCompetitorSeo)
);

// Paylaşılabilir GEO+SEO sağlık raporu (#13): snapshot dondur → public token URL.
router.post(
  '/:tenantId/shared-report',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(createSharedReportHandler)
);

// Vaka çalışması (C): doğrulanmış boost önce/sonra → paylaşılır sonuç one-pager'ı.
router.post(
  '/:tenantId/case-study',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(createCaseStudyHandler)
);

/* ⚠️ SALT OKUNUR TAHMİN. Kullanıcı maliyeti TIKLAMADAN ÖNCE görsün diye ayrı
   uç: başlatma yanıtında döndürmek, işi başlattıktan sonra göstermek olurdu ve
   o noktada para zaten harcanıyor. Yan etkisi olmadığı için okuma
   sınırlayıcısında ve GET. */
router.get(
  '/:tenantId/firsat/:actionCode/tahmin',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(firsatTahminHandler)
);

/* Fırsatı çalıştırılabilir işe çevirir (fırsat -> onay/kuyruk -> koşum).
   ⚠️ `dashboardLimiter` DEĞİL `apiWriteLimiter`: bu uç kuyruğa iş atıyor ve o
      iş PARA harcıyor. Okuma sınırlayıcısı burada yetersizdi. */
router.post(
  '/:tenantId/firsat/:actionCode/baslat',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  apiWriteLimiter,
  asyncHandler(firsatBaslatHandler)
);

// Rakip teknik crawl (#12-B): AĞIR (≤12 sayfa) → ADMIN-tetikli, tek rakip.
router.post(
  '/:tenantId/competitors/:competitorId/crawl',
  authenticate,
  checkRole(['ADMIN']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(runCompetitorCrawl)
);

// Teknik SEO crawl (#Faz 4): kırık link + redirect zinciri + duplicate.
router.get(
  '/:tenantId/technical-crawl',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getTechnicalCrawl)
);

// Entity/otorite hazırlığı (C3): sameAs boşlukları + konum + Wikidata kaydı (canlı).
router.get(
  '/:tenantId/entity-audit',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getEntityAudit)
);

// Sektör benchmark (moat): anonim cross-tenant agrega — sektör ort. vs tenant.
router.get(
  '/:tenantId/sector-benchmark',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getSectorBenchmark)
);

// Holdout/kontrol grubu (moat): boost'lanan vs boost'lanmayan sorgu diff-in-diff.
router.get(
  '/:tenantId/holdout',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getHoldout)
);

// robots.txt AI-bot erişim denetimi (F2): cevap-motoru botları engelli mi.
router.get(
  '/:tenantId/robots-audit',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getRobotsAudit)
);

// 3. taraf otorite-dizin varlık denetimi (#1): AI'ın alıntıladığı dizinlerde profil var mı.
router.get(
  '/:tenantId/directory-presence',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getDirectoryPresence)
);

// Sektör-özel sorgu paketi önerisi (#3): tenant sektörüne göre hazır TR takip-sorguları.
router.get(
  '/:tenantId/sector-queries',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getSectorQueries)
);

// CSV export (F1): metrik geçmişini ajans raporlaması için dışa aktar.
router.get(
  '/:tenantId/export',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getMetricsCsv)
);

/* Teknik taramayı şimdi çalıştır.
   ⚠️⚠️ 08-14 ÜRÜN KARARI: uç ADMIN-only'den CLIENT'e AÇILDI. Gerekçe: SEO
      ekranının tek birincil aksiyonu buydu, düğme herkese görünüyordu ve ödeme
      yapan her müşteride 403 dönüyordu. Üstelik bu taramayı tazeleyen BAŞKA hiçbir
      yol yok (haftalık ajan `crawlTenantSite` çağırmıyor), yani ADMIN elle
      koşturmadıkça müşterinin teknik SEO verisi sonsuza kadar bayat kalıyordu.
   ⚠️ Kota BİLEREK yok: tarama ücretli API/LLM harcamıyor, müşterinin kendi
      sitesine sınırlı (≤12 sayfa) HTTP atıyor. Satılan "manuel tarama" hakkı AI
      atıf taramasıdır; ücretsiz bir işlemi ondan düşmek müşteriyi soymak olurdu.
      Fren iki katmanlı: tenant başına bekleme + JWT başına yazma limitleyicisi. */
router.post(
  '/:tenantId/technical-crawl/run',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  tenantWriteLimiter,
  requireCrawlCooldown(),
  asyncHandler(runTechnicalCrawl)
);

// Düzeltme listesini WP'ye DRAFT görev-sayfası olarak bas (#14, ADMIN — WP'ye yazar).
router.post(
  '/:tenantId/technical-fix/publish',
  authenticate,
  checkRole(['ADMIN']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(publishTechnicalFix)
);

// Pilot raporunu hemen e-postala (ADMIN).
router.post(
  '/:tenantId/pilot/email',
  authenticate,
  checkRole(['ADMIN']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(sendPilot)
);

router.get(
  '/:tenantId/content-drafts',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getContentDrafts)
);

/* İçerik taslağı üretimi, GERÇEK LLM PARASI (site metni çıkarımı + üretim çağrısı).
   ⚠️⚠️ 08-14'e kadar bu uçta ne plan ne kota kapısı vardı; tek fren
      `dashboardLimiter` (100/dk) idi. Ömür boyu 1 tarama hakkı olan FREE hesap,
      panelde bu ucu çağıran ÜÇ düğmeden birine arka arkaya basarak sınırsız
      üretim tetikleyebiliyordu.
   ⚠️ Sıra bilinçli: limitleyici → plan kapısı → kota rezervasyonu. Limitleyici en
      önde ki reddedilen istek plan/kota sorgularını hiç açmasın.
   ⚠️ `settleUsage`: uç senkron çalışıyor (kuyruk yok) → rezervasyonu başarıda
      tüketen, hatada bırakan sarmalayıcı. Gerekçesi middleware/usageSettle.js'te.
   ⚠️⚠️ KOTA BİRİMİ "ÜRETİM", TASLAK DEĞİL: `usageGuard` istek başına 1 rezerve
      eder, tek istek ise en fazla `TASLAK_URETIM_BASINA_TAVAN` (3) taslak yaratır.
      PRO'nun 30'u = ayda 30 üretim (≤90 taslak). Taslak birimine ÇEVİRMEDİK
      çünkü para üretim başına yanıyor (1 site çıkarımı + 1 LLM çağrısı, taslak
      sayısı aynı çağrının içinde) ve rezervasyon üretimden ÖNCE açılıyor, yani
      gerçek taslak sayısı henüz bilinmiyor; üst sınırı rezerve edip sonra
      düşürmek kullanıcıya "3 hakkım gitti, 1 taslak aldım" olarak yansırdı.
      Panel etiketi API'den geliyor (`usage.contentDrafts.unitLabel`). */
router.post(
  '/:tenantId/content-drafts/generate',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  requirePlanFeature('contentDrafts'),
  usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT, {
    tenantId: (req) => req.params.tenantId,
    reason: (req) => `api:content-drafts:${req.params.tenantId}`,
  }),
  asyncHandler(settleUsage(generateContentDrafts, { reason: 'content-drafts-failed' }))
);

/* Onay ve yayın uçlarında plan kapısı BİLEREK YOK (08-14 ikinci turda soruldu,
   ölçülerek karar verildi): ikisi de sağlayıcı parası harcamıyor (onay tek satır
   status güncellemesi, yayın müşterinin KENDİ WordPress'ine kendi kimliğiyle
   yazıyor). Kapı koymak, ücretliyken üretilmiş bir taslağı sonradan FREE'ye düşen
   müşterinin elinden almak olurdu; üretim kapısı zaten üretimin kendisinde.
   ⚠️ FREE bir hesapta taslak OLUŞMASININ tek yolu geçmişte ücretli olmak: manuel
      uç 403, autopilot da artık plan kapısının arkasında. */
router.patch(
  '/:tenantId/content-drafts/:draftId/approve',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(approveContentDraftHandler)
);

// Onaylı taslağı tenant'ın WordPress'ine DRAFT post olarak bas (aktüatör).
router.post(
  '/:tenantId/content-drafts/:draftId/publish',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(publishContentDraftHandler)
);

// WordPress REST yayın bağlantısı (application password — şifreli saklanır).
router.get(
  '/:tenantId/wordpress',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(getWordpress)
);

router.post(
  '/:tenantId/wordpress/connect',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(connectWordpressHandler)
);

router.delete(
  '/:tenantId/wordpress',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(disconnectWordpressHandler)
);

router.patch(
  '/:tenantId/actions/:actionKey',
  authenticate,
  checkRole(['ADMIN', 'CLIENT']),
  requireTenantAccess((req) => req.params.tenantId),
  dashboardLimiter,
  asyncHandler(updateActionProgress)
);

export default router;
