/**
 * Günlük tarama nöbeti: YALNIZ paketinde `taramaSikligi: 'GÜNLÜK'` yazan
 * workspace'ler için (bugün: SEO + AI SEO Paketi Pro, ₺20.000/ay).
 *
 * ⚠️⚠️ NEDEN VAR: paket "günlük otomatik tarama" satıyordu ama zamanlayıcıda tek
 *    bir HAFTALIK cron vardı (`agentHeartbeat`), yani vaat karşılıksızdı. Bu dosya
 *    o boşluğu kapatıyor: haftalık nöbetin AĞIR işlerini (rapor, e-posta, boost
 *    doğrulama, retention) TEKRARLAMAZ; yalnız tenant'ın atıf taramasını kuyruğa
 *    alır. Günlük rapor/e-posta üretmek hem gereksiz maliyet hem spam olurdu.
 * ⚠️ Rakipler günlük taranmaz: rakip taraması tenant başına N kat maliyet ekliyor
 *    ve rakip skoru günlük oynamıyor; haftalık nöbet onu zaten kapsıyor.
 * ⚠️ BullMQ/Redis'i BU DOSYA import ETMİYOR (`enqueueScan` dışarıdan enjekte
 *    edilir), böylece testte Redis'siz koşabiliyor. `agentHeartbeat` bunu
 *    `enqueueCitationScan` ile bağlar. Aynı gerekçe `scheduledCitationScan.js`te de var.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getWorkspacePlanAccess } from '../billing/planLimits.js';
import { enqueueScheduledCitationScan } from './scheduledCitationScan.js';

/* Aynı tenant için son X saatte tarama kuyruğa alındıysa/ölçüldüyse bugünkü
   günlük tarama ATLANIR. 20 saat: cron 24 saatte bir çalışıyor, pencere biraz
   dar tutulmalı ki saat kayması (yaz saati/gecikmiş kuyruk) bir günü düşürmesin.
   Bu aynı zamanda idempotency: cron iki kez tetiklenirse ikinci tur iş açmaz. */
const DEDUPE_SAAT = 20;

/**
 * @param {object}   opts
 * @param {Function} opts.enqueueScan          BullMQ enqueue fonksiyonu (zorunlu).
 * @param {number}   [opts.dedupeHours]        Tekrar-tarama penceresi (saat).
 * @param {number}   [opts.now]                Şimdi (ms); test için.
 * @param {object}   [opts.db]                 Prisma istemcisi; test için.
 * @returns {Promise<{kuyruga:number, atlanan:number, hata:number, gunlukWorkspace:number}>}
 */
export async function runDailyScanHeartbeat({
  enqueueScan,
  dedupeHours = DEDUPE_SAAT,
  now = Date.now(),
  db = prisma,
} = {}) {
  const ozet = { kuyruga: 0, atlanan: 0, hata: 0, gunlukWorkspace: 0 };
  if (typeof enqueueScan !== 'function') {
    throw new Error('daily scan heartbeat: enqueueScan gerekli');
  }

  const tenants = await db.tenant.findMany({ where: { isActive: true } });
  // Workspace'siz tenant = ADMIN/pilot → paketi yok, günlük taramaya girmez.
  const workspaceIds = [...new Set(tenants.map((t) => t.workspaceId).filter(Boolean))];
  if (!workspaceIds.length) return ozet;

  const gunlukWorkspaceIds = new Set();
  for (const workspaceId of workspaceIds) {
    try {
      const access = await getWorkspacePlanAccess(workspaceId, { db });
      /* Paket övergüsü olmayan (kademe) workspace her zaman HAFTALIK → atlanır.
         ⚠️ `otomatikAiTaramasi` KOŞULU DA VAR (08-14 ürün kararı): bu nöbet ATIF
            taraması kuyruğa alıyor, yani ölçümü TALEP ÜZERİNE satan bir pakette
            koşmamalı (`seo-danismanlik`: ölçüm var, otomatiği yok). Bugün GÜNLÜK
            yalnız Kurumsal'da ve orada otomatik tarama da var, yani bu satır
            BUGÜN hiçbir şeyi değiştirmiyor; ileride "günlük SEO taraması" satan
            bir paket eklenirse sessizce ücretli atıf taraması açmasın diye
            duruyor (üçüncü savunma: kapı işlemcide de var).
            O paket geldiğinde buraya `enqueueSeoCrawl` dalı eklenmeli.
         ⚠️ `aiVisibility` BURADA YETMEZ: SEO paketinde o bayrak `true` (manuel
            ölçüm açık) ve tek başına bakan bir kontrol günlük ücretli taramayı
            açardı. */
      if (access?.limits?.taramaSikligi === 'GÜNLÜK' && access?.limits?.otomatikAiTaramasi === true) {
        gunlukWorkspaceIds.add(workspaceId);
      }
    } catch (err) {
      ozet.hata += 1;
      logger.error('[agent] günlük tarama: plan okunamadı', { workspaceId, error: err.message });
    }
  }
  ozet.gunlukWorkspace = gunlukWorkspaceIds.size;
  if (!gunlukWorkspaceIds.size) return ozet;

  const cutoff = new Date(now - dedupeHours * 60 * 60 * 1000);
  for (const tenant of tenants) {
    if (!gunlukWorkspaceIds.has(tenant.workspaceId)) continue;
    try {
      // İki taraflı dedupe: (1) pencerede zaten bir tarama İŞİ açılmış mı
      // (manuel tarama da sayılır, müşteri az önce taradıysa parayı tekrar yakma),
      // (2) pencerede tamamlanmış bir ölçüm var mı.
      const [sonIs, sonOlcum] = await Promise.all([
        db.jobQueueTracker.findFirst({
          where: { tenantId: tenant.id, jobType: 'CITATION_SCAN', createdAt: { gte: cutoff } },
          orderBy: { createdAt: 'desc' },
        }),
        db.citationMetric.findFirst({
          where: { tenantId: tenant.id, scannedAt: { gte: cutoff } },
          orderBy: { scannedAt: 'desc' },
        }),
      ]);
      if (sonIs || sonOlcum) {
        ozet.atlanan += 1;
        continue;
      }

      const job = await enqueueScheduledCitationScan({
        tenantId: tenant.id,
        workspaceId: tenant.workspaceId,
        competitorId: null,
        enqueueScan,
        reasonPrefix: 'daily-citation-scan',
      });
      // job null = plan zamanlanmış taramaya izin vermiyor (FREE) → sessiz atla.
      if (job) ozet.kuyruga += 1;
      else ozet.atlanan += 1;
    } catch (err) {
      ozet.hata += 1;
      logger.error('[agent] günlük tarama kuyruğa alınamadı', {
        tenantId: tenant.id, workspaceId: tenant.workspaceId, error: err.message,
      });
    }
  }

  logger.info('[agent] günlük tarama nöbeti tamamlandı', ozet);
  return ozet;
}

export default { runDailyScanHeartbeat };
