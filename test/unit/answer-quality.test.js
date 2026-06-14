import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrand } from '../../services/citation/detect.js';
import { summarizeAnswerQuality } from '../../services/citation/answerQuality.js';

const brand = { name: 'Acme', domain: 'acme.com', competitors: ['Globex', 'Initech'] };

test('detectBrand: konum — marka rakiplerden önce/sonra', () => {
  const first = detectBrand({ answer: 'Acme en iyi seçenektir. Globex ve Initech de var.', sources: [], brand });
  assert.equal(first.mentioned, true);
  assert.equal(first.position, 1);
  const second = detectBrand({ answer: 'Globex lider. Sonra Acme geliyor.', sources: [], brand });
  assert.equal(second.position, 2); // globex önce
});

test('detectBrand: duygu (heuristik) — olumlu/olumsuz/anılmıyor', () => {
  assert.equal(detectBrand({ answer: 'Acme en iyi ve güvenilir seçenek.', sources: [], brand }).sentiment, 'positive');
  assert.equal(detectBrand({ answer: 'Acme pahalı ve yavaş bir seçenek.', sources: [], brand }).sentiment, 'negative');
  const absent = detectBrand({ answer: 'Sadece Globex var.', sources: [], brand });
  assert.equal(absent.position, null);
  assert.equal(absent.sentiment, null);
});

test('summarizeAnswerQuality: sıra + duygu toplar, negatifi örnekler', () => {
  const runs = [
    { visible: true, mentioned: true, query: 'q1', engineLabel: 'ChatGPT', position: 1, sentiment: 'positive' },
    { visible: true, mentioned: true, query: 'q2', engineLabel: 'Gemini', position: 3, sentiment: 'negative' },
    { visible: true, mentioned: true, query: 'q3', position: 2, sentiment: 'neutral' },
    { visible: false, mentioned: false, query: 'q4' },                 // görünmez → sayılmaz
    { visible: true, mentioned: true, query: 'q5' },                    // eski koşu (alan yok)
  ];
  const aq = summarizeAnswerQuality(runs);
  assert.equal(aq.measured, 4);
  assert.equal(aq.positionsMeasured, 3);
  assert.equal(aq.avgPosition, 2);          // (1+3+2)/3
  assert.equal(aq.bestPosition, 1);
  assert.equal(aq.sentiment.negative, 1);
  assert.equal(aq.negativeAlarm, true);
  assert.equal(aq.sample.sentiment, 'negative'); // negatif önceliklenir
  assert.equal(aq.sample.engine, 'Gemini');
});

test('summarizeAnswerQuality: boş → sessiz varsayılanlar', () => {
  const aq = summarizeAnswerQuality([]);
  assert.equal(aq.measured, 0);
  assert.equal(aq.avgPosition, null);
  assert.equal(aq.negativeAlarm, false);
  assert.equal(aq.sample, null);
});
