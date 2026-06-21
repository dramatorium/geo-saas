/**
 * Google OAuth2 — saf yardımcılar (Search Console erişimi için).
 *
 * `googleapis` SDK'sı (yüzlerce bağımlılık) yerine ham OAuth2 + REST kullanılır;
 * gerçek HTTP çağrıları Faz 2'de axios ile yapılır. Buradaki fonksiyonlar SAF:
 * URL/gövde kurar, yanıt parse eder — kolay test edilir.
 */

import env from '../../config/env.js';

export const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
// DELETE bağlantıda token'ı Google'da gerçekten iptal etmek için (yalnız DB satırını
// silmek erişimi Google tarafında canlı bırakır). POST ?token=… → 200 iptal / 400 zaten geçersiz.
export const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
// Yalnız OKUMA: Search Console verisini okuruz, değiştirmeyiz.
export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

/**
 * Google'da bir refresh/access token'ı İPTAL eder (DELETE bağlantıda gerçek iptal).
 * Best-effort/idempotent: 200 = iptal edildi; 400 = zaten geçersiz/iptal → ikisi de OK.
 * `fetchFn` enjekte edilebilir → birim testi ağsız + hızlı.
 * @returns {Promise<boolean>}
 */
export async function revokeToken(token, { fetchFn = fetch } = {}) {
  if (!token) return false;
  const res = await fetchFn(REVOKE_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
  });
  return Boolean(res?.ok) || res?.status === 400;
}

/** Redirect URI: açık env varsa onu, yoksa AUTH_PUBLIC_BASE_URL'den türetir. */
export function resolveRedirectUri() {
  if (env.GOOGLE_OAUTH_REDIRECT_URI) return env.GOOGLE_OAUTH_REDIRECT_URI;
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/api/v1/gsc/oauth/callback`;
}

/** GSC OAuth tam yapılandırıldı mı? (client id+secret) */
export function isOAuthConfigured() {
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
}

/**
 * Kullanıcının yönlendirileceği Google onay (consent) URL'ini kurar.
 * access_type=offline + prompt=consent → her seferinde refresh_token döner.
 */
export function buildConsentUrl({ clientId, redirectUri, state, scope = GSC_SCOPE } = {}) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
  });
  if (state) params.set('state', state);
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

/** code → token değişimi için POST gövdesi (application/x-www-form-urlencoded). */
export function buildTokenExchangeBody({ code, clientId, clientSecret, redirectUri } = {}) {
  return new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
}

/** refresh_token → yeni access_token için POST gövdesi. */
export function buildRefreshBody({ refreshToken, clientId, clientSecret } = {}) {
  return new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
  });
}

/** Google token yanıtını normalize eder. expiresAt = şimdi + expires_in. */
export function parseTokenResponse(data = {}, now = Date.now()) {
  if (!data || typeof data !== 'object') throw new Error('gsc oauth: boş token yanıtı.');
  const expiresInSec = Number(data.expires_in) || 0;
  return {
    accessToken: data.access_token || null,
    refreshToken: data.refresh_token || null, // refresh akışında dönmeyebilir
    scope: data.scope || null,
    tokenType: data.token_type || null,
    expiresAt: expiresInSec ? new Date(now + expiresInSec * 1000).toISOString() : null,
  };
}

export default {
  AUTH_ENDPOINT,
  TOKEN_ENDPOINT,
  GSC_SCOPE,
  resolveRedirectUri,
  isOAuthConfigured,
  buildConsentUrl,
  buildTokenExchangeBody,
  buildRefreshBody,
  parseTokenResponse,
};
