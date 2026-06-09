/**
 * Güvenli sitemap keşfi.
 *
 * robots.txt + yaygın sitemap yollarını dener, sitemap indexlerini sınırlı
 * derinlikte açar ve yalnız aynı siteye ait, HTML sayfası olabilecek URL'leri
 * döndürür. Tüm ağ çağrıları SSRF korumalı safeGet üzerinden geçer.
 */

import * as cheerio from 'cheerio';
import { safeGet } from '../ssrfGuard.js';
import logger from '../logger.js';

const DEFAULT_MAX_URLS = 20;
const DEFAULT_MAX_SITEMAPS = 8;
const MAX_SITEMAP_BYTES = 2 * 1024 * 1024;
const BINARY_EXTENSION = /\.(?:avif|bmp|css|csv|docx?|eot|gif|gz|ico|jpe?g|js|json|map|mp3|mp4|pdf|png|pptx?|rar|rss|svg|tar|tiff?|txt|webm|webp|woff2?|xlsx?|xml|zip)$/i;
const LOW_VALUE_PATH = /\/(?:author|etiket|feed|gizlilik|kvkk|login|privacy|search|tag|terms|wp-admin)(?:[-_/]|$)/i;
const HIGH_VALUE_PATH = /\/(?:about|categories|category|cozum|cozumler|faq|hakkimizda|hizmet|hizmetler|iletisim|product|products|service|services|solution|solutions|sss|urun|urunler)(?:[-_/]|$)/i;

function boundedInt(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.max(min, Math.min(parsed, max)) : fallback;
}

function siteKey(hostname) {
  return String(hostname || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

function normalizeHttpUrl(rawUrl, baseUrl) {
  try {
    const url = new URL(rawUrl, baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

function sameSiteUrl(rawUrl, siteUrl) {
  const candidate = normalizeHttpUrl(rawUrl, siteUrl);
  const site = normalizeHttpUrl(siteUrl);
  if (!candidate || !site || siteKey(candidate.hostname) !== siteKey(site.hostname)) return null;
  return candidate;
}

function isSitemapUrl(url) {
  return !/\.gz$/i.test(url.pathname) && /(?:sitemap|\.xml$)/i.test(url.pathname);
}

function isPageUrl(url) {
  return !BINARY_EXTENSION.test(url.pathname) && !LOW_VALUE_PATH.test(url.pathname);
}

export function parseRobotsSitemaps(robotsText) {
  return String(robotsText || '')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*sitemap\s*:\s*(\S+)/i)?.[1] || '')
    .filter(Boolean);
}

export function parseSitemapXml(xml) {
  try {
    const $ = cheerio.load(String(xml || ''), { xmlMode: true });
    const root = String($.root().children().first().prop('tagName') || '').toLowerCase();
    const urls = $('loc')
      .map((_, node) => $(node).text().trim())
      .get()
      .filter(Boolean);
    if (root.endsWith('sitemapindex')) return { type: 'index', urls };
    if (root.endsWith('urlset')) return { type: 'urlset', urls };
  } catch {
    // Bozuk/HTML yanıtı sitemap sayılmaz.
  }
  return { type: 'unknown', urls: [] };
}

function pagePriority(rawUrl, siteUrl) {
  const url = normalizeHttpUrl(rawUrl, siteUrl);
  if (!url) return -1000;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const depth = path.split('/').filter(Boolean).length;
  let score = 100 - (depth * 8) - Math.min(path.length, 80) / 10;
  if (path === '/') score += 100;
  if (HIGH_VALUE_PATH.test(path)) score += 60;
  if (/\/(?:blog|haber|makale)(?:[-_/]|$)/i.test(path)) score += 10;
  if (url.search) score -= 20;
  return score;
}

export function prioritizeSiteUrls(urls, siteUrl, maxUrls = DEFAULT_MAX_URLS) {
  const limit = boundedInt(maxUrls, DEFAULT_MAX_URLS, 1, 100);
  const unique = new Map();
  for (const rawUrl of Array.isArray(urls) ? urls : []) {
    const url = sameSiteUrl(rawUrl, siteUrl);
    if (!url || !isPageUrl(url)) continue;
    const normalized = url.toString();
    if (!unique.has(normalized)) unique.set(normalized, unique.size);
  }
  return [...unique.keys()]
    .sort((a, b) => pagePriority(b, siteUrl) - pagePriority(a, siteUrl) || unique.get(a) - unique.get(b))
    .slice(0, limit);
}

async function fetchText(fetcher, url, accept) {
  const response = await fetcher(url, {
    timeout: 8000,
    maxRedirects: 5,
    responseType: 'text',
    maxContentLength: MAX_SITEMAP_BYTES,
    validateStatus: (status) => status >= 200 && status < 300,
    headers: { Accept: accept },
  });
  return typeof response?.data === 'string' ? response.data : String(response?.data ?? '');
}

/**
 * @returns {Promise<{siteUrl:string,sitemapUrls:string[],pageUrls:string[]}>}
 */
export async function discoverSitemap(siteUrl, {
  fetcher = safeGet,
  maxUrls = DEFAULT_MAX_URLS,
  maxSitemaps = DEFAULT_MAX_SITEMAPS,
} = {}) {
  const site = normalizeHttpUrl(siteUrl);
  if (!site) throw new Error('sitemap: geçerli website URL gerekli.');
  const origin = site.origin;
  const sitemapLimit = boundedInt(maxSitemaps, DEFAULT_MAX_SITEMAPS, 1, 12);
  const pageLimit = boundedInt(maxUrls, DEFAULT_MAX_URLS, 1, 100);
  const candidates = [];
  const queued = new Set();
  const fetchedSitemaps = [];
  const pageUrls = [];

  const enqueueSitemap = (rawUrl, depth = 0) => {
    const url = sameSiteUrl(rawUrl, site);
    if (!url || !isSitemapUrl(url) || depth > 2 || queued.size >= sitemapLimit * 4) return;
    const normalized = url.toString();
    if (queued.has(normalized)) return;
    queued.add(normalized);
    candidates.push({ url: normalized, depth });
  };

  try {
    const robots = await fetchText(fetcher, `${origin}/robots.txt`, 'text/plain');
    for (const sitemapUrl of parseRobotsSitemaps(robots)) enqueueSitemap(sitemapUrl);
  } catch {
    // robots.txt opsiyoneldir.
  }
  enqueueSitemap(`${origin}/sitemap.xml`);
  enqueueSitemap(`${origin}/sitemap_index.xml`);

  while (candidates.length && fetchedSitemaps.length < sitemapLimit && pageUrls.length < pageLimit * 4) {
    const candidate = candidates.shift();
    try {
      const xml = await fetchText(fetcher, candidate.url, 'application/xml,text/xml;q=0.9,*/*;q=0.1');
      const parsed = parseSitemapXml(xml);
      if (parsed.type === 'unknown') continue;
      fetchedSitemaps.push(candidate.url);
      if (parsed.type === 'index') {
        for (const child of parsed.urls) enqueueSitemap(child, candidate.depth + 1);
      } else {
        pageUrls.push(...parsed.urls.slice(0, pageLimit * 100));
      }
    } catch {
      // Yaygın sitemap adaylarından birinin bulunmaması normaldir.
    }
  }

  const prioritized = prioritizeSiteUrls(pageUrls, site, pageLimit);
  logger.info('[sitemap] keşif tamamlandı', {
    siteUrl: site.toString(),
    sitemaps: fetchedSitemaps.length,
    pages: prioritized.length,
  });
  return {
    siteUrl: site.toString(),
    sitemapUrls: fetchedSitemaps,
    pageUrls: prioritized,
  };
}

export default {
  parseRobotsSitemaps,
  parseSitemapXml,
  prioritizeSiteUrls,
  discoverSitemap,
};
