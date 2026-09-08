/**
 * Tenant Controller — RESTful tenant işlemleri.
 *
 * Tenant oluşturma SENKRON DEĞİL: bir onboarding işi kuyruğa alınır; tenant
 * ve varlıklar worker tarafından asenkron üretilir.
 */

import prisma from '../services/db/prisma.js';
import { Prisma } from '@prisma/client';
import { shortError } from '../services/jobErrorView.js';
import { AppError } from '../middleware/errorHandler.js';
import { enqueueOnboarding, enqueueCitationScan, enqueueComparison, citationQueue } from '../services/queue/index.js';
import { motorEtiketi } from '../services/citation/engines/index.js';
import { taramaDurumu, gecmisOrtancaSuresi, ilerlemeOku } from '../services/citation/taramaDurumu.js';
import { kapsamiNormalize } from '../services/geo/hizmetKapsami.js';
import { summarizeMetricCoverage } from '../services/citation/measurement.js';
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
import { promptKunyesi } from '../services/llm/promptKaydi.js';
import { releaseUsageReservation } from '../services/billing/usageService.js';
import { latestCompleteMetric } from '../services/citation/measurement.js';
import { getPlanLimits, RAKIP_HEPSI } from '../config/plans.js';
import { getTenantPlanAccess, getWorkspacePlanAccess } from '../services/billing/planLimits.js';

const INSTALL_METHODS = new Set(['wordpress', 'cloudflare', 'manual']);

/* Karşılaştırma İŞİNİN kendi tavanı: `services/analytics/competitorEngine.js` →
   `runComparison` listeyi `slice(0, 3)` ile kesiyor, yani ComparisonMetric
   (Görünürlük Açığı) en fazla 3 rakiple hesaplanıyor. Rakipler ekranı ve haftalık
   atıf taraması bu tavana TABİ DEĞİL (her Competitor satırı ayrı taranıyor).
   ⚠️ Sayı orada düz literal; burada tekrarlanması bilinçli ve `test/rakip-limiti.test.js`
      iki dosyayı karşılaştırıp sürüklenirse kırılıyor. O dosya başka bir ajanın
      kapsamında olduğu için ortak sabite taşınmadı; taşınırsa bu satır silinsin. */
export const KARSILASTIRMA_MOTOR_TAVANI = 3;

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
    /* Gövde tavanı = en cömert kademenin tavanı. Eskiden düz 10'du ve AGENCY de
       10 olduğu için fark etmiyordu; kademe "hepsi"ye çıkınca burası sessiz bir
       ikinci tavan hâline gelirdi (25 hakkı olan müşteri 11.'yi ekleyemezdi).
       ⚠️ TAVAN KALMAK ZORUNDA: buradan geçen her rakip bir Competitor satırı ve
          kurulumda rakip başına bir atıf taraması demek. Sınırsız bir gövde,
          tek istekle binlerce sağlayıcı çağrısı kuyruğa alırdı. */
    if (out.length >= RAKIP_HEPSI) break;
  }
  return out;
}

/** Rakip listesindeki bir öğenin insan-okur adı (dize ya da {name,url} olabilir). */
function rakipEtiketi(item) {
  if (typeof item === 'string') return hostnameName(item);
  return hostnameName(item?.url) || cleanText(item?.name, 120);
}

/* Yanıtta gösterilecek EN FAZLA kesilen alan adı. Sayı (`dropped`) tam, liste
   örneklem. Gerekçe: `POST /:id/compare` gövdesindeki dizi normalize edilmeden
   geliyor (ham dize listesi), yani 10.000 satırlık bir gövde 10.000 `new URL()`
   ayrıştırması + aynı boyda bir yanıt üretirdi. Kullanıcıya 10 alan adı zaten
   yeter, sayı gerçeği söylüyor. */
const KESILEN_ORNEK_TAVANI = 10;

/**
 * Plan tavanını rakip listesine uygular ve KESİLENİ SÖYLER.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, ölçülmüş kusur): üç ayrı yerde `slice(0, limit)` vardı ve
 *    kesilen rakipler SESSİZCE düşüyordu. FREE'de limit 0 olduğu için kullanıcının
 *    sihirbazda tek tek girdiği rakiplerin HEPSİ siliniyor, 4. adım özeti hâlâ
 *    "N rakip seçili" diyordu. Karar FREE'ye 1 rakip verince kesme artık NORMAL
 *    bir durum (2 girdi, 1 alındı), yani sessizlik daha da yanlış olurdu.
 *    Yanıt sözleşmesi: `competitorLimit` (her zaman var) →
 *      { plan, packageId, limit, accepted, dropped, droppedDomains, reason, detail }
 *    `reason`/`detail` yalnız kesme olduğunda dolu; panel satırı ona bakarak basar.
 * ⚠️ `dropped` YALNIZ PLAN KESMESİNİ sayar. Geçersiz/tekrarlı URL'ler daha önce
 *    `normalizeCompetitors`ta düşüyor; onları buraya katsaydık kullanıcının yazım
 *    hatasını "paketin yetmedi" diye suçlardık.
 */
export function rakipTavaniUygula(rakipler, limit, { plan = null, packageId = null } = {}) {
  const gelen = Array.isArray(rakipler) ? rakipler : [];
  // Sonlu olmayan / negatif / sayı olmayan limit = hak yok (fail-closed).
  const tavan = typeof limit === 'number' && Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  const alinan = gelen.slice(0, tavan);
  const kesilen = gelen.slice(tavan);
  return {
    competitors: alinan,
    competitorLimit: {
      plan,
      packageId,
      limit: tavan,
      accepted: alinan.length,
      dropped: kesilen.length,
      // Örneklem (en fazla 10); tam sayı için `dropped`a bak.
      droppedDomains: kesilen.slice(0, KESILEN_ORNEK_TAVANI).map(rakipEtiketi).filter(Boolean),
      reason: kesilen.length ? 'PLAN_LIMIT' : null,
      detail: kesilen.length
        ? rakipKesmeCumlesi({ plan, tavan, gonderilen: gelen.length, alinan: alinan.length, kesilen: kesilen.length })
        : null,
    },
  };
}

/** Sunucunun önerdiği Türkçe cümle; panel isterse kendi metnini kurar. */
function rakipKesmeCumlesi({ plan, tavan, gonderilen, alinan, kesilen }) {
  const onEk = plan === 'FREE' ? 'Ücretsiz pakette' : 'Paketinde';
  if (tavan <= 0) {
    return `${onEk} rakip takibi yok; gönderdiğin ${gonderilen} rakip eklenmedi.`;
  }
  return `${onEk} site başına ${tavan} rakip takip edilebiliyor. `
    + `Gönderdiğin ${gonderilen} rakipten ${alinan} tanesi alındı, ${kesilen} tanesi eklenmedi.`;
}

function normalizeOnboardingBody(body = {}) {
  const url = normalizeSiteUrl(body.url);
  const businessName = cleanText(body.businessName || body.name, 160);
  const sector = cleanText(body.sector || body.industry || body.businessSector, 100);
  /* ⚠️ Girdi de normalize ediliyor: kullanıcı "türkiye", "Türkiye geneli"
     ya da "TÜRKİYE" yazabilir; üçü de tek değere inmeli. */
  const city = kapsamiNormalize(cleanText(body.city, 80));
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
      /* ⚠️⚠️ ARTIK BOŞA ÇEVRİLMİYOR (2026-09-08). `detectLocation` bir il
         bulamayınca 'Türkiye' döndürüyor ve burası onu BOŞ DİZEYE
         çeviriyordu; "her yerde hizmet veriyor" ile "konumunu bilmiyoruz"
         tek değere düşüyordu. Sihirbaz da alanı zorunlu sorduğu için ülke
         geneli çalışan marka sahip olmadığı bir il yazmak zorunda kalıyordu.
         Gerekçenin tamamı `services/geo/hizmetKapsami.js` başında. */
      city: kapsamiNormalize(detectedCity),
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
    const { answer } = await generate(prompt, { locale: 'tr', kunye: promptKunyesi('sektor-tespiti') });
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
      /* ⚠️⚠️ ARTIK BOŞA ÇEVRİLMİYOR (2026-09-08). `detectLocation` bir il
         bulamayınca 'Türkiye' döndürüyor ve burası onu BOŞ DİZEYE
         çeviriyordu; "her yerde hizmet veriyor" ile "konumunu bilmiyoruz"
         tek değere düşüyordu. Sihirbaz da alanı zorunlu sorduğu için ülke
         geneli çalışan marka sahip olmadığı bir il yazmak zorunda kalıyordu.
         Gerekçenin tamamı `services/geo/hizmetKapsami.js` başında. */
      city: kapsamiNormalize(detectedCity),
    });
  } catch {
    return res.status(200).json({ fetched: false });
  }
}

/**
 * POST /api/tenants/discover-competitors -> otomatik rakip adayları.
 * ⚠️ Kapı `competitorDiscovery` (bayrak), `competitorsPerSite` değil: bu uç LLM
 *    parası harcıyor (gerekçe routes/tenants.js'te). FREE buraya HİÇ ulaşmıyor.
 * ⚠️ Keşif motorunun kendi tavanı 3 aday; yani PRO/AGENCY'de (tavan 25) `dropped`
 *    pratikte hep 0 çıkar. Alan yine de dönüyor ki üç uç aynı sözleşmeyi konuşsun.
 */
export async function discoverTenantCompetitors(req, res) {
  const input = normalizeOnboardingBody(req.body || {});
  const keywords = [input.sector, input.city, input.businessName].filter(Boolean);
  const bulunan = await discoverCompetitors({
    keywords: keywords.length ? keywords : ['genel iş'],
    location: input.city || detectLocation(keywords),
    clientUrl: input.url,
  });
  const { competitors, competitorLimit } = rakipTavaniUygula(
    bulunan,
    req.planLimits?.competitorsPerSite,
    { plan: req.plan || null, packageId: req.planPackageId || null },
  );
  // `limit` alanı eski istemciler için duruyor; yeni sözleşme `competitorLimit`.
  res.status(200).json({ error: false, competitors, limit: competitorLimit.limit, competitorLimit });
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
      /* ⚠️⚠️ YIĞIN İZİ MÜŞTERİYE GİTMİYOR (08-17 hata düzeltmesi). `worker.js`
         bu kolona `${err.message}\n${err.stack}` yazıyor (8000 karaktere kadar)
         ve sihirbaz onu `white-space:pre-wrap` bir kutuda EKRANA BASIYOR: sunucu
         dosya yolları, `node_modules` iç yolları, iç ağ IP'leri ve Prisma
         tablo/kolon adları doğrudan müşteri ekranına düşüyordu.
         Bu bir gözden kaçma değil: kardeş uç (`dashboardController.shortError`)
         kuralı zaten uyguluyor ve yorumunda "stack dökme" yazıyor. Tek kural,
         iki uçtan birinde yok.
         ⚠️ Tam metin log ve Sentry'de duruyor; kaybolan bir şey yok. */
      errorLog: shortError(tracker.errorLog),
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
    /* Rakip tavanı ETKİN limitten (kademe + paket övergüsü). Artık gösterim değil:
       `seo-danismanlik` paketi PRO kademesinin "hepsi"sini 3'e kısıyor. */
    const planAccess = req.user?.workspaceId ? await getWorkspacePlanAccess(req.user.workspaceId) : null;
    /* ADMIN'de sabit 10 yazıyordu ve AGENCY de 10 olduğu için eşitlik tesadüfen
       tutuyordu; kademe değişince ADMIN sessizce geride kalırdı. Tek kaynak: AGENCY. */
    const etkinLimitler = req.user?.role === 'ADMIN'
      ? getPlanLimits('AGENCY')
      : (planAccess?.limits || getPlanLimits('FREE'));
    const rakipSonuc = rakipTavaniUygula(input.competitors, etkinLimitler.competitorsPerSite, {
      plan: req.user?.role === 'ADMIN' ? 'ADMIN' : (planAccess?.plan || 'FREE'),
      packageId: planAccess?.packageId || null,
    });
    input.competitors = rakipSonuc.competitors;
    /* ⚠️⚠️ KEŞİF KAPALIYSA "İNCELENDİ" DAMGASI ŞART (08-14 rakip turu).
       `services/queue/processors/onboardingProcessor.js` şunu yapıyor:
         selectedRivals.length || job.data.competitorsReviewed ? selectedRivals : await discoverCompetitors(...)
       Yani kullanıcı hiç rakip seçmediyse ve bu bayrak false ise WORKER otomatik
       keşfe düşüyor = grounding'li LLM çağrısı. Eskiden bu satır `limit === 0`a
       bakıyordu ve FREE'yi tesadüfen koruyordu; limit 1 olunca o koruma düşerdi.
       Kapı artık doğru soruyu soruyor: "bu planda keşif satın alındı mı".
       ⚠️ Panel sihirbazı zaten her zaman `competitorsReviewed: true` gönderiyor;
          bu satır API'yi doğrudan çağıran (ya da alanı unutan) istemciler için. */
    if (!etkinLimitler.competitorDiscovery) input.competitorsReviewed = true;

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
      /* Kesilen rakip bir arıza değil ama destek biletinde ("3 rakip girdim, 1'i
         var") ilk bakılacak yer burası olsun. */
      rakipKesildi: rakipSonuc.competitorLimit.dropped || undefined,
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
      // Panel sözleşmesi: `dropped > 0` ise `detail` cümlesini bas (bkz. rakipTavaniUygula).
      competitorLimit: rakipSonuc.competitorLimit,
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
  /* ⚠️⚠️ `Json?` KOLONA DÜZ `null` YAZILMIYOR (08-17 hata düzeltmesi).
     `services` bir `Json?` kolon ve üretilmiş istemci tipi
     `NullableJsonNullValueInput | InputJsonValue`; düz `null` gerçek Prisma'da
     `PrismaClientValidationError` → operasyonel olmayan 5xx → kullanıcı
     "Beklenmeyen bir sunucu hatası oluştu." görüyor. Sahte istemci düz `null`u
     KABUL ETTİĞİ için testlerden geçiyordu.
     Bu sınıfın bu depoda BEŞİNCİ çıkışı (öncekiler: notificationPrefs,
     contentMonitor, queryController×3) ve statik nöbetçi bunu göremiyor çünkü
     `data` yukarıda bir DEĞİŞKENDE kuruluyor, `prisma.x.update({...})`
     parantezinin içinde değil.
     ⚠️ AYRICA KISMİ GÜNCELLEME: uç tam-değiştirme semantiğindeydi, yani yalnız
        `services` gönderen bir istemcide authorName/authorTitle/authorUrl/
        foundingYear/ga4MeasurementId sessizce null'a düşüyordu (GA4 köprüsü
        dahil). Gönderilmeyen alan artık hiç yazılmıyor. */
  const alanVar = (ad) => Object.prototype.hasOwnProperty.call(b, ad);
  const data = {};
  if (alanVar('authorName')) data.authorName = str(b.authorName, 120);
  if (alanVar('authorTitle')) data.authorTitle = str(b.authorTitle, 160);
  if (alanVar('authorUrl')) data.authorUrl = authorUrl;
  if (alanVar('services')) data.services = services === null ? Prisma.DbNull : services;
  if (alanVar('foundingYear')) data.foundingYear = foundingYear;
  if (alanVar('ga4MeasurementId')) data.ga4MeasurementId = ga4MeasurementId;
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
  /* ⚠️⚠️ ŞİFRELİ GA4 SIRRI DIŞARI VERİLMİYOR (08-17 hata düzeltmesi). Bu uç
     tenant satırını HAM döndürüyordu, yani `ga4ApiSecretEnc` yanıt gövdesinde
     gidiyordu. Kural zaten var ve iki kardeş uçta uygulanıyor (`getTenant` ve
     `updateTenantProfile`, ikisinin de yorumunda "Secret'ı ASLA döndürme"
     yazıyor); bu uçta ve `dashboardController.tenantDashboard`ta atlanmıştı.
     Sır AES ile şifreli ve yalnız sahibinin JWT'siyle çekilebiliyor, yani
     doğrudan istismar edilebilir değil; kaybedilen şey savunma katmanı:
     tarayıcı belleğine, ekran görüntüsüne ve istemci loguna düşmesi gereken
     bir alan değil. */
  const guvenliTenants = tenants.map(({ ga4ApiSecretEnc, ...rest }) => rest);
  res.status(200).json({ error: false, count: guvenliTenants.length, tenants: guvenliTenants });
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
    // eski sürüm "SEO Paketi" (₺10.000) müşterisine landing matrisinde ✗ olan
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
      /* ⚠️ İZLEYİCİ KİMLİĞİ DE DÖNÜYOR (2026-09-06). `jobId` BullMQ kimliği ve
         panelin hiçbir işine yaramıyordu: durum, kapsam ve atlama gerekçesi
         `JobQueueTracker` satırında yaşıyor. Panel artık hangi taramayı
         izlediğini biliyor ve `GET /:id/scan-durumu` ile eşleştirebiliyor.
         ⚠️ Tekilleştirme yüzünden dönen İŞ, az önce eklenen iş OLMAYABİLİR;
            kimlik işin verisinden okunuyor, çağrının yerel değişkeninden
            değil, yoksa panel var olmayan bir izleyiciyi yoklardı. */
      trackerId: job?.data?.trackerId || null,
      usageReservationId: req.usageReservation?.id || null,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:citation-scan:${err.message}`);
    throw err;
  }
}

/**
 * RAKİP taramalarının izleyici bağlamları + ilerleme okuma tavanı.
 *
 * ⚠️⚠️ RAKİP SÜZGECİ (2026-09-07 bulgusu, iki bağımsız denetim aynı şeyi buldu).
 *    Rakip taramaları AYNI `tenantId` ve AYNI `jobType: 'CITATION_SCAN'` ile
 *    izleyici açıyor (`services/queue/index.js` → `createTrackerFn`). Haftalık
 *    nöbet önce kiracının KENDİ taramasını, sonra her rakip için birer iş
 *    kuyruğa alıyor (`agentHeartbeat` → `targets = [null, ...rakipler]`), yani
 *    `createdAt desc` ile seçilen satır nöbet sonrası HER ZAMAN son rakibinki
 *    oluyordu. Sonuç: kiracının kendi taraması başarıyla bitmişken panel rakip
 *    işinin durumunu gösteriyordu ("Tarama yapılmadı", "Tarama tamamlanamadı").
 *    Bu uç TAM DA bu sınıfı düzeltmek için yazılmıştı; süzgeç olmadan hatanın
 *    tersini üretiyordu. Rakipli her kiracıda bu istisna değil, normal durumdu.
 *
 * ⚠️ Süzgeç NULL-GÜVENLİ olmak zorunda: kolon sonradan eklendi, eski satırlarda
 *    `context` boş. Düz `notIn` SQL'de NULL satırları da eliyor (yerel
 *    veritabanında ölçüldü: 44 satırın 44'ü düşüyordu), yani müşterinin gerçek
 *    tarama geçmişi görünmez olurdu.
 */
const RAKIP_TARAMA_BAGLAMLARI = ['SCHEDULED_COMPETITOR_SCAN', 'COMPETITOR_BASELINE'];
const KENDI_TARAMASI = {
  OR: [
    { context: null },
    { context: { notIn: RAKIP_TARAMA_BAGLAMLARI } },
  ],
};

/** İlerleme okumasının tavanı. Panel 5-20 sn'de bir yokluyor; bir saniyeden
 *  uzun bekleyen bir gösterge bilgisi, göstergesizlikten kötü. */
const ILERLEME_OKUMA_TAVANI_MS = 1000;

/**
 * GET /api/tenants/:id/scan-durumu -> "şu an ne oluyor ve ne kadar kaldı".
 *
 * ⚠️⚠️ NEDEN VAR: panel bugüne kadar taramanın bittiğini işin KENDİSİNDEN değil
 *    `lastScanAt` üzerinden okuyordu ve o alan `latestCompleteMetric()` ile
 *    süzüldüğü için EKSİK KAPSAMLI tarama bittiğinde HİÇ DEĞİŞMİYOR. Sonuç:
 *    bir motor düştüğünde tarama bitiyor, panel 3 dakika bekleyip "hâlâ
 *    sürüyor olabilir" diyordu. Bu uç durumu izleyiciden okuyor.
 *
 * ⚠️⚠️ İLERLEME REDIS'TEN, YENİ KOLON AÇILMADI. İzleyici satırı BullMQ iş
 *    kimliğini tutmuyor; eşleme için şema değiştirmek yerine AKTİF işler
 *    taranıyor. Aktif küme eşzamanlılıkla sınırlı (tek haneli), yani bu tarama
 *    ucuz; bekleyen kuyruğu taramak olsaydı haftalık nöbette binlerce satır
 *    olurdu ve o yüzden sıra uzunluğu Postgres'ten sayılıyor.
 *
 * ⚠️ `errorLog` DIŞARI VERİLMİYOR (kardeş uç `getStudioJobStatus` ile aynı
 *    karar): o kolon hata kanalı ve dahili ayrıntı taşıyabilir. Panelin
 *    ihtiyacı durum, kapsam, ilerleme ve atlama gerekçesi.
 */
export async function getScanStatus(req, res) {
  const tenantId = req.params.id;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, workspaceId: true } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const tracker = await prisma.jobQueueTracker.findFirst({
    where: { tenantId, jobType: 'CITATION_SCAN', ...KENDI_TARAMASI },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, status: true, context: true, skipCode: true, skipReason: true,
      startedAt: true, createdAt: true, updatedAt: true,
    },
  });
  if (!tracker) {
    return res.status(200).json({ error: false, tarama: { durum: 'YOK' } });
  }

  /* Geçmiş süre YALNIZ bu kiracının kendi taramalarından: farklı paketlerde
     motor sayısı farklı (2 ile 8 arası) ve global bir ortanca, iki motorlu
     bir müşteriye sekiz motorluların süresini gösterirdi. */
  const [gecmis, sonMetrik] = await Promise.all([
    prisma.jobQueueTracker.findMany({
      /* Geçmiş ortancası da RAKİP taramalarından arındırılıyor: rakip işi
         5 sorgu x 1 tekrar, kiracının kendi taraması 5 x 3. Karıştırmak
         ortancayı aşağı çekiyor ve "başlayınca ne kadar sürer" cümlesi
         sistematik olarak KISA gösteriyordu. */
      where: {
        tenantId, jobType: 'CITATION_SCAN', status: 'COMPLETED',
        startedAt: { not: null }, ...KENDI_TARAMASI,
      },
      orderBy: { createdAt: 'desc' }, take: 10,
      select: { startedAt: true, updatedAt: true },
    }),
    tracker.status === 'COMPLETED'
      ? prisma.citationMetric.findFirst({
        /* ⚠️⚠️ METRİK BU TARAMAYA AİT OLMALI (2026-09-07 bulgusu). Eskiden
           kiracının EN SON metriği alınıp izleyiciyle hiç eşleştirilmeden
           kapsam cümlesi kuruluyordu; ölçüldü, bir izleyici için "Gemini ölçüm
           yapamadı, 1/2 motor" cümlesi AYLAR ÖNCEKİ bambaşka bir işin
           metriğinden geliyordu.
           ⚠️ Pencere dışında metrik yoksa `kapsam` `null` KALIYOR: modülün kendi
              kuralı ("metrik yoksa iddia yok") artık burada da geçerli. */
        where: { tenantId, scannedAt: { gte: tracker.startedAt || tracker.createdAt } },
        orderBy: { scannedAt: 'desc' },
        select: { selfMentions: true, scannedAt: true },
      })
      : null,
  ]);

  /* ⚠️⚠️ SIRA UZUNLUĞU BİLEREK SORULMUYOR. İlk yazımda "önünde N iş var" için
     kiracı kapsamı OLMAYAN bir `jobQueueTracker.count` vardı ve izolasyon
     nöbetçisi (`test/kiraci-izolasyon-invariant.test.js`) onu yakaladı. Nöbetçi
     iki kez haklıydı: o sayı platform yükünü dışarı açıyordu VE yanlıştı,
     çünkü kuyruk FIFO değil öncelikli. Gerekçenin tamamı
     `services/citation/taramaDurumu.js` içinde, `SIRADA` dalında. */

  /* ⚠️ Kapsam `null` KALABİLİR ve bu iddiasızlık bilerek: metrik yoksa ya da
     eski biçimdeyse "tam ölçüldü" de "eksik" de denmiyor. */
  let kapsamTam = null;
  let kapsam = null;
  if (sonMetrik) {
    const ozet = summarizeMetricCoverage(sonMetrik);
    kapsamTam = ozet.complete;
    kapsam = {
      tam: ozet.complete,
      olculen: (ozet.completedEngines || []).length,
      etkin: (ozet.configuredEngines || []).length,
      /* ETIKET, kimlik degil: bu liste panelde musteriye gosteriliyor ve
         gorunur jargon yasak. `failedEngines` kimlik tutuyor. */
      dusenler: (ozet.failedEngines || []).map(motorEtiketi),
    };
  }

  let isIlerlemesi = null;
  if (tracker.status === 'ACTIVE') {
    try {
      /* ⚠️⚠️ ZAMAN AŞIMI ŞART, `try/catch` YETMİYOR (2026-09-07 bulgusu).
         `citationQueue` BullMQ bağlantısını kullanıyor; o bağlantı
         `maxRetriesPerRequest: null` + `enableOfflineQueue: true` ile açılıyor
         (`services/queue/connection.js`, dosyanın kendi yorumu bunu anlatıyor):
         Redis erişilemezken komut REDDEDİLMİYOR, kuyruğa alınıp süresiz
         bekliyor. Ölçüldü: 12 saniye sonra hâlâ asılı, yani `catch` bu arıza
         biçiminde hiç çalışmıyordu.
         ⚠️ Bu dal YALNIZ `ACTIVE`te koşuyor, yani tam olarak Redis çöktüğünde
            (işler bitemediği için izleyiciler ACTIVE'de kalır). Panelin
            istemcisinde de zaman aşımı yok: istek dönmezse yoklama zinciri
            kırılıyor ve "Tarama başladı..." düğmesi sonsuza kadar kilitleniyordu.
         ⚠️ Aynı desen `controllers/healthController.js` içinde zaten var
            ("deep health asla asılmamalı"); ikinci bir mekanizma kurulmadı.
         ⚠️ `getActive(0, 20)`: argümansız çağrı TÜM aktif listeyi çekiyor. */
      const aktifler = await Promise.race([
        citationQueue.getActive(0, 20),
        new Promise((cozumle) => setTimeout(() => cozumle(null), ILERLEME_OKUMA_TAVANI_MS)),
      ]);
      if (!aktifler) throw new Error('ilerleme okuma zaman asimi');
      const is = aktifler.find((j) => j?.data?.trackerId === tracker.id);
      /* ⚠️ Alan adları TEK YERDE (`taramaDurumu.ilerlemeOku`): yazan taraf
         `services/citation/engines/index.js`, okuyan taraf burası. İkisini
         ayrı ayrı yazmak, adlardan biri değişince sessiz donma üretiyordu. */
      isIlerlemesi = ilerlemeOku(is?.progress);
    } catch (err) {
      /* Redis erişilemiyorsa durum yine dönüyor, yalnız yüzde eksik kalıyor:
         göstergenin arızası taramanın durumunu gizlememeli. */
      logger.warn('[citation] ilerleme okunamadı', { tenantId, error: err.message });
    }
  }

  const durum = taramaDurumu({
    tracker,
    isIlerlemesi,
    kapsamTam,
    gecmisOrtanca: gecmisOrtancaSuresi(gecmis),
  });

  return res.status(200).json({
    error: false,
    tarama: { ...durum, izleyiciId: tracker.id, baglam: tracker.context || null, kapsam },
  });
}

/** POST /api/tenants/:id/compare -> rakip karşılaştırmayı kuyruğa alır (202). */
export async function triggerComparison(req, res) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.id } });
    if (!tenant) {
      throw new AppError('Tenant bulunamadı.', 404);
    }

    const gonderilen = Array.isArray(req.body?.competitors)
      ? req.body.competitors.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
      : [];

    // Rakip tavanı ETKİN limitten (kademe + paket övergüsü); tenant'ın workspace'i
    // üzerinden, çünkü karşılaştırmayı tetikleyen ADMIN de olabilir.
    const tenantAccess = await getTenantPlanAccess(tenant);
    const admin = req.user?.role === 'ADMIN';
    const limit = admin
      ? getPlanLimits('AGENCY').competitorsPerSite
      : tenantAccess.limits.competitorsPerSite;
    const istekSonucu = rakipTavaniUygula(gonderilen, limit, {
      plan: admin ? 'ADMIN' : tenantAccess.plan,
      packageId: tenantAccess.packageId || null,
    });

    let competitors = istekSonucu.competitors;
    let competitorLimit = istekSonucu.competitorLimit;
    if (competitors.length) {
      // Verilen rakipleri tenant'a kalıcı yaz.
      await prisma.tenant.update({ where: { id: tenant.id }, data: { competitors } });
    } else {
      /* İstek rakip taşımıyorsa kayıtlı liste kullanılıyor. O liste plan
         düşürülmeden ÖNCE yazılmış olabilir (PRO'da 8 rakip, sonra FREE'ye
         iniş), yani tavan burada da uygulanmak zorunda; sonucu da aynı alandan
         bildiriyoruz ki panel "kayıtlı 8 rakibimden 1'i tarandı"yı yazabilsin. */
      const kayitliSonuc = rakipTavaniUygula(tenant.competitors, limit, {
        plan: admin ? 'ADMIN' : tenantAccess.plan,
        packageId: tenantAccess.packageId || null,
      });
      competitors = kayitliSonuc.competitors;
      competitorLimit = kayitliSonuc.competitorLimit;
    }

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
      competitorLimit,
      /* ⚠️ İKİNCİ TAVAN, PLANDAN BAĞIMSIZ: karşılaştırma motoru yalnız ilk 3
         rakibi skorluyor. 25 rakip hakkı olan müşteriye "hepsi karşılaştırıldı"
         dedirtmemek için sayıyı yanıta koyuyoruz (bu depoda satılan ama
         karşılığı olmayan özellik sınıfı iki kez çıktı). */
      scoredInComparison: Math.min(competitors.length, KARSILASTIRMA_MOTOR_TAVANI),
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
  getScanStatus,
  triggerComparison,
};
