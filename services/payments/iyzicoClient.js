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

const CHECKOUT_INITIALIZE_PATH = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
const CHECKOUT_RETRIEVE_PATH = '/payment/iyzipos/checkoutform/auth/ecom/detail';
const DEFAULT_CITY = 'Istanbul';
const DEFAULT_COUNTRY = 'Turkey';
const DEFAULT_ZIP = '34000';
const DEFAULT_IDENTITY = '11111111111';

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

function splitName(email) {
  const local = String(email || 'musteri@example.com').split('@')[0] || 'musteri';
  const clean = local.replace(/[^a-zA-ZğüşöçıİĞÜŞÖÇ\s.-]/g, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  return {
    name: parts[0] || 'GEO',
    surname: parts.slice(1).join(' ') || 'SaaS',
  };
}

function checkoutRequestBody({ paymentId, workspace, user, pkg, ip }) {
  const amount = formatTRY(pkg.priceTRY);
  const buyerName = splitName(user.email);
  const address = `${workspace.name || 'GEO SaaS'} - online hizmet`;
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
      name: buyerName.name,
      surname: buyerName.surname,
      identityNumber: DEFAULT_IDENTITY,
      email: user.email,
      registrationAddress: address,
      ip: ip || '127.0.0.1',
      city: DEFAULT_CITY,
      country: DEFAULT_COUNTRY,
      zipCode: DEFAULT_ZIP,
    },
    shippingAddress: {
      contactName: `${buyerName.name} ${buyerName.surname}`.trim(),
      city: DEFAULT_CITY,
      country: DEFAULT_COUNTRY,
      address,
      zipCode: DEFAULT_ZIP,
    },
    billingAddress: {
      contactName: `${buyerName.name} ${buyerName.surname}`.trim(),
      city: DEFAULT_CITY,
      country: DEFAULT_COUNTRY,
      address,
      zipCode: DEFAULT_ZIP,
    },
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

export async function initializeIyzicoCheckout({ paymentId, workspace, user, pkg, ip }) {
  requireIyzicoConfig();
  const body = checkoutRequestBody({ paymentId, workspace, user, pkg, ip });
  const bodyString = JSON.stringify(body);
  const auth = createIyzicoAuthorization(CHECKOUT_INITIALIZE_PATH, bodyString);
  let response;
  try {
    response = await fetch(`${baseUrl()}${CHECKOUT_INITIALIZE_PATH}`, {
      method: 'POST',
      headers: {
        Authorization: auth.authorization,
        'x-iyzi-rnd': auth.randomKey,
        'Content-Type': 'application/json',
      },
      body: bodyString,
    });
  } catch (err) {
    throw new AppError('Ödeme sağlayıcısına ulaşılamadı.', 502, { provider: 'iyzico' });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.status !== 'success' || !data?.token) {
    throw new AppError('Ödeme başlatılamadı.', 502, {
      provider: 'iyzico',
      status: response.status,
      providerMessage: data?.errorMessage || data?.errorCode || null,
    });
  }

  return {
    providerRef: data.token,
    checkoutToken: data.token,
    checkoutUrl: data.paymentPageUrl || null,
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

export default {
  isIyzicoConfigured,
  createIyzicoAuthorization,
  initializeIyzicoCheckout,
  retrieveIyzicoCheckoutForm,
  createHppWebhookSignature,
  verifyHppWebhookSignature,
};
