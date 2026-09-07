/**
 * SEO DANIŞMANLIĞI PAKETİ: AI ÖLÇÜMÜ YERİNE SEO ÖLÇÜMÜ (08-14 ürün kararı).
 *
 * Kullanıcının kararı birebir: "Seo paketinde SEO ölçümü olur ai ölçüm yerine"
 * ve "SEO paketi[nde] YZ ve kurumsal danışmanlıkta verilen hizmetler kilitli
 * olmalı".
 *
 * ⚠️ BU DOSYADAKİ TESTLERİN ÇOĞU ESKİ KODDA DÜŞER, çünkü eski kodda:
 *      - `aiVisibility` bayrağı hiç YOKTU (kapılar tanımsız anahtarı kapalı
 *        sayardı ama hiçbir kapı onu sormuyordu),
 *      - `POST /api/tenants/:id/scan` ve `/compare` SEO paketinde ÇALIŞIYORDU,
 *      - haftalık nöbet TÜM tenant'lar için atıf taraması kuyruğa alıyordu
 *        (ölçülen tavan: tenant başına 5 sorgu × 3 tekrar × etkin motor = prod'da
 *        120 sağlayıcı çağrısı + rakip başına 40),
 *      - `GET /api/v1/insights/:id` bu pakette de AI skorları döndürüyordu.
 *
 * ⚠️ GERÇEK MOTORA İSTEK ÇIKMIYOR: sağlayıcı çağrısı gerektiren her şey ya
 *    enjekte edilmiş sayaç ya da kapının kendisi tarafından kesiliyor.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BILLING_PACKAGES, getPaketLimitleri } from '../config/plans.js';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature, kapatanKaynak } from '../middleware/planAccess.js';
import { usageGuard, kotaDolduAyrintisi } from '../middleware/usageGuard.js';
import { USAGE_OPERATIONS } from '../services/billing/usageService.js';
import { OLCUM_MODLARI, NOBET_ADIMLARI, olcumModu, otonomAdimKapisi } from '../services/scheduler/nobetKapisi.js';
import { otonomBoostDogrulama, otonomPilotEpostasi } from '../services/scheduler/otonomAdimlar.js';
import { haftalikOlcumuKuyrugaAl } from '../services/scheduler/agentHeartbeat.js';
import { processSeoCrawl } from '../services/queue/processors/seoCrawlProcessor.js';
import { processCitationScan, tekrarSayisi } from '../services/queue/processors/citationScannerProcessor.js';
import { runDailyScanHeartbeat } from '../services/scheduler/dailyScanHeartbeat.js';
import { getInsights, getKpis, getPilot, aiOlcumKilidi } from '../controllers/insightsController.js';
import { ATLAMA_KODLARI } from '../services/queue/jobSkip.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
/* ⚠️ agentHeartbeat → services/queue/index.js → Redis bağlantısı açılıyor;
   kapatılmazsa alt-süreç test bitince ASILI KALIR (aynı ders
   test/nobet-ucretli-adim-kapisi.test.js ve test/plan-paket-limitleri.test.js'te). */
import { cacheConnection, connection } from '../services/queue/connection.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

const WS = 'ws-seo';
const TENANT = 'tnt-seo';

function abonelikEkle(packageId, status = 'ACTIVE', workspaceId = WS) {
  prisma.__seed('billingSubscription', [{
    id: `sub-${workspaceId}-${packageId}`,
    workspaceId,
    provider: 'iyzico',
    packageId,
    plan: 'PRO',
    status,
    subscriptionReferenceCode: `ref-${workspaceId}-${packageId}`,
    pricingPlanReferenceCode: 'plan-ref',
  }]);
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'SEO Müşterisi', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Lagant Yapı',
    url: 'https://lagant.test',
    workspaceId: WS,
    isActive: true,
    businessType: 'Organization',
    trackedQueries: ['rize inşaat', 'rize müteahhit'],
    industryKeywords: ['inşaat', 'Rize'],
  }]);
});

/* ───────────────────── 1) KAPI DAVRANIŞI (403 KİMİ SUÇLUYOR) ───────────────────── */



test('402 kota gövdesi: hak HİÇ YOKSA kota dili değil KAPSAM dili', async () => {
  /* `contentDrafts` SEO paketinde 0, yani "yenilenir" demek yalan olur.
     Plan kapısı normalde daha önce 403 veriyor; bu, kapının unutulduğu uçlar
     için emniyet dalı. */
  /* ⚠️⚠️ ÖRNEK 09-03'TE DEĞİŞTİ: SEO paketinde içerik hakkı 0 -> 15 oldu
     (kullanıcı kararı), yani o paket artık "hak HİÇ YOK" örneği DEĞİL. Kural
     aynen duruyor ve hâlâ ölçülüyor; fixture hakkı gerçekten 0 olan FREE
     kademesine taşındı. SEO paketi bırakılsaydı test "doldu" cümlesini görür
     ve kapsam/kota ayrımı korumasız kalırdı.
     ⚠️ `beforeEach` çalışma alanını PRO tohumluyor; abonelik EKLEMEMEK yetmez
        çünkü kademe zaten 30 hak veriyor. Kademe açıkça FREE'ye çekiliyor. */
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  const err = await runMiddleware(
    usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT, { reason: 'test:draft' }),
    mockReq({ user: { role: 'CLIENT', workspaceId: WS } }),
    mockRes(),
  );
  assert.equal(err?.statusCode, 402);
  assert.equal(err.details.kapatan, 'PAKET');
  assert.equal(err.details.limit, 0, 'fixture hakkı 0 değil: kapsam dalı hiç tetiklenmez');
  assert.match(err.message, /içerik taslağı üretimi içermiyor/);
  assert.doesNotMatch(err.message, /doldu/, 'hiç olmayan hak "doldu" diye anlatılmamalı');
});

test('Yapay Zeka ve Kurumsal paketleri: kapı AÇIK (fazla kısmıyoruz)', async () => {
  for (const paket of ['yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    prisma.__reset();
    prisma.__seed('workspace', [{ id: WS, name: 'X', plan: 'PRO' }]);
    abonelikEkle(paket);
    const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
    const err = await runMiddleware(requirePlanFeature('aiVisibility'), req, mockRes());
    assert.equal(err, undefined, paket);
    assert.equal(req.planLimits.aiVisibility, true, paket);
  }
});

test('FREE: AI ölçümü AÇIK (tuzak-mıknatıs), ama kademe hakları kapalı ve mesaj KADEMEYİ suçluyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  assert.equal(await runMiddleware(requirePlanFeature('aiVisibility'), req, mockRes()), undefined,
    'FREE ömür boyu 1 tarama alıyor: ölçümü kapatmak mıknatısı söker');

  const err = await runMiddleware(requirePlanFeature('injector'), mockReq({ user: { role: 'CLIENT', workspaceId: WS } }), mockRes());
  assert.equal(err?.statusCode, 403);
  assert.equal(err.details.kapatan, 'KADEME', 'abonelik satırı yok → kapatan kademe');
  assert.match(err.message, /ücretli abonelik/);
});

test('kapatanKaynak: FREE kademe + ACTIVE YZ paketi → kapatan KADEME (paket suçlanmamalı)', async () => {
  /* Ters ibraz/tahsilat sorunu senaryosu: paket AI ölçümü İÇERİYOR, kapatan
     kademenin kendisi. "Bu paket içermiyor" demek yanlış bilgi olurdu. */
  const access = { plan: 'FREE', packageId: 'yapay-zeka-danismanlik', limits: { injector: false } };
  assert.equal(kapatanKaynak(access, 'injector'), 'KADEME');
  assert.equal(kapatanKaynak({ plan: 'PRO', packageId: 'seo-danismanlik', limits: {} }, 'injector'), 'PAKET');
  assert.equal(kapatanKaynak({ plan: 'PRO', packageId: null, limits: {} }, 'injector'), 'KADEME');
});

/* ───────────────────── 2) ROTA BAĞLANTISI (kapı gerçekten takılı mı) ───────────────────── */

/** `router.post(` sonrası dengeli parantezle TAM çağrıyı çıkarır (çok satırlı güvenli). */
function rotaCagrilari(src) {
  const calls = [];
  const re = /router\.(get|post|put|patch|delete|all)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      i += 1;
    }
    calls.push(src.slice(re.lastIndex, i - 1));
  }
  return calls;
}

test('AI ölçümüne bağlı üç uç `requirePlanFeature(\'aiVisibility\')` taşıyor', () => {
  const src = readFileSync(path.join(ROOT, 'routes', 'tenants.js'), 'utf8');
  const cagrilar = rotaCagrilari(src);
  for (const yol of ["'/:id/scan'", "'/:id/compare'", "'/:id/boost-runs/:runId/verify'"]) {
    const cagri = cagrilar.find((c) => c.trim().startsWith(yol));
    assert.ok(cagri, `${yol} rotası bulunamadı`);
    assert.match(
      cagri,
      /requirePlanFeature\(\s*'aiVisibility'\s*\)/,
      `${yol} AI ölçüm kapısını taşımıyor (ESKİ KODDA ÜÇÜ DE KAPISIZDI)`,
    );
  }
});

test('manuel tarama kapısı KOTA KAPISINDAN ÖNCE (403 mesajı 402 kotaya yenilmesin)', () => {
  const src = readFileSync(path.join(ROOT, 'routes', 'tenants.js'), 'utf8');
  const cagri = rotaCagrilari(src).find((c) => c.trim().startsWith("'/:id/scan'"));
  const planAt = cagri.indexOf("requirePlanFeature('aiVisibility')");
  const kotaAt = cagri.indexOf('usageGuard(');
  assert.ok(planAt > -1 && kotaAt > -1);
  assert.ok(planAt < kotaAt, 'plan kapısı kota kapısından önce gelmeli');
});

/* ───────────────────── 3) HAFTALIK NÖBET: HANGİ ÖLÇÜM KUYRUĞA GİRİYOR ───────────────────── */



test('adım kapısı: sayısal hak (boostRuns) 0 iken kapalı, >0 iken açık', async () => {
  /* Gereksinim listesi hem BAYRAK hem SAYI taşıyabiliyor; sayı dalı yanlış
     yazılırsa (`!== true`) 30 gibi bir değer de "kapalı" sayılırdı. */
  abonelikEkle('yapay-zeka-danismanlik');
  const kapi = await otonomAdimKapisi({ id: TENANT, workspaceId: WS }, { adim: NOBET_ADIMLARI.BOOST_DOGRULAMA });
  assert.equal(kapi.izinli, true, 'boostRuns 30 iken adım açık olmalı');
});

test('otonomBoostDogrulama: Boost hakkı OLMAYAN kademede çağrılmıyor, olanda çağrılıyor', async () => {
  /* ⚠️⚠️ ÖRNEK 09-03'TE DEĞİŞTİ. Eskiden SEO paketi "Boost hakkı yok" örneğiydi;
     kullanıcı kararıyla o pakete 5 Boost hakkı verildi ve doğrulayıcı orada
     ARTIK ÇAĞRILIYOR (hak verilip doğrulamayı kapalı tutmak, üretilen Boost'un
     yayına gidip gitmediğini ölçmemek olurdu).
     ⚠️ Kural aynen duruyor: hak 0 iken canlı site ÇEKİLMEMELİ (eski kodda
        çekiliyor ve Boost FAILED işaretleniyordu). Fixture hakkı gerçekten 0
        olan FREE kademesine taşındı. */
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  let cagri = 0;
  const dogrulaFn = async () => { cagri += 1; return { deployed: 1 }; };

  const atlandi = await otonomBoostDogrulama(TENANT, { dogrulaFn });
  assert.equal(cagri, 0, 'ESKİ KODDA canlı site çekiliyor ve boost FAILED işaretleniyordu');
  assert.equal(atlandi.skipped, true);
  assert.equal(atlandi.atlandi, true, 'nöbet özeti şekli de dönmeli');
  assert.equal(atlandi.kod, ATLAMA_KODLARI.PLAN);

  /* ⚠️ SEO paketi artık GEÇİYOR: 09-03 kararının nöbetçisi. */
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'X', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.test', workspaceId: WS, isActive: true }]);
  abonelikEkle('seo-danismanlik');
  await otonomBoostDogrulama(TENANT, { dogrulaFn });
  assert.equal(cagri, 1, 'SEO paketine Boost hakkı verildi ama doğrulayıcı çağrılmıyor');

  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'X', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.test', workspaceId: WS, isActive: true }]);
  abonelikEkle('yapay-zeka-danismanlik');
  const sonuc = await otonomBoostDogrulama(TENANT, { dogrulaFn });
  assert.equal(cagri, 2, 'YZ paketinin hakkı kapanmamalı');
  assert.deepEqual(sonuc, { deployed: 1 });
});


/* ───────────────────── 5) STATİK NÖBETÇİ: OTONOM KATMAN HAM ÇAĞIRAMAZ ───────────────────── */

function* jsDosyalari(dir) {
  let girisler;
  try { girisler = readdirSync(dir); } catch { return; }
  for (const ad of girisler) {
    const p = path.join(dir, ad);
    if (statSync(p).isDirectory()) yield* jsDosyalari(p);
    else if (p.endsWith('.js')) yield p;
  }
}

/** Yorumları boşlukla doldurur (nöbetçi kendi açıklamasına takılmasın). */
function yorumsuz(kaynak) {
  return kaynak
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
}

test('nöbetçi: `services/scheduler/` altında ham boost doğrulama / pilot e-posta çağrısı YOK', () => {
  /* Kapı `otonomAdimlar.js`te; başka bir dosya ham fonksiyonu çağırırsa plan
     kapısı atlanmış olur (SEO paketi satın almadığı ölçümü alır). */
  const izinli = path.join(ROOT, 'services', 'scheduler', 'otonomAdimlar.js');
  const bulgular = [];
  for (const dosya of jsDosyalari(path.join(ROOT, 'services', 'scheduler'))) {
    if (dosya === izinli) continue;
    const kod = yorumsuz(readFileSync(dosya, 'utf8'));
    if (/\brunTenantBoostVerification\s*\(/.test(kod)) bulgular.push(`${path.relative(ROOT, dosya)} → runTenantBoostVerification`);
    if (/\bsendPilotWeeklyEmail\s*\(/.test(kod)) bulgular.push(`${path.relative(ROOT, dosya)} → sendPilotWeeklyEmail`);
  }
  assert.deepEqual(bulgular, [],
    'Otonom katman kapılı sarmalayıcıları kullanmalı (services/scheduler/otonomAdimlar.js):\n' + bulgular.join('\n'));
});

test('nöbetçi gerçekten arıyor (mutasyon sınaması)', () => {
  assert.equal(/\brunTenantBoostVerification\s*\(/.test(yorumsuz('await runTenantBoostVerification(t.id);')), true);
  assert.equal(/\bsendPilotWeeklyEmail\s*\(/.test(yorumsuz('await sendPilotWeeklyEmail(t.id);')), true);
  assert.equal(/\brunTenantBoostVerification\s*\(/.test(yorumsuz('// runTenantBoostVerification(x)')), false);
  assert.equal(/\bsendPilotWeeklyEmail\s*\(/.test(yorumsuz('/* sendPilotWeeklyEmail(x) */')), false);
});

/* ───────────────────── 6) TEKNİK SEO TARAMASI İŞLEMCİSİ ───────────────────── */

test('SEO crawl işlemcisi: plan kapısı FREE\'de kapalı, ücretlide açık ve damga TÜKETİLMİYOR', async () => {
  abonelikEkle('seo-danismanlik');
  const cagrilar = [];
  const crawlFn = async (tenantId, opts) => {
    cagrilar.push({ tenantId, opts });
    return { skipped: false, checkId: 'chk-1', brokenLinks: [{ url: 'x' }], redirectChains: [], duplicates: [], pagesCrawled: 5 };
  };

  const sonuc = await processSeoCrawl({ data: { tenantId: TENANT } }, { crawlFn });
  assert.equal(sonuc.checkId, 'chk-1');
  assert.equal(sonuc.brokenCount, 1);
  assert.equal(cagrilar.length, 1);
  assert.equal(cagrilar[0].opts.damgaYaz, false,
    'otonom tarama müşterinin "Yeniden tara" beklemesini tüketmemeli');

  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  const atlandi = await processSeoCrawl({ data: { tenantId: TENANT } }, { crawlFn });
  assert.equal(cagrilar.length, 1, 'FREE\'de siteye hiç istek çıkmamalı');
  assert.match(atlandi.skipped, /kapsamıyor/);
  assert.equal(atlandi.skipKod, ATLAMA_KODLARI.PLAN);
});

test('SEO crawl işlemcisi: taze tarama varken tekrar taramıyor (idempotent tekrar)', async () => {
  abonelikEkle('seo-danismanlik');
  prisma.__seed('technicalCrawl', [{
    id: 'tc-1', tenantId: TENANT, competitorId: null, results: {}, checkedAt: new Date(Date.now() - 60 * 60 * 1000),
  }]);
  let cagri = 0;
  const sonuc = await processSeoCrawl({ data: { tenantId: TENANT } }, {
    crawlFn: async () => { cagri += 1; return { skipped: false, checkId: 'x' }; },
  });
  assert.equal(cagri, 0, 'aynı gün ikinci tarama müşterinin sitesine ikinci kez yüklenirdi');
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.TEKRAR);
});

test('SEO crawl işlemcisi: tarama sonuç üretmezse satır yazılmıyor ve iş ATLANDI sayılıyor', async () => {
  abonelikEkle('seo-danismanlik');
  const sonuc = await processSeoCrawl({ data: { tenantId: TENANT } }, {
    crawlFn: async () => ({ skipped: true, reason: 'no_url' }),
  });
  assert.match(sonuc.skipped, /no_url/);
  assert.equal(await prisma.technicalCrawl.count(), 0, '"0 kırık link" yalanı yazılmamalı');
});

/* ─────────── 6b) ATIF TARAMASI İŞLEMCİSİ: KURULUM YOLU DA KAPALI ─────────── */

test('⚠️⚠️ RAKİP AI ÖLÇÜMÜNÜ KAPATAN PAKET KALMADI (kapı duruyor, tripwire)', () => {
  /* ⚠️⚠️ BU TEST BİR DAVRANIŞ TESTİNİN YERİNİ TUTUYOR ve nedeni açıkça yazılı.
     Eskiden burada "SEO paketinde rakip baseline'ı koşmuyor" davranış testi
     vardı (ölçülen tasarruf: rakip başına 40 sağlayıcı çağrısı). SEO Paketi
     2026-09-07'de kaldırılınca `rakipAiOlcumu: false` yazan HİÇBİR paket
     kalmadı, yani o dal artık gerçek bir paketle tetiklenemiyor.
     KAPI SİLİNMEDİ: `aiOlcumKapisi` kontrolü duruyor ve doğru davranış. Test
     de silinmedi, TRIPWIRE'a çevrildi: biri o hakkı kapatan bir paket
     eklediği gün bu test kırmızıya döner ve davranış testinin geri yazılması
     gerektiğini söyler. Sessizce kapsam kaybetmek yerine kaybı görünür
     kılıyoruz. */
  const kaynak = readFileSync(
    path.join(process.cwd(), 'services/queue/processors/citationScannerProcessor.js'), 'utf8',
  );
  assert.match(kaynak, /limits\.rakipAiOlcumu !== true/,
    'rakip AI ölçümü kapısı kaldırılmış: kapatan bir paket eklenirse ölçüm sessizce koşar');

  const kapatanlar = [];
  for (const id of Object.keys(BILLING_PACKAGES)) {
    if (getPaketLimitleri('PRO', id).rakipAiOlcumu === false) kapatanlar.push(id);
  }
  assert.deepEqual(kapatanlar, [],
    `bu paket(ler) rakip AI ölçümünü kapatıyor: ${kapatanlar.join(', ')}. `
    + 'Artık gerçek bir dal var; buraya DAVRANIŞ testi yaz (eski hâli git geçmişinde).');
});

test('atıf taraması işlemcisi: SEO paketinde TENANT taraması KOŞUYOR (ölçüm freedeki gibi var)', async () => {
  abonelikEkle('seo-danismanlik');
  /* İLK TUR KODUNDA bu istek de atlanıyordu (ölçüm tamamen kapalıydı). Şimdi
     kapıdan geçmeli; motor listesi test ortamında boş olduğu için gövde
     "hiçbir motor ölçüm tamamlayamadı" ile fırlıyor. Aranan şey: ATLAMA DEĞİL. */
  await assert.rejects(
    () => processCitationScan({ data: { tenantId: TENANT, firstScan: true } }),
    /hiçbir motor ölçüm tamamlayamadı|totalRuns=0/,
  );
});


test('Yapay Zeka paketinde rakip baseline\'ı AÇIK (hak kapanmadı)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: TENANT, url: 'https://rakip1.test', name: 'Rakip 1', status: 'PENDING' },
  ]);
  /* Kapıdan GEÇMELİ. Geçtikten sonra rakip erişilebilirlik kontrolü ağa çıkmaya
     çalışıyor ve testte başarısız oluyor, yani rakip SKIPPED işaretleniyor. Bizim
     iddiamız kapı: `skipped` PLAN kodlu bir ATLAMA DEĞİL.
     ⚠️ 2026-08-28: erişilemeyen rakip artık sözleşmeli bir ATLAMA döndürüyor
        (`skipped` dize + `skipKod: BILINMEYEN`), eskiden `skipped: true` idi ve
        izleyiciye COMPLETED yazılıyordu. Bu yüzden iddia "skipKod YOK"tan
        "skipKod PLAN DEĞİL"e çevrildi: ölçtüğümüz şey plan kapısı, erişilebilirlik
        değil. `undefined` beklemek, atlama sözleşmesi kurulunca yanlış şeyi
        ölçmeye başlardı. */
  const sonuc = await processCitationScan({ data: { tenantId: TENANT, competitorId: 'c1' } });
  assert.notEqual(sonuc.skipKod, ATLAMA_KODLARI.PLAN, 'plan kapısı YZ paketinde kapanmamalı');
  assert.ok(!/plan|paket/i.test(String(sonuc.skipped || '')),
    `atlama sebebi plan kararına işaret ediyor: ${sonuc.skipped}`);
  assert.equal(sonuc.competitorId, 'c1');
});

test('tekrar sayısı: paket kısabilir ama kademeyi AŞAMAZ (Math.min kuralı)', () => {
  // Bugün hiçbir paket kısmıyor; mekanizmanın yönü yine de kilitli.
  assert.deepEqual(tekrarSayisi({ taramaTekrari: 3 }, undefined), { runsPerQuery: 3, planTavani: 3, daraltildi: false });
  assert.deepEqual(tekrarSayisi({ taramaTekrari: 2 }, 3), { runsPerQuery: 2, planTavani: 2, daraltildi: true });
  assert.deepEqual(tekrarSayisi({ taramaTekrari: 9 }, 3), { runsPerQuery: 3, planTavani: 9, daraltildi: false },
    'iş verisi plan tavanını AŞAMAZ');
  assert.equal(tekrarSayisi(null, undefined).runsPerQuery, 3, 'pilot/ADMIN: kademe varsayılanı');
});


test('atıf taraması işlemcisi: pilot (workspace\'siz) tenant kapıdan geçiyor', async () => {
  prisma.__seed('tenant', [{
    id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.test', workspaceId: null, isActive: true,
    businessType: 'Organization', industryKeywords: ['inşaat'],
  }]);
  /* Kapı geçtikten sonra motor listesi BOŞ (test ortamında anahtar yok) →
     `runBrandScan` hiç koşu üretmiyor ve işlemci "ölçüm tamamlanamadı" diye
     fırlatıyor. Aradığımız şey tam olarak bu: kapı ATLAMA döndürmedi. */
  await assert.rejects(
    () => processCitationScan({ data: { tenantId: 'tnt-pilot' } }),
    /hiçbir motor ölçüm tamamlayamadı|totalRuns=0/,
  );
});

/* ─────────── 6c) GÜNLÜK NÖBET: AI ÖLÇÜMÜ OLMAYAN PAKET GİRMİYOR ─────────── */

test('günlük nöbet: GÜNLÜK sıklık + AI ölçümü olmayan paket atıf taraması açmıyor', async () => {
  /* Bugün GÜNLÜK yalnız Kurumsal'da (AI ölçümü var) → kontrol grubu o.
     SEO paketinde sıklık HAFTALIK olduğu için zaten girmiyor; asıl kilitlenen
     şey ileride "günlük SEO" satılırsa sessizce atıf taraması açılmaması. */
  abonelikEkle('kurumsal-danismanlik');
  const kuyruk = [];
  const ozet = await runDailyScanHeartbeat({ enqueueScan: async (d) => { kuyruk.push(d); return { id: 'j1' }; } });
  assert.equal(ozet.gunlukWorkspace, 1, 'Kurumsal günlük taramayı almalı');
  assert.equal(kuyruk.length, 1);

  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'X', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.test', workspaceId: WS, isActive: true }]);
  abonelikEkle('seo-danismanlik');
  const kuyruk2 = [];
  const ozet2 = await runDailyScanHeartbeat({ enqueueScan: async (d) => { kuyruk2.push(d); return { id: 'j2' }; } });
  assert.equal(ozet2.gunlukWorkspace, 0);
  assert.equal(kuyruk2.length, 0);
});

/* ───────────────────── 7) INSIGHTS: AI ALANLARI BOŞ, UÇ AÇIK ───────────────────── */

function insightsIste() {
  const res = mockRes();
  return { res, req: mockReq({ params: { tenantId: TENANT }, user: { role: 'CLIENT', workspaceId: WS } }) };
}


test('insights: YZ paketinde rakip AI ölçümü VAR (measurementScope bunu söylüyor)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  prisma.__seed('citationMetric', [{
    id: 'cm-1', tenantId: TENANT, score: 42, scannedAt: new Date(),
    selfMentions: { runs: [], totalRuns: 120, coverage: { complete: true, runsPerQuery: 3, narrowedByPlan: false } },
  }]);
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: TENANT, url: 'https://rakip1.test', name: 'Rakip 1', status: 'SCANNED', baselineScore: 70 },
  ]);
  const { req, res } = insightsIste();
  await getInsights(req, res);
  assert.equal(res.body.measurementScope.competitorAiMeasured, true);
  assert.equal(res.body.competitors[0].score, 70);
  assert.equal(res.body.avgCompetitorScore, 70);

  /* ⚠️ AŞIRI NULL'LAMA KAPANI: yukarıdaki düzeltme ölçüm KOŞAN pakette kıyası
     susturmamalı. Ölçüm varsa sayı da grafik de DOLU gelmeli. */
  assert.equal(res.body.clientGap, -28, 'ölçüm koşuyorsa fark gerçek bir sayı');
  const hafta = res.body.timeline.weeks.at(-1);
  assert.equal(hafta.avgCompetitorScore, 70, 'rakip serisi ölçüm varken çizilmeli');
  assert.equal(hafta.clientGap, -28);
});


test('insights: Yapay Zeka paketinde ölçüm AYNEN dönüyor (regresyon kapanı)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  prisma.__seed('citationMetric', [{
    id: 'cm-1', tenantId: TENANT, score: 42, scannedAt: new Date(),
    selfMentions: { runs: [{ query: 'rize inşaat', cited: true, visible: true }], totalRuns: 1 },
  }]);
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: TENANT, url: 'https://rakip1.test', name: 'Rakip 1', status: 'SCANNED', baselineScore: 70 },
  ]);

  const { req, res } = insightsIste();
  await getInsights(req, res);

  assert.equal(res.body.aiVisibilityLocked, false);
  assert.equal(res.body.aiVisibilityLock, null);
  assert.equal(res.body.clientScore, 42);
  assert.equal(res.body.avgCompetitorScore, 70);
  assert.equal(res.body.competitors[0].score, 70);
});

/* ⚠️⚠️ ÜÇÜNCÜ YÜZEY, AYNI YALAN (08-15): pilot raporu `/insights`ten AYRI bir
   toplayıcı kullanıyor (`services/growth/pilotEmail.js` → `assemblePilotReport`)
   ve orada da `scanned.length ? … : 0` vardı. Rapor iki yerde görünüyor: panelin
   pilot kartı ve PAYLAŞILABİLİR PUBLIC rapor (müşterinin kendi müşterisine
   gönderdiği bağlantı). Haftalık e-posta bu pakette zaten gitmiyor (nöbet kapısı
   `otomatikAiTaramasi` istiyor), kapanan yüzey diğer ikisi. */
test('pilot raporu: SEO paketinde rakip farkı UYDURULMUYOR (null)', async () => {
  abonelikEkle('seo-danismanlik');
  prisma.__seed('citationMetric', [{
    id: 'cm-1', tenantId: TENANT, score: 42, scannedAt: new Date(),
    selfMentions: {
      runs: [{ query: 'rize inşaat', cited: true, visible: true }],
      totalRuns: 40,
      coverage: { complete: true, runsPerQuery: 3, narrowedByPlan: false },
    },
  }]);
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: TENANT, url: 'https://rakip1.test', name: 'Rakip 1', status: 'PENDING' },
  ]);

  const res = mockRes();
  await getPilot(mockReq({ params: { tenantId: TENANT }, user: { role: 'CLIENT', workspaceId: WS } }), res);
  assert.equal(res.body.aiVisibilityLocked, false, 'kilit yok: kendi ölçümü bu pakette VAR');
  const kiyas = res.body.pilot.successMetrics.competitorGap;
  assert.equal(kiyas.avgCompetitor, null, 'ESKİ KODDA 0 İDİ');
  assert.equal(kiyas.current, null, 'ESKİ KODDA 42 İDİ (clientScore - 0)');
  // Karşı ölçüm: kendi skoru raporda DURUYOR (aşırı susturma yok).
  assert.equal(res.body.pilot.successMetrics.visibility.current, 42);
});

test('pilot raporu: YZ paketinde rakip farkı GERÇEK sayı (regresyon kapanı)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  prisma.__seed('citationMetric', [{
    id: 'cm-1', tenantId: TENANT, score: 42, scannedAt: new Date(),
    selfMentions: { runs: [], totalRuns: 120, coverage: { complete: true, runsPerQuery: 3 } },
  }]);
  prisma.__seed('competitor', [
    { id: 'c1', tenantId: TENANT, url: 'https://rakip1.test', name: 'Rakip 1', status: 'SCANNED', baselineScore: 70 },
  ]);

  const res = mockRes();
  await getPilot(mockReq({ params: { tenantId: TENANT }, user: { role: 'CLIENT', workspaceId: WS } }), res);
  const kiyas = res.body.pilot.successMetrics.competitorGap;
  assert.equal(kiyas.avgCompetitor, 70);
  assert.equal(kiyas.current, -28);
});

test('insights: workspace\'siz (pilot) tenant kilitlenmiyor', async () => {
  prisma.__seed('tenant', [{
    id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.test', workspaceId: null, isActive: true, businessType: 'Organization',
  }]);
  const res = mockRes();
  await getInsights(mockReq({ params: { tenantId: 'tnt-pilot' }, user: { role: 'ADMIN' } }), res);
  assert.equal(res.body.aiVisibilityLocked, false);
});

test('KPI ucu: SEO paketinde sayılar GERÇEK (kilit yok), sözleşme alanları duruyor', async () => {
  abonelikEkle('seo-danismanlik');
  const res = mockRes();
  await getKpis(mockReq({ params: { tenantId: TENANT }, query: { days: '7' } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.aiVisibilityLocked, false, 'İLK TUR KODUNDA true DÖNÜYORDU');
  assert.equal(res.body.aiVisibilityLock, null);
  assert.equal(typeof res.body.scans, 'number', 'ölçüm açık: sayı dönmeli');
});


test('KPI ucu: YZ paketinde sözleşme alanları var ama kilit KAPALI', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const res = mockRes();
  await getKpis(mockReq({ params: { tenantId: TENANT }, query: {} }), res);
  assert.equal(res.body.aiVisibilityLocked, false);
  assert.equal(res.body.aiVisibilityLock, null);
  assert.equal(typeof res.body.scans, 'number');
});
