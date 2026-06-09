/**
 * Google Search Console REST istemcisi (axios; googleapis SDK'sı yok).
 *
 * Akış: refresh token → access token → (Sites API ile property eşle) → URL
 * Inspection API ile sayfaların index durumunu çek. Saf yardımcılar (domainOf,
 * pickPropertyForUrl, parseInspection, buildIndexSummary, tenantInspectionUrls)
 * ağsız test edilir; getAccessToken/exchangeCode/listProperties/inspectUrl HTTP yapar.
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
    inspectedAt: (now instanceof Date ? now : new Date()).toISOString(),
  };
}

/** Tenant için denetlenecek URL'ler (şimdilik ana sayfa). */
export function tenantInspectionUrls(tenant) {
  const raw = tenant?.url;
  if (!raw) return [];
  const url = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return [url];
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
export async function fetchIndexSummary({ refreshToken, siteUrl, urls = [] }) {
  const accessToken = await getAccessToken(refreshToken);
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

export default {
  domainOf,
  pickPropertyForUrl,
  parseInspection,
  buildIndexSummary,
  tenantInspectionUrls,
  getAccessToken,
  exchangeCode,
  listProperties,
  inspectUrl,
  fetchIndexSummary,
};
