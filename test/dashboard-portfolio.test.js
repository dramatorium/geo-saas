/**
 * GET /api/dashboard/portfolio (#6) — ajans portföy panosu:
 * workspace scoping + skor/deploy-uyarı zenginleştirmesi.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getPortfolio } from '../controllers/dashboardController.js';
import { mockReq, mockRes } from './helpers/http.js';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 't1', name: 'A', url: 'https://a.com', businessType: 'Organization', workspaceId: 'wsA', trackedQueries: ['q1'], createdAt: new Date('2026-06-01') },
    { id: 't2', name: 'B', url: 'https://b.com', businessType: 'Organization', workspaceId: 'wsA', trackedQueries: ['q1'], createdAt: new Date('2026-06-02') },
    { id: 't3', name: 'C', url: 'https://c.com', businessType: 'Organization', workspaceId: 'wsB', trackedQueries: [], createdAt: new Date('2026-06-03') },
  ]);
  prisma.__seed('citationMetric', [
    { id: 'm1', tenantId: 't1', score: 42, scannedAt: new Date('2026-06-10'), competitorMentions: {}, selfMentions: { runs: [{ query: 'q1', visible: true }] } },
  ]);
  prisma.__seed('boostRun', [
    { id: 'b1', tenantId: 't2', status: 'GENERATED', createdAt: new Date('2026-06-02') }, // eski + deploy yok → nudge
  ]);
  prisma.__seed('anomalyLog', [
    { id: 'an1', tenantId: 't1', description: 'Görünürlük düştü', severity: 'CRITICAL', resolved: false, createdAt: new Date('2026-06-11') },
    { id: 'an2', tenantId: 't2', description: 'çözülmüş', severity: 'WARNING', resolved: true, createdAt: new Date('2026-06-09') }, // resolved → rozet YOK
  ]);
});

test('CLIENT wsA: yalnız kendi workspace tenant\'larını skor + uyarı ile görür', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'CLIENT', workspaceId: 'wsA' }, method: 'GET' }), res);
  const rows = res.body.tenants;
  assert.equal(rows.length, 2);
  const t1 = rows.find((r) => r.id === 't1');
  assert.equal(t1.score, 42);
  assert.equal(t1.deployNeeded, false); // boost yok → no_assets
  assert.equal(t1.hasAlert, true);       // çözülmemiş CRITICAL anomali
  const t2 = rows.find((r) => r.id === 't2');
  assert.equal(t2.score, null);          // tarama yok
  assert.equal(t2.deployNeeded, true);   // GENERATED eski, deploy yok
  assert.equal(t2.hasAlert, false);      // anomalisi resolved → rozet yok
});

test('ADMIN: tüm workspace tenant\'larını görür', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'ADMIN' }, method: 'GET' }), res);
  assert.equal(res.body.tenants.length, 3);
});

test('workspace\'siz CLIENT → boş (sızdırma yok)', async () => {
  const res = mockRes();
  await getPortfolio(mockReq({ user: { role: 'CLIENT' }, method: 'GET' }), res);
  assert.equal(res.body.tenants.length, 0);
});

/**
 * ⚠️⚠️ SAHTE PRISMA `select`İ YOK SAYIYOR, yani bu sınıfı DAVRANIŞSAL olarak
 *    yakalamanın tek yolu projeksiyonu taklit etmek. Kapı olmadan "alan `select`te
 *    yok" hatası testte YEŞİL görünür, canlıda `undefined` döner (bu depoda
 *    tekrarlayan yanılgı: yeşil test tek başına yetmiyor).
 */
function secimKapisiTak() {
  const tablo = prisma.tenant;
  const gercek = tablo.findMany.bind(tablo);
  tablo.findMany = async (args = {}) => {
    const satirlar = await gercek(args);
    if (!args.select) return satirlar;
    const alanlar = Object.keys(args.select).filter((k) => args.select[k]);
    return satirlar.map((row) => Object.fromEntries(alanlar.map((k) => [k, row[k]])));
  };
  return () => { delete tablo.findMany; };
}

/* ⚠️⚠️ AÇIK `select` TUZAĞI (08-14): liste ucu "site değişti ama Boost işlenmedi"
   kaydını TAŞIMIYORDU (kolonlar `select`te yoktu), yani 5 siteli ajans hangi
   sitenin plan yüzünden beklediğini ancak siteleri tek tek açarak görebiliyordu.
   Şekil `GET /api/v1/insights/:tenantId` → `contentBlock` ile BİREBİR aynı. */
test('portföy satırı contentBlock taşıyor (liste görünümünde rozet basılabilsin)', async () => {
  const tespit = new Date('2026-06-12T08:00:00.000Z');
  await prisma.tenant.update({
    where: { id: 't2' },
    data: {
      siteContentBlockReason: 'PLAN_BLOCKED',
      siteContentBlockDetail: 'plan Boost üretimini kapsamıyor',
      siteContentBlockAt: tespit,
      siteContentBlockHash: 'hash-abc',
    },
  });

  const res = mockRes();
  const geriAl = secimKapisiTak();
  try {
    await getPortfolio(mockReq({ user: { role: 'CLIENT', workspaceId: 'wsA' }, method: 'GET' }), res);
  } finally {
    geriAl();
  }
  const t2 = res.body.tenants.find((r) => r.id === 't2');
  const t1 = res.body.tenants.find((r) => r.id === 't1');

  assert.ok(t2.contentBlock, 'ESKİ KODDA undefined DÖNÜYORDU (select alanları taşımıyordu)');
  assert.equal(t2.contentBlock.reason, 'PLAN_BLOCKED');
  assert.equal(t2.contentBlock.detail, 'plan Boost üretimini kapsamıyor');
  assert.equal(t2.contentBlock.detectedAt, tespit.toISOString());
  assert.equal(t2.contentBlock.limit, 'boostRuns');
  assert.equal(t2.contentBlock.contentHash, 'hash-abc');
  // Bekleyen değişikliği olmayan satır AÇIKÇA null (undefined değil): panel
  // "veri gelmedi" ile "bekleyen yok"u ayırabilsin.
  assert.equal(t1.contentBlock, null);
});

test('COK SITELI ajansta hicbir site "hic taranmamis" gorunmuyor (pencere tenant basina)', async () => {
  /* ⚠️⚠️ CANLI ETKI: pencere GLOBAL `take: 1500` idi ve siralama
     `[{tenantId asc}, {scannedAt desc}]`; 1500. satirdan sonra blogu baslayan
     tenant'lar SIFIR satir aliyordu. Esik `METRIC_RETENTION_KEEP = 200` ile
     yalnizca 8 olgun site (8×200 = 1600). `Tenant.id` cuid, yani `tenantId asc`
     ≈ eklenme sirasi: kesilen taraf EN YENI siteler, portfoy listesinin en
     ustundekiler. Olculdu: son dort site `score: null` + `lastScanAt: YOK`
     donuyordu, yani ajans odedigi sitelerini "hic taranmamis" goruyordu.
     Veri kaybi degil GORUNMEZLIK ve deterministik oldugu icin hep AYNI siteler.
     ⚠️ Test 12 site × 200 tarama kuruyor: eski pencere (1500) BU esikte
        kiriliyordu. Sayilari dusurmek testi anlamsizlastirir. */
  prisma.__reset();
  const siteler = [];
  const metrikler = [];
  for (let i = 0; i < 12; i += 1) {
    const tid = `tnt-${String(i).padStart(2, '0')}`;
    siteler.push({
      id: tid, name: `S${i}`, url: `https://s${i}.com`, businessType: 'Organization',
      workspaceId: 'wsA', trackedQueries: ['q1'], createdAt: new Date('2026-06-01'),
    });
    for (let k = 0; k < 200; k += 1) {
      metrikler.push({
        id: `${tid}-m${k}`, tenantId: tid, score: 55,
        scannedAt: new Date(Date.now() - k * 86_400_000),
        competitorMentions: {},
        selfMentions: { byEngine: { gemini: { label: 'gemini', score: 55, totalRuns: 3 } }, runs: [{ query: 'q1', visible: true }] },
      });
    }
  }
  prisma.__seed('tenant', siteler);
  prisma.__seed('citationMetric', metrikler);

  const req = mockReq({ user: { sub: 'u1', role: 'CLIENT', workspaceId: 'wsA' } });
  const res = mockRes();
  await getPortfolio(req, res);

  const donen = res.body.tenants;
  assert.equal(donen.length, 12);
  const skorsuzlar = donen.filter((t) => t.score === null).map((t) => t.id);
  assert.deepEqual(
    skorsuzlar,
    [],
    'su siteler 200 taramasi oldugu halde "hic taranmamis" gorunuyor: ' + skorsuzlar.join(', '),
  );
  const tarihsizler = donen.filter((t) => !t.lastScanAt).map((t) => t.id);
  assert.deepEqual(tarihsizler, [], 'lastScanAt bos: panelin "tarama tamamlandi" yoklamasi bu sitelerde hic atesLENMEZ');
});
