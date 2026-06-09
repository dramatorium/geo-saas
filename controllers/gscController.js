/**
 * Google Search Console controller (crawl/index sinyali #7).
 *
 *  GET    /api/v1/gsc/oauth/callback     (public — Google redirect; state JWT ile yetki)
 *  GET    /api/v1/gsc/:tenantId/status   (authed) — bağlantı + son index özeti + sinyal
 *  GET    /api/v1/gsc/:tenantId/connect  (authed) — Google onay URL'i döndürür
 *  POST   /api/v1/gsc/:tenantId/sync     (authed) — index durumunu şimdi çek
 *  DELETE /api/v1/gsc/:tenantId          (authed) — bağlantıyı kaldır
 *
 * OAuth/şifreleme env eksikse connect/sync 503 ile zarifçe reddedilir.
 */

import jwt from 'jsonwebtoken';
import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import logger from '../services/logger.js';
import { isEncryptionConfigured, encryptSecret, decryptSecret } from '../services/crypto/secretBox.js';
import * as oauth from '../services/gsc/oauth.js';
import * as gsc from '../services/gsc/client.js';
import { gscSignal } from '../services/gsc/signal.js';

const STATE_TTL = '10m';

/** OAuth + şifreleme birlikte yapılandırıldı mı? */
function gscReady() {
  return oauth.isOAuthConfigured() && isEncryptionConfigured();
}

function appReturn(tenantId, status) {
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  const frag = tenantId ? `#/tenant/${encodeURIComponent(tenantId)}` : '#/';
  return `${base}/app.html${frag}?gsc=${status}`;
}

export async function gscConnect(req, res) {
  if (!gscReady()) {
    throw new AppError('Search Console entegrasyonu yapılandırılmamış (OAuth/şifreleme anahtarı eksik).', 503);
  }
  const { tenantId } = req.params;
  const state = jwt.sign({ tenantId, sub: req.user?.sub, purpose: 'gsc-oauth' }, env.JWT_SECRET, { expiresIn: STATE_TTL });
  const consentUrl = oauth.buildConsentUrl({
    clientId: env.GOOGLE_OAUTH_CLIENT_ID,
    redirectUri: oauth.resolveRedirectUri(),
    state,
  });
  res.status(200).json({ error: false, consentUrl });
}

export async function gscCallback(req, res) {
  const { code, state, error: oauthError } = req.query;

  let claims;
  try {
    claims = jwt.verify(String(state || ''), env.JWT_SECRET);
  } catch {
    throw new AppError('Geçersiz veya süresi dolmuş OAuth state.', 400);
  }
  if (claims?.purpose !== 'gsc-oauth' || !claims?.tenantId) {
    throw new AppError('Geçersiz OAuth state.', 400);
  }
  const tenantId = claims.tenantId;

  if (oauthError) return res.redirect(302, appReturn(tenantId, 'error'));
  if (!gscReady()) throw new AppError('Search Console yapılandırılmamış.', 503);
  if (!code) return res.redirect(302, appReturn(tenantId, 'error'));

  const tokens = await gsc.exchangeCode(String(code));
  if (!tokens.refreshToken) {
    // refresh token gelmedi (kullanıcı izni "offline" değil) → saklayamayız.
    return res.redirect(302, appReturn(tenantId, 'norefresh'));
  }

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  let propertyUrl = '';
  let lastError = null;
  try {
    const props = await gsc.listProperties(tokens.accessToken);
    propertyUrl = gsc.pickPropertyForUrl(props, tenant?.url || '') || '';
    if (!propertyUrl) lastError = 'Bu Google hesabında site URL ile eşleşen bir Search Console property bulunamadı.';
  } catch (err) {
    lastError = `Property listelenemedi: ${err.message}`;
  }

  const data = {
    propertyUrl,
    refreshTokenEnc: encryptSecret(tokens.refreshToken),
    scope: tokens.scope || null,
    status: propertyUrl ? 'CONNECTED' : 'ERROR',
    lastError,
  };
  const existing = await prisma.gscConnection.findUnique({ where: { tenantId } });
  if (existing) await prisma.gscConnection.update({ where: { tenantId }, data });
  else await prisma.gscConnection.create({ data: { tenantId, ...data } });

  logger.info('[gsc] bağlantı kuruldu', { tenantId, propertyUrl: propertyUrl || null });
  return res.redirect(302, appReturn(tenantId, propertyUrl ? 'connected' : 'noproperty'));
}

export async function gscStatus(req, res) {
  const { tenantId } = req.params;
  const conn = await prisma.gscConnection.findUnique({ where: { tenantId } });
  const configured = gscReady();
  if (!conn) {
    return res.status(200).json({
      error: false,
      configured,
      connected: false,
      signal: gscSignal(null, { connected: false }),
    });
  }
  const connected = conn.status === 'CONNECTED';
  const summary = conn.lastResult || null;
  res.status(200).json({
    error: false,
    configured,
    connected,
    propertyUrl: conn.propertyUrl || null,
    status: conn.status,
    lastSyncedAt: conn.lastSyncedAt || null,
    lastError: conn.lastError || null,
    summary,
    signal: gscSignal(summary, { connected }),
  });
}

export async function gscSync(req, res) {
  if (!gscReady()) throw new AppError('Search Console yapılandırılmamış.', 503);
  const { tenantId } = req.params;
  const conn = await prisma.gscConnection.findUnique({ where: { tenantId } });
  if (!conn) throw new AppError('Önce Search Console bağlanmalı.', 404);
  if (!conn.propertyUrl) throw new AppError('Bağlı bir property yok; yeniden bağlanın.', 409);

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const urls = gsc.tenantInspectionUrls(tenant);

  let summary = null;
  let status = 'CONNECTED';
  let lastError = null;
  try {
    const refreshToken = decryptSecret(conn.refreshTokenEnc);
    summary = await gsc.fetchIndexSummary({ refreshToken, siteUrl: conn.propertyUrl, urls });
  } catch (err) {
    status = 'ERROR';
    lastError = (err.message || 'bilinmeyen hata').slice(0, 240);
  }

  await prisma.gscConnection.update({
    where: { tenantId },
    data: { lastResult: summary || conn.lastResult, lastSyncedAt: new Date(), status, lastError },
  });

  if (lastError) throw new AppError(`Search Console senkron hatası: ${lastError}`, 502);
  res.status(200).json({ error: false, summary, signal: gscSignal(summary, { connected: true }) });
}

export async function gscDisconnect(req, res) {
  const { tenantId } = req.params;
  const existing = await prisma.gscConnection.findUnique({ where: { tenantId } });
  if (existing) await prisma.gscConnection.delete({ where: { tenantId } });
  logger.info('[gsc] bağlantı kaldırıldı', { tenantId });
  res.status(200).json({ error: false, disconnected: true });
}

export default { gscConnect, gscCallback, gscStatus, gscSync, gscDisconnect };
