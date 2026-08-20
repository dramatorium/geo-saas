/**
 * Google Search Console controller (crawl/index sinyali #7).
 *
 *  GET    /api/v1/gsc/oauth/callback     (public — Google redirect; state JWT ile yetki)
 *  GET    /api/v1/gsc/:tenantId/status   (authed) — index + arama performansı + sinyal
 *  GET    /api/v1/gsc/:tenantId/connect  (authed) — Google onay URL'i döndürür
 *  POST   /api/v1/gsc/:tenantId/sync     (authed) — index + arama performansını şimdi çek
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
import { syncTenantGscIndex } from '../services/gsc/sync.js';
import {
  nonceUret, nonceOzeti, cerezAdi, jtiUret, cerezOku, cerezYaz, cerezSil, nonceEslesiyorMu,
} from '../services/auth/oauthState.js';

const STATE_TTL = '10m';
/* ⚠️⚠️ STATE ÇEREZİ: `state`i İSTEYEN TARAYICIYA bağlıyor. Bu olmadan state
   yalnız kendi imzasıyla doğrulanıyordu ve saldırı şuydu (08-20 denetimi):
   saldırgan meşru kullanıcı olarak KENDİ tenant'ı için bir state alır, kurbanı
   o state ile Google onay ekranına düşürür, kurban kendi hesabıyla onay verir
   ve sunucu KURBANIN Search Console refresh token'ını SALDIRGANIN tenant'ına
   yazar. Sonuç: kurbanın arama verisi saldırganın panelinde.
   Mekanizma ve gerekçe `services/auth/oauthState.js` başlığında; giriş akışında
   da aynı açık vardı, o yüzden ortak modül.
   ⚠️ Çerez `gscConnect`in JSON cevabında yazılıyor (panel aynı kökten `fetch`
      ediyor, `Set-Cookie` saklanıyor), callback'te üst düzey yönlendirmede
      okunuyor — `SameSite=Lax` tam da bunu kapsıyor. */
const STATE_CEREZ_ADI = 'okami_gsc_state';
const STATE_CEREZ_YOLU = '/api/v1/gsc/oauth/callback';

/** OAuth + şifreleme birlikte yapılandırıldı mı? */
function gscReady() {
  return oauth.isOAuthConfigured() && isEncryptionConfigured();
}

function appReturn(tenantId, status) {
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  const path = tenantId ? `/tenant/${encodeURIComponent(tenantId)}` : '/dashboard';
  return `${base}${path}?gsc=${encodeURIComponent(status)}`;
}

export async function gscConnect(req, res) {
  if (!gscReady()) {
    throw new AppError('Search Console entegrasyonu yapılandırılmamış (OAuth/şifreleme anahtarı eksik).', 503);
  }
  const { tenantId } = req.params;
  const nonce = nonceUret();
  /* ⚠️ Çerez adı `jti`ye bağlı: iki tenant için iki sekmede aynı anda
     başlatılan bağlantı birbirinin çerezini ezmiyor (gerekçe `oauthState.js`). */
  const jti = jtiUret();
  const state = jwt.sign(
    { tenantId, sub: req.user?.sub, purpose: 'gsc-oauth', nonce: nonceOzeti(nonce), jti },
    env.JWT_SECRET,
    { expiresIn: STATE_TTL },
  );
  cerezYaz(res, { ad: cerezAdi(STATE_CEREZ_ADI, jti), yol: STATE_CEREZ_YOLU, deger: nonce, saniye: 600 });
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
    claims = jwt.verify(String(state || ''), env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError('Geçersiz veya süresi dolmuş OAuth state.', 400);
  }
  if (claims?.purpose !== 'gsc-oauth' || !claims?.tenantId) {
    throw new AppError('Geçersiz OAuth state.', 400);
  }
  /* ⚠️⚠️ ÇEREZ OKUNUP HER HÂLDE SİLİNİYOR: başarısız denemede de tek
     kullanımlık kalsın, yoksa saldırgan aynı çerezle tekrar deneyebilirdi. */
  const stateNonce = cerezOku(req, cerezAdi(STATE_CEREZ_ADI, claims.jti));
  cerezSil(res, { ad: cerezAdi(STATE_CEREZ_ADI, claims.jti), yol: STATE_CEREZ_YOLU });
  /* Bu tarayıcı bu bağlantıyı gerçekten başlattı mı? Gerekçe `STATE_CEREZ_ADI`de.
     ⚠️⚠️ RET DE YÖNLENDİRME, `throw` DEĞİL (08-20 denetim bulgusu). Burası bir
        ÜST DÜZEY tarayıcı gezinmesinin hedefi: fırlatmak kullanıcıya ham JSON
        gösteriyordu. Aynı fonksiyondaki diğer başarısızlık dalları zaten
        `appReturn` ile panele dönüyor. Meşru senaryo da var: consentUrl'i başka
        bir tarayıcı profilinde açmak (property başka bir Google hesabındaysa
        yaygın). Artık panelde sebebi yazan bir ekrana dönüyor. */
  if (!nonceEslesiyorMu(claims.nonce, stateNonce)) {
    logger.warn('[gsc] state bu tarayıcıya ait değil, bağlantı reddedildi', { tenantId: claims.tenantId });
    return res.redirect(302, appReturn(claims.tenantId, 'state'));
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
  const { tenantId } = req.params;
  const result = await syncTenantGscIndex(tenantId);
  if (!result.ok) {
    const map = {
      not_configured: [503, 'Search Console yapılandırılmamış.'],
      not_connected: [404, 'Önce Search Console bağlanmalı.'],
      no_property: [409, 'Bağlı bir property yok; yeniden bağlanın.'],
      no_tenant_url: [409, 'Tenant website URL’i eksik.'],
      error: [502, `Search Console senkron hatası: ${result.error || ''}`.trim()],
    };
    const [status, message] = map[result.reason] || [500, 'Senkron başarısız.'];
    throw new AppError(message, status);
  }
  res.status(200).json({ error: false, summary: result.summary, signal: gscSignal(result.summary, { connected: true }) });
}

export async function gscDisconnect(req, res) {
  const { tenantId } = req.params;
  const existing = await prisma.gscConnection.findUnique({ where: { tenantId } });
  if (existing) {
    // Token'ı Google'da da İPTAL et — yalnız DB satırını silmek erişimi Google tarafında
    // CANLI bırakır (kullanıcı "kaldırdım" sanır ama refresh token geçerli kalır). Best-effort:
    // revoke başarısızsa (ağ/zaten-iptal) yine de DB'den sil (kullanıcı eylemi bloklanmaz).
    try {
      if (isEncryptionConfigured() && existing.refreshTokenEnc) {
        const ok = await oauth.revokeToken(decryptSecret(existing.refreshTokenEnc));
        if (!ok) logger.warn('[gsc] Google revoke beklenmeyen yanıt verdi', { tenantId });
      }
    } catch (err) {
      logger.warn('[gsc] Google token revoke başarısız (DB satırı yine siliniyor)', { tenantId, error: err.message });
    }
    await prisma.gscConnection.delete({ where: { tenantId } });
  }
  logger.info('[gsc] bağlantı kaldırıldı', { tenantId });
  res.status(200).json({ error: false, disconnected: true });
}

export default { gscConnect, gscCallback, gscStatus, gscSync, gscDisconnect };
