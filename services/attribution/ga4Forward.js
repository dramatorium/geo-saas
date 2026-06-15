/**
 * GA4 köprüsü (F3) — Measurement Protocol ile AI olay iletimi.
 *
 * Bizim beacon'ımız (A2) AI ziyaret/dönüşümünü GA4'ten DAHA DOĞRU yakalar (GA4
 * referrer'ın %35-70'ini kaybeder). Bu modül o doğru veriyi, tenant'ın KENDİ GA4
 * property'sine event olarak İTER → ajansın mevcut GA4/Looker panosunda AI trafiği görünür.
 * OAuth gerektirmez: tenant yalnız Measurement ID (G-XXXX) + API Secret yapıştırır.
 *
 * Fire-and-forget + best-effort: beacon yanıtını ASLA bloklamaz/bozmaz.
 * buildGa4Payload SAF; forward* ağ kullanır (enjekte edilebilir fetch ile test edilir).
 */

import axios from 'axios';
import prisma from '../db/prisma.js';
import { decryptSecret } from '../crypto/secretBox.js';
import logger from '../logger.js';

const GA4_ENDPOINT = 'https://www.google-analytics.com/mp/collect';
const MEASUREMENT_RE = /^G-[A-Z0-9]{4,12}$/;

/** Geçerli GA4 Measurement ID biçimi mi (G-XXXX). */
export function isValidMeasurementId(id) {
  return MEASUREMENT_RE.test(String(id || '').trim());
}

/** GA4 Measurement Protocol gövdesi (SAF). client_id gizliliği: rastgele/anonim. */
export function buildGa4Payload(clientId, eventName, params = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') clean[k] = v;
  }
  return {
    client_id: clientId || `geo.${Math.random().toString(36).slice(2)}.${Date.now()}`,
    non_personalized_ads: true,
    events: [{ name: eventName, params: clean }],
  };
}

/**
 * Tek olayı GA4'e iletir. Yapılandırma yoksa/sessizce başarısızsa {sent:false}.
 * @returns {Promise<{sent:boolean, reason?:string}>}
 */
export async function forwardEvent({ measurementId, apiSecret, eventName, params, clientId, fetchFn } = {}) {
  if (!isValidMeasurementId(measurementId) || !apiSecret || !eventName) {
    return { sent: false, reason: 'not_configured' };
  }
  const payload = buildGa4Payload(clientId, eventName, params);
  const url = `${GA4_ENDPOINT}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
  const post = fetchFn || ((u, body) => axios.post(u, body, { timeout: 4000 }));
  try {
    await post(url, payload);
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

/**
 * Tenant GA4 yapılandırılmışsa AI olayını iletir. FIRE-AND-FORGET çağrılmalı
 * (await'siz); beacon yanıtını bloklamaz. ASLA fırlatmaz.
 */
export async function maybeForwardGa4(tenantId, eventName, params, { prismaClient = prisma } = {}) {
  try {
    if (!tenantId) return { sent: false, reason: 'no_tenant' };
    const t = await prismaClient.tenant.findUnique({
      where: { id: tenantId }, select: { ga4MeasurementId: true, ga4ApiSecretEnc: true },
    });
    if (!t?.ga4MeasurementId || !t?.ga4ApiSecretEnc) return { sent: false, reason: 'not_configured' };
    const apiSecret = decryptSecret(t.ga4ApiSecretEnc);
    return await forwardEvent({ measurementId: t.ga4MeasurementId, apiSecret, eventName, params });
  } catch (err) {
    logger.warn('[ga4] olay iletimi atlandı', { tenantId, error: err.message });
    return { sent: false, reason: err.message };
  }
}

export default { isValidMeasurementId, buildGa4Payload, forwardEvent, maybeForwardGa4 };
