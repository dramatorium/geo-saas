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
    /* ⚠️ Sayfa çeken İKİ Studio yolu 08-19'da eklendi. İkisi de aynı satırı
       taşıyordu (`FETCH_LIMITS.maxContentLength`, var olmayan alan → sessizce
       8 MB tavanı); `liveVerifier` 08-17'de düzeltildi, `analysisService`
       atlandı ve nöbetçi İKİSİNİ DE görmediği için bunu kimse fark etmedi. */
    ['services/connectors/liveVerifier.js', 'PAGE_HTML'],
    ['services/studio/analysisService.js', 'PAGE_HTML'],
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

/**
 * ⚠️⚠️ ASIL NÖBETÇİ BU: yukarıdaki liste ELLE tutuluyor ve tam da bu yüzden
 *    yanılttı. `analysisService.js` listede olmadığı için 08-16'dan 08-19'a
 *    kadar var olmayan bir alanı okudu (`FETCH_LIMITS.maxContentLength` →
 *    `undefined` → `resolveResponseLimit` 8 MB emniyet supabı). Hata sessiz:
 *    kod "dar limit veriyorum" derken tavanı veriyor, hiçbir test kırılmıyor.
 *    Bu tarama listeye değil, DEPOYA bakıyor.
 */
test('FETCH_LIMITS: hiçbir yerde TANINMAYAN alan okunmuyor (sessiz 8MB tuzağı)', () => {
  const TARANAN_KLASORLER = ['services', 'controllers', 'routes', 'middleware', 'workers', 'scripts'];
  const gecerliAlanlar = new Set(Object.keys(FETCH_LIMITS));

  /* Yorumlar ayıklanıyor: `liveVerifier.js` düzeltmesini ANLATAN yorum, hatalı
     kullanımın kendisini kelimesi kelimesine içeriyor. Yorumu ayıklamayan bir
     tarama o dosyayı sonsuza dek "hatalı" gösterirdi. Ayıklama kaba ama bu
     depoya yeter: blok yorumlar + satır başında `//`/`*` olan satırlar. */
  const yorumsuz = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return !t.startsWith('//') && !t.startsWith('*');
    })
    .join('\n');

  const jsDosyalari = (dir, out = []) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        jsDosyalari(full, out);
      } else if (entry.name.endsWith('.js')) {
        out.push(full);
      }
    }
    return out;
  };

  const ihlaller = [];
  for (const klasor of TARANAN_KLASORLER) {
    for (const dosya of jsDosyalari(path.join(ROOT, klasor))) {
      const src = yorumsuz(fs.readFileSync(dosya, 'utf8'));
      for (const eslesme of src.matchAll(/FETCH_LIMITS\.([A-Za-z_$][\w$]*)/g)) {
        if (gecerliAlanlar.has(eslesme[1])) continue;
        ihlaller.push(`${path.relative(ROOT, dosya)} → FETCH_LIMITS.${eslesme[1]}`);
      }
    }
  }

  assert.deepEqual(
    ihlaller,
    [],
    'FETCH_LIMITS içinde OLMAYAN alan okunuyor. `undefined` sessizce 8MB emniyet '
    + `tavanına düşer. Geçerli alanlar: ${[...gecerliAlanlar].join(', ')}.\n`
    + JSON.stringify(ihlaller, null, 2)
  );
});
