import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineScores, compareCommonEngines } from '../../services/citation/engineCoverage.js';

// byEngine yardımcı: {id: score} -> CitationMetric.selfMentions.byEngine şekli
function metric(byScore) {
  const byEngine = {};
  for (const [id, score] of Object.entries(byScore)) {
    byEngine[id] = { score, label: id, totalRuns: 15, visibilityRate: score / 100 };
  }
  return { selfMentions: { byEngine } };
}

test('engineScores: yalnız gerçekten koşan motorları döndürür (hata/0-koşu hariç)', () => {
  const m = {
    selfMentions: {
      byEngine: {
        gemini: { score: 20, label: 'Gemini', totalRuns: 15 },
        openai: { score: 0, label: 'ChatGPT', totalRuns: 0, error: 'insufficient_quota' },
        perplexity: { score: 40, label: 'Perplexity', totalRuns: 15 },
      },
    },
  };
  const s = engineScores(m);
  assert.deepEqual([...s.keys()].sort(), ['gemini', 'perplexity']);
  assert.equal(s.get('gemini').score, 20);
});

test('compareCommonEngines: 2026-06-17 Lagant senaryosu — sahte düşüş gerçekte artış', () => {
  // Baseline (12 Haz, 4 motor; openai en güçlü) vs şimdi (17 Haz, 7 motor; openai düştü, 3 yeni 0'da)
  const baseline = metric({ gemini: 20, openai: 47, perplexity: 40, ai_overview: 20 });
  const current = metric({ grok: 0, claude: 0, gemini: 20, ai_mode: 40, copilot: 0, perplexity: 40, ai_overview: 40 });

  const r = compareCommonEngines(baseline, current);
  assert.equal(r.comparable, true);
  assert.equal(r.engineSetChanged, true);
  assert.deepEqual(r.common.sort(), ['ai_overview', 'gemini', 'perplexity']);
  // Ortak motorlar: gemini 20->20, perplexity 40->40, ai_overview 20->40
  assert.equal(r.baselineScore, round1((20 + 40 + 20) / 3)); // 26.7
  assert.equal(r.currentScore, round1((20 + 40 + 40) / 3)); // 33.3
  assert.ok(r.deltaScore > 0, 'ortak motorlarda ARTIŞ (havuz % yanlışlıkla düşüş gösterse de)');
  // openai düştü (kota), yeni motorlar eklendi
  assert.deepEqual(r.dropped.map((d) => d.id), ['openai']);
  assert.deepEqual(r.added.map((a) => a.id).sort(), ['ai_mode', 'claude', 'copilot', 'grok']);
});

test('compareCommonEngines: motor seti aynıysa engineSetChanged=false', () => {
  const a = metric({ gemini: 20, perplexity: 40 });
  const b = metric({ gemini: 30, perplexity: 40 });
  const r = compareCommonEngines(a, b);
  assert.equal(r.engineSetChanged, false);
  assert.deepEqual(r.dropped, []);
  assert.deepEqual(r.added, []);
  assert.equal(r.deltaScore, 5); // (30+40)/2 - (20+40)/2 = 35 - 30
});

test('compareCommonEngines: byEngine yoksa comparable=false (eski metrikler güvenli)', () => {
  const r = compareCommonEngines({ selfMentions: {} }, { selfMentions: {} });
  assert.equal(r.comparable, false);
  assert.equal(r.engineSetChanged, false);
});

test('compareCommonEngines: hiç ortak motor yoksa comparable=false ama değişim raporlanır', () => {
  const a = metric({ openai: 50 });
  const b = metric({ gemini: 30 });
  const r = compareCommonEngines(a, b);
  assert.equal(r.comparable, false);
  assert.equal(r.engineSetChanged, true);
  assert.deepEqual(r.dropped.map((d) => d.id), ['openai']);
  assert.deepEqual(r.added.map((d) => d.id), ['gemini']);
});

function round1(n) { return Math.round(n * 10) / 10; }
