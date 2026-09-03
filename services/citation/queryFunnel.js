/**
 * Sorgu hunisi sınıflaması (#4) — tracked sorgulara satın alma hunisi etiketi.
 *
 * Aşamalar: problem (bilgi/çözüm arayışı, huni tepesi) → comparison (sağlayıcı
 * arama/karşılaştırma, alıcı niyeti) → brand (marka-spesifik, huni dibi).
 * B2B stratejik netlik: "Hangi aşamada görünmüyorum?" → aşamaya uygun içerik.
 *
 * TASARIM:
 *  - Heuristik sınıflandırıcı SAF + ücretsiz + deterministik (her yerde güvenle
 *    çağrılır). LLM etiketi yalnız sorgu ÜRETİMİNDE (nadir: onboarding/regenerate)
 *    bir kez alınır, Tenant.queryFunnelMap'e kalıcı yazılır; LLM yoksa/hata →
 *    heuristik fallback (asla fırlatmaz, "boş > yanlış").
 *  - Tracked sorgular bilinçli MARKA-NÖTR (adil benchmark invaryantı) → brand
 *    aşaması tracked ölçümde normalde boştur; bu panelde dürüstçe açıklanır
 *    (marka talebi GSC gerçek aramalarında izlenebilir).
 */

import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import logger from '../logger.js';

// Satın alma hunisi aşamaları (Keşif → Değerlendirme → Karar). İç anahtarlar
// İngilizce (discovery/evaluation/decision), UI etiketleri Türkçe.
export const FUNNEL_STAGE_ORDER = ['discovery', 'evaluation', 'decision'];

export const FUNNEL_STAGES = {
  discovery: {
    label: 'Keşif',
    description: 'Bilgi/çözüm arayışı ("nasıl", "nedir") — huni tepesi.',
    advice: 'Rehber + SSS içeriği ekleyin: AI, bilgi sorularında sizi kaynak göstersin; alıcı sizi değerlendirme aşamasından ÖNCE tanısın.',
  },
  evaluation: {
    label: 'Değerlendirme',
    description: 'Sağlayıcı arama/karşılaştırma ("en iyi", "öner", "fiyat") — alıcı niyeti.',
    advice: 'Müşteri güven sinyali (yorum/aggregateRating), hizmet kapsamı ve karar kriterleri (fiyat/hız/güven) sayfalarını güçlendirin: "en iyi X" cevaplarında anılmanın ham maddesi bunlar.',
  },
  decision: {
    label: 'Karar',
    description: 'Marka-spesifik arama — huni dibi.',
    advice: 'Marka sayfanız, Google yorumlarınız ve sameAs profilleriniz tutarlı olsun: markanızı soran kullanıcıya AI doğru ve güvenilir cevap versin.',
  },
};

// Geriye-dönük uyum: #4'ün eski taksonomisiyle (problem/comparison/brand) kayıtlı
// queryFunnelMap değerlerini yeni aşamalara eşler (veri kaybı/yeniden üretim YOK).
const STAGE_ALIASES = { problem: 'discovery', comparison: 'evaluation', brand: 'decision' };
function canonicalStage(stage) {
  // Aşama anahtarları İngilizce ASCII → plain toLowerCase (tr-locale "I"→"ı" bozar).
  const s = String(stage || '').toLowerCase().trim();
  const mapped = STAGE_ALIASES[s] || s;
  return FUNNEL_STAGE_ORDER.includes(mapped) ? mapped : null;
}

// Sıra önemli: decision > evaluation > discovery. Sağlayıcı-niyetli kalıplar
// ("hangi firma", "en iyi ... nasıl seçilir") bilgi kalıbıyla çakışınca
// alıcı niyeti kazanır (ölçüm sorguları öneri-niyetli üretilir).
const COMPARISON_PATTERNS = [
  /\ben iyi\b/, /\ben uygun\b/, /\ben kaliteli\b/, /öner/, /tavsiye/,
  /\bhangisi\b/, /\bhangi\b/, /\bvs\b/, /karşılaştır/, /fiyat/, /\bucuz/,
  /güvenilir/, /\bnereden\b/, /\bnerede\b/, /\bkimden\b/, /\bkim yapar\b/,
  /\bfirma/, /\bşirket/, /\bmarka\b/, /yorumlar/, /\bservis/,
];

const PROBLEM_PATTERNS = [
  /nasıl/, /\bnedir\b/, /\bneden\b/, /ne demek/, /ne işe yarar/, /yapılır/,
  /çözüm/, /\bsorun/, /belirti/, /zarar/, /fayda/, /bakım[ıi]?\b/, /rehber/,
  /ipucu|ipuç/, /adım adım/, /\böğren/,
];

function normalizeQuery(query) {
  return String(query || '').replace(/\s+/g, ' ').trim();
}

function brandTokens({ brandName, domain } = {}) {
  const tokens = [];
  const brand = String(brandName || '').toLocaleLowerCase('tr').trim();
  if (brand.length >= 3) tokens.push(brand);
  const hostBase = String(domain || '').toLocaleLowerCase('tr').split('.')[0];
  if (hostBase.length >= 3) tokens.push(hostBase);
  return tokens;
}

/**
 * Tek sorguyu huni aşamasına eşler (SAF heuristik; ağsız, deterministik).
 * Eşleşme yoksa 'evaluation' (Değerlendirme) varsayılır: çıplak kategori araması
 * ("rize çiçekçi") sağlayıcı arayışıdır.
 * @returns {'discovery'|'evaluation'|'decision'}
 */
export function classifyQueryFunnel(query, { brandName, domain } = {}) {
  const q = normalizeQuery(query).toLocaleLowerCase('tr');
  if (!q) return 'evaluation';
  for (const token of brandTokens({ brandName, domain })) {
    if (q.includes(token)) return 'decision';
  }
  if (COMPARISON_PATTERNS.some((re) => re.test(q))) return 'evaluation';
  if (PROBLEM_PATTERNS.some((re) => re.test(q))) return 'discovery';
  return 'evaluation';
}

/** Sorgu listesini heuristikle eşler → {sorgu: aşama}. */
export function heuristicFunnelMap(queries, opts = {}) {
  const map = {};
  for (const raw of queries || []) {
    const q = normalizeQuery(raw);
    if (q) map[q] = classifyQueryFunnel(q, opts);
  }
  return map;
}

/**
 * LLM cevabından {sorgu: aşama} eşlemesini ayıklar; yalnız bilinen sorgular ve
 * geçerli aşamalar kabul edilir (LLM uydurması eklenmez, "boş > yanlış").
 */
export function parseFunnelLabels(answer, queries) {
  const valid = new Map((queries || []).map((q) => {
    const norm = normalizeQuery(q);
    return [norm.toLocaleLowerCase('tr'), norm];
  }));
  const out = {};
  const text = String(answer || '');
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return out;
  let parsed;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
  for (const [key, value] of Object.entries(parsed)) {
    const original = valid.get(normalizeQuery(key).toLocaleLowerCase('tr'));
    const stage = canonicalStage(value); // alias + geçerlilik (eski/İngilizce karışık girdiye dayanıklı)
    if (original && stage) out[original] = stage;
  }
  return out;
}

function buildClassifyPrompt(queries) {
  return [
    'Aşağıdaki Türkçe arama sorgularını satın alma hunisi aşamasına göre sınıflandır.',
    'Aşamalar:',
    '- "discovery": bilgi/çözüm arayışı (nasıl, nedir, neden, rehber) — Keşif.',
    '- "evaluation": hizmet sağlayıcı arama/karşılaştırma (en iyi, öner, fiyat, hangisi) — Değerlendirme.',
    '- "decision": belirli bir marka/firma adıyla arama — Karar.',
    'Yalnızca bir JSON nesnesi döndür, başka açıklama yok. Örnek: {"sorgu": "evaluation"}',
    '',
    'Sorgular:',
    JSON.stringify(queries),
  ].join('\n');
}

/**
 * Sorgu setini LLM ile etiketler; LLM'in atladığı/uydurduğu her sorgu için
 * heuristik tamamlar. ASLA fırlatmaz — LLM yoksa tamamen heuristik döner.
 * @returns {Promise<{map:Object<string,string>, source:'llm'|'heuristic'}>}
 */
export async function classifyQueriesFunnel(queries, opts = {}) {
  const cleaned = (queries || []).map(normalizeQuery).filter(Boolean);
  if (!cleaned.length) return { map: {}, source: 'heuristic' };
  const fallback = heuristicFunnelMap(cleaned, opts);
  try {
    const { answer } = await generate(buildClassifyPrompt(cleaned), { locale: 'tr', grounding: false, multiline: true, kunye: promptKunyesi('sorgu-hunisi') });
    const llmLabels = parseFunnelLabels(answer, cleaned);
    if (!Object.keys(llmLabels).length) return { map: fallback, source: 'heuristic' };
    return { map: { ...fallback, ...llmLabels }, source: 'llm' };
  } catch (err) {
    logger.warn('[funnel] LLM sınıflama başarısız → heuristik', { error: err.message });
    return { map: fallback, source: 'heuristic' };
  }
}

const STAGE_FAIL_THRESHOLD = 34; // coaching QUERY_FAIL_THRESHOLD ile hizalı (%)
const STAGE_WIN_THRESHOLD = 67;

function stageTone(avgVisibility, measuredQueries) {
  if (!measuredQueries) return 'info';
  if (avgVisibility >= STAGE_WIN_THRESHOLD) return 'good';
  if (avgVisibility >= STAGE_FAIL_THRESHOLD) return 'warning';
  return 'critical';
}

/**
 * GSC gerçek arama sorgularını huni aşamasına göre kırar — GERÇEK talep sinyali
 * (clicks/impressions). Marka aramaları brandTokens ile 'decision'a düşer →
 * tracked'da boş kalan **Karar/marka talebi** aşamasını gerçek veriyle doldurur.
 * SAF. Veri yoksa null. @returns {{totalQueries,totalClicks,totalImpressions,stages:object[],brandDemand:object|null}|null}
 */
export function buildGscFunnelDemand(searchPerformance, { brandName, domain } = {}) {
  const rows = Array.isArray(searchPerformance?.queries) ? searchPerformance.queries : [];
  if (!rows.length) return null;
  const buckets = Object.fromEntries(FUNNEL_STAGE_ORDER.map((s) => [s, { queries: [], clicks: 0, impressions: 0 }]));
  let totalClicks = 0;
  let totalImpressions = 0;
  for (const row of rows) {
    const query = normalizeQuery(row?.query);
    if (!query) continue;
    const clicks = Number(row?.clicks) || 0;
    const impressions = Number(row?.impressions) || 0;
    const stage = classifyQueryFunnel(query, { brandName, domain });
    const bucket = buckets[stage];
    bucket.queries.push({ query, clicks, impressions, position: Number.isFinite(Number(row?.position)) ? Number(row.position) : null });
    bucket.clicks += clicks;
    bucket.impressions += impressions;
    totalClicks += clicks;
    totalImpressions += impressions;
  }
  const stages = FUNNEL_STAGE_ORDER.map((stage) => {
    const bucket = buckets[stage];
    const meta = FUNNEL_STAGES[stage];
    return {
      stage,
      label: meta.label,
      queryCount: bucket.queries.length,
      clicks: bucket.clicks,
      impressions: bucket.impressions,
      impressionShare: totalImpressions ? Math.round((bucket.impressions / totalImpressions) * 100) : 0,
      topQueries: bucket.queries.sort((a, b) => b.impressions - a.impressions).slice(0, 6),
    };
  });
  const decision = stages.find((s) => s.stage === 'decision');
  return {
    totalQueries: rows.length,
    totalClicks,
    totalImpressions,
    stages,
    brandDemand: decision && decision.queryCount
      ? { queryCount: decision.queryCount, clicks: decision.clicks, impressions: decision.impressions, topQueries: decision.topQueries }
      : null,
  };
}

/**
 * Tracked sorgular + per-sorgu tarama istatistiklerinden aşama kırılımı üretir.
 * SAF — kalıcı etiket (funnelMap) varsa onu, yoksa heuristiği kullanır.
 * @param {{trackedQueries?:string[], queryStats?:Array<{query:string,visibilityRate:number,totalRuns:number}>, funnelMap?:object, brandName?:string, domain?:string}} input
 * @returns {{stages:object[], stageByQuery:Object<string,string>, note:string}}
 */
export function buildFunnelBreakdown({
  trackedQueries = [],
  queryStats = [],
  funnelMap = {},
  brandName,
  domain,
  gscSearchPerformance = null,
} = {}) {
  const persisted = funnelMap && typeof funnelMap === 'object' && !Array.isArray(funnelMap) ? funnelMap : {};
  const statsByQuery = new Map();
  for (const item of queryStats || []) {
    const q = normalizeQuery(item?.query);
    if (q) statsByQuery.set(q, item);
  }
  // Evren: izlenen sorgular ∪ taranmış sorgular (eski metriklerde set değişmiş olabilir).
  const universe = [...new Set([
    ...(trackedQueries || []).map(normalizeQuery),
    ...statsByQuery.keys(),
  ].filter(Boolean))];

  const stageByQuery = {};
  const buckets = Object.fromEntries(FUNNEL_STAGE_ORDER.map((s) => [s, []]));
  for (const query of universe) {
    // Kalıcı etiket (yeni veya eski taksonomi) → canonical; yoksa heuristik.
    const stage = canonicalStage(persisted[query]) || classifyQueryFunnel(query, { brandName, domain });
    stageByQuery[query] = stage;
    const stats = statsByQuery.get(query);
    buckets[stage].push({
      query,
      score: stats ? Math.round((stats.visibilityRate || 0) * 100) : null, // null = henüz taranmadı
      totalRuns: stats ? stats.totalRuns || 0 : 0,
    });
  }

  const stages = FUNNEL_STAGE_ORDER.map((stage) => {
    const meta = FUNNEL_STAGES[stage];
    const queries = buckets[stage].sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
    const measured = queries.filter((q) => q.score !== null);
    const totalRuns = measured.reduce((sum, q) => sum + q.totalRuns, 0);
    const avgVisibility = totalRuns
      ? Math.round(measured.reduce((sum, q) => sum + (q.score * q.totalRuns), 0) / totalRuns)
      : null;
    const failing = measured.filter((q) => q.score < STAGE_FAIL_THRESHOLD).length;
    return {
      stage,
      label: meta.label,
      description: meta.description,
      queryCount: queries.length,
      measuredCount: measured.length,
      avgVisibility,
      failingCount: failing,
      tone: stageTone(avgVisibility, measured.length),
      // Aksiyon önerisi yalnız zayıf/boş aşamada — gürültü değil sinyal.
      advice: (!queries.length || failing > 0 || (avgVisibility !== null && avgVisibility < STAGE_FAIL_THRESHOLD))
        ? meta.advice
        : null,
      queries: queries.slice(0, 6),
    };
  });

  // Marka talebini (Karar) GSC gerçek aramalarından doldur — tracked marka-nötr
  // olduğu için bu aşama ölçümde boş kalır; gerçek arama verisi dürüstlük notunu kapatır.
  const gscDemand = buildGscFunnelDemand(gscSearchPerformance, { brandName, domain });

  return {
    stages,
    stageByQuery,
    gscDemand,
    note: gscDemand
      ? 'Ölçüm sorguları adil benchmark için marka-nötr; **marka talebi (Karar) aşağıda Search Console gerçek aramalarından** gösteriliyor.'
      : 'Ölçüm sorguları adil benchmark için marka-nötr üretilir; bu yüzden marka aşaması burada normalde boştur. Marka talebini Search Console gerçek aramalarında izleyin.',
  };
}

export default {
  FUNNEL_STAGES,
  FUNNEL_STAGE_ORDER,
  classifyQueryFunnel,
  heuristicFunnelMap,
  parseFunnelLabels,
  classifyQueriesFunnel,
  buildGscFunnelDemand,
  buildFunnelBreakdown,
};
