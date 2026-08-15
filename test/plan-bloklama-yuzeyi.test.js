/**
 * "Site değişti ama Boost işlenmedi" kaydı PANELE ULAŞIYOR MU (08-14 kapanış denetimi).
 *
 * ⚠️ Bulgu: `services/boost/contentMonitor.js` plan kapalıyken kararı YALNIZ
 *    `logger.info`a yazıyordu. Panel Boost/Kurulum kartına "son değişiklik planın
 *    kapsamadığı için işlenmedi" satırını koyacak ama okuyacağı veri hiçbir uçtan
 *    gelmiyordu.
 * ⚠️⚠️ İKİNCİ TUR: kolonu yazmak YETMEDİ. Panel ajanı ölçtü, `GET /api/v1/insights/
 *    :tenantId` yanıtında alan YOKTU (o uç tenant satırını yaymıyor, alan listesi
 *    elle yazılıyor) ve panelin ana veri yolu orası (`wireOverviewData` → `_lastIns`).
 *    Uç artık tek eşleyiciden geçen `contentBlock` alanını döndürüyor.
 * ⚠️⚠️ `JobQueueTracker.errorLog` BİLEREK KULLANILMADI: o alan panelde KIRMIZI HATA
 *    olarak basılıyor (`controllers/dashboardController.js` → `hasError`) ve plan
 *    kararı bir arıza değil, satılmamış bir özelliğin kapalı olması.
 *
 * SÖZLEŞME (panel bunu okuyacak):
 *    GET /api/v1/insights/:tenantId → `contentBlock`  ← BİRİNCİL, panel bunu çekiyor
 *        null | { reason:'PLAN_BLOCKED', detail:<Türkçe cümle>,
 *                 detectedAt:<ISO, İLK tespit>, limit:'boostRuns', contentHash }
 *    GET /api/tenants/:id           → aynı bilgi HAM kolonlarla da geliyor
 *        (`tenant.siteContentBlockReason/Detail/At/Hash`), çünkü o uç tenant
 *        satırını olduğu gibi yayıyor.
 *    ⚠️ `detectedAt` aynı değişiklik haftalarca beklese bile TAZELENMEZ.
 *
 * Bu dosyadaki sözleşme testleri ESKİ KODDA DÜŞER (alan hiç yazılmıyordu).
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { monitorTenantContent } from '../services/boost/contentMonitor.js';
import { getTenant } from '../controllers/tenantController.js';
import { getInsights } from '../controllers/insightsController.js';
import { tenantDashboard } from '../controllers/dashboardController.js';
import { mockReq, mockRes } from './helpers/http.js';
/* ⚠️ tenantController → queue → Redis bağlantısı açılıyor; kapatılmazsa
   `node --test` alt-süreci ASILI KALIR (tenant-delete.test.js ile aynı ders). */
import { cacheConnection, connection } from '../services/queue/connection.js';

after(() => { connection.disconnect(); cacheConnection.disconnect(); });

const WS = 'ws-blok';
const TENANT = 'tnt-blok';
const ILK = new Date('2026-06-09T10:00:00Z');
const IKINCI = new Date('2026-06-16T10:00:00Z');
const UCUNCU = new Date('2026-06-23T10:00:00Z');

function icerik(metin) {
  return {
    title: 'Ana', description: '', text: metin,
    pages: ['https://blok.example/'],
    sitemapUrls: ['https://blok.example/sitemap.xml'],
    documents: [{ url: 'https://blok.example/', title: 'Ana', description: '', text: metin }],
  };
}

beforeEach(() => {
  prisma.__reset();
  // FREE: boostRuns 0, yani içerik değişikliği Boost'a dönüşemez.
  prisma.__seed('workspace', [{ id: WS, name: 'Blok WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: TENANT, name: 'Blok', url: 'https://blok.example', workspaceId: WS, isActive: true,
    industryKeywords: ['geo'], trackedQueries: [],
  }]);
});

/** Baz çizgi + plan kapalıyken görülen bir değişiklik. */
async function bloklanmisDegisiklikYaz(now = IKINCI) {
  await monitorTenantContent(TENANT, { extractFn: async () => icerik('Eski metin'), enqueueBoost: async () => {}, now: () => ILK });
  return monitorTenantContent(TENANT, {
    extractFn: async () => icerik('Yepyeni hizmet metni'),
    enqueueBoost: async () => { throw new Error('plan kapalıyken kuyruğa alınmamalıydı'); },
    now: () => now,
  });
}

const istek = () => mockReq({
  user: { role: 'CLIENT', workspaceId: WS },
  params: { tenantId: TENANT, id: TENANT },
});

test('GET /api/v1/insights/:tenantId → contentBlock (panelin ana veri yolu)', async () => {
  const sonuc = await bloklanmisDegisiklikYaz();
  assert.equal(sonuc.status, 'plan-blocked');

  const res = mockRes();
  await getInsights(istek(), res);
  const blok = res.body.contentBlock;

  assert.ok(blok, 'ESKİ KODDA ALAN YOKTU: panel satırı basacak veriyi bulamıyordu');
  assert.equal(blok.reason, 'PLAN_BLOCKED', 'makine-okur kod sabit');
  assert.match(blok.detail, /plan Boost üretimini kapsamıyor/, 'insan-okur sebep sunucudan');
  assert.equal(blok.detectedAt, IKINCI.toISOString(), 'ISO dize (panel iki tip görmesin)');
  assert.equal(blok.limit, 'boostRuns', 'hangi limit yüzünden bloklandı');
  assert.equal(blok.contentHash, sonuc.hash);
});

test('bekleyen değişiklik yoksa contentBlock null (panel satırı basmasın)', async () => {
  await monitorTenantContent(TENANT, { extractFn: async () => icerik('Eski metin'), enqueueBoost: async () => {}, now: () => ILK });
  const res = mockRes();
  await getInsights(istek(), res);
  assert.equal(res.body.contentBlock, null, 'alan HER ZAMAN var, dolu olmadığında null');
});

test('plan açılıp değişiklik işlenince contentBlock null\'a dönüyor', async () => {
  await bloklanmisDegisiklikYaz();
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const jobs = [];
  await monitorTenantContent(TENANT, {
    extractFn: async () => icerik('Yepyeni hizmet metni'),
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => UCUNCU,
  });
  assert.equal(jobs.length, 1);

  const res = mockRes();
  await getInsights(istek(), res);
  assert.equal(res.body.contentBlock, null, 'işlenen değişiklik için "işlenmedi" satırı kalmamalı');
});

test('GET /api/tenants/:id ham kolonları taşıyor (ikinci yüzey)', async () => {
  const sonuc = await bloklanmisDegisiklikYaz();
  const res = mockRes();
  await getTenant(istek(), res);
  const t = res.body.tenant;

  assert.equal(t.siteContentBlockReason, 'PLAN_BLOCKED', 'ESKİ KODDA undefined DÖNÜYORDU');
  assert.match(t.siteContentBlockDetail, /plan Boost üretimini kapsamıyor/);
  assert.equal(new Date(t.siteContentBlockAt).toISOString(), IKINCI.toISOString());
  assert.equal(t.siteContentBlockHash, sonuc.hash);
});

test('GET /api/dashboard/tenant/:id de aynı kolonları taşıyor', async () => {
  await bloklanmisDegisiklikYaz();
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.tenant.siteContentBlockReason, 'PLAN_BLOCKED', 'ESKİ KODDA undefined DÖNÜYORDU');
});

test('plan kararı HATA KANALINA yazılmıyor (panelde kırmızı hata satırı çıkmasın)', async () => {
  await bloklanmisDegisiklikYaz();
  assert.equal(await prisma.jobQueueTracker.count(), 0, 'errorLog/JobQueueTracker plan kararı için kullanılmamalı');
});
