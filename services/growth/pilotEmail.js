/**
 * Pilot haftalık e-posta — Türkçe HTML rapor + gönderim.
 *
 * `renderPilotReportEmail()` SAF (test edilebilir): buildPilotReport() çıktısını
 * tablo-tabanlı (email-uyumlu) Türkçe HTML + düz metne çevirir.
 * `sendPilotWeeklyEmail()` Prisma'dan veriyi çeker, coaching + pilot raporu kurar
 * ve workspace kullanıcılarına gönderir. SMTP yoksa mailer log'a düşer (atlanır).
 */

import prisma from '../db/prisma.js';
import env from '../../config/env.js';
import logger from '../logger.js';
import { sendRawEmail } from '../mailer.js';
import { buildCitationCoaching } from '../insights/coaching.js';
import { isCompleteMetric } from '../citation/measurement.js';
import { buildPilotReport } from './pilotReport.js';
import { computeDeployNudge } from '../boost/deployStatus.js';
/* ⚠️ DOĞRUDAN PLAN OKUMASI, `insightsController.aiOlcumKilidi` DEĞİL: o dosya bu
   modülü import ediyor, tersi döngü olurdu (ölçüldü, ESM'de sessiz `undefined`
   ile patlıyor). Kapsam sorusu burada tek satır. */
import { getTenantPlanAccess } from '../billing/planLimits.js';

const BRAND = 'Okami';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtScore(value) {
  return typeof value === 'number' ? `%${Math.round(value)}` : '—';
}

/**
 * SEO paketi (#11): SERP rank trend etiketi (pozisyon DÜŞÜK = iyi).
 * ⚠️ Trend `buildSeoSummary` içinde ORTAK SORGU KESİŞİMİNDE kuruluyor; etiket de
 *    kaç sorgu üzerinde konuşulduğunu ve kapsam kaybını söylemek zorunda, yoksa
 *    "değişim yok" cümlesi düşen sorguyu gizler (gerekçe `serpKarsilastirmasi`).
 */
function seoSerpTrend(s) {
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
function seoSerpValue(s) {
  if (!s || s.avgPosition === null) return 'henüz sıralanmıyor';
  return `ort. pozisyon ${s.avgPosition} · ${s.rankedCount}/${s.totalQueries} sorgu`;
}

function goalIcon(status) {
  return { done: '✅', in_progress: '🟡', todo: '⬜️' }[status] || '⬜️';
}

const STATUS_TEXT = { done: 'tamam', in_progress: 'devam ediyor', todo: 'bekliyor' };

/**
 * @param {object} report  buildPilotReport() çıktısı
 * @param {object} opts     { appUrl, tenantId }
 * @returns {{ subject:string, html:string, text:string }}
 */
export function renderPilotReportEmail(report, { appUrl = '', tenantId = '', sharedUrl = '' } = {}) {
  const { pilot, successMetrics, beforeAfter, firstWeekGoals, goalProgress, directive, seo } = report;
  const vis = successMetrics.visibility;
  const tenantLink = `${String(appUrl).replace(/\/$/, '')}/tenant/${encodeURIComponent(tenantId)}`;

  /* ⚠️ `lift === null` iki farklı durumu temsil ediyor: kıyas HİÇ YOK (tek
     tarama) ve kıyas var ama KIYASLANAMAZ (sorgu seti değişti). İkisini aynı
     cümleye yıkmak, ikinci taraması olan müşteriye "ikinci tarama bekleniyor"
     demek olurdu. */
  const liftLabel = vis.comparable === false
    ? 'kıyaslanamaz: sorgu seti değişti'
    : vis.lift === null
      ? 'İkinci tarama bekleniyor'
      : vis.lift > 0
        ? `+${Math.round(vis.lift)} puan ↑`
        : vis.lift < 0
          ? `${Math.round(vis.lift)} puan ↓`
          : 'değişim yok';
  /* Taban taramasında hiç ölçülmemiş sorgular: kazanım DEĞİL (bkz.
     `pilotReport.computeQueryWins`), ama sessizce yutulmuyor da. */
  const yeniOlculen = report.successMetrics?.newlyTracked?.count || 0;
  const yeniOlculenNotu = yeniOlculen ? `${yeniOlculen} sorgu ilk kez ölçüldü (taban yok)` : '';

  // ---- düz metin ----
  const textLines = [
    `${BRAND} — Pilot Haftalık Rapor`,
    `${pilot.tenantName} · ${pilot.dayNumber}. gün`,
    '',
    'BAŞARI METRİKLERİ',
    `- AI görünürlük: ${fmtScore(vis.baseline)} (taban) -> ${fmtScore(vis.current)} (güncel) [${liftLabel}]`,
    `- Rakip farkı: ${fmtScore(successMetrics.competitorGap.current)} (rakip ort. ${fmtScore(successMetrics.competitorGap.avgCompetitor)})`,
    `- Sorgu kazanımı: ${successMetrics.queryWins.count} sorgu`,
    successMetrics.queryWins.queries.length
      ? `  ${successMetrics.queryWins.queries.map((q) => `"${q.query}"`).join(', ')}`
      : '',
    yeniOlculen ? `- İlk ölçüm (taban yok, kazanım sayılmadı): ${yeniOlculen} sorgu` : '',
    seo?.available ? 'SEO SAĞLIĞI' : '',
    seo?.serpRank ? `- SERP sıralaması: ${seoSerpValue(seo.serpRank)} [${seoSerpTrend(seo.serpRank)}]` : '',
    seo?.technicalCrawl ? `- Teknik tarama: ${seo.technicalCrawl.brokenCount} kırık link, ${seo.technicalCrawl.redirectCount} yönlendirme, ${seo.technicalCrawl.duplicateCount} duplicate${seo.technicalCrawl.pagesCrawled ? ` (${seo.technicalCrawl.pagesCrawled} sayfa tarandı)` : ''}` : '',
    '',
    `İLK 7 GÜN HEDEFLERİ (${goalProgress.done}/${goalProgress.total})`,
    ...firstWeekGoals.map((g) => `${goalIcon(g.status)} ${g.title} — ${STATUS_TEXT[g.status]} (${g.detail})`),
    '',
    directive.title.toUpperCase(),
    directive.intro,
    ...directive.actions.map((a, i) => `${i + 1}. ${a.title}\n   ${a.how}`),
    '',
    `${directive.reScan.cta}: ${tenantLink}`,
    directive.reScan.note,
    '',
    `${BRAND} ekibi`,
  ].filter((l) => l !== '');
  const text = textLines.join('\n');

  // ---- HTML ----
  const metricRow = (label, value, sub) => `
    <tr>
      <td style="padding:10px 14px;border-bottom:1px solid #eef2f7;font-size:14px;color:#334155;">${esc(label)}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #eef2f7;font-size:14px;font-weight:700;color:#0f172a;text-align:right;">${esc(value)}${sub ? `<br><span style="font-weight:400;color:#64748b;font-size:12px;">${esc(sub)}</span>` : ''}</td>
    </tr>`;

  const goalsHtml = firstWeekGoals.map((g) => `
    <li style="margin:0 0 8px;font-size:14px;color:#334155;list-style:none;">
      ${goalIcon(g.status)} <strong>${esc(g.title)}</strong>
      <span style="color:#64748b;"> — ${esc(g.detail)}</span>
    </li>`).join('');

  const actionsHtml = directive.actions.length
    ? directive.actions.map((a, i) => `
      <div style="margin:0 0 14px;padding:12px 14px;background:#f8fafc;border:1px solid #e5e9f0;border-radius:6px;">
        <div style="font-size:14px;font-weight:700;color:#0f172a;">${i + 1}. ${esc(a.title)}</div>
        <div style="margin-top:4px;font-size:13px;line-height:1.55;color:#475569;">${esc(a.how)}</div>
        ${a.targetQueries.length ? `<div style="margin-top:6px;font-size:12px;color:#64748b;">Hedef sorgular: ${esc(a.targetQueries.join(', '))}</div>` : ''}
      </div>`).join('')
    : `<p style="font-size:14px;color:#475569;">${esc(directive.intro)}</p>`;

  const queryWinsHtml = successMetrics.queryWins.queries.length
    ? `<p style="margin:8px 0 0;font-size:13px;color:#475569;">Kazanılan sorgular: ${esc(successMetrics.queryWins.queries.map((q) => q.query).join(', '))}</p>`
    : '';

  // SEO paketi (#11): SERP rank trendi + teknik crawl — yalnız veri varsa bölüm çıkar.
  const seoHtml = seo?.available ? `
      <tr><td style="padding:0 28px 6px;font-size:15px;font-weight:700;color:#0f172a;">SEO sağlığı</td></tr>
      <tr><td style="padding:0 28px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef2f7;border-radius:6px;">
          ${seo.serpRank ? metricRow('SERP sıralaması', seoSerpValue(seo.serpRank), seoSerpTrend(seo.serpRank)) : ''}
          ${seo.technicalCrawl ? metricRow('Teknik tarama', `${seo.technicalCrawl.brokenCount} kırık link`, `${seo.technicalCrawl.redirectCount} yönlendirme · ${seo.technicalCrawl.duplicateCount} duplicate${seo.technicalCrawl.pagesCrawled ? ` · ${seo.technicalCrawl.pagesCrawled} sayfa` : ''}`) : ''}
        </table>
      </td></tr>` : '';

  // Deploy nudge (#4): injektör canlı değilse en üstte kırmızı CTA.
  const nudgeHtml = report.deployNudge?.needed ? `
      <tr><td style="padding:0 28px 18px;">
        <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:6px;padding:14px 16px;">
          <div style="font-size:14px;font-weight:700;color:#9f1239;">🚀 Injector henüz canlı değil</div>
          <div style="font-size:13px;color:#475569;margin-top:4px;">${esc(report.deployNudge.reason || '')} AI motorlarının sitenizi görüp atıf ölçümünün başlaması için yapısal sinyalleri (JSON-LD + llms.txt) sitenize kurun.</div>
        </div>
      </td></tr>` : '';

  const html = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(BRAND)} Pilot Rapor</title></head>
<body style="margin:0;background:#f6f8fb;color:#18212f;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;padding:32px 12px;"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #e5e9f0;border-radius:8px;">
      <tr><td style="padding:24px 28px 4px;font-size:13px;font-weight:700;color:#0f766e;">${esc(BRAND)} · Pilot Haftalık Rapor</td></tr>
      <tr><td style="padding:0 28px 4px;"><h1 style="margin:0;font-size:21px;color:#0f172a;">${esc(pilot.tenantName)}</h1></td></tr>
      <tr><td style="padding:0 28px 18px;font-size:13px;color:#64748b;">Pilot ${pilot.dayNumber}. gün · ${successMetrics.scans} tarama</td></tr>
      ${nudgeHtml}

      <tr><td style="padding:0 28px 6px;font-size:15px;font-weight:700;color:#0f172a;">Başarı metrikleri</td></tr>
      <tr><td style="padding:0 28px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef2f7;border-radius:6px;">
          ${metricRow('AI görünürlük', `${fmtScore(vis.baseline)} → ${fmtScore(vis.current)}`, liftLabel)}
          ${metricRow('Rakip farkı', fmtScore(successMetrics.competitorGap.current), `rakip ort. ${fmtScore(successMetrics.competitorGap.avgCompetitor)}`)}
          ${metricRow('Sorgu kazanımı', `${successMetrics.queryWins.count} sorgu`, yeniOlculenNotu)}
        </table>
        ${queryWinsHtml}
      </td></tr>

      ${seoHtml}

      <tr><td style="padding:0 28px 6px;font-size:15px;font-weight:700;color:#0f172a;">İlk 7 gün hedefleri (${goalProgress.done}/${goalProgress.total})</td></tr>
      <tr><td style="padding:0 28px 18px;"><ul style="margin:0;padding:0;">${goalsHtml}</ul></td></tr>

      <tr><td style="padding:0 28px 6px;font-size:15px;font-weight:700;color:#0f172a;">${esc(directive.title)}</td></tr>
      <tr><td style="padding:0 28px 6px;font-size:13px;line-height:1.55;color:#475569;">${esc(directive.intro)}</td></tr>
      <tr><td style="padding:6px 28px 10px;">${actionsHtml}</td></tr>
      <tr><td style="padding:0 28px 26px;">
        <a href="${esc(tenantLink)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 18px;border-radius:6px;">${esc(directive.reScan.cta)}</a>
        <div style="margin-top:10px;font-size:12px;color:#64748b;">${esc(directive.reScan.note)}</div>
      </td></tr>

      ${sharedUrl ? `<tr><td style="padding:0 28px 22px;"><a href="${esc(sharedUrl)}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:6px;">📄 Müşteriyle paylaşılabilir rapor</a> <span style="font-size:12px;color:#64748b;">(login gerektirmez)</span></td></tr>` : ''}
      <tr><td style="padding:16px 28px 26px;border-top:1px solid #e5e9f0;font-size:12px;color:#94a3b8;">${esc(BRAND)} otonom GEO · Bu rapor pilot süreciniz boyunca haftalık gönderilir.</td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return {
    subject: `${BRAND} Pilot Rapor — ${pilot.tenantName} (${pilot.dayNumber}. gün)`,
    html,
    text,
  };
}

/**
 * Prisma'dan veriyi çekip pilot raporunu kurar (e-posta göndermez).
 * Hem API endpoint'i hem haftalık gönderici bunu kullanır (tek kaynak).
 * @returns {Promise<{tenant:object, report:object}|null>}
 */
export async function assemblePilotReport(tenantId) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, include: { assets: true } });
  if (!tenant) return null;

  const [metricsDesc, competitors, actionRecords, serpRankChecks, technicalCrawls, boostRuns] = await Promise.all([
    prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 90 }),
    prisma.competitor.findMany({ where: { tenantId } }),
    prisma.actionProgress.findMany({ where: { tenantId } }),
    // SEO paketi (#11): SERP rank (son 2 = trend) + en güncel teknik crawl.
    prisma.serpRankCheck.findMany({ where: { tenantId }, orderBy: { checkedAt: 'desc' }, take: 2 }),
    prisma.technicalCrawl.findMany({ where: { tenantId }, orderBy: { checkedAt: 'desc' }, take: 1 }),
    // Deploy nudge (#4): injektör canlı mı? (e-postada da hatırlat)
    prisma.boostRun.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 10, select: { status: true, createdAt: true, verifyNote: true } }),
  ]);

  const completeMetricsDesc = metricsDesc.filter(isCompleteMetric);
  const metricsAsc = [...completeMetricsDesc].reverse();
  const latestMetric = completeMetricsDesc[0] || null;
  /* ⚠️⚠️ SIMETRİ: KİRACININ KENDİ SKORU DA `?? 0` DEĞİL (2026-08-28 gerileme
     bulgusu). Rakip ortalaması aynı turda `null`a çevrildi ama bu satır
     atlanmıştı, yani kural YARIM uygulanmıştı. Hiç TAM ölçümü olmayan bir
     kiracıda (`completeMetricsDesc` boş) skor 0 sayılıyor ve rakipleri ölçülmüş
     olduğu için fark hesaplanıyordu. ÖLÇÜLDÜ:
       visibility:    baseline null, current null, lift null
       competitorGap: { current: -70, avgCompetitor: 70 }
     Yani aynı rapor "AI görünürlük: — → —" derken hemen yanında
     "Rakip farkı: %-70 (rakip ort. %70)" yazıyordu.
     ⚠️ Bu, aynı turda `sectorBenchmark`ta kapatılan hatanın (`null` -> `|| 0` ->
        "sektör ortalamasının 50 puan altındasın") üçüncü yolu; kardeş modül
        `insightsController` bunu ZATEN null bırakıyor, iki modül ayrışmıştı. */
  const clientScore = typeof latestMetric?.score === 'number' ? latestMetric.score : null;
  const scanned = competitors.filter((c) => c.status === 'SCANNED' && typeof c.baselineScore === 'number');
  /* ⚠️⚠️ RAKİP KIYASI PAKETE BAĞLI (08-15, `/insights` ile AYNI KURAL). SEO
     Danışmanlığı'nda rakiplerin ATIF taraması hiç koşmuyor (`rakipAiOlcumu:false`,
     kapı: citationScannerProcessor). Eski satır `scanned.length ? … : 0` ile
     ortalamayı 0 yazıyor, fark da `clientScore - 0` çıkıyordu: hiç yapılmamış bir
     ölçüm "rakiplerinin 42 puan öndesin" cümlesine dönüşüyordu. Bu rapor İKİ
     yerde görünüyor: panelin pilot kartı (`GET …/pilot`) ve PAYLAŞILABİLİR
     PUBLIC rapor (`services/growth/sharedReport.js`), yani sayı müşterinin kendi
     müşterisine de gidiyor.
     ⚠️ Haftalık e-POSTA bu paketde zaten gitmiyor (`nobetKapisi` → PILOT_EPOSTA
        `otomatikAiTaramasi` istiyor); kapanan yüzey panel + paylaşılan rapor.
     ⚠️ Plan okunamazsa ÖLÇÜLÜYOR sayılıyor (mevcut davranış korunur): geçici bir
        DB hatası yüzünden AI paketindeki gerçek kıyası silmek daha kötü. */
  const erisim = await getTenantPlanAccess(tenant).catch((err) => {
    logger.warn('[pilot] plan okunamadı, rakip kıyası ölçülüyor sayıldı', { tenantId, error: err.message });
    return null;
  });
  const rakipAiOlculdu = (erisim && !erisim.adminOwned && erisim.limits)
    ? erisim.limits.rakipAiOlcumu === true
    : true;
  /* ⚠️⚠️ RAKİBİ OLMAYAN KİRACIDA ORTALAMA 0 DEĞİL null (08-28 ölçümü). Eski
     `scanned.length ? … : 0` dalının gerekçesi "ölçülecek rakip yok, kıyas
     sıfır" idi; ölçülerek yanlış çıktı. BOŞ KÜMENİN ORTALAMASI SIFIR DEĞİL,
     TANIMSIZDIR. Competitor tablosunda TEK SATIR YOKKEN üretilen çıktı:
       successMetrics.competitorGap = { current: 66, avgCompetitor: 0 }
       e-posta:        "- Rakip farkı: %66 (rakip ort. %0)"
       public rapor:   "Rakip farkı %66 · rakip ort. %0"
     Aynı API yanıtı kendi içinde çelişiyordu: `headline` "Henüz taranmış rakip
     yok." derken `clientGap` 66 diyordu. Bu, 08-15 kaydının ("rakiplerinin 42
     puan öndesin") birebir tekrarı, bu sefer müşterinin MÜŞTERİSİNE giden
     public yüzeyde, ve YENİ KAYDOLAN HER HESABIN varsayılan durumu.
     ⚠️ `fmtScore(null)` zaten tire basıyor, `nullableRound` null'u koruyor;
        yani metin katmanında ek bir dal gerekmiyor. */
  const avgCompetitorScore = (!rakipAiOlculdu || !scanned.length)
    ? null
    : Math.round((scanned.reduce((a, c) => a + c.baselineScore, 0) / scanned.length) * 100) / 100;
  /* ⚠️ İKİ TARAF DA ÖLÇÜLMÜŞ OLMALI: birini bilmeden fark yazmak, bilmediğimiz
     sayıyı sıfır saymakla aynı şey. */
  const clientGap = (avgCompetitorScore === null || clientScore === null)
    ? null
    : Math.round((clientScore - avgCompetitorScore) * 100) / 100;

  const coaching = buildCitationCoaching({
    tenant, metric: latestMetric, competitors: scanned, clientScore, avgCompetitorScore, clientGap,
  });
  const completedActionCount = actionRecords.filter((r) => r.completedAt).length;

  const report = buildPilotReport({
    tenant, metricsAsc, coaching, avgCompetitorScore, clientGap, completedActionCount,
    serpRankHistory: serpRankChecks,
    technicalCrawl: technicalCrawls[0] || null,
  });
  report.deployNudge = computeDeployNudge(boostRuns);
  return { tenant, report };
}

/** Bir tenant için pilot raporunu kurup workspace kullanıcılarına e-postalar. */
export async function sendPilotWeeklyEmail(tenantId) {
  if (env.PILOT_EMAILS_ENABLED !== 'true') {
    return { sent: 0, skipped: 'disabled' };
  }
  try {
    const assembled = await assemblePilotReport(tenantId);
    if (!assembled) return { sent: 0, skipped: 'tenant-not-found' };
    const { tenant, report } = assembled;
    if (!tenant.workspaceId) return { sent: 0, skipped: 'no-workspace', report };

    const users = await prisma.user.findMany({
      where: { workspaceId: tenant.workspaceId },
      select: { email: true, notificationPrefs: true },
    });
    if (!users.length) return { sent: 0, skipped: 'no-recipients', report };

    // C3: haftalık taze paylaşılabilir rapor linki (login'siz; müşteriyle paylaşılır).
    // Dinamik import: sharedReport.js → pilotEmail.js döngüsel bağımlılığını önler.
    let sharedUrl = null;
    try {
      const { createSharedReport } = await import('./sharedReport.js');
      const shared = await createSharedReport(tenantId);
      if (shared?.token) sharedUrl = `${env.AUTH_PUBLIC_BASE_URL}/r/${shared.token}`;
    } catch { /* paylaşılabilir link opsiyonel; e-postayı bozma */ }

    const email = renderPilotReportEmail(report, { appUrl: env.AUTH_PUBLIC_BASE_URL, tenantId, sharedUrl });
    // Kullanıcı "Haftalık rapor e-postası" tercihini kapattıysa atla (notificationPrefs.weeklyReport===false).
    const recipients = users.filter((u) => !(u.notificationPrefs && u.notificationPrefs.weeklyReport === false));
    if (!recipients.length) return { sent: 0, skipped: 'all-opted-out', report };
    let sent = 0;
    for (const u of recipients) {
      const r = await sendRawEmail({ to: u.email, subject: email.subject, html: email.html, text: email.text, purpose: 'pilot-report' });
      if (r.delivered) sent += 1;
    }
    logger.info('[pilot] haftalık rapor e-postası', { tenantId, recipients: recipients.length, delivered: sent });
    return { sent, recipients: recipients.length, report };
  } catch (err) {
    logger.error('[pilot] haftalık e-posta hatası', { tenantId, error: err.message });
    return { sent: 0, error: err.message };
  }
}

export default { renderPilotReportEmail, sendPilotWeeklyEmail };
