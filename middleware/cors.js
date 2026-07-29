/**
 * Bilinçli CORS allowlist.
 *
 * Şu an API + frontend (landing, app.html) AYNI origin'den servis ediliyor →
 * CORS gerekmez. Bu yüzden allowlist VARSAYILAN BOŞ: hiçbir cross-origin'e
 * `Access-Control-Allow-Origin` yazılmaz → tarayıcı tarayıcı-kaynaklı çapraz
 * okumaları bloklar (mevcut davranış birebir korunur, `*` AÇILMAZ).
 *
 * İleride AYRI bir frontend/origin eklersen `CORS_ALLOWED_ORIGINS` env'ine
 * (virgülle ayrılmış tam origin'ler, örn. "https://app.okamihub.com") ekle →
 * yalnız o origin'lere izin verilir (origin'i yansıtır, `*` kullanmaz).
 *
 * Not: API kimlik doğrulaması Bearer JWT + x-edge-key başlıklarıyla → cookie YOK,
 * bu yüzden `Access-Control-Allow-Credentials` GÖNDERİLMEZ (gerekmiyor + daha güvenli).
 * Edge beacon/asset uçları sunucu-sunucu (WP/Cloudflare) çağrılır, Origin yollamaz
 * → CORS onları etkilemez.
 */

const ALLOWED_METHODS = 'GET,POST,PATCH,DELETE,OPTIONS';
const ALLOWED_HEADERS = 'Content-Type, Authorization, x-edge-key, x-health-token';

/** "a, b ,," → ['a','b'] (boşları ayıkla). */
export function parseAllowedOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/**
 * Allowlist'li CORS middleware üretir. Origin yoksa (same-origin/sunucu-sunucu)
 * dokunmaz; izinli origin'e başlıkları yansıtır; izinsiz origin'e başlık YAZMAZ
 * (tarayıcı bloklar). OPTIONS preflight'ı (Origin'liyse) gövde parse etmeden 204 keser.
 */
export function createCorsMiddleware(allowedOrigins = []) {
  const allow = new Set(parseAllowedOrigins(Array.isArray(allowedOrigins) ? allowedOrigins.join(',') : allowedOrigins));
  return function cors(req, res, next) {
    const origin = req.headers?.origin;
    if (origin && allow.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.setHeader('Access-Control-Max-Age', '600');
    }
    // Preflight yalnız tarayıcı-kaynaklı çapraz isteklerde gelir (Origin var).
    // İzinsizse de 204 döneriz ama ACAO yok → tarayıcı asıl isteği reddeder.
    if (req.method === 'OPTIONS' && origin) {
      return res.status(204).end();
    }
    return next();
  };
}

export default { createCorsMiddleware, parseAllowedOrigins };
