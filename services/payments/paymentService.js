/**
 * Subscription-only Iyzico payment orchestration.
 *
 * Plan access is granted only after an Iyzico subscription checkout/detail
 * verification or a signed recurring subscription webhook.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getBillingPackage, formatTRY } from '../../config/plans.js';
import env from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  initializeIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionDetail,
  verifySubscriptionWebhookSignature,
} from './iyzicoClient.js';

const PROVIDER = 'iyzico';

function newPaymentId() {
  return `pay_${crypto.randomUUID()}`;
}

function publicPayment(payment) {
  return {
    id: payment.id,
    provider: payment.provider,
    providerRef: payment.providerRef,
    packageId: payment.packageId,
    billingType: payment.billingType,
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    planGranted: payment.planGranted,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt,
  };
}

/**
 * iyzico abonelik planı referansını PAKETTEN çözer.
 *
 * ⚠️⚠️ ESKİDEN KADEMEYE (`pkg.plan`) BAKIYORDU VE 08-09'da BU BİR HATAYA
 *    DÖNÜŞTÜ: yeni katalogda üç paketin de kademesi `PRO` (SEO ₺10.000 ·
 *    Yapay Zeka ₺15.000 · Kurumsal ₺20.000). Kademeye bakan sürüm üçünü de
 *    AYNI iyzico planına yollardı, yani ₺15.000 ve ₺20.000 seçen müşteriler
 *    ₺10.000 ödeyecekti. Çözüm paketin kendi `iyzicoPlanRefEnv` alanı.
 * ⚠️ Kademeye geri döndürme: kademe bir YETKİ seviyesi, paket ise SATILAN
 *    ŞEY. İkisi bilerek ayrı; birden çok paket aynı kademeyi paylaşabilir.
 */
function pricingPlanReference(pkg) {
  /* ⚠️ ABONELİK HER ZAMAN **GİRİŞ** PLANINDAN BAŞLAR (indirimli, 3 tekrarlı).
     Liste planına geçişi `abonelikYukseltme` yapıyor. Buraya liste planını
     yazarsan müşteri ilan edilen indirimi hiç görmez. */
  const anahtar = pkg?.iyzicoGirisPlanRefEnv;
  if (!anahtar) return null;
  return env[anahtar] || null;
}

/** Girişten sonra geçilecek liste planı referansı. */
export function listePlanReference(pkg) {
  const anahtar = pkg?.iyzicoListePlanRefEnv;
  if (!anahtar) return null;
  return env[anahtar] || null;
}

function dateFromEpoch(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? new Date(number) : null;
}

export async function createCheckout({ workspaceId, userId, packageId, billingProfile }) {
  const pkg = getBillingPackage(packageId);
  if (!pkg || pkg.billingType !== 'SUBSCRIPTION' || !pkg.plan) {
    throw new AppError('Geçersiz abonelik paketi.', 400);
  }
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const [workspace, user] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { id: true, name: true, plan: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, workspaceId: true } }),
  ]);
  if (!workspace) throw new AppError('Workspace bulunamadı.', 404);
  if (!user || user.workspaceId !== workspaceId) throw new AppError('Kullanıcı workspace ile eşleşmiyor.', 403);

  const existing = await prisma.billingSubscription.findUnique({ where: { workspaceId } });
  if (existing && ['ACTIVE', 'PENDING', 'UNPAID'].includes(existing.status)) {
    throw new AppError('Bu workspace için mevcut bir abonelik var. Plan değişikliği için destekle iletişime geçin.', 409);
  }
  const reference = pricingPlanReference(pkg);
  if (!reference) throw new AppError(`${pkg.plan} abonelik fiyat planı Iyzico üzerinde yapılandırılmamış.`, 503);

  const paymentId = newPaymentId();
  const checkout = await initializeIyzicoSubscriptionCheckout({
    paymentId,
    user,
    billingProfile,
    pricingPlanReferenceCode: reference,
  });
  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: PROVIDER,
      providerRef: checkout.providerRef,
      packageId: pkg.id,
      billingType: 'SUBSCRIPTION',
      amount: formatTRY(pkg.priceTRY),
      currency: 'TRY',
      status: 'PENDING',
      rawPayload: checkout.raw,
    },
  });

  logger.info('[billing] abonelik checkout başlatıldı', { paymentId, workspaceId, packageId: pkg.id });
  return {
    payment: publicPayment(payment),
    package: { ...pkg },
    checkoutToken: checkout.checkoutToken,
    checkoutUrl: checkout.checkoutUrl,
    checkoutFormContent: checkout.checkoutFormContent,
  };
}

async function provisionSubscriptionCheckout(providerRef, result) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerRef } });
    if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
    if (payment.status === 'PAID') return { payment, provisioned: false, idempotentReplay: true };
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
      data: { status: 'PAID', planGranted: pkg.plan, rawPayload: result, paidAt: new Date() },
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
    if (existing) await tx.billingSubscription.update({ where: { workspaceId: payment.workspaceId }, data: subscriptionData });
    else await tx.billingSubscription.create({ data: { workspaceId: payment.workspaceId, ...subscriptionData } });

    const workspace = await tx.workspace.update({ where: { id: payment.workspaceId }, data: { plan: pkg.plan } });
    return {
      payment: await tx.payment.findUnique({ where: { id: payment.id } }),
      workspace,
      provisioned: true,
      idempotentReplay: false,
    };
  });
}

export async function processIyzicoCallback({ token }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) throw new AppError('Abonelik tokenı eksik.', 400);
  const payment = await prisma.payment.findUnique({ where: { providerRef: cleanToken } });
  if (!payment) throw new AppError('Ödeme kaydı bulunamadı.', 404);
  const pkg = getBillingPackage(payment.packageId);
  if (!pkg || pkg.billingType !== 'SUBSCRIPTION') throw new AppError('Geçersiz abonelik ödemesi.', 409);

  const result = await retrieveIyzicoSubscriptionCheckout({ token: cleanToken });
  const provisioned = await provisionSubscriptionCheckout(cleanToken, result);
  return {
    ...provisioned,
    payment: provisioned.payment ? publicPayment(provisioned.payment) : null,
    paymentStatus: result.data?.subscriptionStatus || 'UNKNOWN',
    verifiedByRetrieve: true,
  };
}

/** Erişim KAYBETTİREN (terminal) Iyzico abonelik durumları. */
export const TERMINAL_SUBSCRIPTION_STATUSES = new Set(['CANCELED', 'UNPAID', 'EXPIRED']);

/**
 * Workspace planını ABONELİĞİN durumuna göre çözer — tek bir order event'inin
 * başarı/başarısızlığına DEĞİL. Iyzico bir yenileme ödemesi takılınca aboneliği bir
 * süre `ACTIVE` tutar (otomatik retry / dunning); bu grace penceresinde
 * `subscription.order.failure` gelse bile müşteri planını KAYBETMEMELİDİR.
 * - `ACTIVE`                       → paket planı (ver/koru)
 * - `CANCELED`/`UNPAID`/`EXPIRED`  → `'FREE'` (terminal → erişim iptal)
 * - `PENDING`/boş/bilinmeyen        → `null` = planı DEĞİŞTİRME (mevcut erişim korunur)
 * @param {string} subscriptionStatus  Iyzico `detail.subscriptionStatus`
 * @param {string} packagePlan         katalog paketinin planı (PRO/AGENCY)
 * @returns {string|null}  yeni plan veya null (dokunma)
 */
export function resolveSubscriptionPlan(subscriptionStatus, packagePlan) {
  const status = String(subscriptionStatus || '').toUpperCase();
  if (status === 'ACTIVE') return packagePlan;
  if (TERMINAL_SUBSCRIPTION_STATUSES.has(status)) return 'FREE';
  return null;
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
    if (existingPayment) return { payment: existingPayment, provisioned: false, idempotentReplay: true };
    const pkg = getBillingPackage(subscription.packageId);
    if (!pkg || pkg.billingType !== 'SUBSCRIPTION') throw new AppError('Abonelik paketi katalogda bulunamadı.', 409);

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
    // Plan erişimi aboneliğin GERÇEK durumuna bağlıdır (grace/dunning) — tek order
    // event'ine değil. Yenileme takılıp abonelik hâlâ ACTIVE ise plan KORUNUR; yalnız
    // terminal durumda (CANCELED/UNPAID/EXPIRED) FREE'ye düşülür. Payment yine FAILED.
    const nextPlan = resolveSubscriptionPlan(detail.subscriptionStatus, pkg.plan);
    const workspace = nextPlan
      ? await tx.workspace.update({
          where: { id: subscription.workspaceId },
          data: { plan: nextPlan },
        })
      : await tx.workspace.findUnique({ where: { id: subscription.workspaceId } });
    return { payment, workspace, provisioned: success, failed: !success, idempotentReplay: false };
  });
}

export default { createCheckout, processIyzicoCallback, processIyzicoSubscriptionWebhook };
