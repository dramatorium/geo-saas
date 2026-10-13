/**
 * AI-kaynaklı trafik atfı — kayıt + panel özeti.
 *
 * recordAiReferralHit: gelen ziyaret raporunu sınıflar; yalnız tanınan AI
 *   motorlarını `AiReferralHit` olarak kaydeder (gizlilik: motor + landing path
 *   + yönlendiren host; IP/UA/tam referrer YOK).
 * getAiTrafficSummary: tenant detay panelindeki "AI'dan gelen trafik" için
 *   toplam, motor kırılımı, en çok inilen sayfalar ve günlük seri.
 */

import prisma from '../db/prisma.js';
import { classifyAiReferrer, engineLabel } from './aiReferrers.js';
import { classifyAiCrawler, crawlerMeta } from './aiCrawlers.js';
import { computeAiRoi } from './roi.js';

const PATH_MAX = 300;
const SUMMARY_DEFAULT_DAYS = 30;
const SUMMARY_MAX_DAYS = 180;
const RETENTION_DEFAULT_DAYS = 180;
const SAMPLE_CAP = 10000; // tek pencerede toplanacak azami satır (hacim güvenliği)
const TOP_PAGES = 10;

/** Yalnız pathname; query/fragment atılır, uzunluk sınırlanır. */
export function normalizePath(input) {
  if (!input || typeof input !== 'string') return '/';
  let value = input.trim();
  if (!value) return '/';
  try {
    if (value.includes('://')) {
      value = new URL(value).pathname || '/';
    } else {
      value = value.split('#')[0].split('?')[0];
    }
  } catch {
    value = value.split('#')[0].split('?')[0];
  }
  if (!value.startsWith('/')) value = `/${value}`;
  return value.slice(0, PATH_MAX) || '/';
}

/**
 * Bir ziyaret raporunu sınıflar; AI motoruysa kaydeder.
 * @returns {Promise<{recorded:boolean, engine?:string}>}
 */
export async function recordAiReferralHit({ tenantId, referrer, path } = {}) {
  if (!tenantId) return { recorded: false };
  const match = classifyAiReferrer(referrer);
  if (!match) return { recorded: false }; // AI motoru değil → sessizce yok say
  await prisma.aiReferralHit.create({
    data: {
      tenantId,
      engine: match.engine,
      path: normalizePath(path),
      referrerHost: match.host,
    },
  });
  return { recorded: true, engine: match.engine };
}

// ───────────────────────── AI dönüşüm atfı (A2) ─────────────────────────

const CONVERSION_TYPES = new Set(['form', 'call', 'email', 'purchase', 'signup', 'custom']);
const CURRENCY_RE = /^[A-Z]{3}$/;

/** Dönüşüm türünü izinli kümeye indirger; tanınmazsa 'custom'. (SAF) */
export function normalizeConversionType(type) {
  const t = String(type || '').trim().toLowerCase();
  return CONVERSION_TYPES.has(t) ? t : 'custom';
}
/**
 * Dönüşüm değerini pozitif sayıya (2 ondalık) normalize eder; geçersiz → null. (SAF)
 * Üst sınır 9.999.999,99: aşırı/uç değer ROI raporunu şişiremesin (DECIMAL(10,2) ile
 * de uyumlu — taşmayı önler).
 */
const MAX_CONVERSION_VALUE = 9_999_999.99;
export function normalizeConversionValue(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(Math.round(n * 100) / 100, MAX_CONVERSION_VALUE);
}
/** 3 harfli ISO para birimi (büyük harf); geçersiz → null. (SAF) */
export function normalizeCurrency(currency) {
  const c = String(currency || '').trim().toUpperCase();
  return CURRENCY_RE.test(c) ? c : null;
}
/** Decimal|number → number (Prisma Decimal güvenli). */
function toNumber(value) {
  return typeof value?.toNumber === 'function' ? value.toNumber() : Number(value || 0);
}

/**
 * AI-atıflı bir dönüşümü kaydeder. Motoru SUNUCU referrer'dan belirler (istemciye
 * güvenmez); referrer AI motoru değilse KAYDETMEZ (tablo yalnız AI dönüşümleri).
 * @returns {Promise<{recorded:boolean, engine?:string}>}
 */
export async function recordAiConversion({ tenantId, referrer, type, value, currency, path } = {}) {
  if (!tenantId) return { recorded: false };
  const match = classifyAiReferrer(referrer);
  if (!match) return { recorded: false }; // AI-atıflı değil → sessizce yok say
  const normValue = normalizeConversionValue(value);
  await prisma.aiConversion.create({
    data: {
      tenantId,
      engine: match.engine,
      type: normalizeConversionType(type),
      value: normValue,
      currency: normValue == null ? null : normalizeCurrency(currency),
      path: normalizePath(path),
    },
  });
  return { recorded: true, engine: match.engine };
}

function clampDays(days) {
  const value = Number(days);
  if (!Number.isFinite(value) || value <= 0) return SUMMARY_DEFAULT_DAYS;
  return Math.min(Math.floor(value), SUMMARY_MAX_DAYS);
}

function dayKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

/**
 * Panel özeti: toplam, motor kırılımı, en çok inilen sayfalar, günlük seri.
 * Düşük hacim için findMany + JS toplama (groupBy date gerektirmez).
 */
export async function getAiTrafficSummary(tenantId, { days } = {}) {
  const windowDays = clampDays(days);
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

  const [hits, conversionRows] = await Promise.all([
    prisma.aiReferralHit.findMany({
      where: { tenantId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: SAMPLE_CAP,
    }),
    prisma.aiConversion.findMany({
      where: { tenantId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: SAMPLE_CAP,
    }),
  ]);

  const byEngineMap = new Map();
  const byPathMap = new Map();
  const byDayMap = new Map();
  for (const hit of hits) {
    byEngineMap.set(hit.engine, (byEngineMap.get(hit.engine) || 0) + 1);
    byPathMap.set(hit.path, (byPathMap.get(hit.path) || 0) + 1);
    const day = dayKey(hit.createdAt);
    byDayMap.set(day, (byDayMap.get(day) || 0) + 1);
  }

  const byEngine = [...byEngineMap.entries()]
    .map(([engine, count]) => ({ engine, label: engineLabel(engine), count }))
    .sort((a, b) => b.count - a.count);
  const topPages = [...byPathMap.entries()]
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_PAGES);
  const daily = [...byDayMap.entries()]
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  // A2 — dönüşümler: AI ziyaretinin gelire/aksiyona dönüşmesi (ROI ölçümü).
  const convEngineMap = new Map();
  const convTypeMap = new Map();
  const convCurrencyMap = new Map();
  let totalValue = 0;
  for (const row of conversionRows) {
    convEngineMap.set(row.engine, (convEngineMap.get(row.engine) || 0) + 1);
    convTypeMap.set(row.type, (convTypeMap.get(row.type) || 0) + 1);
    const v = toNumber(row.value);
    if (v > 0) {
      totalValue += v;
      const cur = row.currency || '—';
      convCurrencyMap.set(cur, (convCurrencyMap.get(cur) || 0) + v);
    }
  }
  const conversions = {
    total: conversionRows.length,
    // Dönüşüm oranı = AI dönüşümü / AI ziyareti (aynı pencere). Hit yoksa 0.
    conversionRate: hits.length ? Math.round((conversionRows.length / hits.length) * 10_000) / 10_000 : 0,
    totalValue: Math.round(totalValue * 100) / 100,
    byEngine: [...convEngineMap.entries()]
      .map(([engine, count]) => ({ engine, label: engineLabel(engine), count }))
      .sort((a, b) => b.count - a.count),
    byType: [...convTypeMap.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count),
    byCurrency: [...convCurrencyMap.entries()]
      .map(([currency, value]) => ({ currency, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value),
    lastAt: conversionRows.length ? conversionRows[0].createdAt : null,
  };
  // C/ROI — dönüşümleri satış-dostu ₺ değere çevir (varsayım birim değerlerle; düzeltilebilir).
  conversions.roi = computeAiRoi(conversions, { windowDays });

  return {
    windowDays,
    since: since.toISOString(),
    totalHits: hits.length,
    sampleCapped: hits.length >= SAMPLE_CAP,
    byEngine,
    topPages,
    daily,
    lastHitAt: hits.length ? hits[0].createdAt : null,
    conversions,
    kopru: await getKopruDurumu(tenantId, { hits: hits.length, donusum: conversions.total || 0 }),
  };
}

/* ═══════════════ KÖPRÜ DURUMU (2026-10-14) ═══════════════
 *
 * ⚠️⚠️ "0 DÖNÜŞÜM" İKİ AYRI ŞEY DEMEK OLABİLİR ve panel bunları ayırt
 *    edemiyordu: (a) köprü kurulu ama henüz dönüşüm olmadı, (b) köprü hiç
 *    bağlanmadı, yani ölçüm zaten imkânsız. İkisini aynı sıfırla göstermek, bu
 *    deponun kaçındığı "veri yokluğunu bulgu gibi sunma" sınıfının tam örneği:
 *    müşteri "yapay zekâdan hiç müşteri gelmiyor" sanıyordu, oysa ölçen bir şey
 *    yoktu.
 *
 * ⚠️ WordPress eklentisi kuruluysa köprü GERÇEKTEN otomatik: eklenti
 *    WooCommerce teşekkür sayfasını, yaygın form eklentilerini ve tel/mailto
 *    tıklamalarını kendi yakalıyor, beacon'ı sunucu tarafında atıyor. WP
 *    dışındaki kurulumlarda (Cloudflare / elle) dönüşüm ucunu müşterinin
 *    bağlaması gerekiyor; durum metni bu ayrımı yapıyor.
 *
 * ⚠️ "Bağlı" KARARI TEK SİNYALE DAYANMIYOR: eklenti kaydı, edge anahtarının
 *    gerçekten kullanılmış olması ve pencere içindeki ziyaret sayısı birlikte
 *    okunuyor. Tek sinyal yanıltır (ör. eklenti kurulu ama devre dışı).
 */
export async function getKopruDurumu(tenantId, { hits = 0, donusum = 0 } = {}) {
  const [wp, anahtar] = await Promise.all([
    prisma.wordPressInstallation.findFirst({
      where: { tenantId },
      orderBy: { lastSeenAt: 'desc' },
      select: { lastSeenAt: true, pluginVersion: true },
    }).catch(() => null),
    prisma.edgeApiKey.findFirst({
      where: { tenantId, revokedAt: null, lastUsedAt: { not: null } },
      orderBy: { lastUsedAt: 'desc' },
      select: { lastUsedAt: true },
    }).catch(() => null),
  ]);

  const wpKurulu = Boolean(wp);
  const anahtarKullanildi = Boolean(anahtar?.lastUsedAt);
  const sinyalVar = wpKurulu || anahtarKullanildi || hits > 0;

  if (!sinyalVar) {
    return {
      durum: 'bagli_degil',
      baslik: 'Dönüşüm ölçümü bağlı değil',
      aciklama: 'Sitenizden henüz hiçbir sinyal almadık, yani yapay zekâdan gelen ziyaretin satışa dönüşüp dönüşmediğini ölçemiyoruz. Buradaki sıfır "dönüşüm olmadı" demek değil, "ölçüm yok" demek.',
      neYapmali: 'Kurulum ekranındaki WordPress eklentisini kurun; dönüşümleri kendisi yakalar. WordPress kullanmıyorsanız dönüşüm ucunu sitenize bağlayın.',
      wpKurulu, anahtarKullanildi,
    };
  }
  if (!donusum) {
    return {
      durum: 'bagli_donusum_yok',
      baslik: 'Bağlı, henüz dönüşüm yok',
      aciklama: 'Siteniz sinyal gönderiyor ama bu dönemde yapay zekâ kaynaklı bir dönüşüm kaydedilmedi.',
      neYapmali: wpKurulu
        ? null
        : 'WordPress dışı kurulumlarda dönüşüm ucunun ayrıca bağlanması gerekiyor; yalnız ziyaret sinyali geliyorsa dönüşüm tarafı eksik olabilir.',
      wpKurulu, anahtarKullanildi,
    };
  }
  return {
    durum: 'calisiyor',
    baslik: 'Dönüşüm ölçümü çalışıyor',
    aciklama: null,
    neYapmali: null,
    wpKurulu, anahtarKullanildi,
  };
}

/**
 * Bir tarama raporunu sınıflar; bilinen AI tarayıcısıysa kaydeder.
 * @returns {Promise<{recorded:boolean, bot?:string}>}
 */
export async function recordAiCrawlHit({ tenantId, userAgent, path } = {}) {
  if (!tenantId) return { recorded: false };
  const match = classifyAiCrawler(userAgent);
  if (!match) return { recorded: false }; // AI tarayıcısı değil → sessizce yok say
  await prisma.aiCrawlHit.create({
    data: { tenantId, bot: match.bot, path: normalizePath(path) },
  });
  return { recorded: true, bot: match.bot };
}

/**
 * Panel için AI tarayıcı özeti: toplam, bot kırılımı (operatör/kategori), anlık
 * (kullanıcı tetikli) çekim sayısı, en çok taranan sayfalar, günlük seri.
 */
export async function getAiCrawlSummary(tenantId, { days } = {}) {
  const windowDays = clampDays(days);
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

  const hits = await prisma.aiCrawlHit.findMany({
    where: { tenantId, createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    take: SAMPLE_CAP,
  });

  const byBotMap = new Map();
  const byPathMap = new Map();
  const byDayMap = new Map();
  let onDemandHits = 0; // category 'user' = kullanıcının AI'a sorması üzerine anlık çekim
  for (const hit of hits) {
    byBotMap.set(hit.bot, (byBotMap.get(hit.bot) || 0) + 1);
    byPathMap.set(hit.path, (byPathMap.get(hit.path) || 0) + 1);
    const day = dayKey(hit.createdAt);
    byDayMap.set(day, (byDayMap.get(day) || 0) + 1);
    if (crawlerMeta(hit.bot).category === 'user') onDemandHits += 1;
  }

  const byBot = [...byBotMap.entries()]
    .map(([bot, count]) => {
      const meta = crawlerMeta(bot);
      return { bot, label: meta.label, operator: meta.operator, category: meta.category, count };
    })
    .sort((a, b) => b.count - a.count);
  const topPages = [...byPathMap.entries()]
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_PAGES);
  const daily = [...byDayMap.entries()]
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  return {
    windowDays,
    since: since.toISOString(),
    totalHits: hits.length,
    sampleCapped: hits.length >= SAMPLE_CAP,
    onDemandHits,
    uniqueBots: byBot.length,
    byBot,
    topPages,
    daily,
    lastHitAt: hits.length ? hits[0].createdAt : null,
  };
}

/**
 * Retention temizliği: `retentionDays`'ten eski AI-atıf satırlarını siler
 * (AiReferralHit + AiCrawlHit). Haftalık heartbeat'ten ÇAĞRILIR — tablolar
 * sınırsız büyümesin (beacon yazımları + olası kötüye-kullanım birikir).
 * `retentionDays`/`now` test için enjekte edilebilir; geçersizse varsayılana düşer.
 * @returns {Promise<{cutoff:string,retentionDays:number,referralDeleted:number,crawlDeleted:number}>}
 */
export async function pruneOldAttributionHits({ retentionDays, now = Date.now() } = {}) {
  const parsed = Number(retentionDays);
  const days = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : RETENTION_DEFAULT_DAYS;
  const cutoff = new Date(now - days * 24 * 60 * 60 * 1000);
  const [referral, crawl, conversion] = await Promise.all([
    prisma.aiReferralHit.deleteMany({ where: { createdAt: { lt: cutoff } } }),
    prisma.aiCrawlHit.deleteMany({ where: { createdAt: { lt: cutoff } } }),
    prisma.aiConversion.deleteMany({ where: { createdAt: { lt: cutoff } } }),
  ]);
  return {
    cutoff: cutoff.toISOString(),
    retentionDays: days,
    referralDeleted: referral.count,
    crawlDeleted: crawl.count,
    conversionDeleted: conversion.count,
  };
}

export default {
  recordAiReferralHit,
  getAiTrafficSummary,
  recordAiCrawlHit,
  getAiCrawlSummary,
  recordAiConversion,
  pruneOldAttributionHits,
  normalizePath,
  normalizeConversionType,
  normalizeConversionValue,
  normalizeCurrency,
};
