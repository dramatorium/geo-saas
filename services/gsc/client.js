/**
 * Google Search Console REST istemcisi (axios; googleapis SDK'sı yok).
 *
 * Akış: refresh token → access token → (Sites API ile property eşle) → URL
 * Inspection + Search Analytics ile index ve organik performans sinyallerini çek.
 * Saf yardımcılar ağsız test edilir; HTTP yapan fonksiyonlar dosyanın altındadır.
 */

import axios from 'axios';
import env from '../../config/env.js';
import logger from '../logger.js';
import {
  TOKEN_ENDPOINT,
  buildRefreshBody,
  buildTokenExchangeBody,
  parseTokenResponse,
  resolveRedirectUri,
} from './oauth.js';

const SITES_ENDPOINT = 'https://searchconsole.googleapis.com/webmasters/v3/sites';
const INSPECT_ENDPOINT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const SEARCH_ANALYTICS_ENDPOINT = 'https://www.googleapis.com/webmasters/v3/sites';
const DAY_MS = 86_400_000;
const SEARCH_DAYS = 28;
const SEARCH_LAG_DAYS = 3;
const SEARCH_ROW_LIMIT = 5000;
const LOW_CTR_MIN_IMPRESSIONS = 10;
const LOW_CTR_THRESHOLD = 0.03;

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function normalizeQuery(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

function pageUrlKey(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  } catch {
    return String(value || '').trim();
  }
}

function querySimilarity(target, candidate) {
  const a = normalizeQuery(target);
  const b = normalizeQuery(candidate);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  const at = new Set(a.split(' ').filter((token) => token.length > 1));
  const bt = new Set(b.split(' ').filter((token) => token.length > 1));
  if (!at.size || !bt.size) return 0;
  const overlap = [...at].filter((token) => bt.has(token)).length;
  return overlap / Math.max(at.size, bt.size);
}

/** URL → çıplak domain (www. atılır). */
export function domainOf(url) {
  try {
    const u = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return String(url || '').replace(/^www\./, '').toLowerCase();
  }
}

/** Tenant URL'ine en uygun GSC property'sini seç (sc-domain tercih, sonra url-prefix). */
export function pickPropertyForUrl(properties = [], tenantUrl = '') {
  const domain = domainOf(tenantUrl);
  if (!domain) return null;
  const list = Array.isArray(properties) ? properties : [];
  const byDomain = list.find((p) => p?.siteUrl === `sc-domain:${domain}`);
  if (byDomain) return byDomain.siteUrl;
  const byPrefix = list.find((p) => /^https?:\/\//.test(p?.siteUrl || '') && domainOf(p.siteUrl) === domain);
  return byPrefix ? byPrefix.siteUrl : null;
}

/** URL Inspection yanıtını sadeleştirir. */
export function parseInspection(data, inspectionUrl) {
  const r = data?.inspectionResult?.indexStatusResult || {};
  return {
    url: inspectionUrl,
    verdict: r.verdict || 'VERDICT_UNSPECIFIED', // PASS | FAIL | NEUTRAL | PARTIAL
    coverageState: r.coverageState || null,
    indexingState: r.indexingState || null,
    robotsTxtState: r.robotsTxtState || null, // ALLOWED | DISALLOWED
    pageFetchState: r.pageFetchState || null,
    lastCrawlTime: r.lastCrawlTime || null,
    googleCanonical: r.googleCanonical || null,
  };
}

/** Birden çok inspection → özet (indexli sayısı + sorunlular). */
export function buildIndexSummary(inspections = [], now = new Date()) {
  const list = Array.isArray(inspections) ? inspections : [];
  const indexed = list.filter((i) => i.verdict === 'PASS').length;
  const problems = list
    .filter((i) => i.verdict !== 'PASS')
    .map((i) => ({ url: i.url, verdict: i.verdict, coverageState: i.coverageState, robotsTxtState: i.robotsTxtState }));
  return {
    checked: list.length,
    indexed,
    problems,
    sample: list.slice(0, 5),
    inspections: list.slice(0, 25),
    inspectedAt: (now instanceof Date ? now : new Date()).toISOString(),
  };
}

/** Tenant için denetlenecek URL'ler: ana sayfa + sitemap'ten önemli aynı-site sayfaları. */
export function tenantInspectionUrls(tenant, discoveredUrls = [], maxUrls = 10) {
  const raw = tenant?.url;
  if (!raw) return [];
  const root = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  const rootDomain = domainOf(root);
  const limit = Math.max(1, Math.min(Number(maxUrls) || 10, 25));
  const urls = [];
  const seen = new Set();
  for (const candidate of [root, ...(Array.isArray(discoveredUrls) ? discoveredUrls : [])]) {
    try {
      const url = new URL(candidate, root);
      url.hash = '';
      const normalized = url.toString();
      if (!['http:', 'https:'].includes(url.protocol) || domainOf(normalized) !== rootDomain || seen.has(normalized)) continue;
      seen.add(normalized);
      urls.push(normalized);
      if (urls.length >= limit) break;
    } catch {
      // Geçersiz sitemap girdisi atlanır.
    }
  }
  return urls;
}

/** Search Analytics için tamamlanmış son 28 günlük tarih aralığı. */
export function searchAnalyticsDateRange(now = new Date(), days = SEARCH_DAYS, lagDays = SEARCH_LAG_DAYS) {
  const end = new Date(now instanceof Date ? now : new Date(now));
  end.setUTCHours(0, 0, 0, 0);
  end.setTime(end.getTime() - Math.max(0, Number(lagDays) || 0) * DAY_MS);
  const start = new Date(end.getTime() - (Math.max(1, Number(days) || SEARCH_DAYS) - 1) * DAY_MS);
  return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
}

/** Search Analytics query+page satırlarını sadeleştirir. */
export function parseSearchAnalyticsRows(data) {
  return (Array.isArray(data?.rows) ? data.rows : [])
    .map((row) => ({
      query: String(row?.keys?.[0] || '').trim(),
      page: String(row?.keys?.[1] || '').trim(),
      clicks: round(row?.clicks, 2),
      impressions: round(row?.impressions, 2),
      ctr: round(row?.ctr, 4),
      position: round(row?.position, 2),
    }))
    .filter((row) => row.query && row.page && row.impressions > 0);
}

function aggregateRows(rows, field, limit = 20) {
  const grouped = new Map();
  for (const row of rows) {
    const key = row[field];
    const current = grouped.get(key) || { [field]: key, clicks: 0, impressions: 0, weightedPosition: 0 };
    current.clicks += row.clicks;
    current.impressions += row.impressions;
    current.weightedPosition += row.position * row.impressions;
    grouped.set(key, current);
  }
  return [...grouped.values()]
    .map((item) => ({
      [field]: item[field],
      clicks: round(item.clicks, 2),
      impressions: round(item.impressions, 2),
      ctr: item.impressions ? round(item.clicks / item.impressions, 4) : 0,
      position: item.impressions ? round(item.weightedPosition / item.impressions, 2) : 0,
    }))
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    .slice(0, limit);
}

/** Takip edilen/Boost hedef sorgularını, GSC'deki en ilgili gerçek sayfaya eşler. */
export function buildQueryPageRoutes(rows, targetQueries = []) {
  const parsed = Array.isArray(rows) ? rows : [];
  return [...new Set((Array.isArray(targetQueries) ? targetQueries : []).map((q) => String(q || '').trim()).filter(Boolean))]
    .map((query) => {
      const candidates = parsed
        .map((row) => ({ ...row, relevance: querySimilarity(query, row.query) }))
        .filter((row) => row.relevance >= 0.5)
        .sort((a, b) => b.relevance - a.relevance || b.impressions - a.impressions || b.clicks - a.clicks || a.position - b.position);
      const best = candidates[0];
      if (!best) return null;
      return {
        query,
        targetPage: best.page,
        matchedQuery: best.query,
        matchType: best.relevance === 1 ? 'exact' : 'related',
        clicks: best.clicks,
        impressions: best.impressions,
        ctr: best.ctr,
        position: best.position,
      };
    })
    .filter(Boolean);
}

/** Search Analytics satırlarından sorgu/sayfa performansı ve aksiyon fırsatları üretir. */
export function buildSearchPerformance(rows, {
  targetQueries = [],
  startDate = null,
  endDate = null,
  now = new Date(),
} = {}) {
  const parsed = Array.isArray(rows) ? rows : [];
  const impressions = parsed.reduce((sum, row) => sum + row.impressions, 0);
  const clicks = parsed.reduce((sum, row) => sum + row.clicks, 0);
  const weightedPosition = parsed.reduce((sum, row) => sum + row.position * row.impressions, 0);
  const lowCtr = parsed
    .filter((row) => row.impressions >= LOW_CTR_MIN_IMPRESSIONS && row.ctr < LOW_CTR_THRESHOLD && row.position <= 20)
    .map((row) => ({
      ...row,
      opportunityScore: round(row.impressions * (LOW_CTR_THRESHOLD - row.ctr), 2),
    }))
    .sort((a, b) => b.opportunityScore - a.opportunityScore || b.impressions - a.impressions)
    .slice(0, 20);
  return {
    period: { startDate, endDate, days: SEARCH_DAYS },
    totals: {
      clicks: round(clicks, 2),
      impressions: round(impressions, 2),
      ctr: impressions ? round(clicks / impressions, 4) : 0,
      position: impressions ? round(weightedPosition / impressions, 2) : 0,
    },
    queries: aggregateRows(parsed, 'query'),
    pages: aggregateRows(parsed, 'page'),
    lowCtr,
    targetRoutes: buildQueryPageRoutes(parsed, targetQueries),
    fetchedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
  };
}

/**
 * Sitemap önceliklerine ek olarak gerçek gösterim alan ve Boost rotası olan
 * sayfaları URL Inspection planının önüne alır.
 */
export function mergeInspectionUrls(baseUrls = [], searchPerformance = {}, maxUrls = 15) {
  const base = Array.isArray(baseUrls) ? baseUrls : [];
  const root = base[0];
  const rootDomain = domainOf(root);
  const limit = Math.max(1, Math.min(Number(maxUrls) || 15, 25));
  const candidates = [
    root,
    ...(Array.isArray(searchPerformance?.targetRoutes) ? searchPerformance.targetRoutes.map((item) => item?.targetPage) : []),
    ...(Array.isArray(searchPerformance?.pages) ? searchPerformance.pages.map((item) => item?.page) : []),
    ...(Array.isArray(searchPerformance?.lowCtr) ? searchPerformance.lowCtr.map((item) => item?.page) : []),
    ...base.slice(1),
  ];
  const seen = new Set();
  const urls = [];
  for (const candidate of candidates) {
    if (!candidate || (rootDomain && domainOf(candidate) !== rootDomain)) continue;
    const key = pageUrlKey(candidate);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    urls.push(candidate);
    if (urls.length >= limit) break;
  }
  return urls;
}

/** Search Analytics sayfa/rota verisini gerçek URL Inspection sonucu ile birleştirir. */
export function enrichSearchPerformanceWithIndex(searchPerformance = {}, indexSummary = {}) {
  const inspections = Array.isArray(indexSummary?.inspections)
    ? indexSummary.inspections
    : (Array.isArray(indexSummary?.sample) ? indexSummary.sample : []);
  const byUrl = new Map(inspections.map((item) => [pageUrlKey(item?.url), item]));
  const annotate = (item, field) => {
    const inspection = byUrl.get(pageUrlKey(item?.[field]));
    const verdict = inspection?.verdict;
    const indexState = verdict === 'PASS'
      ? 'indexed'
      : (['FAIL', 'NEUTRAL', 'PARTIAL'].includes(verdict)
          ? 'not_indexed'
          : (Number(item?.impressions) > 0 ? 'search_visible' : 'unknown'));
    return {
      ...item,
      indexState,
      boostEligible: indexState !== 'not_indexed',
      recommendedAction: indexState === 'not_indexed' ? 'fix_index' : 'boost',
      ...(inspection ? {
        indexVerdict: inspection.verdict,
        coverageState: inspection.coverageState || null,
        robotsTxtState: inspection.robotsTxtState || null,
      } : {}),
    };
  };
  const pages = (Array.isArray(searchPerformance?.pages) ? searchPerformance.pages : []).map((item) => annotate(item, 'page'));
  const lowCtr = (Array.isArray(searchPerformance?.lowCtr) ? searchPerformance.lowCtr : []).map((item) => annotate(item, 'page'));
  const targetRoutes = (Array.isArray(searchPerformance?.targetRoutes) ? searchPerformance.targetRoutes : [])
    .map((item) => annotate(item, 'targetPage'));
  return {
    ...searchPerformance,
    pages,
    lowCtr,
    targetRoutes,
    routeIssues: targetRoutes.filter((item) => !item.boostEligible),
  };
}

/** refresh token → access token. */
export async function getAccessToken(refreshToken, {
  clientId = env.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET,
} = {}) {
  const body = buildRefreshBody({ refreshToken, clientId, clientSecret });
  const { data } = await axios.post(TOKEN_ENDPOINT, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 8000,
  });
  const { accessToken } = parseTokenResponse(data);
  if (!accessToken) throw new Error('gsc: access token alınamadı (refresh).');
  return accessToken;
}

/** authorization code → tokens (callback'te). */
export async function exchangeCode(code) {
  const body = buildTokenExchangeBody({
    code,
    clientId: env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: resolveRedirectUri(),
  });
  const { data } = await axios.post(TOKEN_ENDPOINT, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 8000,
  });
  return parseTokenResponse(data);
}

/** Kullanıcının erişebildiği GSC property'leri. */
export async function listProperties(accessToken) {
  const { data } = await axios.get(SITES_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 8000,
  });
  return Array.isArray(data?.siteEntry) ? data.siteEntry : [];
}

/** Tek URL index denetimi. */
export async function inspectUrl(accessToken, { siteUrl, inspectionUrl, languageCode = 'tr' }) {
  const { data } = await axios.post(
    INSPECT_ENDPOINT,
    { inspectionUrl, siteUrl, languageCode },
    { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, timeout: 10000 },
  );
  return parseInspection(data, inspectionUrl);
}

/** Orkestrasyon: refresh → her URL için inspect → özet. Tekil URL hatası tolere edilir. */
export async function fetchIndexSummary({ refreshToken, accessToken: suppliedAccessToken, siteUrl, urls = [] }) {
  const accessToken = suppliedAccessToken || await getAccessToken(refreshToken);
  const inspections = [];
  for (const inspectionUrl of urls) {
    try {
      inspections.push(await inspectUrl(accessToken, { siteUrl, inspectionUrl }));
    } catch (err) {
      logger.warn('[gsc] URL inspect hatası', { inspectionUrl, error: err.message });
      inspections.push({ url: inspectionUrl, verdict: 'ERROR', coverageState: (err.message || '').slice(0, 120) });
    }
  }
  return buildIndexSummary(inspections);
}

/** Son 28 günlük web sorgu+sayfa performansını çeker. */
export async function fetchSearchPerformance(accessToken, {
  siteUrl,
  targetQueries = [],
  now = new Date(),
  rowLimit = SEARCH_ROW_LIMIT,
} = {}) {
  const { startDate, endDate } = searchAnalyticsDateRange(now);
  const { data } = await axios.post(
    `${SEARCH_ANALYTICS_ENDPOINT}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      startDate,
      endDate,
      dimensions: ['query', 'page'],
      type: 'web',
      aggregationType: 'auto',
      dataState: 'final',
      rowLimit: Math.max(1, Math.min(Number(rowLimit) || SEARCH_ROW_LIMIT, 25_000)),
    },
    { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, timeout: 15_000 },
  );
  return buildSearchPerformance(parseSearchAnalyticsRows(data), { targetQueries, startDate, endDate, now });
}

/** Tek refresh ile Search Analytics'i çekip inspection planını zenginleştirir ve index özetini üretir. */
export async function fetchGscSummary({
  refreshToken,
  siteUrl,
  urls = [],
  targetQueries = [],
  now = new Date(),
}, {
  accessTokenFn = getAccessToken,
  searchPerformanceFn = fetchSearchPerformance,
  indexSummaryFn = fetchIndexSummary,
} = {}) {
  const accessToken = await accessTokenFn(refreshToken);
  const searchPerformance = await searchPerformanceFn(accessToken, { siteUrl, targetQueries, now }).catch((err) => ({
      ...buildSearchPerformance([], { targetQueries, ...searchAnalyticsDateRange(now), now }),
      error: String(err?.message || err).slice(0, 240),
    }));
  const inspectionUrls = mergeInspectionUrls(urls, searchPerformance);
  const index = await indexSummaryFn({ accessToken, siteUrl, urls: inspectionUrls });
  return {
    ...index,
    searchPerformance: enrichSearchPerformanceWithIndex(searchPerformance, index),
  };
}

export default {
  domainOf,
  pickPropertyForUrl,
  parseInspection,
  buildIndexSummary,
  tenantInspectionUrls,
  searchAnalyticsDateRange,
  parseSearchAnalyticsRows,
  buildQueryPageRoutes,
  buildSearchPerformance,
  mergeInspectionUrls,
  enrichSearchPerformanceWithIndex,
  getAccessToken,
  exchangeCode,
  listProperties,
  inspectUrl,
  fetchIndexSummary,
  fetchSearchPerformance,
  fetchGscSummary,
};
