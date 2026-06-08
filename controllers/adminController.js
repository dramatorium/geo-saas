/**
 * Production admin controller.
 *
 * Global ADMIN-only operational view: workspaces, users, tenants, credits,
 * plans, failed jobs/scans, and payment monitoring.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import logger from '../services/logger.js';
import { completeMetrics, latestCompleteMetric } from '../services/citation/measurement.js';
import { listDLQJobs, replayDLQJob, discardDLQJob } from '../services/queue/dlq.js';

const PLANS = new Set(['FREE', 'PRO', 'AGENCY']);
const MAX_CREDIT_ADJUSTMENT = 1_000_000;

function toInt(value) {
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

function cleanReason(value) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, 240) || 'admin-adjustment';
}

function cleanSearch(value) {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

function pageLimit(value, fallback = 60, max = 200) {
  const n = toInt(value);
  if (!n || n < 1) return fallback;
  return Math.min(n, max);
}

function decimalToNumber(value) {
  return typeof value?.toNumber === 'function' ? value.toNumber() : Number(value || 0);
}

function paymentView(payment) {
  return {
    ...payment,
    amount: decimalToNumber(payment.amount),
  };
}

export async function getAdminOverview(req, res) {
  const q = cleanSearch(req.query?.q);
  const limit = pageLimit(req.query?.limit);
  const tenantWhere = q
    ? {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { url: { contains: q, mode: 'insensitive' } },
          { sector: { contains: q, mode: 'insensitive' } },
          { city: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};
  const workspaceWhere = q ? { name: { contains: q, mode: 'insensitive' } } : {};
  const userWhere = q ? { email: { contains: q, mode: 'insensitive' } } : {};

  const [
    workspaceCount,
    userCount,
    tenantCount,
    failedJobCount,
    failedPaymentCount,
    workspaces,
    users,
    tenants,
    jobs,
    payments,
    recentScans,
    recentCreditLogs,
  ] = await Promise.all([
    prisma.workspace.count(),
    prisma.user.count(),
    prisma.tenant.count(),
    prisma.jobQueueTracker.count({ where: { status: { in: ['FAILED', 'PAUSED'] } } }),
    prisma.payment.count({ where: { status: { in: ['FAILED', 'PENDING'] } } }),
    prisma.workspace.findMany({
      where: workspaceWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        _count: { select: { users: true, tenants: true, payments: true, creditReservations: true } },
      },
    }),
    prisma.user.findMany({
      where: userWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        email: true,
        role: true,
        workspaceId: true,
        emailVerifiedAt: true,
        createdAt: true,
        workspace: { select: { name: true, plan: true, credits: true } },
      },
    }),
    prisma.tenant.findMany({
      where: tenantWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        name: true,
        url: true,
        businessType: true,
        sector: true,
        city: true,
        isActive: true,
        workspaceId: true,
        createdAt: true,
        workspace: { select: { name: true, plan: true, credits: true } },
        metrics: {
          orderBy: { scannedAt: 'desc' },
          take: 20,
          select: { score: true, scannedAt: true, selfMentions: true },
        },
      },
    }),
    prisma.jobQueueTracker.findMany({
      where: { status: { in: ['FAILED', 'PAUSED'] } },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: {
        tenant: { select: { name: true, url: true } },
        workspace: { select: { name: true, plan: true, credits: true } },
      },
    }),
    prisma.payment.findMany({
      where: { status: { in: ['FAILED', 'PENDING'] } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        workspaceId: true,
        provider: true,
        providerRef: true,
        packageId: true,
        amount: true,
        currency: true,
        status: true,
        creditsGranted: true,
        planGranted: true,
        createdAt: true,
        paidAt: true,
        workspace: { select: { name: true, plan: true, credits: true } },
      },
    }),
    prisma.citationMetric.findMany({
      orderBy: { scannedAt: 'desc' },
      take: Math.max(limit * 5, 100),
      select: {
        id: true,
        tenantId: true,
        score: true,
        scannedAt: true,
        selfMentions: true,
        tenant: {
          select: {
            id: true,
            name: true,
            url: true,
            workspace: { select: { name: true, plan: true, credits: true } },
          },
        },
      },
    }),
    prisma.creditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { workspace: { select: { name: true, plan: true, credits: true } } },
    }),
  ]);

  const totalCredits = workspaces.reduce((sum, workspace) => sum + workspace.credits, 0);

  res.status(200).json({
    error: false,
    stats: {
      workspaces: workspaceCount,
      users: userCount,
      tenants: tenantCount,
      failedJobs: failedJobCount,
      attentionPayments: failedPaymentCount,
      listedCredits: totalCredits,
    },
    workspaces,
    users,
    tenants: tenants.map((tenant) => ({
      ...tenant,
      latestMetric: latestCompleteMetric(tenant.metrics),
      metrics: undefined,
    })),
    jobs,
    payments: payments.map(paymentView),
    recentScans: completeMetrics(recentScans)
      .slice(0, limit)
      .map(({ selfMentions, ...scan }) => scan),
    recentCreditLogs,
  });
}

export async function adjustWorkspaceCredits(req, res) {
  const { workspaceId } = req.params;
  const amount = toInt(req.body?.amount);
  if (!amount || amount === 0 || Math.abs(amount) > MAX_CREDIT_ADJUSTMENT) {
    throw new AppError('Geçerli bir kredi miktarı gerekli.', 400);
  }

  const reason = `admin:${cleanReason(req.body?.reason)}`;
  const workspace = await prisma.$transaction(async (tx) => {
    const where = amount < 0
      ? { id: workspaceId, credits: { gte: Math.abs(amount) } }
      : { id: workspaceId };
    const updated = await tx.workspace.updateMany({
      where,
      data: { credits: { increment: amount } },
    });
    if (updated.count !== 1) {
      throw new AppError(
        amount < 0 ? 'Workspace bulunamadı veya kredi bakiyesi yetersiz.' : 'Workspace bulunamadı.',
        amount < 0 ? 400 : 404
      );
    }

    await tx.creditLog.create({ data: { workspaceId, amount, reason } });
    return tx.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, name: true, credits: true, plan: true },
    });
  });

  logger.info('[admin] kredi ayarlandı', {
    adminId: req.user?.sub,
    workspaceId,
    amount,
    reason,
  });

  res.status(200).json({ error: false, workspace });
}

export async function updateWorkspacePlan(req, res) {
  const { workspaceId } = req.params;
  const plan = String(req.body?.plan || '').toUpperCase();
  if (!PLANS.has(plan)) throw new AppError('Geçerli plan gerekli: FREE, PRO veya AGENCY.', 400);

  const workspace = await prisma.workspace.update({
    where: { id: workspaceId },
    data: { plan },
    select: { id: true, name: true, credits: true, plan: true },
  });

  logger.info('[admin] plan değiştirildi', {
    adminId: req.user?.sub,
    workspaceId,
    plan,
  });

  res.status(200).json({ error: false, workspace });
}

/** GET /api/admin/dlq — park edilmiş (dead-letter) işleri listeler. */
export async function getDLQJobs(req, res) {
  const limit = pageLimit(req.query?.limit, 100, 500);
  const jobs = await listDLQJobs({ limit });
  res.status(200).json({ error: false, jobs, count: jobs.length });
}

/** POST /api/admin/dlq/:jobId/replay — işi origin kuyruğuna yeniden ekler. */
export async function replayDLQ(req, res) {
  const jobId = String(req.params.jobId || '').trim();
  if (!jobId) throw new AppError('jobId gerekli.', 400);
  try {
    const result = await replayDLQJob(jobId);
    logger.info('[admin] DLQ replay', { adminId: req.user?.sub, ...result });
    res.status(200).json({ error: false, ...result });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(err.message, Number.isInteger(err.statusCode) ? err.statusCode : 400);
  }
}

/** DELETE /api/admin/dlq/:jobId — işi replay yapmadan atar. */
export async function discardDLQ(req, res) {
  const jobId = String(req.params.jobId || '').trim();
  if (!jobId) throw new AppError('jobId gerekli.', 400);
  try {
    const result = await discardDLQJob(jobId);
    logger.info('[admin] DLQ discard', { adminId: req.user?.sub, ...result });
    res.status(200).json({ error: false, ...result });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(err.message, Number.isInteger(err.statusCode) ? err.statusCode : 400);
  }
}

export default {
  getAdminOverview,
  adjustWorkspaceCredits,
  updateWorkspacePlan,
  getDLQJobs,
  replayDLQ,
  discardDLQ,
};
