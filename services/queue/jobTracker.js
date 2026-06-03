/**
 * JobQueueTracker yardımcıları — BullMQ işlerinin yaşam döngüsünü DB'de izler.
 * (PENDING -> ACTIVE -> COMPLETED | FAILED)
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/**
 * Yeni bir izleyici kaydı (PENDING) oluşturur, id döndürür.
 * @param {'ONBOARDING'|'CITATION_SCAN'|'ASSET_GEN'|'COMPARISON'} jobType
 * @param {string|null} tenantId
 * @param {{workspaceId?:string|null, context?:string|null}} [options]
 * @returns {Promise<string|null>}
 */
export async function createTracker(jobType, tenantId = null, options = {}) {
  try {
    const tracker = await prisma.jobQueueTracker.create({
      data: {
        jobType,
        tenantId,
        workspaceId: options.workspaceId || null,
        context: options.context || null,
        status: 'PENDING',
      },
    });
    return tracker.id;
  } catch (err) {
    logger.error('JobQueueTracker oluşturulamadı', { jobType, tenantId, error: err.message });
    return null;
  }
}

/**
 * İzleyici durumunu günceller (ek alanlar: tenantId, errorLog).
 * @param {string|null} trackerId
 * @param {'PENDING'|'ACTIVE'|'COMPLETED'|'FAILED'} status
 * @param {object} [extra]
 */
export async function setTrackerStatus(trackerId, status, extra = {}) {
  if (!trackerId) return;
  try {
    await prisma.jobQueueTracker.update({
      where: { id: trackerId },
      data: { status, ...extra },
    });
  } catch (err) {
    logger.error('JobQueueTracker güncellenemedi', { trackerId, status, error: err.message });
  }
}

export default { createTracker, setTrackerStatus };
