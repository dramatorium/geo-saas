/**
 * Tenant Controller — RESTful tenant işlemleri.
 *
 * Tenant oluşturma SENKRON DEĞİL: bir onboarding işi kuyruğa alınır; tenant
 * ve varlıklar worker tarafından asenkron üretilir.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { enqueueOnboarding, enqueueCitationScan, enqueueComparison } from '../services/queue/index.js';
import logger from '../services/logger.js';
import { releaseCreditReservation } from '../services/billing/creditService.js';

async function releaseRequestReservation(req, reason) {
  const reservationId = req.creditReservation?.id;
  if (!reservationId) return;
  await releaseCreditReservation(reservationId, reason);
}

/** POST /api/tenants  { url }  -> onboarding işini kuyruğa alır (202). */
export async function createTenant(req, res) {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!url) {
      throw new AppError('Field "url" is required and must be a non-empty string.', 400);
    }

    const job = await enqueueOnboarding({
      url,
      workspaceId: req.user?.workspaceId || null,
      creditReservationId: req.creditReservation?.id || null,
    });
    logger.info('[api] onboarding kuyruğa alındı', {
      url,
      jobId: job.id,
      workspaceId: req.user?.workspaceId,
      creditReservationId: req.creditReservation?.id || null,
    });

    res.status(202).json({
      error: false,
      message: 'Onboarding kuyruğa alındı. Tenant ve varlıklar asenkron oluşturulacak.',
      jobId: job.id,
      creditReservationId: req.creditReservation?.id || null,
      url,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:onboarding:${err.message}`);
    throw err;
  }
}

/** GET /api/tenants */
export async function listTenants(req, res) {
  // ADMIN tüm workspace'leri; CLIENT yalnız kendi workspace'ini görür.
  const where = req.user?.role === 'ADMIN'
    ? {}
    : { workspaceId: req.user?.workspaceId || '__none__' };
  const tenants = await prisma.tenant.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.status(200).json({ error: false, count: tenants.length, tenants });
}

/** GET /api/tenants/:id */
export async function getTenant(req, res) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: req.params.id },
    include: {
      assets: { select: { assetType: true, version: true, updatedAt: true } },
    },
  });
  if (!tenant) {
    throw new AppError('Tenant bulunamadı.', 404);
  }
  res.status(200).json({ error: false, tenant });
}

/** POST /api/tenants/:id/scan -> atıf taramasını kuyruğa alır (202). */
export async function triggerScan(req, res) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.id } });
    if (!tenant) {
      throw new AppError('Tenant bulunamadı.', 404);
    }

    const job = await enqueueCitationScan({
      tenantId: tenant.id,
      competitors: Array.isArray(req.body?.competitors) ? req.body.competitors : [],
      creditReservationId: req.creditReservation?.id || null,
    });
    res.status(202).json({
      error: false,
      message: 'Atıf taraması kuyruğa alındı.',
      jobId: job.id,
      creditReservationId: req.creditReservation?.id || null,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:citation-scan:${err.message}`);
    throw err;
  }
}

/** POST /api/tenants/:id/compare -> rakip karşılaştırmayı kuyruğa alır (202). */
export async function triggerComparison(req, res) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.id } });
    if (!tenant) {
      throw new AppError('Tenant bulunamadı.', 404);
    }

    let competitors = Array.isArray(req.body?.competitors)
      ? req.body.competitors.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
      : [];

    if (competitors.length) {
      // Verilen rakipleri tenant'a kalıcı yaz.
      await prisma.tenant.update({ where: { id: tenant.id }, data: { competitors } });
    } else {
      competitors = tenant.competitors;
    }

    const job = await enqueueComparison({
      tenantId: tenant.id,
      competitors,
      creditReservationId: req.creditReservation?.id || null,
    });
    res.status(202).json({
      error: false,
      message: 'Rakip karşılaştırma kuyruğa alındı.',
      jobId: job.id,
      creditReservationId: req.creditReservation?.id || null,
      competitors,
    });
  } catch (err) {
    await releaseRequestReservation(req, `enqueue-failed:comparison:${err.message}`);
    throw err;
  }
}

export default { createTenant, listTenants, getTenant, triggerScan, triggerComparison };
