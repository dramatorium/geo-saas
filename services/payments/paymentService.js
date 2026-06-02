/**
 * Payment orchestration.
 *
 * Money-affecting state changes are webhook-driven and idempotent. Credits and
 * plan upgrades are granted only after a signed iyzico SUCCESS notification
 * wins the guarded PENDING -> PAID transition inside one transaction.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getBillingPackage, highestPlan, formatTRY } from '../../config/plans.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  initializeIyzicoCheckout,
  retrieveIyzicoCheckoutForm,
  verifyHppWebhookSignature,
} from './iyzicoClient.js';

const PROVIDER = 'iyzico';
const SUCCESS_STATUS = 'SUCCESS';
const FAILURE_STATUSES = new Set(['FAILURE']);
const CHECKOUT_EVENTS = new Set(['CHECKOUT_FORM_AUTH', 'PWI_TKN_AUTH']);

function newPaymentId() {
  return `pay_${crypto.randomUUID()}`;
}

function publicPayment(payment) {
  return {
    id: payment.id,
    provider: payment.provider,
    providerRef: payment.providerRef,
    packageId: payment.packageId,
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    creditsGranted: payment.creditsGranted,
    planGranted: payment.planGranted,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt,
  };
}

function assertCheckoutEvent(payload) {
  if (!CHECKOUT_EVENTS.has(String(payload?.iyziEventType || ''))) {
    throw new AppError('Desteklenmeyen ödeme bildirimi.', 400);
  }
}

export async function createCheckout({ workspaceId, userId, packageId, ip }) {
  const pkg = getBillingPackage(packageId);
  if (!pkg) throw new AppError('Geçersiz ödeme paketi.', 400);
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const [workspace, user] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, name: true, plan: true, credits: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, workspaceId: true },
    }),
  ]);

  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);
  if (!user || user.workspaceId !== workspaceId) throw new AppError('Kullanıcı workspace ile eşleşmiyor.', 403);

  const paymentId = newPaymentId();
  const checkout = await initializeIyzicoCheckout({ paymentId, workspace, user, pkg, ip });
  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: PROVIDER,
      providerRef: checkout.providerRef,
      packageId: pkg.id,
      amount: formatTRY(pkg.priceTRY),
      currency: 'TRY',
      status: 'PENDING',
      rawPayload: checkout.raw,
    },
  });

  logger.info('[billing] iyzico checkout başlatıldı', {
    paymentId: payment.id,
    workspaceId,
    packageId: pkg.id,
    providerRef: checkout.providerRef,
  });

  return {
    payment: publicPayment(payment),
    package: { ...pkg },
    checkoutToken: checkout.checkoutToken,
    checkoutUrl: checkout.checkoutUrl,
    checkoutFormContent: checkout.checkoutFormContent,
  };
}

async function markFailed(providerRef, payload) {
  const updated = await prisma.payment.updateMany({
    where: { provider: PROVIDER, providerRef, status: 'PENDING' },
    data: { status: 'FAILED', rawPayload: payload },
  });
  const payment = await prisma.payment.findUnique({ where: { providerRef } });
  if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
  return { payment, changed: updated.count === 1 };
}

export async function provisionPaidPayment(providerRef, payload) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerRef } });
    if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
    if (payment.provider !== PROVIDER) throw new AppError('Ödeme sağlayıcısı eşleşmiyor.', 400);
    if (payload.paymentConversationId && payload.paymentConversationId !== payment.id) {
      throw new AppError('Ödeme bildirimi kayıtla eşleşmiyor.', 400);
    }

    if (payment.status === 'PAID') {
      return { payment, provisioned: false, idempotentReplay: true };
    }
    if (payment.status === 'FAILED') {
      throw new AppError('Başarısız ödeme sonradan işlenemez.', 409);
    }

    const pkg = getBillingPackage(payment.packageId);
    if (!pkg) throw new AppError('Ödeme paketi artık katalogda yok.', 409);

    const transition = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'PAID',
        creditsGranted: pkg.credits,
        planGranted: pkg.plan,
        rawPayload: payload,
        paidAt: new Date(),
      },
    });

    if (transition.count !== 1) {
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      return { payment: current, provisioned: false, idempotentReplay: current?.status === 'PAID' };
    }

    const currentWorkspace = await tx.workspace.findUnique({
      where: { id: payment.workspaceId },
      select: { plan: true },
    });
    if (!currentWorkspace) throw new AppError('Workspace bulunamadı.', 404);

    const nextPlan = highestPlan(currentWorkspace.plan, pkg.plan);
    const workspace = await tx.workspace.update({
      where: { id: payment.workspaceId },
      data: {
        credits: { increment: pkg.credits },
        plan: nextPlan,
      },
    });

    if (pkg.credits > 0) {
      await tx.creditLog.create({
        data: {
          workspaceId: payment.workspaceId,
          amount: pkg.credits,
          reason: `iyzico:${pkg.id}:${payment.id}`,
        },
      });
    }

    const paidPayment = await tx.payment.findUnique({ where: { id: payment.id } });
    return { payment: paidPayment, workspace, provisioned: true, idempotentReplay: false };
  });
}

export async function processIyzicoCallback({ token }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) throw new AppError('Ödeme tokenı eksik.', 400);

  const result = await retrieveIyzicoCheckoutForm({ token: cleanToken });
  const providerRef = String(result.token || cleanToken).trim();
  const payload = {
    ...result,
    token: providerRef,
    status: result.paymentStatus,
    paymentConversationId: result.conversationId || null,
    iyziPaymentId: result.paymentId || null,
    source: 'checkout-retrieve',
  };

  if (result.paymentStatus === SUCCESS_STATUS) {
    const provisioned = await provisionPaidPayment(providerRef, payload);
    logger.info('[billing] iyzico callback sonucu işlendi', {
      paymentId: provisioned.payment?.id,
      providerRef,
      provisioned: provisioned.provisioned,
      idempotentReplay: provisioned.idempotentReplay,
    });
    return {
      ...provisioned,
      payment: provisioned.payment ? publicPayment(provisioned.payment) : null,
      paymentStatus: result.paymentStatus,
      verifiedByRetrieve: true,
    };
  }

  if (FAILURE_STATUSES.has(String(result.paymentStatus || ''))) {
    const failed = await markFailed(providerRef, payload);
    return {
      payment: failed.payment ? publicPayment(failed.payment) : null,
      paymentStatus: result.paymentStatus,
      provisioned: false,
      failed: true,
      verifiedByRetrieve: true,
    };
  }

  return {
    payment: null,
    paymentStatus: result.paymentStatus || 'UNKNOWN',
    provisioned: false,
    verifiedByRetrieve: true,
  };
}

export async function processIyzicoWebhook({ payload, signature }) {
  if (!verifyHppWebhookSignature(payload, signature)) {
    throw new AppError('Geçersiz ödeme bildirimi imzası.', 401);
  }
  assertCheckoutEvent(payload);

  const providerRef = String(payload?.token || '').trim();
  if (!providerRef) throw new AppError('Ödeme tokenı eksik.', 400);

  if (payload.status === SUCCESS_STATUS) {
    const result = await provisionPaidPayment(providerRef, payload);
    logger.info('[billing] iyzico ödeme bildirimi işlendi', {
      paymentId: result.payment?.id,
      providerRef,
      provisioned: result.provisioned,
      idempotentReplay: result.idempotentReplay,
    });
    return {
      ...result,
      payment: result.payment ? publicPayment(result.payment) : null,
    };
  }

  if (FAILURE_STATUSES.has(String(payload.status || ''))) {
    const result = await markFailed(providerRef, payload);
    logger.warn('[billing] iyzico ödeme başarısız', {
      paymentId: result.payment?.id,
      providerRef,
      changed: result.changed,
    });
    return {
      payment: result.payment ? publicPayment(result.payment) : null,
      provisioned: false,
      failed: true,
      changed: result.changed,
    };
  }

  return { payment: null, provisioned: false, ignored: true };
}

export default { createCheckout, processIyzicoWebhook, processIyzicoCallback, provisionPaidPayment };
