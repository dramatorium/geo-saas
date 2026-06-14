/**
 * Microsoft Copilot (Bing) citation engine adaptörü (#15).
 *
 * Tamamen ağsız. env test'te DONMUŞ + anahtarlar boş (test/setup.js): anahtar-gerektiren
 * yön enjekte-fake requestFn ile, anahtarsız "sessiz atla" yönü gerçek env ile doğrulanır.
 * DÜRÜSTLÜK: organik sonuçlar SAYILMAZ (SEO ≠ Copilot atfı) — yalnız AI cevap yüzeyi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import copilot, { parseBingCopilot } from '../services/citation/engines/copilot.js';
import { ALL_ENGINES } from '../services/citation/engines/index.js';

test('adaptör arayüz sözleşmesi (id/label/providesSources/runQuery) + registry\'de', () => {
  assert.equal(copilot.id, 'copilot');
  assert.match(copilot.label, /Copilot/);
  assert.equal(copilot.providesSources, true);
  assert.equal(typeof copilot.runQuery, 'function');
  assert.ok(ALL_ENGINES.some((e) => e.id === 'copilot'));
});

test('parseBingCopilot: ai_overview yüzeyi → answer + sources', () => {
  const out = parseBingCopilot({
    ai_overview: {
      text_blocks: [{ snippet: 'Rize için Benim Çiçek önerilir.' }, { list: [{ snippet: 'Aynı gün teslimat.' }] }],
      references: [{ link: 'https://benim.com', title: 'Benim Çiçek' }],
    },
  });
  assert.equal(out.hasAnswer, true);
  assert.match(out.answer, /Benim Çiçek/);
  assert.match(out.answer, /Aynı gün/); // iç içe list snippet'i de toplanır
  assert.equal(out.sources[0].uri, 'https://benim.com');
});

test('parseBingCopilot: answer_box yüzeyi → answer + link source', () => {
  const out = parseBingCopilot({ answer_box: { snippet: 'En iyi çiçekçi: Benim Çiçek.', link: 'https://benim.com/cicek', title: 'Benim Çiçek' } });
  assert.equal(out.hasAnswer, true);
  assert.match(out.answer, /Benim Çiçek/);
  assert.equal(out.sources[0].uri, 'https://benim.com/cicek');
});

test('parseBingCopilot: AI yüzeyi yoksa (yalnız organik) → hasAnswer:false, boş (organik SAYILMAZ)', () => {
  const out = parseBingCopilot({ organic_results: [{ link: 'https://benim.com', title: 'Benim Çiçek' }] });
  assert.equal(out.hasAnswer, false);
  assert.equal(out.answer, '');
  assert.equal(out.sources.length, 0);
  // tamamen boş yanıt da güvenli
  assert.deepEqual(parseBingCopilot({}), { hasAnswer: false, answer: '', sources: [] });
});

test('runQuery: SerpApi engine=bing + cc; enjekte requestFn ile parse', async () => {
  let sentParams = null;
  const requestFn = async (params) => { sentParams = params; return { ai_overview: { text_blocks: [{ snippet: 'Benim Çiçek en iyisi.' }], references: [{ link: 'https://benim.com' }] } }; };
  const res = await copilot.runQuery('en iyi rize çiçekçi', { requestFn });
  assert.equal(sentParams.engine, 'bing');
  assert.equal(sentParams.q, 'en iyi rize çiçekçi');
  assert.match(res.answer, /Benim Çiçek/);
  assert.equal(res.sources[0].uri, 'https://benim.com');
});

test('isAvailable: SERPAPI_KEY yoksa false (test env boş → sessiz atla, sahte skor yok)', () => {
  assert.equal(copilot.isAvailable(), false);
});
