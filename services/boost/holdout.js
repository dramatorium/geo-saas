/**
 * Holdout / kontrol grubu — diff-in-diff nedensellik (MOAT).
 *
 * "Doğrulanmış GEO"yu korelasyondan NEDENSELLİĞE taşır. Boost'lanan sorgular (treatment)
 * ile boost'lanmayan ama izlenen sorgular (control) arasındaki önce/sonra artış farkı:
 *   diff-in-diff = treatment artışı − control artışı.
 * treatment >> control → artış boost'tan KAYNAKLANIYOR (genel trend değil) → nedensel sonuç.
 * ikisi de eşit arttıysa → DÜRÜSTÇE "genel trend, boost'a izole edilemez".
 *
 * Boost MEKANİZMASINA dokunmaz; mevcut metrik + boost geçmişi üstünde ANALİZ katmanı.
 * computeHoldout SAF (per-query oran haritası alır); buildHoldoutAnalysis prisma alır.
 */

import prisma from '../db/prisma.js';
import { perQueryVisibility } from './boostVerifier.js';
import { completeMetrics } from '../citation/measurement.js';

const MARGIN_PCT = 5; // gürültüden ayır (yüzde puanı)

function normalizeQuery(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

/** Bir sorgu kümesinin önce→sonra ortalama görünürlük değişimi (hem önce hem sonra ölçülenler). */
function avgDelta(baselineByQuery, afterByQuery, queries) {
  let sum = 0;
  let n = 0;
  for (const q of queries) {
    const b = baselineByQuery[q];
    const a = afterByQuery[q];
    if (!a || !b || !b.total || !a.total) continue;
    sum += (a.rate - b.rate);
    n += 1;
  }
  return { avg: n ? sum / n : 0, n };
}

/**
 * @param {Object} baselineByQuery  perQueryVisibility (önce) — normalize sorgu anahtarlı
 * @param {Object} afterByQuery     perQueryVisibility (sonra)
 * @param {string[]} treatmentQueries  boost'lanan (normalize)
 * @param {string[]} controlQueries    kontrol (normalize)
 * @returns {{treatmentDeltaPct,controlDeltaPct,diffInDiff,treatmentN,controlN,verdict}}
 */
export function computeHoldout(baselineByQuery, afterByQuery, treatmentQueries, controlQueries, { marginPct = MARGIN_PCT } = {}) {
  const t = avgDelta(baselineByQuery, afterByQuery, treatmentQueries);
  const c = avgDelta(baselineByQuery, afterByQuery, controlQueries);
  const treatmentDeltaPct = Math.round(t.avg * 100);
  const controlDeltaPct = Math.round(c.avg * 100);
  const diffInDiff = treatmentDeltaPct - controlDeltaPct;
  let verdict;
  if (t.n < 2 || c.n < 2) verdict = 'insufficient';
  else if (treatmentDeltaPct > marginPct && diffInDiff > marginPct) verdict = 'causal';
  else if (treatmentDeltaPct > marginPct) verdict = 'trend';
  else verdict = 'flat';
  return { treatmentDeltaPct, controlDeltaPct, diffInDiff, treatmentN: t.n, controlN: c.n, verdict };
}

/**
 * Tenant düzeyinde holdout: boost'lanan sorgu birleşimi (treatment) vs izlenen kalan
 * (control); en erken ve en güncel TAM metrikten önce/sonra. Anlamsızsa available:false.
 * @returns {Promise<{available,reason?,...}>}
 */
export async function buildHoldoutAnalysis(tenantId, { prismaClient = prisma, marginPct = MARGIN_PCT } = {}) {
  const tenant = await prismaClient.tenant.findUnique({ where: { id: tenantId }, select: { id: true, trackedQueries: true } });
  if (!tenant) return { available: false, reason: 'no_tenant' };

  const boosts = await prismaClient.boostRun.findMany({
    where: { tenantId, status: { in: ['DEPLOYED', 'VERIFIED'] } },
    select: { targetQueries: true },
    take: 50,
  });
  const treatmentSet = new Set();
  for (const b of boosts) {
    for (const q of Array.isArray(b.targetQueries) ? b.targetQueries : []) treatmentSet.add(normalizeQuery(q));
  }
  treatmentSet.delete('');
  if (!treatmentSet.size) return { available: false, reason: 'no_boosted_queries' };

  const allQueries = (Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : []).map(normalizeQuery).filter(Boolean);
  const treatmentQueries = allQueries.filter((q) => treatmentSet.has(q));
  const controlQueries = allQueries.filter((q) => !treatmentSet.has(q));
  if (controlQueries.length < 2) return { available: false, reason: 'no_control_group' };

  const metrics = await prismaClient.citationMetric.findMany({
    where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 90,
    select: { score: true, selfMentions: true, scannedAt: true },
  });
  const completes = completeMetrics(metrics); // en güncel → en eski
  if (completes.length < 2) return { available: false, reason: 'need_two_scans' };
  const latest = completes[0];
  const baseline = completes[completes.length - 1];

  const baselineByQuery = perQueryVisibility(baseline, allQueries);
  const afterByQuery = perQueryVisibility(latest, allQueries);
  const holdout = computeHoldout(baselineByQuery, afterByQuery, treatmentQueries, controlQueries, { marginPct });

  return {
    available: true,
    ...holdout,
    treatmentCount: treatmentQueries.length,
    controlCount: controlQueries.length,
    baselineAt: baseline.scannedAt || null,
    latestAt: latest.scannedAt || null,
  };
}

export default { computeHoldout, buildHoldoutAnalysis };
