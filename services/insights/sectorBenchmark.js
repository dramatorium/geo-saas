/**
 * Sektör benchmark (MOAT) — anonim cross-tenant agrega.
 *
 * "Senin sektöründe (çiçekçi/klinik/inşaat) ortalama AI görünürlük %X, sen %Y'desin."
 * Müşteri arttıkça veri zenginleşir → network effect (rakiplerin feature-parity ile
 * geçemeyeceği tek alan). Profound bunu prompt-volume ile yapar; biz TR-sektör skoruyla.
 *
 * GİZLİLİK/DÜRÜSTLÜK: yalnız AGREGA (başka tenant tanımlanmaz); bir sektörde en az
 * `minSample` (vars. 3) tenant olmadan benchmark gösterilmez (k-anonimlik + gürültü).
 * Yeterli veri yoksa açıkça "yeterli veri yok" döner (uydurma ortalama YOK).
 *
 * compute + comparison fonksiyonları SAF; buildSectorBenchmark prisma alır.
 */

import prisma from '../db/prisma.js';
import { latestCompleteMetric } from '../citation/measurement.js';

const MIN_SECTOR_SAMPLE = 3;

function norm(value) {
  return String(value || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
}

/** Tenant'ın sektör etiketi: businessType (jenerik değilse) → ilk industryKeyword. */
export function sectorOf(tenant) {
  const bt = norm(tenant?.businessType);
  if (bt && bt !== 'organization' && bt !== 'işletme') return bt;
  const kw = (Array.isArray(tenant?.industryKeywords) ? tenant.industryKeywords : []).map(norm).filter(Boolean);
  return kw[0] || bt || '';
}

/**
 * @param {Array<{sector,score}>} rows  tenant başına bir satır (en güncel TAM skor)
 * @returns {Object<string,{sector,count,avgScore,medianScore,topScore}>}  yalnız minSample+ sektörler
 */
export function computeSectorBenchmarks(rows, { minSample = MIN_SECTOR_SAMPLE } = {}) {
  const bySector = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const sector = norm(r?.sector);
    const score = Number(r?.score);
    if (!sector || !Number.isFinite(score)) continue;
    if (!bySector.has(sector)) bySector.set(sector, []);
    bySector.get(sector).push(score);
  }
  const out = {};
  for (const [sector, scores] of bySector) {
    if (scores.length < minSample) continue; // k-anonimlik + gürültü eşiği
    const sorted = [...scores].sort((a, b) => a - b);
    const avg = Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length);
    out[sector] = {
      sector,
      count: sorted.length,
      avgScore: avg,
      medianScore: Math.round(sorted[Math.floor(sorted.length / 2)]),
      topScore: Math.round(sorted[sorted.length - 1]),
    };
  }
  return out;
}

/** Tenant skorunu sektör ortalamasıyla kıyaslar; sektör benchmark'ı yoksa available:false. */
export function tenantSectorComparison(tenantSector, tenantScore, benchmarks) {
  const sector = norm(tenantSector);
  const b = benchmarks?.[sector];
  if (!b) return { available: false, sector };
  const score = Math.round(Number(tenantScore) || 0);
  const delta = score - b.avgScore;
  return {
    available: true,
    sector,
    tenantScore: score,
    sectorAvg: b.avgScore,
    sectorMedian: b.medianScore,
    sectorTop: b.topScore,
    sampleSize: b.count,
    delta,
    standing: delta >= 5 ? 'above' : delta <= -5 ? 'below' : 'average',
  };
}

/**
 * Orkestrasyon: tüm tenant'ların en güncel TAM skorundan sektör benchmark'ı +
 * istek sahibi tenant'ın kıyası. Anonim (yalnız agrega).
 * @returns {Promise<{skipped?:boolean, sector, comparison, sectorsTracked, minSample}>}
 */
export async function buildSectorBenchmark(tenantId, { prismaClient = prisma, minSample = MIN_SECTOR_SAMPLE } = {}) {
  const me = await prismaClient.tenant.findUnique({
    where: { id: tenantId }, select: { id: true, businessType: true, industryKeywords: true },
  });
  if (!me) return { skipped: true, reason: 'no_tenant' };

  const tenants = await prismaClient.tenant.findMany({
    select: {
      id: true, businessType: true, industryKeywords: true,
      metrics: { orderBy: { scannedAt: 'desc' }, take: 10, select: { score: true, selfMentions: true, scannedAt: true } },
    },
    take: 5000,
  });

  const rows = [];
  let myScore = null;
  for (const t of tenants) {
    const m = latestCompleteMetric(t.metrics);
    if (!m) continue;
    const row = { sector: sectorOf(t), score: m.score };
    rows.push(row);
    if (t.id === tenantId) myScore = m.score;
  }

  const benchmarks = computeSectorBenchmarks(rows, { minSample });
  const comparison = tenantSectorComparison(sectorOf(me), myScore, benchmarks);
  return {
    skipped: false,
    sector: sectorOf(me),
    myScore,
    comparison,
    sectorsTracked: Object.keys(benchmarks).length,
    minSample,
  };
}

export default { sectorOf, computeSectorBenchmarks, tenantSectorComparison, buildSectorBenchmark };
