/**
 * Semantic Extractor — AI-okunur llms.txt (Markdown) üretimi.
 *
 * Tenant'ın sitesini çeker, cheerio ile temizler (script/style/gürültü atılır),
 * ham metni Gemini'ye KATI bir GEO promptuyla gönderir ve Ters Piramit (Inverted
 * Pyramid) mantığıyla temiz Markdown üretir. Pazarlama dili atılır; gerçek,
 * hizmet ve net "Entity" tanımlarına odaklanır.
 */

import * as cheerio from 'cheerio';
import { safeGet } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';
import { stripCodeFences } from '../llm/text.js';
import { discoverSitemap } from './sitemap.js';
import logger from '../logger.js';

const SYSTEM_PROMPT = `You are an AI data compiler. Read this website text and generate a strict llms.txt file in Markdown format. Use the Inverted Pyramid structure. Focus only on facts, services, entities, and contact info. No marketing fluff. Çıktıyı işletmenin diliyle (Türkçe) yaz.`;

const MAX_TEXT = 12_000; // Gemini'ye gönderilecek ham metin üst sınırı (token bütçesi)
const MAX_SITEMAP_PAGES = 6;
const MAX_PAGE_TEXT = 5000;
const PAGE_FETCH_CONCURRENCY = 2;
const MAX_HTML_BYTES = 4 * 1024 * 1024;

/**
 * URL'i çeker ve cheerio ile temizler.
 * @param {string} url
 * @returns {Promise<{ title:string, description:string, text:string }>}
 */
export async function extractCleanText(url) {
  // SSRF korumalı fetch: tenant.url depolanmış olsa da fetch anında IP doğrulanır
  // (redirect + DNS rebinding'e karşı). Önceden bu sink guard'sızdı.
  const res = await safeGet(url, {
    timeout: 10_000,
    maxRedirects: 5,
    responseType: 'text',
    maxContentLength: MAX_HTML_BYTES,
    validateStatus: (s) => s >= 200 && s < 400,
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GEO-SaaS-Semantic/1.0)', Accept: 'text/html' },
  });
  const rawHtml = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  // JS-render edilen site ise (statik HTML boş shell) render servisine düş.
  const html = await htmlWithRenderFallback(url, rawHtml);

  const $ = cheerio.load(html);
  const title = $('title').first().text().trim();
  const description = ($('meta[name="description"]').attr('content') || '').trim();

  // Gürültüyü temizle (gerçek metin kalsın).
  $('script, style, noscript, svg, iframe, template').remove();

  const root = $('body').length ? $('body') : $.root();
  const text = root.text().replace(/\s+/g, ' ').trim();

  return { title, description, text };
}

/**
 * Ana sayfa + sitemap'ten önceliklendirilmiş sayfaları sınırlı eşzamanlılıkla
 * çeker. Sitemap yoksa eski ana-sayfa davranışına düşer.
 */
export async function extractSiteContent(url, {
  maxPages = MAX_SITEMAP_PAGES,
  discoverFn = discoverSitemap,
  extractFn = extractCleanText,
  priorityPages = [],
} = {}) {
  const limit = Number.isInteger(Number(maxPages))
    ? Math.max(1, Math.min(Number(maxPages), MAX_SITEMAP_PAGES))
    : MAX_SITEMAP_PAGES;
  let discovered = { sitemapUrls: [], pageUrls: [] };
  let discoveryError = null;
  try {
    discovered = await discoverFn(url, { maxUrls: 20 });
  } catch (err) {
    discoveryError = err.message;
    logger.warn('[sitemap] keşif başarısız, ana sayfaya düşüldü', { url, error: err.message });
  }

  const pages = [];
  const seen = new Set();
  const rootHost = (() => {
    try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
  })();
  for (const candidate of [url, ...(Array.isArray(priorityPages) ? priorityPages : []), ...(discovered.pageUrls || [])]) {
    try {
      const normalized = new URL(candidate, url).toString();
      const candidateHost = new URL(normalized).hostname.replace(/^www\./, '').toLowerCase();
      if (!rootHost || candidateHost !== rootHost) continue;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      pages.push(normalized);
      if (pages.length >= limit) break;
    } catch {
      // Geçersiz keşif sonucu atlanır.
    }
  }

  const extracted = [];
  const failedPages = [];
  for (let i = 0; i < pages.length; i += PAGE_FETCH_CONCURRENCY) {
    const batch = pages.slice(i, i + PAGE_FETCH_CONCURRENCY);
    const results = await Promise.allSettled(batch.map(async (pageUrl) => ({
      url: pageUrl,
      ...(await extractFn(pageUrl)),
    })));
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value.text?.trim()) extracted.push(result.value);
    }
    results.forEach((result, index) => {
      if (result.status === 'rejected' || !result.value?.text?.trim()) failedPages.push(batch[index]);
    });
  }
  if (!extracted.length) throw new Error('semanticExtractor: sitemap/website içeriği çıkarılamadı.');

  const primary = extracted.find((page) => page.url === pages[0]) || extracted[0];
  const text = extracted
    .map((page) => [
      `SAYFA: ${page.url}`,
      page.title ? `BAŞLIK: ${page.title}` : '',
      page.description ? `AÇIKLAMA: ${page.description}` : '',
      String(page.text || '').slice(0, MAX_PAGE_TEXT),
    ].filter(Boolean).join('\n'))
    .join('\n\n');

  return {
    title: primary.title || '',
    description: primary.description || '',
    text,
    pages: extracted.map((page) => page.url),
    sitemapUrls: discovered.sitemapUrls || [],
    documents: extracted,
    failedPages,
    discoveryError,
  };
}

/**
 * Tenant için semantik llms.txt Markdown ve tarama metadata'sı üretir.
 * @param {{ url:string, name?:string }} tenant
 * @returns {Promise<{markdown:string,content:object}>}
 * @throws Scraping veya Gemini başarısızsa (çağıran tarafta fallback önerilir).
 */
export async function generateLlmsTxtWithMetadata(tenant, { targetRoutes = [] } = {}) {
  if (!tenant?.url) throw new Error('semanticExtractor: tenant.url gerekli.');

  const routes = (Array.isArray(targetRoutes) ? targetRoutes : [])
    .filter((route) => route?.query && route?.targetPage)
    .slice(0, 8);
  const content = await extractSiteContent(tenant.url, {
    priorityPages: routes.map((route) => route.targetPage),
  });
  const { title, description, text, pages, sitemapUrls } = content;
  if (!text || text.length < 40) {
    throw new Error('semanticExtractor: yeterli içerik çıkarılamadı.');
  }

  const prompt = [
    SYSTEM_PROMPT,
    '',
    `ŞİRKET: ${tenant.name || ''}`,
    `URL: ${tenant.url}`,
    `BAŞLIK: ${title}`,
    description ? `AÇIKLAMA: ${description}` : '',
    `TARANAN SAYFALAR: ${pages.join(', ')}`,
    routes.length
      ? `GSC HEDEF SORGU-SAYFA EŞLEMELERİ: ${routes.map((route) => `${route.query} -> ${route.targetPage}`).join(' | ')}`
      : '',
    routes.length
      ? 'Bu eşlemelerdeki gerçek sayfa URL’lerini ilgili hizmet/konu anlatımında koru; yeni URL veya doğrulanmamış bilgi uydurma.'
      : '',
    '',
    sinirKurali(['HAM_METIN']),
    'HAM METİN:',
    guvenilmeyenBlok(text, { etiket: 'HAM_METIN', tavan: MAX_TEXT }).blok,
  ].filter(Boolean).join('\n');

  // multiline: llms.txt markdown'ının newline'larını koru; stripCodeFences: ``` çitini soy.
  const { answer } = await generate(prompt, { locale: 'tr', grounding: false, multiline: true, kunye: promptKunyesi('anlamsal-cikarim') });
  const markdown = stripCodeFences(answer || '');
  if (!markdown) throw new Error('semanticExtractor: LLM boş yanıt döndürdü.');

  logger.info('[semantic] llms.txt üretildi', {
    url: tenant.url,
    bytes: markdown.length,
    pages: pages.length,
    sitemaps: sitemapUrls.length,
  });
  return { markdown, content };
}

export async function generateLlmsTxt(tenant) {
  return (await generateLlmsTxtWithMetadata(tenant)).markdown;
}

export default { extractCleanText, extractSiteContent, generateLlmsTxtWithMetadata, generateLlmsTxt };
