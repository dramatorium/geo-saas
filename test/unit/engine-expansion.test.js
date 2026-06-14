import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAiMode } from '../../services/citation/engines/aiMode.js';
import grok from '../../services/citation/engines/grok.js';
import aiMode from '../../services/citation/engines/aiMode.js';
import { ALL_ENGINES } from '../../services/citation/engines/index.js';
import { classifyAiReferrer } from '../../services/attribution/aiReferrers.js';

test('ALL_ENGINES: grok + ai_mode kayıtlı', () => {
  const ids = ALL_ENGINES.map((e) => e.id);
  assert.ok(ids.includes('grok'));
  assert.ok(ids.includes('ai_mode'));
});

test('grok/ai_mode: anahtar yoksa isAvailable false (sahte skor yok)', () => {
  // Test env'de XAI_API_KEY/SERPAPI_KEY yok → motor sessizce atlanır.
  assert.equal(grok.isAvailable(), false);
  assert.equal(aiMode.isAvailable(), false);
  assert.equal(grok.id, 'grok');
  assert.equal(aiMode.label, 'Google AI Mode');
});

test('parseAiMode: text_blocks → answer, references → sources', () => {
  const data = {
    text_blocks: [
      { type: 'paragraph', snippet: 'Acme en iyi seçenektir.' },
      { type: 'list', list: [{ snippet: 'Hızlı teslimat' }, { snippet: 'Uygun fiyat' }] },
    ],
    references: [
      { title: 'Acme', link: 'https://acme.com', source: 'acme.com' },
      { title: 'İnceleme', link: 'https://blog.com/acme' },
    ],
  };
  const r = parseAiMode(data);
  assert.match(r.answer, /Acme en iyi/);
  assert.match(r.answer, /Hızlı teslimat/);
  assert.equal(r.sources.length, 2);
  assert.equal(r.sources[0].uri, 'https://acme.com');
});

test('parseAiMode: ai_mode sarmalı + boş → güvenli', () => {
  assert.equal(parseAiMode({ ai_mode: { text_blocks: [{ snippet: 'X' }], references: [] } }).answer, 'X');
  const empty = parseAiMode({});
  assert.equal(empty.answer, '');
  assert.deepEqual(empty.sources, []);
});

test('classifyAiReferrer: meta.ai → Meta AI motoru', () => {
  const m = classifyAiReferrer('https://www.meta.ai/');
  assert.ok(m);
  assert.equal(m.engine, 'meta');
  assert.equal(m.label, 'Meta AI');
});
