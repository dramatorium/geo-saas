/**
 * SAKLAMA GENİŞLETMESİ (08-19): hiç budanmayan 11 tablonun politikası.
 *
 * Bu dosya METİN TARAMASI YAPMAZ: her politika fakePrisma üzerinde DAVRANIŞSAL
 * olarak doğrulanıyor (kaç satır kaldı, HANGİLERİ kaldı). Sebep basit: bir
 * budayıcı "doğru görünen" bir `where` ile yazılıp yanlış satırı silebilir ve
 * kaynak koda bakan hiçbir kontrol bunu göremez.
 *
 * ⚠️ Testler tarihleri BİRBİRİNDEN FARKLI veriyor. `test/helpers/fakePrisma.js`
 *    `_order`'da yalnız İLK orderBy anahtarını kullanıyor, yani `id`
 *    tie-breaker'ı yok sayıyor; eşit zaman damgası kullansaydık sıralama
 *    ekleme sırasına düşerdi ve test gerçek Prisma'nın davranışını ölçmezdi.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { runRetention } from '../services/maintenance/retention.js';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 7, 19);
const ago = (d) => new Date(now - d * DAY);

/** Yalnız bu dosyanın dokunduğu politikalar koşsun diye kalanları etkisizleştir. */
const KAPALI = {
  now,
  beaconDays: 3650,
  serpDays: 3650,
  crawlDays: 3650,
  metricKeep: 100000,
  usageDays: 3650,
  auditDays: 3650,
  analysisKeep: 1000,
  boostKeep: 100000,
  contentRevisionKeep: 10000,
  contentDeploymentKeep: 10000,
  weeklyReportKeep: 10000,
  draftDays: 3650,
  actionDays: 3650,
};

const calistir = (opts) => runRetention({ ...KAPALI, ...opts });

beforeEach(() => prisma.__reset());

/* ───────────────────────── BoostRun ───────────────────────── */

test('BoostRun: tenant başına en yeni N kalır, diğer tenant etkilenmez', async () => {
  for (let d = 1; d <= 6; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.boostRun.create({
      data: { id: `A${d}`, tenantId: 'tA', beforeAssets: [], afterAssets: [], createdAt: ago(d) },
    });
  }
  for (let d = 1; d <= 2; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.boostRun.create({
      data: { id: `B${d}`, tenantId: 'tB', beforeAssets: [], afterAssets: [], createdAt: ago(d) },
    });
  }

  const out = await calistir({ boostKeep: 3 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.boostRunDeleted, 3, 'tA 6 - 3 = 3 satır gitmeli');
  const kalanA = prisma.boostRun.rows.filter((r) => r.tenantId === 'tA').map((r) => r.id).sort();
  assert.deepEqual(kalanA, ['A1', 'A2', 'A3'], 'en YENİ üç koşu (gün 1,2,3) kalmalı');
  assert.equal(prisma.boostRun.rows.filter((r) => r.tenantId === 'tB').length, 2, 'tB dokunulmamalı');
});

test('⚠️⚠️ BoostRun: MAKBUZLU koşu N dışında kalsa bile SİLİNMEZ (Restrict kilidi)', async () => {
  for (let d = 1; d <= 5; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.boostRun.create({
      data: { id: `R${d}`, tenantId: 'tA', beforeAssets: [], afterAssets: [], createdAt: ago(d) },
    });
  }
  // En ESKİ koşunun (R5) WordPress teslim makbuzu var.
  await prisma.wpDeploymentReceipt.create({
    data: {
      tenantId: 'tA', installationId: 'i1', boostRunId: 'R5', idempotencyKey: 'k1',
      revision: 'rev', origin: 'https://x.com', status: 'ok',
      assets: [], capabilities: {}, diagnostics: {}, requestHash: 'h1',
    },
  });

  const out = await calistir({ boostKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.boostRunDeleted, 2, 'yalnız R3 ve R4 silinmeli');
  const kalan = prisma.boostRun.rows.map((r) => r.id).sort();
  assert.deepEqual(kalan, ['R1', 'R2', 'R5'], 'makbuzlu R5 pencerenin dışında ama korunmalı');
  assert.equal(prisma.wpDeploymentReceipt.rows.length, 1, 'makbuz kendi başına da budanmamalı');
});

test('BoostRun: tenant başına EN AZ BİR VERIFIED koşu hayatta kalır (vaka kartı boşalmaz)', async () => {
  // En eski koşu VERIFIED; keepN=2 penceresi onu dışarıda bırakıyor.
  await prisma.boostRun.create({
    data: { id: 'V9', tenantId: 'tA', status: 'VERIFIED', beforeAssets: [], afterAssets: [], createdAt: ago(9) },
  });
  for (let d = 1; d <= 4; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.boostRun.create({
      data: { id: `G${d}`, tenantId: 'tA', status: 'GENERATED', beforeAssets: [], afterAssets: [], createdAt: ago(d) },
    });
  }

  const out = await calistir({ boostKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.boostRunDeleted, 2, 'G3 ve G4 gitmeli; VERIFIED korunmalı');
  const kalan = prisma.boostRun.rows.map((r) => r.id).sort();
  assert.deepEqual(kalan, ['G1', 'G2', 'V9']);
});

test('BoostRun: İKİ VERIFIED varsa yalnız biri korunur (koruma sınırsız birikmez)', async () => {
  await prisma.boostRun.create({
    data: { id: 'V8', tenantId: 'tA', status: 'VERIFIED', beforeAssets: [], afterAssets: [], createdAt: ago(8) },
  });
  await prisma.boostRun.create({
    data: { id: 'V9', tenantId: 'tA', status: 'VERIFIED', beforeAssets: [], afterAssets: [], createdAt: ago(9) },
  });
  for (let d = 1; d <= 2; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.boostRun.create({
      data: { id: `G${d}`, tenantId: 'tA', status: 'GENERATED', beforeAssets: [], afterAssets: [], createdAt: ago(d) },
    });
  }

  const out = await calistir({ boostKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.boostRunDeleted, 1, 'iki VERIFIED"ten yalnız EN YENİSİ korunmalı');
  const kalan = prisma.boostRun.rows.map((r) => r.id).sort();
  assert.deepEqual(kalan, ['G1', 'G2', 'V8'], 'V9 (daha eski VERIFIED) silinmeli');
});

/* ─────────────────── ContentRevision / ContentDeployment ─────────────────── */

async function revisionEkle(id, documentId, revisionNumber, state = 'DRAFT') {
  await prisma.contentRevision.create({
    data: {
      id, tenantId: 'tA', documentId, revisionNumber, state,
      seo: {}, contentHash: `h_${id}`,
    },
  });
}

async function dagitimEkle(id, documentId, revisionId, gun) {
  await prisma.contentDeployment.create({
    data: {
      id, tenantId: 'tA', documentId, revisionId, targetId: 'hedef1',
      connectorType: 'EDGE', manifest: {}, manifestHash: `m_${id}`,
      idempotencyKey: `idem_${id}`, createdAt: ago(gun),
    },
  });
}

test('ContentRevision: DOKÜMAN başına en yeni N kalır (başka doküman etkilenmez)', async () => {
  for (let n = 1; n <= 5; n += 1) await revisionEkle(`d1r${n}`, 'dok1', n);
  for (let n = 1; n <= 2; n += 1) await revisionEkle(`d2r${n}`, 'dok2', n);

  const out = await calistir({ contentRevisionKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.contentRevisionDeleted, 3);
  const dok1 = prisma.contentRevision.rows.filter((r) => r.documentId === 'dok1').map((r) => r.revisionNumber).sort();
  assert.deepEqual(dok1, [4, 5], 'en YÜKSEK iki revisionNumber kalmalı');
  assert.equal(prisma.contentRevision.rows.filter((r) => r.documentId === 'dok2').length, 2);
});

test('⚠️⚠️ ContentRevision: DAĞITIMI OLAN revision silinmez (cascade teslim kaydını götürürdü)', async () => {
  for (let n = 1; n <= 5; n += 1) await revisionEkle(`d1r${n}`, 'dok1', n);
  // En eski revision canlıya çıkmış: dağıtım kaydı ona bakıyor.
  await dagitimEkle('dep1', 'dok1', 'd1r1', 1);

  const out = await calistir({ contentRevisionKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.contentRevisionDeleted, 2, 'yalnız r2 ve r3 gitmeli');
  const kalan = prisma.contentRevision.rows.map((r) => r.id).sort();
  assert.deepEqual(kalan, ['d1r1', 'd1r4', 'd1r5']);
  assert.equal(prisma.contentDeployment.rows.length, 1, 'teslim kaydı yerinde durmalı');
});

test('ContentRevision: APPROVED revision pencerenin dışında olsa da silinmez', async () => {
  await revisionEkle('onayli', 'dok1', 1, 'APPROVED');
  for (let n = 2; n <= 5; n += 1) await revisionEkle(`d1r${n}`, 'dok1', n);

  const out = await calistir({ contentRevisionKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.contentRevisionDeleted, 2);
  const kalan = prisma.contentRevision.rows.map((r) => r.id).sort();
  assert.deepEqual(kalan, ['d1r4', 'd1r5', 'onayli']);
});

test('ContentDeployment: DOKÜMAN başına en yeni N kalır', async () => {
  for (let g = 1; g <= 5; g += 1) await dagitimEkle(`a${g}`, 'dok1', 'rev1', g);
  for (let g = 1; g <= 2; g += 1) await dagitimEkle(`b${g}`, 'dok2', 'rev2', g);

  const out = await calistir({ contentDeploymentKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.contentDeploymentDeleted, 3);
  const dok1 = prisma.contentDeployment.rows.filter((r) => r.documentId === 'dok1').map((r) => r.id).sort();
  assert.deepEqual(dok1, ['a1', 'a2'], 'en yeni iki dağıtım (gün 1,2) kalmalı');
  assert.equal(prisma.contentDeployment.rows.filter((r) => r.documentId === 'dok2').length, 2);
});

test('SIRA: revision budaması dağıtım budamasından ÖNCE koşar (aynı turda kilit açılmaz)', async () => {
  /* dok1"de 4 revision var, keepN=1. En eski revision"ın (r1) bir dağıtımı var
     ama o dağıtım da bu turda budanacak (deploymentKeep=1, r1"in dağıtımı en
     eski). Doğru sırada revision budaması dağıtımı HENÜZ görüyor → r1 korunuyor.
     Ters sırada r1 aynı turda serbest kalır ve silinirdi. */
  for (let n = 1; n <= 4; n += 1) await revisionEkle(`r${n}`, 'dok1', n);
  await dagitimEkle('eski', 'dok1', 'r1', 9);
  await dagitimEkle('yeni', 'dok1', 'r4', 1);

  const out = await calistir({ contentRevisionKeep: 1, contentDeploymentKeep: 1 });

  assert.deepEqual(out.errors, []);
  const kalanRev = prisma.contentRevision.rows.map((r) => r.id).sort();
  assert.deepEqual(kalanRev, ['r1', 'r4'], 'r1 bu turda hâlâ dağıtım referanslı olduğu için korunmalı');
  const kalanDep = prisma.contentDeployment.rows.map((r) => r.id);
  assert.deepEqual(kalanDep, ['yeni'], 'eski dağıtım budanmalı');
});

/* ───────────────────────── ContentDraft ───────────────────────── */

async function taslakEkle(id, status, gun) {
  await prisma.contentDraft.create({
    data: {
      id, tenantId: 'tA', status, targetQuery: 'q', title: 't', h2: 'h',
      shortAnswer: 'a', faqItems: [], contentHtml: '<p>x</p>',
      createdAt: ago(gun), updatedAt: ago(gun),
    },
  });
}

test('ContentDraft: yalnız ARCHIVED/FAILED yaşa göre silinir; DRAFT/APPROVED/PUBLISHED korunur', async () => {
  await taslakEkle('arsiv_eski', 'ARCHIVED', 400);
  await taslakEkle('arsiv_yeni', 'ARCHIVED', 10);
  await taslakEkle('fail_eski', 'FAILED', 400);
  await taslakEkle('draft_eski', 'DRAFT', 400);
  await taslakEkle('onayli_eski', 'APPROVED', 400);
  await taslakEkle('yayinda_eski', 'PUBLISHED', 400);

  const out = await calistir({ draftDays: 180 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.contentDraftDeleted, 2);
  const kalan = prisma.contentDraft.rows.map((r) => r.id).sort();
  assert.deepEqual(
    kalan,
    ['arsiv_yeni', 'draft_eski', 'onayli_eski', 'yayinda_eski'],
    'onay kuyruğu (DRAFT/APPROVED) ve canlı içerik (PUBLISHED) yaşına bakılmaksızın durmalı',
  );
});

/* ────────────── BenchmarkingResult / ComparisonMetric / WeeklyReport ────────────── */

test('BenchmarkingResult + ComparisonMetric: metrikle AYNI düğmeden, tenant başına en yeni N', async () => {
  for (let d = 1; d <= 4; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.benchmarkingResult.create({
      data: { id: `bm${d}`, tenantId: 'tA', avgCompetitorScore: d, clientGap: d, createdAt: ago(d) },
    });
    // eslint-disable-next-line no-await-in-loop
    await prisma.comparisonMetric.create({
      data: {
        id: `cm${d}`, tenantId: 'tA', clientScore: d, competitorAverage: d,
        visibilityGap: d, competitors: [], scannedAt: ago(d),
      },
    });
  }

  const out = await calistir({ metricKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.benchmarkingDeleted, 2);
  assert.equal(out.comparisonMetricDeleted, 2);
  assert.deepEqual(prisma.benchmarkingResult.rows.map((r) => r.id).sort(), ['bm1', 'bm2']);
  assert.deepEqual(prisma.comparisonMetric.rows.map((r) => r.id).sort(), ['cm1', 'cm2']);
});

test('WeeklyReport: tenant başına en yeni N; en YENİ satır her koşulda durur', async () => {
  for (let d = 1; d <= 5; d += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.weeklyReport.create({
      data: { id: `w${d}`, tenantId: 'tA', summaryText: `hafta ${d}`, metricsSnapshot: {}, createdAt: ago(d * 7) },
    });
  }
  // Raporu aylardır üretilmeyen tenant: TEK satırı var ve KAYBOLMAMALI.
  await prisma.weeklyReport.create({
    data: { id: 'sessiz', tenantId: 'tB', summaryText: 'tek', metricsSnapshot: {}, createdAt: ago(900) },
  });

  const out = await calistir({ weeklyReportKeep: 2 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.weeklyReportDeleted, 3);
  assert.deepEqual(prisma.weeklyReport.rows.filter((r) => r.tenantId === 'tA').map((r) => r.id).sort(), ['w1', 'w2']);
  assert.deepEqual(
    prisma.weeklyReport.rows.filter((r) => r.tenantId === 'tB').map((r) => r.id),
    ['sessiz'],
    '900 günlük tek rapor SAYI kuralında korunur (yaş kuralı kartı boşaltırdı)',
  );
});

/* ───────────────────────── ActionProgress ───────────────────────── */

async function aksiyonEkle(id, { completedAt = null, updatedAt }) {
  await prisma.actionProgress.create({
    data: {
      id, tenantId: 'tA', actionKey: id, title: id,
      completedAt, lastSeenAt: updatedAt, createdAt: updatedAt, updatedAt,
    },
  });
}

test('⚠️⚠️ ActionProgress: taze "yapıldı" işareti silinmez, penceresi dolmuş olan silinir', async () => {
  // 20 gün önce tamamlanmış: iki-tarama gözlem penceresi HENÜZ açık olabilir.
  await aksiyonEkle('taze_tamam', { completedAt: ago(20), updatedAt: ago(20) });
  // 400 gün önce tamamlanmış: pencere kat kat kapandı.
  await aksiyonEkle('eski_tamam', { completedAt: ago(400), updatedAt: ago(400) });

  const out = await calistir({ actionDays: 365 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.actionProgressDeleted, 1);
  assert.deepEqual(prisma.actionProgress.rows.map((r) => r.id), ['taze_tamam']);
});

test('ActionProgress: saat TAMAMLANMA anından işler, son dokunuştan değil', async () => {
  /* Kayıt 400 gün önce tamamlanmış ama 10 gün önce tekrar PATCH"lenmiş
     (`updatedAt` taze). Çapa `completedAt` olduğu için silinmeli; `updatedAt`
     kullanan bir sürüm bu satırı sonsuza kadar tutardı. */
  await aksiyonEkle('kurcalanmis', { completedAt: ago(400), updatedAt: ago(10) });
  /* Tersi: hiç tamamlanmamış, 400 gündür dokunulmamış. Çapa `updatedAt`,
     silinmeli; silmek ekranda hiçbir şeyi değiştirmez (kayıt yoksa da
     "yapılmadı" görünür). */
  await aksiyonEkle('acik_eski', { completedAt: null, updatedAt: ago(400) });
  // Hiç tamamlanmamış ama taze: durmalı.
  await aksiyonEkle('acik_taze', { completedAt: null, updatedAt: ago(5) });

  const out = await calistir({ actionDays: 365 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.actionProgressDeleted, 2);
  assert.deepEqual(prisma.actionProgress.rows.map((r) => r.id), ['acik_taze']);
});

/* ───────────────────────── Sözleşme + izolasyon ───────────────────────── */

test('Bilerek budanmayan üç tablo bu turda HİÇ dokunulmadan kalır', async () => {
  await prisma.contentDocument.create({
    data: { id: 'dok_pasif', tenantId: 'tA', canonicalUrl: 'https://x.com/a', canonicalUrlKey: 'x.com/a', isActive: false, discoveredAt: ago(900) },
  });
  await prisma.wpDeploymentReceipt.create({
    data: {
      id: 'mk1', tenantId: 'tA', installationId: 'i1', boostRunId: 'bR', idempotencyKey: 'k9',
      revision: 'rev', origin: 'https://x.com', status: 'ok',
      assets: [], capabilities: {}, diagnostics: {}, requestHash: 'h9', receivedAt: ago(900),
    },
  });
  await prisma.deploymentVerification.create({
    data: { id: 'dv1', tenantId: 'tA', deploymentId: 'dep_yok', kind: 'LIVE_OUTPUT', passed: true, checkedAt: ago(900) },
  });

  const out = await calistir({});

  assert.deepEqual(out.errors, []);
  assert.equal(prisma.contentDocument.rows.length, 1, 'pasif doküman yeniden keşfedilebilir, silinmez');
  assert.equal(prisma.wpDeploymentReceipt.rows.length, 1, 'teslim makbuzu yaşa göre budanmaz');
  assert.equal(prisma.deploymentVerification.rows.length, 1, 'doğrulama yalnız dağıtımıyla cascade gider');
});

test('Tablo-bazlı hata izolasyonu: biri patlarsa diğerleri yine budanır', async () => {
  await prisma.weeklyReport.create({
    data: { id: 'w1', tenantId: 'tA', summaryText: 'a', metricsSnapshot: {}, createdAt: ago(1) },
  });
  await prisma.weeklyReport.create({
    data: { id: 'w2', tenantId: 'tA', summaryText: 'b', metricsSnapshot: {}, createdAt: ago(2) },
  });
  await aksiyonEkle('eski_tamam', { completedAt: ago(400), updatedAt: ago(400) });

  // contentRevision taraması patlasın; kalan görevler etkilenmemeli.
  const kirikProxy = new Proxy(prisma, {
    get(hedef, ad) {
      if (ad === 'contentRevision') {
        return { findMany: async () => { throw new Error('tarama düştü'); }, deleteMany: async () => ({ count: 0 }) };
      }
      return hedef[ad];
    },
  });

  const out = await calistir({ prismaClient: kirikProxy, weeklyReportKeep: 1, actionDays: 365 });

  assert.equal(out.errors.length, 1, 'yalnız bir görev hata yazmalı');
  assert.match(out.errors[0], /^contentRevision: /);
  assert.equal(out.weeklyReportDeleted, 1, 'diğer tablolar yine budanmalı');
  assert.equal(out.actionProgressDeleted, 1);
});

test('Sayfa sınırının ÜSTÜNDE de doğru çalışır (sayfalı tarama + parçalı silme)', async () => {
  /* retention.js SCAN_PAGE_SIZE = DELETE_CHUNK_SIZE = 1000. Küçük tohumlarla
     bu kod yolları HİÇ koşmaz; sınır bilerek aşılıyor. */
  const ADET = 2300;
  for (let i = 0; i < ADET; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.weeklyReport.create({
      data: { id: `w${i}`, tenantId: 'tA', summaryText: 's', metricsSnapshot: {}, createdAt: new Date(now - i * 1000) },
    });
  }

  const out = await calistir({ weeklyReportKeep: 5 });

  assert.deepEqual(out.errors, []);
  assert.equal(out.weeklyReportDeleted, ADET - 5);
  assert.equal(await prisma.weeklyReport.count(), 5);
  assert.deepEqual(
    prisma.weeklyReport.rows.map((r) => r.id).sort(),
    ['w0', 'w1', 'w2', 'w3', 'w4'],
    'en yeni beş satır (en küçük offset) kalmalı',
  );
});

test('ENV: yeni pencereler şemada TANIMLI (ölü ayar değil)', async () => {
  /* ⚠️ Bu DAVRANIŞSAL bir kontrol, metin taraması değil: değer gerçekten
     `env` nesnesine geçiyor mu. `config/env.js` `env`i YALNIZ SCHEMA"dan kurup
     donduruyor; şemaya eklenmemiş anahtar `undefined` gelir ve
     `Number(env.X) || sabit` sessizce sabite düşer. */
  const { default: env } = await import('../config/env.js');
  for (const anahtar of [
    'BOOST_RUN_RETENTION_KEEP',
    'CONTENT_REVISION_KEEP',
    'CONTENT_DEPLOYMENT_KEEP',
    'WEEKLY_REPORT_KEEP',
    'CONTENT_DRAFT_RETENTION_DAYS',
    'ACTION_PROGRESS_RETENTION_DAYS',
  ]) {
    assert.equal(typeof env[anahtar], 'number', `${anahtar} şemada yok, ayar ÖLÜ`);
    assert.ok(env[anahtar] > 0, `${anahtar} pozitif olmalı`);
  }
});
