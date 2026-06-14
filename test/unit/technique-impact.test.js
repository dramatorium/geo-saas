import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTechniqueImpact, isAnalyzableRun } from '../../services/boost/techniqueImpact.js';

/** Test boost run kurucu: teknik sinyalleri + ölçülmüş etki. */
function run(signals, avgDelta, status = 'VERIFIED') {
  return {
    status,
    deployment: { geoTechniques: { signals } },
    impact: { measured: 2, avgDelta },
  };
}

const sample = [
  run({ citations: true, statistics: true, quotations: false, faq: true }, 0.40),
  run({ citations: true, statistics: false, quotations: false, faq: false }, 0.30),
  // VERIFIED DEĞİL ama ölçülmüş (flat) → survivorship bias'ı önlemek için DAHİL edilmeli:
  run({ citations: false, statistics: true, quotations: false, faq: true }, 0.05, 'DEPLOYED'),
  run({ citations: false, statistics: false, quotations: false, faq: false }, 0.00),
];

test('analyzeTechniqueImpact: VAR/YOK gruplarını gerçek lift ile kıyaslar → "helps"', () => {
  const r = analyzeTechniqueImpact(sample);
  assert.equal(r.analyzedRuns, 4);
  const cite = r.techniques.find((t) => t.technique === 'citations');
  assert.equal(cite.withCount, 2);
  assert.equal(cite.withoutCount, 2);
  assert.equal(cite.avgLiftWith, 35);    // (40+30)/2
  assert.equal(cite.avgLiftWithout, 2.5); // (5+0)/2
  assert.equal(cite.marginalLift, 32.5);
  assert.equal(cite.verdict, 'helps');
  assert.equal(cite.princetonRefPct, 115); // bağlam referansı korunur
});

test('analyzeTechniqueImpact: kontrol grubu yoksa "insufficient" (uydurma kesinlik yok)', () => {
  const r = analyzeTechniqueImpact(sample);
  const quote = r.techniques.find((t) => t.technique === 'quotations');
  assert.equal(quote.withCount, 0); // hiçbir koşuda yok → kıyaslanamaz
  assert.equal(quote.verdict, 'insufficient');
  assert.equal(quote.marginalLift, null);
});

test('analyzeTechniqueImpact: topTechnique en yüksek pozitif marjinal lift', () => {
  const r = analyzeTechniqueImpact(sample);
  assert.ok(r.topTechnique);
  assert.equal(r.topTechnique.technique, 'citations'); // 32.5 > diğerleri
});

test('analyzeTechniqueImpact: VERIFIED olmayan ama ölçülmüş koşular sayılır (survivorship yok)', () => {
  const r = analyzeTechniqueImpact(sample);
  // 3. koşu DEPLOYED+flat; yine de analiz edildiyse citations.withoutCount=2 olur (yukarıda doğrulandı)
  const stat = r.techniques.find((t) => t.technique === 'statistics');
  assert.equal(stat.withCount + stat.withoutCount, 4);
});

test('isAnalyzableRun / analyzeTechniqueImpact: sinyali veya ölçümü olmayan koşular elenir', () => {
  assert.equal(isAnalyzableRun(run({ citations: true }, 0.2)), true);
  assert.equal(isAnalyzableRun({ deployment: {}, impact: { measured: 2, avgDelta: 0.1 } }), false); // sinyal yok
  assert.equal(isAnalyzableRun({ deployment: { geoTechniques: { signals: {} } }, impact: { measured: 0, avgDelta: 0.1 } }), false); // ölçülmemiş
  assert.equal(isAnalyzableRun({ deployment: { geoTechniques: { signals: {} } }, impact: { measured: 2, avgDelta: 'x' } }), false); // delta sayı değil
  const mixed = [...sample, { deployment: {}, impact: { measured: 2, avgDelta: 0.9 } }];
  assert.equal(analyzeTechniqueImpact(mixed).analyzedRuns, 4); // geçersiz olan sayılmaz
});

test('analyzeTechniqueImpact: küçük örneklem → düşük güven + uyarı notu', () => {
  const r = analyzeTechniqueImpact([sample[0], sample[3]]);
  assert.equal(r.analyzedRuns, 2);
  assert.equal(r.confidence, 'low');
  assert.match(r.note, /örneklem düşük/);
});

test('analyzeTechniqueImpact: boş giriş → 0 koşu, topTechnique yok, hepsi insufficient', () => {
  const r = analyzeTechniqueImpact([]);
  assert.equal(r.analyzedRuns, 0);
  assert.equal(r.topTechnique, null);
  assert.ok(r.techniques.every((t) => t.verdict === 'insufficient'));
});
