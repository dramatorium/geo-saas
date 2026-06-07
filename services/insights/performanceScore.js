const SCORE_MIN = 0;
const SCORE_MAX = 100;

export const AI_PERFORMANCE_WEIGHTS = Object.freeze({
  visibility: 0.7,
  readiness: 0.2,
  trust: 0.1,
});

function clampScore(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, value));
}

function roundScore(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Gerçek AI görünürlüğü ölçülmeden veya canlı site teknik olarak taranmadan
 * birleşik skor yayınlanmaz. Böylece hazırlık puanı görünürlük gibi sunulmaz.
 */
export function calculateAiPerformanceScore({ visibilityScore, readinessScore, trustScore = 0 } = {}) {
  const visibility = clampScore(visibilityScore);
  const readiness = clampScore(readinessScore);
  const trust = clampScore(trustScore) ?? 0;
  if (visibility === null || readiness === null) return null;

  return roundScore(
    visibility * AI_PERFORMANCE_WEIGHTS.visibility
      + readiness * AI_PERFORMANCE_WEIGHTS.readiness
      + trust * AI_PERFORMANCE_WEIGHTS.trust
  );
}

/**
 * Güven sinyali, yalnızca tenant'ta ölçülebilen dış kanıtlarla hesaplanır:
 * Google yorum kalitesi/hacmi ve markayı bağlayan sameAs profilleri.
 */
export function calculateTrustSignalScore(tenant = {}) {
  const rating = clampScore(
    typeof tenant.googleRating === 'number' ? (tenant.googleRating / 5) * 100 : null
  );
  const reviewCount = Number.isFinite(tenant.googleReviewCount)
    ? Math.max(0, tenant.googleReviewCount)
    : 0;
  const sameAsCount = Array.isArray(tenant.sameAsLinks) ? tenant.sameAsLinks.filter(Boolean).length : 0;

  const ratingEvidence = rating === null || reviewCount === 0 ? 0 : rating * 0.4;
  const reviewVolume = Math.min(reviewCount / 20, 1) * 20;
  const entityEvidence = Math.min(sameAsCount / 3, 1) * 40;

  return roundScore(ratingEvidence + reviewVolume + entityEvidence);
}

export default {
  AI_PERFORMANCE_WEIGHTS,
  calculateAiPerformanceScore,
  calculateTrustSignalScore,
};
