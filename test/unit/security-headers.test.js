/**
 * Güvenlik başlıkları (helmet) — clickjacking/nosniff/HSTS aktif + CSP güvenli alt-küme.
 * Server'ı boot etmeden middleware'i mock res ile çağırıp başlıkları doğrular.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import securityHeaders from '../../middleware/securityHeaders.js';

function mockRes() {
  const headers = {};
  return {
    headers,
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
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/, 'script-src unsafe-inline İÇERMEMELİ (XSS koruması)');
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-eval/, 'script-src unsafe-eval İÇERMEMELİ');
  assert.match(csp, /style-src 'self' 'unsafe-inline'/, 'style-src inline stiller için (düşük risk)');
  assert.match(csp, /font-src 'self'/);
  assert.doesNotMatch(csp, /default-src/, 'default-src konmamalı (img/connect kısıtsız)');
});

test('securityHeaders: /prototype-*.html scratch → script-src unsafe-inline (yalnız bu yollar)', () => {
  const res = mockRes();
  securityHeaders({ method: 'GET', headers: {}, secure: true, path: '/prototype-v2-panel-sites.html' }, res, () => {});
  const csp = String(res.getHeader('content-security-policy') || '');
  assert.match(csp, /script-src[^;]*'unsafe-inline'/, 'prototip yolunda inline script izinli (tek-dosya scratch)');
});

test('securityHeaders: gerçek app yolu prototip istisnasından ETKİLENMEZ (sıkı kalır)', () => {
  const res = mockRes();
  securityHeaders({ method: 'GET', headers: {}, secure: true, path: '/app.html' }, res, () => {});
  const csp = String(res.getHeader('content-security-policy') || '');
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/, 'app.html sıkı script-src korunmalı');
});
