/**
 * CORS allowlist (middleware/cors.js). Varsayılan boş → cross-origin yok;
 * yalnız allowlist'teki origin yansıtılır; preflight izinsizse ACAO'suz 204.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCorsMiddleware, parseAllowedOrigins } from '../middleware/cors.js';

function mock(method = 'GET', origin) {
  const headers = {};
  let statusCode = null;
  let ended = false;
  let nextCalled = false;
  const req = { method, headers: origin ? { origin } : {} };
  const res = {
    setHeader(k, v) { headers[k] = v; },
    getHeader(k) { return headers[k]; },
    status(c) { statusCode = c; return res; },
    end() { ended = true; return res; },
  };
  const next = () => { nextCalled = true; };
  return { req, res, next, headers, get statusCode() { return statusCode; }, get ended() { return ended; }, get nextCalled() { return nextCalled; } };
}

const APP = 'https://app.okamihub.com';

test('parseAllowedOrigins: virgül/boşluk ayrıştırır, boşları atar', () => {
  assert.deepEqual(parseAllowedOrigins('https://a.com, https://b.com ,,'), ['https://a.com', 'https://b.com']);
  assert.deepEqual(parseAllowedOrigins(''), []);
  assert.deepEqual(parseAllowedOrigins(undefined), []);
});

test('boş allowlist: origin gelse bile ACAO yazılmaz (same-origin korunur)', () => {
  const cors = createCorsMiddleware('');
  const m = mock('GET', APP);
  cors(m.req, m.res, m.next);
  assert.equal(m.headers['Access-Control-Allow-Origin'], undefined);
  assert.ok(m.nextCalled);
});

test('origin yoksa (same-origin/sunucu-sunucu) dokunmaz, next çağrılır', () => {
  const cors = createCorsMiddleware([APP]);
  const m = mock('GET'); // Origin header yok
  cors(m.req, m.res, m.next);
  assert.equal(m.headers['Access-Control-Allow-Origin'], undefined);
  assert.ok(m.nextCalled);
});

test('izinli origin: ACAO=origin + Vary + methods/headers yansıtılır, next çağrılır', () => {
  const cors = createCorsMiddleware([APP]);
  const m = mock('GET', APP);
  cors(m.req, m.res, m.next);
  assert.equal(m.headers['Access-Control-Allow-Origin'], APP);
  assert.equal(m.headers['Vary'], 'Origin');
  assert.match(m.headers['Access-Control-Allow-Methods'], /GET/);
  assert.match(m.headers['Access-Control-Allow-Headers'], /Authorization/);
  assert.match(m.headers['Access-Control-Allow-Headers'], /x-edge-key/);
  assert.ok(m.nextCalled);
  // Cookie kullanılmadığı için credentials başlığı GÖNDERİLMEZ.
  assert.equal(m.headers['Access-Control-Allow-Credentials'], undefined);
});

test('izinsiz origin: ACAO yazılmaz (tarayıcı bloklar), next yine çağrılır', () => {
  const cors = createCorsMiddleware([APP]);
  const m = mock('GET', 'https://evil.com');
  cors(m.req, m.res, m.next);
  assert.equal(m.headers['Access-Control-Allow-Origin'], undefined);
  assert.ok(m.nextCalled);
});

test('preflight (OPTIONS) izinli origin: 204 + ACAO, next çağrılmaz', () => {
  const cors = createCorsMiddleware([APP]);
  const m = mock('OPTIONS', APP);
  cors(m.req, m.res, m.next);
  assert.equal(m.statusCode, 204);
  assert.ok(m.ended);
  assert.equal(m.headers['Access-Control-Allow-Origin'], APP);
  assert.equal(m.nextCalled, false);
});

test('preflight (OPTIONS) izinsiz origin: 204 ama ACAO YOK (tarayıcı reddeder)', () => {
  const cors = createCorsMiddleware([APP]);
  const m = mock('OPTIONS', 'https://evil.com');
  cors(m.req, m.res, m.next);
  assert.equal(m.statusCode, 204);
  assert.equal(m.headers['Access-Control-Allow-Origin'], undefined);
});
