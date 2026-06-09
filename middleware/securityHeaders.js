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
 * CSP DEVRE DIŞI (bilinçli): panel Tailwind Play CDN'i kullanıyor — runtime'da
 * CSS derlemek için JS çalıştırır ('unsafe-eval') ve inline <script>/<style>
 * enjekte eder. Katı CSP paneli kırar; 'unsafe-inline'+'unsafe-eval' içeren
 * gevşek CSP ise XSS koruması sağlamaz (güvenlik tiyatrosu). Anlamlı CSP için
 * frontend'in build/nonce'a taşınması gerekir → ayrı iş olarak bırakıldı.
 */

import helmet from 'helmet';

export const securityHeaders = helmet({
  contentSecurityPolicy: false,
});

export default securityHeaders;
