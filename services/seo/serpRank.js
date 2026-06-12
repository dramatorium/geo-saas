/**
 * SERP rank takibi (tam SEO paketi — Faz 3) — SerpApi `engine=google`
 * `organic_results` üzerinden tracked sorgular için Google sıralaması.
 *
 * GSC (#7) zaten sitenin GÖRÜNDÜĞÜ sorgular için gerçek pozisyon verir (ücretsiz);
 * bu modül ise RANK ALMAK İSTEDİĞİN marka-nötr hedef sorgularda nerede olduğunu
 * ölçer (sitede henüz görünmeyebilir). Tamamlayıcı.
 *
 * MALİYET: SerpApi ÜCRETLİ + AI Overviews ile aynı kotayı paylaşır (free 100/ay).
 * Bu yüzden env-gated (SERPAPI_KEY) + sorgu sayısı sınırlı + OTOMATİK haftalık
 * DEĞİL (Faz 3a yalnız manuel tetikleme). Anahtar yoksa sessizce atlanır.
 */

import axios from 'axios';
import prisma from '../db/prisma.js';
import env from '../../config/env.js';
import logger from '../logger.js';

const MAX_QUERIES = 8;

export function rankDomain(url) {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      .hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * organic_results içinde tenant domainini bul → {position,url,title} | null (SAF).
 * Host tam-eşleşme veya `.domain` suffix eşleşmesi (alt.alan adları dahil).
 */
export function parseOrganicRank(organicResults, domain) {
  const rows = Array.isArray(organicResults) ? organicResults : [];
  const target = String(domain || '').toLowerCase();
  if (!target) return null;
  for (const row of rows) {
    const host = rankDomain(row?.link);
    if (host && (host === target || host.endsWith(`.${target}`))) {
      const position = Number(row?.position);
      return {
        position: Number.isFinite(position) && position > 0 ? position : null,
        url: String(row?.link || ''),
        title: String(row?.title || ''),
      };
    }
  }
  return null;
}

async function serpApiGet(params) {
  const { data } = await axios.get(env.SERPAPI_BASE_URL, { params, timeout: 30_000 });
  return data;
}

/**
 * Sorgu listesi için rank anlık görüntüsü kurar (enjekte-edilebilir fetch → testable).
 * Per-sorgu hata atlanır (graceful). DEPOLAMA YOK — saf veri üretir.
 * @returns {{results:Array, avgPosition:number|null, rankedCount:number, totalQueries:number}}
 */
export async function buildRankSnapshot(queries, domain, {
  apiKey,
  requestFn = serpApiGet,
} = {}) {
  const common = {
    api_key: apiKey,
    google_domain: env.SERPAPI_GOOGLE_DOMAIN,
    gl: env.SERPAPI_GL,
    hl: env.SERPAPI_HL,
  };
  const results = [];
  for (const query of queries) {
    try {
      const data = await requestFn({ engine: 'google', q: query, ...common });
      const hit = parseOrganicRank(data?.organic_results, domain);
      results.push({ query, position: hit?.position ?? null, url: hit?.url || null });
    } catch (err) {
      logger.warn('[serp-rank] sorgu hatası → atlandı', { query, error: err.message });
      results.push({ query, position: null, url: null, error: true });
    }
  }
  const ranked = results.filter((r) => typeof r.position === 'number' && r.position > 0);
  const avgPosition = ranked.length
    ? Math.round((ranked.reduce((sum, r) => sum + r.position, 0) / ranked.length) * 10) / 10
    : null;
  return { results, avgPosition, rankedCount: ranked.length, totalQueries: results.length };
}

/**
 * Bir tenant'ın tracked sorgularında SERP rank'ini ölçer ve SerpRankCheck olarak
 * saklar. env-gated (apiKey yoksa atlanır); ASLA fırlatmaz. `apiKey` enjekte
 * edilebilir (test/özel anahtar); varsayılan env.SERPAPI_KEY.
 * @returns {Promise<{skipped:boolean, reason?:string, checkId?:string, ...}>}
 */
export async function trackTenantSerpRank(tenantId, {
  requestFn = serpApiGet,
  apiKey = env.SERPAPI_KEY,
  limit = MAX_QUERIES,
} = {}) {
  try {
    if (!apiKey) return { skipped: true, reason: 'no_serpapi_key' };
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return { skipped: true, reason: 'no_tenant' };
    const domain = rankDomain(tenant.url);
    const queries = (Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : []).slice(0, limit);
    if (!domain || !queries.length) return { skipped: true, reason: 'no_queries' };

    const snapshot = await buildRankSnapshot(queries, domain, { apiKey, requestFn });
    const check = await prisma.serpRankCheck.create({
      data: {
        tenantId,
        results: snapshot.results,
        avgPosition: snapshot.avgPosition,
        rankedCount: snapshot.rankedCount,
        totalQueries: snapshot.totalQueries,
      },
    });
    return { skipped: false, checkId: check.id, ...snapshot };
  } catch (err) {
    logger.warn('[serp-rank] takip atlandı (degrade)', { tenantId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/** Son N rank koşusunu döndürür (panel/geçmiş). */
export async function getSerpRankHistory(tenantId, { limit = 8 } = {}) {
  return prisma.serpRankCheck.findMany({
    where: { tenantId },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
}

export default { rankDomain, parseOrganicRank, buildRankSnapshot, trackTenantSerpRank, getSerpRankHistory };
