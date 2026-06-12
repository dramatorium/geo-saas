/**
 * On-page SEO audit (Faz 1 — tam SEO paketi). Saf + deterministik, ağsız.
 * services/seo/onPageAudit.js analyzeOnPageSeo(html, {url}).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeOnPageSeo } from '../services/seo/onPageAudit.js';

const URL = 'https://karanfilcicek.com';

function findCheck(result, key) {
  return result.checks.find((c) => c.key === key);
}

const GOOD_HTML = `<!doctype html><html lang="tr"><head>
  <title>Karanfil Çiçekçilik — Rize'de Aynı Gün Çiçek Teslimatı</title>
  <meta name="description" content="Rize ve çevresinde aynı gün çiçek teslimatı yapan Karanfil Çiçekçilik; düğün, açılış ve özel gün aranjmanlarında uzman ekip ve uygun fiyatlar.">
  <link rel="canonical" href="https://karanfilcicek.com/">
  <meta property="og:title" content="Karanfil Çiçekçilik">
  <meta property="og:description" content="Rize çiçek teslimatı">
  <meta property="og:image" content="https://karanfilcicek.com/og.jpg">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script type="application/ld+json">{"@type":"Florist"}</script>
</head><body>
  <h1>Rize Çiçekçi</h1>
  <img src="a.jpg" alt="buket"><img src="b.jpg" alt="aranjman">
  <a href="/hizmetler">Hizmetler</a><a href="/iletisim">İletişim</a><a href="https://karanfilcicek.com/blog">Blog</a>
</body></html>`;

const BAD_HTML = '<html><head></head><body><h1>a</h1><h1>b</h1><img src="x.jpg"></body></html>';

test('iyi sayfa: yüksek skor + iyi grade + kritik kontrol yok', () => {
  const r = analyzeOnPageSeo(GOOD_HTML, { url: URL });
  assert.ok(r.score >= 80, `skor ${r.score} >= 80 olmalı`);
  assert.equal(r.grade, 'good');
  assert.equal(r.summary.critical, 0);
  assert.equal(findCheck(r, 'title').status, 'good');
  assert.equal(findCheck(r, 'metaDescription').status, 'good');
  assert.equal(findCheck(r, 'h1').status, 'good');
  assert.equal(findCheck(r, 'canonical').status, 'good');
  assert.equal(findCheck(r, 'openGraph').status, 'good');
  assert.equal(findCheck(r, 'imageAlt').status, 'good');
  assert.equal(findCheck(r, 'viewport').status, 'good');
  assert.equal(findCheck(r, 'lang').status, 'good');
  assert.equal(findCheck(r, 'structuredData').status, 'good');
  assert.equal(findCheck(r, 'internalLinks').status, 'good');
});

test('kötü sayfa: düşük skor + kritik eksikler + düzeltme önerileri', () => {
  const r = analyzeOnPageSeo(BAD_HTML, { url: URL });
  assert.ok(r.score < 50, `skor ${r.score} < 50 olmalı`);
  assert.equal(r.grade, 'critical');
  assert.equal(findCheck(r, 'title').status, 'critical');
  assert.equal(findCheck(r, 'metaDescription').status, 'critical');
  assert.equal(findCheck(r, 'h1').status, 'warning'); // 2 adet H1
  assert.equal(findCheck(r, 'viewport').status, 'critical');
  assert.equal(findCheck(r, 'imageAlt').status, 'critical'); // alt yok
  // Kritik kontrollerin somut düzeltme önerisi olmalı.
  assert.ok(findCheck(r, 'title').fix && findCheck(r, 'title').fix.length > 0);
});

test('title uzunluk uyarısı (çok kısa)', () => {
  const r = analyzeOnPageSeo('<html><head><title>Kısa</title></head><body></body></html>', { url: URL });
  assert.equal(findCheck(r, 'title').status, 'warning');
  assert.match(findCheck(r, 'title').detail, /karakter/);
});

test('meta description uzunluk uyarısı (çok uzun)', () => {
  const longDesc = 'x'.repeat(200);
  const r = analyzeOnPageSeo(`<html><head><meta name="description" content="${longDesc}"></head><body></body></html>`, { url: URL });
  assert.equal(findCheck(r, 'metaDescription').status, 'warning');
});

test('alt metni kısmi → warning, oran detayda', () => {
  const html = '<html><head></head><body><img src="a.jpg" alt="var"><img src="b.jpg"></body></html>';
  const r = analyzeOnPageSeo(html, { url: URL });
  assert.equal(findCheck(r, 'imageAlt').status, 'warning'); // %50
  assert.match(findCheck(r, 'imageAlt').detail, /%50/);
});

test('görsel yoksa imageAlt info (skora girmez)', () => {
  const r = analyzeOnPageSeo('<html lang="tr"><head><title>Yeterince uzun bir başlık buraya geliyor işte</title></head><body><h1>x</h1></body></html>', { url: URL });
  assert.equal(findCheck(r, 'imageAlt').status, 'info');
  // info kontroller skora dahil değil → summary.total info'yu saymaz.
  assert.equal(r.summary.total, r.checks.filter((c) => c.status !== 'info').length);
});

test('iç linkleme: aynı host + kök-göreli sayılır, dış host sayılmaz', () => {
  const html = `<html><head></head><body>
    <a href="/a">a</a><a href="https://karanfilcicek.com/b">b</a>
    <a href="https://baska-site.com/c">dış</a><a href="#bolum">çapa</a>
  </body></html>`;
  const r = analyzeOnPageSeo(html, { url: URL });
  // 2 iç (/a + aynı host) → 3'ün altında → warning, ama dış/çapa sayılmamalı.
  assert.match(findCheck(r, 'internalLinks').detail, /2 iç/);
  assert.equal(findCheck(r, 'internalLinks').status, 'warning');
});

test('boş/bozuk HTML fırlatmaz, tüm kontroller üretilir', () => {
  for (const input of ['', null, undefined, '<<<']) {
    const r = analyzeOnPageSeo(input, { url: URL });
    assert.equal(typeof r.score, 'number');
    assert.ok(r.checks.length >= 9);
  }
});
