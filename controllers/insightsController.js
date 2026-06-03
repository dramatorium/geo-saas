/**
 * Insights Controller — "Sales Genius".
 *
 * GET /api/v1/insights/:tenantId
 *   - Müşteri (CitationMetric) vs rakip (Competitor.baselineScore) skorlarını toplar.
 *   - BenchmarkingResult kaydı oluşturur.
 *   - Gemini ile Türkçe özet/öneri üretir (hata -> şablon fallback).
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { runQuery } from '../services/citation/gemini.js';
import logger from '../services/logger.js';
import { buildCitationCoaching } from '../services/insights/coaching.js';

export async function getInsights(req, res) {
  const { tenantId } = req.params;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { assets: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const [latestMetric, competitors] = await Promise.all([
    prisma.citationMetric.findFirst({ where: { tenantId }, orderBy: { scannedAt: 'desc' } }),
    prisma.competitor.findMany({ where: { tenantId } }),
  ]);

  const clientScore = latestMetric?.score ?? 0;
  const scanned = competitors.filter(
    (c) => c.status === 'SCANNED' && typeof c.baselineScore === 'number'
  );
  const avgCompetitorScore = scanned.length
    ? Math.round((scanned.reduce((a, c) => a + c.baselineScore, 0) / scanned.length) * 100) / 100
    : 0;
  const clientGap = Math.round((clientScore - avgCompetitorScore) * 100) / 100;

  // Benchmark sonucunu kalıcı kaydet.
  await prisma.benchmarkingResult.create({
    data: { tenantId, avgCompetitorScore, clientGap },
  });

  const topRival = scanned.slice().sort((a, b) => b.baselineScore - a.baselineScore)[0];
  const headline = topRival
    ? `Markanız AI yanıtlarının %${clientScore}'inde anılıyor; ${topRival.name} ise %${topRival.baselineScore}'inde.`
    : `Markanız AI yanıtlarının %${clientScore}'inde anılıyor. Henüz taranmış rakip yok.`;

  // Gemini Türkçe öneri (grounding kapalı; hata -> şablon).
  let recommendation;
  try {
    const prompt = [
      'Bir GEO (yapay zeka görünürlüğü) danışmanısın. Aşağıdaki durumu 2-3 cümlede Türkçe özetle ve SOMUT bir öneri ver.',
      `Müşteri AI yanıtlarında %${clientScore} anılıyor; rakip ortalaması %${avgCompetitorScore}.`,
      `Sektör: ${tenant.businessType}. Öneri schema.org verisi, llms.txt ve içerik güçlendirmeye odaklansın.`,
    ].join(' ');
    const { answer } = await runQuery(prompt, { locale: 'tr', grounding: false });
    recommendation = (answer || '').trim().slice(0, 600);
  } catch (err) {
    logger.warn('[insights] Gemini özeti başarısız, şablon kullanılıyor', { error: err.message });
    recommendation = '';
  }
  if (!recommendation) {
    recommendation = clientGap < 0
      ? `Rakipleriniz AI motorlarında daha baskın. ${tenant.businessType} için schema.org verilerinizi ve llms.txt içeriğinizi güçlendirmeniz alıntılanma oranınızı artıracaktır.`
      : 'AI görünürlüğünüz rakip ortalamasının üzerinde. Mevcut schema/llms.txt avantajınızı koruyun ve içerik tazeliğini sürdürün.';
  }

  const coaching = buildCitationCoaching({
    tenant,
    metric: latestMetric,
    competitors: scanned,
    clientScore,
    avgCompetitorScore,
    clientGap,
  });

  res.status(200).json({
    error: false,
    tenant: { id: tenant.id, name: tenant.name, businessType: tenant.businessType },
    clientScore,
    avgCompetitorScore,
    clientGap,
    competitors: scanned.map((c) => ({ name: c.name, url: c.url, score: c.baselineScore })),
    headline,
    recommendation,
    confidence: latestMetric?.selfMentions?.confidence || null,
    coaching,
  });
}

export default { getInsights };
