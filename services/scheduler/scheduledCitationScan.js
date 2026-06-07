/**
 * Zamanlanmış citation taramalarını kredi rezervasyonuyla güvenli biçimde
 * kuyruğa alır. Kredi yoksa sağlayıcı çağrısı oluşturacak iş hiç enqueue edilmez.
 */

import {
  CREDIT_COSTS,
  releaseCreditReservation,
  reserveCredits,
} from '../billing/creditService.js';
import logger from '../logger.js';

export async function enqueueScheduledCitationScan({
  tenantId,
  workspaceId,
  competitorId = null,
  enqueueScan,
} = {}) {
  if (!tenantId || typeof enqueueScan !== 'function') {
    throw new Error('scheduled citation scan: tenantId ve enqueueScan gerekli');
  }
  if (!workspaceId) {
    logger.warn('[agent] zamanlanmış tarama atlandı: workspace yok', { tenantId, competitorId });
    return null;
  }

  const target = competitorId ? `competitor:${competitorId}` : 'tenant';
  const reservation = await reserveCredits({
    workspaceId,
    tenantId,
    amount: CREDIT_COSTS.SCAN,
    operation: 'SCHEDULED_CITATION_SCAN',
    reason: `weekly-citation-scan:${tenantId}:${target}`,
  });
  if (!reservation) {
    logger.warn('[agent] zamanlanmış tarama atlandı: yetersiz kredi', {
      tenantId,
      workspaceId,
      competitorId,
      requiredCredits: CREDIT_COSTS.SCAN,
    });
    return null;
  }

  try {
    return await enqueueScan({
      tenantId,
      workspaceId,
      competitorId,
      scheduled: true,
      creditReservationId: reservation.id,
    });
  } catch (err) {
    await releaseCreditReservation(reservation.id, `enqueue-failed:scheduled-citation:${err.message}`);
    throw err;
  }
}

export default { enqueueScheduledCitationScan };
