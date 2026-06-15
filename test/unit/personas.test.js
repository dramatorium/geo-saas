import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonaQueries, buildPersonaCoverage } from '../../services/citation/personas.js';

test('buildPersonaQueries: her persona için sektör sorgusu (+ şehir local\'de)', () => {
  const q = buildPersonaQueries('çiçekçi', { city: 'İstanbul' });
  const byKey = Object.fromEntries(q.map((x) => [x.key, x.query]));
  assert.match(byKey.price, /uygun fiyatlı çiçekçi/);
  assert.match(byKey.quality, /en iyi çiçekçi/);
  assert.match(byKey.local, /istanbul/i);   // local persona şehri kullanır
  assert.equal(q.length, 5);
});

test('buildPersonaCoverage: tracked sorgulardan covered/missing tespit', () => {
  const cov = buildPersonaCoverage('çiçekçi', ['en iyi çiçekçi', 'acil çiçek siparişi'], { city: 'İzmir' });
  const byKey = Object.fromEntries(cov.personas.map((p) => [p.key, p.covered]));
  assert.equal(byKey.quality, true);   // "en iyi"
  assert.equal(byKey.urgency, true);   // "acil"
  assert.equal(byKey.price, false);    // fiyat sorgusu yok
  assert.equal(byKey.trust, false);
  assert.equal(cov.coveredCount, 2);
  assert.ok(cov.missing.some((m) => m.key === 'price' && /uygun fiyatlı/.test(m.suggestedQuery)));
});

test('buildPersonaCoverage: tracked boşsa hepsi missing + öneri', () => {
  const cov = buildPersonaCoverage('diş kliniği', []);
  assert.equal(cov.coveredCount, 0);
  assert.equal(cov.missing.length, cov.total);
  assert.ok(cov.missing.every((m) => m.suggestedQuery));
});
