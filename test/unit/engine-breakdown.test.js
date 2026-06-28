/**
 * engineBreakdown — insights yanıtı için per-engine görünürlük kırılımı.
 * Saf (DB/ağ yok). Dürüstlük: yalnız gerçekten koşan motorlar; veri yoksa boş dizi.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineBreakdown } from '../../services/citation/engineCoverage.js';

const metric = (byEngine) => ({ selfMentions: { byEngine } });

test('engineBreakdown: koşan motorları skor azalan sırada döndürür', () => {
  const out = engineBreakdown(metric({
    openai: { label: 'OpenAI', totalRuns: 5, score: 38 },
    gemini: { label: 'Gemini', totalRuns: 5, score: 41 },
    perplexity: { label: 'Perplexity', totalRuns: 5, score: 29 },
  }));
  assert.deepEqual(out, [
    { id: 'gemini', label: 'Gemini', score: 41, runs: 5 },
    { id: 'openai', label: 'OpenAI', score: 38, runs: 5 },
    { id: 'perplexity', label: 'Perplexity', score: 29, runs: 5 },
  ]);
});

test('engineBreakdown: hatalı / 0-koşu motoru dışlanır (sahte skor yok)', () => {
  const out = engineBreakdown(metric({
    gemini: { label: 'Gemini', totalRuns: 5, score: 40 },
    openai: { label: 'OpenAI', totalRuns: 0, score: 0, error: 'insufficient_quota' },
    grok: { label: 'Grok (xAI)', totalRuns: 0, score: 0 },
  }));
  assert.deepEqual(out.map((e) => e.id), ['gemini']);
});

test('engineBreakdown: skoru tam sayıya yuvarlar', () => {
  const out = engineBreakdown(metric({ gemini: { label: 'Gemini', totalRuns: 3, score: 41.6 } }));
  assert.equal(out[0].score, 42);
});

test('engineBreakdown: metrik yok/boş → boş dizi (kart dürüstçe gizlenir)', () => {
  assert.deepEqual(engineBreakdown(null), []);
  assert.deepEqual(engineBreakdown({}), []);
  assert.deepEqual(engineBreakdown({ selfMentions: {} }), []);
});
