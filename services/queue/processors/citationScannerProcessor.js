/**
 * Citation Scanner Processor — citation-poc.js'in BullMQ'ya taşınmış hali.
 *
 * Tenant -> otomatik Türkçe sorgular -> (gemini.js + detect.js POC mantığı)
 *   -> CitationMetric kaydı. gemini.js zaten 429 için kendi exponential
 *   backoff'unu yapar; BullMQ ayrıca iş-seviyesi backoff sağlar (çift koruma).
 */

import { safeGet } from '../../ssrfGuard.js';
import prisma from '../../db/prisma.js';
import { runBrandScan } from '../../citation/engines/index.js';
import { confidenceFromRuns } from '../../citation/confidence.js';
import { incompleteMeasurementEngines, latestCompleteMetric } from '../../citation/measurement.js';
import { buildSourceCoverage, sanitizeSources } from '../../citation/sourceGap.js';
import { buildFactSet, summarizeFactuality } from '../../citation/factCheck.js';
import { buildVisibilityAlerts } from '../../citation/visibilityAlerts.js';
import { refreshTenantTrackedQueries } from '../../citation/queryGenerator.js';
import { detectLocation } from '../../analytics/discoveryEngine.js';
import { persistCitationMeasurement } from '../../analytics/benchmarking.js';
import {
  consumeUsageReservation,
  USAGE_OPERATIONS,
} from '../../billing/usageService.js';
import logger from '../../logger.js';

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
}

/**
 * Marka-NÖTR kategori sorguları (ADİL benchmark). Tenant VE rakipler AYNI
 * jenerik sorgularla ölçülür: "en iyi {kategori} öner" cevabında kim anılıyor?
 *
 * Eski yöntem rakipleri ADIYLA soruyordu ("X hakkında bilgi") -> rakip her
 * zaman %100 anılıyordu, tenant jenerik sorulduğu için düşük kalıyordu ->
 * clientGap hep ~-100, kıyas anlamsızdı. Artık ikisi de aynı soru setiyle.
 */
/**
 * Etkin motor vardı ama HİÇ başarılı çalıştırma olmadıysa (hepsi 429/5xx ile
 * patladı) bu "ölçüm başarısız"dır — gerçek %0 görünürlük DEĞİL. Yanıltıcı 0
 * skoru kaydetmemek için kullanılır ("empty > wrong").
 */
export function isMeasurementFailure(enabledEngineIds, totalRuns) {
  return Array.isArray(enabledEngineIds) && enabledEngineIds.length > 0 && totalRuns === 0;
}

/**
 * Tarama kapsamını çöz: hangi motorlar ölçümü TAM tamamladı + tarama kaydedilmeli mi.
 *
 * ÖNCEKİ DAVRANIŞ (bug): etkin motorlardan BİRİ bile eksik kalınca (örn. SerpApi kotası,
 * xAI limiti) TÜM tarama atılıyordu → metrik yok, kullanım kotası tüketilmiyor →
 * rezervasyon retry/sweep ile serbest → "tarama hakkı" 300'e geri sıçrıyordu. 6 motorla
 * bu neredeyse her taramada oluşuyordu. ARTIK: tamamlanan motor alt-kümesiyle ölç + kota
 * tüket; YALNIZ hiç motor tamamlanmadıysa (ölçecek veri yok) başarısız say → retry.
 * (engineRuns zaten yalnız tam-koşan motorların koşularını içerir → skor onlar üzerinden.)
 *
 * @returns {{incompleteEngines:string[], completedEngineIds:string[], measurementFailed:boolean}}
 */
export function resolveScanCoverage(enabledEngineIds, byEngine, expectedRunsPerEngine, totalRuns) {
  const incompleteEngines = incompleteMeasurementEngines(enabledEngineIds, byEngine, expectedRunsPerEngine);
  const completedEngineIds = (Array.isArray(enabledEngineIds) ? enabledEngineIds : [])
    .filter((id) => !incompleteEngines.includes(id));
  const measurementFailed = !completedEngineIds.length || isMeasurementFailure(enabledEngineIds, totalRuns);
  return { incompleteEngines, completedEngineIds, measurementFailed };
}

/**
 * Tarama hatasından (eksik motor kapsamı) operatör-görünür anomali üretir (observability).
 * Kota/oran-sınırı örüntüsü VEYA tüm motorlar düştü → CRITICAL; aksi WARNING. null = anomali yok.
 */
export function buildScanFailureAnomaly(enabledEngineIds, incompleteEngines, byEngine = {}) {
  const total = Array.isArray(enabledEngineIds) ? enabledEngineIds.length : 0;
  const failed = Array.isArray(incompleteEngines) ? incompleteEngines.length : 0;
  if (!total || !failed) return null;
  const quota = incompleteEngines.some((id) => /quota|rate.?limit|too many|\b429\b/i.test(byEngine?.[id]?.error || ''));
  const severity = (failed >= total || quota) ? 'CRITICAL' : 'WARNING';
  const reason = quota ? ' (kota/oran sınırı olabilir — API kotanızı kontrol edin)' : '';
  return { severity, description: `AI tarama: ${failed}/${total} motor ölçüm yapamadı${reason}.` };
}

/** Motor sonuçlarını CitationMetric JSON alanı için küçük ve geriye uyumlu biçime çevirir. */
export function compactCitationRuns(engineRuns) {
  return (Array.isArray(engineRuns) ? engineRuns : []).map((r) => ({
    engine: r.engineId,
    engineLabel: r.engineLabel,
    query: r.query,
    cited: r.cited,
    mentioned: r.mentioned,
    visible: Boolean(r.visible || r.mentioned || r.cited),
    competitors: r.competitorsFound,
    position: r.position ?? null,                                 // C2 — yanıttaki sıra
    sentiment: r.sentiment ?? null,                               // C2 — marka çevresi duygusu
    competitorSentiment: Array.isArray(r.competitorSentiment) ? r.competitorSentiment : [], // G1
    factFlags: Array.isArray(r.factFlags) ? r.factFlags : [],     // D1 — olgusal tutarsızlık
    sources: sanitizeSources(r.sources),
  }));
}

export function buildCategoryQueries(tenant) {
  const kws = (tenant?.industryKeywords || []).filter(Boolean);
  const detected = detectLocation(kws); // şehir veya 'Türkiye'
  const location = detected && detected !== 'Türkiye' ? detected : '';
  // Kategori = konum olmayan anahtar kelimeler (en fazla 2).
  const cats = kws.filter((k) => k.toLocaleLowerCase('tr') !== location.toLocaleLowerCase('tr')).slice(0, 2);
  const seeds = cats.length ? cats : [tenant?.businessType || 'işletme'];
  const queries = seeds.map((c) => (location ? `en iyi ${location} ${c} öner` : `en iyi ${c} öner`));
  if (seeds[0]) {
    queries.push(location ? `${location} ${seeds[0]} tavsiye eder misin` : `${seeds[0]} tavsiye eder misin`);
  }
  return [...new Set(queries)].slice(0, 5);
}

/** Zamanlanmış işler sağlayıcı çağrısından önce geçerli bir rezervasyona sahip olmalı. */
async function assertScheduledReservation(job) {
  if (!job.data.scheduled) return;
  const reservationId = job.data.usageReservationId;
  if (!reservationId) {
    throw new Error('citation: zamanlanmış tarama kullanım rezervasyonu olmadan çalıştırılamaz');
  }
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  if (!reservation
    || reservation.status !== 'RESERVED'
    || reservation.operation !== USAGE_OPERATIONS.SCHEDULED_SCAN
    || reservation.amount !== 1) {
    throw new Error(`citation: zamanlanmış tarama rezervasyonu geçersiz (${reservationId})`);
  }
  if (reservation.tenantId && reservation.tenantId !== job.data.tenantId) {
    throw new Error(`citation: zamanlanmış tarama rezervasyonu farklı tenant'a ait (${reservationId})`);
  }
}

/**
 * Tarama sorgularını çöz: kalıcı trackedQueries varsa onu kullan (stabil zaman
 * serisi). Yoksa ve izin verildiyse LLM ile üret + Tenant'a yaz; o da olmazsa
 * heuristik buildCategoryQueries'e düş. Rakip yolunda allowGenerate=false ->
 * bekleyen sorgu yoksa heuristik; toplu LLM üretimi yapılmaz.
 */
async function resolveQueries(tenant, { allowGenerate = false } = {}) {
  if (tenant?.trackedQueries?.length) return tenant.trackedQueries;
  if (allowGenerate && tenant?.id) {
    const generated = await refreshTenantTrackedQueries(tenant.id);
    if (generated.length) return generated;
  }
  return buildCategoryQueries(tenant);
}

/**
 * Rakip baseline taraması. Önce erişilebilirlik: 403/404 veya ulaşılamaz ise
 * SKIPPED işaretlenir (DİREKTİF #5 — onboarding'i bozmaz). Aksi halde Gemini
 * ile anılma oranı ölçülür ve Competitor.baselineScore'a yazılır.
 */
async function scanCompetitor(competitorId) {
  const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
  if (!competitor) throw new Error(`citation: rakip bulunamadı (${competitorId})`);

  try {
    // SSRF: redirect & DNS-rebinding korumalı fetch (depolanmış rakip URL'i fetch anında doğrulanır)
    const res = await safeGet(competitor.url, {
      timeout: 8000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: () => true,
      headers: { 'User-Agent': 'GEO-SaaS-Bot/1.0', Accept: 'text/html' },
    });
    if (res.status === 403 || res.status === 404) {
      await prisma.competitor.update({
        where: { id: competitorId },
        data: { status: 'SKIPPED', lastScannedAt: new Date() },
      });
      logger.warn(`[citation] rakip SKIPPED (HTTP ${res.status})`, { competitorId, url: competitor.url });
      return { competitorId, skipped: true, httpStatus: res.status };
    }
  } catch (err) {
    await prisma.competitor.update({
      where: { id: competitorId },
      data: { status: 'SKIPPED', lastScannedAt: new Date() },
    });
    logger.warn('[citation] rakip erişilemedi -> SKIPPED', { competitorId, error: err.code || err.message });
    return { competitorId, skipped: true };
  }

  // Rakibi, MÜŞTERİNİN aynı kategori sorgularıyla ölç (adil kıyas — aynı soruya
  // verilen cevapta rakip anılıyor mu?). Tenant'ın kategorisini competitor.tenantId'den al.
  const tenant = await prisma.tenant.findUnique({
    where: { id: competitor.tenantId },
    select: { industryKeywords: true, businessType: true, trackedQueries: true },
  });
  const brand = {
    name: competitor.name,
    domain: domainOf(competitor.url),
    aliases: [competitor.name],
    competitors: [],
  };
  const queries = await resolveQueries(tenant, { allowGenerate: false });
  // Çoklu motor: etkin tüm motorlarda tek tur. (Gemini-only ise eski davranış.)
  const { runs, byEngine, enabledEngineIds } = await runBrandScan({ brand, queries, runsPerQuery: 1 });
  const incompleteEngines = incompleteMeasurementEngines(enabledEngineIds, byEngine, queries.length);
  if (incompleteEngines.length) {
    throw new Error(`citation: rakip taramasında eksik motor kapsamı (${incompleteEngines.join(', ')})`);
  }
  const total = runs.length;
  const mentioned = runs.filter((r) => r.mentioned || r.cited).length;
  const score = total ? Math.round((mentioned / total) * 100) : 0;
  logger.info('[citation] rakip taraması motorları', { competitorId, engines: enabledEngineIds });

  await prisma.competitor.update({
    where: { id: competitorId },
    data: { baselineScore: score, status: 'SCANNED', lastScannedAt: new Date() },
  });
  logger.info(`[citation] rakip baseline skor %${score}`, { competitorId, name: competitor.name });
  return { competitorId, score };
}

export async function processCitationScan(job) {
  const { tenantId, competitorId } = job.data;
  await assertScheduledReservation(job);

  // Rakip baseline modu (onboarding keşfi veya zamanlanmış tarama).
  if (competitorId) {
    const result = await scanCompetitor(competitorId);
    if (job.data.usageReservationId) {
      const consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId });
      if (!consumed.ok) {
        throw new Error(`citation kullanım rezervasyonu tüketilemedi (${job.data.usageReservationId})`);
      }
    }
    return result;
  }

  if (!tenantId) throw new Error('citation: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`citation: tenant bulunamadı (${tenantId})`);

  const brand = {
    name: tenant.name,
    domain: domainOf(tenant.url),
    aliases: [tenant.name],
    competitors: job.data.competitors || [],
  };
  const queries = job.data.queries || (await resolveQueries(tenant, { allowGenerate: true }));
  const runsPerQuery = job.data.runsPerQuery || 3;

  // Çoklu motor taraması (Gemini + varsa OpenAI/Perplexity). Motor-kırılımlı.
  // D1 — olgusal doğruluk için tenant gerçekleri (kuruluş yılı/puan/sektör) geçilir.
  const { runs: engineRuns, byEngine, enabledEngineIds } = await runBrandScan({
    brand,
    queries,
    runsPerQuery,
    factSet: buildFactSet(tenant),
  });
  const total = engineRuns.length;
  const expectedRunsPerEngine = queries.length * runsPerQuery;
  const { incompleteEngines, completedEngineIds, measurementFailed } = resolveScanCoverage(
    enabledEngineIds,
    byEngine,
    expectedRunsPerEngine,
    total,
  );

  // Eksik motor varsa TARAMAYI ATMA: tamamlanan motorlarla ölç + kota tüket (eski davranış
  // taramayı çöpe atıp kotayı churn ediyordu → "tarama hakkı 300'e sıçrar" bug'ı). Yalnız
  // operatör-görünür anomali yaz (SON denemede + deduped) ki kota/limit fark edilsin.
  if (incompleteEngines.length) {
    const engineErrors = Object.entries(byEngine)
      .filter(([id]) => incompleteEngines.includes(id))
      .map(([id, stat]) => `${id}: ${stat.error || `${stat.totalRuns}/${expectedRunsPerEngine} çalışma`}`);
    logger.warn('[citation] eksik motor kapsamı → tamamlanan motorlarla kaydedildi', {
      tenantId, completedEngineIds, incompleteEngines, errors: engineErrors,
    });
    const maxAttempts = (job?.opts && job.opts.attempts) || 1;
    const isLastAttempt = (job?.attemptsMade ?? 0) >= maxAttempts - 1;
    const anomaly = buildScanFailureAnomaly(enabledEngineIds, incompleteEngines, byEngine);
    if (anomaly && isLastAttempt) {
      try {
        const recent = await prisma.anomalyLog.findFirst({
          where: { tenantId, resolved: false, createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) } },
        });
        if (!recent) {
          await prisma.anomalyLog.create({ data: { tenantId, severity: anomaly.severity, description: anomaly.description } });
        }
      } catch { /* anomali kaydı best-effort; taramayı bozma */ }
    }
  }

  // GERÇEK başarısızlık = HİÇ motor ölçüm tamamlayamadı (ölçecek veri yok) → metrik yazma/
  // kota tüketme; BullMQ backoff ile yeniden dene (yanıltıcı %0/boş skor kaydetme).
  if (measurementFailed) {
    throw new Error(`citation: hiçbir motor ölçüm tamamlayamadı (${incompleteEngines.join(', ') || 'totalRuns=0'})`);
  }

  const competitorTally = {};
  let cited = 0;
  let mentioned = 0;
  let visible = 0;
  for (const r of engineRuns) {
    if (r.cited) cited += 1;
    if (r.mentioned) mentioned += 1;
    if (r.visible || r.mentioned || r.cited) visible += 1;
    r.competitorsFound.forEach((c) => {
      competitorTally[c] = (competitorTally[c] || 0) + 1;
    });
  }
  // Çalıştırma kayıtları motor bilgisiyle (geriye uyumlu alan adları korunur).
  const runs = compactCitationRuns(engineRuns);
  const sourceCoverage = buildSourceCoverage(runs);

  // Genel skor = tüm motorların çalıştırmalarında havuzlanmış görünürlük oranı:
  // marka adı cevapta geçtiyse VEYA kaynaklarda domain cite edildiyse görünür.
  const score = total ? Math.round((visible / total) * 100) : 0;
  // Skorun belirsizliği: AI cevapları non-deterministik; havuzlanmış görünürlük
  // oranına Wilson %95 güven aralığı (scoreLow..scoreHigh) ekle (#4 metodoloji).
  const confidence = confidenceFromRuns(visible, total);

  // D4 — alarm için ÖNCEKİ tam metrik (bu tarama "latest" olmadan önce).
  const priorComplete = latestCompleteMetric(
    await prisma.citationMetric.findMany({
      where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 10,
      select: { score: true, scannedAt: true, selfMentions: true },
    }),
  );

  await persistCitationMeasurement({
    tenantId,
    competitorMentions: competitorTally,
    selfMentions: {
      runs,
      citationRate: total ? cited / total : 0,
      mentionRate: total ? mentioned / total : 0,
      visibilityRate: total ? visible / total : 0,
      totalRuns: total,
      confidence, // { scoreLow, scoreHigh, rate, n, method } — havuzlanmış güven aralığı
      engines: completedEngineIds, // YALNIZ ölçümü tamamlayan motorlar (dürüst kapsam)
      byEngine: completedEngineIds.length === enabledEngineIds.length
        ? byEngine
        : Object.fromEntries(Object.entries(byEngine).filter(([id]) => completedEngineIds.includes(id))),
      sourceCoverage, // kaynak dönen koşu oranı + benzersiz kaynak domain sayısı
      coverage: {
        complete: true,
        expectedRunsPerEngine,
        completedEngines: completedEngineIds,
        totalEngines: completedEngineIds.length,
      },
    },
    score,
  });

  if (job.data.usageReservationId) {
    const consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId });
    if (!consumed.ok) {
      throw new Error(`citation kullanım rezervasyonu tüketilemedi (${job.data.usageReservationId})`);
    }
  }

  // D4 — düşüş / rakip-geçiş / halüsinasyon alarmı → AnomalyLog (panel + portföy + e-posta).
  // Best-effort + 24sa dedupe (aynı açıklama spam'lenmez); taramayı ASLA bozmaz.
  try {
    const alerts = buildVisibilityAlerts({
      latest: { score, visibilityRate: total ? visible / total : 0, totalRuns: total, competitorMentions: competitorTally },
      previous: priorComplete,
      factuality: summarizeFactuality(runs),
    });
    for (const a of alerts) {
      const recent = await prisma.anomalyLog.findFirst({
        where: { tenantId, resolved: false, description: a.description, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      });
      if (!recent) await prisma.anomalyLog.create({ data: { tenantId, severity: a.severity, description: a.description } });
    }
  } catch (err) {
    logger.warn('[citation] görünürlük alarmı yazılamadı (atlandı)', { tenantId, error: err.message });
  }

  logger.info(`[citation] tarama bitti — skor %${score}`, {
    tenantId,
    score,
    engines: enabledEngineIds,
    byEngine: Object.fromEntries(Object.entries(byEngine).map(([k, v]) => [k, v.score])),
  });
  return { tenantId, score, byEngine };
}

export default { processCitationScan };
