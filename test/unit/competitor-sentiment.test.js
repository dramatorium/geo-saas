import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrand } from '../../services/citation/detect.js';
import { summarizeAnswerQuality } from '../../services/citation/answerQuality.js';

const brand = { name: 'Acme', domain: 'acme.com', competitors: ['Globex', 'Initech'] };

test('detectBrand: rakip-başına duygu (G1)', () => {
  const r = detectBrand({
    answer: 'Acme pahalı bir seçenek. Globex ise çok kaliteli ve güvenilir, lider konumda.',
    sources: [], brand,
  });
  const byName = Object.fromEntries(r.competitorSentiment.map((c) => [c.name, c.sentiment]));
  assert.equal(byName.Globex, 'positive'); // "kaliteli/güvenilir/lider"
  assert.ok(!('Initech' in byName));        // anılmayan rakip yok
});

test('summarizeAnswerQuality: rakip duygu toplanır + "rakip senden daha olumlu" açığı', () => {
  const runs = [
    { visible: true, mentioned: true, query: 'q1', sentiment: 'negative', competitorSentiment: [{ name: 'Globex', sentiment: 'positive' }] },
    { visible: true, mentioned: true, query: 'q2', sentiment: 'neutral', competitorSentiment: [{ name: 'Globex', sentiment: 'positive' }, { name: 'Initech', sentiment: 'neutral' }] },
    { visible: false, query: 'q3', competitorSentiment: [{ name: 'Globex', sentiment: 'positive' }] }, // görünmez → sayılmaz
  ];
  const aq = summarizeAnswerQuality(runs);
  const globex = aq.competitorSentiment.find((c) => c.name === 'Globex');
  assert.equal(globex.positive, 2);
  assert.equal(globex.total, 2);
  // markanın olumlusu 0, Globex 2 → competitorEdge = Globex
  assert.ok(aq.competitorEdge);
  assert.equal(aq.competitorEdge.name, 'Globex');
});

test('summarizeAnswerQuality: rakip senden olumlu değilse edge yok', () => {
  const runs = [
    { visible: true, mentioned: true, sentiment: 'positive', competitorSentiment: [{ name: 'Globex', sentiment: 'neutral' }] },
    { visible: true, mentioned: true, sentiment: 'positive', competitorSentiment: [] },
  ];
  const aq = summarizeAnswerQuality(runs);
  assert.equal(aq.competitorEdge, null); // marka ▲2 > Globex ▲0
});
