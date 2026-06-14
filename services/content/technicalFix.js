/**
 * Otomatik düzeltme önerisi → WP taslak köprüsü (#14).
 *
 * Teknik crawl bulguları (kırık link / yönlendirme / duplicate) + on-page audit
 * bulguları (eksik alt/meta/h1…) → eyleme dönük "düzeltme listesi". Tek tık ile
 * `createWpDraftPost` aktüatörüyle (içerik taslağı autopilot'unun WP yayın yolu)
 * tenant'ın WP'sine DRAFT bir görev-listesi sayfası olarak basılır.
 */

import prisma from '../db/prisma.js';
import { safeGet } from '../ssrfGuard.js';
import { analyzeOnPageSeo } from '../seo/onPageAudit.js';
import { analyzeGeoTechniques } from '../seo/geoTechniques.js';
import { getTechnicalCrawlHistory } from '../seo/technicalCrawl.js';
import { buildFreshnessAlerts } from './freshness.js';

const MAX_ITEMS = 20;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Crawl + on-page audit bulgularından eyleme dönük düzeltme önerileri (SAF).
 * `crawl` = TechnicalCrawl satırı (results) veya results nesnesi. `audit` = analyzeOnPageSeo çıktısı.
 * @returns {Array<{type,severity,title,detail,items:string[]}>}
 */
export function buildTechnicalFixSuggestions({ crawl = null, audit = null, geo = null, freshness = null } = {}) {
  const r = (crawl && crawl.results) ? crawl.results : (crawl && crawl.brokenLinks ? crawl : {});
  const broken = Array.isArray(r.brokenLinks) ? r.brokenLinks : [];
  const redirects = Array.isArray(r.redirectChains) ? r.redirectChains : [];
  const duplicates = Array.isArray(r.duplicates) ? r.duplicates : [];
  const out = [];
  if (broken.length) {
    out.push({ type: 'broken_links', severity: 'critical', title: `${broken.length} kırık link`,
      detail: '404/erişilemez linkler — düzeltin, kaldırın veya doğru sayfaya 301 yönlendirin.',
      items: broken.slice(0, MAX_ITEMS).map((b) => `${b.url} (HTTP ${b.status})`) });
  }
  if (redirects.length) {
    out.push({ type: 'redirects', severity: 'warning', title: `${redirects.length} yönlendirme zinciri`,
      detail: 'Çok-hoplu yönlendirme hız + crawl bütçesi kaybettirir; tek hopa indirin.',
      items: redirects.slice(0, MAX_ITEMS).map((c) => `${c.url} → ${c.finalUrl || '?'} (${c.hops} hop${c.loop ? ', DÖNGÜ!' : ''})`) });
  }
  if (duplicates.length) {
    out.push({ type: 'duplicates', severity: 'warning', title: `${duplicates.length} yinelenen içerik grubu`,
      detail: 'Aynı içerikli sayfalar — canonical ekleyin veya birleştirin.',
      items: duplicates.slice(0, MAX_ITEMS).map((d) => (Array.isArray(d.urls) ? d.urls.join('  =  ') : '')).filter(Boolean) });
  }
  // On-page audit'in geçemeyen kontrolleri (eksik alt/meta/h1/viewport/lang/canonical…).
  for (const c of (Array.isArray(audit?.checks) ? audit.checks : [])) {
    if (c.status === 'critical' || c.status === 'warning') {
      out.push({ type: `onpage_${c.key}`, severity: c.status, title: c.label, detail: c.fix || c.detail || '', items: [] });
    }
  }
  // İçerik tazeliği (B3): çeyrekten eski yayınlar AI alıntısını ~3× hızlı kaybeder → yenile görevi.
  if (freshness && freshness.staleCount) {
    out.push({
      type: 'freshness', severity: 'warning',
      title: `${freshness.staleCount} sayfa tazelik güncellemesi bekliyor`,
      detail: `${freshness.staleDays}+ gündür güncellenmemiş yayınlar AI alıntısını hızlı kaybeder. İçeriği güncel bilgiyle yenileyip tarihi tazeleyin (yeni veri/istatistik ekleyin, uydurmayın).`,
      items: (Array.isArray(freshness.items) ? freshness.items : []).slice(0, MAX_ITEMS)
        .map((it) => `${it.title}${it.wpUrl ? ` (${it.wpUrl})` : ''} — ${it.ageDays} gündür güncellenmedi`),
    });
  }
  // GEO içerik teknikleri (Princeton, T1.2): eksik kaynak/istatistik/alıntı/SSS → düzeltme görevi.
  if (geo && Array.isArray(geo.recommendations) && geo.recommendations.length) {
    out.push({
      type: 'geo_content', severity: 'warning',
      title: 'GEO içerik teknikleri eksik',
      detail: 'AI alıntısını en çok artıran içerik teknikleri (Princeton GEO). YALNIZ doğrulanabilir veriyle ekleyin, uydurmayın.',
      items: geo.recommendations.slice(0, MAX_ITEMS),
    });
  }
  return out;
}

/** Önerileri WP draft post gövdesine (HTML görev listesi) çevirir (SAF). */
export function buildTechnicalFixHtml(suggestions, tenant) {
  const icon = (s) => (s === 'critical' ? '🔴' : '🟡');
  const blocks = (suggestions || []).map((s) => {
    const items = (s.items || []).length ? `<ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '';
    return `<h3>${icon(s.severity)} ${esc(s.title)}</h3>\n<p>${esc(s.detail)}</p>\n${items}`;
  }).join('\n');
  return `<p><strong>${esc(tenant?.name || 'Siteniz')}</strong> için otomatik teknik SEO taramasından çıkan düzeltme listesi. `
    + `Bu DAHİLİ bir görev listesidir — yayınlamayın, tamamladıkça düzeltin.</p>\n${blocks}`;
}

/**
 * Tenant'ın en güncel crawl'ı + canlı on-page audit'inden düzeltme önerilerini toplar.
 * `getFn` test için enjekte edilebilir (yoksa SSRF-safe safeGet ile ana sayfa çekilir).
 * @returns {Promise<{skipped:boolean, reason?:string, tenant?:object, suggestions?:Array, hasCrawl?:boolean}>}
 */
export async function assembleTechnicalFix(tenantId, { getFn } = {}) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, url: true } });
  if (!tenant) return { skipped: true, reason: 'no_tenant' };
  const [crawl] = await getTechnicalCrawlHistory(tenantId, { limit: 1 });
  // İçerik tazeliği (B3): yayınlanmış taslaklardan bayatlayanları "yenile" görevine çevir.
  const publishedDrafts = await prisma.contentDraft.findMany({
    where: { tenantId, status: 'PUBLISHED' },
    select: { id: true, title: true, targetQuery: true, wpUrl: true, publishedAt: true, status: true },
    take: 100,
  });
  const freshness = buildFreshnessAlerts({ contentDrafts: publishedDrafts });
  let audit = null;
  let geo = null;
  try {
    let html = '';
    if (getFn) { const res = await getFn(tenant.url); html = res?.html || ''; }
    else if (tenant.url) { const res = await safeGet(tenant.url, { timeout: 8000, maxContentLength: 2 * 1024 * 1024 }); html = typeof res?.data === 'string' ? res.data : ''; }
    if (html) { audit = analyzeOnPageSeo(html, { url: tenant.url }); geo = analyzeGeoTechniques(html); }
  } catch { /* audit best-effort — yoksa yalnız crawl bulguları */ }
  const suggestions = buildTechnicalFixSuggestions({ crawl, audit, geo, freshness });
  return { skipped: false, tenant, suggestions, hasCrawl: Boolean(crawl), freshness };
}

export default { buildTechnicalFixSuggestions, buildTechnicalFixHtml, assembleTechnicalFix };
