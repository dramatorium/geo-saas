/**
 * Görünürlük düşüş / rakip-geçiş / halüsinasyon alarmı (D4).
 *
 * AI görünürlüğü sürekli değişir (SGE indeksleri canlı). Bu modül her tam taramadan
 * sonra önemli olumsuz değişimleri yakalar ve AnomalyLog'a yazılacak uyarılar üretir
 * (panel + portföy + haftalık e-postada görünür):
 *   - visibility_drop : skor önceki ölçüme göre eşik üstü DÜŞTÜ (hafta-üstü-hafta).
 *   - competitor_overtake : bir rakip senden daha sık anılıyor.
 *   - hallucination : D1 olgusal tutarsızlık bayrakları çıktı.
 *
 * DÜRÜST: eşikler şeffaf; düşük örneklemde (minRuns altı) düşüş/geçiş alarmı verilmez
 * (gürültü). SAF: ağsız, DB'siz → kolay test.
 */

/** Skor önceki ölçüme göre eşik üstü düştü mü (puan farkı). */
export function detectVisibilityDrop(latestScore, previousScore, thresholdPct = 10) {
  const a = Number(latestScore);
  const b = Number(previousScore);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { dropped: false, deltaPct: 0, before: null, after: null };
  const delta = Math.round(a - b);
  return { dropped: delta <= -thresholdPct, deltaPct: delta, before: Math.round(b), after: Math.round(a) };
}

/** Tenant'ın görünürlük oranını aşan en baskın rakip (>=2 anılma). */
export function topCompetitorOvertake(competitorMentions, totalRuns, visibilityRate) {
  const total = Number(totalRuns) || 0;
  if (!total) return null;
  const vis = Number(visibilityRate) || 0;
  let top = null;
  for (const [name, count] of Object.entries(competitorMentions || {})) {
    const c = Number(count) || 0;
    const rate = c / total;
    if (c >= 2 && rate > vis && (!top || rate > top.rate)) top = { name, rate, count: c };
  }
  return top;
}

/**
 * @param {object} args
 * @param {{score,visibilityRate,totalRuns,competitorMentions}} args.latest
 * @param {{score}|null} args.previous  önceki tam metrik (yoksa düşüş alarmı atlanır)
 * @param {{flaggedRuns}} [args.factuality]  D1 özeti
 * @returns {Array<{type,severity,description}>}
 */
export function buildVisibilityAlerts({ latest, previous, factuality, thresholdPct = 10, minRuns = 8 } = {}) {
  const alerts = [];
  const lScore = Number(latest?.score) || 0;
  const lRuns = Number(latest?.totalRuns) || 0;
  const lVis = Number(latest?.visibilityRate) || 0;

  if (previous && lRuns >= minRuns) {
    const d = detectVisibilityDrop(lScore, previous.score, thresholdPct);
    if (d.dropped) {
      alerts.push({
        type: 'visibility_drop',
        severity: (Math.abs(d.deltaPct) >= 20 || lScore < 20) ? 'CRITICAL' : 'WARNING',
        description: `AI görünürlüğü düştü: %${d.before} → %${d.after} (${d.deltaPct} puan, önceki taramaya göre).`,
      });
    }
  }

  if (lRuns >= minRuns) {
    const c = topCompetitorOvertake(latest?.competitorMentions, lRuns, lVis);
    if (c) {
      alerts.push({
        type: 'competitor_overtake',
        severity: 'WARNING',
        description: `Rakip seni geçiyor: "${c.name}" yanıtların %${Math.round(c.rate * 100)}'inde anılıyor; senin görünürlüğün %${Math.round(lVis * 100)}.`,
      });
    }
  }

  if (factuality && Number(factuality.flaggedRuns) > 0) {
    alerts.push({
      type: 'hallucination',
      severity: 'WARNING',
      description: `AI seni yanlış anlatıyor olabilir: ${factuality.flaggedRuns} yanıtta doğrulanmış verinle tutarsızlık (olgusal doğruluk).`,
    });
  }

  return alerts;
}

export default { detectVisibilityDrop, topCompetitorOvertake, buildVisibilityAlerts };
