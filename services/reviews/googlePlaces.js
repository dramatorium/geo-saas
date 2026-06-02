/**
 * Google Places (yeni Places API v1) — yorum/puan sinyali.
 *
 * Bir işletmeyi adı + konumuyla arar, ortalama puan + toplam yorum sayısı +
 * (en fazla 5) yorum metnini çeker. Bu veri JSON-LD `aggregateRating`'e ve
 * llms.txt'e beslenir (otoriteyi yüzeye çıkaran citable sinyal).
 *
 * DİREKTİF: GOOGLE_PLACES_API_KEY yoksa veya API hata verirse ASLA fırlatmaz —
 * null döner, optimizasyon akışı bozulmadan devam eder (Iyzico/OpenAI gibi).
 *
 * Kapsam (resmi API sınırı): yer başına ~5 yorum + rating + userRatingCount.
 */

import axios from 'axios';
import env from '../../config/env.js';
import prisma from '../db/prisma.js';
import { detectLocation } from '../analytics/discoveryEngine.js';
import logger from '../logger.js';

const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.rating',
  'places.userRatingCount',
  'places.reviews',
].join(',');

export function isAvailable() {
  return Boolean(env.GOOGLE_PLACES_API_KEY);
}

/** Ham Places yanıtını normalize eder: { placeId, name, rating, reviewCount, reviews[] }. */
export function normalizePlace(place) {
  if (!place) return null;
  const reviews = Array.isArray(place.reviews) ? place.reviews : [];
  return {
    placeId: place.id || null,
    name: place.displayName?.text || null,
    rating: typeof place.rating === 'number' ? place.rating : null,
    reviewCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
    reviews: reviews
      .slice(0, 5)
      .map((r) => ({
        author: r.authorAttribution?.displayName || null,
        rating: typeof r.rating === 'number' ? r.rating : null,
        text: r.text?.text || r.originalText?.text || '',
        when: r.relativePublishTimeDescription || null,
      }))
      .filter((r) => r.text || r.rating != null),
  };
}

/**
 * İşletmeyi metin sorgusuyla arar; ilk eşleşmenin yorum/puan verisini döndürür.
 * Anahtar yoksa / hata olursa null (fırlatmaz).
 * @param {string} query  örn. "Karanfil Çiçekçilik Rize"
 * @returns {Promise<object|null>}
 */
export async function fetchPlaceReviews(query) {
  if (!isAvailable()) return null;
  const textQuery = String(query || '').trim();
  if (!textQuery) return null;
  try {
    const { data } = await axios.post(
      SEARCH_URL,
      { textQuery, languageCode: 'tr', regionCode: 'TR', maxResultCount: 1 },
      {
        timeout: 10_000,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.GOOGLE_PLACES_API_KEY,
          'X-Goog-FieldMask': FIELD_MASK,
        },
      }
    );
    const place = data?.places?.[0];
    if (!place) {
      logger.info('[reviews] Google Places eşleşme bulunamadı', { query: textQuery });
      return null;
    }
    return normalizePlace(place);
  } catch (err) {
    logger.warn('[reviews] Google Places çağrısı başarısız (atlandı)', {
      status: err.response?.status,
      error: err.response?.data?.error?.message || err.message,
    });
    return null;
  }
}

/**
 * Tenant'ın Google yorum sinyalini tazeler ve Postgres'e yazar.
 * Adı + (anahtar kelimelerden çıkarılan) konumla arar. ASLA fırlatmaz.
 * @returns {Promise<object|null>} normalize edilmiş yorum verisi veya null
 */
export async function refreshTenantReviews(tenantId) {
  try {
    if (!isAvailable()) return null;
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, industryKeywords: true },
    });
    if (!tenant?.name) return null;

    const location = detectLocation(tenant.industryKeywords || []);
    const query = [tenant.name, location].filter(Boolean).join(' ');
    const data = await fetchPlaceReviews(query);
    if (!data) return null;

    await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        googleRating: data.rating,
        googleReviewCount: data.reviewCount,
        reviewData: data,
        reviewsFetchedAt: new Date(),
      },
    });
    logger.info('[reviews] Google yorum sinyali kaydedildi', {
      tenantId,
      rating: data.rating,
      reviewCount: data.reviewCount,
      reviews: data.reviews.length,
    });
    return data;
  } catch (err) {
    logger.warn('[reviews] refreshTenantReviews atlandı (degrade)', { tenantId, error: err.message });
    return null;
  }
}

export default { isAvailable, fetchPlaceReviews, refreshTenantReviews };
