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
 * CSP — GÜVENLİ ALT-KÜME (useDefaults:false): yalnız script/style YÜRÜTMESİNE
 * dokunmayan ama gerçek değer katan yönergeleri zorlarız:
 *   - base-uri 'self'      → enjekte <base href> ile XSS eskalasyonu engellenir
 *   - object-src 'none'    → <object>/<embed>/Flash eklenti vektörü kapatılır
 *   - frame-ancestors 'self' → clickjacking (X-Frame-Options'ın CSP karşılığı)
 *   - form-action 'self'   → enjekte <form> ile dış-origin kimlik sızıntısı engellenir
 * script-src/style-src BİLİNÇLİ olarak TANIMSIZ (kısıtsız): panel Tailwind Play
 * CDN'i kullanıyor → runtime'da CSS derlemek için 'unsafe-eval' + inline
 * <script>/<style> gerekir. Katı CSP paneli kırar; gevşek (unsafe-*) CSP ise
 * XSS koruması sağlamaz (güvenlik tiyatrosu). Tam script-CSP için frontend'in
 * build/nonce'a taşınması gerekir → ayrı iş. Bu alt-küme hiçbir şeyi kırmaz.
 */

import helmet from 'helmet';

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      // default-src/script-src/style-src BİLİNÇLİ tanımsız (Tailwind Play CDN +
      // inline script/style kırılmasın). Symbol ile helmet'e "default-src'yi
      // bilerek koymuyorum" denir (aksi halde helmet boot'ta hata fırlatır).
      'default-src': helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
      'base-uri': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'self'"],
      'form-action': ["'self'"],
    },
  },
});

export default securityHeaders;
