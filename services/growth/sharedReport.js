/**
 * Paylaşılabilir GEO+SEO sağlık raporu (#13) — ajans satış kozu (TR ajans tezi).
 *
 * Tek-tık: üretim anındaki GEO (görünürlük/rakip farkı) + SEO (on-page skoru, SERP
 * rank trendi, teknik crawl) verisini DONDURUP `SharedReport`'a yazar; public token'lı
 * /r/:token ile login'siz görüntülenir (print-dostu → tarayıcıdan PDF). Snapshot
 * dondurulduğu için sonradan değişmez (satış materyali tutarlı kalır).
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import { assemblePilotReport } from './pilotEmail.js';
import { auditSiteOnPage } from '../seo/competitorAudit.js';
import { summarizeBoostResult } from '../boost/boostVerifier.js';

const TOKEN_BYTES = 18;
const DEFAULT_TTL_DAYS = 90;
// Lead-magnet abuse koruması (D1): saatlik anonim (tenantId=null) rapor üst sınırı.
// writeLimiter IP-başına sınırlar; bu, DB şişmesine karşı GLOBAL emniyet supabıdır.
const ANON_LEAD_CAP_PER_HOUR = Number(process.env.LEAD_REPORT_HOURLY_CAP || 200);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** assemblePilotReport + tenant on-page audit → dondurulabilir düz snapshot. `getFn` test için enjekte. */
export async function assembleHealthSnapshot(tenantId, { now = Date.now(), getFn } = {}) {
  const assembled = await assemblePilotReport(tenantId);
  if (!assembled) return null;
  const { tenant, report } = assembled;
  const onPage = await auditSiteOnPage(tenant.url, getFn ? { getFn } : {}).catch(() => null);
  // White-label: workspace markasını snapshot'a DONDUR (rapor sonradan tutarlı kalsın).
  const ws = tenant.workspaceId
    ? await prisma.workspace.findUnique({ where: { id: tenant.workspaceId }, select: { brandName: true, brandLogoUrl: true } }).catch(() => null)
    : null;
  const brand = ws && (ws.brandName || ws.brandLogoUrl)
    ? { name: ws.brandName || null, logoUrl: ws.brandLogoUrl || null }
    : null;
  // Sonuç kartı (#7): en güncel VERIFIED boost'un önce/sonra özeti (satış kozu).
  const verifiedBoost = await prisma.boostRun
    .findFirst({ where: { tenantId, status: 'VERIFIED' }, orderBy: { verifiedAt: 'desc' } })
    .catch(() => null);
  const boostResult = summarizeBoostResult(verifiedBoost);
  // GEO içerik teknikleri (T1.3): en güncel dağıtımda canlı sayfadan ölçülen sinyaller.
  const deployedBoost = await prisma.boostRun
    .findFirst({ where: { tenantId, status: { in: ['DEPLOYED', 'VERIFIED'] } }, orderBy: { deployedAt: 'desc' } })
    .catch(() => null);
  const geoTechniques = deployedBoost?.deployment?.geoTechniques || null;
  return {
    tenant: { name: tenant.name || '', url: tenant.url || '', businessType: tenant.businessType || null },
    brand,
    result: boostResult,
    geoTechniques,
    visibility: report.successMetrics?.visibility || null,
    /* ⚠️⚠️ MOTOR KIYASI DA TAŞINIYOR (08-17 hata düzeltmesi). `pilotReport`
       `compareCommonEngines`i zaten hesaplıyordu (`beforeAfter.commonEngines`)
       ama paylaşılan rapora HİÇ geçirilmiyordu; rapor ham taban→güncel farkını
       basıyordu.
       Ölçüldü: taban yalnız Gemini ile alınmış (%56), sonradan üç motor
       eklenmiş, Gemini HÂLÂ %56 ama havuz %33 → rapor "56 → 33, -23 puan ↓"
       diyor. `compareCommonEngines` aynı veride 0 diyor.
       Bu, ajans müşterisinin KENDİ müşterisine gönderdiği, giriş gerektirmeyen
       link: yanlış sayının en pahalı yeri. */
    commonEngines: report.beforeAfter?.commonEngines || null,
    /* ⚠️ Sorgu seti kıyaslanabilirliği de DONUYOR (08-28): motor seti için
       taşınan bilgi sorgu seti için taşınmıyordu, yani aynı raporda bir
       kıyaslanamazlık görünür, diğeri görünmez oluyordu. */
    querySet: report.beforeAfter?.querySet || null,
    competitorGap: report.successMetrics?.competitorGap || null,
    queryWins: report.successMetrics?.queryWins || null,
    newlyTracked: report.successMetrics?.newlyTracked || null,
    goals: report.firstWeekGoals || [],
    goalProgress: report.goalProgress || null,
    seo: report.seo || null,
    onPage: onPage && onPage.ok ? { score: onPage.score, grade: onPage.grade, summary: onPage.summary } : null,
    generatedAt: new Date(now).toISOString(),
  };
}

/** Snapshot'ı dondurup token'lı SharedReport olarak saklar. @returns {{token,expiresAt}|null} */
export async function createSharedReport(tenantId, { now = Date.now(), ttlDays = DEFAULT_TTL_DAYS, getFn } = {}) {
  const snapshot = await assembleHealthSnapshot(tenantId, { now, getFn });
  if (!snapshot) return null;
  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = ttlDays ? new Date(now + ttlDays * 24 * 60 * 60 * 1000) : null;
  await prisma.sharedReport.create({ data: { token, tenantId, data: snapshot, expiresAt } });
  return { token, expiresAt };
}

/** Lead-magnet (#8): public hızlı taramadan (GEO hazırlık + on-page) anonim snapshot. SAF. */
export function buildAuditLeadSnapshot({ url, company, geo, seo, now = Date.now() } = {}) {
  let host = url;
  try { host = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ''); } catch { /* url bozuk */ }
  return {
    tenant: { name: company || host || '', url: url || '' },
    leadMagnet: true,
    geoReadiness: geo && typeof geo.globalScore === 'number'
      ? { score: Math.round(geo.globalScore), grade: geo.grade || null }
      : null,
    onPage: seo && typeof seo.score === 'number'
      ? { score: seo.score, grade: seo.grade, summary: seo.summary }
      : null,
    generatedAt: new Date(now).toISOString(),
  };
}

/** Anonim (tenantId=null) lead-magnet raporunu saklar → token. */
export async function createAuditLeadReport(args, { now = Date.now(), ttlDays = DEFAULT_TTL_DAYS } = {}) {
  // Abuse koruması: son 1 saatte üretilen anonim rapor sayısı sınırı aşarsa atla.
  const recentAnon = await prisma.sharedReport.count({
    where: { tenantId: null, createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
  });
  if (recentAnon >= ANON_LEAD_CAP_PER_HOUR) return null;
  const snapshot = buildAuditLeadSnapshot({ ...args, now });
  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = ttlDays ? new Date(now + ttlDays * 24 * 60 * 60 * 1000) : null;
  await prisma.sharedReport.create({ data: { token, tenantId: null, data: snapshot, expiresAt } });
  return { token, expiresAt };
}

/** Token ile snapshot'ı getirir; süresi dolmuşsa/yoksa null. */
export async function getSharedReport(token, { now = Date.now() } = {}) {
  const t = typeof token === 'string' ? token.trim() : '';
  if (!t) return null;
  const row = await prisma.sharedReport.findUnique({ where: { token: t } });
  if (!row) return null;
  if (row.expiresAt && new Date(row.expiresAt).getTime() < now) return null;
  return row.data;
}

function fmtScore(v) {
  return typeof v === 'number' ? `%${Math.round(v)}` : '—';
}
function gradeBadge(grade) {
  const map = { good: ['#0f766e', 'İyi'], warning: ['#b45309', 'Orta'], critical: ['#b91c1c', 'Zayıf'] };
  const [color, label] = map[grade] || ['#64748b', '—'];
  return `<span style="display:inline-block;background:${color}1a;color:${color};font-weight:700;font-size:12px;padding:2px 8px;border-radius:999px;">${label}</span>`;
}
/**
 * ⚠️ `pilotEmail.seoSerpTrend` ile AYNI kural (etiket iki yüzeyde de aynı
 *    olmalı; ayrışırsa e-posta "kıyaslanamaz" derken public rapor "3 sıra
 *    iyileşti" der). Ortak modüle taşınmadı çünkü `sharedReport` DONMUŞ
 *    snapshot okuyor: eski snapshot'ta `comparison` alanı yok ve buradaki
 *    yedek dal onu sessizce eski biçimde basmaya devam etmeli.
 */
function serpTrendLabel(s) {
  if (!s) return '';
  const c = s.comparison || null;
  if (s.trend === 'new') return 'ilk ölçüm';
  if (s.trend === 'incomparable') {
    const onceki = c ? `${c.previousRanked}/${c.previousTotal}` : '?';
    return `kapsam değişti; kıyaslanamaz (${onceki} -> ${s.rankedCount}/${s.totalQueries})`;
  }
  const kapsam = c && c.queries ? ` (${c.queries} ortak sorgu)` : '';
  const kayip = c && c.droppedCount ? `; ${c.droppedCount} sorgu sıralamadan düştü` : '';
  if (s.trend === 'up') return `▲ ${s.delta} sıra iyileşti${kapsam}${kayip}`;
  if (s.trend === 'down') return `▼ ${Math.abs(s.delta)} sıra geriledi${kapsam}${kayip}`;
  return `değişim yok${kapsam}${kayip}`;
}

/**
 * Dondurulmuş snapshot → branded, print-dostu, login gerektirmeyen tek-sayfa HTML.
 * SAF. Veri yoksa bölüm gizlenir ("boş > yanlış").
 */
export function renderHealthReportHtml(snapshot, { brand: brandOpt, appUrl = '' } = {}) {
  const s = snapshot || {};
  // Marka önceliği: snapshot'a DONMUŞ workspace markası > çağrı opsiyonu > varsayılan.
  const brand = s.brand?.name || brandOpt || 'Okami';
  const logoUrl = s.brand?.logoUrl || '';
  const vis = s.visibility || {};
  /* ⚠️ Sorgu seti değişmişse "İkinci tarama bekleniyor" YALAN olur (ikinci
     tarama var, kıyaslanamayan sorgu setiyle yapılmış). Gerekçesi
     `pilotReport.buildPilotReport` içindeki `querySetChanged` bloğunda. */
  const liftLabel = vis.comparable === false
    ? 'kıyaslanamaz: sorgu seti değişti'
    : vis.lift === null || vis.lift === undefined
      ? 'İkinci tarama bekleniyor'
      : vis.lift > 0 ? `+${Math.round(vis.lift)} puan ↑` : vis.lift < 0 ? `${Math.round(vis.lift)} puan ↓` : 'değişim yok';
  const date = s.generatedAt ? new Date(s.generatedAt).toLocaleDateString('tr-TR') : '';

  const card = (label, value, sub) => `<td style="padding:14px 16px;border:1px solid #e5e9f0;border-radius:8px;background:#fff;vertical-align:top;">
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;">${esc(label)}</div>
    <div style="font-size:24px;font-weight:800;color:#0f172a;margin-top:4px;">${value}</div>
    ${sub ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${sub}</div>` : ''}</td>`;

  const seo = s.seo || {};
  const onPageRow = s.onPage
    ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;font-size:14px;color:#334155;">On-page SEO skoru</td><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;text-align:right;font-size:14px;font-weight:700;color:#0f172a;">${s.onPage.score}/100 &nbsp;${gradeBadge(s.onPage.grade)}</td></tr>`
    : '';
  const serpRow = seo.serpRank
    ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;font-size:14px;color:#334155;">Google sıralaması</td><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;text-align:right;font-size:14px;font-weight:700;color:#0f172a;">${seo.serpRank.avgPosition === null ? 'sıralanmıyor' : `ort. poz. ${seo.serpRank.avgPosition}`}<br><span style="font-weight:400;color:#64748b;font-size:12px;">${esc(serpTrendLabel(seo.serpRank))} · ${seo.serpRank.rankedCount}/${seo.serpRank.totalQueries} sorgu</span></td></tr>`
    : '';
  const crawlRow = seo.technicalCrawl
    ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;font-size:14px;color:#334155;">Teknik tarama</td><td style="padding:10px 14px;border-bottom:1px solid #eef2f7;text-align:right;font-size:14px;font-weight:700;color:#0f172a;">${seo.technicalCrawl.brokenCount} kırık link<br><span style="font-weight:400;color:#64748b;font-size:12px;">${seo.technicalCrawl.redirectCount} yönlendirme · ${seo.technicalCrawl.duplicateCount} duplicate</span></td></tr>`
    : '';
  const seoTable = (onPageRow || serpRow || crawlRow)
    ? `<h2 style="font-size:16px;color:#0f172a;margin:24px 0 8px;">SEO sağlığı</h2>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef2f7;border-radius:8px;border-collapse:separate;">${onPageRow}${serpRow}${crawlRow}</table>`
    : '';

  const goals = Array.isArray(s.goals) ? s.goals : [];
  const goalIcon = (st) => ({ done: '✅', in_progress: '🟡', todo: '⬜️' }[st] || '⬜️');
  const goalsHtml = goals.length
    ? `<h2 style="font-size:16px;color:#0f172a;margin:24px 0 8px;">İlk 7 gün hedefleri${s.goalProgress ? ` (${s.goalProgress.done}/${s.goalProgress.total})` : ''}</h2>
       <ul style="margin:0;padding:0;list-style:none;">${goals.map((g) => `<li style="font-size:14px;color:#334155;margin:0 0 6px;">${goalIcon(g.status)} ${esc(g.title)}<span style="color:#64748b;"> — ${esc(g.detail)}</span></li>`).join('')}</ul>`
    : '';

  /* ⚠️ GERİ UYUM — İKİNCİ ANAHTARI SİLME. Paylaşılan rapor `SharedReport.data`
     içinde DB'ye DONMUŞ bir snapshot olarak saklanıyor; 08-10'daki terim
     değişikliğinden (yeni anahtar: `result`) ÖNCE üretilmiş raporlar hâlâ eski
     anahtarı taşıyor ve bu linkler 120 gün canlı kalıyor. Yalnız `s.result`
     okunursa o raporlarda sonuç bloğu sessizce kaybolur. Eski snapshot'ların
     tamamı süresini doldurana kadar (en erken 2026-12) burası iki anahtarı da
     kabul etmeli. */
  const boostResult = s.result ?? s.proof;
  /* ⚠️⚠️ ÖLÇÜM KAPSAMI DEĞİŞMİŞKEN "DOĞRULANMIŞ SONUÇ" BASILMIYOR (08-28).
     `summarizeBoostResult` motor-seti bayrağını özete taşıyor ve `guarantee.js`
     onu okuyup "netleşmedi" diyor; AMA BU DOSYA OKUMUYORDU. Ölçüldü: panel
     "garanti durumu netleşmedi" derken aynı kiracının giriş gerektirmeyen
     public linki "✓ Doğrulanmış sonuç %20 -> %38" diyordu. İki yüzey aynı
     kayıttan iki farklı hüküm çıkarıyorsa, dışarıya giden ve geri alınamayan
     olan (paylaşılmış link) susmalı.
     ⚠️ `coverageUnknown` da aynı kapıdan geçiyor: "değişmedi" ile "ölçemedim"
        farklı şeyler, ikisi de doğrulanmış sonuç üretmez. */
  const kapsamBelirsiz = Boolean(boostResult
    && (boostResult.engineSetChanged || boostResult.coverageUnknown));
  const boostResultHtml = boostResult && !kapsamBelirsiz ? `
    <div style="margin-top:18px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:16px 18px;">
      <div style="font-size:12px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:.04em;">✓ Doğrulanmış sonuç</div>
      <div style="font-size:20px;font-weight:800;color:#065f46;margin-top:4px;">AI görünürlüğü %${boostResult.beforePct} → %${boostResult.afterPct}${boostResult.deltaPct > 0 ? ` (+${boostResult.deltaPct} puan)` : ''}</div>
      <div style="font-size:12px;color:#047857;margin-top:2px;">${boostResult.measuredQueries} hedef sorguda${boostResult.days ? `, ${boostResult.days} günde` : ''} ölçülen önce/sonra artışı.</div>
      ${boostResult.significant === true
        ? `<div style="font-size:12px;color:#047857;margin-top:6px;font-weight:700;">✓ İstatistiksel olarak anlamlı (%95 Wilson${boostResult.sampleRuns ? `, ${boostResult.sampleRuns} koşu` : ''})</div>`
        : boostResult.significant === false
          ? `<div style="font-size:12px;color:#92400e;margin-top:6px;">Eğilim olumlu; örneklem küçük olduğundan istatistiksel kesinlik henüz oluşmadı.</div>`
          : ''}
    </div>` : '';

  // Lead-magnet (#8): GEO hazırlık skoru + kayıt CTA'sı (citation görünürlüğü yerine).
  const gr = s.geoReadiness;
  const geoReadinessHtml = gr ? `<h2 style="font-size:16px;color:#0f172a;margin:24px 0 8px;">GEO hazırlık skoru</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:8px 0;"><tr>
      ${card('GEO hazırlık', `${gr.score}/100`, gr.grade ? `not ${esc(gr.grade)}` : '')}
    </tr></table>
    <p style="font-size:12px;color:#64748b;margin:6px 2px 0;">Bu, sitenizin AI motorlarına <b>yapısal hazırlığıdır</b> (schema / llms.txt / içerik netliği). Gerçek AI alıntı görünürlüğü ölçümü için ücretsiz kaydolun.</p>` : '';
  const geoSectionHtml = s.leadMagnet
    ? geoReadinessHtml
    : `<h2 style="font-size:16px;color:#0f172a;margin:24px 0 8px;">AI görünürlüğü (GEO)</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:8px 0;"><tr>
      ${s.querySet?.changed
        /* Sorgu seti değiştiyse ortak-motor kıyası da kurtarmıyor: farklı
           sorulara verilen cevaplar aynı motorlarda ölçülse bile aynı şeyi
           ölçmüyor. En dıştaki kapı bu yüzden sorgu seti. */
        ? card('AI görünürlük', 'kıyaslanamaz', esc('sorgu seti taban taramasından bu yana değişti'))
        : s.commonEngines?.engineSetChanged
          ? card(
            'AI görünürlük',
            s.commonEngines.comparable
              ? `${fmtScore(s.commonEngines.baselineScore)} → ${fmtScore(s.commonEngines.currentScore)}`
              : 'kıyaslanamaz',
            esc('ortak motorlarda; ölçüm kapsamı değişti'),
          )
          : card('AI görünürlük', `${fmtScore(vis.baseline)} → ${fmtScore(vis.current)}`, esc(liftLabel))}
      ${card('Rakip farkı', fmtScore(s.competitorGap?.current), `rakip ort. ${fmtScore(s.competitorGap?.avgCompetitor)}`)}
      ${card(
    'Kazanılan sorgu',
    String(s.queryWins?.count ?? 0),
    /* ⚠️ "AI sizi öneriyor" alt yazısı yalnız GERÇEK kazanım için geçerli:
       taban ölçümü olmayan sorgu artık kazanım sayılmıyor, ama sayısı da
       gizlenmiyor (bkz. `pilotReport.computeQueryWins`). */
    s.newlyTracked?.count
      ? esc(`${s.newlyTracked.count} sorgu ilk kez ölçüldü (taban yok, kazanım sayılmadı)`)
      : 'AI sizi öneriyor',
  )}
    </tr></table>`;
  const leadCtaHtml = s.leadMagnet
    ? `<div style="margin-top:20px;text-align:center;"><a href="${esc(appUrl || '/')}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:6px;">Ücretsiz GEO ölçümü başlat →</a></div>` : '';

  // GEO içerik teknikleri (Princeton) — canlı sayfada ölçülen kaynak/istatistik/alıntı/SSS.
  const gt = s.geoTechniques;
  const geoTechHtml = gt && gt.signals
    ? `<h2 style="font-size:16px;color:#0f172a;margin:24px 0 8px;">GEO içerik teknikleri</h2>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef2f7;border-radius:8px;border-collapse:separate;">${[['citations', 'Kaynak'], ['statistics', 'İstatistik'], ['quotations', 'Alıntı'], ['faq', 'SSS']].map(([k, label]) => { const ok = gt.signals[k]; return `<tr><td style="padding:8px 14px;border-bottom:1px solid #eef2f7;font-size:13px;color:#334155;">${label}</td><td style="padding:8px 14px;border-bottom:1px solid #eef2f7;text-align:right;font-size:13px;font-weight:700;color:${ok ? '#0f766e' : '#b91c1c'};">${ok ? 'var' : 'eksik'}</td></tr>`; }).join('')}</table>
       ${(gt.recommendations || []).length ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:12px;color:#64748b;">${gt.recommendations.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}`
    : '';

  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(brand)} — ${esc(s.tenant?.name || 'Sağlık Raporu')}</title>
<style>@media print{.no-print{display:none!important}body{background:#fff!important}}</style></head>
<body style="margin:0;background:#f6f8fb;color:#18212f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <div style="max-width:680px;margin:0 auto;padding:28px 16px;">
    ${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(brand)}" style="max-height:44px;max-width:220px;margin-bottom:8px;display:block;border:0;">` : ''}
    <div style="font-size:13px;font-weight:700;color:#0f766e;">${esc(brand)} · GEO + SEO Sağlık Raporu</div>
    <h1 style="margin:6px 0 2px;font-size:24px;color:#0f172a;">${esc(s.tenant?.name || '')}</h1>
    <div style="font-size:13px;color:#64748b;">${esc(s.tenant?.url || '')}${date ? ` · ${esc(date)}` : ''}</div>

    ${boostResultHtml}

    ${geoSectionHtml}

    ${seoTable}
    ${geoTechHtml}
    ${goalsHtml}
    ${leadCtaHtml}

    <div style="margin-top:28px;padding-top:16px;border-top:1px solid #e5e9f0;font-size:12px;color:#94a3b8;">
      Bu rapor ${esc(brand)} tarafından üretildi${date ? ` (${esc(date)})` : ''}. AI motorlarında (ChatGPT/Gemini/Perplexity) görünürlük + klasik SEO sağlığı tek bakışta.
      ${appUrl ? `<br><a href="${esc(appUrl)}" style="color:#0f766e;">${esc(appUrl)}</a>` : ''}
    </div>
    <div class="no-print" style="margin-top:14px;font-size:12px;color:#64748b;">İpucu: Bu sayfayı PDF olarak kaydetmek için tarayıcıdan Yazdır → PDF olarak kaydet.</div>
  </div>
</body></html>`;
}

export default { assembleHealthSnapshot, createSharedReport, getSharedReport, renderHealthReportHtml };
