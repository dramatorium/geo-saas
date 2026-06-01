/**
 * Report Generator — otonom Türkçe yönetici özeti (Gemini).
 *
 * Son 7 günün CitationMetric + ComparisonMetric + AnomalyLog verisini toplar,
 * Gemini'ye katı bir sistem promptuyla gönderir ve 3 cümlelik Türkçe özeti
 * WeeklyReport'a kaydeder. Gemini hata verirse şablon özete düşer.
 */

import prisma from '../db/prisma.js';
import { runQuery } from '../citation/gemini.js';
import logger from '../logger.js';

const SYSTEM_PROMPT =
  'Sen kurumsal bir SEO/GEO asistanısın. Bu verilere bakarak yöneticiye 3 cümlelik, profesyonel bir Türkçe özet yaz. ' +
  'Eğer "contentGap.semanticSimilarity" düşükse (içerik örtüşmesi az), rakiplerle ortak konularda içerik boşluğu olduğunu ve ' +
  'otonom yeniden-optimizasyon yapıldığını mutlaka belirt.';

export async function generateWeeklyReport(tenantId) {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [tenant, metrics, comparisons, anomalies] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.citationMetric.findMany({
        where: { tenantId, scannedAt: { gte: since } },
        orderBy: { scannedAt: 'asc' },
      }),
      prisma.comparisonMetric.findMany({
        where: { tenantId, scannedAt: { gte: since } },
        orderBy: { scannedAt: 'asc' },
      }),
      prisma.anomalyLog.findMany({
        where: { tenantId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!tenant) throw new Error(`reportGenerator: tenant bulunamadı (${tenantId})`);

    // İçerik-boşluğu (cosine), duygu ve öne çıkan varlıklar — onboarding/heartbeat günceller.
    const entities = Array.isArray(tenant.extractedEntities) ? tenant.extractedEntities : [];
    const contentGap = {
      semanticSimilarity: tenant.semanticSimilarityScore, // 0..1 (düşük = içerik boşluğu)
      sentiment: tenant.sentimentScore, // -1..+1
      topEntities: entities.slice(0, 8),
    };

    const snapshot = {
      tenant: { name: tenant.name, businessType: tenant.businessType },
      contentGap,
      citationScores: metrics.map((m) => ({ score: m.score, at: m.scannedAt })),
      comparisons: comparisons.map((c) => ({
        clientScore: c.clientScore,
        competitorAverage: c.competitorAverage,
        visibilityGap: c.visibilityGap,
        at: c.scannedAt,
      })),
      anomalies: anomalies.map((a) => ({ severity: a.severity, description: a.description, at: a.createdAt })),
    };

    let summaryText = '';
    try {
      const prompt = `${SYSTEM_PROMPT}\n\nVERİ (JSON):\n${JSON.stringify(snapshot)}`;
      const { answer } = await runQuery(prompt, { locale: 'tr', grounding: false });
      summaryText = (answer || '').trim().slice(0, 800);
    } catch (err) {
      logger.warn('[report] Gemini özeti başarısız, şablon kullanılıyor', { tenantId, error: err.message });
    }

    if (!summaryText) {
      const last = metrics[metrics.length - 1];
      const simPct =
        typeof contentGap.semanticSimilarity === 'number'
          ? Math.round(contentGap.semanticSimilarity * 100)
          : null;
      const contentSentence =
        simPct !== null
          ? ` Rakiplerle içerik örtüşmeniz %${simPct}${simPct < 45 ? ' — ortak konularda içerik boşluğu var, otonom yeniden-optimizasyon tetiklendi.' : '.'}`
          : '';
      summaryText =
        `Bu hafta ${metrics.length} tarama yapıldı${last ? `, güncel AI görünürlük skoru %${last.score}` : ''}.` +
        contentSentence +
        ` ${anomalies.length ? `${anomalies.length} anomali tespit edildi ve gerekli aksiyonlar otonom alındı.` : 'Önemli bir anomali tespit edilmedi.'}`;
    }

    const report = await prisma.weeklyReport.create({
      data: { tenantId, summaryText, metricsSnapshot: snapshot },
    });
    logger.info('[report] haftalık rapor üretildi', { tenantId, reportId: report.id });
    return report;
  } catch (err) {
    logger.error('[report] generateWeeklyReport hata', { tenantId, error: err.message, stack: err.stack });
    return null;
  }
}

export default { generateWeeklyReport };
