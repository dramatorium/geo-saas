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
import { NOBET_ADIMLARI, adimAtlamaRaporu, otonomAdimKapisi } from '../scheduler/nobetKapisi.js';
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
  competitors = [],
} = {}) {
  const common = {
    api_key: apiKey,
    google_domain: env.SERPAPI_GOOGLE_DOMAIN,
    gl: env.SERPAPI_GL,
    hl: env.SERPAPI_HL,
  };
  // Rakipler AYNI organic_results'tan ayıklanır → EKSTRA SerpApi çağrısı YOK (#12).
  const comps = (Array.isArray(competitors) ? competitors : [])
    .map((c) => ({ id: c?.id || null, name: c?.name || '', domain: String(c?.domain || '').toLowerCase() }))
    .filter((c) => c.domain);
  const results = [];
  for (const query of queries) {
    try {
      const data = await requestFn({ engine: 'google', q: query, ...common });
      const hit = parseOrganicRank(data?.organic_results, domain);
      const row = { query, position: hit?.position ?? null, url: hit?.url || null };
      if (comps.length) {
        row.competitors = comps.map((c) => ({
          id: c.id,
          name: c.name,
          position: parseOrganicRank(data?.organic_results, c.domain)?.position ?? null,
        }));
      }
      results.push(row);
    } catch (err) {
      logger.warn('[serp-rank] sorgu hatası → atlandı', { query, error: err.message });
      results.push({ query, position: null, url: null, error: true });
    }
  }
  const ranked = results.filter((r) => typeof r.position === 'number' && r.position > 0);
  const avgPosition = ranked.length
    ? Math.round((ranked.reduce((sum, r) => sum + r.position, 0) / ranked.length) * 10) / 10
    : null;
  return {
    results,
    avgPosition,
    rankedCount: ranked.length,
    totalQueries: results.length,
    competitorRanks: comps.length ? summarizeCompetitorRanks(results) : [],
  };
}

/**
 * Saklanan rank sonuçlarından (results[].competitors) rakip-başına özet üretir
 * (ort. pozisyon + sıralı sorgu sayısı). SAF — hem taze hem geçmiş okumada çalışır.
 * @returns {Array<{id,name,avgPosition:number|null,rankedCount:number,totalQueries:number}>}
 */
export function summarizeCompetitorRanks(results) {
  const rows = Array.isArray(results) ? results : [];
  const byId = new Map();
  for (const r of rows) {
    for (const c of Array.isArray(r?.competitors) ? r.competitors : []) {
      const key = c?.id || c?.name;
      if (!key) continue;
      if (!byId.has(key)) byId.set(key, { id: c.id || null, name: c.name || '', positions: [], total: 0 });
      const agg = byId.get(key);
      agg.total += 1;
      if (typeof c.position === 'number' && c.position > 0) agg.positions.push(c.position);
    }
  }
  return [...byId.values()].map((a) => ({
    id: a.id,
    name: a.name,
    avgPosition: a.positions.length ? Math.round((a.positions.reduce((s, p) => s + p, 0) / a.positions.length) * 10) / 10 : null,
    rankedCount: a.positions.length,
    totalQueries: a.total,
  })).sort((x, y) => (x.avgPosition ?? 999) - (y.avgPosition ?? 999));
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

    // Rakipler aynı organic sonuçlardan ayıklanır (#12) — ekstra SerpApi maliyeti yok.
    const competitors = (await prisma.competitor.findMany({ where: { tenantId }, select: { id: true, name: true, url: true } }))
      .map((c) => ({ id: c.id, name: c.name, domain: rankDomain(c.url) }))
      .filter((c) => c.domain)
      .slice(0, 8);

    const snapshot = await buildRankSnapshot(queries, domain, { apiKey, requestFn, competitors });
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

/**
 * OTONOM (nöbet) giriş noktası: plan kapısı + env bayrağı BURADA, çağıranda değil.
 *
 * ⚠️⚠️ NEDEN AYRI FONKSİYON (08-14): `trackTenantSerpRank`in iki çağıranı var ve
 *    ikisi AYNI kuralı istemiyor:
 *      - haftalık nöbet  → plan kapsamıyorsa ÇALIŞMAMALI (ölçüldü: bayrak açıkken
 *        FREE tenant için izlenen sorgu başına 1 ÜCRETLİ SerpApi araması; SerpApi
 *        free katmanı ayda 100 ve AI Overviews ile aynı kotayı paylaşıyor),
 *      - `POST /insights/:tid/serp-rank/track` → `checkRole(['ADMIN'])` arkasında,
 *        operatörün bilerek harcadığı düğme; plan onu KAPATMAMALI.
 *    Bu yüzden kapı çekirdeğe değil OTONOM GİRİŞE kondu; desen `contentDrafts.js`
 *    ile aynı (`autoGenerateContentDrafts` kapılı, çekirdek rota kapılı).
 * ⚠️ Env bayrağı da burada: yeni bir cron yazan kişi `SERP_RANK_WEEKLY`i unutsa
 *    bile ücretli çağrı çıkmaz. Nöbet ayrıca kendi tarafında da bakıyor
 *    (o kontrol yalnız gereksiz DB okumasını önlüyor, kapı burası).
 * @returns {Promise<object>} `trackTenantSerpRank` sonucu ya da atlama raporu
 */
export async function otonomSerpRankTakibi(tenantId, {
  kapiFn = otonomAdimKapisi,
  // ⚠️ `env` nesnesi yüklemede DONDURULUYOR (config/env.js → Object.freeze), yani
  //    testte `process.env`i değiştirmek bu değeri DEĞİŞTİRMEZ. Bayrak bu yüzden
  //    parametre olarak da alınıyor; VARSAYILAN gerçek ayardır.
  bayrak = env.SERP_RANK_WEEKLY,
  ...opts
} = {}) {
  if (bayrak !== 'true') {
    /* Operatör ayarı; plan kararı DEĞİL. `atlandi` YOK: nöbet özetinde her hafta
       her tenant için "SERP kapalı" satırı üretmesin (özet o zaman okunmaz olur). */
    return { skipped: true, reason: 'serp_rank_weekly_off' };
  }
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return { skipped: true, reason: 'no_tenant' };

  const kapi = await kapiFn(tenant, { adim: NOBET_ADIMLARI.SERP_RANK });
  if (!kapi.izinli) {
    logger.info('[serp-rank] otonom takip atlandı (plan)', { tenantId, sebep: kapi.sebep });
    // Hem eski sözleşme (`skipped/reason`) hem nöbet özeti şekli tek nesnede.
    return { skipped: true, reason: 'plan', ...adimAtlamaRaporu(kapi) };
  }
  return trackTenantSerpRank(tenantId, opts);
}

/** Son N rank koşusunu döndürür (panel/geçmiş). */
export async function getSerpRankHistory(tenantId, { limit = 8 } = {}) {
  return prisma.serpRankCheck.findMany({
    where: { tenantId },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
}

export default {
  rankDomain,
  parseOrganicRank,
  buildRankSnapshot,
  trackTenantSerpRank,
  otonomSerpRankTakibi,
  getSerpRankHistory,
};
