/**
 * Vaka-çalışması üreteci (C — sonuç-ürünleştirme).
 *
 * DOĞRULANMIŞ bir boost'un gerçek önce/sonra alıntı artışını (summarizeBoostResult)
 * paylaşılır, print-dostu bir "sonuç one-pager"ına çevirir. SharedReport tablosunu
 * yeniden kullanır (data.kind='case-study'); /r/:token ile login'siz açılır.
 * "0 vaka" darboğazına doğrudan satış kozu.
 *
 * DÜRÜSTLÜK: yalnız VERIFIED + improved + ölçülmüş boost'tan üretir (summarizeBoostResult
 * null dönerse vaka YOK); uydurma rakam yok. Anlamlılık (Wilson) açıkça gösterilir.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import { summarizeBoostResult } from '../boost/boostVerifier.js';

const TOKEN_BYTES = 24;
const DEFAULT_TTL_DAYS = 120;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Tenant + VERIFIED boost'tan vaka verisi (SAF). Sonuç yoksa null.
 * @returns {{kind, brand, sector, city, beforePct, afterPct, deltaPct, days, significant, sampleRuns, measuredQueries, queries, verifiedAt, headline, generatedAt}|null}
 */
export function buildCaseStudyData(tenant, boostRun) {
  const boostResult = summarizeBoostResult(boostRun);
  if (!boostResult) return null;
  /* ⚠️⚠️ DOSYA BAŞLIĞI "yalnız VERIFIED + improved" DİYORDU, KOD DEMİYORDU
     (08-28). `improved` kontrolü hiçbir yerde yoktu; `summarizeBoostResult`
     yalnız `status === 'VERIFIED'` bakıyor ve DB'deki eski/elle değiştirilmiş
     bir VERIFIED satırı negatif delta taşıyabiliyor. `renderCaseStudyHtml`
     işareti SABİT `+` bastığı için çıktı "+-14 puan" oluyordu, üstelik giriş
     gerektirmeyen public bir sayfada. Kapı artık kodda: dokümantasyonun vaat
     ettiği şeyi kodun kendisi vermeli.
     ⚠️ Ölçüm kapsamı belirsizken de vaka üretilmiyor: `engineSetChanged` /
        `coverageUnknown` "sonucu ölçemedim" demek, "sonuç yok" ile aynı sonuç
        vermeli (aynı belirsizlik iki yönde de aynı cevabı gerektirir). */
  if (!(Number(boostResult.deltaPct) > 0)) return null;
  if (boostResult.engineSetChanged || boostResult.coverageUnknown) return null;
  const brand = tenant?.name || 'Marka';
  return {
    kind: 'case-study',
    brand,
    sector: tenant?.businessType || '',
    city: tenant?.city || '',
    beforePct: boostResult.beforePct,
    afterPct: boostResult.afterPct,
    deltaPct: boostResult.deltaPct,
    days: boostResult.days,
    significant: boostResult.significant,
    sampleRuns: boostResult.sampleRuns,
    measuredQueries: boostResult.measuredQueries,
    queries: Array.isArray(boostRun?.targetQueries) ? boostRun.targetQueries.slice(0, 8) : [],
    verifiedAt: boostResult.verifiedAt,
    headline: `${brand}: AI görünürlüğü ${boostResult.days != null ? `${boostResult.days} günde ` : ''}%${boostResult.beforePct} → %${boostResult.afterPct}`,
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
  if (!data) return { error: 'no_result' };
  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(now + ttlDays * 24 * 60 * 60 * 1000);
  await prismaClient.sharedReport.create({ data: { token, tenantId, data, expiresAt } });
  return { token, expiresAt };
}

/**
 * ⚠️ İşaret TÜRETİLİYOR, sabit değil: `renderCaseStudyHtml` "+" karakterini
 *    şablona gömüyordu ve negatif delta public sayfada "+-14 puan" çıkıyordu.
 *    `buildCaseStudyData` artık negatif deltada vaka üretmiyor, ama bu fonksiyon
 *    DONMUŞ eski snapshot'ları da basıyor (SharedReport 120 gün canlı), yani
 *    render katmanının kendi savunması olmalı.
 */
function isaretliDelta(deger) {
  const n = Number(deger);
  if (!Number.isFinite(n)) return '';
  return n >= 0 ? `+${n}` : String(n);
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
  <div class="tag">GEO vaka çalışması · doğrulanmış önce/sonra</div>
  <h1>${esc(s.headline || s.brand)}</h1>
  <div class="sector">${esc([s.sector, s.city].filter(Boolean).join(' · '))}</div>
  <div class="ba">
    <div class="before"><div class="tag">Önce</div><div class="n">%${esc(s.beforePct)}</div></div>
    <div style="font-size:28px;color:#cbd5e1;">→</div>
    <div class="after"><div class="tag">Sonra</div><div class="n">%${esc(s.afterPct)}</div></div>
    <div class="delta">${esc(isaretliDelta(s.deltaPct))} puan</div>
  </div>
  <div class="meta">
    AI yanıtlarında marka görünürlüğü ${s.days != null ? `<b>${esc(s.days)} günde</b> ` : ''}%${esc(s.beforePct)}'ten %${esc(s.afterPct)}'e çıktı;
    ${sig}.<br>
    Ölçüm: ${esc(s.measuredQueries || 0)} hedef sorgu${s.sampleRuns ? `, ${esc(s.sampleRuns)} tarama` : ''}. Yöntem: aynı marka-nötr sorgularla çoklu-motor AI taraması, deploy öncesi/sonrası.
    ${queries ? `<div style="margin-top:12px;"><div class="tag">Hedef sorgular</div><ul>${queries}</ul></div>` : ''}
  </div>
  <div class="foot">Doğrulanmış GEO · ${appUrl ? `<a href="${esc(appUrl)}">${esc(String(appUrl).replace(/^https?:\/\//, ''))}</a> · ` : ''}uydurma yok, gerçek tarama verisi. ${s.verifiedAt ? `Doğrulanma: ${esc(String(s.verifiedAt).slice(0, 10))}` : ''}</div>
</div></body></html>`;
}

/** Gömülebilir doğrulanmış-lift SVG rozeti (SAF). Site sahibi kendi sitesine koyar. */
export function renderLiftBadgeSvg(snapshot) {
  const s = snapshot || {};
  const before = Number(s.beforePct) || 0;
  const after = Number(s.afterPct) || 0;
  const brand = String(s.brand || 'Marka').slice(0, 26);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="70" role="img" aria-label="AI görünürlüğü doğrulandı: %${before} → %${after}">
  <rect width="360" height="70" rx="10" fill="#0f172a"/>
  <rect x="1" y="1" width="358" height="68" rx="9" fill="none" stroke="#10b981" stroke-opacity="0.35"/>
  <text x="16" y="25" font-family="Arial,Segoe UI,sans-serif" font-size="10" fill="#94a3b8" letter-spacing="0.5">✓ AI GÖRÜNÜRLÜĞÜ DOĞRULANDI</text>
  <text x="16" y="50" font-family="Arial,Segoe UI,sans-serif" font-size="20" font-weight="700" fill="#ffffff">%${before} <tspan fill="#10b981">→ %${after}</tspan></text>
  <text x="344" y="24" text-anchor="end" font-family="Arial,Segoe UI,sans-serif" font-size="10" fill="#cbd5e1">${esc(brand)}</text>
  <text x="344" y="60" text-anchor="end" font-family="Arial,Segoe UI,sans-serif" font-size="9" fill="#64748b">geo-saas · doğrulanmış GEO</text>
</svg>`;
}

export default { buildCaseStudyData, createCaseStudyShare, renderCaseStudyHtml, renderLiftBadgeSvg };
