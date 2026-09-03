/**
 * Birleşik saklama temizliği (fake DB): runRetention beş tabloyu kırpar —
 * beacon/SERP/teknik crawl YAŞ ile, CitationMetric tenant başına EN YENİ N koru
 * ile. Tablo-bazlı hata izolasyonu da test edilir. services/maintenance/retention.js.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { runRetention } from '../services/maintenance/retention.js';

const T = 'tenant_ret_A';
const T2 = 'tenant_ret_B';
const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 5, 13);
const ago = (d) => new Date(now - d * DAY);

beforeEach(() => prisma.__reset());

test('runRetention: beacon/SERP/teknik crawl yaşa göre, CitationMetric en yeni N koru', async () => {
  // Beacon (createdAt): eski silinir, yeni kalır.
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/y', referrerHost: 'chatgpt.com', createdAt: ago(10) } });
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/e', referrerHost: 'chatgpt.com', createdAt: ago(200) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/y', createdAt: ago(10) } });
  await prisma.aiCrawlHit.create({ data: { tenantId: T, bot: 'gptbot', path: '/e', createdAt: ago(200) } });

  // SERP + teknik crawl (checkedAt): 365g eşiği.
  await prisma.serpRankCheck.create({ data: { tenantId: T, checkedAt: ago(30) } });
  await prisma.serpRankCheck.create({ data: { tenantId: T, checkedAt: ago(400) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(50) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(500) } });

  // CitationMetric: tenant A 5 tarama (keepN=3 → 2 en eski silinir), tenant B 2 (kalır).
  for (let d = 1; d <= 5; d += 1) await prisma.citationMetric.create({ data: { tenantId: T, score: d, scannedAt: ago(d) } });
  for (let d = 1; d <= 2; d += 1) await prisma.citationMetric.create({ data: { tenantId: T2, score: d, scannedAt: ago(d) } });

  const out = await runRetention({ now, beaconDays: 180, serpDays: 365, crawlDays: 365, metricKeep: 3 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.referralDeleted, 1);
  assert.equal(out.aiCrawlDeleted, 1);
  assert.equal(out.serpRankDeleted, 1);
  assert.equal(out.technicalCrawlDeleted, 1);
  assert.equal(out.citationMetricDeleted, 2);

  // Beacon: yeni kaldı.
  assert.equal(prisma.aiReferralHit.rows.length, 1);
  assert.equal(prisma.aiReferralHit.rows[0].path, '/y');
  assert.equal(prisma.aiCrawlHit.rows.length, 1);
  // SERP + crawl: yeni kaldı.
  assert.equal(prisma.serpRankCheck.rows.length, 1);
  assert.equal(prisma.technicalCrawl.rows.length, 1);
  // CitationMetric: A'da en yeni 3 (gün 1,2,3) kaldı; en eski 2 (gün 4,5) gitti. B dokunulmadı.
  const aRows = prisma.citationMetric.rows.filter((r) => r.tenantId === T);
  assert.equal(aRows.length, 3);
  assert.ok(aRows.every((r) => r.score <= 3)); // score=d=gün; küçük gün = yeni = korunan
  assert.equal(prisma.citationMetric.rows.filter((r) => r.tenantId === T2).length, 2);
});

test('runRetention: süresi dolmuş davet + paylaşılan rapor silinir, taze olanlar korunur', async () => {
  const past = new Date(now - DAY);
  const future = new Date(now + DAY);
  prisma.__seed('workspaceInvite', [
    { id: 'inv-old', workspaceId: 'w', tokenHash: 'h1', role: 'CLIENT', expiresAt: past },
    { id: 'inv-new', workspaceId: 'w', tokenHash: 'h2', role: 'CLIENT', expiresAt: future },
  ]);
  prisma.__seed('sharedReport', [
    { id: 'sr-old', token: 'tk1', tenantId: null, data: {}, expiresAt: past },
    { id: 'sr-new', token: 'tk2', tenantId: null, data: {}, expiresAt: future },
  ]);
  const out = await runRetention({ now, metricKeep: 200 });
  assert.equal(out.workspaceInviteDeleted, 1);
  assert.equal(out.sharedReportDeleted, 1);
  assert.ok(prisma.workspaceInvite.rows.find((r) => r.id === 'inv-new'));
  assert.ok(prisma.sharedReport.rows.find((r) => r.id === 'sr-new'));
});

test('runRetention: CitationMetric keepN altındaki tenant dokunulmaz', async () => {
  for (let d = 1; d <= 3; d += 1) await prisma.citationMetric.create({ data: { tenantId: T, score: d, scannedAt: ago(d) } });
  const out = await runRetention({ now, metricKeep: 200 });
  assert.equal(out.citationMetricDeleted, 0);
  assert.equal(prisma.citationMetric.rows.length, 3);
});

test('runRetention: bir tablo hatası diğerlerini engellemez (izolasyon + errors)', async () => {
  await prisma.aiReferralHit.create({ data: { tenantId: T, engine: 'chatgpt', path: '/e', referrerHost: 'chatgpt.com', createdAt: ago(300) } });
  await prisma.technicalCrawl.create({ data: { tenantId: T, checkedAt: ago(500) } });
  await prisma.citationMetric.create({ data: { tenantId: T, score: 1, scannedAt: ago(1) } });

  // serpRankCheck.deleteMany patlasın; beacon (modül prisma) + diğerleri (shim) çalışsın.
  const throwingClient = {
    serpRankCheck: { deleteMany: async () => { throw new Error('boom'); } },
    technicalCrawl: prisma.technicalCrawl,
    citationMetric: prisma.citationMetric,
    usageEvent: prisma.usageEvent,
    usageReservation: prisma.usageReservation,
    workspaceInvite: prisma.workspaceInvite,
    sharedReport: prisma.sharedReport,
    // ⚠️ YENİ RETENTION TABLOSU EKLEYEN BU LİSTEYİ DE GÜNCELLEMELİ. Aksi hâlde
    //    shim'de olmayan tablo `undefined` olur, görev patlar ve bu test
    //    "iki hata" görüp kırılır. Kırılması İYİ: sessizce atlanmasından iyi.
    llmCall: prisma.llmCall,
    analysisRun: prisma.analysisRun,
    refreshToken: prisma.refreshToken,
    authToken: prisma.authToken,
    jobQueueTracker: prisma.jobQueueTracker,
    anomalyLog: prisma.anomalyLog,
    /* 08-19 genişletmesi (hiç budanmayan 11 tablo). Nöbetçi tam da bu yüzden
       kırıldı ve doğru davrandı: yeni görevler eklendiğinde shim'de karşılığı
       olmayan tablo `undefined` olup 8 ek hata üretti.
       ⚠️ `wpDeploymentReceipt` ve `contentDeployment` BUDANMAYAN görevler için
          değil, KORUMA KÜMESİ okumak için burada: `boostRun` budaması makbuzlu
          koşuları, `contentRevision` budaması dağıtımı olan revision'ları bu
          iki tablodan öğreniyor. Listeden çıkarılırsa koruma sessizce ölür. */
    benchmarkingResult: prisma.benchmarkingResult,
    comparisonMetric: prisma.comparisonMetric,
    boostRun: prisma.boostRun,
    wpDeploymentReceipt: prisma.wpDeploymentReceipt,
    contentRevision: prisma.contentRevision,
    contentDeployment: prisma.contentDeployment,
    contentDraft: prisma.contentDraft,
    weeklyReport: prisma.weeklyReport,
    actionProgress: prisma.actionProgress,
  };

  const out = await runRetention({ now, beaconDays: 180, crawlDays: 365, metricKeep: 200, prismaClient: throwingClient });

  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /^serpRankCheck: boom/);
  // Diğer tablolar yine de işlendi.
  assert.equal(out.referralDeleted, 1); // beacon eski silindi
  assert.equal(out.technicalCrawlDeleted, 1);
  assert.equal(out.citationMetricDeleted, 0); // keepN=200 > 1
});

test('runRetention: usage muhasebesi — aylık event + terminal rezervasyon silinir; lifetime/sites + RESERVED korunur', async () => {
  const ue = (id, periodKey, d) => ({ id, workspaceId: 'w1', reservationId: `r-${id}`, operation: 'MANUAL_SCAN', periodKey, amount: 1, reason: 'x', createdAt: ago(d) });
  prisma.__seed('usageEvent', [
    ue('m-old', '2025-01', 400),      // aylık + eski → SİL
    ue('m-new', '2026-06', 10),       // aylık + yeni → KAL
    ue('life', 'lifetime', 400),      // kalıcı marker → KAL (yoksa FREE bedava tarama)
    ue('site', 'sites', 400),         // kalıcı marker → KAL
  ]);
  const ur = (id, status, d) => ({ id, workspaceId: 'w1', operation: 'MANUAL_SCAN', periodKey: '2025-01', amount: 1, reason: 'x', status, createdAt: ago(d) });
  prisma.__seed('usageReservation', [
    ur('consumed-old', 'CONSUMED', 400), // terminal + eski → SİL
    ur('released-old', 'RELEASED', 400), // terminal + eski → SİL
    ur('reserved-old', 'RESERVED', 400), // RESERVED → KAL (sweep'in işi, retention değil)
    ur('consumed-new', 'CONSUMED', 10),  // terminal + yeni → KAL
  ]);

  const out = await runRetention({ now, usageDays: 365 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.usageEventDeleted, 1); // yalnız m-old
  assert.equal(out.usageReservationDeleted, 2); // consumed-old + released-old

  const ueIds = prisma.usageEvent.rows.map((r) => r.id).sort();
  assert.deepEqual(ueIds, ['life', 'm-new', 'site']); // lifetime/sites + yeni korundu
  const urIds = prisma.usageReservation.rows.map((r) => r.id).sort();
  assert.deepEqual(urIds, ['consumed-new', 'reserved-old']); // RESERVED + yeni korundu
});

test('analysisRun: sayfa basina EN YENI N kalir, tek kosulu sayfa korunur', async () => {
  /* ⚠️ Saklama politikasi 7 tabloyu supuruyordu ve Studio'nun 10 tablosunun
     HICBIRI listede yoktu. `AnalysisRun` her sayfa analizinde ve her site-graph
     kosusunda satir ekliyordu; SITE kapsamli kosu `documentFingerprints`,
     `pageRanks` ve `clickDepths` alanlarini 5000 sayfaya kadar TEK JSON kolonda
     sakliyor, yani kosu basina megabaytlar. Sonsuz buyuyen tablo VPS diskini
     sessizce doldurur ve belirtisi "veritabani yavasladi" olur.
     ⚠️ EN KRITIK OZELLIK: yasa gore silmek YANLIS olurdu. Aylardir analiz
        edilmemis bir sayfanin TEK kosusu da eskidir; silinirse panel o sayfayi
        "hic analiz edilmemis" gosterir. O yuzden SAYIYA gore budaniyor. */
  const eskiSayfa = 'doc-eski';
  const cokKosulu = 'doc-cok';

  // Tek kosusu olan ve COK ESKI bir sayfa.
  await prisma.analysisRun.create({
    data: { tenantId: T, documentId: eskiSayfa, scope: 'DOCUMENT', startedAt: ago(900) },
  });

  // Ayni sayfa icin 5 kosu (keepN = 3 verecegiz).
  for (let i = 0; i < 5; i += 1) {
    await prisma.analysisRun.create({
      data: { tenantId: T, documentId: cokKosulu, scope: 'DOCUMENT', startedAt: ago(i + 1) },
    });
  }

  // SITE kapsamli kosular AYRI sayilmali (tek sayacla saymak site grafiginin
  // tek kosusunu bile silebilirdi).
  await prisma.analysisRun.create({ data: { tenantId: T, documentId: null, scope: 'SITE', startedAt: ago(400) } });

  const out = await runRetention({ now, analysisKeep: 3 });

  assert.equal(out.analysisRunDeleted, 2, '5 kosudan 2 tanesi silinmeliydi');

  const kalanlar = prisma.analysisRun.rows;
  assert.ok(
    kalanlar.some((r) => r.documentId === eskiSayfa),
    'tek kosusu olan ESKI sayfanin kaydi silinmis; panel o sayfayi "hic analiz edilmemis" gosterir',
  );
  assert.equal(
    kalanlar.filter((r) => r.documentId === cokKosulu).length, 3,
    'cok kosulu sayfada en yeni 3 kayit kalmaliydi',
  );
  assert.ok(
    kalanlar.some((r) => r.scope === 'SITE'),
    'SITE kapsamli tek kosu silinmis; ayri gruplanmasi gerekiyordu',
  );
});

test('retention SILINMEMESI GEREKENLERI korur (jeton, ucusan is, cozulmemis anomali)', async () => {
  /* ⚠️ Bu testin degeri SILINENLERDE degil, SILINMEYENLERDE. Her kural bir
     guvenlik ya da islevsellik ozelligini koruyor ve o ozellik kaybolursa
     belirtisi cok sonra, baska bir yerde ortaya cikar. */

  // 1) SURESI DOLMAMIS oturum jetonu: silmek jeton-yeniden-kullanim tespitini
  //    KOR EDER (aile rotasyonu, sunulan jetonun daha once dondurulmus oldugunu
  //    gorunce tum aileyi iptal ediyor).
  const kullanici = await prisma.user.create({
    data: { email: 'ret@x.co', password: 'x', role: 'CLIENT', workspaceId: 'ws-ret' },
  });
  await prisma.refreshToken.create({
    data: { userId: kullanici.id, tokenHash: 'taze', family: 'f1', expiresAt: new Date(now + 86400000), createdAt: ago(900) },
  });
  await prisma.refreshToken.create({
    data: { userId: kullanici.id, tokenHash: 'suresi-dolmus', family: 'f1', expiresAt: ago(900), createdAt: ago(900) },
  });

  // 2) UCUSTAKI isler: PENDING ve ACTIVE silinmemeli, panelin "su an ne
  //    calisiyor" gorunumu bozulur.
  await prisma.jobQueueTracker.create({ data: { tenantId: T, jobType: 'SCAN', status: 'PENDING', createdAt: ago(900) } });
  await prisma.jobQueueTracker.create({ data: { tenantId: T, jobType: 'SCAN', status: 'ACTIVE', createdAt: ago(900) } });
  await prisma.jobQueueTracker.create({ data: { tenantId: T, jobType: 'SCAN', status: 'PAUSED', createdAt: ago(900) } });
  await prisma.jobQueueTracker.create({ data: { tenantId: T, jobType: 'SCAN', status: 'COMPLETED', createdAt: ago(900) } });

  // 3) COZULMEMIS anomali: hala EYLEM BEKLIYOR; yasina bakarak silmek,
  //    kullanicinin hic gormedigi bir sorunu sessizce yok etmek olurdu.
  await prisma.anomalyLog.create({ data: { tenantId: T, description: 'cozulmemis', resolved: false, createdAt: ago(900) } });
  await prisma.anomalyLog.create({ data: { tenantId: T, description: 'cozulmus', resolved: true, createdAt: ago(900) } });

  await runRetention({ now, usageDays: 30 });

  const jetonlar = prisma.refreshToken.rows.map((r) => r.tokenHash);
  assert.ok(jetonlar.includes('taze'), 'SURESI DOLMAMIS jeton silindi: yeniden-kullanim tespiti korlesir');
  assert.ok(!jetonlar.includes('suresi-dolmus'), 'suresi dolmus jeton silinmedi');

  const durumlar = prisma.jobQueueTracker.rows.map((r) => r.status).sort();
  assert.deepEqual(durumlar, ['ACTIVE', 'PAUSED', 'PENDING'], 'ucusan ya da karar bekleyen is silinmis');

  const anomaliler = prisma.anomalyLog.rows;
  assert.equal(anomaliler.length, 1);
  assert.equal(anomaliler[0].resolved, false, 'cozulmemis anomali silinmis; kullanici o sorunu hic gormeyecek');
});
