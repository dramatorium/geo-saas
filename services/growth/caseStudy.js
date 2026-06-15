/**
 * Vaka-çalışması üreteci (C — kanıt-ürünleştirme).
 *
 * DOĞRULANMIŞ bir boost'un gerçek önce/sonra alıntı artışını (summarizeBoostProof)
 * paylaşılır, print-dostu bir "kanıt one-pager"ına çevirir. SharedReport tablosunu
 * yeniden kullanır (data.kind='case-study'); /r/:token ile login'siz açılır.
 * "0 vaka" darboğazına doğrudan satış kozu.
 *
 * DÜRÜSTLÜK: yalnız VERIFIED + improved + ölçülmüş boost'tan üretir (summarizeBoostProof
 * null dönerse vaka YOK); uydurma rakam yok. Anlamlılık (Wilson) açıkça gösterilir.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import { summarizeBoostProof } from '../boost/boostVerifier.js';

const TOKEN_BYTES = 24;
const DEFAULT_TTL_DAYS = 120;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Tenant + VERIFIED boost'tan vaka verisi (SAF). Kanıt yoksa null.
 * @returns {{kind, brand, sector, city, beforePct, afterPct, deltaPct, days, significant, sampleRuns, measuredQueries, queries, verifiedAt, headline, generatedAt}|null}
 */
export function buildCaseStudyData(tenant, boostRun) {
  const proof = summarizeBoostProof(boostRun);
  if (!proof) return null;
  const brand = tenant?.name || 'Marka';
  return {
    kind: 'case-study',
    brand,
    sector: tenant?.businessType || '',
    city: tenant?.city || '',
    beforePct: proof.beforePct,
    afterPct: proof.afterPct,
    deltaPct: proof.deltaPct,
    days: proof.days,
    significant: proof.significant,
    sampleRuns: proof.sampleRuns,
    measuredQueries: proof.measuredQueries,
    queries: Array.isArray(boostRun?.targetQueries) ? boostRun.targetQueries.slice(0, 8) : [],
    verifiedAt: proof.verifiedAt,
    headline: `${brand}: AI görünürlüğü ${proof.days != null ? `${proof.days} günde ` : ''}%${proof.beforePct} → %${proof.afterPct}`,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * VERIFIED boost'tan paylaşılır vaka oluşturur (SharedReport'a yazar).
 * @returns {Promise<{token,expiresAt}|{error:string}|null>}
 */
export async function createCaseStudyShare(tenantId, { boostRunId, now = Date.now(), ttlDays = DEFAULT_TTL_DAYS, prismaClient = prisma } = {}) {
  const tenant = await prismaClient.tenant.findUnique({
    where: { id: tenantId }, select: { id: true, name: true, businessType: true, city: true },
  });
  if (!tenant) return null;
  const boostRun = boostRunId
    ? await prismaClient.boostRun.findFirst({ where: { id: boostRunId, tenantId, status: 'VERIFIED' } })
    : await prismaClient.boostRun.findFirst({ where: { tenantId, status: 'VERIFIED' }, orderBy: { verifiedAt: 'desc' } });
  if (!boostRun) return { error: 'no_verified_boost' };
  const data = buildCaseStudyData(tenant, boostRun);
  if (!data) return { error: 'no_proof' };
  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(now + ttlDays * 24 * 60 * 60 * 1000);
  await prismaClient.sharedReport.create({ data: { token, tenantId, data, expiresAt } });
  return { token, expiresAt };
}

/** Print-dostu vaka one-pager HTML'i (SAF). */
export function renderCaseStudyHtml(snapshot, { appUrl = '' } = {}) {
  const s = snapshot || {};
  const sig = s.significant
    ? '<span style="color:#059669;font-weight:600;">istatistiksel olarak anlamlı (Wilson %95)</span>'
    : 'yön gösterir (örneklem küçük olabilir)';
  const queries = (Array.isArray(s.queries) ? s.queries : [])
    .map((q) => `<li>${esc(q)}</li>`).join('');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(s.brand)} — GEO vaka çalışması</title>
<style>
  body{font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#0f172a;background:#f8fafc;margin:0;padding:40px;}
  .card{max-width:720px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:40px;}
  .tag{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;}
  h1{font-size:24px;margin:8px 0 4px;}
  .sector{color:#64748b;margin-bottom:24px;}
  .ba{display:flex;gap:24px;align-items:flex-end;flex-wrap:wrap;margin:24px 0;}
  .ba .n{font-size:44px;font-weight:800;line-height:1;}
  .before .n{color:#94a3b8;} .after .n{color:#059669;}
  .delta{background:#ecfdf5;color:#059669;border-radius:999px;padding:6px 14px;font-weight:700;}
  .meta{color:#475569;font-size:14px;line-height:1.7;border-top:1px solid #e2e8f0;padding-top:16px;margin-top:8px;}
  ul{color:#475569;font-size:14px;} .foot{color:#94a3b8;font-size:11px;margin-top:24px;}
  a{color:#0ea5e9;}
</style></head><body><div class="card">
  <div class="tag">GEO vaka çalışması · kanıtlı önce/sonra</div>
  <h1>${esc(s.headline || s.brand)}</h1>
  <div class="sector">${esc([s.sector, s.city].filter(Boolean).join(' · '))}</div>
  <div class="ba">
    <div class="before"><div class="tag">Önce</div><div class="n">%${esc(s.beforePct)}</div></div>
    <div style="font-size:28px;color:#cbd5e1;">→</div>
    <div class="after"><div class="tag">Sonra</div><div class="n">%${esc(s.afterPct)}</div></div>
    <div class="delta">+${esc(s.deltaPct)} puan</div>
  </div>
  <div class="meta">
    AI yanıtlarında marka görünürlüğü ${s.days != null ? `<b>${esc(s.days)} günde</b> ` : ''}%${esc(s.beforePct)}'ten %${esc(s.afterPct)}'e çıktı —
    ${sig}.<br>
    Ölçüm: ${esc(s.measuredQueries || 0)} hedef sorgu${s.sampleRuns ? `, ${esc(s.sampleRuns)} tarama` : ''}. Yöntem: aynı marka-nötr sorgularla çoklu-motor AI taraması, deploy öncesi/sonrası.
    ${queries ? `<div style="margin-top:12px;"><div class="tag">Hedef sorgular</div><ul>${queries}</ul></div>` : ''}
  </div>
  <div class="foot">Kanıtlı GEO — ${appUrl ? `<a href="${esc(appUrl)}">${esc(String(appUrl).replace(/^https?:\/\//, ''))}</a> · ` : ''}uydurma yok, gerçek tarama verisi. ${s.verifiedAt ? `Doğrulanma: ${esc(String(s.verifiedAt).slice(0, 10))}` : ''}</div>
</div></body></html>`;
}

export default { buildCaseStudyData, createCaseStudyShare, renderCaseStudyHtml };
