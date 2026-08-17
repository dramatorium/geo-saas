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
const DLQ_BACKLOG_ALERT = 100; // kalan park-işi bunu aşarsa uyar (sağlayıcı kesintisi sinyali)

function ageCutoff(now, days) {
  return new Date(now - days * DAY);
}

// Tarama sayfa boyutu: tabloyu bir kerede belleğe almamak için.
const SCAN_PAGE_SIZE = 1000;
// Silme parçası: `id: { in: [...] }` tek sorguda parametreye dönüşür ve
// PostgreSQL'in bağlanabilir parametre tavanı 65535'tir. Tavanı aşan tek bir
// deleteMany ÇALIŞMAZ (hata verir) — yani bu yalnız hız değil, doğruluk sınırı.
const DELETE_CHUNK_SIZE = 1000;

/**
 * `findMany`'yi skip/take ile sayfalayarak gezer, her satırı `onRow`'a verir.
 * Tabloyu tek seferde belleğe ALMAZ — tepe bellek sayfa boyutuyla sınırlı kalır.
 *
 * ⚠️ İKİ KURAL — ikisi de OFFSET sayfalamanın doğasından gelir:
 *
 * 1. **`orderBy` TOPLAM (deterministik) sıralama vermeli.** Yalnız `scannedAt desc`
 *    gibi eşitlik barındıran bir alanla sıralamak YETMEZ: eşit değerli satırların
 *    birbirine göre sırası PostgreSQL'de tanımsızdır ve sorgudan sorguya değişebilir.
 *    Sayfa sınırına denk gelirse satır ATLANIR ya da İKİ KEZ görünür. İki kez görünen
 *    satır tenant sayacını şişirip korunması gereken bir kaydı sildirebilir → VERİ KAYBI.
 *    Bu yüzden çağıranlar benzersiz bir kolonu (id) tie-breaker olarak eklemek ZORUNDA.
 *    (Tek `findMany` yapan eski sürümde bu risk yoktu — tutarlı tek anlık görüntüydü.)
 *
 * 2. **Tarama sırasında SİLME YAPILMAMALI:** offset, altından satır silinirse kayar.
 *    Bu yüzden çağıranlar önce id biriktirip taramadan SONRA siler.
 *
 * NOT: `test/helpers/fakePrisma.js` `_order`'da yalnız İLK orderBy anahtarını kullanır,
 * yani tie-breaker'ı yok sayar. Testte etkisiz, gerçek Prisma'da belirleyici — bu
 * kuralı test değil, bu yorum ve çağıranların orderBy'ı korur.
 */
async function scanPaged(model, { where, select, orderBy }, onRow) {
  for (let skip = 0; ; skip += SCAN_PAGE_SIZE) {
    // eslint-disable-next-line no-await-in-loop
    const page = await model.findMany({ where, select, orderBy, skip, take: SCAN_PAGE_SIZE });
    for (const row of page) onRow(row);
    if (page.length < SCAN_PAGE_SIZE) return;
  }
}

/** id listesini parçalara bölerek siler; silinen toplam sayıyı döndürür. */
async function deleteInChunks(model, ids) {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
    // eslint-disable-next-line no-await-in-loop
    const res = await model.deleteMany({ where: { id: { in: chunk } } });
    deleted += res.count;
  }
  return deleted;
}

/**
 * CitationMetric: tenant başına en yeni `keepN` satırı korur, gerisini siler.
 *
 * ⚠️ ESKİDEN: filtresiz tek `findMany` → TÜM tenant'ların BÜTÜN tablosu belleğe
 * geliyordu. Bu tablo her taramada büyür; temizlik işi zaten tam da o yüzden var,
 * yani en çok ihtiyaç duyulduğu anda en çok bellek harcıyordu. Silme de tek
 * `in: [...]` idi → 65535 parametre tavanını aşınca komple hata verirdi.
 *
 * ŞİMDİ: sayfalı tarama (tepe bellek = 1 sayfa) + parçalı silme. Sayım mantığı
 * birebir aynı: satırlar `scannedAt desc` geldiği için tenant sayacı sayfalar
 * arasında taşınır ve eşiği aşan her satır silinebilir sayılır.
 */
async function pruneCitationMetricsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const perTenant = new Map();
  const deletable = [];
  await scanPaged(
    prismaClient.citationMetric,
    // `id` tie-breaker ŞART: aynı scannedAt'e sahip satırlar arasında sıra
    // deterministik olsun (bkz. scanPaged kural 1). Sayım semantiği değişmez.
    { select: { id: true, tenantId: true }, orderBy: [{ scannedAt: 'desc' }, { id: 'desc' }] },
    (row) => {
      const count = perTenant.get(row.tenantId) || 0;
      if (count >= keepN) deletable.push(row.id);
      perTenant.set(row.tenantId, count + 1);
    }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.citationMetric, deletable);
}

/**
 * `AnalysisRun`: her koşu için EN YENİ N kaydı tutar, gerisini siler.
 *
 * ⚠️⚠️ NEDEN EKLENDİ (08-17): saklama politikası 7 tabloyu süpürüyordu ve
 *    Studio'nun 10 tablosunun HİÇBİRİ listede yoktu. `AnalysisRun` her sayfa
 *    analizinde ve her site-graph koşusunda satır ekliyor ve hiç temizlenmiyordu.
 *    Boyut sorunu sıradan değil: SITE kapsamlı bir koşu `documentFingerprints`,
 *    `pageRanks` ve `clickDepths` alanlarını 5000 sayfaya kadar TEK bir JSON
 *    kolonunda saklıyor, yani koşu başına megabaytlar. Sonsuz büyüyen bir tablo
 *    VPS diskini sessizce doldurur ve belirtisi "veritabanı yavaşladı" olur.
 *
 * ⚠️ SİLME DEĞİL BUDAMA: en yeni N koşu KORUNUYOR çünkü panel güncel analizi
 *    ondan okuyor ve karşılaştırma (snapshot diff) bir öncekine ihtiyaç duyuyor.
 *    Yaşa göre silmek tek başına yanlış olurdu: aylardır analiz edilmemiş bir
 *    sayfanın TEK koşusu da eskidir ve silinirse panel o sayfayı "hiç analiz
 *    edilmemiş" gösterir.
 *
 * ⚠️ GRUPLAMA `scope` + hedef: DOCUMENT koşuları sayfa başına, SITE koşuları
 *    tenant başına sayılıyor. Tek sayaçla saymak, çok sayfalı bir tenant'ta site
 *    grafiğinin tek koşusunu bile silebilirdi.
 *
 * ⚠️ `DeploymentVerification` BİLEREK BUDANMIYOR: o tablo bu ürünün DENETİM
 *    ARTEFAKTI ("bu içerik gerçekten canlıya çıktı mı" sorusunun kaydı) ve
 *    dağıtım kaydı durdukça karşılığı da durmalı. Dağıtım silinince zaten
 *    cascade ile gidiyor.
 */
async function pruneAnalysisRunsKeepLatest(keepN, prismaClient) {
  if (!Number.isFinite(keepN) || keepN <= 0) return 0;
  const perGrup = new Map();
  const deletable = [];
  await scanPaged(
    prismaClient.analysisRun,
    // `id` tie-breaker ŞART: aynı startedAt'li satırlarda sıra deterministik olsun.
    { select: { id: true, tenantId: true, documentId: true, scope: true }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }] },
    (row) => {
      const anahtar = `${row.scope}:${row.documentId || row.tenantId}`;
      const count = perGrup.get(anahtar) || 0;
      if (count >= keepN) deletable.push(row.id);
      perGrup.set(anahtar, count + 1);
    }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.analysisRun, deletable);
}

// Kalıcı kota markeri olan periodKey'ler — usageEvent retention'ı bunları ASLA silmez
// ('lifetime' = FREE ömürlük tarama; 'sites' = onboarding). Silinirse kota sıfırlanır.
const PERMANENT_PERIOD_KEYS = new Set(['lifetime', 'sites']);

/**
 * Aylık (YYYY-MM) usageEvent'lerden `cutoff`'tan eskileri siler; kalıcı markerleri
 * (lifetime/sites) korur. fakePrisma `notIn` desteklemediğinden JS-filter + id ile sil.
 */
async function pruneOldUsageEvents(cutoff, prismaClient) {
  // Sayfalı: eski usageEvent yığını da tek seferde belleğe alınmamalı.
  // Silme parçalı: tek `in: [...]` 65535 parametre tavanını aşabilir.
  const deletable = [];
  await scanPaged(
    prismaClient.usageEvent,
    // orderBy YOKSA sayfalar arası sıra hiç garanti değildir → `id` ile toplam sıra.
    { where: { createdAt: { lt: cutoff } }, select: { id: true, periodKey: true }, orderBy: { id: 'asc' } },
    (row) => { if (!PERMANENT_PERIOD_KEYS.has(row.periodKey)) deletable.push(row.id); }
  );
  if (!deletable.length) return 0;
  return deleteInChunks(prismaClient.usageEvent, deletable);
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
  /* ⚠️ SAYIYA göre, güne göre DEĞİL: yaşa göre silmek, aylardır analiz
     edilmemiş bir sayfanın TEK koşusunu da siler ve panel o sayfayı "hiç analiz
     edilmemiş" gösterir. 5 = güncel koşu + karşılaştırma için birkaç geçmiş. */
  analysisKeep = Number(env.ANALYSIS_RUN_KEEP) || 5,
  dlqDays = Number(env.DLQ_RETENTION_DAYS) || 30,
  dlqQueue = null, // BullMQ DLQ kuyruğu (worker'dan enjekte; testte stub/null) — Redis'i statik import ETME
  dlqAlert = null, // (info)=>void: park birikimi eşik üstündeyse uyar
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
    analysisRunDeleted: 0,
    refreshTokenDeleted: 0,
    authTokenDeleted: 0,
    jobTrackerDeleted: 0,
    anomalyLogDeleted: 0,
    dlqDeleted: 0,
    dlqRemaining: 0,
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
    ['analysisRun', async () => {
      // Studio analiz koşuları: sayfa/site başına en yeni N kayıt kalır.
      out.analysisRunDeleted = await pruneAnalysisRunsKeepLatest(analysisKeep, prismaClient);
    }],
    ['refreshToken', async () => {
      /* ⚠️⚠️ SÜRESİ DOLMUŞ oturum jetonları (08-17'de eklendi). Her girişte bir
         satır açılıyor, iptal `updateMany` ile İŞARETLEYEREK yapılıyor ve
         hiçbir satır SİLİNMİYORDU: tablo giriş sayısıyla sonsuz büyüyor.
         ⚠️ YALNIZ `expiresAt` geçmiş olanlar. Bu sınır güvenlik için ŞART:
            jeton ailesi rotasyonu, sunulan bir jetonun DAHA ÖNCE döndürülmüş
            olduğunu görünce tüm aileyi iptal ediyor (yeniden kullanım
            tespiti). Süresi DOLMAMIŞ bir satırı silmek o tespiti kör ederdi.
            Süresi dolmuş jeton zaten her koşulda reddediliyor, yani silmek
            hiçbir kapıyı zayıflatmıyor.
         ⚠️ `usageDays` kadar ek pay bırakılıyor: olay sonrası inceleme için
            kısa bir kuyruk kalsın. */
      const r = await prismaClient.refreshToken.deleteMany({
        where: { expiresAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.refreshTokenDeleted = r.count;
    }],
    ['authToken', async () => {
      /* ⚠️ Şifre sıfırlama / e-posta doğrulama jetonları. Aynı gerekçe: süresi
         dolmuş olanlar zaten reddediliyor, saklamanın bir faydası yok ve
         kullanılmış jeton hash"lerini süresiz tutmak gereksiz bir yüzey. */
      const r = await prismaClient.authToken.deleteMany({
        where: { expiresAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.authTokenDeleted = r.count;
    }],
    ['jobQueueTracker', async () => {
      /* ⚠️⚠️ İş izleme kayıtları. HER tarama, HER AI üretimi, HER boost bir satır
         açıyor ve hiçbiri silinmiyordu; bu tablo en hızlı büyüyenlerden.
         ⚠️ YALNIZ UÇ DURUMDAKİLER siliniyor: PENDING ve ACTIVE satırlar
            UÇUŞTAKİ işler, silmek panelin "şu an ne çalışıyor" görünümünü
            bozardı. PAUSED de bırakılıyor: o bir KARAR bekliyor.
         ⚠️ SKIPPED de siliniyor ama COMPLETED ile aynı kovaya konmuyor demek
            değil: ikisi de UÇ durum, ikisi de yaşa göre gidiyor. */
      const r = await prismaClient.jobQueueTracker.deleteMany({
        where: { status: { in: ['COMPLETED', 'FAILED', 'SKIPPED'] }, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.jobTrackerDeleted = r.count;
    }],
    ['anomalyLog', async () => {
      /* ⚠️ YALNIZ ÇÖZÜLMÜŞ anomaliler. Çözülmemiş olanlar hâlâ EYLEM BEKLİYOR;
         yaşına bakarak silmek, kullanıcının hiç görmediği bir sorunu sessizce
         yok etmek olurdu. */
      const r = await prismaClient.anomalyLog.deleteMany({
        where: { resolved: true, createdAt: { lt: ageCutoff(now, usageDays) } },
      });
      out.anomalyLogDeleted = r.count;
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

  // DLQ (park kuyruğu): tüketici worker'ı YOK + removeOnComplete/Fail:false → sınırsız
  // büyür (sağlayıcı kesintisinde Redis şişer). dlqQueue verildiyse X günden eski
  // park-işlerini discard et + kalan birikimi raporla/uyar. (Worker'dan enjekte; statik
  // Redis importu yok → retention DB-testi ağsız kalır.)
  if (dlqQueue) {
    tasks.push(['dlq', async () => {
      const graceMs = dlqDays * DAY;
      let removed = 0;
      for (const type of ['wait', 'failed', 'completed', 'delayed', 'paused']) {
        try {
          const ids = await dlqQueue.clean(graceMs, 1000, type);
          removed += Array.isArray(ids) ? ids.length : 0;
        } catch { /* bu durum tipi yoksa/desteklenmiyorsa geç */ }
      }
      out.dlqDeleted = removed;
      try { out.dlqRemaining = await dlqQueue.count(); } catch { /* sayım kritik değil */ }
      if (out.dlqRemaining > DLQ_BACKLOG_ALERT && typeof dlqAlert === 'function') {
        await dlqAlert({ remaining: out.dlqRemaining, cleaned: out.dlqDeleted });
      }
    }]);
  }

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
