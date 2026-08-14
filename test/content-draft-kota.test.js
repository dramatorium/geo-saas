/**
 * İçerik taslağı üretimi: plan kapısı + kota + senkron rezervasyon kapanışı.
 *
 * ⚠️ Bulgu (08-14): `POST /insights/:tid/content-drafts/generate` ne `usageGuard`
 *    ne `requirePlanFeature` taşıyordu; tek fren `dashboardLimiter` (100/dk) idi.
 *    Ömür boyu 1 tarama hakkı olan FREE hesap, panelde bu ucu çağıran ÜÇ düğmeden
 *    birine arka arkaya basarak sınırsız LLM üretimi tetikleyebiliyordu.
 * ⚠️ Aşağıdaki "FREE → 403" ve "rota kapıları" testleri ESKİ KODDA DÜŞER.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { USAGE_OPERATIONS, getWorkspaceUsage } from '../services/billing/usageService.js';
import { autoGenerateContentDrafts } from '../services/content/contentDrafts.js';
import { TASLAK_URETIM_BASINA_TAVAN } from '../config/plans.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = 'ws-draft';
const TENANT = 'tnt-draft';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Draft', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: WS }]);
});

test('FREE hesap içerik taslağı üretemez (403 PLAN_UPGRADE_REQUIRED)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requirePlanFeature('contentDrafts'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA KAPI YOKTU: istek geçiyordu');
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.feature, 'contentDrafts');
});

test('PRO hesapta taslak üretimi kota rezerve eder ve tarama kotasına DOKUNMAZ', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  assert.equal(err, undefined);
  assert.ok(req.usageReservation?.id);
  assert.equal(req.usageReservation.operation, 'CONTENT_DRAFT');

  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.reserved, 1);
  assert.equal(usage.contentDrafts.limit, 30);
  // Satılan "manuel tarama" hakkı taslak üretiminden ETKİLENMEZ.
  assert.equal(usage.manualScans.used, 0);
  assert.equal(usage.manualScans.reserved, 0);
});

test('aylık taslak kotası dolunca 402 (sınırsız LLM üretimi kapandı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const periodKey = new Date().toISOString().slice(0, 7);
  for (let i = 0; i < 30; i += 1) {
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey,
        amount: 1, reason: 'used', reservationId: `r${i}`,
      },
    });
  }
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  assert.equal(err?.statusCode, 402);
  assert.equal(err.details.usage.contentDrafts.remaining, 0);
});

test('settleUsage: başarıda rezervasyon TÜKETİLİR (tam olarak bir kullanım kaydı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  const reservationId = req.usageReservation.id;

  const res = mockRes();
  await settleUsage(async (_req, r) => { r.status(201).json({ error: false, drafts: [] }); })(req, res, () => {});

  assert.equal(res.statusCode, 201);
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(reservation.status, 'CONSUMED');
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 1);
});

test('settleUsage: hata halinde rezervasyon BIRAKILIR ve hata yukarı gider', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  const reservationId = req.usageReservation.id;

  await assert.rejects(
    () => settleUsage(async () => { throw new Error('LLM patladı'); })(req, mockRes(), () => {}),
    /LLM patladı/,
  );
  const reservation = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(reservation.status, 'RELEASED');
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 0);
  // Kota geri açılmalı: kullanıcı hiçbir şey almadığı üretim için ödemez.
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.remaining, 30);
});

test('settleUsage: rezervasyonsuz (ADMIN) çağrıda kullanım kaydı yazılmaz', async () => {
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: TENANT } });
  const res = mockRes();
  await settleUsage(async (_req, r) => { r.status(201).json({ error: false }); })(req, res, () => {});
  assert.equal(res.statusCode, 201);
  assert.equal(await prisma.usageEvent.count(), 0);
  assert.equal(await prisma.usageReservation.count(), 0);
});

/* ⚠️ BİRİM SÖZLEŞMESİ (08-14 ikinci tur): kota İSTEK sayıyor, panel ise "taslak"
   yazıyordu; bir istek `TASLAK_URETIM_BASINA_TAVAN` kadar taslak üretiyor, yani
   PRO'nun 30'u en fazla 90 taslak demek. Birimi kotaya değil ETİKETE taşıdık
   (para üretim başına yanıyor) ve etiketi API söylüyor; panel oradan yazacak. */
test('kullanım yanıtı birimi "üretim" olarak bildiriyor (panel "taslak" yazmasın)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.unitLabel, 'üretim');
  assert.equal(usage.contentDrafts.draftsPerRun, TASLAK_URETIM_BASINA_TAVAN);
  assert.equal(usage.contentDrafts.limit, 30, 'limit üretim sayısı (taslak değil)');
});

/* ───────── HAFTALIK NÖBET (autopilot) — aynı kapı, ikinci yüzey ─────────
   ⚠️⚠️ Bulgu (08-14 ikinci tur): plan+kota kapısı YALNIZ HTTP ucuna kondu.
      Pazar 03:00 nöbeti `findMany({isActive:true})` ile tüm tenant'ları dolaşıp
      `autoGenerateContentDrafts` çağırıyordu; plana bakmıyor, kota rezerve
      etmiyordu. FREE hesap ömür boyu 1 taramasını kullandıktan sonra bile her
      hafta LLM üretimi tetikliyor, ücretli hesapta da sayaç hiç düşmüyordu.
      Aşağıdaki testlerin tamamı ESKİ KODDA DÜŞER. */

/** Autopilot testleri için: üretimin tetiklendiğini ölçen sahte üretici. */
function sahteUretici(kayit) {
  return async (tenantId) => {
    kayit.cagrildi = true;
    kayit.tenantId = tenantId;
    return [{ id: 'd1' }, { id: 'd2' }];
  };
}

test('autopilot FREE hesapta ÜRETMEZ (nöbet plan kapısını atlayamıyor)', async () => {
  const kayit = { cagrildi: false };
  const sonuc = await autoGenerateContentDrafts(TENANT, { generateFn: sahteUretici(kayit) });
  assert.equal(kayit.cagrildi, false, 'ESKİ KODDA ÜRETİM KOŞUYORDU (LLM parası)');
  assert.equal(sonuc.generated, 0);
  assert.match(sonuc.skipped, /plan içerik taslağı üretimini kapsamıyor/);
  assert.equal(await prisma.usageReservation.count(), 0);
  assert.equal(await prisma.usageEvent.count(), 0);
});

test('autopilot PRO hesapta üretir ve TAM OLARAK BİR kullanım kaydı yazar', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const kayit = { cagrildi: false };
  const sonuc = await autoGenerateContentDrafts(TENANT, { generateFn: sahteUretici(kayit) });
  assert.equal(kayit.cagrildi, true);
  assert.equal(kayit.tenantId, TENANT);
  assert.equal(sonuc.generated, 2);

  // ESKİ KODDA 0 kayıt yazılıyordu: Faturalandırma ekranı gerçek harcamayı göstermiyordu.
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 1);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1);
  assert.equal(usage.contentDrafts.reserved, 0, 'rezervasyon tüketildi, açık kalmadı');
  assert.equal(usage.contentDrafts.remaining, 29);
  // Kova ayrı: satılan manuel tarama hakkı autopilot'tan etkilenmiyor.
  assert.equal(usage.manualScans.used, 0);
});

test('autopilot kota dolunca sessizce atlar (sınırsız haftalık üretim kapandı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const periodKey = new Date().toISOString().slice(0, 7);
  for (let i = 0; i < 30; i += 1) {
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.CONTENT_DRAFT, periodKey,
        amount: 1, reason: 'used', reservationId: `r${i}`,
      },
    });
  }
  const kayit = { cagrildi: false };
  const sonuc = await autoGenerateContentDrafts(TENANT, { generateFn: sahteUretici(kayit) });
  assert.equal(kayit.cagrildi, false);
  assert.match(sonuc.skipped, /kotası dolu/);
});

test('autopilot üretimi patlarsa rezervasyon BIRAKILIR (kota yanmaz)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const sonuc = await autoGenerateContentDrafts(TENANT, {
    generateFn: async () => { throw new Error('LLM sağlayıcısı kapalı'); },
  });
  assert.equal(sonuc.generated, 0);
  assert.match(sonuc.skipped, /LLM sağlayıcısı kapalı/);
  assert.equal(await prisma.usageEvent.count(), 0, 'başarısız üretim kullanım yazmamalı');
  const rezervasyonlar = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rezervasyonlar.length, 1);
  assert.equal(rezervasyonlar[0].status, 'RELEASED');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.remaining, 30);
});

test('autopilot workspace\'siz tenant\'ta (pilot/ADMIN) kotasız çalışmaya devam eder', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-pilot', name: 'Pilot', url: 'https://p.example', workspaceId: null }]);
  const kayit = { cagrildi: false };
  const sonuc = await autoGenerateContentDrafts('tnt-pilot', { generateFn: sahteUretici(kayit) });
  assert.equal(kayit.cagrildi, true, 'pilot hesapların autopilot\'u kapanmamalı');
  assert.equal(sonuc.generated, 2);
  assert.equal(await prisma.usageReservation.count(), 0, 'workspace yok → rezervasyon da yok');
});

/* Kapılar rota dosyasından silinirse yukarıdaki birim testleri yine geçerdi
   (middleware'ler tek tek çalışıyor). Bu yüzden zincirin gerçekten bağlı olduğu
   kaynaktan doğrulanıyor. */
test('rota: content-drafts/generate plan kapısı + kota + settleUsage taşıyor', () => {
  const source = readFileSync(path.join(ROOT, 'routes', 'insights.js'), 'utf8');
  const start = source.indexOf("'/:tenantId/content-drafts/generate'");
  assert.ok(start > -1, 'rota bulunamadı');
  const block = source.slice(start, source.indexOf('router.', start + 10));
  assert.match(block, /requirePlanFeature\('contentDrafts'\)/);
  assert.match(block, /usageGuard\(USAGE_OPERATIONS\.CONTENT_DRAFT/);
  assert.match(block, /settleUsage\(generateContentDrafts/);
});
