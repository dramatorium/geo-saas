/**
 * Teknik SEO crawl (tam SEO paketi — Faz 4) — kırık link, redirect zinciri,
 * duplicate içerik. Müşterinin KENDİ sitesine HTTP (ücretli API yok), ama:
 *  - SSRF-korumalı: tüm fetch'ler safeGet üzerinden (kullanıcı URL'leri).
 *  - SINIRLI (bounded): ≤maxPages sayfa, ≤maxLinks link; hop tavanı.
 *  - graceful: tek fetch hatası taramayı bozmaz.
 *
 * Saf yardımcılar (extractLinks/findDuplicates/followRedirectChain) ağsız + test
 * edilebilir; orkestrasyon enjekte-edilebilir getFn/headFn ile (canlı çağrı yok).
 */

import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import prisma from '../db/prisma.js';
import { safeGet } from '../ssrfGuard.js';
import { discoverSitemap } from '../boost/sitemap.js';
import logger from '../logger.js';

const MAX_PAGES = 12;
const MAX_LINKS = 40;
const MAX_HOPS = 5;
const SKIP_SCHEME = /^(?:mailto:|tel:|javascript:|data:|#)/i;

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** href'i base'e göre mutlak http(s) URL'ye çözer; çözülemez/atlanır → null. */
export function resolveUrl(href, base) {
  const raw = String(href || '').trim();
  if (!raw || SKIP_SCHEME.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** Sayfa HTML'inden iç/dış bağlantıları çıkarır (tekilleştirilmiş). */
export function extractLinks(html, baseUrl) {
  const $ = cheerio.load(String(html || ''));
  const base = hostOf(baseUrl);
  const internal = new Set();
  const external = new Set();
  for (const el of $('a[href]').toArray()) {
    const abs = resolveUrl($(el).attr('href'), baseUrl);
    if (!abs) continue;
    const h = hostOf(abs);
    if (base && h === base) internal.add(abs);
    else if (h) external.add(abs);
  }
  return { internal: [...internal], external: [...external] };
}

/** Duplicate tespiti için sayfa metnini normalize eder (script/style atılır). */
export function normalizeContentText(html) {
  const $ = cheerio.load(String(html || ''));
  $('script, style, noscript, svg').remove();
  return $('body').text().replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

export function contentHash(text) {
  const t = String(text || '');
  if (!t) return '';
  return crypto.createHash('sha256').update(t).digest('hex');
}

/** Aynı içerik hash'ini paylaşan sayfa gruplarını (≥2) bulur. */
export function findDuplicates(pages) {
  const byHash = new Map();
  for (const p of Array.isArray(pages) ? pages : []) {
    if (!p?.hash) continue;
    if (!byHash.has(p.hash)) byHash.set(p.hash, []);
    byHash.get(p.hash).push(p.finalUrl || p.url);
  }
  return [...byHash.values()]
    .filter((urls) => urls.length >= 2)
    .map((urls) => ({ urls }));
}

/**
 * Bir URL'nin redirect zincirini takip eder (manuel; SSRF-güvenli headFn).
 * @returns {{chain:string[], finalStatus:number, finalUrl:string, hops:number, loop:boolean}}
 */
export async function followRedirectChain(startUrl, headFn, { maxHops = MAX_HOPS } = {}) {
  const chain = [startUrl];
  let current = startUrl;
  let finalStatus = 0;
  let loop = false;
  for (let i = 0; i < maxHops; i += 1) {
    let res;
    try {
      res = await headFn(current);
    } catch {
      finalStatus = 0; // ulaşılamadı
      break;
    }
    finalStatus = Number(res?.status) || 0;
    if (finalStatus >= 300 && finalStatus < 400 && res?.location) {
      const next = resolveUrl(res.location, current);
      if (!next) break;
      if (chain.includes(next)) { loop = true; chain.push(next); break; }
      chain.push(next);
      current = next;
      continue;
    }
    break; // 2xx / 4xx / 5xx → son
  }
  return { chain, finalStatus, finalUrl: current, hops: chain.length - 1, loop };
}

async function defaultGet(url) {
  const res = await safeGet(url, { maxRedirects: 5, validateStatus: () => true, maxContentLength: 2 * 1024 * 1024 });
  return {
    status: res.status,
    finalUrl: res.request?.res?.responseUrl || url,
    body: typeof res.data === 'string' ? res.data : '',
  };
}

async function defaultHead(url) {
  const res = await safeGet(url, { maxRedirects: 0, validateStatus: () => true, maxContentLength: 256 * 1024 });
  return { status: res.status, location: res.headers?.location || null };
}

function pageTitle(html) {
  const $ = cheerio.load(String(html || ''));
  return $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Tenant sitesini tarar: kırık link + redirect zinciri + duplicate içerik.
 * SSRF-güvenli + sınırlı + graceful. ASLA fırlatmaz. Enjekte-edilebilir
 * getFn/headFn/pageUrls (test/özel).
 */
/**
 * Bir siteyi tarar (DB'siz ÇEKİRDEK): kırık link + redirect zinciri + duplicate.
 * SSRF-güvenli + sınırlı + graceful. tenant & competitor wrapper'ları bunu paylaşır.
 * @returns {Promise<{brokenLinks,redirectChains,duplicates,pagesCrawled,linksChecked}>}
 */
async function runSiteCrawl(baseUrl, {
  getFn = defaultGet,
  headFn = defaultHead,
  pageUrls,
  maxPages = MAX_PAGES,
  maxLinks = MAX_LINKS,
} = {}) {
  // Sayfa listesi: verildiyse onu, yoksa sitemap keşfi, hep ana sayfa dahil.
  let pages = Array.isArray(pageUrls) ? pageUrls.slice() : null;
  if (!pages) {
    try {
      const discovered = await discoverSitemap(baseUrl, { maxUrls: maxPages });
      pages = Array.isArray(discovered?.pageUrls) ? discovered.pageUrls : [];
    } catch {
      pages = [];
    }
  }
  if (!pages.includes(baseUrl)) pages.unshift(baseUrl);
  pages = [...new Set(pages)].slice(0, maxPages);

  const crawledPages = [];
  const internalLinks = new Set();
  for (const url of pages) {
    try {
      const r = await getFn(url);
      const body = r.body || '';
      crawledPages.push({
        url,
        finalUrl: r.finalUrl || url,
        status: Number(r.status) || 0,
        title: pageTitle(body),
        hash: contentHash(normalizeContentText(body)),
      });
      for (const link of extractLinks(body, url).internal) internalLinks.add(link);
    } catch (err) {
      logger.warn('[tech-crawl] sayfa fetch hatası → atlandı', { url, error: err.message });
    }
  }

  const linksToCheck = [...internalLinks].slice(0, maxLinks);
  const brokenLinks = [];
  const redirectChains = [];
  for (const link of linksToCheck) {
    const chain = await followRedirectChain(link, headFn);
    if (chain.finalStatus === 0 || chain.finalStatus >= 400) {
      brokenLinks.push({ url: link, status: chain.finalStatus });
    }
    if (chain.hops >= 1) {
      redirectChains.push({ url: link, finalUrl: chain.finalUrl, hops: chain.hops, loop: chain.loop, finalStatus: chain.finalStatus });
    }
  }

  const duplicates = findDuplicates(crawledPages);
  return {
    brokenLinks,
    redirectChains,
    duplicates,
    pagesCrawled: crawledPages.length,
    linksChecked: linksToCheck.length,
  };
}

async function persistCrawl({ tenantId, competitorId = null, results }) {
  return prisma.technicalCrawl.create({
    data: {
      tenantId,
      competitorId,
      results,
      brokenCount: results.brokenLinks.length,
      redirectCount: results.redirectChains.length,
      duplicateCount: results.duplicates.length,
    },
  });
}

/**
 * Tenant sitesini tarar. ASLA fırlatmaz; sonucu `skipped` + `reason` ile anlatır.
 *
 * ⚠️ SÖZLEŞME (çağıranın HTTP durumunu buna göre seçmesi gerekir, bkz.
 *    `controllers/insightsController.js` → `runTechnicalCrawl`):
 *      { skipped:false, checkId, ...sonuçlar }     → tarama koştu ve YAZILDI
 *      { skipped:true, reason:'no_tenant' }        → tenant kaydı yok
 *      { skipped:true, reason:'no_url' }           → tenant var, site adresi boş
 *      { skipped:true, reason:'error', error }     → tarama/kayıt patladı, satır YOK
 *    Bu üç `skipped` hâli AYNI ŞEY DEĞİL; hepsini 200 diye göstermek panelde
 *    "Teknik tarama tamamlandı" yalanı üretiyordu (08-14 ikinci tur bulgusu).
 *
 * ⚠️ SON DENEME DAMGASI TARAMADAN ÖNCE yazılıyor (`Tenant.technicalCrawlAttemptAt`).
 *    Bekleme kapısı eskiden yalnız yazılmış TechnicalCrawl satırına bakıyordu;
 *    satır tarama BİTİNCE yazıldığı için hata yolunda bekleme HİÇ kurulmuyordu ve
 *    ilk tarama sürerken gelen istekler de kapıdan geçiyordu (30/dk limitleyiciyle
 *    dakikada ~1500 dış istek). Damga yazılamazsa tarama yine de koşuyor: bekleme
 *    bir fren, taramanın ön koşulu değil.
 *
 * ⚠️⚠️ `damgaYaz:false` = DAMGAYI YAZMA (08-14 kapanış denetimi). Bekleme kapısı
 *    ADMIN'i muaf tutuyor (`middleware/crawlCooldown.js`) ama damga koşulsuz
 *    yazıldığı için destek sırasında operatörün koşturduğu tarama MÜŞTERİNİN kendi
 *    "Yeniden tara" düğmesini 10 dakika kilitliyordu; müşteri hiçbir şey yapmadan
 *    429 alıyordu. Damga müşteri kaynaklı yükün freni, operatör onu tüketmemeli.
 *    ⚠️ Bu, ADMIN taramasının müşteriyi HİÇ etkilemediği anlamına GELMEZ: BAŞARILI
 *       bir ADMIN taraması `TechnicalCrawl` satırı yazar ve kapı o satırı da
 *       görür, yani müşteri yine 429 alır. Orada bekleme DOĞRU: taze veri zaten
 *       yazıldı, hemen yeniden taramak müşterinin sitesine ikinci kez yüklenmek
 *       olurdu. Kapatılan tek şey, BAŞARISIZ destek taramasının müşteriden 10
 *       dakika çalması.
 */
export async function crawlTenantSite(tenantId, opts = {}) {
  const { damgaYaz = true } = opts;
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return { skipped: true, reason: 'no_tenant' };
    if (!tenant.url) return { skipped: true, reason: 'no_url' };
    if (damgaYaz) {
      await prisma.tenant
        .update({ where: { id: tenantId }, data: { technicalCrawlAttemptAt: new Date() } })
        .catch((err) => logger.warn('[tech-crawl] deneme damgası yazılamadı', { tenantId, error: err.message }));
    }
    const results = await runSiteCrawl(tenant.url, opts);
    const check = await persistCrawl({ tenantId, competitorId: null, results });
    return { skipped: false, checkId: check.id, ...results };
  } catch (err) {
    logger.warn('[tech-crawl] tarama atlandı (degrade)', { tenantId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/** Rakip sitesini tarar (#12-B). Sonuç sahibinin tenantId'si + competitorId ile saklanır. */
export async function crawlCompetitorSite(competitorId, opts = {}) {
  try {
    const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
    if (!competitor?.url) return { skipped: true, reason: 'no_competitor' };
    const results = await runSiteCrawl(competitor.url, opts);
    const check = await persistCrawl({ tenantId: competitor.tenantId, competitorId, results });
    return { skipped: false, checkId: check.id, competitorId, ...results };
  } catch (err) {
    logger.warn('[tech-crawl] rakip tarama atlandı (degrade)', { competitorId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/** Tenant'ın KENDİ crawl geçmişi (rakip crawl'ları hariç — competitorId null). */
export async function getTechnicalCrawlHistory(tenantId, { limit = 5 } = {}) {
  return prisma.technicalCrawl.findMany({
    where: { tenantId, competitorId: null },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
}

/** Rakip-başına EN GÜNCEL crawl (#12-B). JS-filter (fakePrisma `not:null` belirsizliğinden kaçınır). */
export async function getCompetitorCrawls(tenantId, { limit = 50 } = {}) {
  const rows = await prisma.technicalCrawl.findMany({
    where: { tenantId },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
  const latestByCompetitor = new Map();
  for (const r of rows) {
    if (r.competitorId && !latestByCompetitor.has(r.competitorId)) latestByCompetitor.set(r.competitorId, r);
  }
  return [...latestByCompetitor.values()];
}

export default {
  resolveUrl,
  extractLinks,
  normalizeContentText,
  contentHash,
  findDuplicates,
  followRedirectChain,
  crawlTenantSite,
  crawlCompetitorSite,
  getTechnicalCrawlHistory,
  getCompetitorCrawls,
};
