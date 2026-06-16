/**
 * Saklama (retention) temizliği — zamanla sınırsız büyüyen tabloları kırpar
 * (disk + sorgu yavaşlamasına karşı; güvenlik #2). Haftalık heartbeat'ten
 * ÇAĞRILIR. Tüm pencereler tek yerde + env'den ayarlanabilir + test için enjekte.
 *
 * Politika (tablo semantiğine göre):
 *   - AiReferralHit / AiCrawlHit : YAŞ — createdAt < now-BEACON_RETENTION_DAYS
 *     (append-ağır beacon tabloları; panel özeti zaten ≤180g'e bakar).
 *   - SerpRankCheck / TechnicalCrawl : YAŞ — checkedAt < now-{SERP,CRAWL}_RETENTION_DAYS
 *     (düşük hacim; saf geçmiş, baseline bağımlılığı yok).
 *   - CitationMetric : SAYI — tenant başına en yeni METRIC_RETENTION_KEEP korunur.
 *     YAŞ-bazlı silme pilot "önce/sonra" baseline'ını kaydırırdı; tüm okuyucular
 *     take≤100 / 7g-pencere kullandığından "en yeni N koru" hem güvenli hem sınırlar.
 */

import prisma from '../db/prisma.js';
import env from '../../config/env.js';
import { pruneOldAttributionHits } from '../attribution/aiTraffic.js';
import { pruneAuditLogs } from '../audit/auditLog.js';

const DAY = 24 * 60 * 60 * 1000;

function ageCutoff(now, days) {
  return new Date(now - days * DAY);
}

/**
 * CitationMetric: tenant başına en yeni `keepN` satırı korur, gerisini siler.
 * findMany(desc) → JS'te tenant başına say → eşik aşılınca id biriktir → tek
 * deleteMany. (fakePrisma `select`'i yok sayar; yalnız id/tenantId okunur.)
 */
async function pruneCitationMetricsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const rows = await prismaClient.citationMetric.findMany({
    select: { id: true, tenantId: true },
    orderBy: { scannedAt: 'desc' },
  });
  const perTenant = new Map();
  const deletable = [];
  for (const row of rows) {
    const count = perTenant.get(row.tenantId) || 0;
    if (count >= keepN) deletable.push(row.id);
    perTenant.set(row.tenantId, count + 1);
  }
  if (!deletable.length) return 0;
  const res = await prismaClient.citationMetric.deleteMany({ where: { id: { in: deletable } } });
  return res.count;
}

// Kalıcı kota markeri olan periodKey'ler — usageEvent retention'ı bunları ASLA silmez
// ('lifetime' = FREE ömürlük tarama; 'sites' = onboarding). Silinirse kota sıfırlanır.
const PERMANENT_PERIOD_KEYS = new Set(['lifetime', 'sites']);

/**
 * Aylık (YYYY-MM) usageEvent'lerden `cutoff`'tan eskileri siler; kalıcı markerleri
 * (lifetime/sites) korur. fakePrisma `notIn` desteklemediğinden JS-filter + id ile sil.
 */
async function pruneOldUsageEvents(cutoff, prismaClient) {
  const rows = await prismaClient.usageEvent.findMany({
    where: { createdAt: { lt: cutoff } },
    select: { id: true, periodKey: true },
  });
  const deletable = rows.filter((r) => !PERMANENT_PERIOD_KEYS.has(r.periodKey)).map((r) => r.id);
  if (!deletable.length) return 0;
  const res = await prismaClient.usageEvent.deleteMany({ where: { id: { in: deletable } } });
  return res.count;
}

/**
 * Tüm saklama temizliğini çalıştırır. Pencereler/keepN enjekte edilebilir
 * (env testte donuk). Tek hata diğer tabloları engellemez (her biri ayrı yakalanır);
 * özet sayaçları döner.
 * @returns {Promise<{referralDeleted,aiCrawlDeleted,serpRankDeleted,technicalCrawlDeleted,citationMetricDeleted,usageEventDeleted,usageReservationDeleted,workspaceInviteDeleted,sharedReportDeleted,errors:string[]}>}
 */
export async function runRetention({
  now = Date.now(),
  beaconDays = env.BEACON_RETENTION_DAYS,
  serpDays = env.SERP_RETENTION_DAYS,
  crawlDays = env.CRAWL_RETENTION_DAYS,
  metricKeep = env.METRIC_RETENTION_KEEP,
  usageDays = env.USAGE_RETENTION_DAYS,
  auditDays = env.AUDIT_LOG_RETENTION_DAYS,
  prismaClient = prisma,
} = {}) {
  const out = {
    referralDeleted: 0,
    aiCrawlDeleted: 0,
    serpRankDeleted: 0,
    technicalCrawlDeleted: 0,
    citationMetricDeleted: 0,
    usageEventDeleted: 0,
    usageReservationDeleted: 0,
    workspaceInviteDeleted: 0,
    sharedReportDeleted: 0,
    auditLogDeleted: 0,
    errors: [],
  };

  const tasks = [
    ['beacon', async () => {
      const r = await pruneOldAttributionHits({ retentionDays: beaconDays, now });
      out.referralDeleted = r.referralDeleted;
      out.aiCrawlDeleted = r.crawlDeleted;
    }],
    ['serpRankCheck', async () => {
      const r = await prismaClient.serpRankCheck.deleteMany({ where: { checkedAt: { lt: ageCutoff(now, serpDays) } } });
      out.serpRankDeleted = r.count;
    }],
    ['technicalCrawl', async () => {
      const r = await prismaClient.technicalCrawl.deleteMany({ where: { checkedAt: { lt: ageCutoff(now, crawlDays) } } });
      out.technicalCrawlDeleted = r.count;
    }],
    ['citationMetric', async () => {
      out.citationMetricDeleted = await pruneCitationMetricsKeepLatest(metricKeep, prismaClient);
    }],
    ['usageEvent', async () => {
      // Aylık eventler (lifetime/sites kalıcı markerler hariç).
      out.usageEventDeleted = await pruneOldUsageEvents(ageCutoff(now, usageDays), prismaClient);
    }],
    ['usageReservation', async () => {
      // Yalnız terminal (CONSUMED/RELEASED) eski kayıtlar; RESERVED canlı/sweep'e ait → dokunma.
      const r = await prismaClient.usageReservation.deleteMany({
        where: { status: { in: ['CONSUMED', 'RELEASED'] }, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.usageReservationDeleted = r.count;
    }],
    ['workspaceInvite', async () => {
      // Süresi dolmuş davetler (kullanılmış veya kullanılmamış) → birikmesin.
      const r = await prismaClient.workspaceInvite.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
      out.workspaceInviteDeleted = r.count;
    }],
    ['sharedReport', async () => {
      // Süresi dolmuş paylaşılan raporlar (anonim lead-magnet dahil; expiresAt'lı olanlar).
      const r = await prismaClient.sharedReport.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
      out.sharedReportDeleted = r.count;
    }],
    ['auditLog', async () => {
      // Güvenlik denetim izi: AUDIT_LOG_RETENTION_DAYS'ten eski kayıtlar (KVKK süreli saklama).
      out.auditLogDeleted = await pruneAuditLogs({ retentionDays: auditDays, now, db: prismaClient });
    }],
  ];

  for (const [name, run] of tasks) {
    try {
      await run();
    } catch (err) {
      out.errors.push(`${name}: ${err.message}`);
    }
  }

  return out;
}

export default { runRetention };
