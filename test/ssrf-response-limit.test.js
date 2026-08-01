/**
 * Regresyon: safeGet yanıt gövdesine HER ZAMAN bayt tavanı uygulamalı.
 *
 * Bulunduğu hâl (2026-08-01, otomatik vardiya): safeGet, çağıran `maxContentLength`
 * VERMEZSE anahtarı axios config'ine hiç koymuyordu. axios'ta varsayılan -1 = SINIRSIZ.
 * 14 çağırandan 9'u limit vermiyordu; bunların arasında `controllers/geoController.js`
 * içindeki `fetchHtml` de vardı — o da oturumsuz, kimlik doğrulamasız `POST /api/audit`
 * ucundan besleniyor. Saldırgan kendi sunucusundan devasa bir gövde akıtarak sunucu
 * belleğini tüketebilirdi; `apiWriteLimiter` (60sn'de 20 istek) yalnız istek SAYISINI
 * sınırlar, istek başına belleği değil.
 *
 * Bu testler hermetiktir: URL public bir IP LİTERALİ olduğundan assertPublicHttpUrl
 * DNS'e gitmez, axios.get de taklit edilir → ağa çıkılmaz.
 */

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import {
  resolveResponseLimit,
  MAX_RESPONSE_BYTES,
  safeGet,
} from '../services/ssrfGuard.js';

// net.isIP() true → assertPublicHttpUrl DNS çözümlemesini atlar (ağsız test).
const PUBLIC_IP_URL = 'http://93.184.216.34/sayfa';

async function captureAxiosConfig(run) {
  let seen = null;
  mock.method(axios, 'get', async (_url, cfg) => {
    seen = cfg;
    return { status: 200, data: '', headers: {} };
  });
  try {
    await run();
  } finally {
    mock.restoreAll();
  }
  return seen;
}

test('resolveResponseLimit: limit verilmezse sınırsız DEĞİL, tavana oturur', () => {
  const v = resolveResponseLimit(undefined);
  assert.equal(v, MAX_RESPONSE_BYTES);
  assert.ok(Number.isFinite(v), 'sonlu bir sayı olmalı');
  assert.notEqual(v, -1, 'axios "sınırsız" sentineli asla dönmemeli');
});

test('resolveResponseLimit: sayıya çevrilemeyen değerler tavana düşer', () => {
  // NOT: null ve [] burada DEĞİL — Number() ikisini de 0'a çevirir, yani "sonlu"durlar
  // ve tabana (64KB) kırpılırlar. O da güvenli taraf; aşağıdaki testte doğrulanıyor.
  for (const bad of [NaN, 'abc', {}, Infinity, -Infinity]) {
    assert.equal(resolveResponseLimit(bad), MAX_RESPONSE_BYTES, `başarısız girdi: ${String(bad)}`);
  }
});

test('resolveResponseLimit: açık limit [64KB, 8MB] aralığına kırpılır', () => {
  assert.equal(resolveResponseLimit(0), 64 * 1024, 'taban');
  assert.equal(resolveResponseLimit(null), 64 * 1024, 'null → 0 → taban (sınırsız DEĞİL)');
  assert.equal(resolveResponseLimit([]), 64 * 1024, '[] → 0 → taban');
  assert.equal(resolveResponseLimit(1024), 64 * 1024, 'tabanın altı tabana çekilir');
  assert.equal(resolveResponseLimit(256 * 1024), 256 * 1024, 'aralıktaki değer korunur');
  assert.equal(resolveResponseLimit(64 * 1024 * 1024), MAX_RESPONSE_BYTES, 'tavan');
});

test('safeGet: limit verilmeden çağrıldığında bile maxContentLength config’e konur', async () => {
  const cfg = await captureAxiosConfig(() => safeGet(PUBLIC_IP_URL));
  assert.ok(cfg, 'axios.get çağrılmış olmalı');
  assert.equal(cfg.maxContentLength, MAX_RESPONSE_BYTES);
  assert.notEqual(cfg.maxContentLength, -1);
  assert.notEqual(cfg.maxContentLength, undefined, 'anahtar atlanırsa axios sınırsıza döner');
});

test('safeGet: çağıranın verdiği daha küçük limit korunur', async () => {
  const cfg = await captureAxiosConfig(() => safeGet(PUBLIC_IP_URL, { maxContentLength: 256 * 1024 }));
  assert.equal(cfg.maxContentLength, 256 * 1024);
});

test('safeGet: tavanın üstündeki limit tavana kırpılır', async () => {
  const cfg = await captureAxiosConfig(() => safeGet(PUBLIC_IP_URL, { maxContentLength: 999 * 1024 * 1024 }));
  assert.equal(cfg.maxContentLength, MAX_RESPONSE_BYTES);
});

test('safeGet: SSRF korumaları bozulmadı (özel IP hâlâ reddedilir)', async () => {
  await assert.rejects(() => safeGet('http://127.0.0.1/'), /SSRF|Yerel|özel/i);
  await assert.rejects(() => safeGet('http://169.254.169.254/latest/meta-data/'), /SSRF|Yerel|özel/i);
  await assert.rejects(() => safeGet('file:///etc/passwd'), /http\/https/i);
});
