/**
 * Insights Controller — "Sales Genius".
 *
 * GET /api/v1/insights/:tenantId
 *   - Müşteri (CitationMetric) vs rakip (Competitor.baselineScore) skorlarını toplar.
 *   - Önceden kaydedilmiş ölçüm/benchmark geçmişini salt-okunur biçimde sunar.
 *   - Gemini ile Türkçe özet/öneri üretir (hata -> şablon fallback).
 */

import { createHash } from 'node:crypto';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { runQuery } from '../services/citation/gemini.js';
import logger from '../services/logger.js';
import { buildCitationCoaching } from '../services/insights/coaching.js';
import { firsatPuanla, firsatlariSirala } from '../services/insights/firsatPuani.js';
import { firsatiBaslat, otomatiklestirilebilir, firsatTahmini } from '../services/insights/firsatKopru.js';
import { dinamikAksiyonlar, olgulariTopla, olguOzeti } from '../services/insights/actionWriter.js';
import { assemblePilotReport, sendPilotWeeklyEmail } from '../services/growth/pilotEmail.js';
import { createSharedReport } from '../services/growth/sharedReport.js';
import { createCaseStudyShare } from '../services/growth/caseStudy.js';
import { buildTechnicalFixSuggestions, buildTechnicalFixHtml, assembleTechnicalFix } from '../services/content/technicalFix.js';
import { createWpDraftPost } from '../services/content/wordpressPublisher.js';
import {
  isCompleteMetric,
  summarizeMetricCoverage,
  latestCompleteMetric,
  comparableScoreSeries,
  detectQuerySetDrift,
  metricQuerySet,
} from '../services/citation/measurement.js';
import { algilayiciAyni } from '../services/citation/protokol.js';
import { motorEtiketi } from '../services/citation/engines/index.js';
import { correlateCrawlToCitation } from '../services/attribution/agentAnalytics.js';
import { buildCrawlerAdvisory } from '../services/attribution/crawlerAdvisory.js';
import { weightedVisibility, hasCustomWeights } from '../services/citation/weighting.js';
import { engineBreakdown, compareCommonEngines } from '../services/citation/engineCoverage.js';
import {
  AI_PERFORMANCE_WEIGHTS,
  calculateTrustSignalScore,
} from '../services/insights/performanceScore.js';
import {
  KOTA_SAHIPLERI,
  approveContentDraft,
  generateTenantContentDrafts,
  listTenantContentDrafts,
} from '../services/content/contentDrafts.js';
import { buildFreshnessAlerts } from '../services/content/freshness.js';
/* "Site değişti ama Boost işlenmedi" kaydını API şekline çeviren TEK eşleyici
   (kolonlar `Tenant.siteContentBlock*`, sözleşme `prisma/schema.prisma`da). */
import { tenantIcerikBloku } from '../services/boost/contentMonitor.js';
import {
  getWordpressConnection,
  connectWordpress,
  disconnectWordpress,
  publishContentDraftToWordpress,
} from '../services/content/wordpressPublisher.js';
import { getAiTrafficSummary, getAiCrawlSummary } from '../services/attribution/aiTraffic.js';
import {
  SERP_AKTORLERI,
  trackTenantSerpRank,
  getSerpRankHistory,
  summarizeCompetitorRanks,
} from '../services/seo/serpRank.js';
import { crawlTenantSite, crawlCompetitorSite, getTechnicalCrawlHistory, getCompetitorCrawls } from '../services/seo/technicalCrawl.js';
import { taramaKiyasla } from '../services/seo/taramaKiyasi.js';
import { assembleEntityAudit } from '../services/seo/entityAudit.js';
import { buildSectorBenchmark } from '../services/insights/sectorBenchmark.js';
import { buildHoldoutAnalysis } from '../services/boost/holdout.js';
import { buildMetricsCsv } from '../services/insights/csvExport.js';
import { auditTenantRobots } from '../services/seo/robotsAudit.js';
import { buildCompetitorSeoComparison } from '../services/seo/competitorAudit.js';
import { buildDirectoryPresence } from '../services/citation/directoryPresence.js';
import { sourceDomain } from '../services/citation/sourceGap.js';
import { suggestSectorQueries } from '../services/citation/sectorQueryPacks.js';
import { getTenantPlanAccess } from '../services/billing/planLimits.js';
import { getBillingPackage } from '../config/plans.js';
import env from '../config/env.js';

const TIMELINE_SCAN_LIMIT = 90;
const TIMELINE_POINT_LIMIT = 12;
const ACTION_PROGRESS_LIMIT = 80;

/**
 * AI GÖRÜNÜRLÜK KİLİDİ (08-14 ürün kararı: "Seo paketinde SEO ölçümü olur ai
 * ölçüm yerine").
 *
 * ⚠️⚠️ UÇ KAPATILMIYOR, ALANLAR BOŞALIYOR. `GET /api/v1/insights/:id` tek uçtan
 *    HEM SEO hem AI verisi döndürüyor (teknik tarama, GSC hunisi, içerik
 *    taslakları, aksiyonlar SEO paketinde de var). 403 vermek panelin tamamını
 *    karartırdı. Bunun yerine AI alanları `null`/boş dönüyor ve yanıt bunu
 *    KENDİSİ SÖYLÜYOR.
 *
 * ⚠️⚠️ PANEL SÖZLEŞMESİ (bu üç uçta aynı): `getInsights`, `getKpis`, `getPilot`
 *      aiVisibilityLocked : boolean  (true ise AI alanlarına GÜVENME)
 *      aiVisibilityLock   : { reason, packageId, packageName, message,
 *                             seoSurfaces[] } · kilit yoksa null
 *    ⚠️ KİLİTLİYKEN AI ALANLARI `null`, `0` DEĞİL: bu depoda "veri yokluğunu
 *       ölçüm gibi sunma" hatası üç kez çıktı ve panelin `olculduMu()` süzgeci
 *       `typeof === 'number'` bakıyor, yani 0 yazsaydık ekranda "%0 görünürlük"
 *       çıkardı. Kilitli ≠ ölçüldü ve sonuç 0.
 *    ⚠️ `competitors` DİZİSİ BOŞALTILMIYOR: SEO paketi 3 rakip TAKİBİ satıyor,
 *       yalnız o rakiplerin ATIF skoru yok. Satırlar `score: null` ile geliyor.
 *
 * ⚠️ ADMIN/pilot tenant (workspace'siz) kilitlenmez: `getTenantPlanAccess`
 *    `adminOwned` döndürüyor, operatörün vitrin hesabı etkilenmesin.
 * ⚠️ Hata YUTULMUYOR: plan okuması patlarsa yukarı gider. Sessizce "kilit yok"
 *    demek, satılmamış ölçümü açık göstermek olurdu (bu depoda ölçülmüş sınıf).
 *
 * ⚠️⚠️ BUGÜN HİÇBİR PAKET BU KİLİDİ TETİKLEMİYOR (08-14 ikinci tur: kullanıcı
 *    "SEO pakette ai ölçüm olmalı freedeki gibi" dedi, `aiVisibility` üç kademede
 *    de açık). ÖLÜ KOD DEĞİL, iki gerçek kullanımı var: (1) ileride ölçümsüz bir
 *    paket satılırsa tek kapı bu, (2) panel bu sözleşmeye göre yazıldı
 *    (`aiVisibilityLocked` + `limits.aiVisibility`, bkz. test/panel-rakip-ve-kilit).
 *    Sözleşmenin çürümemesi için `accessFn` seam'i var: testte kapalı bayrak
 *    zorlanabiliyor, üretimde VARSAYILAN gerçek çözücü.
 *
 * @param {{id:string, workspaceId?:string|null}} tenant
 * @param {{accessFn?: Function}} [opts] yalnız test seam'i.
 * @returns {Promise<{kilitli:boolean, packageId:string|null, packageName:string|null,
 *                    plan:string|null, lock:object|null}>}
 */
export async function aiOlcumKilidi(tenant, { accessFn = getTenantPlanAccess } = {}) {
  const access = await accessFn(tenant);
  const bos = {
    kilitli: false,
    packageId: access?.packageId || null,
    packageName: null,
    plan: access?.plan || null,
    /* ⚠️ Etkin limitler de dönüyor: `getInsights` ölçüm derinliğini
       (`taramaTekrari`, `rakipAiOlcumu`) yazarken ikinci bir plan okuması
       açmasın. ADMIN/pilot tenant'ta null (kademe varsayılanları geçerli). */
    limits: access?.adminOwned ? null : (access?.limits || null),
    lock: null,
  };
  if (!access || access.adminOwned) return bos;
  if (access.limits?.aiVisibility === true) return bos;

  const paket = access.packageId ? getBillingPackage(access.packageId) : null;
  const packageName = paket?.name || null;
  return {
    kilitli: true,
    packageId: access.packageId || null,
    packageName,
    plan: access.plan || null,
    limits: access.limits || null,
    lock: {
      /* Makine kodu: panel metni kendi kurabilsin. İki farklı sebep var ve
         ayrımı panelin bilmesi gerekiyor: PAKET (ödeyen müşteri, yükseltme
         DESTEK üzerinden) ve KADEME (ücretsiz kullanıcı, self-servis yükseltme). */
      reason: packageName ? 'PACKAGE_WITHOUT_AI_VISIBILITY' : 'PLAN_WITHOUT_AI_VISIBILITY',
      packageId: access.packageId || null,
      packageName,
      message: packageName
        ? `${packageName} paketi AI motorlarında alıntılanma ölçümü içermiyor; bu ekranda SEO ölçümleri gösteriliyor.`
        : 'Planınız AI motorlarında alıntılanma ölçümü içermiyor; bu ekranda SEO ölçümleri gösteriliyor.',
      /* Kilidin karşılığında NE VERİLDİĞİ: panel boş AI kartlarının yerine bu
         uçları gösterebilsin (hepsi bu pakette AÇIK). */
      seoSurfaces: ['technical-crawl', 'serp-rank', 'competitor-seo', 'robots-audit', 'entity-audit'],
    },
  };
}
/**
 * Gemini önerisi için SÜREÇ-İÇİ önbellek + panel yolundaki bekleme tavanı.
 *
 * ⚠️ NEDEN REDIS DEĞİL: `services/cache/redisCache.js` import edildiği ANDA
 * `services/queue/connection.js` iki IORedis bağlantısı açıyor ve ioredis sonsuza dek
 * yeniden bağlanmayı deniyor. Bu controller'ı yükleyen testler o yüzden hiç bitmiyor
 * (ÖLÇÜLDÜ: benchmarking.test.js — ki getInsights'ı doğrudan çağırıyor — Redis'siz
 * ortamda 25 sn+ asılı kaldı, süreç kapanmadı). test/setup.js ortamı sızdırmaz tutuyor
 * (sahte Prisma, boşaltılmış API anahtarları) ama Redis için bir karşılığı yok.
 *
 * Süreç-içi Map bu iş için yeterli: değer küçük bir metin ve amaç, aynı tenant+skor
 * için 10 saniyelik LLM üretimini TEKRARLAMAMAK — panel de aynı süreci arka arkaya
 * vuruyor. Bedeli: instance'lar arası paylaşılmaz, yeniden başlatmada boşalır → en kötü
 * durumda tenant başına bir kez, zaten 2.5 sn'ye sınırlı bir çağrı. Çok-instance
 * paylaşımı gerekirse Redis'e taşınabilir; o zaman bağlantı ÖNCE tembelleştirilmeli.
 *
 * TTL uzun olabilir çünkü anahtar PROMPT'un kendisinden türetiliyor: skor, rakip
 * ortalaması veya sektör değişince anahtar da değişir ve önbellek kendiliğinden ıskalar.
 * Yani bayat metin gösterme riski yok; TTL yalnız sonsuza dek birikmeyi engelliyor.
 *
 * 2.5 sn tavan: panelin diğer 16 ucu 115-323 ms sürüyor. LLM yavaşladığında kullanıcı
 * şablona düşer — panel bir metin üretimini BEKLEMEZ.
 */
const RECOMMENDATION_TTL_MS = 24 * 60 * 60 * 1000;
const RECOMMENDATION_TIMEOUT_MS = 2500;
const RECOMMENDATION_CACHE_MAX = 500;
const recommendationCache = new Map(); // anahtar -> { text, expiresAt }

/** Süresi geçmemiş kayıt varsa metni, yoksa '' döndürür (süresi geçeni temizler). */
function cachedRecommendation(key) {
  const hit = recommendationCache.get(key);
  if (!hit) return '';
  if (hit.expiresAt <= Date.now()) { recommendationCache.delete(key); return ''; }
  return hit.text;
}

/** Metni önbelleğe yazar; tavana gelince en eski kaydı atar (Map ekleme sırasını korur). */
function rememberRecommendation(key, text) {
  if (recommendationCache.size >= RECOMMENDATION_CACHE_MAX) {
    const oldest = recommendationCache.keys().next().value;
    if (oldest !== undefined) recommendationCache.delete(oldest);
  }
  recommendationCache.set(key, { text, expiresAt: Date.now() + RECOMMENDATION_TTL_MS });
}

/** Testler için: önbelleği boşaltır (süreç-içi olduğu için dosyalar arası sızardı). */
export function __resetRecommendationCache() {
  recommendationCache.clear();
}

/* ══════════════ Dinamik aksiyon önbelleği (08-17) ══════════════
   ⚠️⚠️ ÜSTTEKİ "NEDEN REDIS DEĞİL" GEREKÇESİ BURAYA DA AYNEN GEÇERLİ.
      `redisCache` bu dosyaya import edilirse `queue/connection.js` import
      anında iki IORedis bağlantısı açıyor ve Redis'siz ortamda testler hiç
      bitmiyor. Süreç-içi Map yeterli: değer küçük bir dizi.
   ⚠️ Anahtar OLGU ÖZETİNDEN türüyor (`olguOzeti`), istekten değil. Ölçüm
      değişmedikçe aynı anahtar, yani kiracı başına tarama başına BİR üretim.
      Ölçüm değişince anahtar da değişiyor, bayat aksiyon gösterme riski yok. */
const AKSIYON_TTL_MS = 24 * 60 * 60 * 1000;
const AKSIYON_CACHE_MAX = 300;
const aksiyonCache = new Map(); // anahtar -> { liste, expiresAt }

function onbellektenAksiyon(key) {
  const hit = aksiyonCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) { aksiyonCache.delete(key); return null; }
  return hit.liste;
}

function aksiyonuHatirla(key, liste) {
  if (aksiyonCache.size >= AKSIYON_CACHE_MAX) {
    const oldest = aksiyonCache.keys().next().value;
    if (oldest !== undefined) aksiyonCache.delete(oldest);
  }
  aksiyonCache.set(key, { liste, expiresAt: Date.now() + AKSIYON_TTL_MS });
}

export function __resetAksiyonCache() {
  aksiyonCache.clear();
}

/**
 * Dinamik aksiyonları çözer: önbellek → (yoksa) ZAMAN SINIRLI üretim → (yetişmezse) null.
 *
 * ⚠️⚠️ PANEL ÜRETİM BEKLEMEZ. Tavan `RECOMMENDATION_TIMEOUT_MS` ile aynı gerekçe:
 *    panelin diğer 16 ucu 115-323 ms sürüyor, bir metin üretimi için kullanıcıyı
 *    saniyelerce bekletmek bu ekranı en yavaş uç yapardı.
 * ⚠️ Zaman aşımında `pending` İPTAL EDİLMİYOR (kasıtlı, `resolveRecommendation`
 *    ile aynı desen): arka planda tamamlanınca önbelleğe yazıyor. Yani ilk
 *    isteği yapan kullanıcı KURALLI listeyi görüyor, bir sonraki istek dinamik
 *    listeyi buluyor. İptal etseydik her istek yeniden üretim tetikler ve
 *    dinamik liste hiç görünmezdi.
 * ⚠️ `null` dönmesi hata değil, "çağıran kurallı listede kalsın" sinyali.
 */
export async function resolveDinamikAksiyonlar(olgular, cacheKey, {
  uretFn = dinamikAksiyonlar,
  timeoutMs = RECOMMENDATION_TIMEOUT_MS,
} = {}) {
  const cached = onbellektenAksiyon(cacheKey);
  if (cached) return cached;

  const pending = Promise.resolve()
    .then(() => uretFn(olgular))
    .then((liste) => {
      if (Array.isArray(liste) && liste.length) aksiyonuHatirla(cacheKey, liste);
      return liste;
    })
    .catch((err) => {
      logger.warn('[insights] dinamik aksiyon uretimi basarisiz', { error: err && err.message });
      return null;
    });

  const zamanAsimi = new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeoutMs);
    if (typeof t.unref === 'function') t.unref();
  });

  return Promise.race([pending, zamanAsimi]);
}

/**
 * Öneri metnini çözer: önbellek → (yoksa) ZAMAN SINIRLI LLM → (yetişmezse) ''.
 * '' dönmesi bir hata değil, "çağıran şablona düşsün" sinyalidir.
 *
 * `runQueryFn` enjekte edilebilir: bu depoda modül mock'u yerine bağımlılık enjeksiyonu
 * deseni kullanılıyor (bkz. robotsAudit/entityAudit'teki `fetchFn`). Testte gerçek LLM'e
 * çıkmadan yavaş/hatalı/başarılı üç yolu da sürebilmek için tek yol bu.
 *
 * ⚠️ Zaman aşımında `pending` İPTAL EDİLMEZ — kasıtlı. Arka planda tamamlanınca metni
 * önbelleğe yazar, yani gecikmeyi yiyen kullanıcı şablonu görür ama BİR SONRAKİ istek
 * hazır metni bulur. İptal etseydik her istek yeniden 10 sn'lik üretimi tetiklerdi.
 */
export async function resolveRecommendation(prompt, cacheKey, {
  runQueryFn = runQuery,
  timeoutMs = RECOMMENDATION_TIMEOUT_MS,
} = {}) {
  const cached = cachedRecommendation(cacheKey);
  if (cached) return cached;

  // maxRetries:0 — panel yolunda 35 sn'lik backoff'a girme; ilk hatada şablona düş.
  const pending = Promise.resolve()
    .then(() => runQueryFn(prompt, { locale: 'tr', grounding: false, maxRetries: 0 }))
    .then((r) => {
      const text = ((r && r.answer) || '').trim().slice(0, 600);
      if (text) rememberRecommendation(cacheKey, text);
      return text;
    })
    .catch((err) => {
      logger.warn('[insights] Gemini özeti başarısız, şablon kullanılıyor', { error: err && err.message });
      return '';
    });

  // Yarış: metin mi yetişir, süre mi dolar.
  // unref: bekleyen zamanlayıcı süreci/test koşucusunu ayakta tutmasın.
  return Promise.race([
    pending,
    new Promise((resolve) => { const t = setTimeout(() => resolve(''), timeoutMs); if (t.unref) t.unref(); }),
  ]);
}
const ACTION_KEY_RE = /^[a-f0-9]{16}$/;

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function roundScore(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.round(value * 100) / 100;
}

function nullableScore(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  return roundScore(value);
}

function cleanText(value, max = 500) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanList(value, max = 8) {
  return asArray(value)
    .map((item) => cleanText(item, 120))
    .filter(Boolean)
    .slice(0, max);
}

function normalizePriority(value) {
  return ['high', 'medium', 'low'].includes(value) ? value : 'medium';
}

function normalizeEffort(value) {
  return ['high', 'medium', 'low'].includes(value) ? value : 'medium';
}

/**
 * Aksiyonun ilerleme anahtarı.
 *
 * ⚠️⚠️ ARTIK METİNDEN DEĞİL KODDAN TÜRÜYOR (08-17). Metin hash'i, metin sabitken
 *    doğru bir kimlikti; aksiyon yazımı LLM'e geçince (`actionWriter.js`) her
 *    üretimde metin değişiyor, yani anahtar da değişiyordu ve kullanıcının
 *    "yapıldı" işareti her taramada siliniyordu. Kod ise `coaching.js` içinde
 *    sabit (`niyet_icerik_blogu` gibi) ve ürün ömrü boyunca değişmiyor.
 *
 * ⚠️ HASH'LENİYOR, düz yazılmıyor: `ACTION_KEY_RE` 16 haneli hex bekliyor ve
 *    tamamlama ucu (`updateActionProgress`) o kapıdan geçiyor. Kodu düz anahtar
 *    yapmak o ucu 400'e düşürürdü. Hash, uç sözleşmesini hiç değiştirmeden
 *    kimliği sabitliyor.
 *
 * ⚠️ Kodsuz aksiyon (eski kayıtlar, testteki elle kurulmuş nesneler) hâlâ metin
 *    hash'ine düşüyor; `eskiAksiyonAnahtari` bu yolu ayrıca açıkta tutuyor
 *    çünkü zaten yayında olan `ActionProgress` satırları o anahtarla yazılmış.
 */
export function createActionKey(action) {
  const code = cleanText(action?.code, 60).toLowerCase();
  if (code) return createHash('sha256').update(`code::${code}`).digest('hex').slice(0, 16);
  return eskiAksiyonAnahtari(action);
}

/** 08-17 öncesi anahtar üretimi. Yayındaki satırları okumak için DURUYOR. */
export function eskiAksiyonAnahtari(action) {
  const source = [
    cleanText(action?.title, 180).toLowerCase(),
    cleanText(action?.how, 600).toLowerCase(),
    cleanList(action?.targetQueries, 6).join('|').toLowerCase(),
  ].join('::');
  return createHash('sha256').update(source).digest('hex').slice(0, 16);
}

function normalizeActionKey(value) {
  const key = String(value || '').trim().toLowerCase();
  if (!ACTION_KEY_RE.test(key)) throw new AppError('Geçersiz aksiyon anahtarı.', 400);
  return key;
}

function sanitizeActionPayload(action, fallback = null) {
  const source = action && typeof action === 'object' ? action : fallback || {};
  const title = cleanText(source.title, 180);
  if (!title) return null;

  return {
    /* ⚠️⚠️ `code` KORUNMAK ZORUNDA (08-17). Bu nesne `createActionKey`e giriyor
       ve kimlik artık koddan türüyor. Burada düşürülürse hesap metin hash'ine
       döner, adresteki kod hash'iyle eşleşmez ve ilk işaretlemede 400 atılır:
       "yapıldı" düğmesi HİÇBİR yeni aksiyonda çalışmaz. Kimliği metinden koda
       taşırken atlanan tam olarak bu satırdı. */
    code: cleanText(source.code, 60) || null,
    title,
    priority: normalizePriority(source.priority),
    effort: normalizeEffort(source.effort),
    expectedImpact: cleanText(source.expectedImpact, 500) || null,
    why: cleanText(source.why, 700) || null,
    how: cleanText(source.how, 1200) || null,
    targetQueries: cleanList(source.targetQueries, 8),
    suggestedSections: cleanList(source.suggestedSections, 8),
  };
}

function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function weekStartIso(value) {
  const date = toDate(value);
  if (!date) return null;
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const dayOffset = (start.getUTCDay() + 6) % 7; // Monday-first week.
  start.setUTCDate(start.getUTCDate() - dayOffset);
  return start.toISOString();
}

function weekLabel(value) {
  const date = toDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short' }).format(date);
}

function scoreAt(points, at, fallback) {
  const date = toDate(at);
  if (!date || !points.length) return fallback;

  let latest = null;
  for (const point of points) {
    if (point.at <= date) latest = point;
    else break;
  }

  return latest?.score ?? points[0]?.score ?? fallback;
}

function normalizeQueryStats(metric) {
  const byQuery = new Map();

  for (const run of asArray(metric?.selfMentions?.runs)) {
    const query = String(run?.query || '').replace(/\s+/g, ' ').trim();
    if (!query) continue;

    const current = byQuery.get(query) || {
      query,
      totalRuns: 0,
      mentioned: 0,
      cited: 0,
      visible: 0,
    };

    current.totalRuns += 1;
    if (run?.mentioned) current.mentioned += 1;
    if (run?.cited) current.cited += 1;
    if (run?.visible || run?.mentioned || run?.cited) current.visible += 1;
    byQuery.set(query, current);
  }

  return [...byQuery.values()].map((item) => ({
    ...item,
    score: item.totalRuns ? Math.round((item.visible / item.totalRuns) * 100) : 0,
    mentionScore: item.totalRuns ? Math.round((item.mentioned / item.totalRuns) * 100) : 0,
    citationScore: item.totalRuns ? Math.round((item.cited / item.totalRuns) * 100) : 0,
  }));
}

function buildQueryChanges(metrics) {
  const latest = metrics[0] || null;
  const previous = metrics.slice(1).find((metric) => normalizeQueryStats(metric).length) || null;
  const latestStats = new Map(normalizeQueryStats(latest).map((item) => [item.query, item]));
  const previousStats = new Map(normalizeQueryStats(previous).map((item) => [item.query, item]));

  const queries = new Set([...latestStats.keys(), ...previousStats.keys()]);
  return [...queries]
    .map((query) => {
      const current = latestStats.get(query) || null;
      const previousItem = previousStats.get(query) || null;
      const currentScore = current?.score ?? 0;
      const previousScore = previousItem ? previousItem.score : null;
      /* ⚠️⚠️ `delta` YENİ SORGUDA "DEĞİŞİM" DEĞİL, GÜNCEL SKORUN KENDİSİ. Alan
         korunuyor (sıralama `Math.abs(delta)` ile yapılıyor ve yanıt sözleşmesi
         dışarıya açık), ama okuyan HER yer `direction`a bakmak zorunda: 08-28'de
         haftalık özet buna bakmadığı için ilk kez ölçülen bir sorgu
         "+100 puan yükseliş" diye yazılıyordu. `previousScore` bu durumda null,
         yani ayrım yanıtta zaten taşınıyor. */
      const delta = previousScore === null ? currentScore : currentScore - previousScore;
      const direction = previousScore === null
        ? 'new'
        : delta > 0
          ? 'up'
          : delta < 0
            ? 'down'
            : 'flat';

      return {
        query,
        currentScore,
        previousScore,
        delta,
        direction,
        currentRuns: current?.totalRuns ?? 0,
        previousRuns: previousItem?.totalRuns ?? 0,
      };
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.currentRuns - a.currentRuns)
    .slice(0, 8);
}

function deltaText(delta, subject) {
  const abs = Math.abs(Math.round(delta));
  if (abs === 0) return `${subject} bu hafta sabit kaldı.`;
  return `${subject} ${abs} puan ${delta > 0 ? 'arttı' : 'düştü'}.`;
}

function buildWeeklySummary(weeks, queryChanges, kiyas = null) {
  if (!weeks.length) {
    return {
      title: 'Bu hafta ne değişti?',
      bullets: ['Henüz görünürlük taraması yok. İlk taramadan sonra haftalık değişim burada görünecek.'],
      scoreDelta: null,
      competitorDelta: null,
    };
  }

  const current = weeks[weeks.length - 1];
  const previous = weeks.length > 1 ? weeks[weeks.length - 2] : null;

  /* ⚠️ Rakip cümlesi ancak ÖLÇÜM VARSA kuruluyor (08-15). `Math.round(null)` 0
     döndürüyor, yani ölçüm koşmayan pakette özet "Rakip ortalaması %0 olarak
     izleniyor." diyordu: hem sayı uydurma hem "izleniyor" yalanı. */
  const rakipOlculdu = typeof current.avgCompetitorScore === 'number';
  if (!previous) {
    return {
      title: 'Bu hafta ne değişti?',
      bullets: [
        `İlk ölçümde görünürlük %${Math.round(current.clientScore)} seviyesinde.`,
        ...(rakipOlculdu ? [`Rakip ortalaması %${Math.round(current.avgCompetitorScore)} olarak izleniyor.`] : []),
        'İkinci haftalık ölçüm geldiğinde yükselen ve düşen sorgular karşılaştırılacak.',
      ],
      scoreDelta: null,
      competitorDelta: null,
    };
  }

  /* ⚠️⚠️ HAFTALIK DELTA CÜMLESİ KIYASLANABİLİRLİK KAPISINDAN GEÇİYOR (08-28).
     Bu özet iki haftanın HAM `metric.score` farkını kuruyordu; ölçüm kapsamı
     (motor seti) ya da sorulan sorgu seti değiştiyse o fark elma-armut ve bu
     depoda ölçülmüş bir olayın (2026-06-17, skor %38'den %20'ye "düştü", sebep
     kotası biten motorun setten çıkmasıydı) aynısını üretir. Kıyaslanabilirlik
     yardımcıları (`comparableScoreSeries`, `detectQuerySetDrift`) yazılmış ve
     test edilmişti ama BU yüzeyde hiç çağrılmıyordu. */
  const kiyaslanabilir = kiyas ? kiyas.comparable !== false : true;
  const scoreDelta = kiyaslanabilir ? roundScore(current.clientScore - previous.clientScore) : null;
  const competitorDelta = (kiyaslanabilir && rakipOlculdu && typeof previous.avgCompetitorScore === 'number')
    ? roundScore(current.avgCompetitorScore - previous.avgCompetitorScore)
    : null;
  /* ⚠️⚠️ `direction:'new'` ARTIK "YÜKSELİŞ" DEĞİL (08-28 ölçümü). Önceki hafta
     HİÇ ÖLÇÜLMEMİŞ bir sorgunun "delta"sı `buildQueryChanges` içinde güncel
     skorunun KENDİSİ oluyor (`previousScore === null ? currentScore : …`), yani
     ilk kez ölçülen bir sorgu doğrudan "+100 puan yükseliş" diye yazılıyordu.
     Ölçüldü: bullets = [… , 'En güçlü yükseliş: "c sorgusu" sorgusu +100 puan.'].
     Yeni sorgular ayrı bir maddede, "ilk ölçüm" diye anılıyor. */
  const rising = queryChanges
    .filter((item) => item.direction === 'up')
    .sort((a, b) => b.delta - a.delta)[0];
  const falling = queryChanges
    .filter((item) => item.direction === 'down')
    .sort((a, b) => a.delta - b.delta)[0];
  const yeniOlculenler = queryChanges.filter((item) => item.direction === 'new');

  const bullets = [
    kiyaslanabilir
      ? `${deltaText(scoreDelta, 'AI görünürlük')} (%${Math.round(previous.clientScore)} -> %${Math.round(current.clientScore)})`
      /* Kıyaslanamazken sayı yine gösteriliyor ama FARK KURULMUYOR: ölçümü
         gizlemek de bir tür yanlış bilgi, "bu iki sayı aynı şeyi ölçmüyor"
         demek dürüst olanı. */
      : `AI görünürlük bu hafta %${Math.round(current.clientScore)}; ${kiyas?.label || 'ölçüm kapsamı değişti'}, geçen haftayla (%${Math.round(previous.clientScore)}) kıyaslanamaz.`,
    /* ⚠️ Rakip satırı yalnız İKİ HAFTANIN DA ÖLÇÜMÜ varsa kuruluyor. Eski yorum
       "yoksa %0 -> %0 yazardı" diyordu ama koruma tam da o durumda GEÇMİYORDU:
       süzgeç `typeof === 'number'` ve rakibi olmayan kiracıda sunucu 0 (sayı!)
       üretiyordu. Kapı `avgCompetitorScore`un null olmasıyla kapandı (yukarıda),
       burası artık gerçekten yazdığını yapıyor. */
    ...(competitorDelta === null
      ? []
      : [`${deltaText(competitorDelta, 'Rakip ortalaması')} (%${Math.round(previous.avgCompetitorScore)} -> %${Math.round(current.avgCompetitorScore)})`]),
  ];

  /* ⚠️ Sorgu-bazlı cümleler de aynı kapıdan geçiyor: motor seti değiştiyse
     per-sorgu oranlar da farklı paydadan geliyor, yani "+30 puan yükseldi"
     cümlesi genel skordaki artefaktın küçük ölçekli hâli. Sorgu seti drifti
     ortak sorguları etkilemez ama motor seti değişimi etkiler; tek kapı
     tutmak, iki ayrı kural yazıp birinin unutulmasından iyi. */
  if (kiyaslanabilir && rising && rising.delta > 0) {
    bullets.push(`En güçlü yükseliş: "${rising.query}" sorgusu +${Math.round(rising.delta)} puan.`);
  }
  if (kiyaslanabilir && falling && falling.delta < 0) {
    bullets.push(`En belirgin düşüş: "${falling.query}" sorgusu ${Math.round(falling.delta)} puan.`);
  }
  if (yeniOlculenler.length) {
    const ornek = yeniOlculenler.slice(0, 2).map((q) => `"${q.query}"`).join(', ');
    bullets.push(`İlk kez ölçülen ${yeniOlculenler.length} sorgu (${ornek}): geçen haftayla kıyaslanmıyor.`);
  }
  if (!kiyaslanabilir) {
    bullets.push(kiyas?.detail
      || 'Ölçüm kapsamı iki tarama arasında değiştiği için haftalık karşılaştırma yapılmadı.');
  } else if (!rising && !falling && !yeniOlculenler.length) {
    bullets.push('Sorgu bazında anlamlı değişim yok.');
  }

  return {
    title: 'Bu hafta ne değişti?',
    bullets,
    scoreDelta,
    competitorDelta,
    /* Yanıtı okuyan yüzeyler (panel/otomasyon) "delta neden null" sorusunu
       metni ayrıştırmadan cevaplayabilsin. */
    scoreComparable: kiyaslanabilir,
    incomparableReason: kiyaslanabilir ? null : (kiyas?.reason || 'measurement_scope_changed'),
  };
}

function firstMetricAfter(metrics, completedAt) {
  const completed = toDate(completedAt);
  if (!completed) return null;
  return metrics
    .filter((metric) => {
      const scannedAt = toDate(metric.scannedAt);
      return scannedAt && scannedAt > completed;
    })
    .sort((a, b) => toDate(a.scannedAt) - toDate(b.scannedAt))[0] || null;
}

export function buildActionScoreObservation(record, metrics) {
  const measurement = {
    method: 'first_complete_scan_after_completion',
    causal: false,
    disclaimer: 'Bu fark, aksiyonun skor değişimine neden olduğunu doğrulamaz.',
  };
  if (!record?.completedAt) {
    return {
      ...measurement,
      status: 'open',
      label: 'Yapıldı işaretlendiğinde mevcut skor karşılaştırma için kaydedilir.',
      beforeScore: null,
      afterScore: null,
      delta: null,
      scannedAt: null,
    };
  }

  const beforeScore = nullableScore(record.completedScore ?? record.createdScore);
  const afterMetric = firstMetricAfter(metrics, record.completedAt);
  if (!afterMetric || beforeScore === null) {
    return {
      ...measurement,
      status: 'pending_next_scan',
      label: 'Tamamlanma sonrası ilk tam tarama bekleniyor.',
      beforeScore,
      afterScore: null,
      delta: null,
      scannedAt: null,
    };
  }

  const afterScore = nullableScore(afterMetric.score);
  const delta = afterScore === null ? null : roundScore(afterScore - beforeScore);
  return {
    ...measurement,
    status: 'measured',
    label: delta === null
      ? 'İlk tam tarama farkı hesaplanamadı.'
      : `Tamamlanma sonrası ilk tam taramada skor farkı ${delta >= 0 ? '+' : ''}${Math.round(delta)} puan.`,
    beforeScore,
    afterScore,
    delta,
    scannedAt: afterMetric.scannedAt,
  };
}

function actionFromRecord(record, metrics) {
  return {
    actionKey: record.actionKey,
    progressId: record.id,
    title: record.title,
    priority: record.priority,
    effort: record.effort,
    expectedImpact: record.expectedImpact || '',
    why: record.why || '',
    how: record.how || '',
    targetQueries: asArray(record.targetQueries),
    suggestedSections: asArray(record.suggestedSections),
    done: Boolean(record.completedAt),
    completedAt: record.completedAt,
    completedScore: nullableScore(record.completedScore),
    scoreObservation: buildActionScoreObservation(record, metrics),
    source: 'progress',
  };
}

/**
 * @param {Map<string,string>} [eskiAnahtarlar] kod -> 08-17 ÖNCESİ metin hash'i.
 *   ⚠️⚠️ NEDEN VAR: anahtar üretimi metinden koda geçince yayındaki
 *      `ActionProgress` satırları eski anahtarla kaldı. Bu harita olmadan
 *      kullanıcının işaretlediği her aksiyon, dağıtımdan sonraki ilk açılışta
 *      "yapılmadı"ya dönerdi. Harita kod->eski anahtar eşlemesini KURALLI
 *      aksiyondan çıkarıyor (metni LLM değiştirmeden önceki hâli), yani eşleme
 *      LLM üretimi devredeyken de doğru kalıyor.
 */
/**
 * Tamamlanan bir aksiyonun kaç TAM TARAMA sonra listeden düşeceği.
 *
 * ⚠️ 1 olamaz: `buildActionScoreObservation` tamamlamadan sonraki İLK taramayı
 *    kullanıyor, yani kullanıcı "yaptığım iş skoru oynattı mı" gözlemini
 *    görmeden aksiyon kaybolurdu.
 */
const TAMAMLANAN_DUSME_TARAMASI = 2;

/** Tamamlama anından SONRA koşmuş tam tarama sayısı. */
function tamamlanmaSonrasiTaramaSayisi(record, metrics) {
  const bitis = toDate(record?.completedAt);
  if (!bitis) return 0;
  return asArray(metrics).filter((metric) => {
    const t = toDate(metric?.scannedAt);
    return t && t.getTime() > bitis.getTime();
  }).length;
}

export function attachActionProgress(coaching, records, metrics, eskiAnahtarlar = new Map()) {
  const recordsByKey = new Map(records.map((record) => [record.actionKey, record]));
  const currentKeys = new Set();
  /* Geçmiş listesinde YİNELENME olmasın diye: bir aksiyonun eski anahtarı da
     "şu an açık" sayılıyor, yoksa aynı iş hem açık hem tamamlanmış görünürdü. */
  const eskiKullanilan = new Set();

  const actions = asArray(coaching?.actions).map((action) => {
    const actionKey = createActionKey(action);
    const eskiAnahtar = action?.code ? eskiAnahtarlar.get(action.code) : null;
    let record = recordsByKey.get(actionKey) || null;
    if (!record && eskiAnahtar && recordsByKey.has(eskiAnahtar)) {
      record = recordsByKey.get(eskiAnahtar);
      eskiKullanilan.add(eskiAnahtar);
    }

    /* ⚠️⚠️ TAMAMLANAN İŞ SONSUZA KADAR LİSTEDE KALMIYOR (08-17). Ölçüm hâlâ
       aynı sinyali verdiği sürece aksiyon tetiklenmeye devam ediyor, yani
       kullanıcı bitirdiği işi her açılışta tekrar görüyordu. İki tam taramadan
       sonra listeden düşüyor ve "Tamamlananlar" geçmişine geçiyor.
       ⚠️ NEDEN 2, 1 DEĞİL: `buildActionScoreObservation` tamamlamadan SONRAKİ
          İLK taramayı kullanıyor. Bir taramada düşürseydik kullanıcı "yaptığım
          iş skoru oynattı mı" gözlemini hiç göremeden aksiyon kaybolurdu.
       ⚠️ Listeden düşen kaydın anahtarı `currentKeys`e GİRMİYOR, bu yüzden
          aşağıdaki `completedActions` süzgeci onu kendiliğinden geçmişe alıyor;
          ayrı bir taşıma koduna gerek yok. */
    if (record?.completedAt
      && tamamlanmaSonrasiTaramaSayisi(record, metrics) >= TAMAMLANAN_DUSME_TARAMASI) {
      return null;
    }

    currentKeys.add(actionKey);
    return {
      ...action,
      actionKey,
      progressId: record?.id || null,
      done: Boolean(record?.completedAt),
      completedAt: record?.completedAt || null,
      completedScore: nullableScore(record?.completedScore),
      scoreObservation: buildActionScoreObservation(record, metrics),
      source: 'current',
    };
  }).filter(Boolean);

  /* ⚠️⚠️ FIRSAT PUANI (09-04). Aksiyonlar artık altı boyutta ölçülüyor
     (`services/insights/firsatPuani.js`): etki · güven · efor · maliyet ·
     tazelik · risk. Ölçülemeyen boyut ORTA DEĞER ALMIYOR, `null` kalıyor ve
     `eksikBoyutlar` panele gidiyor; panel "6 boyuttan 4'ü ölçüldü" diyebilsin.
     ⚠️ Puan LLM'den DEĞİL: metin `actionWriter.js`te, SIRA burada ve
        sayılardan çıkıyor. Sıralamayı modele bırakmak, sıralamanın
        gerekçesini de modelin uydurmasına bırakmak olurdu.
     ⚠️ MALİYET BUGÜN `null`: bu aksiyonların hepsi ELLE yapılıyor, otomatik
        bir iş tetiklemiyorlar. Sıfır yazmak "bedava" demek olurdu; boyut
        geçerli olmadığı için hesaba KATILMIYOR. */
  const olcumGuveni = metrics?.[0]?.selfMentions?.confidence || null;
  const olcumAni = metrics?.[0]?.scannedAt || null;
  const toplamBasarisizSorgu = asArray(coaching?.failingQueries).length;
  for (const action of actions) {
    /* ⚠️⚠️ `otomatik` BAYRAĞINI SUNUCU SÖYLÜYOR, panel TAHMİN ETMİYOR. Hangi
       aksiyonun otomatik karşılığı olduğu `services/insights/firsatKopru.js`
       eşleme haritasında ve panelin o haritayı bilmesi gerekmiyor; bilseydi
       harita değiştiğinde panel bayatlar ve olmayan bir işe "Başlat" düğmesi
       çizerdi. */
    action.otomatik = otomatiklestirilebilir(action.code);
    action.puan = firsatPuanla({
      aksiyon: action,
      toplamBasarisizSorgu,
      olcumGuveni,
      olcumAni,
      maliyetMikroUsd: null,
      disIslem: false,
      onayGerekir: false,
    });
  }

  /* ⚠️⚠️ SIRALAMA SUNUCUDA (08-17). Sırayı artık model belirliyor ve model
     neyin YAPILDIĞINI bilmiyor, yani tamamlanmış bir işi başa koyabilir.
     Genel Bakış kartı panelde ayrıca sıralıyordu ama Görev Listesi
     (`#visTasks`) sıralamıyor: orada bitmiş iş listenin başında görünürdü.
     Tek yerden garanti: yapılmayanlar önce, sonra PUAN, sonra öncelik.
     ⚠️ "YAPILMAYANLAR ÖNCE" KURALI PUANDAN ÜSTTE ve öyle kalmalı: bitmiş bir
        işi yüksek puanı yüzünden başa koymak, kullanıcıya yaptığı işi tekrar
        önermek olurdu. */
  const oncelikSirasi = { high: 0, medium: 1, low: 2 };
  const yapilmamislar = firsatlariSirala(actions.filter((a) => !a.done));
  const yapilanlar = firsatlariSirala(actions.filter((a) => a.done));
  actions.length = 0;
  actions.push(...yapilmamislar, ...yapilanlar);
  /* Puanı olmayanlar arasında eski kural (öncelik) hâlâ geçerli: `firsatlariSirala`
     puansızları sona koyuyor ama kendi aralarında sıralamıyor. */
  actions.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0)
    || (Number.isFinite(b?.puan?.skor) ? b.puan.skor : -1) - (Number.isFinite(a?.puan?.skor) ? a.puan.skor : -1)
    || (oncelikSirasi[a.priority] ?? 1) - (oncelikSirasi[b.priority] ?? 1));

  const completedActions = records
    .filter((record) => record.completedAt
      && !currentKeys.has(record.actionKey)
      && !eskiKullanilan.has(record.actionKey))
    .map((record) => actionFromRecord(record, metrics))
    .slice(0, 8);

  const allTracked = [...actions, ...completedActions];
  const completed = allTracked.filter((action) => action.done).length;
  const observed = allTracked.filter((action) => action.scoreObservation?.status === 'measured').length;

  return {
    ...coaching,
    actions,
    completedActions,
    actionSummary: {
      total: allTracked.length,
      open: allTracked.length - completed,
      completed,
      observed,
      pendingNextScan: allTracked.filter((action) => action.scoreObservation?.status === 'pending_next_scan').length,
    },
  };
}

function buildVisibilityTimeline(metrics, benchmarks, comparisons, fallbackCompetitorScore) {
  const sortedMetrics = metrics
    .filter((metric) => toDate(metric.scannedAt))
    .sort((a, b) => toDate(a.scannedAt) - toDate(b.scannedAt));

  const competitorPoints = [
    ...benchmarks.map((item) => ({ at: toDate(item.createdAt), score: roundScore(item.avgCompetitorScore) })),
    ...comparisons.map((item) => ({ at: toDate(item.scannedAt), score: roundScore(item.competitorAverage) })),
  ]
    .filter((point) => point.at && typeof point.score === 'number')
    .sort((a, b) => a.at - b.at);

  const byWeek = new Map();
  for (const metric of sortedMetrics) {
    const weekStart = weekStartIso(metric.scannedAt);
    if (!weekStart) continue;
    byWeek.set(weekStart, metric);
  }

  const haftaKayitlari = [...byWeek.entries()]
    .sort((a, b) => new Date(a[0]) - new Date(b[0]))
    .slice(-TIMELINE_POINT_LIMIT);

  const weeks = haftaKayitlari
    .map(([weekStart, metric]) => {
      const clientScore = roundScore(metric.score);
      /* ⚠️ `nullableScore`, `roundScore` DEĞİL: `roundScore(null)` 0 döndürüyor ve
         rakip ölçümü koşmayan pakette grafikte %0'lık bir rakip çizgisi + pozitif
         `clientGap` çiziyordu (üstteki alan null'a çevrilse bile). Ölçülmemişi
         null taşımak zorundayız; panel `typeof === 'number'` süzüyor. */
      const avgCompetitorScore = nullableScore(scoreAt(competitorPoints, metric.scannedAt, fallbackCompetitorScore));
      return {
        weekStart,
        label: weekLabel(weekStart),
        scannedAt: metric.scannedAt,
        clientScore,
        avgCompetitorScore,
        clientGap: avgCompetitorScore === null ? null : roundScore(clientScore - avgCompetitorScore),
      };
    });

  /* ⚠️⚠️ HAFTALARI ÇİZMEDEN ÖNCE KIYASLANABİLİRLİK (08-28). `comparableScoreSeries`
     ve `detectQuerySetDrift` (services/citation/measurement.js) bu yüzeyde hiç
     çağrılmıyordu; müşteriye giden haftalık seri ham `metric.score` kıyaslıyordu.
     ⚠️ `isCompleteMetric` bu açığı KAPATMIYOR: motor seti YAPILANDIRMA düzeyinde
        daralırsa (anahtar döndü, `CITATION_ENGINES` değişti) düşen motor
        `enabledEngines`e hiç girmez, yani kapsam iki taramada da "tam" görünür
        ve fark yine elma-armut olur. Kapsamı sadece kaydın kendi motor
        kırılımı (`compareCommonEngines`) görebiliyor.
     ⚠️ Haftalık cümle SON İKİ HAFTAYA bakıyor, `comparableScoreSeries` ise tüm
        seriye: ikisi farklı sorular, ikisi de yanıtta taşınıyor. */
  const kronoMetrikler = haftaKayitlari.map(([, metric]) => metric);
  const yeniDenEskiye = [...kronoMetrikler].reverse();
  const comparableScore = comparableScoreSeries(yeniDenEskiye);
  const querySetDrift = yeniDenEskiye.length > 1
    ? detectQuerySetDrift(yeniDenEskiye, [...metricQuerySet(yeniDenEskiye[0])])
    : null;
  const sonIki = kronoMetrikler.slice(-2);
  const haftalikKapsam = sonIki.length === 2 ? compareCommonEngines(sonIki[0], sonIki[1]) : null;
  const motorSetiDegisti = Boolean(haftalikKapsam?.engineSetChanged);
  const sorguSetiDegisti = Boolean(querySetDrift?.seriesChanged);
  /* ⚠️⚠️ ÜÇÜNCÜ EKSEN: ALGILAYICI SÜRÜMÜ (2026-08-28 gerileme bulgusu).
     `ALGILAYICI_SURUMU` aynı gün v1'den v2'ye çıktı (marka algılamadaki sahte
     pozitif düzeltildi) ve bu sınır TERS YÖNDE ısırıyordu: v1 ile ölçülmüş bir
     haftayı v2 ile ölçülmüş haftayla kıyaslamak sahte DÜŞÜŞ üretiyor, çünkü
     `mentioned` alanı değişti, sitede hiçbir şey değişmedi.
     Sürümü okuyan tek yer operatör teşhis ekranıydı; müşteriye giden hiçbir
     kıyas onu görmüyordu. Motor seti ve sorgu setiyle AYNI kapıya bağlandı,
     çünkü sonuç aynı: iki sayı aynı şeyi ölçmüyor. */
  const algilayiciKiyas = sonIki.length === 2
    ? algilayiciAyni(sonIki[0]?.protokol, sonIki[1]?.protokol)
    : { ayni: true, sebep: null };
  const algilayiciDegisti = sonIki.length === 2 && !algilayiciKiyas.ayni;

  /* ⚠️ SEBEP SIRASI ÖNEMLİ: bir kıyas birden çok eksende bozulabiliyor ama
     kullanıcıya TEK bir sebep gösteriliyor. Sıra "en somut olan önce": motor
     seti (hangi motorun düştüğünü adıyla söyleyebiliyoruz), sonra sorgu seti,
     sonra algılayıcı (en soyutu, çünkü kullanıcının yaptığı bir şey değil). */
  const kiyas = sonIki.length === 2
    ? {
      comparable: !(motorSetiDegisti || sorguSetiDegisti || algilayiciDegisti),
      reason: motorSetiDegisti
        ? 'engine_set_changed'
        : sorguSetiDegisti ? 'query_set_changed' : (algilayiciDegisti ? 'detector_changed' : null),
      label: motorSetiDegisti
        ? 'ölçüm yapılan motor seti değişti'
        : sorguSetiDegisti ? 'sorulan sorgu seti değişti' : 'ölçüm yöntemi güncellendi',
      detail: motorSetiDegisti
        ? `Ölçüm kapsamı değişti${haftalikKapsam.dropped.length ? ` (düşen motor: ${haftalikKapsam.dropped.map((d) => d.label).join(', ')})` : ''}${haftalikKapsam.added?.length ? ` (eklenen motor: ${haftalikKapsam.added.map((d) => d.label).join(', ')})` : ''}; `
          + `iki haftanın havuz yüzdesi aynı şeyi ölçmüyor.${haftalikKapsam.comparable ? ` Ortak motorlarda ${haftalikKapsam.baselineScore} -> ${haftalikKapsam.currentScore}.` : ''}`
        : sorguSetiDegisti
          ? 'Sorulan sorgu seti iki tarama arasında değişti; haftalık skor farkı aynı sorulara verilen cevapları özetlemiyor.'
          : `Marka algılama yöntemi iki tarama arasında güncellendi (${algilayiciKiyas.sebep}); `
            + 'iki haftanın skoru aynı yöntemle hesaplanmadı, aradaki fark sitenizdeki bir değişimi göstermiyor.',
    }
    : null;

  const queryChanges = buildQueryChanges(metrics);
  return {
    weeks,
    queryChanges,
    weeklySummary: buildWeeklySummary(weeks, queryChanges, kiyas),
    /* Kıyaslanabilirlik yanıtın kendisinde de taşınıyor: panel ve otomasyon
       "bu delta güvenilir mi" sorusunu metni okumadan cevaplayabilsin. */
    scoreComparable: kiyas ? kiyas.comparable : null,
    incomparableReason: kiyas && !kiyas.comparable ? kiyas.reason : null,
    engineSetChanged: motorSetiDegisti,
    comparableScore,
    querySetDrift,
  };
}

export async function getInsights(req, res) {
  const { tenantId } = req.params;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { assets: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  /* AI ölçümü bu pakette var mı? Kilitliyse AŞAĞIDAKİ TÜM AI TÜREVLERİ boş
     kaynaktan hesaplanıyor (ayrı bir "kilitli" kod yolu yazmak yerine): metrik
     dizisi boşalınca headline/coaching/timeline/engines zaten var olan DÜRÜST
     "ölçüm yok" dallarına düşüyor. */
  const aiKilit = await aiOlcumKilidi(tenant);
  const aiKilitli = aiKilit.kilitli;

  const [metricsRaw, competitors, benchmarkRaw, comparisonRaw, actionRecords, contentDrafts, gscConnection] = await Promise.all([
    prisma.citationMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
    prisma.competitor.findMany({ where: { tenantId } }),
    prisma.benchmarkingResult.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
    prisma.comparisonMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
    prisma.actionProgress.findMany({
      where: { tenantId },
      orderBy: { updatedAt: 'desc' },
      take: ACTION_PROGRESS_LIMIT,
    }),
    listTenantContentDrafts(tenantId),
    // GSC bağlı değilse/yapılandırılmamışsa null → CTR fırsat radarı sessiz kalır.
    prisma.gscConnection.findUnique({ where: { tenantId } }).catch(() => null),
  ]);

  /* Kilitliyken AI kaynakları BOŞ: eski ölçümü (paket değişmeden önce yazılmış
     CitationMetric satırları) göstermek, satılmayan ürünü satılıyor gibi
     göstermek olurdu. Satırlar SİLİNMİYOR, yalnız bu yanıtta okunmuyor. */
  const metrics = aiKilitli ? [] : metricsRaw;
  /* Rakiplerin ATIF skoru bu pakette ölçülüyor mu (08-14, "seo'da çağrıyı
     azaltsak"). Limit yoksa (pilot/ADMIN tenant) ÖLÇÜLÜYOR sayılır. */
  const rakipAiOlculdu = aiKilit.limits ? aiKilit.limits.rakipAiOlcumu === true : true;
  /* ⚠️⚠️ RAKİP KIYASI İÇİN TEK KAPI (08-15 kapanış denetimi). "Rakiple kıyas
     ölçüldü mü" sorusunun cevabı İKİ ayrı sebeple HAYIR olabiliyor:
       · `aiKilitli`        → pakette AI ölçümü hiç yok
       · `!rakipAiOlculdu`  → kendi ölçümü var, RAKİP ölçümü yok (SEO paketi)
     İkisinin sonucu AYNI olmak zorunda ve ayrı ayrı yazıldığı için ikincisi
     `avgCompetitorScore`ta ATLANMIŞTI: `competitors[].score` doğru şekilde null
     giderken ortalama 0, `clientGap` +42 gidiyordu. Yani hiç koşmamış bir ölçüm
     (kapı: services/queue/processors/citationScannerProcessor.js, rakip satırları
     PENDING kalıyor) panelde sayı olarak sunuluyordu, üstelik ayda 10.000 TL
     ödeyen müşteriye "rakiplerinin 42 puan öndesin" diye. */
  const rakipKiyasiOlculdu = !aiKilitli && rakipAiOlculdu;
  /* Zaman çizgisinin rakip serisi de aynı kapıdan geçiyor: `BenchmarkingResult`/
     `ComparisonMetric` satırları rakip AI ölçümünün ÜRÜNÜ. Ölçüm koşmuyorken
     eski satırları taşımak, `scoreAt` son noktayı bugüne kadar taşıdığı için
     donmuş bir rakip çizgisi çizerdi (aynı sınıf, başka yüzey). */
  const benchmarkHistory = rakipKiyasiOlculdu ? benchmarkRaw : [];
  const comparisonHistory = rakipKiyasiOlculdu ? comparisonRaw : [];

  const latestAttempt = metrics[0] || null;
  const measurement = summarizeMetricCoverage(latestAttempt);
  const completeMetrics = metrics.filter(isCompleteMetric);
  /* ⚠️⚠️ SKOR EN SON ÖLÇÜMDEN, "EN SON TAM ÖLÇÜM"DEN DEĞİL (2026-10-05 ürün
     kararı, kullanıcı): "ne olursa olsun bir motor eksikse skor verilmeli".
     Eskiden burada `completeMetrics[0]` vardı ve bir motor kotaya takıldığında
     kullanıcı ÖNCEKİ taramanın skorunu görüyordu; hiç tam tarama olmamışsa
     skor `null` kalıyor ve ekranda rakam yerine boşluk duruyordu. Yani yeni
     yapılan ölçüm ekranda hiç görünmüyordu.
     ⚠️ Panel tarafı 10-04'te zaten bu karara geçmişti (`dashboardController`
        `sonOlcumOzeti` ile en son taramayı veriyor); insights ucu geride
        kalmıştı ve Genel Bakış halkası ile AI Görünürlük ekranı hâlâ eski
        skoru okuyordu. İki uç iki ayrı sayı söylüyordu.
     ⚠️⚠️ KIYASLANABİLİRLİK AYRI ALANDA DURUYOR, karıştırılmadı: `comparableDelta`
        ve alarm serisi hâlâ YALNIZ tam kapsamlı ölçümlerden (`comparableScoreSeries`),
        çünkü 2026-06-17'de motor eksilince skor "düştü" sanılmıştı ve düşüş
        sahteydi. Değişen şey SKORUN GÖSTERİLMESİ; neyin neyle kıyaslandığı
        değil. */
  const latestMetric = metrics[0] || null;
  const clientScore = latestMetric?.score ?? null;
  const trustSignalScore = calculateTrustSignalScore(tenant);
  const scanned = competitors.filter(
    (c) => c.status === 'SCANNED' && typeof c.baselineScore === 'number'
  );
  /* ⚠️ Ölçüm koşmuyorken 0 DEĞİL null: "%0 rakip ortalaması" ölçülmüş bir sonuç
     gibi okunuyor. Ölçülmemiş ile ölçülüp 0 çıkmış ayrı şeyler (panelin
     `olculduMu` süzgeci de tipe bakıyor).
     ⚠️ `scanned.length ? … : 0` DALI DURUYOR: ölçüm KOŞAN pakette rakip
        tanımlanmamışsa 0 doğru cevap (ölçülecek rakip yok, kıyas sıfır). */
  /* ⚠️⚠️ `scanned.length ? … : 0` DALI KALDIRILDI (08-28 ölçümü). Eski yorum
     "ölçüm KOŞAN pakette rakip tanımlanmamışsa 0 doğru cevap" diyordu; ölçülerek
     yanlış çıktı. BOŞ KÜMENİN ORTALAMASI SIFIR DEĞİL, TANIMSIZDIR: hiç rakip
     tanımlamamış kiracıda yanıt kendi içinde çelişiyordu, `headline` "Henüz
     taranmış rakip yok." derken `clientGap` 66 diyordu. Aynı sayı haftalık
     e-postaya ("rakip ort. %0") ve giriş gerektirmeyen public rapora taşınıyor,
     üstelik YENİ KAYDOLAN HER HESABIN varsayılan durumu bu.
     ⚠️ Ölçülüp 0 çıkmış rakiple karıştırılmıyor: o durumda `scanned` DOLU ve
        ortalama gerçekten hesaplanıyor. */
  const avgCompetitorScore = (!rakipKiyasiOlculdu || !scanned.length)
    ? null
    : Math.round((scanned.reduce((a, c) => a + c.baselineScore, 0) / scanned.length) * 100) / 100;
  const clientGap = (clientScore === null || avgCompetitorScore === null)
    ? null
    : Math.round((clientScore - avgCompetitorScore) * 100) / 100;

  /* ⚠️⚠️ ZAMAN ÇİZGİSİ DE TÜM ÖLÇÜMLERDEN (aynı karar). `completeMetrics`
     kalsaydı skor ile grafik BİRBİRİNİ YALANLARDI: üstte en son taramanın
     rakamı, altta o taramayı hiç içermeyen bir çizgi; son üç tarama da
     eksik kapsamlıysa grafik "ilk tarama bekleniyor" derken skor bir sayı
     gösterirdi.
     ⚠️ Bunun bedeli kabul edildi: eksik kapsamlı bir hafta çizgide düşüş gibi
        görünebilir ve artık panelde bunu açıklayan bir not YOK (10-04 kararı).
        Kıyaslanabilirlik, kıyas iddiası taşıyan alanlarda korunuyor. */
  const timeline = buildVisibilityTimeline(
    metrics,
    benchmarkHistory,
    comparisonHistory,
    /* ⚠️ Yedek skor NULL OLABİLİR ve öyle kalmalı: haftalık noktaların rakip
       değeri buradan türüyor, 0'a çevirirsek üstteki alanı düzeltip aynı yalanı
       grafikte bırakmış oluruz (panel `timeline.weeks[].clientGap` okuyor). */
    avgCompetitorScore
  );

  const topRival = rakipKiyasiOlculdu
    ? scanned.slice().sort((a, b) => b.baselineScore - a.baselineScore)[0]
    /* ⚠️ Ölçüm yokken rakip ADI da anılmıyor: paket düşürülmüş bir tenant'ta eski
       SCANNED satırlar duruyor ve başlık "rakip %70'inde anılıyor" derken aynı
       yanıt `competitors[].score:null` gönderiyordu (kendi içinde çelişen ekran). */
    : null;
  /* ⚠️ Kilitli dal EN BAŞTA: aksi hâlde "Henüz tam kapsamlı bir AI görünürlük
     taraması tamamlanmadı." cümlesine düşerdi ve o cümle YALAN olurdu (tarama
     tamamlanmadı değil, bu pakette hiç yapılmayacak). */
  const headline = aiKilitli
    ? `${aiKilit.packageName || 'Bu paket'} AI görünürlük ölçümü içermiyor; bu ekranda SEO ölçümleri (teknik tarama, SERP sırası, rakip SEO) gösteriliyor.`
    : !measurement.complete && latestAttempt
      /* ⚠️ ETİKET, KİMLİK DEĞİL. Burada `failedEngines` HAM kimlik dizisi
         (`aiOverview`, `ai_mode`) ve doğrudan cümleye basılıyordu; müşteri
         "aiOverview ölçülemedi" okuyordu. Görünür jargon yasak ve aynı
         dönüşüm tarama şeridinde zaten yapılıyor (`getScanStatus`). */
      ? `Son tarama eksik kapsamlıydı; ${measurement.failedEngines.map(motorEtiketi).join(', ')} ölçülemedi. Genel görünürlük skoru yayınlanmadı.`
      : topRival && clientScore !== null
        ? `Markanız AI yanıtlarının %${clientScore}'inde anılıyor; ${topRival.name} ise %${topRival.baselineScore}'inde.`
        : clientScore !== null
          /* ⚠️ "Henüz taranmış rakip yok" cümlesi rakip ölçümü KOŞMAYAN pakette
             yalan: bekleyen bir tarama varmış gibi okunuyor, oysa hiç olmayacak. */
          ? (rakipKiyasiOlculdu
            ? `Markanız AI yanıtlarının %${clientScore}'inde anılıyor. Henüz taranmış rakip yok.`
            : `Markanız AI yanıtlarının %${clientScore}'inde anılıyor. Rakiplerin AI görünürlüğü bu pakette ölçülmüyor; rakip karşılaştırması SEO ekranlarında.`)
          : 'Henüz tam kapsamlı bir AI görünürlük taraması tamamlanmadı.';

  // ── Gemini Türkçe öneri (grounding kapalı; hata -> şablon). ÖNBELLEKLİ + ZAMAN SINIRLI.
  //
  // ⚠️ ÖLÇÜLDÜ (2026-08-01, canlı panel): bu uç 9.613 ms sürüyordu; panelin diğer 16 ucu
  // 115-323 ms. Sebebi tam olarak burasıydı — her panel açılışında CANLI ve ÖNBELLEKSİZ bir
  // LLM üretimi. Panel iskeleti bu yanıt gelmeden kalkmadığı için kullanıcı ~10 saniye gri
  // kutulara bakıyordu ("hâlâ boşluklar var"). Dahası runQuery'de 30 sn axios timeout'u VE
  // yeniden deneme var → kota/429 gününde bekleme 35 sn'yi aşabilirdi. Her açılış ayrıca
  // bir Gemini çağrısı = gereksiz maliyet.
  //
  // Üç şey bu değişikliği güvenli kılıyor:
  //   1. Şablon yedeği ZATEN vardı (hemen aşağıda) — LLM metni bir SÜS, veri değil.
  //      Yani gecikmede kaybedilen tek şey üslup; sayı ve tavsiye yine doğru.
  //   2. Anahtar prompt'un kendisinden türetiliyor → skor/rakip/sektör değişince
  //      kendiliğinden ıskalar. Bayat metin gösterme riski yok.
  //   3. Zaman aşımında çağrı İPTAL EDİLMEZ: arka planda tamamlanıp önbelleğe yazar.
  //      Yani bu kullanıcı şablonu görür, BİR SONRAKİ açılış LLM metnini bulur.
  //
  // Önbellek süreç-içidir (gerekçe: RECOMMENDATION_TTL_MS bloğu). GEMINI_API_KEY yoksa
  // runQuery hemen fırlatır → catch → '' → şablon; yani anahtarsız ortamda bekleme olmaz.
  let recommendation = '';
  if (clientScore !== null) {
    const prompt = [
      'Bir GEO (yapay zeka görünürlüğü) danışmanısın. Aşağıdaki durumu 2-3 cümlede Türkçe özetle ve SOMUT bir öneri ver.',
      /* ⚠️ null'u prompt'a BASMA: eski satır "rakip ortalaması %null" yazıyordu ve
         model o boşluğu kendi uydurduğu bir kıyasla doldurabilirdi. Anahtar
         prompt'tan türediği için iki dal ayrı önbellek satırına düşüyor, yani
         paket değişince bayat metin gelmiyor. */
      avgCompetitorScore === null
        ? `Müşteri AI yanıtlarında %${clientScore} anılıyor. Rakip ortalaması BU PAKETTE ÖLÇÜLMÜYOR: rakiple kıyas cümlesi kurma, sayı uydurma.`
        : `Müşteri AI yanıtlarında %${clientScore} anılıyor; rakip ortalaması %${avgCompetitorScore}.`,
      `Sektör: ${tenant.businessType}. Öneri schema.org verisi, llms.txt ve içerik güçlendirmeye odaklansın.`,
    ].join(' ');
    const cacheKey = `${tenantId}:${createHash('sha1').update(prompt).digest('hex').slice(0, 16)}`;
    recommendation = await resolveRecommendation(prompt, cacheKey);
  }
  if (!recommendation) {
    /* ⚠️ Kilitli dal önce: "taramayı yeniden çalıştırın" tavsiyesi bu pakette
       yapılamayacak bir şeyi öneriyordu (uç 403 veriyor). */
    recommendation = aiKilitli
      ? 'Bu pakette AI motorlarındaki alıntılanma ölçülmüyor. Teknik SEO taraması, SERP sırası ve rakip SEO karşılaştırması ekranlarını kullanın; AI ölçümü için SEO + AI SEO Paketi paketine geçiş gerekir.'
      : clientScore === null
      ? 'Aktif AI motorlarının tamamı ölçülemedi. Sistem eksik sonucu yüzde olarak yayınlamadı; taramayı yeniden çalıştırın.'
      /* ⚠️ RAKİP KIYASI YOKKEN KIYAS CÜMLESİ KURMA. `clientGap` null olduğu için
         `null < 0` false döner ve şablon "rakip ortalamasının üzerindesiniz"
         cümlesine düşerdi: hiç yapılmamış bir ölçümden çıkarılmış bir iddia. */
      : avgCompetitorScore === null
      ? `Rakiplerin AI motorlarındaki görünürlüğü bu pakette ölçülmüyor, o yüzden kıyas sayısı yok. ${tenant.businessType} için schema.org verilerinizi ve llms.txt içeriğinizi güncel tutun; rakip karşılaştırmasını SEO ekranlarından (rakip SEO, SERP sırası) okuyun.`
      : clientGap < 0
      ? `Rakipleriniz AI motorlarında daha baskın. ${tenant.businessType} için schema.org verilerinizi ve llms.txt içeriğinizi güçlendirmeniz alıntılanma oranınızı artıracaktır.`
      : 'AI görünürlüğünüz rakip ortalamasının üzerinde. Mevcut schema/llms.txt avantajınızı koruyun ve içerik tazeliğini sürdürün.';
  }

  const kuralliKocluk = buildCitationCoaching({
    tenant,
    metric: latestMetric,
    competitors: scanned,
    clientScore: clientScore ?? 0,
    /* ⚠️ BURASI ESKİDEN `?? 0` İDİ ve gerekçesi "içeride aritmetiğe giriyor"
       diyordu; ÖLÇÜLDÜ (08-15, coaching.js taraması): tek kullanım yeri
       `low_visibility` gerekçesinin METNİ, aritmetik yok. `?? 0` yüzünden o metin
       rakip ölçümü koşmayan pakette "rakip ortalaması %0" yazıyordu, yani üstteki
       alanı null'a çevirip aynı uydurma sayıyı koçluk metninde bırakıyorduk.
       Artık null geçiyor ve coaching o cümleyi kurmuyor.
       ⚠️ `clientScore` hâlâ `?? 0`: o gerçekten aritmetiğe giriyor (eşik
          karşılaştırması) ve kilitliyken metrik zaten boş. */
    avgCompetitorScore,
    clientGap,
    gscSearchPerformance: gscConnection?.lastResult?.searchPerformance || null,
  });

  /* ══════ Aksiyon metinlerini LLM ile DİNAMİKLEŞTİR (08-17) ══════
     Kurallı katman hangi aksiyonların UYGUN olduğunu belirledi; model bunlar
     arasından seçip sıralıyor ve metni sektöre göre yazıyor. Ayrıntılı gerekçe
     ve üç kapı `services/insights/actionWriter.js` başında.

     ⚠️⚠️ ÖNBELLEK OLGUDAN TÜRÜYOR, İSTEKTEN DEĞİL. Bu uç her panel açılışında
        koşuyor; anahtarı istek başına üretseydik her açılış bir ücretli LLM
        çağrısı olurdu. `olguOzeti` yalnız ölçüm değişince değişiyor, yani
        pratikte kiracı başına TARAMA BAŞINA bir çağrı.
     ⚠️ Hata yutulmuyor ama YÜKSELTİLMİYOR de: `dinamikAksiyonlar` başarısızlıkta
        `null` dönüp sebebi logluyor, biz kurallı listede kalıyoruz. Panelin en
        görünür kartı bir sağlayıcı kesintisinde boşalmamalı. */
  /* Tamamlanan aksiyonların KODLARI modele veriliyor: bitmiş bir işi tekrar
     başa koymasın. Kod, anahtarından geri çözülüyor (`ActionProgress`te kod
     kolonu yok; anahtar zaten kodun hash'i, bu yüzden eşleme kuralli listeden
     kuruluyor). */
  const kodHashleri = new Map(
    asArray(kuralliKocluk.actions)
      .filter((a) => a && a.code)
      .map((a) => [createActionKey(a), a.code]),
  );
  const tamamlanan = actionRecords
    .filter((r) => r.completedAt && kodHashleri.has(r.actionKey))
    .map((r) => kodHashleri.get(r.actionKey));

  const olgular = olgulariTopla({
    tenant,
    coaching: kuralliKocluk,
    clientScore,
    avgCompetitorScore,
    aiKilitli,
    tamamlanan,
  });
  const uretilen = await resolveDinamikAksiyonlar(olgular, `${tenantId}:${olguOzeti(olgular)}`);
  const aksiyonlar = uretilen && uretilen.length ? uretilen : kuralliKocluk.actions;

  /* Eski anahtarlar KURALLI metinden çıkarılıyor: LLM metni değiştirse bile
     kullanıcının yayındaki "yapıldı" işareti bulunabilsin (bkz. createActionKey). */
  const eskiAnahtarlar = new Map(
    asArray(kuralliKocluk.actions)
      .filter((a) => a && a.code)
      .map((a) => [a.code, eskiAksiyonAnahtari(a)]),
  );

  /* ⚠️ BURASI TAM ÖLÇÜMDE KALIYOR, BİLEREK: "Doğrulandı" rozeti bir KIYAS
     iddiası (aksiyondan önce/sonra). Eksik kapsamlı bir ölçümle doğrulanan
     artış, motor seti değiştiği için gerçek olmayabilir; skoru göstermekle
     artışı doğrulamak aynı şey değil. */
  const coaching = attachActionProgress(
    { ...kuralliKocluk, actions: aksiyonlar },
    actionRecords,
    completeMetrics,
    eskiAnahtarlar,
  );

  // Ağırlıklı görünürlük: kullanıcı sorgu ağırlığı verdiyse okuma-anında türetilir.
  // Stored skor (clientScore) HAM/eşit-ağırlıklı kalır; ağırlık yoksa ikisi eşittir.
  const weightedScore = weightedVisibility(latestMetric, tenant.queryWeights);
  const weightsCustomized = hasCustomWeights(tenant.queryWeights);

  res.status(200).json({
    error: false,
    tenant: { id: tenant.id, name: tenant.name, businessType: tenant.businessType },
    clientScore,
    weightedScore,
    weightsCustomized,
    trustSignalScore,
    performanceScoreConfig: {
      weights: AI_PERFORMANCE_WEIGHTS,
      requiresCompleteVisibilityScan: true,
      requiresLiveReadinessAudit: true,
    },
    /* ⚠️⚠️ PANEL SÖZLEŞMESİ (08-15'te DEĞİŞTİ): rakip ATIF ölçümü koşmuyorsa bu
       iki alan `null`, `0`/pozitif sayı DEĞİL. Tetikleyen iki hâl:
       `aiVisibilityLocked:true` ya da `measurementScope.competitorAiMeasured:false`.
       Aynı kural `timeline.weeks[].avgCompetitorScore` ve `…clientGap` için de
       geçerli; panel üçünü de `typeof === 'number'` ile süzmeli. */
    avgCompetitorScore,
    clientGap,
    measurement,
    /* ⚠️⚠️ RAKİP ATIF ÖLÇÜMÜ KAPALIYKEN DE SATIRLAR GELİYOR, `score:null` ile.
       İki hâl var ve ikisi de aynı sonucu vermeli:
         · `aiVisibilityLocked` (ölçüm hiç yok, bugün hiçbir pakette değil)
         · `measurementScope.competitorAiMeasured:false` (SEO paketi: kendi ölçümü
           var, RAKİP ölçümü yok, ölçüldü: rakip başına 40 sağlayıcı çağrısı)
       Boş dizi döndürmek satılan özelliği (3 rakip takibi) ekrandan silerdi ve
       panel "rakip yok" derdi; oysa rakipler VAR, ATIF skorları yok. Panel bu
       satırları SEO karşılaştırma skorlarıyla (`…/competitor-seo`) dolduruyor ve
       AI sütununa "bu pakette ölçülmüyor" yazıyor. */
    competitors: rakipKiyasiOlculdu
      ? scanned.map((c) => ({ name: c.name, url: c.url, score: c.baselineScore }))
      : competitors.map((c) => ({ name: c.name, url: c.url, score: null })),
    /* ⚠️⚠️ PANEL SÖZLEŞMESİ: true ise clientScore/weightedScore/avgCompetitorScore/
       clientGap/engines/timeline/confidence/competitors[].score alanlarına GÜVENME
       (hepsi null ya da boş). Gerekçe + alan şekli `aiOlcumKilidi` başlığında. */
    aiVisibilityLocked: aiKilitli,
    aiVisibilityLock: aiKilit.lock,
    /* ⚠️⚠️ PANEL SÖZLEŞMESİ, ÖLÇÜMÜN DERİNLİĞİ (08-14, "seo'da çağrıyı azaltsak"):
         { runsPerQuery, planRunsPerQuery, narrowedByPlan, competitorAiMeasured,
           engineCap, enginesNarrowedByPlan, measuredEngines }
       `narrowedByPlan:true` → skor DAHA GÜRÜLTÜLÜ (ölçüldü: tekrar 3 → 2'de
       Wilson %95 bandı %50 civarında 18 → 21 puana genişliyor). Panel bunu
       SÖYLEMELİ; daraltılmış ölçümü tam ölçüm gibi göstermek bu depoda dört kez
       çıkan sınıfın beşincisi olurdu. Bant zaten `confidence` alanında.
       `competitorAiMeasured:false` → rakiplerin ATIF skoru ölçülmüyor (rakip
       satırları geliyor, `score:null`); kıyas `…/competitor-seo` ucunda.
       ⚠️ Ölçüm yoksa `runsPerQuery` null: kilitli/ölçümsüz hâlde uydurma sayı
          yazmıyoruz.
       ⚠️⚠️ `competitorAiMeasured:false` iken KIYAS TÜREVLERİNİN TAMAMI null:
          `avgCompetitorScore`, `clientGap`, `timeline.weeks[].avgCompetitorScore`,
          `timeline.weeks[].clientGap`, `competitors[].score`. 08-15 öncesi ilk
          ikisi 0/pozitif sayı gidiyordu ve panel bunu "42 puan öndesin" diye
          yazıyordu (hiç koşmamış ölçüm). Panel bu alanların birine sayı gelirse
          gerçekten ölçülmüştür. */
    measurementScope: {
      runsPerQuery: latestMetric?.selfMentions?.coverage?.runsPerQuery ?? null,
      planRunsPerQuery: aiKilit.limits?.taramaTekrari ?? null,
      narrowedByPlan: Boolean(
        latestMetric?.selfMentions?.coverage?.narrowedByPlan
        || (aiKilit.limits && Number(aiKilit.limits.taramaTekrari) > 0 && Number(aiKilit.limits.taramaTekrari) < 3),
      ),
      competitorAiMeasured: rakipAiOlculdu,
      /* ⚠️⚠️ MOTOR SETİ DARALTMASI, `narrowedByPlan`DAN AYRI ALAN (09-03).
         O bayrak TEKRAR sayısının, bu ise MOTOR SETİNİN daraltıldığını
         söylüyor; ikisi farklı şeyler ve tek bayrakta birleştirilirse panel
         hangisinin olduğunu söyleyemez.
         ⚠️ Panel bunu SÖYLEMEK ZORUNDA: paket başına motor tavanı, müşterinin
            skorunu paket değiştirdiğinde de değiştiriyor ve bu gerçek bir
            görünürlük değişimi DEĞİL (depoda ölçülmüş tuzak, 2026-06-17).
            Sessiz daraltma, bu depoda dört kez çıkan "eksik ölçümü tam ölçüm
            gibi sunma" sınıfının bir örneği olurdu.
         ⚠️ Kayıttan okunuyor, paket limitinden DEĞİL: eski taramalar bu alanı
            taşımıyor ve o taramalar gerçekten 8 motorla alınmıştı; limitten
            türetmek onları geriye dönük "daraltılmış" gösterirdi. */
      engineCap: latestMetric?.selfMentions?.coverage?.motorTavani ?? null,
      enginesNarrowedByPlan: Boolean(latestMetric?.selfMentions?.coverage?.enginesNarrowedByPlan),
      measuredEngines: Array.isArray(latestMetric?.selfMentions?.coverage?.enabledEngines)
        ? latestMetric.selfMentions.coverage.enabledEngines.length
        : null,
    },
    headline,
    recommendation,
    confidence: latestMetric?.selfMentions?.confidence || null,
    // Per-engine motor kırılımı (gerçek veri; yalnız koşan motorlar). Boşsa frontend kartı gizler.
    engines: engineBreakdown(latestMetric),
    coaching,
    contentDrafts,
    // B3 — içerik tazelik çürümesi: yayınlanmış ama bayatlamış sayfalar (yenile uyarısı).
    freshnessAlerts: buildFreshnessAlerts({ contentDrafts }),
    /* ⚠️ SÖZLEŞME (panel bunu okuyor): site değişti fakat Boost üretimi planın
       dışında kaldıysa dolu, aksi hâlde `null`.
         { reason:'PLAN_BLOCKED', detail:<sunucunun Türkçe cümlesi>,
           detectedAt:<ISO, İLK tespit>, limit:'boostRuns', contentHash:<string> }
       ⚠️ HATA DEĞİL: kırmızı hata satırı olarak basılmamalı, plan kararı bir arıza
          değil (aynı sebeple `JobQueueTracker.errorLog`a da yazılmıyor).
       ⚠️ `detectedAt` aynı değişiklik haftalarca beklese bile TAZELENMEZ; panel
          "N gün önce" derken bunu kullanabilir.
       Kaynak: `Tenant.siteContentBlock*` kolonları, yazan
       `services/boost/contentMonitor.js` → plan-blocked dalı. */
    contentBlock: tenantIcerikBloku(tenant),
    timeline,
  });
}

/**
 * GET /api/v1/insights/:tenantId/kpis?days=N — dönem-pencereli KPI'lar (overview toggle).
 * Tarama GEÇMİŞİNİ pencerede toplar: taranan prompt + atıf alınan prompt = window içindeki
 * TÜM tam taramaların toplamı (haftalık tarama → Aylık ≈ 4× Haftalık). gap = pencere-ortalama
 * müşteri skoru − güncel rakip ortalaması. SAHTE YOK → veri yoksa 0/null.
 */
export async function getKpis(req, res) {
  const { tenantId } = req.params;
  const days = Math.min(365, Math.max(1, Number(req.query?.days) || 7));
  const since = new Date(Date.now() - days * 86400000);

  /* ⚠️ BU UCUN TAMAMI AI ÖLÇÜMÜ (taranan prompt / atıf alınan prompt / rakip
     açığı). Kilitliyken 403 vermek yerine AYNI ŞEKİL + boş değer dönüyoruz:
     panel bu ucu Genel Bakış'ın üç kutusu için çağırıyor ve 403 orada kırmızı
     hata bandı üretirdi. Sayılar 0 DEĞİL: `scans:0` "bu dönem hiç taranmadı"
     demek, oysa doğru cevap "bu pakette ölçülmüyor". */
  const tenantRow = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenantRow) throw new AppError('Tenant bulunamadı.', 404);
  const aiKilit = await aiOlcumKilidi(tenantRow);
  if (aiKilit.kilitli) {
    res.status(200).json({
      error: false,
      days,
      scans: null,
      queryCount: null,
      citedQueryCount: null,
      gap: null,
      series: [],
      aiVisibilityLocked: true,
      aiVisibilityLock: aiKilit.lock,
    });
    return;
  }
  const [metrics, competitors] = await Promise.all([
    prisma.citationMetric.findMany({
      where: { tenantId, scannedAt: { gte: since } },
      orderBy: { scannedAt: 'desc' },
      take: 60,
    }),
    prisma.competitor.findMany({ where: { tenantId } }),
  ]);
  const complete = metrics.filter(isCompleteMetric);
  const scanned = competitors.filter((c) => c.status === 'SCANNED' && typeof c.baselineScore === 'number');
  /* ⚠️ `gap` KUTUSU DA PAKETE BAĞLI (08-15, `getInsights` ile aynı kural). Bu uçta
     ortalama zaten "taranmış rakip yoksa null" diyordu, yani SEO paketinin normal
     hâli (rakip satırları PENDING) doğruydu. Açık kalan yer PAKET DÜŞÜREN tenant:
     eski SCANNED satırlar duruyor ve ölçüm koşmadığı hâlde bayat bir kıyas
     üretiyorlardı. Aynı yanıtın `/insights` kardeşi bu satırları null'a çeviriyor;
     iki uç aynı şeyi söylemek zorunda. */
  const rakipAiOlculdu = aiKilit.limits ? aiKilit.limits.rakipAiOlcumu === true : true;
  const avgComp = (rakipAiOlculdu && scanned.length)
    ? scanned.reduce((a, c) => a + c.baselineScore, 0) / scanned.length
    : null;
  // Per-tarama (en yeni→en eski sırada geldi); her tarama bir nokta.
  const perScan = complete.map((m) => {
    const byQuery = new Map();
    const runs = Array.isArray(m.selfMentions?.runs) ? m.selfMentions.runs : [];
    for (const run of runs) {
      const q = String(run?.query || '').replace(/\s+/g, ' ').trim();
      if (!q) continue;
      const cur = byQuery.get(q) || { cited: 0 };
      if (run.cited) cur.cited += 1;
      byQuery.set(q, cur);
    }
    return {
      queryCount: byQuery.size,
      citedQueryCount: [...byQuery.values()].filter((v) => v.cited > 0).length,
      gap: (typeof m.score === 'number' && avgComp !== null) ? Math.round(m.score - avgComp) : null,
      score: typeof m.score === 'number' ? m.score : null,
    };
  });
  const queryCount = perScan.reduce((a, s) => a + s.queryCount, 0);
  const citedQueryCount = perScan.reduce((a, s) => a + s.citedQueryCount, 0);
  const scoreVals = perScan.map((s) => s.score).filter((v) => v !== null);
  const avgClient = scoreVals.length ? scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length : null;
  const gap = (avgClient !== null && avgComp !== null) ? Math.round(avgClient - avgComp) : null;
  // Sparkline serisi: kronolojik (eski→yeni), her tarama bir nokta.
  const series = perScan.slice().reverse().map((s) => ({ queryCount: s.queryCount, citedQueryCount: s.citedQueryCount, gap: s.gap }));
  res.status(200).json({
    error: false, days, scans: complete.length, queryCount, citedQueryCount, gap, series,
    // Sözleşme her iki dalda da AYNI alanları taşısın; panel tek yerde kontrol etsin.
    aiVisibilityLocked: false,
    aiVisibilityLock: null,
  });
}

export async function getContentDrafts(req, res) {
  const drafts = await listTenantContentDrafts(req.params.tenantId);
  res.status(200).json({ error: false, drafts });
}

/**
 * POST /api/v1/insights/:tenantId/content-drafts/generate
 *
 * ⚠️⚠️ ÜRETENDEKİ KAPIYA İKİ BİLGİ GEÇİRİLİYOR (08-19), ikisi de zorunlu:
 *   `aktor`      → `req.user.role`. `usageGuard` ve `requirePlanFeature` ADMIN'i
 *                  zaten bypass ediyor; üretendeki kapı bunu bilmezse operatörün
 *                  müşteri adına taslak üretme yolu sessizce kapanırdı. Değer
 *                  JWT'den geliyor, istek gövdesinden DEĞİL (taklit edilemez).
 *   `kotaSahibi` → `usageGuard` bu istekte ZATEN rezervasyon açtıysa
 *                  (`req.usageReservation`) üreten İKİNCİSİNİ AÇMAMALI, yoksa tek
 *                  istek müşteriden iki hak yakar ve `settleUsage` yalnız birini
 *                  kapatır. Rezervasyon yoksa (ADMIN bypass'ı ya da bu ucu
 *                  `usageGuard`sız çağıran yeni bir rota) sahiplik ÜRETENDE kalır,
 *                  yani kota yine de yanar: fail-closed.
 * ⚠️ Kapı kapanırsa üreten FIRLATMIYOR, `{skipped, skipKod}` döndürüyor
 *    (`services/queue/jobSkip.js` sözleşmesi). Uç bunu 201 gibi gösteremez:
 *    PLAN → 403, KOTA → 402, yani rota kapılarının verdiği yanıtla aynı dil.
 */
export async function generateContentDrafts(req, res) {
  const sonuc = await generateTenantContentDrafts(req.params.tenantId, {
    aktor: req.user?.role || null,
    kotaSahibi: req.usageReservation?.id ? KOTA_SAHIPLERI.CAGIRAN : KOTA_SAHIPLERI.URETEN,
  });
  if (!Array.isArray(sonuc)) {
    const kota = sonuc?.skipKod === 'KOTA';
    throw new AppError(
      sonuc?.skipped || 'İçerik taslağı üretimi bu hesapta kapalı.',
      kota ? 402 : 403,
      { code: kota ? 'USAGE_LIMIT_REACHED' : 'PLAN_UPGRADE_REQUIRED', feature: 'contentDrafts' },
    );
  }
  res.status(201).json({ error: false, drafts: sonuc });
}

export async function approveContentDraftHandler(req, res) {
  const draft = await approveContentDraft(
    req.params.tenantId,
    req.params.draftId,
    req.user?.sub || null, // JWT payload'da kullanıcı id'si `sub`'tadır (`id` yok → eskiden hep null)
  );
  res.status(200).json({ error: false, draft });
}

/** GET /api/v1/insights/:tenantId/wordpress — WP bağlantı durumu (sır SIZMAZ). */
export async function getWordpress(req, res) {
  const connection = await getWordpressConnection(req.params.tenantId);
  res.status(200).json({ error: false, connection });
}

/** POST /api/v1/insights/:tenantId/wordpress/connect — kimlik doğrula + şifreli sakla. */
export async function connectWordpressHandler(req, res) {
  const connection = await connectWordpress(req.params.tenantId, {
    username: req.body?.username,
    applicationPassword: req.body?.applicationPassword,
    siteUrl: req.body?.siteUrl,
  });
  res.status(200).json({ error: false, connection });
}

/** DELETE /api/v1/insights/:tenantId/wordpress — bağlantıyı (ve şifreli sırrı) sil. */
export async function disconnectWordpressHandler(req, res) {
  const result = await disconnectWordpress(req.params.tenantId);
  res.status(200).json({ error: false, ...result });
}

/** POST /api/v1/insights/:tenantId/content-drafts/:draftId/publish — onaylı taslağı WP'ye DRAFT bas. */
export async function publishContentDraftHandler(req, res) {
  const draft = await publishContentDraftToWordpress(req.params.tenantId, req.params.draftId);
  res.status(200).json({ error: false, draft });
}

export async function updateActionProgress(req, res) {
  const tenantId = req.params.tenantId;
  const actionKey = normalizeActionKey(req.params.actionKey);
  const done = Boolean(req.body?.done);

  const [tenant, existing, latestMetric, metrics] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } }),
    prisma.actionProgress.findUnique({
      where: { tenantId_actionKey: { tenantId, actionKey } },
    }),
    prisma.citationMetric.findFirst({ where: { tenantId }, orderBy: { scannedAt: 'desc' } }),
    prisma.citationMetric.findMany({
      where: { tenantId },
      orderBy: { scannedAt: 'desc' },
      take: TIMELINE_SCAN_LIMIT,
    }),
  ]);

  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const action = sanitizeActionPayload(req.body?.action, existing);
  if (!action) throw new AppError('Aksiyon bilgisi gerekli.', 400);
  const expectedKey = createActionKey(action);
  if (expectedKey !== actionKey && !existing) {
    throw new AppError('Aksiyon anahtarı ile içerik eşleşmiyor.', 400);
  }

  const now = new Date();
  const completeLatestMetric = isCompleteMetric(latestMetric)
    ? latestMetric
    : metrics.find(isCompleteMetric) || null;
  const currentScore = nullableScore(completeLatestMetric?.score);
  const completionPatch = done
    ? {
        completedAt: existing?.completedAt || now,
        completedScore: typeof existing?.completedScore === 'number'
          ? existing.completedScore
          : currentScore,
      }
    : {
        completedAt: null,
        completedScore: null,
      };

  const record = await prisma.actionProgress.upsert({
    where: { tenantId_actionKey: { tenantId, actionKey } },
    create: {
      tenantId,
      actionKey,
      ...action,
      createdScore: currentScore,
      lastSeenAt: now,
      ...completionPatch,
    },
    update: {
      ...action,
      lastSeenAt: now,
      ...completionPatch,
    },
  });

  res.status(200).json({
    error: false,
    action: actionFromRecord(record, metrics),
  });
}

/** GET /api/v1/insights/:tenantId/pilot — pilot önce/sonra + hedefler + koçluk. */
export async function getPilot(req, res) {
  const { tenantId } = req.params;
  const assembled = await assemblePilotReport(tenantId);
  if (!assembled) throw new AppError('Tenant bulunamadı.', 404);
  /* "Öncesi ve sonrası" SEO + AI SEO Paketi'nın vaadi; SEO paketinde rapor
     ÜRETİLMİYOR. ⚠️ Rapor zaten toplandı (DB okuması, sağlayıcı parası yok);
     kilit yalnız GÖNDERİMİ kesiyor. Toplamadan önce kilide bakmak ikinci bir
     tenant okuması demekti ve `assemblePilotReport` zaten tenant'ı getiriyor. */
  const aiKilit = await aiOlcumKilidi(assembled.tenant);
  res.status(200).json({
    error: false,
    tenant: { id: assembled.tenant.id, name: assembled.tenant.name, businessType: assembled.tenant.businessType },
    pilot: aiKilit.kilitli ? null : assembled.report,
    aiVisibilityLocked: aiKilit.kilitli,
    aiVisibilityLock: aiKilit.lock,
  });
}

/** GET /api/v1/insights/:tenantId/ai-traffic — AI motorlarından gelen ziyaret atfı. */
export async function getAiTraffic(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const days = Number(req.query?.days) || undefined;
  const summary = await getAiTrafficSummary(tenantId, { days });
  res.status(200).json({ error: false, tenant: { id: tenant.id, name: tenant.name }, ...summary });
}

/** GET /api/v1/insights/:tenantId/ai-crawlers — AI tarayıcılarının (GPTBot/ClaudeBot…) site taraması. */
export async function getAiCrawlers(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const days = Number(req.query?.days) || undefined;
  const summary = await getAiCrawlSummary(tenantId, { days });
  // Agent Analytics (#3): crawl × atıf korelasyonu — en güncel TAM metrikten byEngine.
  const metrics = await prisma.citationMetric.findMany({
    where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 10,
    select: { score: true, selfMentions: true, scannedAt: true },
  });
  const latest = latestCompleteMetric(metrics);
  const correlation = latest?.selfMentions?.byEngine
    ? correlateCrawlToCitation(summary.byBot, latest.selfMentions.byEngine)
    : null;
  // G5 — eğitim-botu & Pay-Per-Crawl advisory (crawl verisinden).
  const crawlerAdvisory = buildCrawlerAdvisory(summary.byBot);
  res.status(200).json({ error: false, tenant: { id: tenant.id, name: tenant.name }, ...summary, correlation, crawlerAdvisory });
}

/** GET /api/v1/insights/:tenantId/serp-rank — tracked sorgular için Google SERP rank geçmişi (#Faz 3). */
export async function getSerpRank(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const history = await getSerpRankHistory(tenantId, { limit: 8 });
  const latest = history[0] || null;
  res.status(200).json({
    error: false,
    tenant: { id: tenant.id, name: tenant.name },
    configured: Boolean(env.SERPAPI_KEY),
    latest,
    history,
  });
}

/** POST /api/v1/insights/:tenantId/serp-rank/track — rank'i şimdi ölç (ADMIN; SerpApi ücretli). */
export async function trackSerpRank(req, res) {
  const { tenantId } = req.params;
  /* ⚠️ `aktor: MANUEL` = operatörün bilerek harcadığı düğme (rota
     `checkRole(['ADMIN'])` arkasında). Üretendeki kapı PLAN sorusunu bu aktör
     için sormuyor; PAYLAŞILAN SerpApi BÜTÇE tavanı ise burada da geçerli, yani
     bu uç anahtarı tek başına boşaltamaz. Gerekçe `services/seo/serpRank.js` →
     `serpUretimKapisi` başlığında. */
  const result = await trackTenantSerpRank(tenantId, { aktor: SERP_AKTORLERI.MANUEL });
  /* ⚠️⚠️ ARIZA 200 DÖNMÜYOR (08-17 hata düzeltmesi). Servis hatayı yutup
     `{skipped:true, reason:'error', error: err.message}` döndürüyor ve uç
     `result.skipped ? 200 : 201` yazdığı için ARIZA `200 error:false` olarak
     çıkıyordu: `errorHandler`a hiç uğramıyor, tek satır log ve tek Sentry olayı
     üretmiyor, ve sağlayıcı/DB metni doğrudan gövdede gidiyordu.
     Bu tam olarak 08-14'te AYNI DOSYADA düzeltilmiş sınıf: `runTechnicalCrawl`
     artık no_tenant→404, no_url→409, error→502 ayrımını yapıyor ve başlığında
     "hepsini 200 diye göstermek panelde yeşil 'tamamlandı' basıyordu" yazıyor.
     İki kardeş uç eski sözleşmede kalmıştı. */
  if (result.skipped && result.reason === 'error') {
    throw new AppError('Sıralama ölçümü tamamlanamadı, sonuç kaydedilmedi. Bir süre sonra tekrar deneyin.', 502, { code: 'SERP_RANK_FAILED' });
  }
  /* ⚠️ BÜTÇE/PLAN ATLAMASI BİLEREK 200 (402/429 DEĞİL): bu uçta `skipped:true`
     zaten bir POLİTİKA cevabı sözleşmesi (`no_serpapi_key`, `no_queries` aynı
     yoldan dönüyor) ve panel bu şekli okuyor. 08-17'de düzeltilen sınıf ARIZAYI
     200 göstermekti; kapı kararı arıza değil. Gövde `reason` + insan-okur `sebep`
     taşıyor, üstelik servis tarafında WARN log da yazılıyor. */
  res.status(result.skipped ? 200 : 201).json({ error: false, ...result });
}

/**
 * GET /api/v1/insights/:tenantId/competitor-seo — rakip TEKNİK + GEO karşılaştırması (#12).
 * onPage: tenant + rakip ana sayfa on-page SEO audit'i CANLI (ucuz, SSRF-safe).
 * serpRank: en güncel SerpRankCheck'ten rakip pozisyon özeti (ekstra maliyet yok).
 */
export async function getCompetitorSeo(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const onPage = await buildCompetitorSeoComparison(tenantId);

  const rankHistory = await getSerpRankHistory(tenantId, { limit: 1 });
  const latestRank = rankHistory[0] || null;
  const competitorRanks = latestRank ? summarizeCompetitorRanks(latestRank.results) : [];
  const serpRank = latestRank ? {
    checkedAt: latestRank.checkedAt,
    tenant: { avgPosition: latestRank.avgPosition, rankedCount: latestRank.rankedCount, totalQueries: latestRank.totalQueries },
    competitors: competitorRanks,
  } : null;

  // Teknik crawl (#12-B): tenant'ın en güncel kendi crawl'ı + rakip-başına en güncel.
  const [tenantCrawlHistory, competitorCrawls] = await Promise.all([
    getTechnicalCrawlHistory(tenantId, { limit: 1 }),
    getCompetitorCrawls(tenantId),
  ]);
  /* ⚠️⚠️ ON-PAGE PUANI VE RENDER DURUMU DA TAŞINIYOR (09-03). Panelde
     `#seoTechScore` rozeti markup'ta duruyordu ama hiçbir kod ona yazmıyordu:
     `analyzeOnPageSeo` 0-100 puan üretiyor ama müşterinin KENDİ sitesi için
     hiç çağrılmıyordu (yalnız demo ucu, rakip denetimi ve içerik düzeltme).
     ⚠️ `render` alanı DÜRÜSTLÜK İÇİN: 3B/SPA sitede puan render'lı HTML'den
        çıkıyor, statik kabuktan değil. Kaç sayfanın render'landığı ve bütçenin
        dolup dolmadığı görünmezse, kopya-içerik denetiminin neden atlandığı da
        açıklanamaz.
     ⚠️ Eski kayıtlar bu alanları TAŞIMIYOR ve `?? null` ile null dönüyorlar;
        panel null'da hüküm kurmuyor (bu dosyanın genel kuralı). */
  const crawlRow = (c) => c && ({
    brokenCount: c.brokenCount,
    redirectCount: c.redirectCount,
    duplicateCount: c.duplicateCount,
    pagesCrawled: c.results?.pagesCrawled ?? null,
    onPageScore: c.results?.onPage?.score ?? null,
    onPageGrade: c.results?.onPage?.grade ?? null,
    render: c.results?.render ?? null,
    duplicateCheckSkipped: c.results?.kopyaDenetimiAtlandi ?? false,
    checkedAt: c.checkedAt,
  });
  const crawl = {
    tenant: crawlRow(tenantCrawlHistory[0]),
    competitors: competitorCrawls.map((c) => ({ competitorId: c.competitorId, ...crawlRow(c) })),
  };

  res.status(200).json({ error: false, tenant: { id: tenant.id, name: tenant.name }, onPage, serpRank, crawl });
}

/**
 * POST /api/v1/insights/:tenantId/shared-report — tek-tık paylaşılabilir GEO+SEO
 * sağlık raporu (#13, ajans satış kozu). Snapshot'ı dondurur, public token URL döner.
 */
export async function createSharedReportHandler(req, res) {
  const { tenantId } = req.params;
  const result = await createSharedReport(tenantId);
  if (!result) throw new AppError('Rapor üretilemedi (tenant bulunamadı).', 404);
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/$/, '');
  res.status(201).json({ error: false, token: result.token, url: `${base}/r/${result.token}`, expiresAt: result.expiresAt });
}
// (createCaseStudyHandler aşağıda; vaka + rozet URL'i birlikte döner)

/**
 * POST /api/v1/insights/:tenantId/case-study — doğrulanmış boost'tan paylaşılır vaka (C, ADMIN).
 * Gövde (ops.): { boostRunId }. VERIFIED boost yoksa 409 (uydurma vaka üretmez).
 */
export async function createCaseStudyHandler(req, res) {
  const { tenantId } = req.params;
  const boostRunId = typeof req.body?.boostRunId === 'string' ? req.body.boostRunId : undefined;
  const result = await createCaseStudyShare(tenantId, { boostRunId });
  if (!result) throw new AppError('Tenant bulunamadı.', 404);
  if (result.error) {
    const msg = result.error === 'no_verified_boost'
      ? 'Henüz doğrulanmış (VERIFIED) boost yok — vaka çalışması için doğrulanmış önce/sonra gerekir.'
      : 'Doğrulanmış boost’ta paylaşılır sonuç (önce/sonra) bulunamadı.';
    throw new AppError(msg, 409);
  }
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/$/, '');
  res.status(201).json({
    error: false,
    token: result.token,
    url: `${base}/r/${result.token}`,
    badgeUrl: `${base}/badge/${result.token}.svg`,
    expiresAt: result.expiresAt,
  });
}

/**
 * POST /api/v1/insights/:tenantId/competitors/:competitorId/crawl — rakip teknik crawl (#12-B, ADMIN).
 * AĞIR (≤12 sayfa/rakip) → tek rakip, tetikli. Sonuç SerpRankCheck değil TechnicalCrawl(competitorId).
 */
export async function runCompetitorCrawl(req, res) {
  const { tenantId, competitorId } = req.params;
  const competitor = await prisma.competitor.findUnique({ where: { id: competitorId }, select: { id: true, tenantId: true } });
  if (!competitor || competitor.tenantId !== tenantId) throw new AppError('Rakip bulunamadı.', 404);
  const result = await crawlCompetitorSite(competitorId);
  /* ⚠️⚠️ ARIZA 200 DÖNMÜYOR (08-17 hata düzeltmesi). Servis hatayı yutup
     `{skipped:true, reason:'error', error: err.message}` döndürüyor ve uç
     `result.skipped ? 200 : 201` yazdığı için ARIZA `200 error:false` olarak
     çıkıyordu: `errorHandler`a hiç uğramıyor, tek satır log ve tek Sentry olayı
     üretmiyor, ve sağlayıcı/DB metni doğrudan gövdede gidiyordu.
     Bu tam olarak 08-14'te AYNI DOSYADA düzeltilmiş sınıf: `runTechnicalCrawl`
     artık no_tenant→404, no_url→409, error→502 ayrımını yapıyor ve başlığında
     "hepsini 200 diye göstermek panelde yeşil 'tamamlandı' basıyordu" yazıyor.
     İki kardeş uç eski sözleşmede kalmıştı. */
  if (result.skipped && result.reason === 'error') {
    throw new AppError('Rakip taraması tamamlanamadı, sonuç kaydedilmedi. Bir süre sonra tekrar deneyin.', 502, { code: 'COMPETITOR_CRAWL_FAILED' });
  }
  res.status(result.skipped ? 200 : 201).json({ error: false, ...result });
}

/** GET /api/v1/insights/:tenantId/technical-crawl — teknik SEO crawl geçmişi (#Faz 4). */
export async function getTechnicalCrawl(req, res) {
  const { tenantId } = req.params;
  /* ⚠️ `workspaceId` SELECT'TE ŞART. `getTenantPlanAccess` workspace'siz tenant'ı
     ADMIN/pilot sayıp AGENCY limitlerini döndürüyor; alan select'te olmasaydı
     HER tenant workspace'siz görünür ve FREE hesaba 100 sayfalık tavan
     yazardık. Sessiz ve yanlış yönde bir hata olurdu. */
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true, workspaceId: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const history = await getTechnicalCrawlHistory(tenantId, { limit: 5 });
  // Düzeltme önerileri (#14): en güncel crawl'dan (ucuz — GET'te ek fetch yok;
  // on-page "eksik alt" düzeltmeleri WP'ye gönderirken eklenir).
  const fixSuggestions = buildTechnicalFixSuggestions({ crawl: history[0] || null });
  /* ⚠️⚠️ SATIR DÜZLEŞTİRİLİYOR VE BU BİR HATA DÜZELTMESİ (09-03, canlı veriyle
     ölçüldü). Panel `latest.brokenLinks` / `latest.pagesCrawled` okuyor ama
     Prisma satırında o alanlar `results` JSON'unun İÇİNDE; üst seviyede yalnız
     `brokenCount`/`redirectCount`/`duplicateCount` var. Sonuç: SEO ekranı
     GERÇEKTE 2 kırık link ve 1 yinelenen içerik bulunmuş bir taramada
     "Kırık link yok · Yinelenen içerik yok · 0 sayfa tarandı" diyordu.
     Yani kart HER ZAMAN yeşildi ve müşteriye olmayan bir temizlik raporluyordu.
     ⚠️ Düzeltme SUNUCUDA: panelin okuma biçimi zaten makul ve iki ayrı yerde
        (bento + rakip tablosu) aynı şekli bekliyor; sözleşmeyi burada
        sabitlemek iki tarafı da tek noktadan doğru tutuyor.
     ⚠️ `history` HAM bırakılıyor: `buildTechnicalFixSuggestions` ve geçmiş
        tablosu satırın kendi şeklini bekliyor. Düzleştirme yalnız `latest`te. */
  const duzlestir = (c) => (c ? {
    ...(c.results && typeof c.results === 'object' ? c.results : {}),
    id: c.id,
    brokenCount: c.brokenCount,
    redirectCount: c.redirectCount,
    duplicateCount: c.duplicateCount,
    checkedAt: c.checkedAt,
  } : null);
  /* Bulgu-seviyesi kıyas (10-13): "hangi bulgu düzeldi, hangisi yeni çıktı".
     ⚠️ AYNI YANITA EKLENİYOR, yeni uç AÇILMIYOR: panel bu ucu zaten çağırıyor
        ve `history` burada hazır; ayrı uç ikinci bir tur + ikinci bir yetki
        kapısı demekti. Kıyas saf fonksiyonda, kural ve sınırları orada yazılı. */
  const kiyas = history.length >= 2 ? taramaKiyasla(history[0], history[1]) : taramaKiyasla(null, null);
  /* Paketin sayfa tavanı (10-14): panel "12 sayfa tarandı" derken bunun bir
     SINIR mı yoksa sitenin tamamı mı olduğunu söyleyemiyordu. Sayı sessiz
     kalırsa müşteri taramayı eksik değil YANLIŞ sanıyor. */
  const planErisim = await getTenantPlanAccess(tenant).catch(() => null);
  const taramaTavani = Number(planErisim?.limits?.seoTaramaSayfa) || null;
  res.status(200).json({
    error: false,
    tenant: { id: tenant.id, name: tenant.name },
    latest: duzlestir(history[0]),
    history,
    fixSuggestions,
    kiyas,
    taramaTavani,
  });
}

/** GET /api/v1/insights/:tenantId/entity-audit — entity/otorite hazırlığı (C3; Wikidata canlı). */
export async function getEntityAudit(req, res) {
  const { tenantId } = req.params;
  const audit = await assembleEntityAudit(tenantId);
  if (audit.skipped) throw new AppError('Tenant bulunamadı.', 404);
  res.status(200).json({ error: false, ...audit });
}

/** GET /api/v1/insights/:tenantId/sector-benchmark — anonim sektör kıyası (moat). */
export async function getSectorBenchmark(req, res) {
  const { tenantId } = req.params;
  const result = await buildSectorBenchmark(tenantId);
  if (result.skipped) throw new AppError('Tenant bulunamadı.', 404);
  res.status(200).json({ error: false, ...result });
}

/** GET /api/v1/insights/:tenantId/holdout — boost'lanan vs kontrol grubu nedensellik (moat). */
export async function getHoldout(req, res) {
  const { tenantId } = req.params;
  const result = await buildHoldoutAnalysis(tenantId);
  res.status(200).json({ error: false, ...result });
}

/** GET /api/v1/insights/:tenantId/robots-audit — robots.txt AI-bot erişim denetimi (F2). */
export async function getRobotsAudit(req, res) {
  const { tenantId } = req.params;
  const result = await auditTenantRobots(tenantId);
  res.status(200).json({ error: false, ...result });
}

/**
 * GET /api/v1/insights/:tenantId/directory-presence — 3. taraf otorite-dizin varlık
 * denetimi (#1 rakip-boşluğu): AI'ın sık alıntıladığı dizinlerde profil var mı checklist'i.
 */
export async function getDirectoryPresence(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, sameAsLinks: true, sector: true, industryKeywords: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  // 'cited' zenginleştirme: son taramanın kaynak domainleri (AI seni orada anıyor mu).
  const latest = await prisma.citationMetric.findFirst({
    where: { tenantId }, orderBy: { scannedAt: 'desc' }, select: { selfMentions: true },
  });
  const citedDomains = [];
  for (const run of Array.isArray(latest?.selfMentions?.runs) ? latest.selfMentions.runs : []) {
    for (const s of Array.isArray(run?.sources) ? run.sources : []) {
      const d = sourceDomain(s?.uri || s?.url || s?.domain || '');
      if (d) citedDomains.push(d);
    }
  }
  const result = buildDirectoryPresence({
    sameAsLinks: tenant.sameAsLinks,
    citedDomains,
    sector: tenant.sector || '',
    keywords: tenant.industryKeywords,
  });
  res.status(200).json({ error: false, ...result });
}

/**
 * GET /api/v1/insights/:tenantId/sector-queries — sektör-özel sorgu paketi önerisi (#3):
 * tenant'ın sektörüne göre hazır TR takip-sorgusu şablonları (tek-tık eklenir).
 */
export async function getSectorQueries(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, sector: true, city: true, industryKeywords: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const result = suggestSectorQueries({
    sector: tenant.sector || '',
    city: tenant.city || '',
    keywords: tenant.industryKeywords,
  });
  res.status(200).json({ error: false, ...result });
}

/** GET /api/v1/insights/:tenantId/export — metrik geçmişi CSV (ajans raporlaması). */
export async function getMetricsCsv(req, res) {
  const { tenantId } = req.params;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  const metrics = await prisma.citationMetric.findMany({
    where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 200,
    select: { score: true, selfMentions: true, scannedAt: true },
  });
  const csv = buildMetricsCsv(metrics);
  const safeName = String(tenant.name || tenantId).replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'tenant';
  res.type('text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="geo-${safeName}.csv"`).send(csv);
}

/**
 * POST /api/v1/insights/:tenantId/technical-fix/publish — düzeltme listesini (#14)
 * tenant'ın WP'sine DRAFT görev-sayfası olarak basar (içerik autopilot'unun WP yolu).
 * Crawl + on-page audit birleştirilir. WP bağlı değilse createWpDraftPost 409/503 atar.
 */
export async function publishTechnicalFix(req, res) {
  const { tenantId } = req.params;
  const assembled = await assembleTechnicalFix(tenantId);
  if (assembled.skipped) throw new AppError('Tenant bulunamadı.', 404);
  if (!assembled.suggestions.length) {
    return res.status(200).json({ error: false, skipped: true, reason: 'no_findings' });
  }
  const html = buildTechnicalFixHtml(assembled.suggestions, assembled.tenant);
  const title = `Teknik SEO düzeltmeleri — ${assembled.tenant.name || ''}`.trim();
  const { wpPostId, wpUrl } = await createWpDraftPost(tenantId, { title, contentHtml: html });
  res.status(201).json({ error: false, wpPostId, wpUrl, count: assembled.suggestions.length });
}

/**
 * POST /api/v1/insights/:tenantId/technical-crawl/run — taramayı şimdi çalıştır.
 *
 * ⚠️⚠️ 08-14 ikinci tur bulgusu: `crawlTenantSite` hatayı yutup
 *    `{skipped:true, reason:'error'}` döndürüyor ve SATIR YAZMIYOR; buradaki
 *    `res.status(result.skipped ? 200 : 201)` bunu 200 diye gösterince panel
 *    yeşil "Teknik tarama tamamlandı." basıyordu. Uç aynı gün CLIENT'e açıldığı
 *    için bu yanlış "başarılı" ilk kez müşteri ekranına düşüyordu.
 *
 * SÖZLEŞME (panel buna göre yazacak):
 *   201 { error:false, skipped:false, reason:null, checkId, brokenLinks, ... }
 *   409 { error:true,  ... }  → tenant'ın site adresi yok (reason 'no_url')
 *   404 { error:true,  ... }  → tenant kaydı yok (reason 'no_tenant')
 *   502 { error:true,  ... }  → tarama/kayıt patladı; details.code =
 *                               'TECHNICAL_CRAWL_FAILED'. Hiçbir satır yazılmadı,
 *                               ekranda "tamamlandı" YAZILMAMALI.
 * ⚠️⚠️ Sağlayıcı/istisna mesajı istemciye KOYULMUYOR ve bunun sebebi "prod filtresi
 *    nasılsa keser" DEĞİL. Doğrulandı (08-14 kapanış denetimi, kaynak okunarak):
 *    `middleware/errorHandler.js` → `clientMessage()` ilk satırında
 *    `if (err?.isOperational && err.message) return err.message;` diyor, yani
 *    `AppError` mesajı 5xx'te de, prod'da da AYNEN istemciye gider. Buradaki 502
 *    metninin prod'da görünmesi İSTENEN davranış; ama bu satıra iç ayrıntı (Prisma
 *    kolon adı, iç servis adresi, sağlayıcı istisnası) koyarsan doğrudan sızar.
 *    Gerçek sebep `[tech-crawl]` log satırında ve Sentry'de duruyor.
 * ⚠️ ADMIN tetiklerse bekleme damgası YAZILMIYOR (`damgaYaz:false`): kapı ADMIN'i
 *    zaten muaf tutuyor, damga da müşterinin penceresini yemesin (gerekçe ve
 *    sınırı `services/seo/technicalCrawl.js` başlığında).
 */
export async function runTechnicalCrawl(req, res) {
  const { tenantId } = req.params;
  const result = await crawlTenantSite(tenantId, { damgaYaz: req.user?.role !== 'ADMIN' });
  if (result.skipped) {
    if (result.reason === 'no_tenant') throw new AppError('Tenant bulunamadı.', 404);
    if (result.reason === 'no_url') {
      throw new AppError('Bu sitenin adresi tanımlı değil, teknik tarama çalıştırılamıyor.', 409, {
        code: 'TECHNICAL_CRAWL_NO_URL',
      });
    }
    throw new AppError('Teknik tarama tamamlanamadı, sonuç kaydedilmedi. Bir süre sonra tekrar deneyin.', 502, {
      code: 'TECHNICAL_CRAWL_FAILED',
    });
  }
  res.status(201).json({ error: false, reason: null, ...result });
}

/** POST /api/v1/insights/:tenantId/pilot/email — pilot raporunu şimdi e-postala (ADMIN). */
export async function sendPilot(req, res) {
  const { tenantId } = req.params;
  const result = await sendPilotWeeklyEmail(tenantId);
  res.status(200).json({
    error: false,
    sent: result.sent || 0,
    recipients: result.recipients ?? null,
    skipped: result.skipped || null,
  });
}

export default {
  getInsights,
  getContentDrafts,
  generateContentDrafts,
  approveContentDraftHandler,
  getWordpress,
  connectWordpressHandler,
  disconnectWordpressHandler,
  publishContentDraftHandler,
  updateActionProgress,
  getPilot,
  getAiTraffic,
  getAiCrawlers,
  sendPilot,
};


/**
 * POST /api/v1/insights/:tenantId/firsat/:actionCode/baslat
 *
 * Fırsatı çalıştırılabilir işe çevirir.
 *
 * ⚠️⚠️ ELLE YAPILAN İŞ 200 DÖNÜYOR, HATA DEĞİL. Coaching'in 15 aksiyonundan
 *    bugün yalnız birinin otomatik karşılığı var; ötekiler insanın yapacağı
 *    işler (içerik yazmak, dizine kaydolmak). Onlara 4xx dönmek, kullanıcıya
 *    var olmayan bir arıza göstermek olurdu. Yanıt `elle: true` diyor ve panel
 *    "bu iş sizde" yazıyor.
 *
 * ⚠️ KAPSAM ROTADAN (`requireTenantAccess`); gövdeden tenant okunmuyor.
 */
/**
 * GET /api/v1/insights/:tenantId/firsat/:actionCode/tahmin
 *
 * ⚠️ SALT OKUNUR: kuyruğa iş atmıyor, onay açmıyor. Kullanıcı maliyeti
 *    TIKLAMADAN ÖNCE görsün diye var.
 */
export async function firsatTahminHandler(req, res) {
  const sonuc = await firsatTahmini({
    actionCode: String(req.params.actionCode || ''),
    workspaceId: req.user?.workspaceId || null,
  });
  return res.status(200).json({ ok: true, ...sonuc });
}

export async function firsatBaslatHandler(req, res) {
  const sonuc = await firsatiBaslat({
    tenantId: req.params.tenantId,
    workspaceId: req.user?.workspaceId || null,
    actionCode: String(req.params.actionCode || ''),
    ozet: typeof req.body?.ozet === 'string' ? req.body.ozet.slice(0, 500) : null,
    gerekce: typeof req.body?.gerekce === 'string' ? req.body.gerekce.slice(0, 4000) : null,
  });
  return res.status(200).json({ ok: true, ...sonuc });
}
