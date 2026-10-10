/**
 * Dashboard Controller — frontend için toplanmış metrikler.
 * CitationMetric + AssetCache + JobQueueTracker üzerinden özetler üretir.
 */

import prisma from '../services/db/prisma.js';
import { shortError } from '../services/jobErrorView.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  completeMetrics,
  latestCompleteMetric,
  comparableScoreSeries,
  detectQuerySetDrift,
  summarizeMetricCoverage,
} from '../services/citation/measurement.js';

/* ——— EKSİK KAPSAMLI TARAMA DA GÖSTERİLİR (2026-09-19 kullanıcı kararı) ———
 * İSTEK: "ai taraması yaptığında 1 ai motoru eksik ölçerse bile sonuçları göster".
 *
 * ⚠️⚠️ ÖNCEKİ DAVRANIŞ: skor ve son tarama zamanı `latestCompleteMetric` ile
 *    seçiliyordu. Bir motor kotaya takılınca (SerpApi, xAI, OpenAI) yeni tarama
 *    kaydediliyor ama panelde GÖRÜNMÜYOR, müşteri bir önceki taramanın skorunu
 *    ve tarihini görüyordu. Yani "taramam çalışmadı" sanıyordu; oysa çalışmıştı.
 *
 * ⚠️⚠️ TRENDE VE KARŞILAŞTIRMAYA KARIŞTIRMA. 2026-06-17'de OpenAI kotası bitti
 *    ve skor %38'den %20'ye "düştü"; düşüş sahteydi, motor seti değişmişti.
 *    Bu yüzden `scoreTrend` ve `comparableDelta` HÂLÂ yalnız tam kapsamlı
 *    ölçümlerden hesaplanıyor. Değişen tek şey: EN SON ÖLÇÜMÜN gösterilmesi,
 *    ve yanında kapsamının açıkça bildirilmesi.
 *
 * ⚠️ `coverage` alanı olmadan bu değişiklik YANLIŞ OLURDU: eksik ölçümü tam
 *    ölçüm gibi sunmak, tam da kaçındığımız şey. Panel bu alana bakıp rozet
 *    basmak zorunda.
 */
function sonOlcumOzeti(metrikler) {
  const list = Array.isArray(metrikler) ? metrikler : [];
  const son = list[0] || null;
  if (!son) return { son: null, coverage: null };
  const kapsam = summarizeMetricCoverage(son);
  return {
    son,
    coverage: {
      complete: kapsam.complete,
      /* Motor adları: "hangi motor ölçemedi" sorusu panelde cevaplanabilsin.
         Sayı tek başına yetmiyor (08-28 anomali dersi). */
      failedEngines: kapsam.failedEngines || [],
      measuredEngines: kapsam.completedEngines || [],
      enabledEngines: kapsam.configuredEngines || [],
    },
  };
}
import { computeDeployNudge } from '../services/boost/deployStatus.js';
/* "Site değişti ama Boost işlenmedi" kaydını API şekline çeviren TEK eşleyici;
   insights ucu da aynısını kullanıyor (iki uç tek sözleşme). */
import { tenantIcerikBloku } from '../services/boost/contentMonitor.js';
import { getTenantPlanAccess } from '../services/billing/planLimits.js';
import { atlamaCoz } from '../services/queue/jobSkip.js';

/** GET /api/dashboard/overview — genel bakış. */
export async function overview(req, res) {
  const [tenantTotal, tenantActive, assetTotal, jobsByStatus, metricCandidates] = await Promise.all([
    prisma.tenant.count(),
    prisma.tenant.count({ where: { isActive: true } }),
    prisma.assetCache.count(),
    prisma.jobQueueTracker.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.citationMetric.findMany({
      orderBy: { scannedAt: 'desc' },
      take: 100,
      include: { tenant: { select: { name: true, url: true } } },
    }),
  ]);
  const latestMetrics = completeMetrics(metricCandidates).slice(0, 10);

  res.status(200).json({
    error: false,
    tenants: { total: tenantTotal, active: tenantActive },
    assets: { total: assetTotal },
    jobs: jobsByStatus,
    latestMetrics,
  });
}

/** GET /api/dashboard/tenants/:id — tek tenant detayı. */
export async function tenantDashboard(req, res) {
  const { id } = req.params;
  const tenant = await prisma.tenant.findUnique({ where: { id } });
  if (!tenant) {
    throw new AppError('Tenant bulunamadı.', 404);
  }

  const [metrics, assets, latestReport, openAnomalies, planAccess] = await Promise.all([
    prisma.citationMetric.findMany({
      where: { tenantId: id },
      orderBy: { scannedAt: 'desc' },
      take: 30,
    }),
    prisma.assetCache.findMany({
      where: { tenantId: id },
      select: { assetType: true, version: true, updatedAt: true },
    }),
    prisma.weeklyReport.findFirst({ where: { tenantId: id }, orderBy: { createdAt: 'desc' } }),
    prisma.anomalyLog.findMany({
      where: { tenantId: id, resolved: false },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    // Etkin plan erişimi = kademe + satın alınan paketin övergüsü (workspace'siz
    // tenant = admin/pilot → adminOwned). Kademeye bakan eski sürüm "SEO
    // Danışmanlığı" müşterisine injector kurulumunu açıyordu.
    getTenantPlanAccess(tenant),
  ]);

  const validMetrics = completeMetrics(metrics);
  /* ⚠️ `sonTamOlcum` DURUYOR ama artık skor için kullanılmıyor: rakip anılmaları
     ve trend gibi KARŞILAŞTIRMALI alanlar hâlâ ondan okunuyor. */
  const sonTamOlcum = latestCompleteMetric(validMetrics);
  const { son: latest, coverage: sonKapsam } = sonOlcumOzeti(metrics);
  /* Trend TAM ölçümlerden: eksik kapsamlı bir nokta seriye girerse grafik sahte
     düşüş gösterir (gerekçe dosyanın başındaki nota yazılı). */
  const scoreTrend = validMetrics
    .map((m) => ({ score: m.score, scannedAt: m.scannedAt }))
    .reverse();

  res.status(200).json({
    error: false,
    /* ⚠️ `ga4ApiSecretEnc` AYIKLANIYOR (08-17): bu uç tenant satırını HAM
       döndürüyordu. Kardeş uçlar (`getTenant`, `updateTenantProfile`) kuralı
       zaten uyguluyor ve yorumlarında "Secret'ı ASLA döndürme" yazıyor. */
    tenant: (({ ga4ApiSecretEnc, ...rest }) => rest)(tenant),
    currentScore: latest?.score ?? null,
    currentScanAt: latest?.scannedAt ?? null,
    /* null = hiç ölçüm yok. `complete:false` = ölçüm var ama bir ya da daha
       fazla motor cevap veremedi; panel bunu YAZMAK zorunda. */
    currentCoverage: sonKapsam,
    scoreTrend,
    /* ⚠️ Rakip anılmaları son TAM ölçümden: eksik kapsamda rakip sayıları da
       eksik motorlarla hesaplanıyor ve "rakip geriledi" yanılgısı üretiyor. */
    competitorMentions: sonTamOlcum?.competitorMentions ?? {},
    assets,
    latestReport,
    openAnomalies,
    planAccess: {
      plan: planAccess.plan,
      packageId: planAccess.packageId,
      limits: planAccess.limits,
      // Injector tenant'ın workspace planı + PAKETİYLE kapılanır (edge runtime rol
      // göremez). Workspace'siz tenant = admin/pilot → izinli
      // (assertTenantInjectorAccess ile AYNI kural). Dashboard ile edge tutarlı.
      injectorAllowed: planAccess.adminOwned || Boolean(planAccess.limits.injector),
    },
  });
}

/**
 * GET /api/dashboard/operations — son işlemler (onboarding/tarama/karşılaştırma).
 * ADMIN tüm işleri görür; CLIENT yalnız kendi workspace'inin işlerini. Canlı
 * ilerleme için frontend bunu yoklar.
 */
/** errorLog'un ilk anlamlı satırını kısaltıp döndürür (stack dökme). */
// ⚠️ `shortError` 08-17'de `services/jobErrorView.js`e taşındı: aynı kural
//    `tenantController`da da gerekiyordu ve ikinci kopya yazmak bu depodaki
//    "tek kural iki yerde" sınıfını üretirdi.

/* İşin BİTİŞ SONUCU (durumdan ayrı): 'OK' üretti · 'SKIPPED' plan/kota kararıyla
   hiç üretmedi · 'FAILED' patladı/duraklatıldı. */
const IS_SONUCU = Object.freeze({ OK: 'OK', SKIPPED: 'SKIPPED', FAILED: 'FAILED' });

export async function operations(req, res) {
  const isAdmin = req.user?.role === 'ADMIN';
  const where = isAdmin ? {} : { workspaceId: req.user?.workspaceId || '__none__' };

  const jobs = await prisma.jobQueueTracker.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    take: 20,
    include: { tenant: { select: { name: true, url: true } } },
  });

  res.status(200).json({
    error: false,
    operations: jobs.map((j) => {
      /* ⚠️⚠️ ATLANDI ≠ HATA. Plan/kota kapısı kapalıyken iş başarıyla bitiyor
         (fırlatmıyor, `attempts:5` beş kez tekrarlamasın) ve izleyiciye COMPLETED
         yazılıyordu: izlemede hiç üretim yapılmamış hafta üretilmiş haftadan
         ayırt edilemiyordu. `hasError` false kalır, panel kırmızı hata satırı
         BASMAMALI.
         ⚠️ SATIRIN TAMAMI GEÇİLİYOR, `errorLog` DEĞİL: `atlamaCoz` artık önce
            kalıcı kolonlara (`status:'SKIPPED'` + `skipCode`/`skipReason`) bakıyor,
            yoksa eski `ATLANDI::` damgasına düşüyor. Yalnız damgayı geçen eski
            çağrı, damga bir gün kaldırıldığında paneli SESSİZCE "OK"a çevirirdi. */
      const atlama = atlamaCoz(j);
      const bozuk = j.status === 'FAILED' || j.status === 'PAUSED';
      return {
        id: j.id,
        jobType: j.jobType,
        status: j.status,
        // eslint-disable-next-line no-nested-ternary
        outcome: atlama ? IS_SONUCU.SKIPPED : (bozuk ? IS_SONUCU.FAILED : IS_SONUCU.OK),
        skipped: Boolean(atlama),
        skipCode: atlama?.kod || null,
        skipReason: atlama?.sebep || null,
        skipLabel: atlama?.etiket || null,
        context: j.context || null,
        tenantId: j.tenantId,
        tenantName: j.tenant?.name || null,
        hasError: Boolean(j.errorLog) && !atlama,
        error: atlama ? null : shortError(j.errorLog),
        createdAt: j.createdAt,
        updatedAt: j.updatedAt,
      };
    }),
  });
}

function groupByTenant(rows) {
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.tenantId)) m.set(r.tenantId, []);
    m.get(r.tenantId).push(r);
  }
  return m;
}

/**
 * GET /api/dashboard/portfolio — ajans portföy panosu (#6): workspace'in TÜM
 * tenant'ları tek ekranda (skor, karşılaştırılabilir trend, son tarama, deploy/drift
 * uyarısı). Toplu sorgu → N+1 yok. ADMIN → tümü, CLIENT → kendi workspace'i.
 */
export async function getPortfolio(req, res) {
  const where = req.user?.role === 'ADMIN' ? {} : { workspaceId: req.user?.workspaceId || '__none__' };
  const tenants = await prisma.tenant.findMany({
    where, orderBy: { createdAt: 'desc' }, take: 200,
    select: {
      id: true, slug: true, name: true, url: true, logoUrl: true, businessType: true, trackedQueries: true,
      /* ⚠️ AÇIK `select` TUZAĞI (08-14): "site değişti ama Boost işlenmedi" kaydı
         yalnız tenant detayında (`GET /insights/:id`) taşınıyordu; portföy LİSTESİ
         bu dört kolonu seçmediği için satır bazında rozet basılamıyordu. Yani
         5 siteli ajans, hangi sitenin plan yüzünden beklediğini ancak siteleri
         tek tek açarak görebiliyordu. Alanlar `tenantIcerikBloku` ile AYNI
         eşleyiciden geçiyor: iki uç aynı sözleşmeyi konuşsun. */
      siteContentBlockReason: true,
      siteContentBlockDetail: true,
      siteContentBlockAt: true,
      siteContentBlockHash: true,
    },
  });
  if (!tenants.length) return res.status(200).json({ error: false, tenants: [], count: 0 });

  const ids = tenants.map((t) => t.id);

  /* ⚠️⚠️ PENCERE TENANT BAŞINA, GLOBAL DEĞİL (08-17 hata düzeltmesi).
     Eskiden tek sorgu `take: 1500` ile çekiyordu ve sıralama
     `[{tenantId asc}, {scannedAt desc}]` idi: pencere GLOBAL uygulandığı için
     1500. satırdan sonra bloğu başlayan tenant'lar SIFIR satır alıyordu.
     Eşik `METRIC_RETENTION_KEEP = 200` ile yalnız 8 olgun site (8×200 = 1600).
     `Tenant.id` cuid, yani `tenantId asc` ≈ eklenme sırası: kesilen taraf EN
     YENİ siteler, portföy listesinin en üstündekiler.
     Ölçüldü: 12 site × 200 taramada son dördü `score: null` + `lastScanAt: YOK`
     dönüyordu, yani ajans ödediği sitelerini "hiç taranmamış" görüyordu. Veri
     kaybı değil, GÖRÜNMEZLİK; ve deterministik olduğu için hep AYNI siteler.
     Panelin "tarama tamamlandı" yoklaması da `lastScanAt` değişimine baktığı
     için o sitelerde asla ateşlenmiyordu.
     ⚠️ Aynı hata `boostRun` (take: 1000) ve `anomalyLog` (take: 1000) için de
        geçerliydi: 1000 yeni run'ı olan bir site, ikinci sitenin dağıtımını
        "hiç varlık üretilmemiş" gösteriyordu.
     ⚠️ Tenant başına yalnız 8 metrik KULLANILIYOR (aşağıdaki `.slice(0, 8)`),
        yani bu sorgu hem doğru hem ESKİSİNDEN UCUZ: 1500 satır yerine
        tenant × 8. */
  const PORTFOY_METRIK = 8;
  const PORTFOY_BOOST = 12;

  const [metrikListeleri, boostListeleri, anomalies, dogrulananlar] = await Promise.all([
    Promise.all(ids.map((tid) => prisma.citationMetric.findMany({
      where: { tenantId: tid }, orderBy: { scannedAt: 'desc' }, take: PORTFOY_METRIK,
    }))),
    Promise.all(ids.map((tid) => prisma.boostRun.findMany({
      where: { tenantId: tid }, orderBy: { createdAt: 'desc' }, take: PORTFOY_BOOST,
      select: { tenantId: true, status: true, createdAt: true, verifyNote: true },
    }))),
    // B2: çözülmemiş WARNING/CRITICAL anomalisi olan tenant'lar → portföyde rozet.
    prisma.anomalyLog.findMany({
      where: { tenantId: { in: ids }, resolved: false, severity: { in: ['WARNING', 'CRITICAL'] } },
      select: { tenantId: true }, take: 1000,
    }),
    /* ⚠️⚠️ DOĞRULANMIŞ ARTIŞ SAYACI (2026-10-02 kullanıcı bulgusu). Portföydeki
       "Doğrulanmış Artış" KPI'si panelde SABİT `—` basıyordu ve koddaki yorum
       bunu "portfolio ucunda yok, o yüzden dürüstçe tire" diye gerekçelendiriyordu.
       Gerekçe doğruydu ama eksikti: sayı ucun veremeyeceği bir şey DEĞİL, sadece
       hiç sorulmamıştı. Demo kurgu veriyle dolu olduğu için fark canlıda görünüyordu
       (demoda dolu, gerçek hesapta boş).
       ⚠️ AYRI SORGU, `boostRuns` penceresinden DEĞİL: yukarıdaki sorgu tenant başına
          son 12 koşuyu alıyor ve VERIFIED koşu o pencerenin dışında kalabilir
          (doğrulama deploy'dan 7 gün sonra geliyor, arada yeni koşular birikiyor).
          Pencereli sayım, doğrulaması olan siteyi "yok" gösterirdi.
       ⚠️ SAYIM TENANT BAŞINA DEĞİL GRUPLU: `groupBy` tek sorguda tüm tenant'ları
          veriyor, N+1 yok. */
    prisma.boostRun.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids }, status: 'VERIFIED' },
      _count: { _all: true },
    }),
  ]);
  const metrics = metrikListeleri.flat();
  const boostRuns = boostListeleri.flat();
  const metricsBy = groupByTenant(metrics);
  const boostsBy = groupByTenant(boostRuns);
  const alertSet = new Set(anomalies.map((a) => a.tenantId));
  /* tenantId -> doğrulanmış iyileştirme sayısı (0 yazılmıyor, yoksa yok). */
  const verifiedBy = new Map(dogrulananlar.map((g) => [g.tenantId, g._count?._all || 0]));

  const rows = tenants.map((t) => {
    const tm = (metricsBy.get(t.id) || []).slice(0, 8);
    /* ⚠️⚠️ 2026-09-19: skor ve tarih artık EN SON ölçümden, tam olmasa da.
       Eskiden `latestCompleteMetric` idi ve bir motor düşünce portföy satırı
       bir önceki taramada donuyordu; müşteri taramasının çalışmadığını
       sanıyordu. Gerekçenin tamamı dosyanın başındaki notta. */
    const { son: latest, coverage: sonKapsam } = sonOlcumOzeti(tm);
    const comparable = comparableScoreSeries(tm);
    const drift = detectQuerySetDrift(tm, t.trackedQueries);
    const nudge = computeDeployNudge(boostsBy.get(t.id) || []);
    return {
      id: t.id, slug: t.slug, name: t.name, url: t.url, logoUrl: t.logoUrl, businessType: t.businessType,
      score: latest?.score ?? null,
      lastScanAt: latest?.scannedAt ?? null,
      /* ⚠️ DELTA HÂLÂ TAM ÖLÇÜMLERDEN (`comparableScoreSeries` kendi içinde
         `completeMetrics` süzüyor): skor gösterilebilir, karşılaştırma
         gösterilemez. İkisini aynı kaynağa bağlama. */
      comparableDelta: comparable.available ? comparable.delta : null,
      /* Panel rozeti: eksik kapsamlı ölçümü tam ölçüm gibi göstermemek için. */
      coverage: sonKapsam,
      deployNeeded: nudge.needed,
      deployStatus: nudge.status,
      driftWarning: drift.drifted,
      hasAlert: alertSet.has(t.id),
      /* Bu sitede kaç iyileştirme önce/sonra ölçümüyle doğrulandı (BoostRun
         VERIFIED). Panel portföy KPI'sini bunun toplamından yazıyor; 0 gerçek
         bir cevap, "ölçüm yok" değil. */
      verifiedLiftCount: verifiedBy.get(t.id) || 0,
      /* SÖZLEŞME (panel): `GET /api/v1/insights/:tenantId` içindeki `contentBlock`
         ile BİREBİR AYNI şekil, aynı eşleyici (`tenantIcerikBloku`):
           null · ya da { reason:'PLAN_BLOCKED', detail, detectedAt, limit, contentHash }
         ⚠️ HATA DEĞİL: plan kararı, kırmızı hata satırı olarak basılmamalı. */
      contentBlock: tenantIcerikBloku(t),
    };
  });

  res.status(200).json({ error: false, tenants: rows, count: rows.length });
}

/* Zil listesinin uzunluğu. Sayaç (`unread`) bu sınırdan BAĞIMSIZ: gerçek toplamı
   verir, yoksa "tümünü okundu işaretle" rozette görünmeyen kayıtları da temizler. */
const NOTIFICATION_LIST_LIMIT = 12;

/**
 * GET /api/dashboard/notifications — topbar zili: workspace tenant'larının çözülmemiş
 * ve HENÜZ OKUNMAMIŞ uyarıları (AnomalyLog): rakip geçişi / skor düşüşü /
 * halüsinasyon vb. Sahte YOK. Kapsam getPortfolio ile aynı (ADMIN tümü, CLIENT
 * kendi workspace'i).
 * ⚠️ `readAt: null` filtresi 08-14'te eklendi: "okundu" artık `resolved`'a DEĞİL
 *    `readAt`e yazılıyor (aşağıdaki markNotificationsRead notu).
 */
export async function getNotifications(req, res) {
  const where = req.user?.role === 'ADMIN' ? {} : { workspaceId: req.user?.workspaceId || '__none__' };
  const tenants = await prisma.tenant.findMany({ where, select: { id: true, name: true, url: true } });
  const ids = tenants.map((t) => t.id);
  if (!ids.length) {
    return res.status(200).json({ error: false, notifications: [], unread: 0, listed: 0, hasMore: false });
  }
  const nameById = new Map(tenants.map((t) => [t.id, t.name || t.url || '']));
  const okunmamisKosul = { tenantId: { in: ids }, resolved: false, readAt: null };
  const [anomalies, unread] = await Promise.all([
    prisma.anomalyLog.findMany({
      where: okunmamisKosul,
      orderBy: { createdAt: 'desc' },
      take: NOTIFICATION_LIST_LIMIT,
    }),
    prisma.anomalyLog.count({ where: okunmamisKosul }),
  ]);
  const tone = { CRITICAL: 'neg', WARNING: 'warn', INFO: 'pos' };
  const notifications = anomalies.map((a) => ({
    title: a.description || 'Uyarı',
    tenant: nameById.get(a.tenantId) || '',
    tone: tone[a.severity] || 'accent',
    at: a.createdAt,
  }));
  /* ⚠️ `unread` LİSTE UZUNLUĞU DEĞİL, GERÇEK TOPLAM (08-14 ikinci tur düzeltmesi).
     Liste 12 ile sınırlı; sayaç da 12'de kilitlenince "tümünü okundu işaretle"
     kullanıcının hiç görmediği kayıtları da temizliyordu ve rozet bunu hiç
     söylemiyordu. Artık rozet 40 diyorsa işaretleme de 40 kaydı kapsıyor. */
  res.status(200).json({
    error: false,
    notifications,
    unread,
    listed: notifications.length,
    hasMore: unread > notifications.length,
  });
}

/**
 * POST /api/dashboard/notifications/read — kullanıcının görebildiği (getNotifications
 * ile AYNI kapsam: ADMIN tümü / CLIENT kendi workspace'i) uyarıları OKUNDU işaretler:
 * `readAt` yazar, `resolved`a DOKUNMAZ.
 *
 * ⚠️⚠️ 08-14 DÜZELTMESİ, ETİKET İLE DAVRANIŞ AYRIŞMIŞTI. Bu uç eskiden
 *    `resolved: true` yazıyordu; oysa `resolved:false` koşulu aynı anda ÜÇ yeri
 *    besliyor: (1) zil, (2) portföy uyarı rozeti (`getPortfolio` → `hasAlert`),
 *    (3) tenant ekranındaki anomali afişi. Yani "tümünü okundu işaretle"ye basan
 *    kullanıcı, sorun DEVAM EDERKEN portföydeki uyarı durumunu da siliyordu.
 *    Üstelik `resolved:false` citationScannerProcessor'da anomali tekrar-üretim
 *    dedupe penceresi olarak da kullanılıyor (6sa/24sa) → toplu resolve, aynı
 *    uyarının bir sonraki taramada YENİDEN yazılmasına yol açıyordu.
 *    Artık "okundu" (kullanıcı gördü) ile "çözüldü" (sorun bitti) ayrı alanlar.
 * ⚠️ Kapsam bilerek `resolved:false` ile sınırlı: çözülmüş uyarı zaten zilde yok.
 * ⚠️⚠️ "BİREBİR AYNI KOŞUL" DEĞİLDİ (08-14 ikinci tur bulgusu): zil `take: 12`
 *    ile listeliyor, buradaki `updateMany`de limit yok. 12'den fazla okunmamış
 *    uyarısı olan hesapta kullanıcının HİÇ GÖRMEDİĞİ kayıtlar da `readAt`
 *    alıyordu ve rozet 12'de kilitli olduğu için bunu söylemiyordu bile.
 *    Çözüm işaretlemeyi 12'ye kısmak DEĞİL (düğmenin adı "tümünü"), zilin
 *    sayacını dürüst yapmak oldu: `getNotifications.unread` artık gerçek toplam,
 *    liste ise ilk `NOTIFICATION_LIST_LIMIT` kayıt (`hasMore` ile işaretli).
 *    Yani rozet ne diyorsa bu uç onu işaretliyor. Kaybolan bilgi yok: uyarılar
 *    `resolved` kalmaya devam ediyor (portföy rozeti + tenant afişi sürüyor).
 * Çapraz-workspace izolasyon: yalnız kullanıcının tenant'larına dokunur.
 */
export async function markNotificationsRead(req, res) {
  const where = req.user?.role === 'ADMIN' ? {} : { workspaceId: req.user?.workspaceId || '__none__' };
  const tenants = await prisma.tenant.findMany({ where, select: { id: true } });
  const ids = tenants.map((t) => t.id);
  if (!ids.length) return res.status(200).json({ error: false, updated: 0 });
  const r = await prisma.anomalyLog.updateMany({
    where: { tenantId: { in: ids }, resolved: false, readAt: null },
    data: { readAt: new Date() },
  });
  res.status(200).json({ error: false, updated: r.count });
}

export default { overview, tenantDashboard, operations, getPortfolio, getNotifications, markNotificationsRead };
