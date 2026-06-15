import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFactSet, checkAnswerFactuality, summarizeFactuality } from '../../services/citation/factCheck.js';
import { compactCitationRuns } from '../../services/queue/processors/citationScannerProcessor.js';

const tenant = {
  name: 'Acme Çiçek', businessType: 'çiçekçi', industryKeywords: ['çiçek', 'çiçekçi', 'İstanbul'],
  foundingYear: 2010, googleRating: 4.6, city: 'İstanbul',
};

test('buildFactSet: doğrulanabilir gerçekleri çıkarır', () => {
  const fs = buildFactSet(tenant);
  assert.equal(fs.foundingYear, 2010);
  assert.equal(fs.rating, 4.6);
  assert.ok(fs.sectorTerms.includes('çiçekçi'));
  assert.equal(fs.hasAny, true);
  assert.equal(buildFactSet({ name: 'X' }).hasAny, false);
});

test('checkAnswerFactuality: yanlış kuruluş yılı → founding_year bayrağı', () => {
  const fs = buildFactSet(tenant);
  const flags = checkAnswerFactuality('Acme Çiçek 2015 yılında kuruldu, İstanbul çiçekçisidir.', fs);
  const f = flags.find((x) => x.type === 'founding_year');
  assert.ok(f);
  assert.equal(f.claim, '2015');
  assert.equal(f.expected, '2010');
});

test('checkAnswerFactuality: yanlış puan → rating bayrağı; doğruysa bayrak yok', () => {
  const fs = buildFactSet(tenant);
  assert.ok(checkAnswerFactuality('Acme Çiçek çiçekçi olarak 3.9 puan almış.', fs).some((x) => x.type === 'rating'));
  assert.ok(!checkAnswerFactuality('Acme Çiçek çiçekçi, 4.6 puan.', fs).some((x) => x.type === 'rating'));
});

test('checkAnswerFactuality: marka anılıyor ama sektör yok (uzun) → context_mismatch', () => {
  // Sektör-nötr ad (marka adında "çiçek" geçmemeli; yoksa sektör terimi metinde sayılır).
  const fs = buildFactSet({ businessType: 'çiçekçi', industryKeywords: ['çiçek', 'çiçekçi'] });
  const longOffTopic = `Bu marka hakkında: ${'bir yazılım danışmanlık şirketidir ve bulut altyapısı sunar. '.repeat(6)}`;
  assert.ok(checkAnswerFactuality(longOffTopic, fs).some((x) => x.type === 'context_mismatch'));
  // sektör terimi geçerse bayrak yok
  assert.ok(!checkAnswerFactuality(`${longOffTopic} çiçekçi`, fs).some((x) => x.type === 'context_mismatch'));
});

test('checkAnswerFactuality: marka anılmıyorsa iddia markaya atfedilmez', () => {
  const fs = buildFactSet(tenant);
  assert.deepEqual(checkAnswerFactuality('Başka bir firma 2015 kuruldu.', fs, { mentioned: false }), []);
});

test('summarizeFactuality: bayrakları toplar, en önemli örneği seçer, alarm verir', () => {
  const runs = [
    { visible: true, query: 'q1', engineLabel: 'ChatGPT', factFlags: [{ type: 'context_mismatch', confidence: 'low', message: 'm1' }] },
    { visible: true, query: 'q2', engineLabel: 'Gemini', factFlags: [{ type: 'founding_year', confidence: 'medium', message: 'm2' }] },
    { visible: true, query: 'q3', factFlags: [] },
    { visible: false, query: 'q4', factFlags: [{ type: 'rating', confidence: 'medium', message: 'm3' }] }, // görünmez → sayılmaz
  ];
  const s = summarizeFactuality(runs);
  assert.equal(s.measuredRuns, 3);
  assert.equal(s.flaggedRuns, 2);
  assert.equal(s.alarm, true);
  assert.equal(s.sample.type, 'founding_year'); // en yüksek ağırlık (3 + medium)
});

test('summarizeFactuality: bayrak yoksa alarm yok', () => {
  const s = summarizeFactuality([{ visible: true, factFlags: [] }]);
  assert.equal(s.alarm, false);
  assert.equal(s.sample, null);
});

test('compactCitationRuns: C2 position/sentiment + D1 factFlags KORUNUR (regresyon)', () => {
  const out = compactCitationRuns([{
    engineId: 'gemini', engineLabel: 'Gemini', query: 'q', cited: false, mentioned: true,
    competitorsFound: [], position: 2, sentiment: 'negative',
    factFlags: [{ type: 'rating', confidence: 'medium', message: 'm' }], sources: [],
  }]);
  assert.equal(out[0].position, 2);
  assert.equal(out[0].sentiment, 'negative');
  assert.equal(out[0].factFlags.length, 1);
});
