/**
 * Services Layer — Otomatik Onboarding
 *
 * Bir URL'den işletme profilini OTOMATİK çıkarır: şirket adı, açıklama,
 * anahtar kelimeler ve schema.org iş tipi. Çıktı doğrudan boostEngine'e
 * verilebilir; böylece her işletme elle config girmeden sisteme alınır.
 *
 * Deterministik (LLM yok): JSON-LD, meta etiketler, <title>, başlıklar ve
 * metin frekansından çıkarım yapar.
 * ⚠️ Arbitrary URL çeker (SSRF) — üretimde özel IP/DNS engeli gerekir.
 */

import { safeGet } from './ssrfGuard.js';
import { htmlWithRenderFallback } from './render/renderClient.js';
import { resolveSchemaType } from './boostEngine.js';

const TR_STOPWORDS = new Set([
  've', 'ile', 'için', 'bir', 'bu', 'şu', 'o', 'da', 'de', 'ki', 'en', 'çok',
  'daha', 'gibi', 'olarak', 'olan', 'her', 'tüm', 'ya', 'veya', 'ama', 'the',
  'and', 'for', 'with', 'your', 'you', 'our', 'are', 'can', 'all', 'from',
  'that', 'this', 'www', 'http', 'https', 'com', 'tr', 'türkiye', 'turkiye',
  'home', 'anasayfa', 'sayfa', 'aynı', 'gün', 'adet', 'fiyat',
]);

/** Temel HTML entity çözümü. */
function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ').replace(/&[a-z0-9]+;/gi, ' ');
}

/** Etiketleri söküp görünür metni yaklaşıklar. */
function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(html, re) {
  const m = html.match(re);
  return m ? m[1] : '';
}

function allMatches(html, re) {
  const out = [];
  let m = re.exec(html);
  while (m !== null) {
    out.push(m[1]);
    m = re.exec(html);
  }
  return out;
}

/** <meta name|property="key" content="..."> değerini (her iki sırada) okur. */
function metaContent(html, key) {
  const a = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i'));
  if (a) return decode(a[1]).trim();
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${key}["']`, 'i'));
  if (b) return decode(b[1]).trim();
  return '';
}

function getTitle(html) {
  return decode(stripTags(firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i)));
}

/** Başlıktan marka adını ayıklar (ayraçlara böl, jenerik parçaları ele). */
function firstSegment(title) {
  if (!title) return '';
  const parts = title.split(/[|\-–—:·»]/).map((s) => s.trim()).filter(Boolean);
  const generic = /^(ana ?sayfa|home|homepage|hoş ?geldiniz|welcome)$/i;
  const good = parts.filter((p) => !generic.test(p));
  return (good[0] || parts[0] || '').trim();
}

/** Marka adından yaygın artıkları temizler (örn. baştaki "by "). */
function cleanName(name) {
  return String(name || '')
    .replace(/^\s*by\s+/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** İlk JSON-LD düğümündeki name (@type'lı) değerini döndürür. */
function jsonLdName(html) {
  const blocks = allMatches(html, /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const raw of blocks) {
    try {
      const data = JSON.parse(raw.trim());
      const nodes = Array.isArray(data) ? data : (data['@graph'] || [data]);
      for (const node of nodes) {
        if (node && typeof node === 'object' && node.name && node['@type']) {
          return String(node.name).trim();
        }
      }
    } catch {
      /* bozuk JSON-LD atlanır */
    }
  }
  return '';
}

function domainName(siteUrl) {
  try {
    const host = new URL(siteUrl).hostname.replace(/^www\./, '');
    const base = host.split('.')[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return '';
  }
}

function normalizeUrl(input) {
  let u = String(input || '').trim();
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    return new URL(u).toString().replace(/\/$/, '');
  } catch {
    return u;
  }
}

/** Metin frekansından anahtar kelime çıkarır (stopword + şirket adı elenir). */
function inferKeywords(parts, companyName) {
  const cn = new Set(String(companyName || '').toLowerCase().split(/\s+/));
  const text = parts.join(' ').toLowerCase();
  const tokens = text
    .split(/[^a-zçğıöşü0-9]+/i)
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !TR_STOPWORDS.has(t) && !cn.has(t));

  const freq = {};
  for (const t of tokens) freq[t] = (freq[t] || 0) + 1;

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([t]) => t);
}

/**
 * Bir URL'den işletme profilini otomatik çıkarır.
 * @param {string} url
 * @returns {Promise<{websiteUrl:string, companyName:string, description:string,
 *                     industryKeywords:string[], schemaType:string, lang:string, fetched:boolean}>}
 */
export async function onboardFromUrl(url) {
  const websiteUrl = normalizeUrl(url);
  let html = '';
  let fetched = true;

  try {
    // SSRF: şekil + ilk DNS + bağlantı-anı IP doğrulaması (redirect & rebinding korumalı)
    const res = await safeGet(websiteUrl, {
      timeout: 10_000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: (s) => s >= 200 && s < 400,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; GEO-SaaS-Onboarder/0.1)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    html = await htmlWithRenderFallback(websiteUrl, typeof res.data === 'string' ? res.data : String(res.data ?? ''));
  } catch {
    fetched = false;
  }

  const companyName = cleanName(
    jsonLdName(html) ||
    metaContent(html, 'og:site_name') ||
    metaContent(html, 'application-name') ||
    firstSegment(getTitle(html)) ||
    stripTags(firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i)) ||
    domainName(websiteUrl)
  );

  const description =
    metaContent(html, 'description') || metaContent(html, 'og:description') || '';

  const metaKw = metaContent(html, 'keywords');
  let industryKeywords = metaKw
    ? metaKw.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  if (industryKeywords.length === 0) {
    const headings = allMatches(html, /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi).map(stripTags).join(' ');
    industryKeywords = inferKeywords([getTitle(html), description, headings], companyName);
  }
  industryKeywords = industryKeywords.slice(0, 8);

  // İş tipini ad + açıklama + anahtar kelimelerin tümünden tespit et (daha sağlam).
  const schemaType = resolveSchemaType(
    [industryKeywords.join(' '), description, companyName].join(' ')
  );

  return { websiteUrl, companyName, description, industryKeywords, schemaType, lang: 'tr', fetched };
}

export default { onboardFromUrl };
