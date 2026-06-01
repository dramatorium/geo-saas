/**
 * Credit Service — yüksek hassasiyetli kredi metering.
 *
 * Tüm harcama/ekleme işlemleri Prisma TRANSACTION içinde yapılır; harcama
 * koşullu (atomic) decrement ile çift-harcamayı ve negatif bakiyeyi önler.
 * Her işlem CreditLog'a yazılır (audit).
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

export const CREDIT_COSTS = {
  ONBOARDING: 5, // yeni GEO hedefi
  SCAN: 1, // atıf taraması (otonom/manuel)
  COMPARISON: 2, // rakip karşılaştırma
};

/**
 * Workspace'ten kredi düşer (yeterliyse). Çift-harcamaya karşı atomic.
 * @returns {Promise<boolean>} başarılıysa true
 */
export async function deductCredits(workspaceId, amount, reason) {
  if (!workspaceId || !Number.isInteger(amount) || amount <= 0) return false;
  try {
    return await prisma.$transaction(async (tx) => {
      // Yalnız yeterli kredi varsa düş (koşullu updateMany -> atomic).
      const res = await tx.workspace.updateMany({
        where: { id: workspaceId, credits: { gte: amount } },
        data: { credits: { decrement: amount } },
      });
      if (res.count === 0) {
        logger.warn('[credit] yetersiz kredi, düşülemedi', { workspaceId, amount, reason });
        return false;
      }
      await tx.creditLog.create({ data: { workspaceId, amount: -amount, reason } });
      logger.info('[credit] düşüldü', { workspaceId, amount, reason });
      return true;
    });
  } catch (err) {
    logger.error('[credit] deduct hata', { workspaceId, amount, reason, error: err.message });
    return false;
  }
}

/** Workspace'e kredi ekler + CreditLog. */
export async function addCredits(workspaceId, amount, reason) {
  if (!workspaceId || !Number.isInteger(amount) || amount <= 0) return null;
  return prisma.$transaction(async (tx) => {
    const ws = await tx.workspace.update({
      where: { id: workspaceId },
      data: { credits: { increment: amount } },
    });
    await tx.creditLog.create({ data: { workspaceId, amount, reason } });
    return ws;
  });
}

export default { CREDIT_COSTS, deductCredits, addCredits };
