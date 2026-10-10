import * as cheerio from 'cheerio';
import { safeGet, assertUrlShapeAllowed, isPrivateIp } from '../ssrfGuard.js';

const MAX_HTML = 1024 * 1024;

function absoluteImage(raw, base) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim(), base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 500) return null;
    assertUrlShapeAllowed(url);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) && isPrivateIp(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

export function extractLogoCandidates(html, pageUrl) {
  const $ = cheerio.load(String(html || ''));
  const candidates = [];
  const add = (raw, source, label) => {
    const url = absoluteImage(raw, pageUrl);
    if (url && !candidates.some((item) => item.url === url)) candidates.push({ url, source, label });
  };

  $('meta[property="og:logo"], meta[name="og:logo"], meta[property="og:image:logo"]').each((_, el) => {
    add($(el).attr('content'), 'metadata', 'Site logosu');
  });
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const raw = JSON.parse($(el).html() || 'null');
      const visit = (node, depth = 0) => {
        if (!node || typeof node !== 'object' || depth > 5) return;
        if (Array.isArray(node)) return node.forEach((entry) => visit(entry, depth + 1));
        const types = [node['@type']].flat().map(String);
        if (types.some((type) => /^(Organization|Corporation|LocalBusiness|Brand|WebSite)$/i.test(type))) {
          const logo = node.logo;
          add(typeof logo === 'string' ? logo : logo?.url || logo?.contentUrl, 'schema', 'Marka logosu');
        }
        visit(node['@graph'], depth + 1);
      };
      visit(raw);
    } catch { /* Geçersiz JSON-LD diğer adayları engellemez. */ }
  });
  $('img').each((_, el) => {
    const image = $(el);
    const hint = [image.attr('alt'), image.attr('class'), image.attr('id'), image.attr('src')].join(' ');
    if (/logo|brand|marka/i.test(hint)) add(image.attr('src') || image.attr('data-src'), 'page', 'Sayfadaki logo');
  });
  $('link[rel]').each((_, el) => {
    if (/(^|\s)(icon|apple-touch-icon)(\s|$)/i.test($(el).attr('rel') || '')) {
      add($(el).attr('href'), 'icon', 'Site simgesi');
    }
  });
  return candidates.slice(0, 8);
}

export async function discoverLogoCandidates(siteUrl) {
  const response = await safeGet(siteUrl, {
    timeout: 8000,
    maxRedirects: 3,
    maxContentLength: MAX_HTML,
    headers: { Accept: 'text/html,application/xhtml+xml' },
  });
  const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
  if (response.status < 200 || response.status >= 300 || !/html|xhtml/.test(contentType)) {
    throw new Error('Site ana sayfası okunamadı.');
  }
  return extractLogoCandidates(response.data, response.request?.res?.responseUrl || siteUrl);
}
