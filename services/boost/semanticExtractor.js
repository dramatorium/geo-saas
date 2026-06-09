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
import { stripCodeFences } from '../llm/text.js';
import logger from '../logger.js';

const SYSTEM_PROMPT = `You are an AI data compiler. Read this website text and generate a strict llms.txt file in Markdown format. Use the Inverted Pyramid structure. Focus only on facts, services, entities, and contact info. No marketing fluff. Çıktıyı işletmenin diliyle (Türkçe) yaz.`;

const MAX_TEXT = 12_000; // Gemini'ye gönderilecek ham metin üst sınırı (token bütçesi)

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
 * Tenant için semantik llms.txt Markdown üretir.
 * @param {{ url:string, name?:string }} tenant
 * @returns {Promise<string>} Markdown
 * @throws Scraping veya Gemini başarısızsa (çağıran tarafta fallback önerilir).
 */
export async function generateLlmsTxt(tenant) {
  if (!tenant?.url) throw new Error('semanticExtractor: tenant.url gerekli.');

  const { title, description, text } = await extractCleanText(tenant.url);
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
    '',
    'HAM METİN:',
    text.slice(0, MAX_TEXT),
  ].filter(Boolean).join('\n');

  // multiline: llms.txt markdown'ının newline'larını koru; stripCodeFences: ``` çitini soy.
  const { answer } = await generate(prompt, { locale: 'tr', grounding: false, multiline: true });
  const markdown = stripCodeFences(answer || '');
  if (!markdown) throw new Error('semanticExtractor: LLM boş yanıt döndürdü.');

  logger.info('[semantic] llms.txt üretildi', { url: tenant.url, bytes: markdown.length });
  return markdown;
}

export default { extractCleanText, generateLlmsTxt };
