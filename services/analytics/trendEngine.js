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
import { decideStrategy } from './aiStrategist.js';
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
async function strategicReboost(tenantId, reason, extra = {}) {
  let strategy = null;
  try {
    strategy = await decideStrategy(tenantId);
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
    await prisma.anomalyLog
      .create({
        data: {
          tenantId,
          severity: 'INFO',
          description:
            `🤖 AI stratejist: ${strategy.diagnosis} Aksiyon: ${strategy.suggestedKeywords.join(', ')}. ${strategy.rationale}`.slice(0, 480),
        },
      })
      .catch(() => {});
  }
  await enqueueAssetGeneration({ tenantId, variation: true, source: 'AUTO_REBOOST', context });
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
    // Aynı koşuda zaten CRITICAL re-boost tetiklendiyse tekrar boost ETME (kredi israfı).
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
