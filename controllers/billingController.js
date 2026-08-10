/**
 * Subscription billing and plan usage status.
 */

import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
import { getPlanLimits, getPaketLimitleri, listBillingPackages } from '../config/plans.js';
import { AppError } from '../middleware/errorHandler.js';
import { getWorkspaceUsage } from '../services/billing/usageService.js';
import {
  createCheckout,
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
} from '../services/payments/paymentService.js';
import logger from '../services/logger.js';

function billingPackages() {
  return listBillingPackages().map((pkg) => ({
    ...pkg,
    limits: getPlanLimits(pkg.plan),
    limitler: getPaketLimitleri(pkg.plan, pkg.id),
    /* ⚠️ Kademeye DEĞİL pakete bak — üç paketin de kademesi PRO; kademeye
       bakan sürüm hepsini aynı iyzico planına eşliyordu (bkz. paymentService
       içindeki not). Referansı girilmemiş paket panelde "satın alınamaz"
       görünür, sessizce yanlış tutar çekmez. */
    /* ⚠️ İKİSİ DE dolu olmalı: yalnız giriş planı varsa müşteri indirimli
       abone olur ama 3. aydan sonra taşınacağı plan yoktur — abonelik
       EXPIRED olup ödeme kesilir. Eksikse paket "satın alınamaz" görünür. */
    available: Boolean(
      pkg.iyzicoGirisPlanRefEnv &&
        env[pkg.iyzicoGirisPlanRefEnv] &&
        pkg.iyzicoListePlanRefEnv &&
        env[pkg.iyzicoListePlanRefEnv],
    ),
  }));
}

function billingResultRedirect(status) {
  if (!env.BILLING_RESULT_URL) {
    return `${env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '')}/billing/result/${encodeURIComponent(status)}`;
  }
  try {
    const url = new URL(env.BILLING_RESULT_URL);
    url.searchParams.set('status', status);
    return url.toString();
  } catch {
    logger.warn('[billing] BILLING_RESULT_URL geçersiz, yerel sonuç sayfası gösterilecek');
    return null;
  }
}

function renderBillingResult(res, { status, title, message }) {
  const redirectUrl = billingResultRedirect(status);
  if (redirectUrl) return res.redirect(303, redirectUrl);
  return res.status(200).type('html').send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`);
}

export async function getStatus(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (req.user?.role === 'ADMIN' && !workspaceId) {
    return res.status(200).json({
      error: false,
      admin: true,
      unlimited: true,
      workspace: { id: null, name: 'Platform Admin', plan: 'ADMIN' },
      usage: null,
      recentUsage: [],
      recentReservations: [],
      recentPayments: [],
      packages: billingPackages(),
    });
  }
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      plan: true,
      billingSubscription: {
        select: {
          packageId: true,
          plan: true,
          status: true,
          startedAt: true,
          endAt: true,
          canceledAt: true,
        },
      },
    },
  });
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);

  const [usage, recentUsage, recentReservations, recentPayments] = await Promise.all([
    getWorkspaceUsage(workspaceId),
    prisma.usageEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.usageReservation.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.payment.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        packageId: true,
        amount: true,
        currency: true,
        status: true,
        planGranted: true,
        createdAt: true,
        paidAt: true,
      },
    }),
  ]);

  return res.status(200).json({
    error: false,
    workspace,
    usage,
    recentUsage,
    recentReservations,
    recentPayments,
    packages: billingPackages(),
  });
}

export async function checkout(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);
  const result = await createCheckout({
    workspaceId,
    userId: req.user.sub,
    packageId: req.body?.packageId,
    billingProfile: req.body?.billingProfile,
  });
  res.status(201).json({
    error: false,
    message: 'Abonelik ödemesi başlatıldı.',
    ...result,
  });
}

export async function iyzicoCallback(req, res) {
  try {
    const result = await processIyzicoCallback({ token: req.body?.token || req.query?.token });
    if (result.paymentStatus === 'ACTIVE') {
      return renderBillingResult(res, {
        status: 'success',
        title: 'Abonelik aktif',
        message: 'Plan haklarınız hesabınıza tanımlandı.',
      });
    }
    return renderBillingResult(res, {
      status: 'failure',
      title: 'Abonelik tamamlanamadı',
      message: 'Abonelik sonucu aktif görünmüyor.',
    });
  } catch (err) {
    logger.warn('[billing] abonelik callback doğrulanamadı', { statusCode: err.statusCode, error: err.message });
    return renderBillingResult(res, {
      status: 'pending',
      title: 'Abonelik doğrulanıyor',
      message: 'Başarılı abonelik bildirimi ulaştığında planınız otomatik etkinleşir.',
    });
  }
}

export async function subscriptionWebhook(req, res) {
  const result = await processIyzicoSubscriptionWebhook({
    payload: req.body || {},
    signature: req.get('x-iyz-signature-v3'),
  });
  res.status(200).json({
    error: false,
    message: result.provisioned ? 'Abonelik yenilemesi işlendi.' : 'Abonelik bildirimi işlendi.',
    provisioned: Boolean(result.provisioned),
    failed: Boolean(result.failed),
    idempotentReplay: Boolean(result.idempotentReplay),
    payment: result.payment,
  });
}

export default { getStatus, checkout, iyzicoCallback, subscriptionWebhook };
