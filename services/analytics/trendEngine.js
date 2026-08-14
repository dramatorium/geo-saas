/**
 * Trend & Anomaly Engine — yeni skorları geçmişle karşılaştırır.
 *
 *  - Görünürlük açığı >10 puan kötüleşirse (rakip öne geçiyor) -> CRITICAL anomali
 *    + acil "varyasyonlu" yeniden-boost (asset-generation-queue).
 *  - Müşteri skoru ani düşerse -> WARNING anomali.
 * Sonuçları AnomalyLog + BenchmarkingResult'a yazar. Tüm hatalar winston'a loglanır.
 */

import prisma from '../db/prisma.js';
import { enqueueAssetGeneration } from '../queue/index.js';
import { boostReadyTargetPages, decideStrategy } from './aiStrategist.js';
import { evaluateBoostPolicy, expansionCandidates } from '../boost/boostPolicy.js';
import { boostPlanKapisi } from '../boost/boostQuota.js';
import logger from '../logger.js';
import env from '../../config/env.js';

const GAP_WORSEN_THRESHOLD = 10; // puan
const SCORE_DROP_THRESHOLD = 10; // puan
// İçerik örtüşmesi (cosine 0..1) bu eşiğin altındaysa içerik boşluğu sayılır.
const CONTENT_GAP_THRESHOLD = env.CONTENT_GAP_THRESHOLD;

/**
 * AI-destekli re-boost: önce stratejist (teşhis + HEDEFLİ keyword) çalışır;
 * varsa onun anahtar kelimeleriyle re-boost eder ve teşhisi açıklanabilirlik
 * için AnomalyLog'a (INFO) yazar. Stratejist yoksa/başarısızsa eski kurallı
 * (rastgele varyasyonlu) re-boost'a düşer.
 */
function mergeUnique(...lists) {
  return [...new Set(lists.flat().filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))].slice(0, 8);
}

function withoutTerms(values, blocked) {
  const blockedSet = new Set((Array.isArray(blocked) ? blocked : [])
    .map((item) => String(item || '').trim().toLocaleLowerCase('tr'))
    .filter(Boolean));
  return mergeUnique(values).filter((item) => !blockedSet.has(item.toLocaleLowerCase('tr')));
}

function policySkipDescription(policy) {
  const until = policy.cooldownUntil ? new Date(policy.cooldownUntil).toLocaleDateString('tr-TR') : null;
  if (policy.reason === 'previous_worse') {
    return `Boost stop-loss: ${policy.matchedRunId || 'önceki Boost'} görünürlüğü düşürdü. Yeni Boost${until ? ` ${until} tarihine kadar` : ''} durduruldu${policy.suggestRollback ? '; rollback öneriliyor' : '; rollback zaten uygulandı'}.`;
  }
  if (policy.reason === 'previous_ineffective') {
    return `Boost cooldown: ${policy.matchedRunId || 'önceki Boost'} etkisiz kaldı. Aynı içerik boşluğu${until ? ` ${until} tarihine kadar` : ''} yeniden Boost edilmeyecek.`;
  }
  return `Boost cooldown: ${policy.matchedRunId || 'önceki Boost'} henüz doğrulanmadı. Sonuç ölçülene${until ? ` veya ${until} tarihine` : ''} kadar yeni Boost bekletiliyor.`;
}

async function recordPolicySkip(prismaClient, tenantId, policy) {
  const description = policySkipDescription(policy).slice(0, 480);
  const existing = await prismaClient.anomalyLog.findFirst({ where: { tenantId, description } }).catch(() => null);
  if (existing) return;
  await prismaClient.anomalyLog.create({
    data: {
      tenantId,
      severity: policy.reason === 'previous_worse' ? 'WARNING' : 'INFO',
      description,
    },
  }).catch(() => {});
}

export async function strategicReboost(tenantId, reason, extra = {}, {
  prismaClient = prisma,
  strategist = decideStrategy,
  enqueueBoost = enqueueAssetGeneration,
  planKapisiFn = boostPlanKapisi,
  now = () => new Date(),
} = {}) {
  /* ⚠️ PLAN ÖN KONTROLÜ, STRATEJİSTTEN ÖNCE (08-14 üçüncü tur). `decideStrategy`
     bir LLM çağrısı (ölçüldü: 1 `generate`) ve arkasından açılan asset işi 1-2
     çağrı daha harcıyor. Plan Boost üretimini kapsamıyorsa bu paranın tamamı
     boşa yanıyordu: nöbet TÜM aktif tenant'ları dolaşıyor ve FREE hesap da bu
     yoldan geçiyordu. REZERVASYON BURADA YOK; kotanın tek sahibi üreten
     (`assetGenerationProcessor` → `boostUretimKapisi`), yoksa çift rezervasyon
     ve çift bırakma çıkar. */
  const planKapisi = await planKapisiFn(tenantId);
  if (!planKapisi.izinli) {
    logger.info('[trend] re-boost atlandı (plan Boost üretimini kapsamıyor)', {
      tenantId, sebep: planKapisi.sebep,
    });
    return { skipped: true, reason: 'plan', sebep: planKapisi.sebep, cooldownUntil: null, suggestRollback: null };
  }

  let strategy = null;
  try {
    strategy = await strategist(tenantId);
  } catch {
    strategy = null;
  }
  const context = { reason, ...extra };
  if (strategy) {
    context.strategistKeywords = strategy.suggestedKeywords;
    context.focusTopics = strategy.focusTopics;
    context.targetQueries = strategy.targetQueries;
    context.targetPages = strategy.targetPages;
    context.diagnosis = strategy.diagnosis;
  }
  // --- Cooldown & Stop-Loss + başarılı stratejiyi genişletme ---
  // Aynı içerik boşluğunu (hedef sorgular) sürekli yeniden boost etmeyi önler;
  // kararı önceki boost'ların DOĞRULANMIŞ etkisine (boostVerifier verdict'i) dayar.
  let recentRuns = [];
  let trackedQueries = [];
  let gscRoutes = [];
  try {
    [recentRuns, trackedQueries, gscRoutes] = await Promise.all([
      prismaClient.boostRun.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          targetQueries: true,
          source: true,
          status: true,
          impact: true,
          context: true,
          rolledBackFromId: true,
          deployedAt: true,
          verifiedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prismaClient.tenant.findUnique({ where: { id: tenantId }, select: { trackedQueries: true } }).then((t) => t?.trackedQueries || []),
      prismaClient.gscConnection.findUnique({ where: { tenantId } })
        .then((connection) => connection?.lastResult?.searchPerformance?.targetRoutes || []),
    ]);
  } catch (err) {
    logger.warn('[trend] boost geçmişi okunamadı (cooldown atlandı)', { tenantId, error: err.message });
  }

  const policyTargets = Array.isArray(context.targetQueries) && context.targetQueries.length
    ? context.targetQueries
    : trackedQueries;
  const routeSeen = new Set();
  context.targetPages = boostReadyTargetPages([
    ...(Array.isArray(context.targetPages) ? context.targetPages : []),
    ...(Array.isArray(gscRoutes) ? gscRoutes : []),
  ], policyTargets)
    .filter((route) => {
      const key = `${String(route.query || '').toLocaleLowerCase('tr')}|${route.targetPage}`;
      if (routeSeen.has(key)) return false;
      routeSeen.add(key);
      return true;
    });
  const evaluatedAt = now();
  const policy = evaluateBoostPolicy({ targetQueries: policyTargets, recentRuns, now: evaluatedAt });
  if (!policy.allow) {
    logger.info('[trend] re-boost atlandı (cooldown/stop-loss)', { tenantId, policyReason: policy.reason, cooldownUntil: policy.cooldownUntil });
    await recordPolicySkip(prismaClient, tenantId, policy);
    return {
      skipped: true,
      reason: policy.reason,
      cooldownUntil: policy.cooldownUntil,
      suggestRollback: policy.suggestRollback || null,
    };
  }

  // Başarılı (VERIFIED) stratejileri BENZER, henüz boost edilmemiş sorgulara yay.
  if (Array.isArray(context.targetQueries) && context.targetQueries.length) {
    const verifiedRuns = recentRuns.filter((r) => r.status === 'VERIFIED');
    const historicalTargets = recentRuns
      .filter((run) => run.source !== 'ROLLBACK')
      .flatMap((run) => Array.isArray(run.targetQueries) ? run.targetQueries : []);
    const expand = expansionCandidates({
      verifiedRuns,
      trackedQueries,
      alreadyBoosted: [...context.targetQueries, ...historicalTargets],
    });
    if (expand.length) {
      context.expandedQueries = expand.map((e) => e.query);
      context.targetQueries = [...new Set([...context.targetQueries, ...context.expandedQueries])].slice(0, 8);
      context.strategistKeywords = mergeUnique(
        context.strategistKeywords || [],
        expand.flatMap((item) => item.strategistKeywords)
      );
      context.focusTopics = mergeUnique(
        context.focusTopics || [],
        expand.flatMap((item) => item.focusTopics)
      );
      context.expansionSources = expand.map((item) => ({
        query: item.query,
        basedOnQuery: item.basedOnQuery,
        fromRunId: item.fromRunId,
      }));
      logger.info('[trend] başarılı strateji benzer sorgulara genişletildi', { tenantId, added: context.expandedQueries });
    }
  }

  const originalKeywords = mergeUnique(context.strategistKeywords || []);
  const originalTopics = mergeUnique(context.focusTopics || []);
  context.strategistKeywords = withoutTerms(originalKeywords, policy.avoidKeywords);
  context.focusTopics = withoutTerms(originalTopics, policy.avoidFocusTopics);
  context.boostPolicy = {
    reason: policy.reason,
    evaluatedAt: evaluatedAt.toISOString(),
    matchedRunId: policy.matchedRunId || null,
    avoidedKeywords: originalKeywords.filter((item) => !context.strategistKeywords.includes(item)),
    avoidedFocusTopics: originalTopics.filter((item) => !context.focusTopics.includes(item)),
  };
  if (strategy) {
    await prismaClient.anomalyLog
      .create({
        data: {
          tenantId,
          severity: 'INFO',
          description:
            `AI stratejist: ${strategy.diagnosis} Aksiyon: ${context.strategistKeywords.join(', ') || 'etkisiz stratejiden farklı varyasyon'}. ${strategy.rationale}`.slice(0, 480),
        },
      })
      .catch(() => {});
  }
  await enqueueBoost({ tenantId, variation: true, source: 'AUTO_REBOOST', context });
  return strategy;
}

export async function detectAndAct(tenantId, { suppressReboost = false } = {}) {
  try {
    const metrics = await prisma.citationMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: 2,
    });
    if (metrics.length === 0) {
      return { tenantId, anomalies: [], note: 'metrik yok' };
    }

    const current = metrics[0];
    const previous = metrics[1] || null;
    const clientScore = current.score;

    // İçerik-boşluğu skoru (heartbeat onboarding/refresh ile günceller).
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { semanticSimilarityScore: true },
    });
    const contentSimilarity =
      typeof tenant?.semanticSimilarityScore === 'number' ? tenant.semanticSimilarityScore : null;

    const competitors = await prisma.competitor.findMany({
      where: { tenantId, status: 'SCANNED', baselineScore: { not: null } },
    });
    const competitorAvg = competitors.length
      ? competitors.reduce((a, c) => a + c.baselineScore, 0) / competitors.length
      : 0;

    const gapNow = Math.round((clientScore - competitorAvg) * 100) / 100;

    // Önceki açık (en son benchmark); ilk kez ise gapNow ile eşitle.
    const lastBench = await prisma.benchmarkingResult.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const gapPrev = lastBench ? lastBench.clientGap : gapNow;

    // Yeni benchmark kaydı.
    await prisma.benchmarkingResult.create({
      data: {
        tenantId,
        avgCompetitorScore: Math.round(competitorAvg * 100) / 100,
        clientGap: gapNow,
      },
    });

    const anomalies = [];

    // CRITICAL: açık >10 puan kötüleşti (rakip öne geçiyor) -> acil yeniden-boost.
    if (gapPrev - gapNow > GAP_WORSEN_THRESHOLD) {
      const topRival = competitors.slice().sort((a, b) => b.baselineScore - a.baselineScore)[0];
      const description =
        `Görünürlük açığı ${Math.round(gapPrev - gapNow)} puan kötüleşti` +
        `${topRival ? ` (rakip öne geçti: ${topRival.name})` : ''}.` +
        (suppressReboost
          ? ' Website içerik değişikliği Boost’u zaten kuyruğa alındı.'
          : ' Otonom yeniden-boost tetiklendi.');
      await prisma.anomalyLog.create({ data: { tenantId, severity: 'CRITICAL', description } });
      if (!suppressReboost) {
        await strategicReboost(tenantId, 'visibility-gap-widening', { competitorName: topRival?.name });
        logger.warn('[trend] CRITICAL — açık genişledi, AI-stratejik re-boost', { tenantId, gapPrev, gapNow });
      }
      anomalies.push('CRITICAL');
    }

    // WARNING: müşteri skoru ani düşüş.
    if (previous && previous.score - clientScore > SCORE_DROP_THRESHOLD) {
      const description = `Marka atıf skoru ${Math.round(previous.score - clientScore)} puan düştü (${previous.score} -> ${clientScore}).`;
      await prisma.anomalyLog.create({ data: { tenantId, severity: 'WARNING', description } });
      logger.warn('[trend] WARNING — skor düşüşü', { tenantId, prev: previous.score, now: clientScore });
      anomalies.push('WARNING');
    }

    // İÇERİK BOŞLUĞU: müşteri içeriği rakiplerle düşük örtüşüyorsa otonom içerik re-boost'u.
    // Aynı koşuda zaten CRITICAL re-boost tetiklendiyse tekrar boost ETME (gereksiz iş).
    if (contentSimilarity !== null && contentSimilarity < CONTENT_GAP_THRESHOLD) {
      const pct = Math.round(contentSimilarity * 100);
      const reboostNote = anomalies.includes('CRITICAL')
        ? ''
        : (suppressReboost
            ? ' Website içerik değişikliği Boost’u zaten kuyruğa alındı.'
            : ' Otonom içerik-boşluğu re-boost’u tetiklendi.');
      const description =
        `İçerik örtüşmesi düşük (%${pct}) — rakiplerle ortak konularda içerik boşluğu var.${reboostNote}`;
      await prisma.anomalyLog.create({ data: { tenantId, severity: 'WARNING', description } });
      if (!anomalies.includes('CRITICAL') && !suppressReboost) {
        await strategicReboost(tenantId, 'content-gap', { semanticSimilarityScore: contentSimilarity });
        logger.warn('[trend] CONTENT_GAP — içerik örtüşmesi düşük, AI-stratejik re-boost', {
          tenantId,
          contentSimilarity,
        });
      }
      anomalies.push('CONTENT_GAP');
    }

    return {
      tenantId,
      clientScore,
      competitorAvg: Math.round(competitorAvg * 100) / 100,
      gapNow,
      contentSimilarity,
      anomalies,
    };
  } catch (err) {
    logger.error('[trend] detectAndAct hata', { tenantId, error: err.message, stack: err.stack });
    return { tenantId, error: err.message };
  }
}

export default { detectAndAct };
