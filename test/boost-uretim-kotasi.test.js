/**
 * Boost/varlık üretiminin plan + kota kapısı.
 *
 * ⚠️⚠️ BULGU (08-14 üçüncü tur): `services/queue/processors/assetGenerationProcessor.js`
 *    içinde TEK BİR plan/kota referansı yoktu. Haftalık nöbet bu yolu iki kapıdan
 *    tetikliyor (`monitorTenantContent` → içerik değişti → Boost, `detectAndAct` →
 *    `strategicReboost` → AUTO_REBOOST). Yani taslak üretiminde kapatılan sınıf
 *    ("ömür boyu 1 tarama hakkı olan FREE hesap sınırsız LLM üretimi tetikliyor")
 *    Boost yolunda açıktı.
 *
 * ÖLÇÜLEN MALİYET (enstrümante koşum, sahte sağlayıcı; tahmin değil):
 *    asset-gen işi (variation YOK) : 1 LLM `generate` + 9 HTTP çekim
 *    asset-gen işi (variation VAR) : 2 LLM çağrısı + 9 HTTP çekim
 *    içerik değişti yolu           : + 1 LLM (`refreshTenantFaqs`) + 9 çekim
 *    trend re-boost yolu           : + 1 LLM (`aiStrategist.decideStrategy`)
 *
 * ⚠️ Aşağıdaki testlerin çoğu ESKİ KODDA DÜŞER (kapı yoktu). Pilot/ADMIN muafiyeti
 *    ve ONBOARDING muafiyeti regresyon kapanı: onlar her iki kodda da geçer.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { processAssetGeneration } from '../services/queue/processors/assetGenerationProcessor.js';
import { monitorTenantContent } from '../services/boost/contentMonitor.js';
import { strategicReboost } from '../services/analytics/trendEngine.js';
import { boostPlanKapisi, boostUretimKapisi } from '../services/boost/boostQuota.js';
import { USAGE_OPERATIONS, getWorkspaceUsage } from '../services/billing/usageService.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = 'ws-boost';
const TENANT = 'tnt-boost';
const AY = new Date().toISOString().slice(0, 7);

// Kilit geçişli: gerçek Redis kilidi yerine doğrudan üretimi çalıştır.
const gecirLock = async (_tenantId, fn) => fn();

/** Ağ ucunu (scrape + LLM) sayan sahte llms.txt üreticisi. */
function sahteLlmsTxt(kayit) {
  return async (tenant) => {
    kayit.cagrildi = (kayit.cagrildi || 0) + 1;
    return {
      markdown: `# ${tenant.name}\n## Hizmetler\nTest`,
      content: null, // siteContentState yazma yolunu tetikleme
    };
  };
}

function job(data) {
  return { data: { tenantId: TENANT, ...data } };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Boost WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Boost İşletme',
    url: 'https://ornek.test',
    workspaceId: WS,
    industryKeywords: ['geo'],
    trackedQueries: ['geo ajansı'],
    isActive: true,
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ───────────────────────── ÜRETEN FONKSİYONUN KAPISI ───────────────────────── */

test('FREE hesapta asset-gen işi ÜRETMEZ (LLM/scrape hiç çağrılmaz)', async () => {
  const kayit = {};
  const sonuc = await processAssetGeneration(job({ source: 'CONTENT_CHANGE' }), {
    tenantLock: gecirLock,
    llmsTxtFn: sahteLlmsTxt(kayit),
  });

  assert.equal(kayit.cagrildi, undefined, 'ESKİ KODDA LLM + 9 SAYFA ÇEKİMİ KOŞUYORDU');
  assert.match(sonuc.skipped, /plan Boost üretimini kapsamıyor/);
  assert.equal(sonuc.boostRunId, null);
  assert.equal(await prisma.boostRun.count(), 0);
  assert.equal(await prisma.assetCache.count(), 0);
  assert.equal(await prisma.usageReservation.count(), 0);
  assert.equal(await prisma.usageEvent.count(), 0);
});

test('PRO hesapta üretir ve TAM OLARAK BİR kullanım kaydı yazar', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const kayit = {};
  const sonuc = await processAssetGeneration(job({ source: 'CONTENT_CHANGE' }), {
    tenantLock: gecirLock,
    llmsTxtFn: sahteLlmsTxt(kayit),
  });

  assert.equal(kayit.cagrildi, 1);
  assert.ok(sonuc.boostRunId);
  assert.equal(sonuc.skipped, undefined);

  // ESKİ KODDA 0 kayıt yazılıyordu: Faturalandırma ekranı Boost harcamasını hiç görmüyordu.
  assert.equal(await prisma.usageEvent.count({ where: { workspaceId: WS } }), 1);
  const olay = (await prisma.usageEvent.findMany({ where: { workspaceId: WS } }))[0];
  assert.equal(olay.operation, USAGE_OPERATIONS.BOOST_RUN);
  assert.equal(olay.periodKey, AY);
  assert.match(olay.reason, /CONTENT_CHANGE/, 'kullanım kaydı hangi yoldan geldiğini söylemeli');

  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.used, 1);
  assert.equal(usage.boostRuns.reserved, 0, 'rezervasyon tüketildi, açık kalmadı');
  assert.equal(usage.boostRuns.limit, 30);
  assert.equal(usage.boostRuns.remaining, 29);
  // Kovalar ayrı: satılan manuel tarama ve içerik taslağı hakları etkilenmiyor.
  assert.equal(usage.manualScans.used, 0);
  assert.equal(usage.manualScans.reserved, 0);
  assert.equal(usage.contentDrafts.used, 0);
  assert.equal(usage.contentDrafts.reserved, 0);
});

/* ⚠️⚠️ KAPI DEĞİŞTİ: AYLIK BOOST KOTASI -> KREDİ (2026-10-02). Kapatılan
   DELİK AYNI ve hâlâ kapalı: haftalık nöbetin sınırsız üretim koşturması.
   Artık her koşu 3 kredi yakıyor (`config/krediler.js`) ve kredi yetmeyince
   nöbet işi hiç açmıyor. */
test('kredi yetmeyince Boost üretimi yapılmaz (sınırsız haftalık üretim kapandı)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO', krediBakiyesi: 2 } });
  const kayit = {};
  const sonuc = await processAssetGeneration(job({ source: 'AUTO_REBOOST', variation: true }), {
    tenantLock: gecirLock,
    llmsTxtFn: sahteLlmsTxt(kayit),
  });

  assert.equal(kayit.cagrildi, undefined);
  assert.match(sonuc.skipped, /kredi yetmiyor/);
  assert.equal(await prisma.boostRun.count(), 0);
});

/* ⚠️ Hata senaryosu LLM'den DEĞİL, DB yazımından geliyor: `llmsTxtFn` patlaması
   processor içinde zaten yutuluyor (şablona düşüyor) ve iş BAŞARIYLA bitiyor,
   yani orası kotayı geri vermeyi test etmez. Gerçek risk, LLM parası yandıktan
   SONRA patlayan yazım: BullMQ `attempts:5` ile işi baştan alır. */
test('üretim patlarsa rezervasyon BIRAKILIR (retry aylık kotayı 5 kez yemesin)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const gercekCreate = prisma.boostRun.create;
  prisma.boostRun.create = async () => { throw new Error('DB yazımı düştü'); };
  try {
    await assert.rejects(
      () => processAssetGeneration(job({ source: 'CONTENT_CHANGE' }), {
        tenantLock: gecirLock,
        llmsTxtFn: sahteLlmsTxt({}),
      }),
      /DB yazımı düştü/,
    );
  } finally {
    prisma.boostRun.create = gercekCreate;
  }

  const rezervasyonlar = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rezervasyonlar.length, 1);
  assert.equal(rezervasyonlar[0].status, 'RELEASED');
  assert.equal(await prisma.usageEvent.count(), 0, 'başarısız üretim kullanım yazmamalı');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.remaining, 30);
});

/* ⚠️ DEVRALINAN YÖN, BİLİNÇLİ: tüketim üretimden SONRA çalışıyor. Tüketim adımı
   patlarsa (DB titremesi) BoostRun yazılmış olur ama kullanım kaydı yazılmaz →
   o üretim müşteriye BEDAVA gelir. `middleware/usageSettle.js` ve autopilot
   taslak yolu da aynı yönde. Alternatifi "para alındı ama ürün yok" olurdu.
   Bu test yönü KİLİTLİYOR; davranışı değiştirmiyor. */
test('tüketim adımı patlarsa üretim tamamlanır ve kota YAZILMAZ (kullanıcı lehine)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const gercekCreate = prisma.usageEvent.create;
  prisma.usageEvent.create = async () => { throw new Error('kullanım kaydı yazılamadı'); };
  let sonuc;
  try {
    sonuc = await processAssetGeneration(job({ source: 'CONTENT_CHANGE' }), {
      tenantLock: gecirLock,
      llmsTxtFn: sahteLlmsTxt({}),
    });
  } finally {
    prisma.usageEvent.create = gercekCreate;
  }

  assert.ok(sonuc.boostRunId, 'tüketim hatası üretimi geri almamalı');
  assert.equal(await prisma.usageEvent.count(), 0);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.used, 0, 'ÖLÇÜM: bu koşu aylık kotadan düşmedi');
});

test('workspace\'siz tenant (pilot/ADMIN) kotasız üretmeye devam eder', async () => {
  prisma.__seed('tenant', [{
    id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.test', workspaceId: null, isActive: true,
  }]);
  const kayit = {};
  const sonuc = await processAssetGeneration({ data: { tenantId: 'tnt-pilot' } }, {
    tenantLock: gecirLock,
    llmsTxtFn: sahteLlmsTxt(kayit),
  });

  assert.equal(kayit.cagrildi, 1, 'pilot hesabın autopilot\'u kapanmamalı');
  assert.ok(sonuc.boostRunId);
  assert.equal(await prisma.usageReservation.count(), 0, 'workspace yok → rezervasyon da yok');
  assert.equal(await prisma.usageEvent.count(), 0);
});

test('ONBOARDING kaynaklı ilk varlık seti FREE hesapta da üretilir ve kota YEMEZ', async () => {
  const kayit = {};
  const sonuc = await processAssetGeneration(job({ source: 'ONBOARDING' }), {
    tenantLock: gecirLock,
    llmsTxtFn: sahteLlmsTxt(kayit),
  });

  // Yeni kullanıcı ilk günden JSON-LD + llms.txt'siz kalmamalı; o koşu site
  // slotuyla (ONBOARDING kovası) zaten ölçülüyor.
  assert.equal(kayit.cagrildi, 1);
  assert.ok(sonuc.boostRunId);
  assert.equal(await prisma.usageReservation.count(), 0);
  assert.equal(await prisma.usageEvent.count(), 0);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.used, 0, 'kurulum koşusu Boost sayacını kirletmemeli');
});

/* ─────────────────── ÇAĞIRAN TARAFI: LLM GİRDİSİ BOŞA YANMASIN ─────────────────── */

test('içerik değişti + plan kapalı: SSS/sameAs tazeleme ve kuyruk işi YOK', async () => {
  const durum = { sinyal: 0, kuyruk: 0 };
  const icerik = {
    title: 'Ana', description: '', text: 'Yeni metin',
    pages: ['https://ornek.test/'],
    sitemapUrls: ['https://ornek.test/sitemap.xml'],
    documents: [{ url: 'https://ornek.test/', title: 'Ana', description: '', text: 'Yeni metin' }],
  };
  await prisma.tenant.update({
    where: { id: TENANT },
    data: {
      siteContentHash: 'eski-hash',
      siteContentState: { version: 2, aggregateHash: 'eski-hash', pages: [{ url: 'https://ornek.test/', hash: 'x', bytes: 3 }], sitemapUrls: ['https://ornek.test/sitemap.xml'], failedPages: [] },
    },
  });

  const sonuc = await monitorTenantContent(TENANT, {
    extractFn: async () => icerik,
    refreshSignals: async () => { durum.sinyal += 1; return {}; },
    enqueueBoost: async () => { durum.kuyruk += 1; },
  });

  assert.equal(sonuc.status, 'plan-blocked');
  assert.equal(durum.sinyal, 0, 'ESKİ KODDA refreshTenantFaqs LLM çağrısı yapıyordu');
  assert.equal(durum.kuyruk, 0, 'ESKİ KODDA asset işi kuyruğa giriyordu');
  assert.equal(sonuc.contentChanged, true, 'site gerçekten değişti; bunu gizleme');
  assert.equal(sonuc.changed, false, '"changed" = Boost kuyruğa alındı mı');
  // Hash İLERLEMEZ: plan yükseltilirse aynı değişiklik bir sonraki nöbette Boost etsin.
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT } });
  assert.equal(tenant.siteContentHash, 'eski-hash');
});

test('trend re-boost plan kapalıyken stratejist LLM\'ini hiç çağırmaz', async () => {
  const durum = { stratejist: 0, kuyruk: 0 };
  const sonuc = await strategicReboost(TENANT, 'content-gap', {}, {
    strategist: async () => { durum.stratejist += 1; return null; },
    enqueueBoost: async () => { durum.kuyruk += 1; },
  });

  assert.equal(durum.stratejist, 0, 'ESKİ KODDA decideStrategy (1 LLM çağrısı) koşuyordu');
  assert.equal(durum.kuyruk, 0);
  assert.equal(sonuc.skipped, true);
  assert.equal(sonuc.reason, 'plan');
});

test('trend re-boost PRO hesapta çalışmaya devam eder (kapı fazla kısmıyor)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const durum = { stratejist: 0, kuyruk: 0 };
  await strategicReboost(TENANT, 'content-gap', {}, {
    strategist: async () => { durum.stratejist += 1; return null; },
    enqueueBoost: async () => { durum.kuyruk += 1; },
  });

  assert.equal(durum.stratejist, 1);
  assert.equal(durum.kuyruk, 1);
  assert.equal(await prisma.usageReservation.count(), 0, 'ön kontrol REZERVE ETMEZ (çift rezervasyon olmasın)');
});

/* ──────────────────────────── KAPI BİRİMİ ──────────────────────────── */

test('boostPlanKapisi: tenant yoksa kapalı, workspace kaydı yoksa kapalı', async () => {
  assert.equal((await boostPlanKapisi('yok-boyle-tenant')).izinli, false);
  prisma.__seed('tenant', [{ id: 'tnt-oksuz', name: 'Öksüz', url: 'https://o.test', workspaceId: 'ws-yok' }]);
  const kapi = await boostPlanKapisi('tnt-oksuz');
  assert.equal(kapi.izinli, false);
  assert.match(kapi.sebep, /workspace bulunamadı/);
});

test('boostUretimKapisi: AGENCY kademesinde rezervasyon açılır ve tenant\'a bağlanır', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'AGENCY' } });
  const kapi = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(kapi.izinli, true);
  assert.equal(kapi.rezervasyon.operation, USAGE_OPERATIONS.BOOST_RUN);
  assert.equal(kapi.rezervasyon.tenantId, TENANT);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.limit, 300);
  assert.equal(usage.boostRuns.reserved, 1);
});

/* Kapı çağırana taşınırsa (ya da processor'dan silinirse) yukarıdaki birim
   testleri yine geçebilir; zincirin gerçekten üretenin içinde olduğunu kaynaktan
   doğruluyoruz. Önceki turun rota-kaynağı testiyle aynı gerekçe. */
test('kapı ÜRETENİN içinde: processor boostUretimKapisi çağırıyor', () => {
  const source = readFileSync(path.join(ROOT, 'services', 'queue', 'processors', 'assetGenerationProcessor.js'), 'utf8');
  assert.match(source, /boostUretimKapisi\(/);
  assert.match(source, /boostKotasiniTuket\(/);
  assert.match(source, /boostKotasiniBirak\(/);
  // Kapı, LLM/scrape ucundan (llms.txt üretimi) ÖNCE gelmeli.
  assert.ok(source.indexOf('boostUretimKapisi(') < source.indexOf('llmsTxtFn('));
});
