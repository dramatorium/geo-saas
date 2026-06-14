/**
 * Rakip SEO karşılaştırması (#12) — Visby'nin yapamadığı: rakip TEKNİK + GEO yan yana.
 *
 * On-page audit: rakip ana sayfasını SSRF-korumalı çekip `analyzeOnPageSeo`'dan
 * geçirir → tenant ile yan yana on-page SEO skoru. UCUZ (1 fetch/rakip), paid API
 * YOK, graceful (tek rakip fetch'i patlasa diğerleri sürer). GEO/citation tarafı
 * zaten adil benchmark'ta (clientGap/avgCompetitorScore); bu teknik tarafı kapatır.
 */

import prisma from '../db/prisma.js';
import { safeGet } from '../ssrfGuard.js';
import { analyzeOnPageSeo } from './onPageAudit.js';

const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_COMPETITORS = 8; // maliyet/gürültü sınırı

async function defaultFetch(url) {
  const res = await safeGet(url, { timeout: FETCH_TIMEOUT_MS, maxContentLength: MAX_HTML_BYTES, maxRedirects: 3 });
  return { status: res?.status ?? 0, html: typeof res?.data === 'string' ? res.data : '' };
}

/**
 * Bir sitenin ana sayfasını çekip on-page SEO audit'inden geçirir (graceful — asla fırlatmaz).
 * @returns {Promise<{url:string|null, ok:boolean, score?:number, grade?:string, summary?:object, reason?:string}>}
 */
export async function auditSiteOnPage(url, { getFn = defaultFetch } = {}) {
  if (!url) return { url: url || null, ok: false, reason: 'no_url' };
  try {
    const { status, html } = await getFn(url);
    if (status && status >= 400) return { url, ok: false, reason: `http_${status}` };
    if (!html) return { url, ok: false, reason: 'empty' };
    const seo = analyzeOnPageSeo(html, { url });
    return { url, ok: true, score: seo.score, grade: seo.grade, summary: seo.summary };
  } catch (err) {
    return { url, ok: false, reason: err.message };
  }
}

/**
 * Tenant + rakipleri on-page SEO audit'inden geçirip yan yana döndürür.
 * `getFn` test için enjekte edilebilir. Rakip yoksa boş liste döner (tenant yine audit'lenir).
 * @returns {Promise<{skipped:boolean, reason?:string, tenant?:object, competitors?:object[], generatedAt?:string}>}
 */
export async function buildCompetitorSeoComparison(tenantId, { getFn } = {}) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, url: true } });
  if (!tenant) return { skipped: true, reason: 'no_tenant' };

  const competitors = (await prisma.competitor.findMany({
    where: { tenantId }, select: { id: true, name: true, url: true }, orderBy: { createdAt: 'asc' },
  })).filter((c) => c.url).slice(0, MAX_COMPETITORS);

  const [tenantAudit, ...competitorAudits] = await Promise.all([
    auditSiteOnPage(tenant.url, { getFn }),
    ...competitors.map(async (c) => ({ id: c.id, name: c.name, ...(await auditSiteOnPage(c.url, { getFn })) })),
  ]);

  return {
    skipped: false,
    tenant: { id: tenant.id, name: tenant.name, ...tenantAudit },
    competitors: competitorAudits,
    generatedAt: new Date().toISOString(),
  };
}

export default { auditSiteOnPage, buildCompetitorSeoComparison };
