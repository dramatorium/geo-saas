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

/**
 * Tenant skorunu sektör ortalamasıyla kıyaslar; sektör benchmark'ı yoksa available:false.
 *
 * ⚠️⚠️ ÖLÇÜMÜ OLMAYAN KİRACI "SEKTÖR ORTALAMASININ ALTINDA" SAYILMIYOR (08-28).
 *    Eski satır `Math.round(Number(tenantScore) || 0)` idi; `buildSectorBenchmark`
 *    tam ölçümü olmayan kiracı için `myScore = null` geçiyor ve `|| 0` onu 0'a
 *    çeviriyordu. Ölçüldü: `tenantSectorComparison('çiçekçi', null, benchmarks)`
 *    -> `{available:true, tenantScore:0, sectorAvg:50, delta:-50, standing:'below'}`.
 *    Yani HİÇ TARANMAMIŞ bir işletmeye "sektör ortalamasının 50 puan altındasın"
 *    deniyordu; uç canlı ve CLIENT rolüne açık.
 * ⚠️ 0 ile null AYRI: gerçekten ölçülüp 0 çıkan kiracı (hiçbir AI yanıtında
 *    anılmıyor) kıyasa GİRMELİ, o yüzden süzgeç `Number.isFinite`, truthy değil.
 * ⚠️ Ölçüm yokken `delta`/`standing` HİÇ ÜRETİLMİYOR: alanları null göndermek,
 *    okuyan yüzeylerin (`|| 0`) yeniden 0'a düşürmesine davetiye olurdu.
 */
export function tenantSectorComparison(tenantSector, tenantScore, benchmarks) {
  const sector = norm(tenantSector);
  const b = benchmarks?.[sector];
  if (!b) return { available: false, sector, reason: 'no_sector_benchmark' };
  /* ⚠️ `Number(null)` SIFIRDIR: tek başına `Number.isFinite(Number(x))` bu
     hatayı kapatmıyor (denendi, null yine 0'a düşüyordu). Boş değerler önce
     eleniyor, sayıya çevirme sonra. */
  const bos = tenantScore === null || tenantScore === undefined
    || (typeof tenantScore === 'string' && !tenantScore.trim())
    || typeof tenantScore === 'boolean';
  const ham = bos ? NaN : Number(tenantScore);
  if (!Number.isFinite(ham)) return { available: false, sector, reason: 'no_complete_metric' };
  const score = Math.round(ham);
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
