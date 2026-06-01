/**
 * Billing Controller — kredi/kullanım panosu.
 *
 *  GET  /api/v1/billing/status            -> kredi, plan, son 5 CreditLog
 *  POST /api/v1/billing/checkout          -> Iyzico checkout başlat
 *  POST /api/v1/billing/webhook           -> Iyzico imzalı ödeme bildirimi
 *  POST /api/v1/billing/add-test-credits  -> (geliştirici) Iyzico olmadan kredi ekle
 */

import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
import { listBillingPackages } from '../config/plans.js';
import { AppError } from '../middleware/errorHandler.js';
import { addCredits } from '../services/billing/creditService.js';
import { createCheckout, processIyzicoWebhook } from '../services/payments/paymentService.js';
import logger from '../services/logger.js';

export async function getStatus(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true, credits: true, plan: true },
  });
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);

  const recentTransactions = await prisma.creditLog.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  res.status(200).json({
    error: false,
    workspace,
    recentTransactions,
    packages: listBillingPackages(),
  });
}

/** POST /api/v1/billing/checkout { packageId } */
export async function checkout(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const result = await createCheckout({
    workspaceId,
    userId: req.user.sub,
    packageId: req.body?.packageId,
    ip: req.ip,
  });

  res.status(201).json({
    error: false,
    message: 'Ödeme başlatıldı.',
    payment: result.payment,
    package: result.package,
    checkoutToken: result.checkoutToken,
    checkoutUrl: result.checkoutUrl,
    checkoutFormContent: result.checkoutFormContent,
  });
}

/** POST /api/v1/billing/webhook — public, iyzico X-IYZ-SIGNATURE-V3 zorunlu. */
export async function webhook(req, res) {
  const result = await processIyzicoWebhook({
    payload: req.body || {},
    signature: req.get('x-iyz-signature-v3'),
  });

  res.status(200).json({
    error: false,
    message: result.provisioned
      ? 'Ödeme onaylandı ve haklar tanımlandı.'
      : 'Ödeme bildirimi alındı.',
    provisioned: Boolean(result.provisioned),
    idempotentReplay: Boolean(result.idempotentReplay),
    payment: result.payment,
  });
}

/**
 * Geliştirici-amaçlı kredi ekleme. ENABLE_TEST_CREDITS=true gerektirir;
 * üretimde kapalı tutulur (gerçek ödeme Iyzico ile yapılır).
 */
export async function addTestCredits(req, res) {
  if (env.ENABLE_TEST_CREDITS !== 'true') {
    throw new AppError('Bu uç nokta devre dışı.', 403);
  }
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const amount = Number.isInteger(req.body?.amount) && req.body.amount > 0 ? req.body.amount : 100;
  const ws = await addCredits(workspaceId, amount, 'test-credit');
  logger.info('[billing] test kredisi eklendi', { workspaceId, amount });

  res.status(200).json({ error: false, added: amount, credits: ws?.credits });
}

export default { getStatus, checkout, webhook, addTestCredits };
