/**
 * Comparison Processor — rakip karşılaştırmayı asenkron çalıştırır.
 * Tenant -> competitorEngine -> ComparisonMetric.
 */

import prisma from '../../db/prisma.js';
import { runComparison } from '../../analytics/competitorEngine.js';
import {
  consumeUsageReservation,
} from '../../billing/usageService.js';
import logger from '../../logger.js';

export async function processComparison(job) {
  const { tenantId } = job.data;
  if (!tenantId) throw new Error('comparison: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`comparison: tenant bulunamadı (${tenantId})`);

  const competitors =
    (Array.isArray(job.data.competitors) && job.data.competitors.length
      ? job.data.competitors
      : tenant.competitors) || [];

  const result = await runComparison({ clientUrl: tenant.url, competitors });

  await prisma.comparisonMetric.create({
    data: {
      tenantId,
      clientScore: result.clientScore,
      competitorAverage: result.competitorAverage,
      visibilityGap: result.visibilityGap,
      competitors: result.competitors,
    },
  });

  if (job.data.usageReservationId) {
    const consumed = await consumeUsageReservation(job.data.usageReservationId, { tenantId });
    if (!consumed.ok) {
      throw new Error(`comparison kullanım rezervasyonu tüketilemedi (${job.data.usageReservationId})`);
    }
  }

  logger.info(
    `[comparison] gap=${result.visibilityGap} (client ${result.clientScore} vs rakip ort. ${result.competitorAverage})`,
    { tenantId }
  );
  return { tenantId, visibilityGap: result.visibilityGap };
}

export default { processComparison };
