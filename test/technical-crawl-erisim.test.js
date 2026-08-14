/**
 * Teknik SEO taraması "Yeniden tara": rol kapısı + tenant başına bekleme.
 *
 * ⚠️ Bulgu (08-14): uç `checkRole(['ADMIN'])` ile kapalıydı ama düğme SEO
 *    ekranında herkese görünüyor ve bağlıydı → ödeme yapan her CLIENT'te 403.
 *    Üstelik bu taramayı tazeleyen başka hiçbir yol yok (haftalık ajan
 *    `crawlTenantSite` çağırmıyor), yani veri sonsuza kadar bayat kalıyordu.
 * ⚠️ ÜRÜN KARARI: uç CLIENT'e açıldı. Kota yok (ücretli API/LLM harcamıyor),
 *    fren tenant başına bekleme + JWT başına yazma limitleyicisi.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../services/db/prisma.js';
import { requireCrawlCooldown, CRAWL_COOLDOWN_MINUTES } from '../middleware/crawlCooldown.js';
import { crawlTenantSite } from '../services/seo/technicalCrawl.js';
import { runTechnicalCrawl } from '../controllers/insightsController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

/** Ağa çıkmadan tarama koşturmak için: sabit gövde döndüren enjeksiyonlar. */
const SAYFA = '<html><head><title>S</title></head><body><a href="/ic"></a></body></html>';
const taramaSecenekleri = {
  getFn: async (url) => ({ status: 200, finalUrl: url, body: SAYFA }),
  headFn: async () => ({ status: 200, location: null }),
  pageUrls: ['https://t.example/'],
};

/**
 * Bir fakePrisma tablo metodunu geçici olarak patlatır (DB arızası taklidi).
 * ⚠️ `delete` ile geri alınıyor: atama yapılırsa prototip metodu gölgede kalır ve
 *    sızıntı sonraki testlere taşınır (`__reset` yalnız satırları siliyor).
 */
async function dbPatlatarak(tablo, metod, calistir) {
  prisma[tablo][metod] = async () => { throw new Error('DB düştü'); };
  try {
    return await calistir();
  } finally {
    delete prisma[tablo][metod];
  }
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TENANT = 'tnt-crawl';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: 'ws-crawl' }]);
});

test('rota: teknik tarama CLIENT\'e açık ve bekleme kapısı bağlı', () => {
  const source = readFileSync(path.join(ROOT, 'routes', 'insights.js'), 'utf8');
  const start = source.indexOf("'/:tenantId/technical-crawl/run'");
  assert.ok(start > -1, 'rota bulunamadı');
  const block = source.slice(start, source.indexOf('router.', start + 10));
  assert.match(block, /checkRole\(\['ADMIN', 'CLIENT'\]\)/, 'ESKİ KODDA ADMIN-only idi');
  assert.match(block, /requireCrawlCooldown\(\)/);
  assert.match(block, /tenantWriteLimiter/);
});

test('taraması olmayan tenant hemen tarayabilir', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('taze tarama varken 429 + Retry-After (müşterinin sitesine yağmur yağmasın)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(Date.now() - 60 * 1000),
  }]);
  const res = mockRes();
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, res);
  assert.equal(err?.statusCode, 429);
  assert.equal(err.details.code, 'CRAWL_COOLDOWN');
  assert.ok(Number(res.headers['Retry-After']) > 0);
});

test('bekleme dolunca yeniden taranabilir', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1',
    tenantId: TENANT,
    competitorId: null,
    results: {},
    checkedAt: new Date(Date.now() - (CRAWL_COOLDOWN_MINUTES + 1) * 60 * 1000),
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('rakip crawl\'ı tenant beklemesini tetiklemez (ayrı uç, ayrı sayaç)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: 'comp-1', results: {}, checkedAt: new Date(),
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

test('ADMIN beklemeden muaf (destek sırasında arka arkaya koşturur)', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(),
  }]);
  const req = mockReq({ user: { role: 'ADMIN' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err, undefined);
});

/* ───────── SONUÇ DÜRÜSTLÜĞÜ + SONUÇTAN BAĞIMSIZ BEKLEME (08-14 ikinci tur) ─────────
   ⚠️ Bulgu A: `crawlTenantSite` hatayı yutup `{skipped:true, reason:'error'}`
      döndürüyor ve satır YAZMIYOR; controller `result.skipped ? 200 : 201` dediği
      için istemciye 200 + `error:false` gidiyordu → panel yeşil "Teknik tarama
      tamamlandı." basıyordu. Uç aynı gün CLIENT'e açıldı, yani yalan ilk kez
      müşteri ekranındaydı.
   ⚠️ Bulgu B: satır yazılmadığı için bekleme de HİÇ kurulmuyordu; her istek
      ≤12 sayfa + ≤40 bağlantı isteği demek. Bekleme artık taramanın SONUCUNDAN
      bağımsız (`Tenant.technicalCrawlAttemptAt`, tarama BAŞLARKEN yazılıyor).
   Aşağıdaki dört test ESKİ KODDA DÜŞER. */

test('tarama patlarsa uç 502 veriyor (200 + "tamamlandı" yalanı bitti)', async () => {
  const res = mockRes();
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  await dbPatlatarak('tenant', 'findUnique', async () => {
    await assert.rejects(
      () => runTechnicalCrawl(req, res),
      (err) => err.statusCode === 502 && err.details?.code === 'TECHNICAL_CRAWL_FAILED',
      'ESKİ KODDA 200 + error:false DÖNÜYORDU',
    );
  });
  assert.equal(res.finished, false, 'hata yolunda gövde gönderilmemeli');
});

test('site adresi olmayan tenant 409 alıyor (skipped\'ı 200 saymak yanlıştı)', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-adressiz', name: 'A', url: '', workspaceId: 'ws-crawl' }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: 'tnt-adressiz' } });
  await assert.rejects(
    () => runTechnicalCrawl(req, mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'TECHNICAL_CRAWL_NO_URL',
  );
});

test('tenant kaydı yoksa 404 (aynı skipped kovasında değil)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: 'yok' } });
  await assert.rejects(
    () => runTechnicalCrawl(req, mockRes()),
    (err) => err.statusCode === 404,
  );
});

test('BAŞARISIZ tarama da beklemeyi kuruyor (sitesi patlayan müşteri arka arkaya basamaz)', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-hata', name: 'H', url: 'https://t.example/', workspaceId: 'ws-crawl' }]);
  // Tarama koşuyor ama SONUÇ YAZILAMIYOR (DB arızası): eskiden ne satır ne damga
  // kalıyordu, yani bekleme hiç kurulmuyordu.
  const sonuc = await dbPatlatarak('technicalCrawl', 'create', () =>
    crawlTenantSite('tnt-hata', taramaSecenekleri));
  assert.equal(sonuc.skipped, true);
  assert.equal(sonuc.reason, 'error');
  assert.equal(prisma.technicalCrawl.rows.length, 0, 'başarısız tarama satır yazmamalı (panel/pilot raporu kirlenmesin)');

  const damga = (await prisma.tenant.findUnique({ where: { id: 'tnt-hata' } })).technicalCrawlAttemptAt;
  assert.ok(damga, 'deneme damgası taramadan ÖNCE yazılmalı');

  const res = mockRes();
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: 'tnt-hata' } });
  const err = await runMiddleware(requireCrawlCooldown(), req, res);
  assert.equal(err?.statusCode, 429, 'ESKİ KODDA BEKLEME HİÇ KURULMUYORDU');
  assert.equal(err.details.code, 'CRAWL_COOLDOWN');
});

test('başarılı tarama 201 gövdesini + damgayı birlikte üretiyor', async () => {
  const sonuc = await crawlTenantSite(TENANT, taramaSecenekleri);
  assert.equal(sonuc.skipped, false);
  assert.ok(sonuc.checkId, 'satır yazılmalı');
  const damga = (await prisma.tenant.findUnique({ where: { id: TENANT } })).technicalCrawlAttemptAt;
  assert.ok(damga, 'başarı yolunda da damga var (bekleme tek kaynaktan okunuyor)');
});

/* ───────── EŞZAMANLI İSTEK YARIŞI (08-14 üçüncü tur) ─────────
   ⚠️ Bulgu: kapı "oku → karar ver" idi; damga yazılmadan okuyan iki istek de
      geçiyordu (ikinci tur bunu DARALTTI, kapatmadı). Aşağıdaki iki test ESKİ
      KODDA DÜŞER: eskiden 2 istek de geçiyordu. Kapı artık damgayı koşullu
      `updateMany` ile TALEP EDİYOR ve yalnız `count === 1` geçiyor. */

test('aynı anda gelen iki istekten YALNIZ BİRİ tarayabilir (atomik talep)', async () => {
  const kapi = requireCrawlCooldown();
  const istek = () => {
    const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
    return runMiddleware(kapi, req, mockRes());
  };
  const [a, b] = await Promise.all([istek(), istek()]);
  const gecen = [a, b].filter((err) => err === undefined).length;
  const reddedilen = [a, b].filter((err) => err?.statusCode === 429).length;

  assert.equal(gecen, 1, 'ESKİ KODDA İKİSİ DE GEÇİYORDU (2× tarama, 2× ≤12 sayfa isteği)');
  assert.equal(reddedilen, 1);
  const damga = (await prisma.tenant.findUnique({ where: { id: TENANT } })).technicalCrawlAttemptAt;
  assert.ok(damga, 'geçen istek damgayı taramadan ÖNCE almalı');
});

test('talep alan istek damgayı yazar; ikinci istek bekleme dolunca yeniden alabilir', async () => {
  const kapi = requireCrawlCooldown({ minutes: CRAWL_COOLDOWN_MINUTES });
  const req1 = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  assert.equal(await runMiddleware(kapi, req1, mockRes()), undefined);

  const req2 = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  assert.equal((await runMiddleware(kapi, req2, mockRes()))?.statusCode, 429);

  // Damgayı geriye al: bekleme dolmuş sayılır.
  await prisma.tenant.update({
    where: { id: TENANT },
    data: { technicalCrawlAttemptAt: new Date(Date.now() - (CRAWL_COOLDOWN_MINUTES + 1) * 60 * 1000) },
  });
  const req3 = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  assert.equal(await runMiddleware(kapi, req3, mockRes()), undefined);
});

/* ───────── KAPANIŞ DENETİMİ (08-14): BEKLEMEYİ BOŞA YAKAN İKİ HÂL ─────────
   ⚠️ Bulgu 1: kapı damgayı handler'dan ÖNCE atomik olarak TALEP EDİYOR, handler
      ise "adres yok" diye 409 fırlatıyordu; damga yerinde kalıyordu. Panel
      "Site adresini Kurulum ekranından ekleyip tekrar dene." diyor, kullanıcı
      adresi ekleyip basınca 429 "10 dakika sonra" yiyordu: ekran önce bir şey
      yapmasını söylüyor, sonra yapmasını engelliyordu.
   ⚠️ Bulgu 2: kapı ADMIN'i atlıyor ama `crawlTenantSite` damgayı KOŞULSUZ
      yazıyordu; destek sırasında operatörün koşturduğu tarama müşteriyi 10 dakika
      kilitliyordu. Aşağıdaki üç test ESKİ KODDA DÜŞER. */

test('adresi olmayan tenant damga TALEP ETMİYOR (adres eklenince duvar yok)', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-adressiz', name: 'A', url: '', workspaceId: 'ws-crawl' }]);
  const kapi = requireCrawlCooldown();
  const istek = () => mockReq({
    user: { role: 'CLIENT', workspaceId: 'ws-crawl' },
    params: { tenantId: 'tnt-adressiz' },
  });

  assert.equal(await runMiddleware(kapi, istek(), mockRes()), undefined, 'kapı karar vermemeli');
  const damga = (await prisma.tenant.findUnique({ where: { id: 'tnt-adressiz' } })).technicalCrawlAttemptAt;
  assert.equal(damga ?? null, null, 'ESKİ KODDA DAMGA YAZILIYORDU: 409 alan kullanıcı 10 dakikayı boşa yakıyordu');

  // Sözleşme bozulmadı: handler hâlâ 409 veriyor.
  await assert.rejects(
    () => runTechnicalCrawl(istek(), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'TECHNICAL_CRAWL_NO_URL',
  );

  // Kullanıcı panelin dediğini yapıyor (adresi ekliyor) ve HEMEN tekrar deniyor.
  await prisma.tenant.update({ where: { id: 'tnt-adressiz' }, data: { url: 'https://a.example/' } });
  const err = await runMiddleware(kapi, istek(), mockRes());
  assert.equal(err, undefined, 'ESKİ KODDA 429 CRAWL_COOLDOWN GELİYORDU (panel önce yap deyip sonra engelliyordu)');
});

test('BAŞARISIZ ADMIN taraması müşterinin bekleme penceresini yemiyor', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-destek', name: 'D', url: 'https://t.example/', workspaceId: 'ws-crawl' }]);
  // Destek sırasında operatörün koşturduğu tarama (damgaYaz:false) ve o tarama
  // sonucu YAZAMIYOR: ne TechnicalCrawl satırı ne damga kalmalı.
  const sonuc = await dbPatlatarak('technicalCrawl', 'create', () =>
    crawlTenantSite('tnt-destek', { ...taramaSecenekleri, damgaYaz: false }));
  assert.equal(sonuc.skipped, true);
  const damga = (await prisma.tenant.findUnique({ where: { id: 'tnt-destek' } })).technicalCrawlAttemptAt;
  assert.equal(damga ?? null, null, 'ESKİ KODDA DAMGA KOŞULSUZ YAZILIYORDU');

  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: 'tnt-destek' } });
  assert.equal(
    await runMiddleware(requireCrawlCooldown(), req, mockRes()),
    undefined,
    'ESKİ KODDA müşteri hiçbir şey yapmadan 429 alıyordu ("az önce çalıştı" ama o çalıştırmadı)',
  );
});

test('bekleme mesajı KİŞİSİZ: pencere siteye ait, kullanıcıya değil', async () => {
  prisma.__seed('technicalCrawl', [{
    id: 'c1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(Date.now() - 60 * 1000),
  }]);
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: 'ws-crawl' }, params: { tenantId: TENANT } });
  const err = await runMiddleware(requireCrawlCooldown(), req, mockRes());
  assert.equal(err?.statusCode, 429);
  assert.match(err.message, /Bu site için/, 'ESKİ METİN pencerenin siteye ait olduğunu söylemiyordu');
  assert.match(err.message, /ekipten biri ya da destek/);
  assert.ok(!/çalıştırdınız/.test(err.message), 'kullanıcıya "sen çalıştırdın" denmemeli');
});

test('uç ADMIN tetiklemesinde damga yazdırmıyor (kaynak nöbetçisi)', () => {
  const source = readFileSync(path.join(ROOT, 'controllers', 'insightsController.js'), 'utf8');
  const start = source.indexOf('export async function runTechnicalCrawl');
  assert.ok(start > -1, 'handler bulunamadı');
  const block = source.slice(start, source.indexOf('\nexport ', start + 10));
  assert.match(
    block,
    /crawlTenantSite\(tenantId, \{ damgaYaz: req\.user\?\.role !== 'ADMIN' \}\)/,
    'ESKİ KODDA `crawlTenantSite(tenantId)` idi: operatörün taraması müşteriyi kilitliyordu',
  );
});

test('uç sözleşmesi: skipped artık 200 değil (kaynak nöbetçisi)', () => {
  const source = readFileSync(path.join(ROOT, 'controllers', 'insightsController.js'), 'utf8');
  const start = source.indexOf('export async function runTechnicalCrawl');
  assert.ok(start > -1, 'handler bulunamadı');
  const block = source.slice(start, source.indexOf('\nexport ', start + 10));
  assert.ok(!/result\.skipped \? 200/.test(block), 'ESKİ DESEN GERİ GELMİŞ: skipped 200 dönüyor');
  assert.match(block, /TECHNICAL_CRAWL_FAILED/);
  assert.match(block, /res\.status\(201\)/);
});
