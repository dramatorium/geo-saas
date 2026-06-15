import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQueryFanOut, analyzeFanOutCoverage } from '../../services/citation/queryFanOut.js';

test('buildQueryFanOut: çekirdek konudan alt-sorular üretir (fiyat/kriter/güven/konum…)', () => {
  const fan = buildQueryFanOut('en iyi çiçekçi öner', { sector: 'çiçekçi', city: 'İstanbul' });
  const intents = fan.map((f) => f.intent);
  assert.ok(intents.includes('price'));
  assert.ok(intents.includes('reviews'));
  assert.ok(intents.includes('location'));
  // konum alt-sorusu şehri içerir + kw'ye şehir eklenir
  const loc = fan.find((f) => f.intent === 'location');
  assert.match(loc.question, /istanbul/i);
  assert.ok(loc.kw.includes('i̇stanbul') || loc.kw.includes('istanbul'));
});

test('buildQueryFanOut: sorgu boş/jenerikse sektöre düşer', () => {
  const fan = buildQueryFanOut('en iyi mi', { sector: 'diş kliniği' });
  assert.ok(fan.length >= 5);
  assert.match(fan.find((f) => f.intent === 'price').question, /diş kliniği/);
});

test('analyzeFanOutCoverage: korpustaki alt-soruları kapsanmış işaretler', () => {
  // Korpus fiyat + yorum içeriyor; konum/süreç yok.
  const corpus = 'Çiçek fiyatları ve ücret listesi. Müşteri yorumları ve memnuniyet.';
  const r = analyzeFanOutCoverage('en iyi çiçekçi', corpus, { sector: 'çiçekçi' });
  const byIntent = Object.fromEntries(r.fanOut.map((f) => [f.intent, f.covered]));
  assert.equal(byIntent.price, true);     // "fiyat"/"ücret"
  assert.equal(byIntent.reviews, true);   // "yorum"/"memnuniyet"
  assert.equal(byIntent.process, false);  // korpusta süreç yok
  assert.ok(r.coveredCount >= 2);
  assert.ok(r.missing.some((m) => m.intent === 'process'));
  assert.ok(r.coverageRate > 0 && r.coverageRate <= 1);
});

test('analyzeFanOutCoverage: boş korpus → hiçbiri kapsanmaz', () => {
  const r = analyzeFanOutCoverage('en iyi çiçekçi', '', { sector: 'çiçekçi' });
  assert.equal(r.coveredCount, 0);
  assert.equal(r.missing.length, r.total);
});
