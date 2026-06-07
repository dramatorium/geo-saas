/**
 * sameAs varlık bağlama — işletmenin SİTESİNDEN sosyal/varlık profili linklerini
 * çıkarır (footer/header'daki Instagram, Facebook, LinkedIn, X, YouTube, Wikipedia,
 * Wikidata vb.). Bu URL'ler JSON-LD `sameAs`'ına yazılır; AI motorları markayı
 * doğru "varlık" (entity) olarak tanır ve bilgi-grafiğiyle eşleştirir.
 *
 * DİREKTİF: hata/erişimsizlik ASLA fırlatmaz — boş dizi/null döner.
 */

import axios from 'axios';
import { assertPublicHttpUrl } from '../ssrfGuard.js';
import * as cheerio from 'cheerio';
import prisma from '../db/prisma.js';
import logger from '../logger.js';

// Varlık-anlamlı platformlar (host eşleşmesi).
const PLATFORM_HOSTS = [
  /instagram\.com$/i,
  /(facebook\.com|fb\.com)$/i,
  /linkedin\.com$/i,
  /(twitter\.com|x\.com)$/i,
  /(youtube\.com|youtu\.be)$/i,
  /tiktok\.com$/i,
  /pinterest\.[a-z.]+$/i,
  /wikipedia\.org$/i,
  /wikidata\.org$/i,
  /crunchbase\.com$/i,
  /github\.com$/i,
  /yelp\.com$/i,
  /tripadvisor\.[a-z.]+$/i,
];

// Profil olmayan paylaş/aksiyon/içerik yollarını ele.
const EXCLUDE_PATH = /\/(sharer|share|intent|dialog|plugins|login|signup|sign-up|oauth|home|hashtag|watch|embed|status|tr|results)\b/i;
const EXCLUDE_QS = /[?&](ref|share|utm_)/i;

const MAX_LINKS = 15;

function hostMatches(host) {
  const h = host.replace(/^www\./, '');
  return PLATFORM_HOSTS.some((re) => re.test(h));
}

/**
 * HTML içinden sosyal/varlık profili URL'lerini çıkarır (normalize + dedup).
 * @param {string} html
 * @returns {string[]}
 */
export function extractEntityLinks(html) {
  const $ = cheerio.load(html || '');
  const found = new Set();
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!/^https?:\/\//i.test(href)) return;
    let u;
    try {
      u = new URL(href);
    } catch {
      return;
    }
    const host = u.hostname.toLowerCase();
    if (!hostMatches(host)) return;
    if (EXCLUDE_PATH.test(u.pathname) || EXCLUDE_QS.test(u.search)) return;
    const path = u.pathname.replace(/\/+$/, '');
    if (!path) return; // çıplak alan adı, profil değil
    found.add(`https://${host.replace(/^www\./, '')}${path}`);
  });
  return Array.from(found).slice(0, MAX_LINKS);
}

/**
 * Tenant'ın sitesinden sameAs linklerini çıkarıp Postgres'e yazar. ASLA fırlatmaz.
 * @returns {Promise<string[]|null>}
 */
export async function refreshTenantSameAs(tenantId) {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { url: true },
    });
    if (!tenant?.url) return null;

    await assertPublicHttpUrl(tenant.url); // SSRF: iç/özel ağ adreslerini engelle
    const { data: html } = await axios.get(tenant.url, {
      timeout: 8000,
      maxRedirects: 5,
      responseType: 'text',
      headers: { 'User-Agent': 'GEO-SaaS-Bot/1.0', Accept: 'text/html' },
    });

    const links = extractEntityLinks(html);
    await prisma.tenant.update({ where: { id: tenantId }, data: { sameAsLinks: links } });
    logger.info('[sameAs] varlık linkleri kaydedildi', { tenantId, count: links.length });
    return links;
  } catch (err) {
    logger.warn('[sameAs] refreshTenantSameAs atlandı (degrade)', { tenantId, error: err.message });
    return null;
  }
}

export default { extractEntityLinks, refreshTenantSameAs };
