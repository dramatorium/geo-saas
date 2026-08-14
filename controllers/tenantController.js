/**
 * Tenant Controller — RESTful tenant işlemleri.
 *
 * Tenant oluşturma SENKRON DEĞİL: bir onboarding işi kuyruğa alınır; tenant
 * ve varlıklar worker tarafından asenkron üretilir.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { enqueueOnboarding, enqueueCitationScan, enqueueComparison } from '../services/queue/index.js';
import { onboardFromUrl } from '../services/onboarding.js';
import { sameSite } from '../services/tenantDedup.js';
import { detectQuerySetDrift, comparableScoreSeries, buildEngineTrends } from '../services/citation/measurement.js';
import { computeDeployNudge, buildVerificationLoopProgress } from '../services/boost/deployStatus.js';
import { summarizeBoostResult } from '../services/boost/boostVerifier.js';
import { assessGuarantee } from '../services/growth/guarantee.js';
import { generateUniqueTenantSlug } from '../services/tenantSlug.js';
import { recordAudit } from '../services/audit/auditLog.js';
import { discoverCompetitors, detectLocation } from '../services/analytics/discoveryEngine.js';
import { encryptSecret, isEncryptionConfigured } from '../services/crypto/secretBox.js';
import { isValidMeasurementId } from '../services/attribution/ga4Forward.js';
import logger from '../services/logger.js';
import env from '../config/env.js';
import { generate } from '../services/llm/generate.js';
import { releaseUsageReservation } from '../services/billing/usageService.js';
import { latestCompleteMetric } from '../services/citation/measurement.js';
import { getPlanLimits } from '../config/plans.js';
import { getTenantPlanAccess, getWorkspacePlanAccess } from '../services/billing/planLimits.js';

const INSTALL_METHODS = new Set(['wordpress', 'cloudflare', 'manual']);

async function releaseRequestReservation(req, reason) {
  const reservationId = req.usageReservation?.id;
  if (!reservationId) return;
  await releaseUsageReservation(reservationId, reason);
}

function cleanText(value, max = 160) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

function normalizeSiteUrl(input) {
  let value = cleanText(input, 2048);
  if (!value) {
    throw new AppError('Field "url" is required and must be a non-empty string.', 400);
  }
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new AppError(`Field "url" is not a valid URL: "${value}".`, 400);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError('Field "url" must use http or https.', 400);
  }
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '');
}

function hostnameName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return cleanText(url, 120);
  }
}

function normalizeCompetitors(value) {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const candidateUrl = typeof item === 'string' ? item : item?.url;
    let url;
    try {
      url = normalizeSiteUrl(candidateUrl);
    } catch {
      continue;
    }
    const domain = hostnameName(url);
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    out.push({
      name: cleanText(typeof item === 'string' ? '' : item?.name, 120) || domain,
      url,
    });
    if (out.length >= 10) break;
  }
  return out;
}

function normalizeOnboardingBody(body = {}) {
  const url = normalizeSiteUrl(body.url);
  const businessName = cleanText(body.businessName || body.name, 160);
  const sector = cleanText(body.sector || body.industry || body.businessSector, 100);
  const city = cleanText(body.city, 80);
  const requestedMethod = cleanText(body.installMethod || body.setupMethod, 40).toLowerCase();
  const installMethod = INSTALL_METHODS.has(requestedMethod) ? requestedMethod : 'wordpress';
  const ownDomain = hostnameName(url);
  const competitors = normalizeCompetitors(body.competitors)
    .filter((competitor) => hostnameName(competitor.url) !== ownDomain);
  const competitorsReviewed = body.competitorsReviewed === true;

  return { url, businessName, sector, city, installMethod, competitors, competitorsReviewed };
}

function statusLabel(status) {
  if (status === 'COMPLETED') return 'Tamamlandı';
  if (status === 'ACTIVE') return 'Çalışıyor';
  if (status === 'FAILED') return 'Başarısız';
  if (status === 'PAUSED') return 'Duraklatıldı';
  return 'Bekliyor';
}

function scanState({ onboarding, firstScan, latestMetric }) {
  if (latestMetric) return { state: 'completed', label: 'Tamamlandı' };
  const status = firstScan?.status || onboarding?.status;
  if (status === 'FAILED' || status === 'PAUSED') return { state: 'failed', label: statusLabel(status) };
  if (status === 'ACTIVE' || status === 'COMPLETED') return { state: 'running', label: 'Çalışıyor' };
  return { state: 'pending', label: 'Bekliyor' };
}

/** POST /api/tenants/validate-url { url } -> URL biçimi + erişilebilirlik kontrolü. */
export async function validateTenantUrl(req, res) {
  const url = normalizeSiteUrl(req.body?.url);
  const profile = await onboardFromUrl(url);
  const detectedCity = detectLocation(profile.industryKeywords || []);
  res.status(200).json({
    error: false,
    url: profile.websiteUrl || url,
    reachable: Boolean(profile.fetched),
    profile: {
      businessName: profile.companyName || '',
      sector: (profile.industryKeywords || []).find((kw) => kw && kw.toLocaleLowerCase('tr') !== String(detectedCity || '').toLocaleLowerCase('tr')) || '',
      city: detectedCity !== 'Türkiye' ? detectedCity : '',
      industryKeywords: profile.industryKeywords || [],
      businessType: profile.schemaType || 'Organization',
    },
  });
}

/**
 * POST /api/auth/infer-site { url } -> PUBLIC (auth'suz, kayıt formu için).
 * validateTenantUrl ile aynı çıkarım (LLM'siz, SSRF-korumalı onboardFromUrl) ama
 * GRACEFUL: geçersiz/erişilemez URL = boş alanlar, asla fırlatmaz (kayıt akışını bloklamaz).
 */
const SECTOR_MAX_LEN = 40;
/**
 * Siteden TEMIZ, düzgün bir sektör çıkarır: önce LLM (Gemini->OpenAI, ucuz/plain),
 * motor yoksa/başarısızsa heuristik kelimeye düşer. "Boş > yanlış": çekimli/çöp
 * dönerse fallback'e gider (ör. "Mühendisliği" gibi eksik kelime engellenir).
 */
async function classifySectorLlm({ businessName = '', description = '', keywords = [], fallback = '' }) {
  if (!env.GEMINI_API_KEY && !env.OPENAI_API_KEY) return fallback;
  const kw = (keywords || []).slice(0, 12).join(', ');
  const desc = String(description || '').slice(0, 400);
  const prompt = [
    'Aşağıdaki işletmenin SEKTÖRÜNÜ Türkçe, 1-3 kelimelik genel bir kategori olarak ver.',
    'Örnekler: "Eğitim", "Boya ve dekorasyon", "Hukuk", "E-ticaret", "Sağlık", "Mühendislik", "Restoran".',
    'YALNIZCA sektörü yaz; açıklama/noktalama/tırnak/ek cümle YOK. Yalın (çekimsiz) yaz: "Mühendislik", "Mühendisliği" değil.',
    businessName ? `İşletme adı: ${businessName}` : '',
    kw ? `Anahtar kelimeler: ${kw}` : '',
    desc ? `Site açıklaması: ${desc}` : '',
  ].filter(Boolean).join('\n');
  try {
    const { answer } = await generate(prompt, { locale: 'tr' });
    const s = String(answer || '').trim().split('\n')[0].replace(/^["'`\s.–—-]+|["'`\s.–—-]+$/g, '').trim();
    if (!s || s.length > SECTOR_MAX_LEN || /[<>{}]/.test(s)) return fallback;
    return s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
  } catch {
    return fallback;
  }
}

export async function inferSiteProfile(req, res) {
  let url;
  try { url = normalizeSiteUrl(req.body?.url); } catch { return res.status(200).json({ fetched: false }); }
  if (!url) return res.status(200).json({ fetched: false });
  try {
    const profile = await onboardFromUrl(url);
    if (!profile.fetched) return res.status(200).json({ fetched: false });
    const detectedCity = detectLocation(profile.industryKeywords || []);
    const lowerCity = String(detectedCity || '').toLocaleLowerCase('tr');
    const kws = (profile.industryKeywords || []).filter((kw) => kw && kw.toLocaleLowerCase('tr') !== lowerCity);
    const heuristic = kws[0] ? kws[0].charAt(0).toLocaleUpperCase('tr') + kws[0].slice(1) : '';
    const sector = await classifySectorLlm({
      businessName: profile.companyName,
      description: profile.description,
      keywords: kws,
      fallback: heuristic,
    });
    return res.status(200).json({
      fetched: true,
      businessName: profile.companyName || '',
      sector,
      city: detectedCity !== 'Türkiye' ? detectedCity : '',
    });
  } catch {
    return res.status(200).json({ fetched: false });
  }
}

/** POST /api/tenants/discover-competitors -> otomatik rakip adayları. */
export async function discoverTenantCompetitors(req, res) {
  const input = normalizeOnboardingBody(req.body || {});
  const keywords = [input.sector, input.city, input.businessName].filter(Boolean);
  const competitors = await discoverCompetitors({
    keywords: keywords.length ? keywords : ['genel iş'],
    location: input.city || detectLocation(keywords),
    clientUrl: input.url,
  });
  const limit = req.planLimits?.competitorsPerSite || 0;
  res.status(200).json({ error: false, competitors: competitors.slice(0, limit), limit });
}

/** GET /api/tenants/onboarding/:trackerId -> onboarding + ilk tarama durumu. */
export async function getOnboardingStatus(req, res) {
  const tracker = await prisma.jobQueueTracker.findUnique({
    where: { id: req.params.trackerId },
    include: {
      tenant: { select: { id: true, name: true, url: true, workspaceId: true, createdAt: true } },
    },
  });
  if (!tracker) {
    throw new AppError('Onboarding işi bulunamadı.', 404);
  }
  if (req.user?.role !== 'ADMIN') {
    const workspaceId = req.user?.workspaceId;
    const ownsTracker = tracker.workspaceId && workspaceId && tracker.workspaceId === workspaceId;
    const ownsTenant = tracker.tenant?.workspaceId && workspaceId && tracker.tenant.workspaceId === workspaceId;
    if (!ownsTracker && !ownsTenant) {
      throw new AppError('Bu onboarding durumuna erişiminiz yok.', 403);
    }
  }

  let firstScan = null;
  let latestMetric = null;
  if (tracker.tenantId) {
    const [firstScanResult, metricCandidates] = await Promise.all([
      prisma.jobQueueTracker.findFirst({
        where: { tenantId: tracker.tenantId, jobType: 'CITATION_SCAN', context: 'FIRST_SCAN' },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.citationMetric.findMany({
        where: { tenantId: tracker.tenantId, scannedAt: { gte: tracker.createdAt } },
        orderBy: { scannedAt: 'desc' },
        take: 100,
      }),
    ]);
    firstScan = firstScanResult;
    latestMetric = latestCompleteMetric(metricCandidates);
  }

  res.status(200).json({
    error: false,
    onboarding: {
      id: tracker.id,
      status: tracker.status,
      label: statusLabel(tracker.status),
      errorLog: tracker.errorLog,
      createdAt: tracker.createdAt,
      updatedAt: tracker.updatedAt,
    },
    firstScan: firstScan ? {
      id: firstScan.id,
      status: firstScan.status,
      label: statusLabel(firstScan.status),
      updatedAt: firstScan.updatedAt,
    } : null,
    scan: scanState({ onboarding: tracker, firstScan, latestMetric }),
    latestMetric: latestMetric ? { score: latestMetric.score, scannedAt: latestMetric.scannedAt } : null,
    tenant: tracker.tenant ? {
      id: tracker.tenant.id,
      name: tracker.tenant.name,
      url: tracker.tenant.url,
    } : null,
  });
}

/** POST /api/tenants  { url, businessName, sector, city, competitors, installMethod }  -> onboarding işini kuyruğa alır (202). */
export async function createTenant(req, res) {
  try {
    const input = normalizeOnboardingBody(req.body || {});
    // Rakip tavanı ETKİN limitten (kademe + paket övergüsü). Bugün hiçbir paket
    // `competitorsPerSite`i övergülemiyor, yani sayı değişmiyor; kapı tek yerden
    // aksın diye yine de buradan okunuyor.
    const planAccess = req.user?.workspaceId ? await getWorkspacePlanAccess(req.user.workspaceId) : null;
    const competitorLimit = req.user?.role === 'ADMIN'
      ? 10
      : (planAccess?.limits || getPlanLimits('FREE')).competitorsPerSite;
    input.competitors = input.competitors.slice(0, competitorLimit);
    input.competitorsReviewed = competitorLimit === 0 ? true : input.competitorsReviewed;

    // Bilgilendirme (#2): site zaten bu workspace'te mi? Aynı workspace+url onboarding
    // YENİ KOPYA yaratmaz (processor upsert eder); kullanıcıyı şaşırtmamak için bildir.
    let alreadyInWorkspace = null;
    if (req.user?.workspaceId) {
      const existing = await prisma.tenant.findMany({
        where: { workspaceId: req.user.workspaceId }, select: { id: true, url: true, name: true },
      });
      const dup = existing.find((t) => sameSite(t.url, input.url));
      if (dup) alreadyInWorkspace = { id: dup.id, name: dup.name };
    }

    const job = await enqueueOnboarding({
      ...input,
      workspaceId: req.user?.workspaceId || null,
      usageReservationId: req.usageReservation?.id || null,
    });
    logger.info('[api] onboarding kuyruğa alındı', {
      url: input.url,
      jobId: job.id,
      workspaceId: req.user?.workspaceId,
      usageReservationId: req.usageReservation?.id || null,
    });

    res.status(202).json({
      error: false,
      message: alreadyInWorkspace
        ? 'Bu site zaten workspace’inizde — bilgileri yenilenecek, yeni kopya oluşmaz.'
        : 'Onboarding kuyruğa alındı. Tenant ve varlıklar asenkron oluşturulacak.',
      alreadyInWorkspace,
      jobId: job.id,
      trackerId: job.data?.trackerId || null,
      usageReservationId: req.usageReservation?.id || null,
      url: input.url,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:onboarding:${err.message}`);
    throw err;
  }
}

/**
 * PUT /api/tenants/:id/profile — zengin schema için kullanıcı-sağlamalı GERÇEK veri
 * (author/E-E-A-T + hizmetler + kuruluş yılı). Boost bunları JSON-LD'ye gerçek veriyle basar.
 */
export async function updateTenantProfile(req, res) {
  const { id } = req.params;
  const b = req.body || {};
  const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

  let authorUrl = str(b.authorUrl, 300);
  if (authorUrl) {
    let ok = false;
    try { const u = new URL(authorUrl); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch { ok = false; }
    if (!ok) throw new AppError('authorUrl geçerli bir http(s) URL olmalı.', 400);
  }

  let foundingYear = null;
  if (b.foundingYear !== null && b.foundingYear !== undefined && b.foundingYear !== '') {
    const y = parseInt(b.foundingYear, 10);
    const nowY = new Date().getFullYear();
    if (!Number.isInteger(y) || y < 1800 || y > nowY) throw new AppError(`Kuruluş yılı 1800-${nowY} arası olmalı.`, 400);
    foundingYear = y;
  }

  let services = null;
  if (Array.isArray(b.services)) {
    services = b.services
      .map((s) => ({ name: str(s?.name, 120), description: str(s?.description, 400) }))
      .filter((s) => s.name)
      .slice(0, 20)
      .map((s) => (s.description ? s : { name: s.name }));
  }

  // F3 — GA4 köprüsü: Measurement ID (G-XXXX) + (şifreli) API secret.
  let ga4MeasurementId = str(b.ga4MeasurementId, 40);
  if (ga4MeasurementId && !isValidMeasurementId(ga4MeasurementId)) {
    throw new AppError('GA4 Measurement ID "G-XXXX" biçiminde olmalı.', 400);
  }
  const data = {
    authorName: str(b.authorName, 120),
    authorTitle: str(b.authorTitle, 160),
    authorUrl,
    services,
    foundingYear,
    ga4MeasurementId,
  };
  // Secret yalnız yeni değer verildiyse güncellenir (boş bırakılınca mevcut korunur);
  // Measurement ID temizlenirse secret de temizlenir.
  if (!ga4MeasurementId) {
    data.ga4ApiSecretEnc = null;
  } else if (typeof b.ga4ApiSecret === 'string' && b.ga4ApiSecret.trim()) {
    if (!isEncryptionConfigured()) throw new AppError('Sır şifreleme yapılandırılmamış; GA4 secret saklanamaz.', 500);
    data.ga4ApiSecretEnc = encryptSecret(b.ga4ApiSecret.trim());
  }

  const updated = await prisma.tenant.update({
    where: { id },
    data,
    select: { id: true, authorName: true, authorTitle: true, authorUrl: true, services: true, foundingYear: true, ga4MeasurementId: true, ga4ApiSecretEnc: true },
  });
  // Secret'ı ASLA döndürme; yalnız "ayarlı mı" bilgisini ver.
  const { ga4ApiSecretEnc, ...tenant } = updated;
  tenant.ga4ApiSecretSet = Boolean(ga4ApiSecretEnc);
  res.status(200).json({ error: false, tenant });
}

/** GET /api/tenants */
/**
 * DELETE /api/tenants/:id — tenant'ı (site) + ilişkili TÜM verisini siler
 * (CitationMetric/BoostRun/ComparisonMetric/... onDelete:Cascade). Workspace
 * etkilenmez (Tenant.workspace SetNull). Duplicate / yanlış-eklenmiş siteleri
 * kaldırmak için. requireTenantAccess workspace sahipliğini doğrular (CLIENT
 * yalnız kendi workspace'i; ADMIN tümü). req.params.id slug→gerçek id çözülmüş.
 */
export async function deleteTenant(req, res) {
  const id = req.params.id;
  const tenant = await prisma.tenant.findUnique({ where: { id }, select: { id: true, name: true, url: true, workspaceId: true } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  await prisma.tenant.delete({ where: { id } });
  try {
    await recordAudit({ action: 'tenant_delete', userId: req.user?.sub, workspaceId: tenant.workspaceId, ip: req.ip, targetType: 'tenant', targetId: id, meta: { name: tenant.name, url: tenant.url } });
  } catch { /* audit best-effort, silmeyi bloklamaz */ }
  res.status(200).json({ error: false, deleted: id });
}

export async function listTenants(req, res) {
  // ADMIN tüm workspace'leri; CLIENT yalnız kendi workspace'ini görür.
  const where = req.user?.role === 'ADMIN'
    ? {}
    : { workspaceId: req.user?.workspaceId || '__none__' };
  const tenants = await prisma.tenant.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.status(200).json({ error: false, count: tenants.length, tenants });
}

/** GET /api/tenants/:id */
export async function getTenant(req, res) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: req.params.id },
    include: {
      assets: { select: { assetType: true, version: true, updatedAt: true } },
    },
  });
  if (!tenant) {
    throw new AppError('Tenant bulunamadı.', 404);
  }
  // Slug yoksa (migration öncesi tenant) lazy-backfill → bundan sonra URL ham CUID yerine slug gösterir.
  if (!tenant.slug) {
    try {
      const slug = await generateUniqueTenantSlug({ name: tenant.name, url: tenant.url }, { db: prisma, excludeId: tenant.id });
      await prisma.tenant.update({ where: { id: tenant.id }, data: { slug } });
      tenant.slug = slug;
    } catch { /* slug üretilemezse id ile devam (yalnız kozmetik) */ }
  }
  // Tenant-detay zenginleştirmeleri: hepsi tenant.id'ye bağlı, birbirinden bağımsız →
  // tek Promise.all ile paralel (6 ardışık tur yerine 2). Sıralı await DEĞİL.
  const [tenantPlanAccess, recentMetrics, boostRuns, verifiedBoost, anomalies, latestSerp] = await Promise.all([
    // Etkin plan erişimi = kademe + satın alınan paketin övergüsü. Kademeye bakan
    // eski sürüm "SEO Danışmanlığı" (₺10.000) müşterisine landing matrisinde ✗ olan
    // injector kurulumunu açıyordu (bkz. services/billing/planLimits.js).
    getTenantPlanAccess(tenant),
    prisma.citationMetric.findMany({ where: { tenantId: tenant.id }, orderBy: { scannedAt: 'desc' }, take: 8 }),
    prisma.boostRun.findMany({
      where: { tenantId: tenant.id }, orderBy: { createdAt: 'desc' }, take: 10,
      select: { status: true, createdAt: true, verifyNote: true, deployment: true },
    }),
    prisma.boostRun.findFirst({ where: { tenantId: tenant.id, status: 'VERIFIED' }, orderBy: { verifiedAt: 'desc' } }),
    prisma.anomalyLog.findMany({
      where: { tenantId: tenant.id, resolved: false, severity: { in: ['WARNING', 'CRITICAL'] } },
      orderBy: { createdAt: 'desc' }, take: 3,
      select: { description: true, severity: true, createdAt: true },
    }),
    prisma.serpRankCheck.findFirst({ where: { tenantId: tenant.id }, orderBy: { checkedAt: 'desc' } }),
  ]);
  // T2.3: Gemini/AI Overviews güçlü organik sıralama ister → düşük SERP'te "önce SEO" uyarısı.
  const seoFirstWarning = latestSerp
    ? (latestSerp.avgPosition == null || latestSerp.avgPosition > 20)
    : false;
  // #3 sorgu-seti drift · #5 karşılaştırılabilir skor · A2 motor trendi (saf, recentMetrics'ten).
  const querySetDrift = detectQuerySetDrift(recentMetrics, tenant.trackedQueries);
  const comparableScore = comparableScoreSeries(recentMetrics);
  const engineTrends = buildEngineTrends(recentMetrics);
  // #4 deploy nudge · #7 sonuç · B1 doğrulama döngüsü ilerlemesi (saf, yukarıdaki sonuçlardan).
  const deployNudge = computeDeployNudge(boostRuns);
  const boostResult = summarizeBoostResult(verifiedBoost);
  // #2 — sonuç-bazlı garanti durumu (ölçülen; rakipler ölçemediği için blöf).
  const guarantee = boostResult ? assessGuarantee(boostResult) : null;
  // GEO içerik teknikleri (T1.3): en güncel dağıtımda ölçülen kaynak/istatistik/alıntı/SSS.
  const geoTechniques = boostRuns.find((b) => b.deployment?.geoTechniques)?.deployment.geoTechniques || null;
  const verificationLoopProgress = buildVerificationLoopProgress({
    hasScan: !!latestCompleteMetric(recentMetrics),
    deployStatus: deployNudge.status,
    hasResult: !!boostResult,
  });
  // GA4 secret'ı yanıtta ASLA gösterme; yalnız "ayarlı mı" bilgisini ver (prefill için).
  const { ga4ApiSecretEnc, ...tenantSafe } = tenant;
  res.status(200).json({
    error: false,
    tenant: {
      ...tenantSafe,
      ga4ApiSecretSet: Boolean(ga4ApiSecretEnc),
      querySetDrift,
      comparableScore,
      engineTrends,
      verificationLoopProgress,
      anomalies,
      deployNudge,
      result: boostResult,
      guarantee,
      geoTechniques,
      seoFirstWarning,
      planAccess: {
        plan: tenantPlanAccess.plan,
        packageId: tenantPlanAccess.packageId,
        limits: tenantPlanAccess.limits,
        // Injector tenant'ın workspace planı + PAKETİYLE kapılanır (edge runtime rol
        // göremez). Workspace'siz tenant = admin/pilot → izinli
        // (assertTenantInjectorAccess ile AYNI kural). Dashboard ile edge tutarlı.
        injectorAllowed: tenantPlanAccess.adminOwned || Boolean(tenantPlanAccess.limits.injector),
      },
    },
  });
}

/** POST /api/tenants/:id/scan -> atıf taramasını kuyruğa alır (202). */
export async function triggerScan(req, res) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.id } });
    if (!tenant) {
      throw new AppError('Tenant bulunamadı.', 404);
    }

    const job = await enqueueCitationScan({
      tenantId: tenant.id,
      competitors: Array.isArray(req.body?.competitors) ? req.body.competitors : [],
      workspaceId: req.user?.workspaceId || tenant.workspaceId || null,
      usageReservationId: req.usageReservation?.id || null,
    });
    res.status(202).json({
      error: false,
      message: 'Atıf taraması kuyruğa alındı.',
      jobId: job.id,
      usageReservationId: req.usageReservation?.id || null,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:citation-scan:${err.message}`);
    throw err;
  }
}

/** POST /api/tenants/:id/compare -> rakip karşılaştırmayı kuyruğa alır (202). */
export async function triggerComparison(req, res) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.id } });
    if (!tenant) {
      throw new AppError('Tenant bulunamadı.', 404);
    }

    let competitors = Array.isArray(req.body?.competitors)
      ? req.body.competitors.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
      : [];

    // Rakip tavanı ETKİN limitten (kademe + paket övergüsü); tenant'ın workspace'i
    // üzerinden, çünkü karşılaştırmayı tetikleyen ADMIN de olabilir.
    const tenantAccess = await getTenantPlanAccess(tenant);
    const competitorLimit = req.user?.role === 'ADMIN'
      ? 10
      : tenantAccess.limits.competitorsPerSite;
    competitors = competitors.slice(0, competitorLimit);

    if (competitors.length) {
      // Verilen rakipleri tenant'a kalıcı yaz.
      await prisma.tenant.update({ where: { id: tenant.id }, data: { competitors } });
    } else {
      competitors = tenant.competitors;
    }
    competitors = competitors.slice(0, competitorLimit);

    const job = await enqueueComparison({
      tenantId: tenant.id,
      competitors,
      workspaceId: req.user?.workspaceId || tenant.workspaceId || null,
      usageReservationId: req.usageReservation?.id || null,
    });
    res.status(202).json({
      error: false,
      message: 'Rakip karşılaştırma kuyruğa alındı.',
      jobId: job.id,
      usageReservationId: req.usageReservation?.id || null,
      competitors,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:comparison:${err.message}`);
    throw err;
  }
}

export default {
  validateTenantUrl,
  discoverTenantCompetitors,
  getOnboardingStatus,
  createTenant,
  listTenants,
  getTenant,
  triggerScan,
  triggerComparison,
};
