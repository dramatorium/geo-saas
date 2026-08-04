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

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      // default-src BİLİNÇLİ tanımsız (img/connect/media kısıtsız kalsın → kırılma yok).
      // Symbol ile helmet'e "default-src'yi bilerek koymuyorum" denir.
      'default-src': helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
      /* Google Ads etiketi (AW-18344712328) için ÜÇ origin gerekiyor — ölçüldü,
         tahmin değil: tarayıcı konsolu yalnız googletagmanager açıkken
         "Refused to load googleads.g.doubleclick.net" verdi.
           googletagmanager      → gtag/js yükleyicisi
           googleads.g.doubleclick.net → dönüşüm / yeniden pazarlama script'i
           www.googleadservices.com    → dönüşüm ölçümü (Ads'in ikinci yolu)
         ⚠️ 'unsafe-inline' BİLEREK EKLENMEDİ. Google'ın verdiği inline başlatma
            bloğu same-origin /gtag-init.js'e taşındı; politika katı kalıyor. */
      'script-src': [
        "'self'",
        'https://www.googletagmanager.com',
        'https://googleads.g.doubleclick.net',
        'https://www.googleadservices.com',
      ],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'base-uri': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'self'"],
      'form-action': ["'self'"],
    },
  },
});

export default securityHeaders;
