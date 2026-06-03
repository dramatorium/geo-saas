/**
 * Atıf ölçümü güven aralığı (#4 — metodoloji sağlamlaştırma).
 *
 * AI cevapları non-deterministik: aynı sorgu farklı zamanlarda farklı cevap
 * verir (PRD risk). Her sorguyu N kez çalıştırıp (runsPerQuery) anılma oranını
 * tek bir yüzde olarak vermek yanıltıcı; oranı ± güven aralığıyla raporlamak
 * skoru inandırıcı kılar. Wilson score interval küçük örneklemde bile makul
 * (normal yaklaşımın aksine sınırlarda taşmaz).
 *
 * Saf fonksiyon — DB/ağ yok, kolay test edilir.
 */

/**
 * Bir orana (successes/n) Wilson score güven aralığı.
 * @param {number} successes  başarı sayısı (örn. anılan çalıştırma sayısı)
 * @param {number} n          toplam çalıştırma
 * @param {number} [z]        z-skoru (vars. 1.96 = %95)
 * @returns {{rate:number, low:number, high:number, n:number, z:number}}
 */
export function wilsonInterval(successes, n, z = 1.96) {
  const s = Math.max(0, Number(successes) || 0);
  const total = Math.max(0, Number(n) || 0);
  if (!total) return { rate: 0, low: 0, high: 0, n: 0, z };
  const p = s / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return {
    rate: p,
    low: Math.max(0, center - margin),
    high: Math.min(1, center + margin),
    n: total,
    z,
  };
}

/**
 * wilsonInterval'i panel/rapor için 0-100 skor bandına çevirir.
 * @returns {{scoreLow:number, scoreHigh:number, rate:number, n:number, method:string}}
 */
export function confidenceFromRuns(successes, n) {
  const ci = wilsonInterval(successes, n);
  return {
    scoreLow: Math.round(ci.low * 100),
    scoreHigh: Math.round(ci.high * 100),
    rate: ci.rate,
    n: ci.n,
    method: 'wilson95',
  };
}

export default { wilsonInterval, confidenceFromRuns };
