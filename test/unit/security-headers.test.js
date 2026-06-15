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
  // CSP — güvenli alt-küme aktif: base-uri/object-src/frame-ancestors/form-action.
  // script-src/style-src/default-src BİLİNÇLİ tanımsız (Tailwind Play CDN paneli kırmasın).
  const csp = String(res.getHeader('content-security-policy') || '');
  assert.ok(csp, 'CSP başlığı set olmalı');
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.doesNotMatch(csp, /script-src/, 'script-src kısıtlanmamalı (panel kırılır)');
  assert.doesNotMatch(csp, /default-src/, 'default-src konmamalı');
});
