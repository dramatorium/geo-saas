/**
 * Billing Controller — kredi/kullanım panosu.
 *
 *  GET  /api/v1/billing/status            -> kredi, plan, son 5 CreditLog
 *  POST /api/v1/billing/checkout          -> Iyzico checkout başlat
 *  POST /api/v1/billing/iyzico/callback   -> Iyzico browser callback + retrieve
 *  POST /api/v1/billing/webhook           -> Iyzico imzalı ödeme bildirimi
 *  POST /api/v1/billing/add-test-credits  -> (geliştirici) Iyzico olmadan kredi ekle
 */

import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
import { listBillingPackages } from '../config/plans.js';
import { AppError } from '../middleware/errorHandler.js';
import { addCredits } from '../services/billing/creditService.js';
import {
  createCheckout,
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
  processIyzicoWebhook,
} from '../services/payments/paymentService.js';
import logger from '../services/logger.js';
import { sendAlert } from '../services/observability/alerts.js';

function billingPackages() {
  return listBillingPackages().map((pkg) => ({
    ...pkg,
    available: pkg.billingType !== 'SUBSCRIPTION'
      || Boolean(pkg.plan === 'PRO' ? env.IYZICO_PRO_PLAN_REFERENCE : env.IYZICO_AGENCY_PLAN_REFERENCE),
  }));
}

function billingResultRedirect(status) {
  if (!env.BILLING_RESULT_URL) {
    return `${env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '')}/app.html#/billing/result/${encodeURIComponent(status)}`;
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

  return res.status(200).type('html').send(`<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <style>
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; background: #f6f8fb; color: #18212f; }
      main { max-width: 560px; margin: 80px auto; padding: 28px; background: #fff; border: 1px solid #e5e9f0; border-radius: 8px; }
      h1 { margin: 0 0 12px; font-size: 24px; line-height: 1.35; }
      p { margin: 0; font-size: 15px; line-height: 1.6; color: #334155; }
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${message}</p>
    </main>
  </body>
</html>`);
}

export async function getStatus(req, res) {
  const workspaceId = req.user?.workspaceId;

  // Global ADMIN sınırsızdır ve genelde workspace'e bağlı değildir. Billing
  // panosunu 403 ile kırmak yerine "sınırsız" durumu döndür.
  if (req.user?.role === 'ADMIN' && !workspaceId) {
    return res.status(200).json({
      error: false,
      admin: true,
      unlimited: true,
      workspace: { id: null, name: 'Platform Admin', plan: 'ADMIN', credits: null },
      recentTransactions: [],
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
      credits: true,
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

  const [recentTransactions, recentReservations, recentPayments] = await Promise.all([
    prisma.creditLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    prisma.creditReservation.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        tenantId: true,
        operation: true,
        amount: true,
        reason: true,
        status: true,
        createdAt: true,
        consumedAt: true,
        releasedAt: true,
        releaseReason: true,
      },
    }),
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
        creditsGranted: true,
        planGranted: true,
        createdAt: true,
        paidAt: true,
      },
    }),
  ]);

  res.status(200).json({
    error: false,
    workspace,
    recentTransactions,
    recentReservations,
    recentPayments,
    packages: billingPackages(),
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
    billingProfile: req.body?.billingProfile,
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

/** POST /api/v1/billing/iyzico/callback — public browser callback, token form field. */
export async function iyzicoCallback(req, res) {
  try {
    const result = await processIyzicoCallback({ token: req.body?.token || req.query?.token });
    if (result.paymentStatus === 'SUCCESS' || result.paymentStatus === 'ACTIVE') {
      return renderBillingResult(res, {
        status: 'success',
        title: 'Ödeme başarılı',
        message: 'Ödemeniz doğrulandı. Kredi ve plan haklarınız hesabınıza tanımlandı.',
      });
    }

    return renderBillingResult(res, {
      status: 'failure',
      title: 'Ödeme tamamlanamadı',
      message: 'Ödeme sonucu başarılı görünmüyor. Kartınızdan ücret alındığını düşünüyorsanız destek ekibiyle iletişime geçin.',
    });
  } catch (err) {
    logger.warn('[billing] iyzico callback doğrulanamadı', {
      tokenPresent: Boolean(req.body?.token || req.query?.token),
      statusCode: err.statusCode,
      error: err.message,
    });
    return renderBillingResult(res, {
      status: 'pending',
      title: 'Ödeme doğrulanıyor',
      message: 'Ödeme sonucunuz şu anda güvenli şekilde doğrulanamıyor. Başarılı ödeme bildirimi ulaştığında haklarınız otomatik tanımlanır; ücret alındıysa destek ekibiyle iletişime geçebilirsiniz.',
    });
  }
}

/** POST /api/v1/billing/subscription/webhook — public, Iyzico abonelik bildirimi. */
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

/** POST /api/v1/billing/webhook — public, iyzico X-IYZ-SIGNATURE-V3 zorunlu. */
export async function webhook(req, res) {
  let result;
  try {
    result = await processIyzicoWebhook({
      payload: req.body || {},
      signature: req.get('x-iyz-signature-v3'),
    });
  } catch (err) {
    // 401 = imza doğrulanamadı (sahte bildirim şüphesi) -> kritik; diğerleri error.
    const invalidSignature = err.statusCode === 401;
    await sendAlert({
      level: invalidSignature ? 'critical' : 'error',
      key: invalidSignature ? 'iyzico-webhook-bad-signature' : 'iyzico-webhook-error',
      title: invalidSignature ? 'Iyzico webhook imzası geçersiz' : 'Iyzico webhook işlenemedi',
      message: err.message,
      context: { statusCode: err.statusCode, eventType: req.body?.iyziEventType, token: req.body?.token },
    });
    throw err; // HTTP yanıtı değişmez (errorHandler'a düşer).
  }

  // Başarısız (kart reddi vb.) bildirimde de operatöre bilgi ver.
  if (result.failed) {
    await sendAlert({
      level: 'warn',
      key: 'iyzico-payment-failed',
      title: 'Iyzico ödeme başarısız bildirimi',
      message: `Ödeme ${result.payment?.id || '?'} FAILED olarak işaretlendi.`,
      context: { paymentId: result.payment?.id },
    });
  }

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

export default { getStatus, checkout, iyzicoCallback, webhook, subscriptionWebhook, addTestCredits };
