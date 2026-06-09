/**
 * Google AI Overviews motoru (SerpApi) — parseAiOverview saf parse + kullanılabilirlik.
 * (Canlı SerpApi çağrısı env-gated; testte anahtar yok.)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import aiOverview, { parseAiOverview } from '../../services/citation/engines/aiOverview.js';

test('parseAiOverview inline text_blocks (paragraf + list + iç içe) metni toplar', () => {
  const data = { ai_overview: {
    text_blocks: [
      { type: 'paragraph', snippet: 'Rize’de iyi çiçekçiler var.' },
      { type: 'list', list: [{ snippet: 'Çiçek A' }, { snippet: 'Çiçek B' }] },
      { type: 'expandable', text_blocks: [{ snippet: 'Detay metni.' }] },
    ],
    references: [
      { title: 'Çiçek A', link: 'https://cicek-a.com/', source: 'cicek-a.com', index: 1 },
      { link: 'https://cicek-b.com/' },
    ],
  } };
  const out = parseAiOverview(data);
  assert.equal(out.hasOverview, true);
  assert.match(out.answer, /Rize’de iyi çiçekçiler/);
  assert.match(out.answer, /Çiçek A Çiçek B/);
  assert.match(out.answer, /Detay metni/);
  assert.equal(out.sources.length, 2);
  assert.equal(out.sources[0].uri, 'https://cicek-a.com/');
  assert.equal(out.sources[0].title, 'Çiçek A');
  assert.equal(out.sources[1].uri, 'https://cicek-b.com/');
});

test('parseAiOverview: ai_overview yoksa görünmez (boş)', () => {
  const out = parseAiOverview({ organic_results: [] });
  assert.equal(out.hasOverview, false);
  assert.equal(out.answer, '');
  assert.deepEqual(out.sources, []);
  assert.equal(out.pageToken, null);
});

test('parseAiOverview: yalnız page_token (metin yok) → genişletme gerekir', () => {
  const out = parseAiOverview({ ai_overview: { page_token: 'TOKEN123' } });
  assert.equal(out.hasOverview, true);
  assert.equal(out.pageToken, 'TOKEN123');
  assert.equal(out.answer, '');
});

test('motor kimliği + testte kullanılabilir değil (SERPAPI_KEY yok)', () => {
  assert.equal(aiOverview.id, 'ai_overview');
  assert.equal(aiOverview.label, 'Google AI Overviews');
  assert.equal(aiOverview.isAvailable(), false);
});
