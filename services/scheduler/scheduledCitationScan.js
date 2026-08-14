/**
 * Zamanlanmış citation taramalarını plan kullanım rezervasyonuyla güvenli biçimde
 * kuyruğa alır. Plan izin vermiyorsa sağlayıcı çağrısı oluşturacak iş enqueue edilmez.
 */

import {
  USAGE_OPERATIONS,
  releaseUsageReservation,
  reserveUsage,
} from '../billing/usageService.js';
import logger from '../logger.js';

export async function enqueueScheduledCitationScan({
  tenantId,
  workspaceId,
  competitorId = null,
  enqueueScan,
  // Rezervasyon gerekçesinin ön eki. Günlük nöbet 'daily-citation-scan' geçiyor;
  // varsayılan haftalık kalıyor ki kullanım kaydında hangi nöbetin harcadığı okunsun.
  reasonPrefix = 'weekly-citation-scan',
} = {}) {
  if (!tenantId || typeof enqueueScan !== 'function') {
    throw new Error('scheduled citation scan: tenantId ve enqueueScan gerekli');
  }
  if (!workspaceId) {
    logger.warn('[agent] zamanlanmış tarama atlandı: workspace yok', { tenantId, competitorId });
    return null;
  }

  const target = competitorId ? `competitor:${competitorId}` : 'tenant';
  const reservation = await reserveUsage({
    workspaceId,
    tenantId,
    operation: USAGE_OPERATIONS.SCHEDULED_SCAN,
    reason: `${reasonPrefix}:${tenantId}:${target}`,
  });
  if (!reservation) {
    logger.warn('[agent] zamanlanmış tarama atlandı: plan izin vermiyor', {
      tenantId,
      workspaceId,
      competitorId,
    });
    return null;
  }

  try {
    return await enqueueScan({
      tenantId,
      workspaceId,
      competitorId,
      scheduled: true,
      usageReservationId: reservation.id,
    });
  } catch (err) {
    await releaseUsageReservation(reservation.id, `enqueue-failed:scheduled-citation:${err.message}`);
    throw err;
  }
}

export default { enqueueScheduledCitationScan };
