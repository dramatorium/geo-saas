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
import env from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  initializeIyzicoCheckout,
  initializeIyzicoSubscriptionCheckout,
  retrieveIyzicoCheckoutForm,
  retrieveIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionDetail,
  verifyHppWebhookSignature,
  verifySubscriptionWebhookSignature,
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
    billingType: payment.billingType || 'ONE_TIME',
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    creditsGranted: payment.creditsGranted,
    planGranted: payment.planGranted,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt,
  };
}

function pricingPlanReference(pkg) {
  if (pkg?.plan === 'PRO') return env.IYZICO_PRO_PLAN_REFERENCE || null;
  if (pkg?.plan === 'AGENCY') return env.IYZICO_AGENCY_PLAN_REFERENCE || null;
  return null;
}

function dateFromEpoch(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? new Date(number) : null;
}

function assertCheckoutEvent(payload) {
  if (!CHECKOUT_EVENTS.has(String(payload?.iyziEventType || ''))) {
    throw new AppError('Desteklenmeyen ödeme bildirimi.', 400);
  }
}

export async function createCheckout({ workspaceId, userId, packageId, ip, billingProfile }) {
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
  let checkout;
  if (pkg.billingType === 'SUBSCRIPTION') {
    const existing = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
    if (existing && ['ACTIVE', 'PENDING', 'UNPAID'].includes(existing.status)) {
      throw new AppError('Bu workspace için mevcut bir abonelik var. Plan değişikliği için destekle iletişime geçin.', 409);
    }
    const reference = pricingPlanReference(pkg);
    if (!reference) {
      throw new AppError(`${pkg.plan} abonelik fiyat planı Iyzico üzerinde yapılandırılmamış.`, 503);
    }
    checkout = await initializeIyzicoSubscriptionCheckout({
      paymentId,
      user,
      billingProfile,
      pricingPlanReferenceCode: reference,
    });
  } else {
    checkout = await initializeIyzicoCheckout({ paymentId, user, pkg, ip, billingProfile });
  }
  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: PROVIDER,
      providerRef: checkout.providerRef,
      packageId: pkg.id,
      billingType: pkg.billingType,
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
    if (pkg.billingType === 'SUBSCRIPTION') {
      throw new AppError('Abonelik ödemesi tek-seferlik ödeme akışıyla işlenemez.', 409);
    }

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

async function provisionSubscriptionCheckout(providerRef, result) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerRef } });
    if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
    if (payment.status === 'PAID') {
      return { payment, provisioned: false, idempotentReplay: true };
    }
    if (payment.status === 'FAILED') throw new AppError('Başarısız abonelik sonradan işlenemez.', 409);

    const pkg = getBillingPackage(payment.packageId);
    const data = result?.data;
    if (!pkg || pkg.billingType !== 'SUBSCRIPTION' || !data?.referenceCode) {
      throw new AppError('Abonelik sonucu ödeme paketiyle eşleşmiyor.', 409);
    }
    if (result.conversationId && result.conversationId !== payment.id) {
      throw new AppError('Abonelik sonucu ödeme kaydıyla eşleşmiyor.', 400);
    }
    if (data.subscriptionStatus !== 'ACTIVE') {
      throw new AppError(`Abonelik aktif değil (${data.subscriptionStatus || 'UNKNOWN'}).`, 409);
    }

    const transition = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'PAID',
        creditsGranted: pkg.credits,
        planGranted: pkg.plan,
        rawPayload: result,
        paidAt: new Date(),
      },
    });
    if (transition.count !== 1) {
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      return { payment: current, provisioned: false, idempotentReplay: current?.status === 'PAID' };
    }

    const subscriptionData = {
      provider: PROVIDER,
      packageId: pkg.id,
      plan: pkg.plan,
      status: data.subscriptionStatus,
      subscriptionReferenceCode: data.referenceCode,
      customerReferenceCode: data.customerReferenceCode || null,
      pricingPlanReferenceCode: data.pricingPlanReferenceCode || pricingPlanReference(pkg),
      rawPayload: result,
      startedAt: dateFromEpoch(data.startDate),
      endAt: dateFromEpoch(data.endDate),
      canceledAt: null,
    };
    const existing = await tx.billingSubscription.findUnique({ where: { workspaceId: payment.workspaceId } });
    if (existing) {
      await tx.billingSubscription.update({ where: { workspaceId: payment.workspaceId }, data: subscriptionData });
    } else {
      await tx.billingSubscription.create({ data: { workspaceId: payment.workspaceId, ...subscriptionData } });
    }
    const workspace = await tx.workspace.update({
      where: { id: payment.workspaceId },
      data: { plan: pkg.plan, credits: { increment: pkg.credits } },
    });
    if (pkg.credits > 0) {
      await tx.creditLog.create({
        data: {
          workspaceId: payment.workspaceId,
          amount: pkg.credits,
          reason: `iyzico-subscription:${pkg.id}:${payment.id}`,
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

  const pendingPayment = await prisma.payment.findUnique({ where: { providerRef: cleanToken } });
  if (!pendingPayment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
  const pkg = getBillingPackage(pendingPayment.packageId);
  if (!pkg) throw new AppError('Ödeme paketi artık katalogda yok.', 409);

  if (pkg.billingType === 'SUBSCRIPTION') {
    const result = await retrieveIyzicoSubscriptionCheckout({ token: cleanToken });
    const provisioned = await provisionSubscriptionCheckout(cleanToken, result);
    return {
      ...provisioned,
      payment: provisioned.payment ? publicPayment(provisioned.payment) : null,
      paymentStatus: result.data?.subscriptionStatus || 'UNKNOWN',
      verifiedByRetrieve: true,
    };
  }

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

export async function processIyzicoSubscriptionWebhook({ payload, signature }) {
  if (!verifySubscriptionWebhookSignature(payload, signature)) {
    throw new AppError('Geçersiz abonelik bildirimi imzası.', 401);
  }
  const eventType = String(payload.iyziEventType || '');
  if (!['subscription.order.success', 'subscription.order.failure'].includes(eventType)) {
    throw new AppError('Desteklenmeyen abonelik bildirimi.', 400);
  }

  const subscription = await prisma.billingSubscription.findUnique({
    where: { subscriptionReferenceCode: payload.subscriptionReferenceCode },
  });
  if (!subscription) throw new AppError('Abonelik kaydı bulunamadı.', 404);

  const detailResult = await retrieveIyzicoSubscriptionDetail({
    subscriptionReferenceCode: payload.subscriptionReferenceCode,
  });
  const detail = detailResult?.data || {};
  const success = eventType === 'subscription.order.success' && detail.subscriptionStatus === 'ACTIVE';

  return prisma.$transaction(async (tx) => {
    const existingPayment = await tx.payment.findUnique({ where: { providerRef: payload.orderReferenceCode } });
    if (existingPayment) {
      return { payment: existingPayment, provisioned: false, idempotentReplay: true };
    }
    const pkg = getBillingPackage(subscription.packageId);
    if (!pkg || pkg.billingType !== 'SUBSCRIPTION') {
      throw new AppError('Abonelik paketi katalogda bulunamadı.', 409);
    }

    const payment = await tx.payment.create({
      data: {
        id: newPaymentId(),
        workspaceId: subscription.workspaceId,
        provider: PROVIDER,
        providerRef: payload.orderReferenceCode,
        packageId: pkg.id,
        billingType: 'SUBSCRIPTION',
        amount: formatTRY(pkg.priceTRY),
        currency: 'TRY',
        status: success ? 'PAID' : 'FAILED',
        creditsGranted: success ? pkg.credits : 0,
        planGranted: success ? pkg.plan : null,
        rawPayload: { webhook: payload, detail: detailResult },
        paidAt: success ? new Date() : null,
      },
    });
    await tx.billingSubscription.update({
      where: { subscriptionReferenceCode: payload.subscriptionReferenceCode },
      data: {
        status: detail.subscriptionStatus || (success ? 'ACTIVE' : 'UNPAID'),
        rawPayload: detailResult,
        endAt: dateFromEpoch(detail.endDate),
        canceledAt: detail.subscriptionStatus === 'CANCELED' ? new Date() : null,
      },
    });
    const workspace = await tx.workspace.update({
      where: { id: subscription.workspaceId },
      data: success
        ? { plan: pkg.plan, credits: { increment: pkg.credits } }
        : { plan: 'FREE' },
    });
    if (success && pkg.credits > 0) {
      await tx.creditLog.create({
        data: {
          workspaceId: subscription.workspaceId,
          amount: pkg.credits,
          reason: `iyzico-subscription-renewal:${pkg.id}:${payload.orderReferenceCode}`,
        },
      });
    }
    return { payment, workspace, provisioned: success, failed: !success, idempotentReplay: false };
  });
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

export default {
  createCheckout,
  processIyzicoWebhook,
  processIyzicoCallback,
  processIyzicoSubscriptionWebhook,
  provisionPaidPayment,
};
