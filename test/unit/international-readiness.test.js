import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeInternationalReadiness } from '../../services/seo/internationalReadiness.js';

test('analyzeInternationalReadiness: html lang yok → warning + öneri', () => {
  const r = analyzeInternationalReadiness('<html><body>içerik</body></html>');
  assert.equal(r.hasHtmlLang, false);
  assert.equal(r.grade, 'warning');
  assert.ok(r.recommendations.some((x) => /html lang/i.test(x)));
});

test('analyzeInternationalReadiness: tek dil (tr) → info, hreflang gereksiz notu', () => {
  const r = analyzeInternationalReadiness('<html lang="tr"><head></head><body>x</body></html>');
  assert.equal(r.htmlLang, 'tr');
  assert.equal(r.multiLocale, false);
  assert.equal(r.grade, 'info');
  assert.ok(r.recommendations.some((x) => /GEREKMEZ|hreflang/i.test(x)));
});

test('analyzeInternationalReadiness: çoklu hreflang → multiLocale + good', () => {
  const html = `<html lang="tr"><head>
    <link rel="alternate" hreflang="tr" href="https://x.com/tr">
    <link rel="alternate" hreflang="en" href="https://x.com/en">
    <link rel="alternate" hreflang="ar" href="https://x.com/ar">
  </head><body>x</body></html>`;
  const r = analyzeInternationalReadiness(html);
  assert.equal(r.multiLocale, true);
  assert.equal(r.grade, 'good');
  assert.deepEqual(r.hreflangLangs.sort(), ['ar', 'en', 'tr']);
});
