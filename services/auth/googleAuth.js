/**
 * Google ile kaydol/giriş — OAuth2 "authorization code" akışı.
 *
 * ⚠️⚠️ SIFIRDAN KURULMADI. `services/gsc/oauth.js` zaten ham OAuth2 + REST
 *    kullanıyor (`googleapis` SDK'sı bilerek alınmamış, yüzlerce bağımlılık) ve
 *    `buildTokenExchangeBody` iki akışta da BİREBİR aynı. Yeni bağımlılık yok.
 *
 * ⚠️⚠️ AMA ONAY URL'İ YENİDEN KULLANILMADI, GEREKÇESİ VAR. GSC'nin
 *    `buildConsentUrl`i `access_type=offline` + `prompt=consent` sabitliyor,
 *    çünkü orada REFRESH TOKEN şart (haftalık nöbet kullanıcı yokken senkron
 *    ediyor). Girişte refresh token'a ihtiyacımız YOK: kimliği bir kez okuyup
 *    kendi oturumumuzu açıyoruz. O iki parametreyi girişte kullanmak iki zarar
 *    verirdi: (a) `prompt=consent` her girişte onay ekranını yeniden gösterir,
 *    yani "tek tıkla gir" vaadi bozulur; (b) istemediğimiz bir refresh token
 *    alıp saklamadan çöpe atarız, yani gereksiz bir yetki penceresi açarız.
 *
 * ⚠️ KİMLİK `id_token` YERİNE `userinfo`DAN OKUNUYOR. `id_token`ı doğrulamak
 *    Google'ın JWKS anahtarlarını çekip önbelleklemeyi ve imza doğrulamasını
 *    gerektirir; bu, doğrulamayı ATLAMA riski olan fazladan bir yüzey demek.
 *    `userinfo` çağrısı sunucudan sunucuya, TLS üzerinde ve az önce Google'dan
 *    aldığımız access token ile yapılıyor: kimliğin kaynağı yine Google.
 */

import axios from 'axios';
import env from '../../config/env.js';
import { TOKEN_ENDPOINT, buildTokenExchangeBody } from '../gsc/oauth.js';

export const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

/** Giriş için istenen kapsam. Search Console kapsamıyla ilgisi YOK. */
export const LOGIN_SCOPE = 'openid email profile';

/** Google'a giden isteklerin zaman aşımı (ms). */
const ISTEK_ZAMAN_ASIMI = 10_000;

/**
 * Girişe ait redirect URI.
 *
 * ⚠️⚠️ GSC'ninkiyle AYNI OLAMAZ: Google `code`u yalnız isteği başlatan
 *    `redirect_uri`ye geri veriyor ve iki akış BAŞKA uçlara düşüyor. Tek URI
 *    kullanılsaydı giriş denemesi GSC callback'ine düşer, oradaki `state`
 *    `purpose:'gsc-oauth'` beklediği için 400 alırdı.
 */
export function resolveLoginRedirectUri() {
  if (env.GOOGLE_LOGIN_REDIRECT_URI) return env.GOOGLE_LOGIN_REDIRECT_URI;
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/api/auth/google/callback`;
}

/**
 * Google ile giriş açık mı?
 *
 * ⚠️ Redirect URI ARANMIYOR: yoksa `AUTH_PUBLIC_BASE_URL`den türetiliyor.
 *    Aranan yalnız istemci kimliği ve sırrı, çünkü onlarsız akış hiç
 *    başlayamaz. Bu bayrak panelin düğmeyi ÇİZİP çizmeyeceğini de belirliyor:
 *    anahtar yoksa düğme hiç basılmıyor (çalışmayan düğme göstermiyoruz).
 */
export function isGoogleLoginConfigured() {
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
}

/**
 * Kullanıcının yönlendirileceği Google onay URL'i.
 * @param {{state:string, redirectUri?:string, clientId?:string, loginHint?:string}} opts
 */
export function buildLoginConsentUrl({
  state,
  redirectUri = resolveLoginRedirectUri(),
  clientId = env.GOOGLE_OAUTH_CLIENT_ID,
  loginHint = null,
} = {}) {
  const params = new URLSearchParams({
    client_id: clientId || '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: LOGIN_SCOPE,
    /* ⚠️ `online`: refresh token istemiyoruz (yukarıdaki gerekçe). */
    access_type: 'online',
    /* ⚠️ `select_account`: `consent` DEĞİL. Kullanıcı hangi Google hesabıyla
       gireceğini seçebilsin ama daha önce verdiği izin her seferinde yeniden
       sorulmasın. Tarayıcıda tek hesap varsa Google bu ekranı da atlıyor. */
    prompt: 'select_account',
  });
  if (state) params.set('state', state);
  /* Kullanıcı e-postasını zaten yazdıysa Google'a ipucu veriyoruz; yalnız
     kolaylık, güvenlik kararı DEĞİL (kimliği yine Google söylüyor). */
  if (loginHint) params.set('login_hint', loginHint);
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

/**
 * Google userinfo yanıtını ürünün kullandığı şekle indirger. SAF.
 *
 * ⚠️⚠️ `email_verified` ZORUNLU VE BU KAPININ TAMAMI. Google Workspace
 *    hesaplarında doğrulanmamış e-posta mümkün; doğrulanmamış bir adresi kabul
 *    etmek, "Google e-postayı doğruladı" varsayımına dayanan TÜM hesap bağlama
 *    mantığını çürütür ve başkasının hesabına girme yolu açar.
 * @returns {{ok:true, sub, email, name, picture}|{ok:false, kod:string}}
 */
export function normalizeGoogleProfile(raw = {}) {
  const sub = typeof raw.sub === 'string' ? raw.sub.trim() : '';
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (!sub) return { ok: false, kod: 'GOOGLE_SUB_YOK' };
  if (!email) return { ok: false, kod: 'GOOGLE_EPOSTA_YOK' };
  /* ⚠️ `=== true` şart: Google bu alanı bazen dize ("true") gönderiyor ve
     `Boolean('false')` da `true`dur. Gevşek kontrol kapıyı tamamen açardı. */
  if (raw.email_verified !== true && raw.email_verified !== 'true') {
    return { ok: false, kod: 'GOOGLE_EPOSTA_DOGRULANMAMIS' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  const picture = typeof raw.picture === 'string' && /^https:\/\//.test(raw.picture)
    ? raw.picture.slice(0, 500)
    : null;
  return { ok: true, sub, email, name, picture };
}

/**
 * `code` → Google profili. Ağ yapan tek fonksiyon; `requestFn` enjekte
 * edilebilir olduğu için testler ağsız koşuyor.
 *
 * @param {string} code Google'ın callback'te verdiği tek kullanımlık kod
 * @returns {Promise<{ok:true, sub, email, name, picture}|{ok:false, kod, detay?}>}
 */
export async function exchangeCodeForGoogleProfile(code, {
  requestFn = axios,
  redirectUri = resolveLoginRedirectUri(),
  clientId = env.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET,
} = {}) {
  if (!code) return { ok: false, kod: 'KOD_YOK' };
  if (!clientId || !clientSecret) return { ok: false, kod: 'YAPILANDIRILMAMIS' };

  let accessToken = '';
  try {
    const body = buildTokenExchangeBody({ code, clientId, clientSecret, redirectUri });
    const { data } = await requestFn.post(TOKEN_ENDPOINT, body.toString(), {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      timeout: ISTEK_ZAMAN_ASIMI,
    });
    accessToken = typeof data?.access_token === 'string' ? data.access_token : '';
  } catch (err) {
    /* ⚠️ SAĞLAYICI METNİ İSTEMCİYE GİTMİYOR, yalnız koda dönüşüyor: Google'ın
       hata gövdesi istemci kimliği gibi yapılandırma ayrıntısı taşıyabiliyor.
       Ayrıntı çağıranın log'una bırakılıyor. */
    return { ok: false, kod: 'TOKEN_TAKASI_BASARISIZ', detay: err?.message || '' };
  }
  if (!accessToken) return { ok: false, kod: 'TOKEN_TAKASI_BASARISIZ' };

  try {
    const { data } = await requestFn.get(USERINFO_ENDPOINT, {
      headers: { authorization: `Bearer ${accessToken}` },
      timeout: ISTEK_ZAMAN_ASIMI,
    });
    return normalizeGoogleProfile(data || {});
  } catch (err) {
    return { ok: false, kod: 'PROFIL_OKUNAMADI', detay: err?.message || '' };
  }
}

export default {
  AUTH_ENDPOINT,
  USERINFO_ENDPOINT,
  LOGIN_SCOPE,
  resolveLoginRedirectUri,
  isGoogleLoginConfigured,
  buildLoginConsentUrl,
  normalizeGoogleProfile,
  exchangeCodeForGoogleProfile,
};
