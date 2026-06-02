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

function cleanReason(reason) {
  const value = typeof reason === 'string' ? reason.trim() : '';
  return value.slice(0, 300) || 'credit-reservation';
}

function cleanOperation(operation) {
  const value = typeof operation === 'string' ? operation.trim() : '';
  return value.slice(0, 80) || 'UNKNOWN';
}

function publicReservation(reservation) {
  if (!reservation) return null;
  return {
    id: reservation.id,
    workspaceId: reservation.workspaceId,
    tenantId: reservation.tenantId,
    jobTrackerId: reservation.jobTrackerId,
    queueJobId: reservation.queueJobId,
    operation: reservation.operation,
    amount: reservation.amount,
    reason: reservation.reason,
    status: reservation.status,
    createdAt: reservation.createdAt,
    consumedAt: reservation.consumedAt,
    releasedAt: reservation.releasedAt,
    releaseReason: reservation.releaseReason,
  };
}

/**
 * Kuyruğa alınacak pahalı iş için krediyi hemen rezerve eder.
 * Başarılıysa Workspace.credits aynı transaction içinde düşer ve CreditLog yazılır.
 * @returns {Promise<object|null>} yetersiz kredi varsa null
 */
export async function reserveCredits({ workspaceId, amount, operation, reason, tenantId = null } = {}) {
  if (!workspaceId || !Number.isInteger(amount) || amount <= 0) return null;
  return prisma.$transaction(async (tx) => {
    const charged = await tx.workspace.updateMany({
      where: { id: workspaceId, credits: { gte: amount } },
      data: { credits: { decrement: amount } },
    });
    if (charged.count !== 1) {
      logger.warn('[credit] rezervasyon başarısız: yetersiz kredi', {
        workspaceId,
        amount,
        operation,
        reason,
      });
      return null;
    }

    const safeReason = cleanReason(reason);
    const reservation = await tx.creditReservation.create({
      data: {
        workspaceId,
        tenantId,
        amount,
        operation: cleanOperation(operation),
        reason: safeReason,
      },
    });
    await tx.creditLog.create({
      data: {
        workspaceId,
        amount: -amount,
        reason: `reserve:${safeReason}`,
      },
    });
    logger.info('[credit] rezerve edildi', {
      workspaceId,
      reservationId: reservation.id,
      amount,
      operation: reservation.operation,
    });
    return publicReservation(reservation);
  });
}

/** Rezervasyonu BullMQ tracker/job kimliğiyle ilişkilendirir. */
export async function attachCreditReservation(reservationId, data = {}) {
  if (!reservationId) return null;
  const update = {};
  if (typeof data.jobTrackerId === 'string' && data.jobTrackerId) update.jobTrackerId = data.jobTrackerId;
  if (data.queueJobId !== undefined && data.queueJobId !== null) update.queueJobId = String(data.queueJobId);
  if (typeof data.tenantId === 'string' && data.tenantId) update.tenantId = data.tenantId;
  if (!Object.keys(update).length) return null;

  try {
    const reservation = await prisma.creditReservation.update({
      where: { id: reservationId },
      data: update,
    });
    return publicReservation(reservation);
  } catch (err) {
    logger.warn('[credit] rezervasyon job ile ilişkilendirilemedi', {
      reservationId,
      error: err.message,
    });
    return null;
  }
}

/**
 * Başarılı iş sonunda rezervasyonu tüketir. Bakiye tekrar değişmez; kredi enqueue
 * anında zaten düşülmüştür. Aynı çağrı tekrar edilirse idempotent true döner.
 */
export async function consumeCreditReservation(reservationId, details = {}) {
  if (!reservationId) return { ok: true, skipped: true };
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.creditReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'RELEASED') {
      return { ok: false, reservation: publicReservation(reservation), released: true };
    }

    const data = { status: 'CONSUMED', consumedAt: new Date() };
    if (typeof details.tenantId === 'string' && details.tenantId) data.tenantId = details.tenantId;
    const updated = await tx.creditReservation.update({
      where: { id: reservationId },
      data,
    });
    logger.info('[credit] rezervasyon tüketildi', {
      reservationId,
      workspaceId: updated.workspaceId,
      amount: updated.amount,
      operation: updated.operation,
    });
    return { ok: true, reservation: publicReservation(updated), idempotentReplay: false };
  });
}

/**
 * Başarısız veya kuyruğa alınamayan işte rezervasyonu iade eder.
 * Aynı çağrı tekrar edilirse çift iade yapmaz.
 */
export async function releaseCreditReservation(reservationId, releaseReason = 'job-failed') {
  if (!reservationId) return { ok: true, skipped: true };
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.creditReservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false, missing: true };
    if (reservation.status === 'RELEASED') {
      return { ok: true, reservation: publicReservation(reservation), idempotentReplay: true };
    }
    if (reservation.status === 'CONSUMED') {
      return { ok: true, reservation: publicReservation(reservation), alreadyConsumed: true };
    }

    const safeReason = cleanReason(releaseReason);
    const updated = await tx.creditReservation.update({
      where: { id: reservationId },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        releaseReason: safeReason,
      },
    });
    await tx.workspace.update({
      where: { id: reservation.workspaceId },
      data: { credits: { increment: reservation.amount } },
    });
    await tx.creditLog.create({
      data: {
        workspaceId: reservation.workspaceId,
        amount: reservation.amount,
        reason: `release:${safeReason}:${reservation.id}`,
      },
    });
    logger.warn('[credit] rezervasyon iade edildi', {
      reservationId,
      workspaceId: reservation.workspaceId,
      amount: reservation.amount,
      releaseReason: safeReason,
    });
    return { ok: true, reservation: publicReservation(updated), idempotentReplay: false };
  });
}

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

export default {
  CREDIT_COSTS,
  reserveCredits,
  attachCreditReservation,
  consumeCreditReservation,
  releaseCreditReservation,
  deductCredits,
  addCredits,
};
