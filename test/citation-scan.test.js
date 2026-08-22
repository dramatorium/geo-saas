/**
 * Multi-engine citation scan orchestration (services/citation/engines/index.js).
 *
 * runBrandScan() is exercised with injected fake engines (no live LLM calls):
 * it must aggregate per-engine mention/citation rates, attach a Wilson
 * confidence band, skip an engine that errors, and report enabled engine ids.
 * getEnabledEngines() must never invent an engine without an API key.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBrandScan, getEnabledEngines } from '../services/citation/engines/index.js';
import { buildSourceCoverage } from '../services/citation/sourceGap.js';
import { compactCitationRuns, isMeasurementFailure, buildScanFailureAnomaly, resolveScanCoverage } from '../services/queue/processors/citationScannerProcessor.js';
import {
  completeMetrics,
  incompleteMeasurementEngines,
  latestCompleteMetric,
  summarizeMetricCoverage,
} from '../services/citation/measurement.js';

const brand = { name: 'Acme', domain: 'acme.com', competitors: ['Beta'] };

/** Build a fake engine; `responder(query)` returns { answer, sources }. */
function fakeEngine(id, label, responder) {
  return { id, label, providesSources: true, isAvailable: () => true, runQuery: async (q) => responder(q) };
}

test('aggregates mention/citation rate and a confidence band per engine', async () => {
  // q1 mentions + cites Acme; q2 mentions a competitor only.
  const engine = fakeEngine('eng', 'Eng', (q) =>
    q === 'q1'
      ? { answer: 'Acme harika.', sources: [{ uri: 'https://acme.com', title: 'Acme' }] }
      : { answer: 'Beta fena değil.', sources: [{ uri: 'https://beta.com', title: 'Beta' }] });

  const result = await runBrandScan({ brand, queries: ['q1', 'q2'], engines: [engine] });

  assert.deepEqual(result.enabledEngineIds, ['eng']);
  const stat = result.byEngine.eng;
  assert.equal(stat.totalRuns, 2);
  assert.equal(stat.mentioned, 1);
  assert.equal(stat.cited, 1);
  assert.equal(stat.visible, 1);
  assert.equal(stat.score, 50); // round(visibilityRate * 100)
  assert.equal(stat.visibilityRate, 0.5);
  assert.equal(stat.mentionRate, 0.5);
  assert.equal(stat.citationRate, 0.5);
  assert.equal(stat.confidence.n, 2);
  assert.equal(stat.confidence.method, 'wilson95');
  assert.ok(stat.confidence.scoreLow <= stat.score && stat.score <= stat.confidence.scoreHigh);

  // Competitor pressure is captured in the per-run breakdown.
  const q2run = result.runs.find((r) => r.query === 'q2');
  assert.deepEqual(q2run.competitorsFound, ['Beta']);
  assert.deepEqual(q2run.sources, [{ uri: 'https://beta.com/', title: 'Beta', domain: 'beta.com' }]);
});

test('domain citation without a text mention still counts as visibility', async () => {
  const engine = fakeEngine('eng', 'Eng', () => ({
    answer: 'Bu konuda kaynak olarak resmi siteye bakabilirsiniz.',
    sources: [{ uri: 'https://www.acme.com/hizmetler', title: 'Acme resmi site' }],
  }));

  const result = await runBrandScan({ brand, queries: ['q1'], engines: [engine] });
  const stat = result.byEngine.eng;

  assert.equal(stat.mentioned, 0);
  assert.equal(stat.cited, 1);
  assert.equal(stat.visible, 1);
  assert.equal(stat.score, 100);
  assert.equal(stat.mentionRate, 0);
  assert.equal(stat.citationRate, 1);
  assert.equal(stat.visibilityRate, 1);
  assert.equal(result.runs[0].visible, true);
});

test('runsPerQuery repeats each query and totals correctly', async () => {
  const engine = fakeEngine('eng', 'Eng', () => ({ answer: 'Acme harika bir seçim.', sources: [] }));
  const result = await runBrandScan({ brand, queries: ['q1', 'q2'], runsPerQuery: 3, engines: [engine] });
  assert.equal(result.byEngine.eng.totalRuns, 6);
  assert.equal(result.byEngine.eng.mentioned, 6);
  assert.equal(result.byEngine.eng.score, 100);
});

test('an engine that throws is skipped; other engines still produce scores', async () => {
  const good = fakeEngine('good', 'Good', () => ({ answer: 'Acme harika bir seçim.', sources: [] }));
  const bad = { id: 'bad', label: 'Bad', isAvailable: () => true, runQuery: async () => { throw new Error('429 quota'); } };

  const result = await runBrandScan({ brand, queries: ['q1'], engines: [good, bad] });

  assert.equal(result.byEngine.good.score, 100);
  assert.equal(result.byEngine.bad.totalRuns, 0);
  assert.equal(result.byEngine.bad.score, 0);
  assert.match(result.byEngine.bad.error, /429/);
  // Enabled list still includes both (they were active); only the run failed.
  assert.deepEqual(result.enabledEngineIds.sort(), ['bad', 'good']);
});

test('partial engine runs are discarded when that engine later errors', async () => {
  let calls = 0;
  const partial = fakeEngine('partial', 'Partial', () => {
    calls += 1;
    if (calls > 1) throw new Error('503 unavailable');
    return { answer: 'Acme harika.', sources: [] };
  });

  const result = await runBrandScan({ brand, queries: ['q1', 'q2'], engines: [partial] });
  assert.equal(result.runs.length, 0);
  assert.equal(result.byEngine.partial.totalRuns, 0);
  assert.equal(result.byEngine.partial.score, 0);
  assert.match(result.byEngine.partial.error, /503/);
});

test('multiple healthy engines each get an independent breakdown', async () => {
  const a = fakeEngine('a', 'A', () => ({ answer: 'Acme harika.', sources: [{ uri: 'https://acme.com' }] }));
  const b = fakeEngine('b', 'B', () => ({ answer: 'Beta fena değil.', sources: [] }));
  const result = await runBrandScan({ brand, queries: ['q1'], engines: [a, b] });
  assert.equal(result.byEngine.a.mentioned, 1);
  assert.equal(result.byEngine.a.cited, 1);
  assert.equal(result.byEngine.b.mentioned, 0);
  assert.deepEqual(result.runs.find((r) => r.engineId === 'b').competitorsFound, ['Beta']);
});

test('kaynaklar sanitize edilip CitationMetric koşu biçiminde korunur', async () => {
  const engine = fakeEngine('ai_overview', 'Google AI Overviews', () => ({
    answer: 'Sektör dizinini inceleyin.',
    sources: [
      { uri: 'https://sektordizini.com/liste?utm_source=ai#sonuc', title: 'Sektör Dizini' },
      { uri: 'javascript:alert(1)', title: 'geçersiz' },
    ],
  }));
  const result = await runBrandScan({ brand, queries: ['q1'], engines: [engine] });
  const compact = compactCitationRuns(result.runs);

  assert.equal(compact[0].engineLabel, 'Google AI Overviews');
  assert.deepEqual(compact[0].sources, [{
    uri: 'https://sektordizini.com/liste',
    title: 'Sektör Dizini',
    domain: 'sektordizini.com',
  }]);
  assert.deepEqual(buildSourceCoverage(compact), {
    totalRuns: 1,
    runsWithSources: 1,
    sourceRate: 1,
    uniqueDomains: 1,
  });
});

test('getEnabledEngines invents nothing when no provider API key is set', () => {
  // No GEMINI/OPENAI/PERPLEXITY keys in the test env -> no fake scores.
  assert.deepEqual(getEnabledEngines(), []);
});

test('isMeasurementFailure: engines enabled but zero runs = failure, not real 0%', () => {
  // All engines errored (e.g. 429) -> 0 runs despite being enabled -> failure.
  assert.equal(isMeasurementFailure(['gemini', 'openai'], 0), true);
  // Some runs succeeded -> a real (possibly low) measurement, not a failure.
  assert.equal(isMeasurementFailure(['gemini', 'openai'], 6), false);
  // No engines enabled at all (no keys) -> handled elsewhere, not a "failure" here.
  assert.equal(isMeasurementFailure([], 0), false);
});

test('buildScanFailureAnomaly: kota→CRITICAL, tüm-motor→CRITICAL, kısmi→WARNING, hatasız→null', () => {
  assert.equal(buildScanFailureAnomaly([], [], {}), null);
  const all = buildScanFailureAnomaly(['gemini', 'openai'], ['gemini', 'openai'], { gemini: { error: 'x' }, openai: { error: 'y' } });
  assert.equal(all.severity, 'CRITICAL'); // tüm motorlar düştü
  const partial = buildScanFailureAnomaly(['gemini', 'openai'], ['gemini'], { gemini: { error: 'timeout' } });
  assert.equal(partial.severity, 'WARNING'); // 1/2, kota değil
  const quota = buildScanFailureAnomaly(['gemini', 'openai', 'perplexity'], ['perplexity'], { perplexity: { error: 'quota exceeded (429)' } });
  assert.equal(quota.severity, 'CRITICAL'); // kota örüntüsü
  assert.match(quota.description, /kota/);
});

test('incompleteMeasurementEngines requires full coverage from every active engine', () => {
  const byEngine = {
    gemini: { totalRuns: 15 },
    openai: { totalRuns: 15 },
    perplexity: { totalRuns: 0, error: '503' },
  };
  assert.deepEqual(
    incompleteMeasurementEngines(['gemini', 'openai', 'perplexity'], byEngine, 15),
    ['perplexity']
  );
  assert.deepEqual(
    incompleteMeasurementEngines(['gemini', 'openai'], byEngine, 15),
    []
  );
});

test('summarizeMetricCoverage marks historical partial scans as incomplete', () => {
  const coverage = summarizeMetricCoverage({
    selfMentions: {
      totalRuns: 30,
      engines: ['gemini', 'openai', 'perplexity'],
      byEngine: {
        gemini: { label: 'Gemini', totalRuns: 0, score: 0, error: '503' },
        openai: { label: 'ChatGPT', totalRuns: 15, score: 27 },
        perplexity: { label: 'Perplexity', totalRuns: 15, score: 0 },
      },
    },
  });
  assert.equal(coverage.complete, false);
  assert.deepEqual(coverage.completedEngines, ['openai', 'perplexity']);
  assert.deepEqual(coverage.failedEngines, ['gemini']);
});

test('resolveScanCoverage: eksik motor taramayı ATMAZ — tamamlananlarla devam (kota churn fix)', () => {
  const byEngine = {
    gemini: { totalRuns: 15 },
    openai: { totalRuns: 15 },
    serpapi: { totalRuns: 0, error: 'quota 429' }, // SerpApi düştü
  };
  const r = resolveScanCoverage(['gemini', 'openai', 'serpapi'], byEngine, 15, 30);
  assert.deepEqual(r.incompleteEngines, ['serpapi']);
  assert.deepEqual(r.completedEngineIds, ['gemini', 'openai']);
  assert.equal(r.measurementFailed, false); // ≥1 motor tamamlandı → KAYDET + kota tüket
});

test('resolveScanCoverage: tüm motorlar düştü → measurementFailed (retry, kota tüketme)', () => {
  const byEngine = { gemini: { totalRuns: 0, error: '503' }, openai: { totalRuns: 0, error: '429' } };
  const r = resolveScanCoverage(['gemini', 'openai'], byEngine, 15, 0);
  assert.deepEqual(r.completedEngineIds, []);
  assert.equal(r.measurementFailed, true);
});

test('resolveScanCoverage: tam kapsam → hepsi tamam, başarısız değil', () => {
  const byEngine = { gemini: { totalRuns: 15 }, openai: { totalRuns: 15 } };
  const r = resolveScanCoverage(['gemini', 'openai'], byEngine, 15, 30);
  assert.deepEqual(r.incompleteEngines, []);
  assert.deepEqual(r.completedEngineIds, ['gemini', 'openai']);
  assert.equal(r.measurementFailed, false);
});

test('complete metric helpers skip a newer incomplete scan and keep the latest valid score', () => {
  const complete = {
    id: 'complete',
    score: 40,
    selfMentions: {
      totalRuns: 1,
      engines: ['gemini'],
      byEngine: { gemini: { totalRuns: 1, score: 40 } },
      coverage: { expectedRunsPerEngine: 1 },
    },
  };
  const incomplete = {
    id: 'incomplete',
    score: 0,
    selfMentions: {
      totalRuns: 0,
      engines: ['gemini'],
      byEngine: { gemini: { totalRuns: 0, score: 0, error: '429' } },
      coverage: { expectedRunsPerEngine: 1 },
    },
  };

  assert.deepEqual(completeMetrics([incomplete, complete]), [complete]);
  assert.equal(latestCompleteMetric([incomplete, complete])?.id, 'complete');
});

/* ═══════ 2026-08-22: mutasyon kampanyasında bulunan kapsam boşluğu ═══════ */

test('⚠️⚠️ skor AŞAĞI DEĞİL, EN YAKINA yuvarlanıyor (manşet sayı şişmesin)', async () => {
  /* ⚠️ `Math.round` mutasyonla `Math.ceil` yapıldı ve SÜİT YEŞİL KALDI: mevcut
     testlerin hepsi 1/2 = 0,5 gibi noktalarda ölçüyor, orada round/ceil/floor
     aynı sonucu veriyor ve yuvarlamayı ayırt edemiyorlar.
     Fark yönlü ve ürünün MANŞET SAYISINDA: 1/3 oranı `round` ile 33, `ceil` ile
     34 çıkıyor, yani `ceil` görünürlük puanını sistematik olarak YUKARI çekerdi.
     Ürünün konumu dürüst ölçüm; şişiren yönde bir yuvarlama, yanlış yönde hata. */
  const engine = fakeEngine('eng', 'Eng', (q) =>
    (q === 'q1'
      ? { answer: 'Acme harika.', sources: [{ uri: 'https://acme.com', title: 'Acme' }] }
      : { answer: 'Beta fena değil.', sources: [{ uri: 'https://beta.com', title: 'Beta' }] }));

  const r = await runBrandScan({ brand, queries: ['q1', 'q2', 'q3'], engines: [engine] });
  const stat = r.byEngine.eng;
  assert.equal(stat.totalRuns, 3);
  assert.equal(stat.visible, 1);
  assert.equal(stat.score, 33,
    `skor ${stat.score}; 1/3 için doğru yuvarlama 33 (ceil 34 verirdi ve puanı şişirirdi)`);
});
