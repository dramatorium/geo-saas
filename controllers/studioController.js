/**
 * Studio Controller — Okami Cloud Content Studio HTTP yüzeyi.
 *
 * ⚠️⚠️ HER UÇ TENANT-KAPSAMLI. Rota katmanı `requireTenantAccess` ile
 *    sahipliği doğruluyor; bu dosyadaki servis çağrıları da tenantId"yi ayrıca
 *    taşıyor (savunma derinliği: rota yanlış bağlanırsa servis yine reddeder).
 *
 * ⚠️ ONAY VE DAĞITIM AYRI UÇLARDA, bilerek. Tek bir "yayınla" ucu, doğrulama
 *    kapısını atlayan bir kısayol yaratmanın en kolay yolu olurdu.
 */

import { AppError } from '../middleware/errorHandler.js';
import { icerikTakvimi } from '../services/content/takvim.js';
import { entegrasyonKatalogu } from '../services/connectors/katalog.js';
import { calistirilabilir } from '../services/agents/isler.js';
import prisma from '../services/db/prisma.js';
import { cacheDel } from '../services/cache/redisCache.js';
import { edgePageCacheKey } from '../services/studio/urlKey.js';
import logger from '../services/logger.js';
import { getBrandProfile, profileCompleteness, setLockedFields, upsertBrandProfile } from '../services/brand/brandProfile.js';
import { LOCKABLE_FIELDS } from '../services/brand/placeholders.js';
import {
  discoverDocuments,
  getDocument,
  listDocuments,
} from '../services/studio/documentService.js';
import {
  approveRevision,
  buildRevisionDiff,
  createRevision,
  getRevision,
  listRevisions,
  submitForReview,
} from '../services/studio/revisionService.js';
import { validateRevision } from '../services/studio/validationRunner.js';
import { analysisEngineHealth, isFresh, latestAnalysis, runDocumentAnalysis } from '../services/studio/analysisService.js';
import { analyzeRevision, compareAnalyses, NOT_MEASURED } from '../services/studio/pageAnalyzer.js';
import { WRITER_TASKS } from '../services/studio/aiWriter.js';
import { enqueueStudioWrite } from '../services/queue/index.js';
import { runSiteGraphAnalysis } from '../services/sitegraph/siteGraphService.js';
import { assertCapability } from '../services/connectors/contract.js';
import { getConnector } from '../services/connectors/registry.js';
import { lengthReport, normalizeSeo } from '../services/studio/seoShape.js';
import {
  SUPPORTED_TYPES,
  schemaPreview,
  schemaTemplate,
  suggestSchemaType,
  validateSchemaPayload,
} from '../services/studio/schemaTypes.js';
import { discoverSitemap } from '../services/boost/sitemap.js';
import { listDeployments } from '../services/studio/deploymentService.js';
import { captureBaseline, measureDeploymentImpact } from '../services/studio/impactService.js';
import { hasConnector, listConnectors } from '../services/connectors/registry.js';
import {
  createInstallation,
  listInstallations,
  publicInstallation,
  revokeInstallation,
} from '../services/connectors/installations.js';
import {
  checkTargetHealth,
  createTarget,
  deliverRevision,
  listTargets,
  previewDelivery,
  rollbackToLastKnownGood,
  verifyDeploymentLive,
} from '../services/connectors/deliveryService.js';

function tenantIdOf(req) {
  const id = req.params.tenantId;
  if (!id) throw new AppError('tenantId zorunlu.', 400);
  return id;
}

/** GET /api/v1/studio/:tenantId/overview */
export async function getStudioOverview(req, res) {
  const tenantId = tenantIdOf(req);

  const [documents, profile, health, deployments] = await Promise.all([
    listDocuments(tenantId, { take: 200 }),
    getBrandProfile(tenantId),
    analysisEngineHealth(tenantId),
    prisma.contentDeployment.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 50 }),
  ]);

  const runs = await prisma.analysisRun.findMany({
    where: { tenantId, scope: 'DOCUMENT' },
    orderBy: { startedAt: 'desc' },
    take: 200,
  });

  // Doküman başına EN SON analiz.
  const latestByDoc = new Map();
  for (const run of runs) {
    if (run.documentId && !latestByDoc.has(run.documentId)) latestByDoc.set(run.documentId, run);
  }

  const scored = [...latestByDoc.values()].filter((r) => typeof r.score === 'number');
  const averageScore = scored.length
    ? Math.round(scored.reduce((sum, r) => sum + r.score, 0) / scored.length)
    : null;

  // Kritik eksikler: bulgu kodu bazında sayım.
  const criticalCounts = new Map();
  for (const run of latestByDoc.values()) {
    for (const finding of Array.isArray(run.findings) ? run.findings : []) {
      if (finding.severity !== 'critical') continue;
      criticalCounts.set(finding.code, (criticalCounts.get(finding.code) || 0) + 1);
    }
  }

  const lastRun = runs[0] || null;

  return res.status(200).json({
    error: false,
    overview: {
      documentCount: documents.length,
      analyzedCount: latestByDoc.size,
      /* ⚠️ `null` = ÖLÇÜLMEDİ, sıfır DEĞİL. Panel bu ikisini ayrı basmalı:
         hiç analiz koşmamış bir hesaba "skorunuz 0" yazmak yalan olurdu. */
      averageScore,
      lastAnalysisAt: lastRun?.completedAt || null,
      criticalIssues: [...criticalCounts.entries()]
        .map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count),
      notMeasured: [...NOT_MEASURED],
      engineHealth: health,
      brandProfile: {
        exists: Boolean(profile),
        completeness: profileCompleteness(profile),
        lockedFields: profile?.lockedFields || [],
      },
      deployments: {
        total: deployments.length,
        byState: deployments.reduce((acc, d) => {
          acc[d.state] = (acc[d.state] || 0) + 1;
          return acc;
        }, {}),
        // Etki durumu dağıtım durumundan AYRI raporlanır.
        byImpact: deployments.reduce((acc, d) => {
          acc[d.impactState] = (acc[d.impactState] || 0) + 1;
          return acc;
        }, {}),
      },
    },
  });
}

/** GET /api/v1/studio/:tenantId/documents */
export async function listStudioDocuments(req, res) {
  const tenantId = tenantIdOf(req);
  const documents = await listDocuments(tenantId, {
    take: Number(req.query.take) || 100,
    skip: Number(req.query.skip) || 0,
    connectorType: typeof req.query.connectorType === 'string' ? req.query.connectorType : null,
  });

  const runs = await prisma.analysisRun.findMany({
    where: { tenantId, scope: 'DOCUMENT' },
    orderBy: { startedAt: 'desc' },
    take: 500,
  });
  const latestByDoc = new Map();
  for (const run of runs) {
    if (run.documentId && !latestByDoc.has(run.documentId)) latestByDoc.set(run.documentId, run);
  }

  return res.status(200).json({
    error: false,
    documents: documents.map((doc) => {
      const run = latestByDoc.get(doc.id) || null;
      return {
        ...doc,
        analysis: run
          ? { score: run.score, state: run.state, degraded: run.degraded, completedAt: run.completedAt, fresh: isFresh(run) }
          : null,
      };
    }),
  });
}

/** POST /api/v1/studio/:tenantId/documents — elle/toplu doküman ekleme. */
export async function discoverStudioDocuments(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const entries = Array.isArray(body.documents) ? body.documents : [];
  if (!entries.length) throw new AppError('En az bir doküman gönderin.', 400);

  const result = await discoverDocuments(tenantId, entries.map((entry) => ({
    canonicalUrl: entry?.canonicalUrl,
    title: entry?.title ?? null,
    sourceType: entry?.sourceType === 'CONNECTOR' ? 'CONNECTOR' : 'MANUAL',
    externalDocumentId: entry?.externalDocumentId ?? null,
    externalSiteId: entry?.externalSiteId ?? null,
    connectorType: entry?.connectorType ?? null,
    connectorMetadata: entry?.connectorMetadata ?? null,
  })));

  /* ⚠️⚠️ HİÇBİR ŞEY OLUŞMADIYSA 201 DEĞİL (08-17 düzeltmesi). `discoverDocuments`
     hataları satır bazında yutuyor; denetleyici sonucu okumadan 201 basınca panel
     2xx"i başarı sayıp yeşil "Sayfa eklendi." bildirimi gösteriyordu. Adres elle
     yazıldığı için yazım hatası kural, istisna değil: kullanıcı hiçbir şey
     eklenmediği hâlde eklendiğini sanıyordu. */
  const olusan = (result?.created || 0) + (result?.updated || 0);
  if (olusan === 0 && (result?.errors || []).length) {
    throw new AppError(result.errors[0]?.message || 'Hiçbir doküman eklenemedi.', 400, { result });
  }
  return res.status(201).json({ error: false, result });
}

/** GET /api/v1/studio/:tenantId/documents/:documentId */
export async function getStudioDocument(req, res) {
  const tenantId = tenantIdOf(req);
  const { documentId } = req.params;

  const [document, analysis, revisions, live, deployments] = await Promise.all([
    getDocument(tenantId, documentId),
    latestAnalysis(tenantId, documentId),
    listRevisions(tenantId, documentId, { take: 20 }),
    prisma.seoConfiguration.findFirst({ where: { tenantId, documentId } }),
    prisma.contentDeployment.findMany({ where: { tenantId, documentId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);

  /* ⚠️ Schema ÖNERİSİ bir TAHMİN olarak veriliyor (`confidence` + `reason`).
     Kesin karar gibi sunup otomatik uygulamak, sayfayı olduğundan başka bir
     şey gibi işaretlemek olurdu. */
  const schemaSuggestion = suggestSchemaType({
    canonicalUrl: document.canonicalUrl,
    title: document.title || '',
    signals: analysis?.metrics?.signals || {},
  });

  return res.status(200).json({
    error: false,
    document,
    analysis: analysis ? { ...analysis, fresh: isFresh(analysis) } : null,
    liveConfiguration: live,
    revisions,
    deployments,
    lengthReport: live ? lengthReport(live) : null,
    schemaSuggestion,
    schemaTypes: [...SUPPORTED_TYPES],
  });
}

/**
 * POST /api/v1/studio/:tenantId/schema/validate
 *
 * Panelin canlı geri bildirimi. Sonuç `valid:false` olsa bile HTTP 200 döner:
 * geçersiz schema bir kullanıcı girdisi durumudur, sunucu arızası değil.
 */
export async function validateStudioSchema(req, res) {
  tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const sonuc = validateSchemaPayload(body.schemaJson ?? null);
  return res.status(200).json({ error: false, ...sonuc });
}

/** GET /api/v1/studio/:tenantId/schema/template/:type */
export async function getStudioSchemaTemplate(req, res) {
  tenantIdOf(req);
  const template = schemaTemplate(req.params.type);
  if (!template) {
    throw new AppError(`Desteklenmeyen schema türü: ${req.params.type}`, 400, { supported: [...SUPPORTED_TYPES] });
  }
  return res.status(200).json({ error: false, template, preview: schemaPreview(template) });
}

/**
 * POST /api/v1/studio/:tenantId/discover-sitemap
 *
 * Sitemap üzerinden otomatik doküman keşfi.
 *
 * ⚠️ Mevcut sitemap servisi yeniden kullanılıyor (`services/boost/sitemap.js`);
 *    ikinci bir crawler YAZILMADI. O servis SSRF korumalı fetch kullanıyor ve
 *    sayfa sayısını sınırlıyor.
 */
export async function discoverViaSitemap(req, res) {
  const tenantId = tenantIdOf(req);
  const tenant = await prisma.tenant.findFirst({ where: { id: tenantId }, select: { url: true } });
  if (!tenant?.url) throw new AppError('Tenant adresi tanımlı değil.', 400);

  let sitemap;
  try {
    sitemap = await discoverSitemap(tenant.url, { maxUrls: 100 });
  } catch (err) {
    // ⚠️ Sitemap YOKLUĞU bir arıza değil: çoğu küçük sitede yok. 409 ile
    //    "bulunamadı" diyoruz, 500 ile "bizde hata var" demiyoruz.
    /* ⚠️⚠️ İZ BIRAKIYORUZ (08-17). Bu dal HER istisnayı aynı 409'a çeviriyor:
       zaman aşımı, DNS hatası ve BİZİM kodumuzdaki bir TypeError da dahil.
       `errorHandler` operasyonel 4xx'i Sentry'ye göndermediği ve burada log
       olmadığı için kendi arızamız "sizin sitenizde sitemap yok" diye görünüyor
       ve hiçbir yerde iz bırakmıyordu. */
    logger.warn('[studio] sitemap keşfi başarısız', { tenantId, message: err?.message });
    throw new AppError('Site haritası bulunamadı ya da okunamadı.', 409, { detail: err?.message ? 'fetch_failed' : null });
  }

  const urls = Array.isArray(sitemap?.pageUrls) ? sitemap.pageUrls : [];
  if (!urls.length) {
    return res.status(200).json({
      error: false,
      result: { created: 0, updated: 0, skipped: 0, errors: [], documents: [] },
      note: 'Site haritasında sayfa bulunamadı.',
    });
  }

  const result = await discoverDocuments(tenantId, urls.map((url) => ({ canonicalUrl: url, sourceType: 'URL' })));
  return res.status(200).json({ error: false, result, sitemapCount: urls.length });
}

/**
 * GET /api/v1/studio/:tenantId/jobs/:trackerId
 *
 * Kuyruk işinin DURUMU. Panelin "üretim ne oldu" sorusunun tek dürüst cevabı:
 * revision listesini yoklamak, iş ATLANDIYSA (kota/plan) hiç cevap vermiyor.
 *
 * ⚠️ `errorLog` DIŞARI VERİLMİYOR: o kolon hata kanalı ve dahili ayrıntı
 *    taşıyabilir. Panelin ihtiyacı olan üç şey var: durum, atlama kodu ve
 *    atlamanın insan-okur cümlesi.
 */
export async function getStudioJobStatus(req, res) {
  const tenantId = tenantIdOf(req);
  const tracker = await prisma.jobQueueTracker.findFirst({
    where: { id: req.params.trackerId, tenantId },
    select: { id: true, jobType: true, status: true, skipCode: true, skipReason: true, createdAt: true, updatedAt: true },
  });
  if (!tracker) throw new AppError('İş kaydı bulunamadı.', 404);
  return res.status(200).json({ error: false, job: tracker });
}

/** POST /api/v1/studio/:tenantId/documents/:documentId/analyze */
export async function analyzeStudioDocument(req, res) {
  const tenantId = tenantIdOf(req);
  const { documentId } = req.params;
  const run = await runDocumentAnalysis({ tenantId, documentId });
  return res.status(200).json({
    error: false,
    analysis: run,
    // ⚠️ DEGRADED/FAILED açıkça dışarı veriliyor: panel "eksik ölçüm"ü
    //    "düşük skor" gibi göstermemeli.
    degraded: run.degraded,
    degradedReason: run.degradedReason,
  });
}

/** POST /api/v1/studio/:tenantId/documents/:documentId/revisions — elle revision. */
export async function createStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const { documentId } = req.params;
  const body = req.body && typeof req.body === 'object' ? req.body : {};

  if (body.seo?.schemaJson) {
    const schemaCheck = validateSchemaPayload(body.seo.schemaJson);
    if (!schemaCheck.valid) {
      throw new AppError(`Schema geçersiz: ${schemaCheck.issues[0].message}`, 400, { issues: schemaCheck.issues });
    }
  }

  const revision = await createRevision({
    tenantId,
    documentId,
    seo: body.seo || {},
    bodyHtml: typeof body.bodyHtml === 'string' ? body.bodyHtml : null,
    origin: 'HUMAN',
    rationale: typeof body.rationale === 'string' ? body.rationale : null,
    /* ⚠️⚠️ `sub`, `id` DEĞİL (08-17 düzeltmesi). JWT gövdesinde kullanıcı
       kimliği `sub` alanında (`middleware/auth.js` `signToken`); `req.user` o
       gövdeden kuruluyor ve `id` diye bir anahtar HİÇ oluşmuyor. `req.user?.id`
       yazıldığı sürece her revision"ın "oluşturan" ve "onaylayan" alanı sessizce
       null yazılıyordu: "bu içeriği canlıya çıkmaya kim onayladı" sorusu çok
       kullanıcılı workspace"te sonsuza dek cevapsız kalıyor ve geriye dönük
       üretilemiyor. Deponun geri kalanındaki 27 çağrının hepsi `sub` kullanıyor. */
    createdById: req.user?.sub || null,
  });

  const { revision: validated, validation } = await validateRevision({ tenantId, revisionId: revision.id });
  return res.status(201).json({ error: false, revision: validated, validation });
}

/** POST /api/v1/studio/:tenantId/documents/:documentId/ai-draft */
export async function generateStudioDraft(req, res) {
  const tenantId = tenantIdOf(req);
  const { documentId } = req.params;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const task = typeof body.task === 'string' ? body.task : '';

  if (!WRITER_TASKS.includes(task)) {
    throw new AppError(`Bilinmeyen görev. İzin verilenler: ${WRITER_TASKS.join(', ')}`, 400);
  }

  const tenant = await prisma.tenant.findFirst({ where: { id: tenantId }, select: { workspaceId: true } });
  await getDocument(tenantId, documentId); // sahiplik kapısı, kuyruğa atmadan önce

  /**
   * ⚠️⚠️ ÜRETİM KUYRUĞA GİDİYOR, İSTEK İÇİNDE ÇALIŞMIYOR.
   *    Senkron çağrı üç şeyi birden bozuyordu:
   *      1. LLM 30+ sn sürebiliyor; HTTP isteği zaman aşımına düşünce kullanıcı
   *         "olmadı" sanıp tekrar basıyor ve İKİNCİ bir fatura yazılıyordu.
   *      2. Kuyruğun tekilleştirmesi devre dışı kalıyordu (çift tıklama = çift
   *         LLM çağrısı).
   *      3. `JobQueueTracker` kaydı hiç açılmadığı için panelin "son işlemler"
   *         listesinde bu iş görünmüyordu.
   *    Artık uç 202 dönüyor ve iş kuyruktan yürüyor.
   *
   * ⚠️ Kuyruk erişilemezse (Redis kapalı) SESSİZ KALMIYORUZ: hata yukarı
   *    çıkıyor ve kullanıcı "üretim başlatılamadı" görüyor. Senkron yedeğe
   *    düşmek, tam da kaçındığımız çift-fatura yolunu geri açardı.
   */
  const job = await enqueueStudioWrite({
    tenantId,
    documentId,
    task,
    options: body.options && typeof body.options === 'object' ? body.options : {},
    // ⚠️ Workspace TENANT'tan okunuyor, istek gövdesinden DEĞİL: gövdeden almak
    //    başka bir hesabın kotasından harcama yapmanın yolu olurdu.
    workspaceId: tenant?.workspaceId || null,
    createdById: req.user?.sub || null,
  });

  /* ⚠️⚠️ `trackerId` DE DÖNÜYOR (08-17 hata düzeltmesi). Panel yalnız revision
     listesini yokluyordu: iş kota dolu diye ATLANIRSA (kuyrukta `{skipped}` ile
     BAŞARIYLA biter) yeni revision hiç oluşmuyor ve panel 20 tur boyunca boşa
     bakıp "Uretim hala suruyor" yazıyordu. Asla görünmeyecek. Kullanıcı
     kotasının dolduğunu Studio ekranında hiç öğrenemiyordu; bilgi yalnız ayrı
     bir ekranın karışık "son işlemler" listesinde vardı ve oradan da düşüyordu.
     İzleyici kaydında `skipCode` ve `skipReason` ZATEN yazılıyordu, panel onları
     hiç görmüyordu. */
  return res.status(202).json({
    error: false,
    queued: true,
    jobId: job?.id || null,
    trackerId: job?.data?.trackerId || null,
    message: 'İçerik üretimi kuyruğa alındı. Hazır olduğunda revision listesinde görünecek.',
  });
}

/**
 * POST /api/v1/studio/:tenantId/site-graph
 *
 * C++ site graph motorunu çalıştırır (senkron: motor hızlı ve LLM harcamıyor).
 *
 * ⚠️ Motor yoksa 200 + `degraded` döner, hata DEĞİL. Panel bunu "ölçemedik"
 *    diye gösterir; 500 vermek operasyonel bir arıza gibi okunurdu.
 */
export async function runStudioSiteGraph(req, res) {
  const tenantId = tenantIdOf(req);
  const { run, degraded } = await runSiteGraphAnalysis({ tenantId });
  return res.status(200).json({
    error: false,
    analysis: run,
    degraded,
    degradedReason: run.degradedReason,
  });
}

/**
 * POST /api/v1/studio/:tenantId/discover
 *
 * Bağlı connector üzerinden doküman keşfi.
 *
 * ⚠️ Keşif YALNIZ connector'ın beyan ettiği yetenekle çalışır; desteklemeyen
 *    hedefte 409 döner (sessiz boş liste DEĞİL, yoksa kullanıcı "sitemde
 *    sayfa yok" sanır).
 */
export async function discoverViaConnector(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const connectorType = typeof body.connectorType === 'string' ? body.connectorType : 'WORDPRESS';

  const connector = getConnector(connectorType);
  assertCapability(connector, 'discoverDocuments');

  const sonuc = await connector.discoverDocuments({ tenantId });
  if (!sonuc.ok) {
    throw new AppError(`Keşif yapılamadı (${sonuc.reason || 'bilinmeyen'}).`, 409, { reason: sonuc.reason || null });
  }

  const result = await discoverDocuments(tenantId, sonuc.documents);
  return res.status(200).json({ error: false, result });
}

/** GET /api/v1/studio/:tenantId/revisions/:revisionId */
export async function getStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const { revisionId } = req.params;
  const revision = await getRevision(tenantId, revisionId);
  const diff = await buildRevisionDiff(tenantId, revisionId);

  const live = await prisma.seoConfiguration.findFirst({ where: { tenantId, documentId: revision.documentId } });
  const analysis = await latestAnalysis(tenantId, revision.documentId);
  const liveSignals = analysis?.metrics?.signals || null;

  const afterAnalysis = analyzeRevision(revision, liveSignals);
  const beforeAnalysis = live
    ? analyzeRevision({ seo: normalizeSeo(live) }, liveSignals)
    : null;

  return res.status(200).json({
    error: false,
    revision,
    diff,
    lengthReport: lengthReport(revision.seo),
    scorePreview: beforeAnalysis ? compareAnalyses(beforeAnalysis, afterAnalysis) : { scoreAfter: afterAnalysis.score },
  });
}

/** POST /api/v1/studio/:tenantId/revisions/:revisionId/validate */
export async function validateStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const { revisionId } = req.params;
  const { revision, validation, fixesApplied } = await validateRevision({ tenantId, revisionId });
  return res.status(200).json({ error: false, revision, validation, fixesApplied });
}

/** POST /api/v1/studio/:tenantId/revisions/:revisionId/submit */
export async function submitStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const revision = await submitForReview({ tenantId, revisionId: req.params.revisionId });
  return res.status(200).json({ error: false, revision });
}

/**
 * POST /api/v1/studio/:tenantId/revisions/:revisionId/approve
 *
 * ⚠️ ONAY ÖNCESİ DOĞRULAMA YENİDEN KOŞAR. "Bir zamanlar PASSED"di" yeterli
 *    değil: Marka Profili arada değişmiş olabilir.
 */
export async function approveStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const { revisionId } = req.params;

  await validateRevision({ tenantId, revisionId });
  const revision = await approveRevision({ tenantId, revisionId, approvedById: req.user?.sub || null });
  return res.status(200).json({ error: false, revision });
}

// ═══════════════════════ Connector kurulumları ═══════════════════════

/** GET /api/v1/studio/:tenantId/installations */
export async function listStudioInstallations(req, res) {
  const tenantId = tenantIdOf(req);
  const installations = await listInstallations(tenantId);
  return res.status(200).json({ error: false, installations });
}

/**
 * POST /api/v1/studio/:tenantId/installations
 *
 * ⚠️⚠️ HAM SIR YALNIZCA BURADA, YALNIZCA BİR KEZ DÖNER. Sunucuda şifreli
 *    saklanıyor ama panele bir daha verilmiyor; kullanıcı kaybederse yeni
 *    kurulum açar ve eskisini iptal eder. Bu bir eksiklik değil, tasarım:
 *    "sırrı tekrar göster" ucu, o ucu ele geçiren birine tüm connector'ları
 *    açardı. Aynı kalıp EdgeApiKey'de de uygulanıyor.
 */
export async function createStudioInstallation(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const connectorType = typeof body.connectorType === 'string' ? body.connectorType : '';
  if (!hasConnector(connectorType)) {
    throw new AppError(`Bilinmeyen connector türü: ${connectorType || '(boş)'}`, 400);
  }

  const { installation, secret } = await createInstallation({
    tenantId,
    connectorType,
    externalSiteId: typeof body.externalSiteId === 'string' ? body.externalSiteId : null,
  });

  return res.status(201).json({
    error: false,
    installation: publicInstallation(installation),
    secret,
    note: 'Bu sır yalnızca bir kez gösterilir. WordPress eklentisinin Okami ayarlarına yapıştırın.',
  });
}

/** DELETE /api/v1/studio/:tenantId/installations/:installationId */
export async function revokeStudioInstallation(req, res) {
  const tenantId = tenantIdOf(req);
  /* ⚠️ İKİNCİ İPTAL DE BAŞARILI SAYILIYOR (08-17). Eskiden ikinci çağrı 404
     dönüyordu ve panel kırmızı "Iptal edilemedi." basıyordu: kullanıcı anahtarın
     HÂLÂ GEÇERLİ olduğunu sanıyordu, oysa çoktan iptal edilmişti. İptal
     idempotent bir fiil; "zaten iptal" ile "senin değil" aynı cevaba düşmemeli. */
  let installation;
  try {
    installation = await revokeInstallation(tenantId, req.params.installationId);
  } catch (err) {
    const mevcut = await prisma.connectorInstallation.findFirst({
      where: { id: req.params.installationId, tenantId },
    });
    if (!mevcut) throw err;
    installation = mevcut;
  }
  return res.status(200).json({ error: false, installation: publicInstallation(installation) });
}

/** GET /api/v1/studio/:tenantId/brand-profile */
export async function getStudioBrandProfile(req, res) {
  const tenantId = tenantIdOf(req);
  const profile = await getBrandProfile(tenantId);
  return res.status(200).json({
    error: false,
    profile,
    completeness: profileCompleteness(profile),
    lockableFields: [...LOCKABLE_FIELDS],
  });
}

/** PUT /api/v1/studio/:tenantId/brand-profile */
export async function updateStudioBrandProfile(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const profile = await upsertBrandProfile(tenantId, body);
  return res.status(200).json({ error: false, profile, completeness: profileCompleteness(profile) });
}

/**
 * GET /api/v1/studio/:tenantId/takvim
 *
 * ⚠️ SALT OKUNUR OKUMA MODELİ: yeni bir takvim tablosu yok, mevcut üç kayıt
 *    (taslak / zamanlanmış onay / dağıtım) birleştiriliyor.
 */
export async function takvimHandler(req, res) {
  const tenantId = tenantIdOf(req);
  const takvim = await icerikTakvimi({
    tenantId,
    baslangic: typeof req.query.baslangic === 'string' ? req.query.baslangic : null,
    bitis: typeof req.query.bitis === 'string' ? req.query.bitis : null,
  });
  return res.status(200).json({ error: false, ...takvim });
}

/**
 * GET /api/v1/studio/:tenantId/entegrasyonlar
 *
 * ⚠️ Katalog: neyin GERÇEKTEN çalıştığı, neyin sadece planlandığı. Planlanan
 *    hedefler "aktif" görünmüyor ve her birinde NEYİN eksik olduğu yazılı.
 */
export async function entegrasyonKatalogHandler(req, res) {
  tenantIdOf(req);
  return res.status(200).json({ error: false, ...entegrasyonKatalogu() });
}

/**
 * POST /api/v1/studio/:tenantId/revisions/:revisionId/munazara
 *
 * ⚠️⚠️ KUYRUĞA ALIYOR, İSTEK İÇİNDE ÇALIŞTIRMIYOR. Münazara altı LLM çağrısı
 *    yapıyor; HTTP isteğinin içinde koşturmak kullanıcıyı bekletir ve iki kez
 *    gönderilen bir isteği iki kez ücretlendirirdi. Kuyruk ayrıca bütçe
 *    tavanını, durdurma anahtarını ve maliyet kaydını bedava veriyor.
 *
 * ⚠️ Bayrak kapalıysa koşum yine de kuyruğa giriyor ve `calisti: false,
 *    sebep: 'BAYRAK_KAPALI'` yazıyor: neden çalışmadığı görünür kalsın.
 */
export async function munazaraBaslatHandler(req, res) {
  const tenantId = tenantIdOf(req);
  if (!calistirilabilir('icerik-munazarasi')) {
    throw new AppError('İçerik incelemesi bu kurulumda hazır değil.', 409);
  }
  const { enqueueAgentRun } = await import('../services/queue/index.js');
  const job = await enqueueAgentRun({
    ajanAdi: 'icerik-munazarasi',
    tenantId,
    workspaceId: req.user?.workspaceId || null,
    girdi: { revisionId: req.params.revisionId },
  });
  /* ⚠️⚠️ "BAŞLATTIK" İLE "ZATEN SIRADA" AYRI BİLDİRİLİYOR (09-06 düzeltmesi).
     Tekilleştirme yüzünden yeni iş açılmadığında da 202 yazıp kullanıcıya
     başlatıldığını söylemek, hiç koşmayacak bir incelemeyi koşuyor
     göstermekti. Kuyruk katmanı artık bunu bildiriyor. */
  const zatenSirada = job?.zatenSirada === true;
  return res.status(202).json({
    error: false,
    jobId: String(job?.id || ''),
    zatenSirada,
    not: zatenSirada
      ? 'Bu içerik için bir inceleme zaten sırada; yenisi açılmadı.'
      : undefined,
  });
}

/** PUT /api/v1/studio/:tenantId/brand-profile/locks */
export async function updateStudioBrandLocks(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  /* ⚠️⚠️ YANLIŞ TİP "HEPSİNİ SİL"E ÇEVRİLMİYOR (08-17 düzeltmesi). Eskiden
     `Array.isArray(...) ? ... : []` yazıyordu: `{"lockedFields":"phone"}` gibi
     tek bir yazım hatası ya da alanı hiç göndermeyen bir istek, TÜM marka
     kilitlerini sessizce kaldırıp 200 dönüyordu. Kilit kaldırmak sonuç doğuran
     ayrı bir fiil: kilit kalkınca AI Writer o alanlara yer tutucu yerine gerçek
     değer yazabiliyor. Yanlış tipli girdi artık reddediliyor. */
  if (!Array.isArray(body.lockedFields)) {
    throw new AppError('lockedFields bir dizi olmalı (kilitleri temizlemek için boş dizi gönderin).', 400);
  }
  const profile = await setLockedFields(tenantId, body.lockedFields);
  return res.status(200).json({ error: false, profile });
}

// ═══════════════════════ Connector / dağıtım yüzeyi ═══════════════════════

/** GET /api/v1/studio/:tenantId/connectors — kayıtlı connector"lar + yetenekleri. */
export async function listStudioConnectors(req, res) {
  tenantIdOf(req);
  return res.status(200).json({ error: false, connectors: listConnectors() });
}

/** GET /api/v1/studio/:tenantId/targets */
export async function listStudioTargets(req, res) {
  const tenantId = tenantIdOf(req);
  const targets = await listTargets(tenantId);
  return res.status(200).json({ error: false, targets });
}

/** POST /api/v1/studio/:tenantId/targets */
export async function createStudioTarget(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const target = await createTarget({
    tenantId,
    connectorType: body.connectorType,
    label: body.label,
    config: body.config ?? null,
    isDefault: Boolean(body.isDefault),
  });
  return res.status(201).json({ error: false, target });
}

/** GET /api/v1/studio/:tenantId/targets/:targetId/health */
export async function getStudioTargetHealth(req, res) {
  const tenantId = tenantIdOf(req);
  const health = await checkTargetHealth({ tenantId, targetId: req.params.targetId });
  return res.status(200).json({ error: false, health });
}

/** POST /api/v1/studio/:tenantId/revisions/:revisionId/preview */
export async function previewStudioDelivery(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!body.targetId) throw new AppError('targetId zorunlu.', 400);
  const result = await previewDelivery({ tenantId, revisionId: req.params.revisionId, targetId: body.targetId });
  return res.status(200).json({ error: false, preview: result });
}

/**
 * POST /api/v1/studio/:tenantId/revisions/:revisionId/deliver
 *
 * ⚠️ Onaylanmamış revision burada 409 alır (guard servis katmanında).
 *    "Yayınla" diye tek bir uç AÇMIYORUZ: onay ve teslim ayrı fiiller.
 */
/**
 * EDGE sayfa onbellegini dusurur.
 *
 * ⚠️⚠️ HICBIR YERDE GECERSIZ KILINMIYORDU (08-17 hata duzeltmesi).
 *    `grep -rn "edge:page"` tum depoda TEK isabet veriyordu: onu YAZAN satir.
 *    Kardeslerinin (`edge:assets`, `edge:llmstxt`, `edge:coaching`,
 *    `edge:content-drafts`) hepsinin dusurme yolu var, yalniz bu atlanmisti.
 *    Sonuc: kullanici "Geri al"a basiyor, panel geri alindi diyor, ama uc 300
 *    saniye boyunca ESKI manifesti servis etmeye devam ediyordu. Worker'in kendi
 *    Cloudflare onbellegi de 300 sn ve iki katman hizali degil, yani en kotu
 *    halde ~10 dakika. Geri alma bir EMNIYET ozelligi; gecikmeli calisan geri
 *    alma, calismayan geri almadir. Ayni gecikme ters yonde de vardi: yeni
 *    teslim, daha once 404 onbellege girdiyse ayni sure gorunmuyordu.
 * ⚠️ DENETLEYICI KATMANINDA, servis katmaninda DEGIL: `redisCache` import
 *    edildigi anda BullMQ baglantisini aciyor ve altyapisiz kosan birim
 *    testleri askida birakiyor (bu deneyle olculdu). Servisleri altyapiya
 *    bagimsiz tutmak zaten dogru katmanlama; Redis bu denetleyicide hazir.
 * ⚠️ Anahtar `edgePageCacheKey` ile uretiliyor: bicimi ikinci kez ELLE kurmak,
 *    iki tarafin sessizce ayrismasi demekti.
 */
async function edgeOnbelleginiDusur(tenantId, documentId) {
  if (!documentId) return;
  try {
    const dokuman = await prisma.contentDocument.findFirst({
      where: { id: documentId, tenantId },
      select: { canonicalUrl: true },
    });
    if (dokuman?.canonicalUrl) await cacheDel(edgePageCacheKey(tenantId, dokuman.canonicalUrl));
  } catch (err) {
    logger.warn('[studio] edge sayfa onbellegi dusurulemedi', { tenantId, documentId, message: err?.message });
  }
}

export async function deliverStudioRevision(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!body.targetId) throw new AppError('targetId zorunlu.', 400);

  /* ⚠️⚠️ BASELINE TESLİM ANINDA OTOMATİK ALINIYOR. Kullanıcıdan istemek ya da
     opsiyonel bırakmak, etkiyi ölçmenin TEK anını kaçırmak demekti: dağıtım
     canlıya çıktıktan sonra "önce ne kadardı" sorusunun cevabı geriye dönük
     üretilemez. Baseline yoksa (hiç tamamlanmış tarama yok) `null` kalıyor ve
     etki durumu dürüstçe UNMEASURED oluyor; sahte bir baseline uydurulmuyor. */
  /* ⚠️⚠️ İSTEMCİDEN BASELINE KABUL EDİLMİYOR (08-17 düzeltmesi). Eskiden
     `body.impactBaseline ?? captureBaseline(...)` yazıyordu, yani teslim isteğine
     uydurma bir başlangıç noktası koyan biri 7 gün sonraki "etki ölçüldü: +N puan"
     cümlesini istediği gibi belirleyebiliyordu. Ürünün sattığı şey dürüst ölçüm;
     ölçümün sıfır noktası dışarıdan dikte edilebiliyorsa ölçüm diye bir şey yok.
     Baseline HER ZAMAN sunucuda, teslim anında alınır. */
  const impactBaseline = await captureBaseline(tenantId);

  const result = await deliverRevision({
    tenantId,
    revisionId: req.params.revisionId,
    targetId: body.targetId,
    impactBaseline,
  });

  await edgeOnbelleginiDusur(tenantId, result.deployment?.documentId);

  return res.status(200).json({
    error: false,
    deployment: result.deployment,
    artifacts: result.artifacts || null,
    conflicts: result.conflicts || [],
    // ⚠️ Panel bu ikisini AYRI göstermek zorunda: teslim edilmiş olmak canlı
    //    olmak değildir.
    isDelivered: result.deployment.state === 'DELIVERED',
    isLive: result.deployment.state === 'LIVE' || result.deployment.state === 'VERIFIED',
  });
}

/** GET /api/v1/studio/:tenantId/deployments */
export async function listStudioDeployments(req, res) {
  const tenantId = tenantIdOf(req);
  const deployments = await listDeployments(tenantId, {
    documentId: typeof req.query.documentId === 'string' ? req.query.documentId : null,
    state: typeof req.query.state === 'string' ? req.query.state : null,
    take: Number(req.query.take) || 50,
  });
  return res.status(200).json({ error: false, deployments });
}

/** POST /api/v1/studio/:tenantId/deployments/:deploymentId/verify */
export async function verifyStudioDeployment(req, res) {
  const tenantId = tenantIdOf(req);
  const result = await verifyDeploymentLive({ tenantId, deploymentId: req.params.deploymentId });
  await edgeOnbelleginiDusur(tenantId, result.deployment?.documentId);
  return res.status(200).json({
    error: false,
    deployment: result.deployment,
    verification: result.verification,
  });
}

/**
 * POST /api/v1/studio/:tenantId/deployments/:deploymentId/measure-impact
 *
 * ⚠️ Bu uç "ölçemedim" cevabını da 200 ile döndürür ve SEBEBİNİ söyler.
 *    Hata gibi davranmak, ölçülemeyen (henüz erken, baseline yok) durumları
 *    arıza gibi gösterirdi; oysa ikisi de normal.
 */
export async function measureStudioImpact(req, res) {
  const tenantId = tenantIdOf(req);
  const result = await measureDeploymentImpact({ tenantId, deploymentId: req.params.deploymentId });
  return res.status(200).json({
    error: false,
    deployment: result.deployment,
    verdict: result.verdict,
    impactState: result.deployment.impactState,
  });
}

/** POST /api/v1/studio/:tenantId/deployments/:deploymentId/rollback */
export async function rollbackStudioDeployment(req, res) {
  const tenantId = tenantIdOf(req);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = await rollbackToLastKnownGood({
    tenantId,
    deploymentId: req.params.deploymentId,
    reason: typeof body.reason === 'string' ? body.reason : null,
  });
  await edgeOnbelleginiDusur(tenantId, result.rollback?.documentId || result.original?.documentId);

  return res.status(200).json({ error: false, rollback: result.rollback, original: result.original });
}

export default {
  getStudioOverview,
  listStudioConnectors,
  listStudioTargets,
  createStudioTarget,
  getStudioTargetHealth,
  previewStudioDelivery,
  deliverStudioRevision,
  listStudioDeployments,
  verifyStudioDeployment,
  measureStudioImpact,
  rollbackStudioDeployment,
  listStudioInstallations,
  createStudioInstallation,
  revokeStudioInstallation,
  runStudioSiteGraph,
  discoverViaConnector,
  discoverViaSitemap,
  validateStudioSchema,
  getStudioSchemaTemplate,
  listStudioDocuments,
  discoverStudioDocuments,
  getStudioDocument,
  analyzeStudioDocument,
  createStudioRevision,
  generateStudioDraft,
  getStudioRevision,
  validateStudioRevision,
  submitStudioRevision,
  approveStudioRevision,
  getStudioBrandProfile,
  updateStudioBrandProfile,
  updateStudioBrandLocks,
  takvimHandler,
  entegrasyonKatalogHandler,
  munazaraBaslatHandler,
};
