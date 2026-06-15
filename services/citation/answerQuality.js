/**
 * Yanıt kalitesi özeti (C2) — "var/yok"un ötesi.
 *
 * Tarama koşularındaki (selfMentions.runs) per-yanıt `position` (markanın yanıttaki
 * sırası, rakiplere göre) ve `sentiment` (marka çevresi duygusu, heuristik) alanlarını
 * toplar: ortalama sıra, sıra dağılımı, duygu kırılımı, "AI seni şöyle anlatıyor"
 * örneği + negatif anlatım alarmı.
 *
 * DÜRÜSTLÜK: sentiment sözlük-tabanlı HEURISTIKtir (negasyonu tam çözmez) → "tahmini"
 * diye sunulur. Eski koşularda alanlar yoksa measured 0 (sessiz). SAF: ağsız.
 */

function isVisible(run) {
  return Boolean(run && (run.visible || run.mentioned || run.cited));
}

/**
 * @param {Array} runs  metric.selfMentions.runs
 * @returns {{measured,avgPosition,bestPosition,positionDistribution,sentiment,negativeAlarm,sample,source}}
 */
export function summarizeAnswerQuality(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  const positions = [];
  const positionDistribution = {};
  const sentiment = { positive: 0, neutral: 0, negative: 0 };
  let sentimentMeasured = 0;
  let measured = 0;
  let sample = null; // negatif/olumlu bir anlatım örneği (sorgu + motor + duygu)
  const compTally = new Map(); // G1 — rakip-başına duygu

  for (const run of list) {
    if (!isVisible(run)) continue;
    measured += 1;
    if (Number.isFinite(run.position) && run.position >= 1) {
      const p = Math.round(run.position);
      positions.push(p);
      positionDistribution[p] = (positionDistribution[p] || 0) + 1;
    }
    if (run.sentiment === 'positive' || run.sentiment === 'neutral' || run.sentiment === 'negative') {
      sentiment[run.sentiment] += 1;
      sentimentMeasured += 1;
      // Negatif örneği önceliklendir (en aksiyon-değerli), yoksa ilk anlamlı örnek.
      if (!sample || (run.sentiment === 'negative' && sample.sentiment !== 'negative')) {
        sample = { query: run.query, engine: run.engineLabel || run.engineId || null, sentiment: run.sentiment };
      }
    }
    // G1 — rakiplerin duygusu (AI rakibi nasıl anlatıyor).
    for (const cs of Array.isArray(run.competitorSentiment) ? run.competitorSentiment : []) {
      const name = cs && cs.name;
      if (!name) continue;
      const cur = compTally.get(name) || { name, positive: 0, neutral: 0, negative: 0, total: 0 };
      if (cs.sentiment === 'positive' || cs.sentiment === 'neutral' || cs.sentiment === 'negative') {
        cur[cs.sentiment] += 1;
        cur.total += 1;
      }
      compTally.set(name, cur);
    }
  }

  // Rakip duygu özeti + "rakip senden daha olumlu" açığı (markanın olumlusundan fazla olumlu).
  const competitorSentiment = [...compTally.values()]
    .filter((c) => c.total > 0)
    .sort((a, b) => b.positive - a.positive || b.total - a.total)
    .slice(0, 5);
  const competitorEdge = competitorSentiment.find((c) => c.positive > sentiment.positive) || null;

  const avgPosition = positions.length
    ? Math.round((positions.reduce((a, b) => a + b, 0) / positions.length) * 10) / 10
    : null;
  const dominant = sentimentMeasured
    ? (['negative', 'positive', 'neutral'].sort((a, b) => sentiment[b] - sentiment[a])[0])
    : null;

  return {
    measured,
    positionsMeasured: positions.length,
    avgPosition,
    bestPosition: positions.length ? Math.min(...positions) : null,
    positionDistribution,
    sentiment: { ...sentiment, measured: sentimentMeasured, dominant },
    negativeAlarm: sentiment.negative > 0,
    sample,
    competitorSentiment,        // G1 — rakip-başına duygu kırılımı
    competitorEdge,             // G1 — AI'ın senden daha olumlu anlattığı rakip (varsa)
    source: 'heuristic',
  };
}

export default { summarizeAnswerQuality };
