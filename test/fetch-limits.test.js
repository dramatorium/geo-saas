/**
 * İçerik tipine göre en-az-yetki fetch limitleri (FETCH_LIMITS).
 *
 * 8MB (MAX_RESPONSE_BYTES) bir EMNİYET SUPABIDIR, hedef değil: bir robots.txt'in
 * 8MB olmasının meşru bir sebebi yok. Beklenen boyutu bilinen çağrılar dar limit geçer.
 *
 * ⚠️ SESSİZ TUZAK: resolveResponseLimit tabanı 64KB'dir. Biri FETCH_LIMITS'e 1024 gibi
 * bir değer yazarsa hata ALMAZ — değer sessizce 64KB'ye yükseltilir ve yazılan niyet
 * kaybolur. Aşağıdaki "kırpılmadan geçer" testi tam olarak bunu yakalar.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FETCH_LIMITS,
  MAX_RESPONSE_BYTES,
  resolveResponseLimit,
} from '../services/ssrfGuard.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

test('FETCH_LIMITS: her değer sonlu, pozitif ve emniyet tavanının ALTINDA', () => {
  const entries = Object.entries(FETCH_LIMITS);
  assert.ok(entries.length >= 4, `beklenenden az limit tanımlı: ${entries.length}`);
  for (const [name, value] of entries) {
    assert.ok(Number.isFinite(value), `${name} sonlu olmalı`);
    assert.ok(value > 0, `${name} pozitif olmalı`);
    assert.ok(value < MAX_RESPONSE_BYTES, `${name} emniyet tavanının altında olmalı (yoksa dar limit anlamsız)`);
  }
});

test('FETCH_LIMITS: hiçbiri KIRPILMADAN geçer (64KB tabanının altına düşen yok)', () => {
  for (const [name, value] of Object.entries(FETCH_LIMITS)) {
    assert.equal(
      resolveResponseLimit(value),
      value,
      `${name}=${value} kırpılıyor → yazılan niyet sessizce kayboluyor. `
      + 'Taban 64KB, tavan 8MB; değeri bu aralığa al.'
    );
  }
});

test('FETCH_LIMITS: sıralama içerik ağırlığıyla tutarlı', () => {
  assert.ok(FETCH_LIMITS.JSON_API <= FETCH_LIMITS.LLMS_TXT, 'JSON arama sonucu llms.txt\'ten büyük olmamalı');
  assert.ok(FETCH_LIMITS.LLMS_TXT <= FETCH_LIMITS.PAGE_HTML, 'llms.txt tam sayfa HTML\'den büyük olmamalı');
  assert.ok(FETCH_LIMITS.ROBOTS_TXT <= FETCH_LIMITS.PAGE_HTML, 'robots.txt tam sayfa HTML\'den büyük olmamalı');
});

test('boyutu bilinen çağrı yerleri açık limit geçiyor (niyet kilidi)', () => {
  // Metin taraması: bu modülleri import etmek servis zinciriyle Redis'e bağlanmaya
  // çalışır ve süreci asar (bkz. test/tenant-route-guard.test.js'teki aynı kısıt).
  const sites = [
    ['services/seo/robotsAudit.js', 'ROBOTS_TXT'],
    ['services/boost/boostVerifier.js', 'LLMS_TXT'],
    ['services/seo/entityAudit.js', 'JSON_API'],
    ['controllers/geoController.js', 'PAGE_HTML'],
  ];
  const missing = [];
  for (const [rel, limitName] of sites) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (!src.includes(`FETCH_LIMITS.${limitName}`)) missing.push(`${rel} → FETCH_LIMITS.${limitName}`);
  }
  assert.deepEqual(
    missing,
    [],
    'Bu çağrı yerleri artık dar limit geçmiyor; 8MB emniyet tavanına düşmüşler:\n'
    + JSON.stringify(missing, null, 2)
  );
});
