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

const TIMELINE_SCAN_LIMIT = 90;
const TIMELINE_POINT_LIMIT = 12;

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function roundScore(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.round(value * 100) / 100;
}

function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function weekStartIso(value) {
  const date = toDate(value);
  if (!date) return null;
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const dayOffset = (start.getUTCDay() + 6) % 7; // Monday-first week.
  start.setUTCDate(start.getUTCDate() - dayOffset);
  return start.toISOString();
}

function weekLabel(value) {
  const date = toDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short' }).format(date);
}

function scoreAt(points, at, fallback) {
  const date = toDate(at);
  if (!date || !points.length) return fallback;

  let latest = null;
  for (const point of points) {
    if (point.at <= date) latest = point;
    else break;
  }

  return latest?.score ?? points[0]?.score ?? fallback;
}

function normalizeQueryStats(metric) {
  const byQuery = new Map();

  for (const run of asArray(metric?.selfMentions?.runs)) {
    const query = String(run?.query || '').replace(/\s+/g, ' ').trim();
    if (!query) continue;

    const current = byQuery.get(query) || {
      query,
      totalRuns: 0,
      mentioned: 0,
      cited: 0,
    };

    current.totalRuns += 1;
    if (run?.mentioned) current.mentioned += 1;
    if (run?.cited) current.cited += 1;
    byQuery.set(query, current);
  }

  return [...byQuery.values()].map((item) => ({
    ...item,
    score: item.totalRuns ? Math.round((item.mentioned / item.totalRuns) * 100) : 0,
    citationScore: item.totalRuns ? Math.round((item.cited / item.totalRuns) * 100) : 0,
  }));
}

function buildQueryChanges(metrics) {
  const latest = metrics[0] || null;
  const previous = metrics.slice(1).find((metric) => normalizeQueryStats(metric).length) || null;
  const latestStats = new Map(normalizeQueryStats(latest).map((item) => [item.query, item]));
  const previousStats = new Map(normalizeQueryStats(previous).map((item) => [item.query, item]));

  const queries = new Set([...latestStats.keys(), ...previousStats.keys()]);
  return [...queries]
    .map((query) => {
      const current = latestStats.get(query) || null;
      const previousItem = previousStats.get(query) || null;
      const currentScore = current?.score ?? 0;
      const previousScore = previousItem ? previousItem.score : null;
      const delta = previousScore === null ? currentScore : currentScore - previousScore;
      const direction = previousScore === null
        ? 'new'
        : delta > 0
          ? 'up'
          : delta < 0
            ? 'down'
            : 'flat';

      return {
        query,
        currentScore,
        previousScore,
        delta,
        direction,
        currentRuns: current?.totalRuns ?? 0,
        previousRuns: previousItem?.totalRuns ?? 0,
      };
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.currentRuns - a.currentRuns)
    .slice(0, 8);
}

function deltaText(delta, subject) {
  const abs = Math.abs(Math.round(delta));
  if (abs === 0) return `${subject} bu hafta sabit kaldı.`;
  return `${subject} ${abs} puan ${delta > 0 ? 'arttı' : 'düştü'}.`;
}

function buildWeeklySummary(weeks, queryChanges) {
  if (!weeks.length) {
    return {
      title: 'Bu hafta ne değişti?',
      bullets: ['Henüz görünürlük taraması yok. İlk taramadan sonra haftalık değişim burada görünecek.'],
      scoreDelta: null,
      competitorDelta: null,
    };
  }

  const current = weeks[weeks.length - 1];
  const previous = weeks.length > 1 ? weeks[weeks.length - 2] : null;

  if (!previous) {
    return {
      title: 'Bu hafta ne değişti?',
      bullets: [
        `İlk ölçümde görünürlük %${Math.round(current.clientScore)} seviyesinde.`,
        `Rakip ortalaması %${Math.round(current.avgCompetitorScore)} olarak izleniyor.`,
        'İkinci haftalık ölçüm geldiğinde yükselen ve düşen sorgular karşılaştırılacak.',
      ],
      scoreDelta: null,
      competitorDelta: null,
    };
  }

  const scoreDelta = roundScore(current.clientScore - previous.clientScore);
  const competitorDelta = roundScore(current.avgCompetitorScore - previous.avgCompetitorScore);
  const rising = queryChanges
    .filter((item) => item.direction === 'up' || item.direction === 'new')
    .sort((a, b) => b.delta - a.delta)[0];
  const falling = queryChanges
    .filter((item) => item.direction === 'down')
    .sort((a, b) => a.delta - b.delta)[0];

  const bullets = [
    `${deltaText(scoreDelta, 'AI görünürlük')} (%${Math.round(previous.clientScore)} -> %${Math.round(current.clientScore)})`,
    `${deltaText(competitorDelta, 'Rakip ortalaması')} (%${Math.round(previous.avgCompetitorScore)} -> %${Math.round(current.avgCompetitorScore)})`,
  ];

  if (rising && rising.delta > 0) {
    bullets.push(`En güçlü yükseliş: "${rising.query}" sorgusu +${Math.round(rising.delta)} puan.`);
  }
  if (falling && falling.delta < 0) {
    bullets.push(`En belirgin düşüş: "${falling.query}" sorgusu ${Math.round(falling.delta)} puan.`);
  }
  if (!rising && !falling) {
    bullets.push('Sorgu bazında anlamlı değişim yok.');
  }

  return {
    title: 'Bu hafta ne değişti?',
    bullets,
    scoreDelta,
    competitorDelta,
  };
}

function buildVisibilityTimeline(metrics, benchmarks, comparisons, fallbackCompetitorScore) {
  const sortedMetrics = metrics
    .filter((metric) => toDate(metric.scannedAt))
    .sort((a, b) => toDate(a.scannedAt) - toDate(b.scannedAt));

  const competitorPoints = [
    ...benchmarks.map((item) => ({ at: toDate(item.createdAt), score: roundScore(item.avgCompetitorScore) })),
    ...comparisons.map((item) => ({ at: toDate(item.scannedAt), score: roundScore(item.competitorAverage) })),
  ]
    .filter((point) => point.at && typeof point.score === 'number')
    .sort((a, b) => a.at - b.at);

  const byWeek = new Map();
  for (const metric of sortedMetrics) {
    const weekStart = weekStartIso(metric.scannedAt);
    if (!weekStart) continue;
    byWeek.set(weekStart, metric);
  }

  const weeks = [...byWeek.entries()]
    .sort((a, b) => new Date(a[0]) - new Date(b[0]))
    .slice(-TIMELINE_POINT_LIMIT)
    .map(([weekStart, metric]) => {
      const clientScore = roundScore(metric.score);
      const avgCompetitorScore = roundScore(scoreAt(competitorPoints, metric.scannedAt, fallbackCompetitorScore));
      return {
        weekStart,
        label: weekLabel(weekStart),
        scannedAt: metric.scannedAt,
        clientScore,
        avgCompetitorScore,
        clientGap: roundScore(clientScore - avgCompetitorScore),
      };
    });

  const queryChanges = buildQueryChanges(metrics);
  return {
    weeks,
    queryChanges,
    weeklySummary: buildWeeklySummary(weeks, queryChanges),
  };
}

export async function getInsights(req, res) {
  const { tenantId } = req.params;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { assets: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const [metrics, competitors, benchmarkHistory, comparisonHistory] = await Promise.all([
    prisma.citationMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
    prisma.competitor.findMany({ where: { tenantId } }),
    prisma.benchmarkingResult.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
    prisma.comparisonMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
  ]);

  const latestMetric = metrics[0] || null;
  const clientScore = latestMetric?.score ?? 0;
  const scanned = competitors.filter(
    (c) => c.status === 'SCANNED' && typeof c.baselineScore === 'number'
  );
  const avgCompetitorScore = scanned.length
    ? Math.round((scanned.reduce((a, c) => a + c.baselineScore, 0) / scanned.length) * 100) / 100
    : 0;
  const clientGap = Math.round((clientScore - avgCompetitorScore) * 100) / 100;

  // Benchmark sonucunu kalıcı kaydet.
  const currentBenchmark = await prisma.benchmarkingResult.create({
    data: { tenantId, avgCompetitorScore, clientGap },
  });

  const timeline = buildVisibilityTimeline(
    metrics,
    [currentBenchmark, ...benchmarkHistory],
    comparisonHistory,
    avgCompetitorScore
  );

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
    timeline,
  });
}

export default { getInsights };
