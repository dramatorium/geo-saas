/**
 * Minimal iyzico Checkout Form client.
 *
 * Uses IYZWSv2 request signing for outbound API calls and validates hosted
 * payment page webhooks with X-IYZ-SIGNATURE-V3 before any provisioning.
 */

import crypto from 'crypto';
import env from '../../config/env.js';
import { formatTRY } from '../../config/plans.js';
import { AppError } from '../../middleware/errorHandler.js';
import { normalizeBillingProfile } from './billingProfile.js';

const CHECKOUT_INITIALIZE_PATH = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
const CHECKOUT_RETRIEVE_PATH = '/payment/iyzipos/checkoutform/auth/ecom/detail';
const SUBSCRIPTION_INITIALIZE_PATH = '/v2/subscription/checkoutform/initialize';
const SUBSCRIPTION_CHECKOUT_PATH = '/v2/subscription/checkoutform';
const SUBSCRIPTION_DETAIL_PATH = '/v2/subscription/subscriptions';

export function isIyzicoConfigured() {
  return Boolean(env.IYZICO_API_KEY && env.IYZICO_SECRET && env.IYZICO_BASE_URL);
}

function requireIyzicoConfig() {
  if (!isIyzicoConfigured()) {
    throw new AppError('Ödeme sağlayıcısı yapılandırılmamış.', 503);
  }
}

function baseUrl() {
  return String(env.IYZICO_BASE_URL || '').replace(/\/$/, '');
}

function callbackUrl() {
  if (env.BILLING_CALLBACK_URL) return env.BILLING_CALLBACK_URL;
  return `${env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '')}/api/v1/billing/iyzico/callback`;
}

function randomKey() {
  return `${Date.now()}${crypto.randomBytes(8).toString('hex')}`;
}

export function createIyzicoAuthorization(path, bodyString, rnd = randomKey()) {
  requireIyzicoConfig();
  const payload = `${rnd}${path}${bodyString || ''}`;
  const signature = crypto
    .createHmac('sha256', env.IYZICO_SECRET)
    .update(payload)
    .digest('hex');
  const encoded = Buffer.from(
    `apiKey:${env.IYZICO_API_KEY}&randomKey:${rnd}&signature:${signature}`,
    'utf8'
  ).toString('base64');
  return { authorization: `IYZWSv2 ${encoded}`, randomKey: rnd };
}

function billingAddress(profile) {
  return {
    contactName: profile.contactName,
    city: profile.city,
    country: profile.country,
    address: profile.address,
    zipCode: profile.zipCode,
  };
}

export function checkoutRequestBody({ paymentId, user, pkg, ip, billingProfile }) {
  const amount = formatTRY(pkg.priceTRY);
  const profile = normalizeBillingProfile(billingProfile);
  return {
    locale: 'tr',
    conversationId: paymentId,
    price: amount,
    paidPrice: amount,
    currency: 'TRY',
    basketId: paymentId,
    paymentGroup: 'PRODUCT',
    callbackUrl: callbackUrl(),
    enabledInstallments: [1],
    buyer: {
      id: user.id,
      name: profile.name,
      surname: profile.surname,
      identityNumber: profile.identityNumber,
      gsmNumber: profile.gsmNumber,
      email: user.email,
      registrationAddress: profile.address,
      ip: ip || '127.0.0.1',
      city: profile.city,
      country: profile.country,
      zipCode: profile.zipCode,
    },
    billingAddress: billingAddress(profile),
    basketItems: [
      {
        id: pkg.id,
        name: pkg.name,
        category1: 'GEO SaaS',
        itemType: 'VIRTUAL',
        price: amount,
      },
    ],
  };
}

export function subscriptionCheckoutRequestBody({
  paymentId,
  user,
  billingProfile,
  pricingPlanReferenceCode,
}) {
  const profile = normalizeBillingProfile(billingProfile);
  const address = billingAddress(profile);
  return {
    locale: 'tr',
    callbackUrl: callbackUrl(),
    pricingPlanReferenceCode,
    subscriptionInitialStatus: 'ACTIVE',
    conversationId: paymentId,
    customer: {
      name: profile.name,
      surname: profile.surname,
      email: user.email,
      gsmNumber: profile.gsmNumber,
      identityNumber: profile.identityNumber,
      billingAddress: address,
      shippingAddress: address,
    },
  };
}

async function iyzicoJsonRequest(path, { method = 'POST', body = null } = {}) {
  requireIyzicoConfig();
  const bodyString = body === null ? '' : JSON.stringify(body);
  const auth = createIyzicoAuthorization(path, bodyString);
  let response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Authorization: auth.authorization,
        'x-iyzi-rnd': auth.randomKey,
        'Content-Type': 'application/json',
      },
      ...(body === null ? {} : { body: bodyString }),
    });
  } catch {
    throw new AppError('Ödeme sağlayıcısına ulaşılamadı.', 502, { provider: 'iyzico' });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.status !== 'success') {
    throw new AppError('Ödeme sağlayıcısı isteği başarısız.', 502, {
      provider: 'iyzico',
      status: response.status,
      providerMessage: data?.errorMessage || data?.errorCode || null,
    });
  }
  return data;
}

export async function initializeIyzicoCheckout({ paymentId, user, pkg, ip, billingProfile }) {
  const body = checkoutRequestBody({ paymentId, user, pkg, ip, billingProfile });
  const data = await iyzicoJsonRequest(CHECKOUT_INITIALIZE_PATH, { body });
  if (!data.token) throw new AppError('Ödeme başlatılamadı.', 502, { provider: 'iyzico' });

  return {
    providerRef: data.token,
    checkoutToken: data.token,
    checkoutUrl: data.paymentPageUrl || null,
    checkoutFormContent: data.checkoutFormContent || null,
    raw: data,
  };
}

export async function initializeIyzicoSubscriptionCheckout({
  paymentId,
  user,
  billingProfile,
  pricingPlanReferenceCode,
}) {
  const body = subscriptionCheckoutRequestBody({ paymentId, user, billingProfile, pricingPlanReferenceCode });
  const data = await iyzicoJsonRequest(SUBSCRIPTION_INITIALIZE_PATH, { body });
  if (!data.token) throw new AppError('Abonelik başlatılamadı.', 502, { provider: 'iyzico' });
  return {
    providerRef: data.token,
    checkoutToken: data.token,
    checkoutUrl: null,
    checkoutFormContent: data.checkoutFormContent || null,
    raw: data,
  };
}

export async function retrieveIyzicoCheckoutForm({ token, conversationId }) {
  requireIyzicoConfig();
  const cleanToken = String(token || '').trim();
  if (!cleanToken) throw new AppError('Ödeme tokenı eksik.', 400);

  const body = {
    locale: 'tr',
    token: cleanToken,
  };
  if (conversationId) body.conversationId = conversationId;

  const bodyString = JSON.stringify(body);
  const auth = createIyzicoAuthorization(CHECKOUT_RETRIEVE_PATH, bodyString);
  let response;
  try {
    response = await fetch(`${baseUrl()}${CHECKOUT_RETRIEVE_PATH}`, {
      method: 'POST',
      headers: {
        Authorization: auth.authorization,
        'x-iyzi-rnd': auth.randomKey,
        'Content-Type': 'application/json',
      },
      body: bodyString,
    });
  } catch (err) {
    throw new AppError('Ödeme sonucu şu anda doğrulanamıyor.', 502, { provider: 'iyzico' });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.status !== 'success') {
    throw new AppError('Ödeme sonucu doğrulanamadı.', 502, {
      provider: 'iyzico',
      status: response.status,
      providerMessage: data?.errorMessage || data?.errorCode || null,
    });
  }

  return data;
}

export async function retrieveIyzicoSubscriptionCheckout({ token }) {
  const cleanToken = encodeURIComponent(String(token || '').trim());
  if (!cleanToken) throw new AppError('Abonelik tokenı eksik.', 400);
  return iyzicoJsonRequest(`${SUBSCRIPTION_CHECKOUT_PATH}/${cleanToken}`, { method: 'GET' });
}

export async function retrieveIyzicoSubscriptionDetail({ subscriptionReferenceCode }) {
  const cleanReference = encodeURIComponent(String(subscriptionReferenceCode || '').trim());
  if (!cleanReference) throw new AppError('Abonelik referansı eksik.', 400);
  return iyzicoJsonRequest(`${SUBSCRIPTION_DETAIL_PATH}/${cleanReference}`, { method: 'GET' });
}

export function createHppWebhookSignature(payload, secret = env.IYZICO_SECRET) {
  const message = [
    secret,
    payload?.iyziEventType,
    payload?.iyziPaymentId,
    payload?.token,
    payload?.paymentConversationId,
    payload?.status,
  ].map((value) => String(value ?? '')).join('');

  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifyHppWebhookSignature(payload, signature) {
  if (!env.IYZICO_SECRET || typeof signature !== 'string' || !signature.trim()) return false;
  const required = ['iyziEventType', 'iyziPaymentId', 'token', 'paymentConversationId', 'status'];
  if (!required.every((key) => payload?.[key] !== undefined && payload?.[key] !== null)) {
    return false;
  }

  const expected = createHppWebhookSignature(payload);
  const provided = signature.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/i.test(provided)) return false;

  const expectedBuffer = Buffer.from(expected, 'hex');
  const providedBuffer = Buffer.from(provided, 'hex');
  return expectedBuffer.length === providedBuffer.length
    && crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

export function createSubscriptionWebhookSignature(
  payload,
  merchantId = env.IYZICO_MERCHANT_ID,
  secret = env.IYZICO_SECRET
) {
  const message = [
    merchantId,
    secret,
    payload?.iyziEventType,
    payload?.subscriptionReferenceCode,
    payload?.orderReferenceCode,
    payload?.customerReferenceCode,
  ].map((value) => String(value ?? '')).join('');
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifySubscriptionWebhookSignature(payload, signature) {
  if (!env.IYZICO_MERCHANT_ID || !env.IYZICO_SECRET || typeof signature !== 'string') return false;
  const required = [
    'iyziEventType',
    'subscriptionReferenceCode',
    'orderReferenceCode',
    'customerReferenceCode',
  ];
  if (!required.every((key) => payload?.[key])) return false;
  const expected = createSubscriptionWebhookSignature(payload);
  const provided = signature.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}

export default {
  isIyzicoConfigured,
  createIyzicoAuthorization,
  checkoutRequestBody,
  subscriptionCheckoutRequestBody,
  initializeIyzicoCheckout,
  initializeIyzicoSubscriptionCheckout,
  retrieveIyzicoCheckoutForm,
  retrieveIyzicoSubscriptionCheckout,
  retrieveIyzicoSubscriptionDetail,
  createHppWebhookSignature,
  verifyHppWebhookSignature,
  createSubscriptionWebhookSignature,
  verifySubscriptionWebhookSignature,
};
