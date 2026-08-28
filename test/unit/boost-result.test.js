import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBoostResult } from '../../services/boost/boostVerifier.js';

const verifiedRun = {
  status: 'VERIFIED',
  deployedAt: new Date('2026-06-01T00:00:00Z'),
  verifiedAt: new Date('2026-06-08T00:00:00Z'),
  impact: {
    verdict: 'improved',
    queries: [
      { query: 'a', before: 0.2, after: 0.6, delta: 0.4, measured: true },
      { query: 'b', before: 0.0, after: 0.4, delta: 0.4, measured: true },
      { query: 'c', before: null, after: null, delta: null, measured: false }, // ölçülmedi → hariç
    ],
    aggregate: { before: { visible: 2, total: 24 }, after: { visible: 18, total: 24 }, significant: true },
  },
};

test('summarizeBoostResult: VERIFIED impact → önce/sonra yüzde + gün + anlamlılık', () => {
  const p = summarizeBoostResult(verifiedRun);
  assert.equal(p.beforePct, 10); // (0.2+0)/2
  assert.equal(p.afterPct, 50);  // (0.6+0.4)/2
  assert.equal(p.deltaPct, 40);
  assert.equal(p.measuredQueries, 2);
  assert.equal(p.days, 7);
  assert.equal(p.significant, true);  // aggregate.significant yansır
  assert.equal(p.sampleRuns, 24);     // after.total
});

test('⚠️⚠️ summarizeBoostResult: "ölçemedim" bayrağı özete taşınıyor (guarantee + public rapor okuyor)', () => {
  /* ⚠️⚠️ `compareCommonEngines(null, …)` boş nesne döndürüyor: `comparable:false`
     VE `engineSetChanged:false`. Bu "motor seti değişmedi" değil, "kıyaslayamadım"
     demektir; özet bunu ayırt edemezse public rapor ve vaka çalışması ölçülmemiş
     bir sonucu "doğrulanmış" diye basar. */
  const bos = { comparable: false, engineSetChanged: false, common: [], dropped: [], added: [] };
  const p = summarizeBoostResult({ ...verifiedRun, impact: { ...verifiedRun.impact, engineCoverage: bos } });
  assert.equal(p.coverageUnknown, true, 'kıyaslanamamış kapsam "değişmemiş" sayılıyor');

  // Açık alan da okunuyor (yeni kayıtlarda `measureBoostImpact` yazıyor).
  const acik = summarizeBoostResult({ ...verifiedRun, impact: { ...verifiedRun.impact, coverageUnknown: true } });
  assert.equal(acik.coverageUnknown, true);

  // Gerçekten kıyaslanmış kapsamda bayrak KALKMIYOR (aşırı düzeltme yok).
  const olculdu = summarizeBoostResult({
    ...verifiedRun,
    impact: { ...verifiedRun.impact, engineCoverage: { comparable: true, engineSetChanged: false, common: ['gemini'] } },
  });
  assert.equal(olculdu.coverageUnknown, false);
  assert.equal(olculdu.engineSetChanged, false);

  /* ⚠️ `engineCoverage` HİÇ YOK (08-17 öncesi kayıt): geriye dönük "belirsiz"
     İLAN EDİLMİYOR. O kayıtlarda hiçbir kompozisyon verisi yok; varsayım
     üretmek düzeltilen sınıfın kendisi olurdu, kaynakta kapatıldı. */
  assert.equal(summarizeBoostResult(verifiedRun).coverageUnknown, false);
});

test('summarizeBoostResult: VERIFIED değil / impact yok / ölçülen yok → null', () => {
  assert.equal(summarizeBoostResult(null), null);
  assert.equal(summarizeBoostResult({ status: 'DEPLOYED', impact: { queries: [{ measured: true, before: 0, after: 1 }] } }), null);
  assert.equal(summarizeBoostResult({ status: 'VERIFIED', impact: null }), null);
  assert.equal(summarizeBoostResult({ status: 'VERIFIED', impact: { queries: [{ measured: false }] } }), null);
});
