import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectorOf, computeSectorBenchmarks, tenantSectorComparison } from '../../services/insights/sectorBenchmark.js';

test('sectorOf: businessType (jenerik değilse) → ilk industryKeyword', () => {
  assert.equal(sectorOf({ businessType: 'Çiçekçi' }), 'çiçekçi');
  assert.equal(sectorOf({ businessType: 'Organization', industryKeywords: ['Diş Kliniği', 'İstanbul'] }), 'diş kliniği');
  assert.equal(sectorOf({ industryKeywords: ['Avukat'] }), 'avukat');
});

test('computeSectorBenchmarks: minSample altı sektör gizlenir (k-anonimlik)', () => {
  const rows = [
    { sector: 'çiçekçi', score: 40 }, { sector: 'çiçekçi', score: 60 }, { sector: 'çiçekçi', score: 50 },
    { sector: 'avukat', score: 80 }, // tek → gizli
  ];
  const b = computeSectorBenchmarks(rows, { minSample: 3 });
  assert.ok(b['çiçekçi']);
  assert.equal(b['çiçekçi'].count, 3);
  assert.equal(b['çiçekçi'].avgScore, 50);  // (40+60+50)/3
  assert.equal(b['çiçekçi'].topScore, 60);
  assert.equal(b.avukat, undefined);         // minSample altı
});

test('tenantSectorComparison: üst/alt/civar + benchmark yoksa available:false', () => {
  const b = computeSectorBenchmarks(
    [{ sector: 'çiçekçi', score: 40 }, { sector: 'çiçekçi', score: 60 }, { sector: 'çiçekçi', score: 50 }],
    { minSample: 3 },
  );
  assert.equal(tenantSectorComparison('çiçekçi', 70, b).standing, 'above');  // 70 vs 50 → +20
  assert.equal(tenantSectorComparison('çiçekçi', 30, b).standing, 'below');  // 30 vs 50 → -20
  assert.equal(tenantSectorComparison('çiçekçi', 52, b).standing, 'average'); // +2
  assert.equal(tenantSectorComparison('avukat', 90, b).available, false);     // benchmark yok
  assert.equal(tenantSectorComparison('çiçekçi', 70, b).delta, 20);
});

test('⚠️⚠️ ÖLÇÜMÜ OLMAYAN kiracı "sektör ortalamasının altında" sayılmıyor', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: `Math.round(Number(tenantScore) || 0)` yüzünden
     `tenantSectorComparison('çiçekçi', null, benchmarks)` ->
     `{available:true, tenantScore:0, sectorAvg:50, delta:-50, standing:'below'}`
     dönüyordu. `buildSectorBenchmark` tam ölçümü olmayan kiracı için `myScore`u
     null geçiyor, yani HİÇ TARANMAMIŞ bir işletmeye "sektör ortalamasının 50
     puan altındasın" deniyordu. Uç canlı ve CLIENT rolüne açık.
     ⚠️ `Number(null)` SIFIRDIR: `Number.isFinite(Number(x))` tek başına bu
        hatayı kapatmıyor (denendi, null yine 0'a düşüyordu). */
  const b = computeSectorBenchmarks(
    [{ sector: 'çiçekçi', score: 40 }, { sector: 'çiçekçi', score: 60 }, { sector: 'çiçekçi', score: 50 }],
    { minSample: 3 },
  );
  for (const olcumsuz of [null, undefined]) {
    const r = tenantSectorComparison('çiçekçi', olcumsuz, b);
    assert.equal(r.available, false, `${olcumsuz} skor ölçülmüş gibi kıyaslanıyor`);
    assert.equal(r.reason, 'no_complete_metric');
    assert.equal(r.delta, undefined, 'ölçüm yokken fark üretiliyor');
    assert.equal(r.standing, undefined, 'ölçüm yokken hüküm kuruluyor');
    assert.equal(r.tenantScore, undefined, 'ölçüm yokken skor uyduruluyor');
  }
});

test('⚠️ ÖLÇÜLMÜŞ sıfır skor kıyasa GİRİYOR (ölçülmemişle karıştırılmıyor)', () => {
  const b = computeSectorBenchmarks(
    [{ sector: 'çiçekçi', score: 40 }, { sector: 'çiçekçi', score: 60 }, { sector: 'çiçekçi', score: 50 }],
    { minSample: 3 },
  );
  const r = tenantSectorComparison('çiçekçi', 0, b);
  assert.equal(r.available, true, 'gerçekten ölçülüp 0 çıkan kiracı kıyastan düştü');
  assert.equal(r.tenantScore, 0);
  assert.equal(r.standing, 'below');
});
