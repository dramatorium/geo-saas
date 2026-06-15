/**
 * İstatistiksel güç / örneklem hesaplayıcı (ölçüm titizliği — dürüstlük kaması).
 *
 * "Mevcut örneklemle (n) saptayabileceğin en küçük görünürlük farkı ~X puan; Y puanlık
 * farkı %95 güven + %80 güçle saptamak için ~Z tarama gerek." Küçük örneklemde gözlenen
 * "artış"ın neden henüz güvenilir olmadığını DÜRÜSTÇE açıklar (Wilson/önce-sonra'yı tamamlar).
 *
 * İki-oran karşılaştırması, normal yaklaşım (z_alpha=1.96 çift-yön %5, z_beta=0.84 güç %80).
 * Tahminidir; SAF: ağsız, DB'siz → kolay test.
 */

const Z_ALPHA = 1.96; // çift yönlü %5
const Z_BETA = 0.84;  // %80 güç
const VAR_FLOOR = 0.05; // p=0/1'de varyans 0 olmasın (yanıltıcı n önle)

function clampRate(p) {
  const v = Number(p);
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/** Bir oran (lift) farkını saptamak için grup başına gereken yaklaşık koşu sayısı. */
export function requiredRunsForLift(baseRate, liftFraction, { zAlpha = Z_ALPHA, zBeta = Z_BETA } = {}) {
  const p1 = clampRate(baseRate);
  const delta = Math.abs(Number(liftFraction) || 0);
  if (delta <= 0) return Infinity;
  const p2 = clampRate(p1 + delta);
  const v1 = Math.max(p1 * (1 - p1), VAR_FLOOR * (1 - VAR_FLOOR));
  const v2 = Math.max(p2 * (1 - p2), VAR_FLOOR * (1 - VAR_FLOOR));
  const n = ((zAlpha + zBeta) ** 2) * (v1 + v2) / (delta ** 2);
  return Math.ceil(n);
}

/** Verilen örneklem n ile saptanabilecek en küçük oran farkı (MDE, yaklaşık). */
export function minDetectableLift(baseRate, n, { zAlpha = Z_ALPHA, zBeta = Z_BETA } = {}) {
  const runs = Number(n) || 0;
  if (runs <= 0) return null;
  const p1 = clampRate(baseRate);
  const v = Math.max(p1 * (1 - p1), VAR_FLOOR * (1 - VAR_FLOOR));
  // delta ≈ (z_a+z_b) * sqrt(2v/n)
  return (zAlpha + zBeta) * Math.sqrt((2 * v) / runs);
}

/**
 * @param {number} baseRatePct  mevcut görünürlük (0-100)
 * @param {number} n            mevcut koşu sayısı (totalRuns)
 * @param {number} targetLiftPct hedef fark (puan, vars. 15)
 * @returns {{currentN, baseRatePct, targetLiftPct, requiredN, mdePct, sufficient}}
 */
export function assessPower(baseRatePct, n, targetLiftPct = 15) {
  const p1 = clampRate((Number(baseRatePct) || 0) / 100);
  const runs = Math.max(0, Math.floor(Number(n) || 0));
  const target = Math.abs(Number(targetLiftPct) || 0) / 100;
  const requiredN = requiredRunsForLift(p1, target);
  const mde = minDetectableLift(p1, runs);
  return {
    currentN: runs,
    baseRatePct: Math.round(p1 * 100),
    targetLiftPct: Math.round(target * 100),
    requiredN: Number.isFinite(requiredN) ? requiredN : null,
    mdePct: mde == null ? null : Math.round(mde * 100),
    sufficient: Number.isFinite(requiredN) ? runs >= requiredN : false,
  };
}

export default { requiredRunsForLift, minDetectableLift, assessPower };
