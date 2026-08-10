/**
 * Güvenlik başlıkları (helmet) — clickjacking/nosniff/HSTS aktif + CSP güvenli alt-küme.
 * Server'ı boot etmeden middleware'i mock res ile çağırıp başlıkları doğrular.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('securityHeaders: clickjacking + nosniff + HSTS + referrer; CSP alt-küme; next çağrılır', () => {
  const res = mockRes();
  let nexted = false;
  securityHeaders({ method: 'GET', headers: {}, secure: true }, res, () => { nexted = true; });

  assert.equal(nexted, true);
  assert.equal(res.getHeader('x-frame-options'), 'SAMEORIGIN');     // clickjacking
  assert.equal(res.getHeader('x-content-type-options'), 'nosniff'); // MIME sniffing
  assert.ok(res.getHeader('strict-transport-security'), 'HSTS set olmalı');
  assert.match(String(res.getHeader('referrer-policy') || ''), /no-referrer/);
  // CSP — SIKILAŞTIRILMIŞ: Tailwind statik derlemeye + inline script'ler harici dosyalara
  // taşındı → katı script-src 'self' (inline/eval/dış-origin bloklu) mümkün.
  const csp = String(res.getHeader('content-security-policy') || '');
  assert.ok(csp, 'CSP başlığı set olmalı');
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /script-src 'self'/, 'script-src self ile kısıtlı (inline/eval/dış-origin bloklu)');
  /* ⚠️ İYZİCO İSTİSNASI KİLİTLİ: gömülü abonelik formu satır-içi `iyziInit`
     bloğuyla başlıyor ve bundle'ı dış origin'den indiriyor. Bunlar CSP'de
     karşılanmazsa checkout SESSİZCE açılmaz (08-10'da canlıda ölçüldü) —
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

test('cspNonce: her istekte FARKLI nonce üretir (sabit nonce = nonce yok)', () => {
  const a = { locals: {} };
  const b = { locals: {} };
  cspNonce({}, a, () => {});
  cspNonce({}, b, () => {});
  assert.ok(a.locals.cspNonce && b.locals.cspNonce, 'nonce üretilmeli');
  assert.notEqual(a.locals.cspNonce, b.locals.cspNonce, 'nonce istekler arasında tekrarlanmamalı');
  assert.ok(a.locals.cspNonce.length >= 16, 'nonce yeterince uzun olmalı');
});
