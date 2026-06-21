/**
 * Güvenlik başlıkları (helmet). Tüm yanıtlara uygulanır.
 *
 * Aktif (helmet varsayılanları):
 *   - X-Frame-Options: SAMEORIGIN  → clickjacking (panel iframe'e gömülemez)
 *   - X-Content-Type-Options: nosniff → MIME sniffing
 *   - Strict-Transport-Security (HSTS) → https zorlaması (Caddy TLS sonlandırır)
 *   - Referrer-Policy: no-referrer
 *   - X-Powered-By kaldırılır (bilgi sızıntısı), COOP/CORP same-origin, vb.
 *
 * CSP — SIKILAŞTIRILMIŞ (useDefaults:false). Tailwind Play CDN STATİK derlemeye
 * taşındı (npm run build:css → /tailwind.css) ve TÜM inline <script>'ler harici
 * dosyalara alındı (theme-init.js / landing.js / app.js) → artık katı script-src
 * mümkün:
 *   - script-src 'self'    → SADECE same-origin script; inline/eval/dış-origin BLOKLU
 *                            (enjekte <script> / eval XSS vektörü kapanır — gerçek kazanç)
 *   - style-src 'self' 'unsafe-inline' + fonts.googleapis.com → inline <style>/style=
 *     attribute'ları (57+ kullanım) JS çalıştıramaz → düşük risk; Google Fonts CSS izinli
 *   - font-src 'self' fonts.gstatic.com → font dosyaları
 *   - base-uri 'self'      → enjekte <base href> ile XSS eskalasyonu engellenir
 *   - object-src 'none'    → <object>/<embed>/Flash eklenti vektörü kapatılır
 *   - frame-ancestors 'self' → clickjacking (X-Frame-Options'ın CSP karşılığı)
 *   - form-action 'self'   → enjekte <form> ile dış-origin kimlik sızıntısı engellenir
 * default-src BİLİNÇLİ TANIMSIZ: belirtilmeyen yönergeler (img/connect/media)
 * kısıtsız kalsın → mevcut davranış (GA4 köprüsü, dış görseller vb.) bozulmaz.
 * JSON-LD (<script type="application/ld+json">) veri bloğudur → script-src'den muaf.
 */

import helmet from 'helmet';

const STRICT_DIRECTIVES = {
  // default-src BİLİNÇLİ tanımsız (img/connect/media kısıtsız kalsın → kırılma yok).
  // Symbol ile helmet'e "default-src'yi bilerek koymuyorum" denir.
  'default-src': helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
  'script-src': ["'self'"],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'self'"],
  'form-action': ["'self'"],
};
const strict = helmet({ contentSecurityPolicy: { useDefaults: false, directives: STRICT_DIRECTIVES } });

// Prototip scratch dosyaları (public/prototype-*.html) tek-dosya + inline <script>/onclick ile
// HIZLI iterasyon için tutulur; sıkı `script-src 'self'` bunları bloklardı (JS ölü → içerik JS
// ile basıldığından sayfa BOŞ görünür). YALNIZ bu yollarda script-src'ye 'unsafe-inline' ekle —
// mock-veri, hassas veri YOK → düşük risk. Gerçek app (app.html/index.html) SIKI kalır.
// Prototip production'a port edilip JS harici alınınca bu istisna SİLİNİR.
const PROTOTYPE_RE = /^\/prototype-[\w-]*\.html$/;
const relaxed = helmet({ contentSecurityPolicy: { useDefaults: false,
  directives: { ...STRICT_DIRECTIVES, 'script-src': ["'self'", "'unsafe-inline'"] } } });

/** Yola göre CSP seç: prototip scratch → gevşek (inline JS), gerçek app → sıkı. */
export function securityHeaders(req, res, next) {
  const path = req.path || req.url || '';
  return (PROTOTYPE_RE.test(path) ? relaxed : strict)(req, res, next);
}

export default securityHeaders;
