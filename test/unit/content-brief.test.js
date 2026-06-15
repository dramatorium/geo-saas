import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildContentBrief } from '../../services/content/contentBrief.js';
import { analyzeFanOutCoverage } from '../../services/citation/queryFanOut.js';

test('buildContentBrief: coverage olmadan da fan-out\'tan iskelet üretir', () => {
  const b = buildContentBrief('en iyi çiçekçi', { sector: 'çiçekçi', city: 'İstanbul' });
  assert.ok(b.pillarTitle.includes('en iyi çiçekçi'));
  assert.ok(b.sections.length >= 5);
  assert.ok(b.sections.every((s) => s.heading && s.guidance));
  assert.equal(b.coveredCount, 0);            // coverage yok → hepsi missing
  assert.equal(b.missing.length, b.total);
  assert.ok(b.suggestedFaq.length === b.sections.length);
  assert.ok(b.schemaHints.length > 0);
});

test('buildContentBrief: coverage verilince covered/missing yansır', () => {
  const corpus = 'Çiçek fiyatları ve ücret. Müşteri yorumları ve memnuniyet.';
  const coverage = analyzeFanOutCoverage('en iyi çiçekçi', corpus, { sector: 'çiçekçi' });
  const b = buildContentBrief('en iyi çiçekçi', { sector: 'çiçekçi', coverage });
  const price = b.sections.find((s) => s.intent === 'price');
  const process = b.sections.find((s) => s.intent === 'process');
  assert.equal(price.covered, true);   // korpusta fiyat var
  assert.equal(process.covered, false); // korpusta süreç yok
  assert.ok(b.coveredCount >= 1 && b.coveredCount < b.total);
  assert.ok(b.missing.includes(process.heading));
});

test('buildContentBrief: H2 başlıkları niyet bazlı (fiyat/kriter/güven…)', () => {
  const b = buildContentBrief('diş kliniği', { sector: 'diş kliniği' });
  const headings = b.sections.map((s) => s.heading);
  assert.ok(headings.some((h) => /[Ff]iyat/.test(h)));
  assert.ok(headings.some((h) => /yorum|[Gg]üven/.test(h)));
});
