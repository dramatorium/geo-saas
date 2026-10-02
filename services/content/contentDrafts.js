import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { extractSiteContent } from '../boost/semanticExtractor.js';
import { latestCompleteMetric } from '../citation/measurement.js';
import { buildSourceGapAnalysis } from '../citation/sourceGap.js';
import { classifyQueryFunnel } from '../citation/queryFunnel.js';
import { analyzeGeoTechniques } from '../seo/geoTechniques.js';
import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';
import { TASLAK_URETIM_BASINA_TAVAN } from '../../config/plans.js';
import { getWorkspacePlanAccess } from '../billing/planLimits.js';
import { escapeJsonLdForHtml } from '../jsonLdKacis.js';
import {
  USAGE_OPERATIONS,
  consumeUsageReservation,
  releaseUsageReservation,
  reserveUsage,
} from '../billing/usageService.js';
import { ATLAMA_KODLARI } from '../queue/jobSkip.js';
import logger from '../logger.js';
import { krediFiyati } from '../../config/krediler.js';

/**
 * KOTAYI KİM REZERVE ETTİ. Tek amacı ÇİFT REZERVASYONU önlemek.
 *
 * ⚠️⚠️ NEDEN VAR (08-19): plan/kota kapısı üretenin içine (`generateTenantContentDrafts`)
 *    taşınırken mevcut iki kapı KALDIRILMADI (`autopilotKotaKapisi` ve HTTP
 *    ucundaki `usageGuard`). İkisi de ZATEN rezervasyon açıyor; üreten körlemesine
 *    bir tane daha açsaydı tek üretim müşteriden İKİ hak yakardı. Aynı tuzak
 *    `services/queue/dlq.js:23-26`de yazılı ("ASSET_GEN replay rezervasyon ALMAZ,
 *    kotanın tek sahibi üreten").
 * ⚠️ VARSAYILAN `URETEN`: bildirmeyen bir çağıran için üreten rezerve eder,
 *    yani yeni bir çağıran kotayı ATLAYAMAZ (fail-closed). Rezervasyonu kim
 *    açtıysa kapatan da odur: `URETEN` ise tüketimi/bırakmayı üreten yapar,
 *    `CAGIRAN` ise `autoGenerateContentDrafts` / `middleware/usageSettle.js`.
 */
export const KOTA_SAHIPLERI = Object.freeze({
  URETEN: 'URETEN',
  CAGIRAN: 'CAGIRAN',
});

/* Tek üretim çağrısının yaratabileceği en fazla taslak. Tanım katalogda
   (`config/plans.js`), çünkü kota yanıtı da aynı sayıyı raporluyor ve
   contentDrafts ↔ usageService arasında import döngüsü istemiyoruz. */
const MAX_DRAFTS = TASLAK_URETIM_BASINA_TAVAN;
const MAX_SOURCE_TEXT = 16_000;
const FAIL_RATE = 0.34;
const ACTIVE_STATUSES = new Set(['DRAFT', 'APPROVED']);

async function invalidateEdgeContentDrafts(tenantId) {
  const { cacheDel } = await import('../cache/redisCache.js');
  await cacheDel(`edge:content-drafts:${tenantId}`);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function cleanText(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeQuery(value) {
  return cleanText(value, 240).toLocaleLowerCase('tr-TR');
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  }[char]));
}

function paragraphBlock(text) {
  return `<!-- wp:paragraph -->\n<p>${escapeHtml(text)}</p>\n<!-- /wp:paragraph -->`;
}

function headingBlock(text, level = 2) {
  return `<!-- wp:heading {"level":${level}} -->\n<h${level}>${escapeHtml(text)}</h${level}>\n<!-- /wp:heading -->`;
}

// B2 — karşılaştırma tablosu: AI motorları tabloyu düz metinden daha güvenilir çıkarır.
function tableBlock(headers, rows) {
  const head = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return `<!-- wp:table -->\n<figure class="wp-block-table"><table><thead>${head}</thead><tbody>${body}</tbody></table></figure>\n<!-- /wp:table -->`;
}

// İçeriğe gömülü JSON-LD (yayınlanınca sayfa gövdesinde; AI/Google okur).
/* ⚠️⚠️ KAÇIŞ ŞART (08-18 güvenlik denetiminde ölçüldü, saklı XSS). Buradaki
   `obj` müşterinin kendi girdiğinden geliyor: `buildServiceComparison` →
   `tenant.services[].name/description`. `cleanText` yalnız boşluk sıkıştırıyor,
   HTML süzmüyor. Ham `JSON.stringify` `<` ve `/` kaçırmadığı için hizmet adına
   yazılan `</script><script src=...>` dizisi script bloğunu KAPATIYOR ve
   taslak yayınlanınca MÜŞTERİNİN CANLI SİTESİNDE çalışıyordu. Yayın yolu REST
   ve uygulama parolası Administrator'a ait; WP Administrator `unfiltered_html`
   taşıdığı için `kses` süzmesi o yolda hiç koşmuyor.
   ⚠️ Aynı kaçış depoda iki yerde zaten vardı (`boostEngine`, `manualConnector`);
      bu üçüncü yol atlanmıştı. Artık tek kaynaktan geliyor. */
function jsonLdBlock(obj) {
  const json = escapeJsonLdForHtml(JSON.stringify(obj));
  return `<!-- wp:html -->\n<script type="application/ld+json">${json}</script>\n<!-- /wp:html -->`;
}

const COMPARISON_STAGES = new Set(['evaluation', 'decision']);

/**
 * GERÇEK `tenant.services` (≥2, adlı) → karşılaştırma tablosu + ItemList şema.
 * UYDURMA YOK: yalnız kullanıcının girdiği hizmet ad/açıklamaları; yetersizse null.
 * @returns {{title,columns,rows,itemList}|null}
 */
export function buildServiceComparison(tenant) {
  const services = asArray(tenant?.services)
    .map((s) => ({ name: cleanText(s?.name, 120), description: cleanText(s?.description, 300) }))
    .filter((s) => s.name)
    .slice(0, 8);
  if (services.length < 2) return null;
  return {
    title: 'Hizmet karşılaştırması',
    columns: ['Hizmet', 'Kapsam'],
    rows: services.map((s) => [s.name, s.description || '—']),
    itemList: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: services.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: s.name,
        ...(s.description ? { description: s.description } : {}),
      })),
    },
  };
}

export function renderContentDraftHtml(draft) {
  const blocks = [
    headingBlock(draft.h2),
    paragraphBlock(draft.shortAnswer),
  ];

  if (draft.serviceScope) {
    blocks.push(headingBlock('Hizmet kapsamı'), paragraphBlock(draft.serviceScope));
  }

  if (draft.comparison) {
    blocks.push(
      headingBlock(draft.comparison.title),
      tableBlock(draft.comparison.columns, draft.comparison.rows),
      jsonLdBlock(draft.comparison.itemList),
    );
  }

  if (draft.faqItems.length) {
    blocks.push(headingBlock('Sık sorulan sorular'));
    for (const item of draft.faqItems) {
      blocks.push(headingBlock(item.question, 3), paragraphBlock(item.answer));
    }
  }

  return blocks.join('\n\n');
}

function parseJsonAnswer(answer) {
  const text = String(answer || '')
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = Math.min(...['[', '{'].map((char) => {
      const index = text.indexOf(char);
      return index === -1 ? Number.POSITIVE_INFINITY : index;
    }));
    const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
    if (!Number.isFinite(start) || end <= start) {
      throw new AppError('AI içerik taslağı geçerli JSON döndürmedi.', 502);
    }
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new AppError('AI içerik taslağı geçerli JSON döndürmedi.', 502);
    }
  }
}

function queryStats(metric) {
  const stats = new Map();
  for (const run of asArray(metric?.selfMentions?.runs)) {
    const query = cleanText(run?.query, 240);
    if (!query) continue;
    const key = normalizeQuery(query);
    const current = stats.get(key) || { query, total: 0, visible: 0 };
    current.total += 1;
    if (run?.visible || run?.mentioned || run?.cited) current.visible += 1;
    stats.set(key, current);
  }
  return [...stats.values()]
    .map((item) => ({ ...item, visibilityRate: item.total ? item.visible / item.total : 0 }))
    .filter((item) => item.visibilityRate < FAIL_RATE)
    .sort((a, b) => a.visibilityRate - b.visibilityRate || b.total - a.total);
}

/**
 * sourceGap analizini sorgu bazında özetler (motorlar arası birleştirir).
 * "Rakibin/dış otoritenin alıntılandığı ama markanın görünmediği" sorgular.
 * @returns {Map<string, {query,competitors:Set,domains:Set,engines:Set,evidenceRuns:number,hasCompetitor:boolean}>}
 */
function buildGapIndex(analysis) {
  const index = new Map();
  for (const gap of asArray(analysis?.gaps)) {
    const key = normalizeQuery(gap?.query);
    if (!key) continue;
    const current = index.get(key) || {
      query: gap.query,
      competitors: new Set(),
      domains: new Set(),
      engines: new Set(),
      evidenceRuns: 0,
      hasCompetitor: false,
    };
    current.evidenceRuns += Number(gap?.evidenceRuns) || 0;
    if (gap?.engineLabel) current.engines.add(gap.engineLabel);
    for (const source of asArray(gap?.sources)) {
      if (source?.competitorName) {
        current.competitors.add(source.competitorName);
        current.hasCompetitor = true;
      } else if (source?.type === 'competitor') {
        current.hasCompetitor = true;
      }
      if (source?.domain) current.domains.add(source.domain);
    }
    index.set(key, current);
  }
  return index;
}

/** Taslak verisine eklenecek kompakt rakip-boşluk bağlamı (yoksa null). */
function gapEvidence(gap) {
  if (!gap) return null;
  const competitors = [...gap.competitors].slice(0, 5);
  const sourceDomains = [...gap.domains].slice(0, 5);
  const engines = [...gap.engines].slice(0, 5);
  const reason = competitors.length
    ? `Bu sorguda ${competitors.slice(0, 3).join(', ')} alıntılanıyor, siz görünmüyorsunuz.`
    : sourceDomains.length
      ? `Bu sorguda ${sourceDomains.slice(0, 3).join(', ')} gibi dış kaynaklar alıntılanıyor, siz görünmüyorsunuz.`
      : 'Bu sorguda dış kaynaklar alıntılanıyor, siz görünmüyorsunuz.';
  return { hasCompetitor: gap.hasCompetitor, competitors, sourceDomains, engines, evidenceRuns: gap.evidenceRuns, reason };
}

function targetRoutes(connection) {
  return asArray(connection?.lastResult?.searchPerformance?.targetRoutes)
    .filter((route) => route?.boostEligible !== false && route?.recommendedAction !== 'fix_index')
    .map((route) => ({
      query: cleanText(route?.query, 240),
      targetPage: cleanText(route?.targetPage, 1000),
    }))
    .filter((route) => route.query && route.targetPage);
}

function sameSiteUrl(candidate, tenantUrl, fallback) {
  try {
    const base = new URL(tenantUrl);
    const parsed = new URL(candidate || fallback || tenantUrl, base);
    const host = (url) => url.hostname.replace(/^www\./, '').toLowerCase();
    const allowedProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    return allowedProtocol && host(parsed) === host(base) ? parsed.toString() : fallback || base.toString();
  } catch {
    return fallback || tenantUrl;
  }
}

function strictSameSiteUrl(candidate, tenantUrl) {
  const value = cleanText(candidate, 1000);
  if (!value) return null;
  const normalized = sameSiteUrl(value, tenantUrl, null);
  try {
    const parsedCandidate = new URL(value, tenantUrl);
    const parsedNormalized = new URL(normalized);
    return parsedCandidate.toString() === parsedNormalized.toString() ? normalized : null;
  } catch {
    return null;
  }
}

function sanitizeFaqs(value) {
  return asArray(value)
    .map((item) => ({
      question: cleanText(item?.question, 240),
      answer: cleanText(item?.answer, 900),
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 5);
}

function sanitizeGeneratedDraft(raw, requested, tenant) {
  const tenantUrl = tenant?.url || tenant; // geriye uyumlu: url string da kabul
  const draft = {
    targetQuery: requested.query,
    targetPage: sameSiteUrl(requested.targetPage, tenantUrl, tenantUrl),
    title: cleanText(raw?.title, 180) || cleanText(raw?.h2, 180) || requested.query,
    h2: cleanText(raw?.h2, 180),
    shortAnswer: cleanText(raw?.shortAnswer, 1200),
    serviceScope: cleanText(raw?.serviceScope, 1800) || null,
    faqItems: sanitizeFaqs(raw?.faqs || raw?.faqItems),
  };
  if (!draft.h2 || !draft.shortAnswer) {
    throw new AppError(`"${requested.query}" için H2 veya kısa cevap üretilemedi.`, 502);
  }
  // B2 — karar/değerlendirme aşamasındaki sorgularda GERÇEK hizmetlerden karşılaştırma
  // tablosu + ItemList şema ekle (uydurma yok; tenant objesi + ≥2 hizmet gerekir).
  if (tenant && typeof tenant === 'object') {
    const stage = classifyQueryFunnel(requested.query, { brandName: tenant.name });
    if (COMPARISON_STAGES.has(stage)) {
      const comparison = buildServiceComparison(tenant);
      if (comparison) draft.comparison = comparison;
    }
  }
  draft.contentHtml = renderContentDraftHtml(draft);
  return draft;
}

/**
 * Yayın-öncesi GEO skoru (D3): taslağın HTML'ini Princeton-temelli geoTechniques ile
 * puanlar → yayınlamadan önce eksik tekniği (kaynak/istatistik/alıntı/SSS) göster.
 * Üret→PUANLA→iyileştir→yayınla döngüsünü kapatır. SAF (geoTechniques ağsız).
 */
export function scoreDraftContent(contentHtml) {
  if (!contentHtml) return null;
  const a = analyzeGeoTechniques(contentHtml);
  return { score: a.score, grade: a.grade, signals: a.signals, recommendations: a.recommendations };
}

function publicDraft(draft, { includeContent = true } = {}) {
  return {
    id: draft.id,
    tenantId: draft.tenantId,
    status: draft.status,
    targetQuery: draft.targetQuery,
    targetPage: draft.targetPage,
    title: draft.title,
    h2: draft.h2,
    shortAnswer: draft.shortAnswer,
    serviceScope: draft.serviceScope,
    faqItems: asArray(draft.faqItems),
    comparison: draft.comparison || null,
    geoScore: scoreDraftContent(draft.contentHtml), // D3 — yayın-öncesi GEO skoru
    ...(includeContent ? { contentHtml: draft.contentHtml } : {}),
    evidence: draft.evidence || null,
    approvedAt: draft.approvedAt || null,
    publishedAt: draft.publishedAt || null,
    wpPostId: draft.wpPostId || null,
    wpUrl: draft.wpUrl || null,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

export async function listTenantContentDrafts(tenantId, { approvedOnly = false } = {}) {
  const drafts = await prisma.contentDraft.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  return drafts
    .filter((draft) => !approvedOnly || draft.status === 'APPROVED')
    .map((draft) => publicDraft(draft));
}

/**
 * TASLAK ÜRETİMİNİN plan + kota kapısı: ÜRETENİN İÇİNDE koşar, çağıranda değil.
 *
 * ⚠️⚠️ NEDEN TAŞINDI (08-19): kapı yalnız `autopilotKotaKapisi`de (nöbet yolu) ve
 *    HTTP ucundaki `requirePlanFeature` + `usageGuard` çiftindeydi. Çekirdek
 *    fonksiyonun kendisi kapısızdı, yani onu doğrudan çağıran YENİ bir yol
 *    (yeni cron, kuyruk işi, elle script) plana da kotaya da hiç bakmadan
 *    gerçek LLM parası yakabilirdi. Deponun kuralı ve gerekçesi
 *    `services/queue/processors/citationScannerProcessor.js` → `aiOlcumKapisi`
 *    ile `services/boost/boostQuota.js` → `boostUretimKapisi`de yazılı.
 *
 * ⚠️ ADMIN MUAF: `middleware/usageGuard.js` (`req.user.role === 'ADMIN'` → next())
 *    ve `middleware/planAccess.js` (ADMIN → `req.plan = 'ADMIN'`) bu ucu operatör
 *    için zaten açık bırakıyor. Üretendeki kapı aynı ayrımı korumazsa operatörün
 *    müşteri adına taslak üretme yolu sessizce kapanırdı. `aktor` kullanıcıdan
 *    GELMİYOR: değeri `req.user.role`, yani JWT'den; dışarıdan taklit edilemez.
 * ⚠️ Workspace'siz tenant = operatör/pilot (ADMIN-onboard): plan da kota da yok
 *    (`boostPlanKapisi` ve `otonomAdimKapisi`deki pilot muafiyetiyle aynı varsayım).
 * ⚠️ Tenant YOKSA kapı karar VERMİYOR: aşağıdaki gövde dürüst 404 versin
 *    (`aiOlcumKapisi` ile aynı duruş; kapı "bulunamadı"yı plan kararı gibi
 *    göstermemeli).
 *
 * @returns {Promise<{izinli:boolean, sebep:string|null, kod:string|null,
 *                    muaf:boolean, rezervasyon:object|null}>}
 */
export async function taslakUretimKapisi(tenantId, {
  aktor = null,
  kotaSahibi = KOTA_SAHIPLERI.URETEN,
  db = prisma,
} = {}) {
  const acik = { izinli: true, sebep: null, kod: null, muaf: false, rezervasyon: null };
  if (String(aktor || '').toUpperCase() === 'ADMIN') return { ...acik, muaf: true };

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return acik;                       // karar gövdenin (404)
  if (!tenant.workspaceId) return { ...acik, muaf: true };  // pilot/operatör tenant'ı

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) {
    return { izinli: false, sebep: 'workspace bulunamadı', kod: ATLAMA_KODLARI.PLAN, muaf: false, rezervasyon: null };
  }
  if (!(Number(access.limits.contentDrafts) > 0)) {
    return {
      izinli: false,
      sebep: 'plan içerik taslağı üretimini kapsamıyor',
      kod: ATLAMA_KODLARI.PLAN,
      muaf: false,
      rezervasyon: null,
    };
  }

  /* Rezervasyonun sahibi ÇAĞIRAN ise burada İKİNCİSİNİ AÇMIYORUZ: plan sorusu
     yine soruldu (yeni bir çağıran onu atlayamasın) ama kota tek kez yanıyor. */
  if (kotaSahibi === KOTA_SAHIPLERI.CAGIRAN) return acik;

  const rezervasyon = await reserveUsage({
    workspaceId: tenant.workspaceId,
    tenantId,
    operation: USAGE_OPERATIONS.CONTENT_DRAFT,
    // Gerekçe ön eki üreteni işaret ediyor: kullanım kaydında harcamanın hangi
    // kapıdan geldiği okunabilsin (`api:content-drafts:` uç, `weekly-autopilot-drafts:` nöbet).
    reason: `content-drafts:uretim:${tenantId}`,
  });
  if (!rezervasyon) {
    return {
      izinli: false,
      /* ⚠️ 2026-10-02: "aylık taslak üretim kotası dolu" idi; aylık kova artık
         kapı değil, kredi bakiyesi kapı. Sayı cümleye yazılıyor çünkü
         müşterinin ilk sorusu "ne kadar lazımdı". */
      sebep: `kredi yetmiyor (bir üretim ${krediFiyati('CONTENT_DRAFT')} kredi)`,
      kod: ATLAMA_KODLARI.KOTA,
      muaf: false,
      rezervasyon: null,
    };
  }
  return { ...acik, rezervasyon };
}

/**
 * İçerik taslağı üretimi (GERÇEK LLM parası: 1 site çıkarımı + 1 üretim çağrısı).
 *
 * ⚠️ İKİ DÖNÜŞ ŞEKLİ VAR ve ayrımı `Array.isArray` ile yapılır:
 *      başarı  → `publicDraft[]`
 *      kapı    → `{ skipped: '<sebep>', skipKod: 'PLAN'|'KOTA', drafts: [] }`
 *    Kapı FIRLATMIYOR (`services/queue/jobSkip.js` sözleşmesi): plan/kota kararı
 *    hata değil ve bu yol bir gün kuyruğa taşınırsa `attempts:5` ile beş kez
 *    tekrarlanmamalı. Gövdenin kendi `AppError`ları (404/409/502) DEĞİŞMEDİ.
 * @param {string} tenantId
 * @param {{aktor?:string|null, kotaSahibi?:string, extractFn?:Function,
 *          generateFn?:Function, maxDrafts?:number}} [opts]
 */
export async function generateTenantContentDrafts(tenantId, {
  extractFn = extractSiteContent,
  generateFn = generate,
  maxDrafts = MAX_DRAFTS,
  aktor = null,
  kotaSahibi = KOTA_SAHIPLERI.URETEN,
} = {}) {
  /* ⚠️ KAPI HER ŞEYDEN ÖNCE: aşağıdaki gövde site çekimi + LLM çağrısı yapıyor. */
  const kapi = await taslakUretimKapisi(tenantId, { aktor, kotaSahibi });
  if (!kapi.izinli) {
    logger.info('[drafts] üretim atlandı (plan/kota)', { tenantId, aktor, sebep: kapi.sebep });
    return { skipped: kapi.sebep, skipKod: kapi.kod, drafts: [] };
  }
  try {
    const uretilen = await uretimGovdesi(tenantId, { extractFn, generateFn, maxDrafts });
    if (kapi.rezervasyon) {
      /* Tüketim üretimden SONRA: başarısız üretim kotayı yemesin. Hata YUTULUYOR
         (fırlatmak taslakları teslim edilmiş sayılmasına rağmen çağırana arıza
         gösterirdi); borcu `usageService` damgalıyor ve borç taraması kapatıyor. */
      await consumeUsageReservation(kapi.rezervasyon.id, { tenantId }).catch((err) =>
        logger.error('[drafts] üretim yapıldı, kullanım YAZILAMADI', { tenantId, error: err.message }));
    }
    return uretilen;
  } catch (err) {
    if (kapi.rezervasyon) {
      // Bırakma hatası ASIL hatayı gölgelemesin (usageSettle ile aynı duruş).
      await releaseUsageReservation(kapi.rezervasyon.id, `content-drafts-failed:${err.message}`.slice(0, 300))
        .catch((releaseErr) => logger.warn('[drafts] rezervasyon bırakılamadı', {
          tenantId, error: releaseErr.message,
        }));
    }
    throw err;
  }
}

/** Kapıdan geçmiş üretimin kendisi (eski `generateTenantContentDrafts` gövdesi). */
async function uretimGovdesi(tenantId, {
  extractFn = extractSiteContent,
  generateFn = generate,
  maxDrafts = MAX_DRAFTS,
} = {}) {
  const [tenant, metrics, connection, existing, competitors] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 100 }),
    prisma.gscConnection.findUnique({ where: { tenantId } }),
    prisma.contentDraft.findMany({ where: { tenantId } }),
    prisma.competitor.findMany({ where: { tenantId } }),
  ]);
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const metric = latestCompleteMetric(metrics);
  if (!metric) throw new AppError('İçerik taslağı için tamamlanmış atıf taraması gerekli.', 409);

  const routes = targetRoutes(connection);
  const routeByQuery = new Map(routes.map((route) => [normalizeQuery(route.query), route.targetPage]));
  const approvedQueries = new Set(existing
    .filter((draft) => draft.status === 'APPROVED')
    .map((draft) => normalizeQuery(draft.targetQuery)));

  // Konu seçimi: rakibin (veya dış otoritenin) alıntılandığı ama markanın görünmediği
  // sorguları ÖNCELİKLE hedefle ("bul → DOLDUR" döngüsü). sourceGap bu sinyali zaten
  // üretir; aday yoksa mevcut fail-rate sıralamasına düşer (geriye dönük uyumlu).
  const gapByQuery = buildGapIndex(buildSourceGapAnalysis({ metric, tenant, competitors }));
  const limit = Math.max(1, Math.min(Number(maxDrafts) || MAX_DRAFTS, MAX_DRAFTS));
  const requested = queryStats(metric)
    .filter((item) => !approvedQueries.has(normalizeQuery(item.query)))
    .map((item) => {
      const gap = gapByQuery.get(normalizeQuery(item.query)) || null;
      const tier = gap ? (gap.hasCompetitor ? 2 : 1) : 0; // 2: rakip alıntılı, 1: dış otorite, 0: düz fail-rate
      return { ...item, gap, tier };
    })
    .sort((a, b) => (
      b.tier - a.tier
      || (b.gap?.evidenceRuns || 0) - (a.gap?.evidenceRuns || 0)
      || a.visibilityRate - b.visibilityRate
      || b.total - a.total
    ))
    .slice(0, limit)
    .map((item) => ({
      query: item.query,
      targetPage: sameSiteUrl(routeByQuery.get(normalizeQuery(item.query)), tenant.url, tenant.url),
      gap: item.gap,
    }));
  if (!requested.length) {
    const message = approvedQueries.size
      ? 'Başarısız sorgular için onaylı taslaklar zaten WordPress yayını bekliyor.'
      : 'Taslak üretilecek başarısız sorgu bulunamadı.';
    throw new AppError(message, 409);
  }

  const site = await extractFn(tenant.url, { priorityPages: requested.map((item) => item.targetPage) });
  const prompt = [
    'Aşağıdaki GERÇEK WEBSITE VERİSİNİ kullanarak Türkçe website içerik taslakları üret.',
    'Yalnız verilen veriye dayan. Fiyat, süre, garanti, bölge, referans veya hizmet uydurma.',
    'Her hedef sorgu için kısa ve doğrudan cevap, hizmet kapsamı ve en fazla 5 FAQ üret.',
    'AI alıntısını artıran teknikler — YALNIZ veride varsa kullan, ASLA UYDURMA: (1) somut sayı/istatistik (yüzde, miktar, süre) ekle; (2) bir iddiayı verideki adlı kaynağa/otoriteye bağla; (3) varsa gerçek müşteri/uzman alıntısı ("...") kullan; (4) net başlık (H2/H3) ve paragraf başına yüksek bilgi yoğunluğu.',
    'Çıktı yalnız geçerli JSON olsun: {"drafts":[{"targetQuery":"","targetPage":"","title":"","h2":"","shortAnswer":"","serviceScope":"","faqs":[{"question":"","answer":""}]}]}',
    `İŞLETME: ${tenant.name}`,
    `WEBSITE: ${tenant.url}`,
    `HEDEFLER: ${JSON.stringify(requested)}`,
    sinirKurali(['SITE_METNI']),
    'GERÇEK WEBSITE VERİSİ:',
    guvenilmeyenBlok(site.text, { etiket: 'SITE_METNI', tavan: MAX_SOURCE_TEXT }).blok,
  ].join('\n\n');
  const result = await generateFn(prompt, { locale: 'tr', grounding: false, multiline: true, kunye: promptKunyesi('icerik-taslagi') });
  const parsed = parseJsonAnswer(result?.answer);
  const generated = asArray(parsed?.drafts || parsed);
  const generatedByQuery = new Map(generated.map((item) => [normalizeQuery(item?.targetQuery), item]));

  const drafts = requested.map((item, index) => {
    const raw = generatedByQuery.get(normalizeQuery(item.query)) || generated[index];
    if (!raw) throw new AppError(`"${item.query}" için içerik taslağı üretilemedi.`, 502);
    return sanitizeGeneratedDraft(raw, item, tenant);
  });

  const baseEvidence = {
    metricId: metric.id,
    provider: result?.provider || 'unknown',
    generatedAt: new Date().toISOString(),
    pages: asArray(site.documents).slice(0, 6).map((document) => ({
      url: document.url,
      title: cleanText(document.title, 180),
    })),
  };
  const created = await prisma.$transaction(async (tx) => {
    const rows = [];
    for (let index = 0; index < drafts.length; index += 1) {
      // Her taslağa hangi rakip/sorguda kaybedildiğinin bağlamını ekle (drafts[i] ↔ requested[i]).
      const evidence = { ...baseEvidence, gap: gapEvidence(requested[index]?.gap) };
      rows.push(await tx.contentDraft.create({
        data: { tenantId, status: 'DRAFT', ...drafts[index], evidence },
      }));
    }
    for (const draft of existing.filter((item) => item.status === 'DRAFT')) {
      await tx.contentDraft.update({ where: { id: draft.id }, data: { status: 'ARCHIVED' } });
    }
    return rows;
  });
  await invalidateEdgeContentDrafts(tenantId);
  return created.map((draft) => publicDraft(draft));
}

/**
 * Autopilot üretiminin plan + kota kapısı (HTTP ucundaki `requirePlanFeature` +
 * `usageGuard` çiftinin nöbet karşılığı).
 *
 * ⚠️⚠️ NEDEN VAR (08-14 ikinci tur, denetim bulgusu): Pazar 03:00 nöbeti
 *    `findMany({isActive:true})` ile TÜM tenant'ları dolaşıp `autoGenerate...`
 *    çağırıyordu; ne plana bakıyor ne kota rezerve ediyordu. Yani HTTP ucunda
 *    kapatılan "FREE hesap sınırsız LLM üretimi tetikliyor" deliği nöbet
 *    tarafından açık kalmıştı: FREE hesap ömür boyu 1 taramasını kullanıp
 *    bıraksa bile her hafta taslak üretiliyordu (taslaklar onaylanıp yayınlanınca
 *    ya da arşivlenince `ACTIVE_STATUSES` dışına çıkıyor ve ertesi hafta yeniden
 *    üretiliyordu). Ücretli hesapta da sayaç hiç düşmediği için Faturalandırma
 *    ekranındaki rakam gerçek harcamayı göstermiyordu; İçerik ekranı
 *    "bu pakette kapalı" denen taslakları listeliyordu.
 * ⚠️ Workspace'siz tenant = operatör/pilot (ADMIN-onboard). `usageGuard`ın ADMIN
 *    bypass'ının aynısı uygulanıyor: kapı yok, rezervasyon yok. Pilot hesabın
 *    autopilot'u kapanmasın.
 * @returns {Promise<{izinli: boolean, sebep: string|null, rezervasyon: object|null}>}
 */
async function autopilotKotaKapisi(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return { izinli: false, sebep: 'tenant bulunamadı', rezervasyon: null };
  if (!tenant.workspaceId) return { izinli: true, sebep: null, rezervasyon: null };

  const access = await getWorkspacePlanAccess(tenant.workspaceId);
  if (!access) return { izinli: false, sebep: 'workspace bulunamadı', rezervasyon: null };
  if (!(Number(access.limits.contentDrafts) > 0)) {
    return { izinli: false, sebep: 'plan içerik taslağı üretimini kapsamıyor', rezervasyon: null };
  }

  const rezervasyon = await reserveUsage({
    workspaceId: tenant.workspaceId,
    tenantId,
    operation: USAGE_OPERATIONS.CONTENT_DRAFT,
    // Gerekçe ön eki nöbeti işaret ediyor: kullanım kaydında harcamanın autopilot'tan
    // mı panelden mi geldiği okunabilsin (`api:content-drafts:` manuel uç).
    reason: `weekly-autopilot-drafts:${tenantId}`,
  });
  if (!rezervasyon) {
    return {
      izinli: false,
      sebep: `kredi yetmiyor (bir üretim ${krediFiyati('CONTENT_DRAFT')} kredi)`,
      rezervasyon: null,
    };
  }
  return { izinli: true, sebep: null, rezervasyon };
}

/**
 * Haftalık ajan için "autopilot" taslak üretimi — onay kapısı korunarak.
 *
 * Yalnız aktif (DRAFT/APPROVED) taslak KALMAMIŞSA üretir: onay bekleyen kuyruğu
 * asla ezmez. Plan/kota kapısı `autopilotKotaKapisi`de; kapı kapalıysa SESSİZ
 * atlanır (nöbetin görevi satış yapmak değil).
 * Tamamlanmış tarama / başarısız sorgu yokluğu (409) sessiz beklenen durumdur;
 * hiçbir hata fırlatılmaz — heartbeat'i durduramaz.
 *
 * ⚠️ Rezervasyon sırası `enqueueScheduledCitationScan` deseniyle aynı: önce
 *    rezerve et, üretim başarılıysa TÜKET, hata varsa BIRAK. Üretim
 *    hiç başlamadıysa (kuyruk dolu/plan kapalı) hiçbir yan etki yok.
 *
 * ⚠️⚠️ KOTANIN SAHİBİ BU FONKSİYON, ÜRETEN DEĞİL (08-19). Kapı üretenin içine de
 *    kondu ama rezervasyonu burada açmaya devam ediyoruz; gerekçesi ölçülebilir:
 *    `test/content-draft-kota.test.js` autopilot'u SAHTE bir `generateFn` ile
 *    çağırıp "TAM OLARAK BİR kullanım kaydı" sayıyor. Rezervasyon üretene
 *    taşınsaydı sahte üretici hiçbir şey rezerve etmez ve o ölçüm sessizce
 *    sıfırlanırdı, yani nöbet yolunun muhasebesi test edilemez hâle gelirdi.
 *    Bu yüzden üretene `kotaSahibi: CAGIRAN` geçiliyor (aşağıda).
 */
export async function autoGenerateContentDrafts(tenantId, {
  generateFn = generateTenantContentDrafts,
} = {}) {
  let rezervasyon = null;
  try {
    const existing = await prisma.contentDraft.findMany({ where: { tenantId } });
    const activeCount = existing.filter((draft) => ACTIVE_STATUSES.has(draft.status)).length;
    if (activeCount > 0) {
      return { generated: 0, skipped: 'aktif taslaklar onay bekliyor' };
    }

    const kapi = await autopilotKotaKapisi(tenantId);
    if (!kapi.izinli) {
      logger.info('[drafts] haftalık autopilot atlandı (plan/kota)', { tenantId, sebep: kapi.sebep });
      return { generated: 0, skipped: kapi.sebep };
    }
    rezervasyon = kapi.rezervasyon;

    /* ⚠️⚠️ `kotaSahibi: CAGIRAN` ŞART (08-19). Kapı üretenin içine de kondu ve
       varsayılanı "üreten rezerve eder". Bu satır olmadan tek autopilot koşusu
       İKİ rezervasyon açardı (biri burada, biri üretende) ve müşteriden iki hak
       yanardı; `test/kapi-uretende.test.js` bunu sayarak kilitliyor.
       ⚠️ İkinci argüman enjekte edilen sahte üreticiler için ZARARSIZ: mevcut
          testler `generateFn(tenantId)` imzasıyla yazılmış, fazladan argümanı
          görmezden geliyorlar. */
    const sonuc = await generateFn(tenantId, { kotaSahibi: KOTA_SAHIPLERI.CAGIRAN });
    /* Üretenin kapısı (plan) burada da kapanabilir; o durumda ARRAY DEĞİL atlama
       nesnesi döner. Rezervasyon `finally` yerine burada bırakılıyor çünkü hata
       yolundaki `catch` yalnız FIRLATAN durumları görüyor. */
    if (!Array.isArray(sonuc)) {
      if (rezervasyon) {
        await releaseUsageReservation(rezervasyon.id, `autopilot-drafts-skipped:${sonuc?.skipped || 'bilinmiyor'}`)
          .catch((err) => logger.warn('[drafts] atlanan autopilot rezervasyonu bırakılamadı', {
            tenantId, error: err.message,
          }));
      }
      return { generated: 0, skipped: sonuc?.skipped || 'üretim kapısı kapalı' };
    }
    const drafts = sonuc;
    if (rezervasyon) {
      /* Tüketim üretimden SONRA: başarısız üretim kotayı yemesin.
         ⚠️⚠️ ESKİDEN BURADA "tüketim patlarsa rezervasyon RESERVED kalır ve
            6 saatlik süpürme bırakır (kullanıcı lehine)" yazıyordu; bu cümle
            08-17'de ÖLÇÜLDÜ ve yanlış çıktı. Bugünkü davranış:
            `consumeUsageReservation` hata yolunda `consumeFailedAt` damgası
            atıyor → `sweepStaleReservations` damgalı satırları toplu bırakma
            sorgusundan ÇIKARIYOR → `settlePendingConsumptions` onları RELEASED
            değil CONSUMED yazıyor. Yani sonuç "kullanıcı lehine bırakma" değil,
            "geç faturalama".
            Bu yorum bir sonraki kişiye kotanın kullanıcı lehine sızdığını
            söylüyordu; o varsayımla yeni bir dal yazan kişi ya çift ücret ya
            bedava üretim çıkarırdı. */
      await consumeUsageReservation(rezervasyon.id, { tenantId }).catch((err) =>
        logger.warn('[drafts] autopilot rezervasyonu tüketilemedi', { tenantId, error: err.message }));
    }
    logger.info('[drafts] haftalık autopilot taslakları üretildi', { tenantId, count: drafts.length });
    return { generated: drafts.length, skipped: null };
  } catch (err) {
    if (rezervasyon) {
      await releaseUsageReservation(rezervasyon.id, `autopilot-drafts-failed:${err.message}`).catch((releaseErr) =>
        logger.warn('[drafts] autopilot rezervasyonu bırakılamadı', { tenantId, error: releaseErr.message }));
    }
    const expectedSkip = err instanceof AppError && err.statusCode === 409;
    if (!expectedSkip) {
      logger.warn('[drafts] haftalık autopilot taslak üretimi atlandı', { tenantId, error: err.message });
    }
    return { generated: 0, skipped: err.message };
  }
}

export async function approveContentDraft(tenantId, draftId, approvedById = null) {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (draft.status !== 'DRAFT' && draft.status !== 'APPROVED') {
    throw new AppError('Yalnız açık taslaklar onaylanabilir.', 409);
  }
  const existing = await prisma.contentDraft.findMany({ where: { tenantId } });
  const approvedDuplicate = existing.find((item) => (
    item.id !== draftId
    && item.status === 'APPROVED'
    && normalizeQuery(item.targetQuery) === normalizeQuery(draft.targetQuery)
  ));
  if (approvedDuplicate) {
    throw new AppError('Bu sorgu için başka bir taslak zaten WordPress yayını bekliyor.', 409);
  }
  const approved = draft.status === 'APPROVED'
    ? draft
    : await prisma.contentDraft.update({
        where: { id: draftId },
        data: { status: 'APPROVED', approvedAt: new Date(), approvedById: approvedById || null },
      });
  await invalidateEdgeContentDrafts(tenantId);
  return publicDraft(approved);
}

export async function markContentDraftPublished(tenantId, draftId, { wpPostId, wpUrl } = {}) {
  const [draft, tenant] = await Promise.all([
    prisma.contentDraft.findUnique({ where: { id: draftId } }),
    prisma.tenant.findUnique({ where: { id: tenantId } }),
  ]);
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  if (draft.status !== 'APPROVED' && draft.status !== 'PUBLISHED') {
    throw new AppError('Yalnız onaylı taslaklar yayınlandı olarak işaretlenebilir.', 409);
  }
  const postId = Number(wpPostId);
  if (!Number.isInteger(postId) || postId <= 0) throw new AppError('Geçerli WordPress post ID gerekli.', 400);
  const requestedUrl = cleanText(wpUrl, 1000);
  const publishedUrl = strictSameSiteUrl(requestedUrl, tenant.url);
  if (requestedUrl && !publishedUrl) {
    throw new AppError('WordPress yayın URL’si tenant websitesiyle eşleşmiyor.', 400);
  }
  if (draft.status === 'PUBLISHED' && draft.wpPostId !== postId) {
    throw new AppError('Bu taslak farklı bir WordPress postu olarak zaten yayınlandı.', 409);
  }

  const published = await prisma.contentDraft.update({
    where: { id: draftId },
    data: {
      status: 'PUBLISHED',
      publishedAt: draft.publishedAt || new Date(),
      wpPostId: postId,
      wpUrl: publishedUrl || draft.wpUrl || null,
    },
  });
  await invalidateEdgeContentDrafts(tenantId);
  return publicDraft(published);
}

export default {
  KOTA_SAHIPLERI,
  taslakUretimKapisi,
  generateTenantContentDrafts,
  autoGenerateContentDrafts,
  listTenantContentDrafts,
  approveContentDraft,
  markContentDraftPublished,
  renderContentDraftHtml,
};
