import prisma from '../db/prisma.js';

function roundScore(value) {
  return Math.round(value * 100) / 100;
}

export function buildBenchmarkSnapshotData(tenantId, clientScore, competitors = []) {
  const scanned = competitors.filter(
    (competitor) => competitor?.status === 'SCANNED' && typeof competitor.baselineScore === 'number'
  );
  const avgCompetitorScore = scanned.length
    ? roundScore(scanned.reduce((sum, competitor) => sum + competitor.baselineScore, 0) / scanned.length)
    : 0;

  return {
    tenantId,
    avgCompetitorScore,
    clientGap: roundScore(clientScore - avgCompetitorScore),
  };
}

/**
 * Başarılı citation metriği ile o ana ait rakip benchmark'ını tek transaction'da
 * kaydeder. Böylece geçmiş, sayfa görüntülemelerinden değil gerçek ölçümlerden oluşur.
 */
export async function persistCitationMeasurement(metricData, db = prisma) {
  return db.$transaction(async (tx) => {
    const competitors = await tx.competitor.findMany({
      where: {
        tenantId: metricData.tenantId,
        status: 'SCANNED',
        baselineScore: { not: null },
      },
    });
    const benchmarkData = buildBenchmarkSnapshotData(
      metricData.tenantId,
      metricData.score,
      competitors
    );
    const metric = await tx.citationMetric.create({ data: metricData });
    const benchmark = await tx.benchmarkingResult.create({ data: benchmarkData });
    return { metric, benchmark };
  });
}

export default { buildBenchmarkSnapshotData, persistCitationMeasurement };
