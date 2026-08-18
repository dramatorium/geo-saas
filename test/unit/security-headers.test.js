/**
 * Güvenlik başlıkları (helmet): clickjacking/nosniff aktif + EXPRESS'İN SIKI CSP'si.
 * Server'ı boot etmeden middleware'i mock res ile çağırıp başlıkları doğrular.
 *
 * ⚠️⚠️ İKİ AYRI CSP VAR, KARIŞTIRMA (bu dosya YALNIZ birincisini ölçer):
 *    1) EXPRESS (middleware/securityHeaders.js) = SIKI politika. Panel, /login,
 *       /odeme, /api/*, /r/* bu başlığı alır. İçinde `script-src 'self'` +
 *       İSTEK BAŞINA NONCE + iyzico ve Google Ads origin'leri, ayrıca
 *       `style-src 'self' 'unsafe-inline'` ve `font-src` var.
 *    2) LANDING (landing/next.config.ts `headers()`) = DÖRT YÖNERGELİK ALT-KÜME:
 *       `base-uri 'self'; object-src 'none'; frame-ancestors 'self';
 *       form-action 'self'`. script-src/style-src BİLEREK YOK (Next kendi
 *       inline bootstrap'ını basıyor; nonce'suz script-src sayfayı kırardı).
 *    "Güvenli alt-küme" tanımı LANDING'e aittir; Express'inki için kullanma.
 *    Bir sonraki okuyucu "Express'te script-src yok" sanırsa yanlış karar verir.
 *
 * ⚠️ HSTS BURADA ARTIK BEKLENMİYOR (08-14): TLS'i Caddy sonlandırıyor ve HSTS'i
 *    o yazıyor. İkisi birden yazınca canlıda ÇAKIŞAN çift başlık ölçüldü
 *    (Caddy `max-age=31536000`, helmet `...; includeSubDomains`); Caddyfile
 *    `includeSubDomains`i bilerek koymuyor. Gerekçe securityHeaders.js başında.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import securityHeaders, { cspNonce } from '../../middleware/securityHeaders.js';

function mockRes() {
  const headers = {};
  return {
    headers,
    locals: {},
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    removeHeader(k) { delete headers[String(k).toLowerCase()]; },
  };
}

test('securityHeaders: clickjacking + nosniff + referrer; HSTS YOK (tek kaynak Caddy); Express CSP\'si SIKI', () => {
  const res = mockRes();
  let nexted = false;
  securityHeaders({ method: 'GET', headers: {}, secure: true }, res, () => { nexted = true; });

  assert.equal(nexted, true);
  assert.equal(res.getHeader('x-frame-options'), 'SAMEORIGIN');     // clickjacking
  assert.equal(res.getHeader('x-content-type-options'), 'nosniff'); // MIME sniffing
  /* ⚠️⚠️ HSTS'i helmet YAZMAMALI. Canlıda iki başlık birden ölçüldü ve
     değerleri çelişiyordu; RFC 6797 gereği tarayıcı yalnız İLKİNİ işler, yani
     hangi politikanın geçerli olduğu proxy sırasına kalıyordu. Tek kaynak:
     Caddyfile. Bu satırı "eksik" sanıp geri çevirme. */
  assert.equal(res.getHeader('strict-transport-security'), undefined, 'HSTS Express tarafından yazılmamalı (Caddy yazıyor)');
  assert.match(String(res.getHeader('referrer-policy') || ''), /no-referrer/);
  /* CSP (EXPRESS TARAFI, SIKILAŞTIRILMIŞ): Tailwind statik derlemeye + inline
     script'ler harici dosyalara taşındı → katı `script-src 'self'` (inline/eval/
     dış-origin bloklu) mümkün oldu. Landing'in dört yönergelik alt-kümesiyle
     karıştırma; ayrımı dosya başında yazdım. */
  const csp = String(res.getHeader('content-security-policy') || '');
  assert.ok(csp, 'CSP başlığı set olmalı');
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /script-src 'self'/, 'script-src self ile kısıtlı (inline/eval/dış-origin bloklu)');
  /* ⚠️ İYZİCO İSTİSNASI KİLİTLİ: gömülü abonelik formu satır-içi `iyziInit`
     bloğuyla başlıyor ve bundle'ı dış origin'den indiriyor. Bunlar CSP'de
     karşılanmazsa checkout SESSİZCE açılmaz (08-10'da canlıda ölçüldü);
     ama karşılığı `unsafe-inline` DEĞİL, nonce olmalı. */
  assert.match(csp, /script-src[^;]*'nonce-/, 'script-src nonce taşımalı (iyzico satır-içi init)');
  assert.match(csp, /script-src[^;]*https:\/\/static\.iyzipay\.com/, 'canlı iyzico bundle origin\'i izinli olmalı');
  assert.match(csp, /script-src[^;]*https:\/\/sandbox-static\.iyzipay\.com/, 'sandbox iyzico bundle origin\'i izinli olmalı');
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/, 'script-src unsafe-inline İÇERMEMELİ (XSS koruması)');
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-eval/, 'script-src unsafe-eval İÇERMEMELİ');
  assert.match(csp, /style-src 'self' 'unsafe-inline'/, 'style-src inline stiller için (düşük risk)');
  assert.match(csp, /font-src 'self'/);
  assert.doesNotMatch(csp, /default-src/, 'default-src konmamalı (img/connect kısıtsız)');
});

test('LANDING: `x-powered-by` KAPALI (çatı sürümü sızmıyor)', () => {
  /* ⚠️ 08-18 güvenlik denetiminde canlıda ölçüldü: `/` yanıtı
     `x-powered-by: Next.js` döndürüyordu, Express tarafı ise helmet sayesinde
     dönmüyordu. Tek başına açık değil ama saldırgana hangi çatıyı
     kullandığımızı söylüyor ve bilinen çatı zafiyetlerini denemenin ilk adımı
     bu. İki yüzey de aynı davranmalı.
     ⚠️ Dosya METNİNDEN okunuyor çünkü `next.config.ts` TypeScript ve bu takım
        onu çalıştırmıyor; aynı yöntem bu depoda başka nöbetçilerde de var. */
  const kaynak = readFileSync(new URL('../../landing/next.config.ts', import.meta.url), 'utf8');
  assert.match(kaynak, /poweredByHeader:\s*false/, 'landing çatı sürümünü sızdırıyor');
});

test('cspNonce: her istekte FARKLI nonce üretir (sabit nonce = nonce yok)', () => {
  const a = { locals: {} };
  const b = { locals: {} };
  cspNonce({}, a, () => {});
  cspNonce({}, b, () => {});
  assert.ok(a.locals.cspNonce && b.locals.cspNonce, 'nonce üretilmeli');
  assert.notEqual(a.locals.cspNonce, b.locals.cspNonce, 'nonce istekler arasında tekrarlanmamalı');
  assert.ok(a.locals.cspNonce.length >= 16, 'nonce yeterince uzun olmalı');
});
