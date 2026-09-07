/**
 * RAKİP LİMİTİ: "FREE pakette sadece ilk 1 rakip görünmeli" (08-14 ürün kararı)
 * + paket bazlı tablo: FREE 1 · yapay-zeka-danismanlik 3 · yapay-zeka/kurumsal "hepsi".
 *
 * ⚠️⚠️ ESKİ KODDA ÜÇ ŞEY BİRDEN YANLIŞTI (ölçüldü, tahmin değil):
 *   1. `config/plans.js` FREE `competitorsPerSite: 0` → `middleware/planAccess.js`
 *      `!limits[feature]` falsy kontrolü yüzünden FREE'de rakip uçları 403.
 *   2. `controllers/tenantController.js` elle eklenen rakipleri `slice(0, 0)` ile
 *      SESSİZCE siliyordu; kullanıcı sihirbazda rakip giriyor, hiçbir yere
 *      yazılmıyor, hiçbir yerde "silindi" demiyordu.
 *   3. Sayı 1'e çekilince `POST /discover-competitors` FREE'ye AÇILACAKTI; o uç
 *      istek başına grounding'li LLM çağrısı yapıyor (ölçüm: 1 Gemini; Gemini 429
 *      verirse OpenAI arama modeliyle 3 deneme daha, toplam 4) ve KOTASI YOK.
 *      Kapı bu yüzden sayıdan ayrı bir bayrağa (`competitorDiscovery`) bağlandı.
 *
 * Bu dosyadaki testlerin çoğu ESKİ KODDA DÜŞER (koşturuldu, aşağıdaki
 * beklentiler eski kodun ürettiği değerlere göre yazılmadı).
 *
 * ⚠️ `createTenant`/`triggerComparison` HERMETİK KOŞULAMIYOR: ikisi de BullMQ
 *    `add()` çağırıyor, bağlantı `maxRetriesPerRequest: null` ile açıldığı için
 *    Redis yokken istek ASILIR (test/setup.js ağsız). Bu yüzden karar mantığı
 *    saf fonksiyonda (`rakipTavaniUygula`) sınanıyor, handler'ların o sözleşmeyi
 *    yanıta koyduğu ise kaynak üzerinden doğrulanıyor (aynı gerekçe
 *    test/tenant-route-guard.test.js başlığında).
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { PLAN_LIMITS, RAKIP_HEPSI, getPaketLimitleri, getPlanLimits } from '../config/plans.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { getWorkspacePlanAccess } from '../services/billing/planLimits.js';
import {
  KARSILASTIRMA_MOTOR_TAVANI,
  discoverTenantCompetitors,
  rakipTavaniUygula,
} from '../controllers/tenantController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
/* ⚠️ tenantController → queue → Redis; kapatılmazsa alt-süreç asılı kalır. */
import { cacheConnection, connection } from '../services/queue/connection.js';

after(() => { connection.disconnect(); cacheConnection.disconnect(); });

const KOK = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const CONTROLLER_SRC = fs.readFileSync(path.join(KOK, 'controllers', 'tenantController.js'), 'utf8');
const ROUTES_SRC = fs.readFileSync(path.join(KOK, 'routes', 'tenants.js'), 'utf8');
const COMPETITOR_ENGINE_SRC = fs.readFileSync(
  path.join(KOK, 'services', 'analytics', 'competitorEngine.js'), 'utf8',
);

const WS = 'ws-rakip';

function abonelikEkle(packageId, status = 'ACTIVE') {
  prisma.__seed('billingSubscription', [{
    id: `sub-${packageId}`,
    workspaceId: WS,
    provider: 'iyzico',
    packageId,
    plan: 'PRO',
    status,
    subscriptionReferenceCode: `ref-${packageId}`,
    pricingPlanReferenceCode: 'plan-ref',
  }]);
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Rakip WS', plan: 'FREE' }]);
});

const RAKIPLER = (n) => Array.from({ length: n }, (_, i) => ({ name: `R${i}`, url: `https://r${i}.example` }));

// ───────────────────── kademe + paket tablosu ─────────────────────

test('kademe tablosu: FREE 1 · PRO hepsi · AGENCY hepsi', () => {
  assert.equal(getPlanLimits('FREE').competitorsPerSite, 1, 'ESKİ KODDA 0: FREE rakip GÖREMİYORDU');
  assert.equal(getPlanLimits('PRO').competitorsPerSite, RAKIP_HEPSI, 'ESKİ KODDA 5');
  assert.equal(getPlanLimits('AGENCY').competitorsPerSite, RAKIP_HEPSI, 'ESKİ KODDA 10 (PRO\'dan geride kalırdı)');
  // "Hepsi" sonlu ve JSON'da bozulmayan bir sayı olmak zorunda.
  assert.ok(Number.isFinite(RAKIP_HEPSI) && RAKIP_HEPSI > 3);
  assert.equal(JSON.parse(JSON.stringify({ n: RAKIP_HEPSI })).n, RAKIP_HEPSI, 'Infinity olsaydı null olurdu');
});

test('paket tablosu: kalan iki paket de rakip sayısını kısmıyor', () => {
  /* ⚠️⚠️ SATIR DEĞİŞTİ, KURAL DEĞİL (2026-09-07). Rakip sayısını kısan tek
     paket `seo-danismanlik` idi (5 -> 3 -> 1, üç kullanıcı kararı) ve o paket
     kaldırıldı. Korunan kural paketin kademeyi DARALTABİLMESİ; o kural bugün
     motor tavanında yaşıyor ve `test/paket-motor-tavani.test.js` ile
     `test/tek-cekim-paket-kisiti.test.js` içinde kilitli.
     Buradaki iddia artık ters yönü kolluyor: kimse sessizce bir kısıt
     eklemesin, çünkü rakip sayısı satılan paketin en görünür kalemi. */
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').competitorsPerSite, RAKIP_HEPSI);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').competitorsPerSite, RAKIP_HEPSI);
});

/* ⚠️ Kademe TAVAN kuralının rakip tarafındaki ölçümü: FREE'ye düşürülmüş ama
   ACTIVE `yapay-zeka-danismanlik` satırı duran workspace 3 DEĞİL 1 almalı (Math.min).
   Paket sayıyı yalnız DARALTIR; bu tur o dalın canlıdaki ilk kullanımı. */
test('paket sayıyı genişletemez: FREE + ACTIVE yapay-zeka-danismanlik → 1', () => {
  assert.equal(getPaketLimitleri('FREE', 'yapay-zeka-danismanlik').competitorsPerSite, 1);
  assert.equal(getPaketLimitleri('FREE', 'yapay-zeka-danismanlik').competitorsPerSite, 1);
  // Keşif bayrağı da açılamaz (kademe false, paket sessiz).
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').competitorDiscovery, false);
});

test('etkin limitler workspace üzerinden de aynı: FREE + ACTIVE seo → 1', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'FREE');
  assert.equal(access.limits.competitorsPerSite, 1);
  assert.equal(access.limits.competitorDiscovery, false);
});

test('keşif bayrağı üç kademede de TANIMLI (yarım eklenen hak sessizce açılmasın)', () => {
  for (const kademe of ['FREE', 'PRO', 'AGENCY']) {
    assert.equal(typeof PLAN_LIMITS[kademe].competitorDiscovery, 'boolean', `${kademe}.competitorDiscovery`);
  }
  assert.equal(PLAN_LIMITS.FREE.competitorDiscovery, false, 'keşif LLM parası harcıyor, FREE\'de kapalı');
});

// ───────────────────── kesme + kullanıcıya söyleme ─────────────────────

test('FREE: 3 rakipten 1\'i alınıyor, kesilen SESSİZCE düşmüyor', () => {
  const { competitors, competitorLimit } = rakipTavaniUygula(RAKIPLER(3), 1, { plan: 'FREE' });
  assert.equal(competitors.length, 1, 'ilk 1 rakip');
  assert.equal(competitors[0].url, 'https://r0.example', '"ilk" = kullanıcının sırası');
  assert.equal(competitorLimit.limit, 1);
  assert.equal(competitorLimit.accepted, 1);
  assert.equal(competitorLimit.dropped, 2, 'ESKİ KODDA BU BİLGİ HİÇ YOKTU');
  assert.deepEqual(competitorLimit.droppedDomains, ['r1.example', 'r2.example']);
  assert.equal(competitorLimit.reason, 'PLAN_LIMIT');
  assert.match(competitorLimit.detail, /Ücretsiz pakette site başına 1 rakip/);
  assert.match(competitorLimit.detail, /3 rakipten 1 tanesi alındı, 2 tanesi eklenmedi/);
});

test('kesme yoksa alan var ama sebep boş (panel gereksiz satır basmasın)', () => {
  const { competitorLimit } = rakipTavaniUygula(RAKIPLER(1), 1, { plan: 'FREE' });
  assert.equal(competitorLimit.dropped, 0);
  assert.equal(competitorLimit.reason, null);
  assert.equal(competitorLimit.detail, null);
  assert.deepEqual(competitorLimit.droppedDomains, []);
});

test('PRO "hepsi": 5 rakibin 5\'i de alınıyor', () => {
  const { competitors, competitorLimit } = rakipTavaniUygula(
    RAKIPLER(5), getPlanLimits('PRO').competitorsPerSite, { plan: 'PRO' },
  );
  assert.equal(competitors.length, 5, 'ESKİ KODDA DA 5 GEÇERDİ (tavan 5\'ti), ama 6. rakip kesilirdi');
  assert.equal(competitorLimit.dropped, 0);
});

test('⚠️ paket rakip sayısını kısarsa sebep PAKETE işaret ediyor (saf fonksiyon)', () => {
  /* ⚠️⚠️ ARTIK SENTETİK TAVANLA ÖLÇÜLÜYOR (2026-09-07). Bu test gerçek bir
     paketin kısıtını kullanıyordu (`seo-danismanlik`, site başına 1 rakip); o
     paket kaldırıldı ve kalan paketlerin hiçbiri rakip sayısını kısmıyor.
     Kısıtın KENDİSİ değil, kısıt varken kurulan CÜMLE ölçülüyor: destek bileti
     "hangi pakette" diye sorar. `rakipTavaniUygula` saf bir fonksiyon, yani
     tavanı doğrudan vermek gerçeği taklit etmekten uzaklaşmıyor. */
  const { competitors, competitorLimit } = rakipTavaniUygula(RAKIPLER(5), 1, {
    plan: 'PRO', packageId: 'yapay-zeka-danismanlik',
  });
  assert.equal(competitors.length, 1);
  assert.equal(competitorLimit.dropped, 4);
  assert.equal(competitorLimit.packageId, 'yapay-zeka-danismanlik', 'destek bileti hangi pakette olduğunu sorar');
  assert.match(competitorLimit.detail, /Paketinde site başına 1 rakip/);
});

test('tavan 0 / bozuk limit → hak yok, ama yine SÖYLENİYOR (fail-closed)', () => {
  for (const bozuk of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined, null, '5', true]) {
    const { competitors, competitorLimit } = rakipTavaniUygula(RAKIPLER(2), bozuk, { plan: 'FREE' });
    assert.equal(competitors.length, 0, `limit=${String(bozuk)} → hiç rakip alınmamalı`);
    assert.equal(competitorLimit.dropped, 2);
    assert.match(competitorLimit.detail, /rakip takibi yok/);
  }
});

test('dize listesi de destekleniyor (compare ucu URL dizisi gönderiyor)', () => {
  const { competitors, competitorLimit } = rakipTavaniUygula(
    ['https://a.example', 'https://b.example'], 1, { plan: 'FREE' },
  );
  assert.deepEqual(competitors, ['https://a.example']);
  assert.deepEqual(competitorLimit.droppedDomains, ['b.example']);
});

/* ⚠️ `POST /:id/compare` gövdesi normalize EDİLMEDEN buraya geliyor (ham dize
   listesi). Kesilenleri olduğu gibi yansıtsaydık 5.000 satırlık bir gövde
   5.000 alan adı ayrıştırıp aynı boyda yanıt döndürürdü; sayı tam, liste
   örneklem. */
test('kesilen listesi örneklem (yanıt gövdesi istekle birlikte şişmiyor)', () => {
  const cok = Array.from({ length: 500 }, (_, i) => `https://r${i}.example`);
  const { competitorLimit } = rakipTavaniUygula(cok, 1, { plan: 'FREE' });
  assert.equal(competitorLimit.dropped, 499, 'sayı TAM olmalı');
  assert.equal(competitorLimit.droppedDomains.length, 10, 'liste örneklem olmalı');
});

// ───────────────────── kapılar ─────────────────────

test('FREE + competitorsPerSite kapısı: GEÇER (rakip takibi açık)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('competitorsPerSite'), req, mockRes());
  assert.equal(err, undefined, 'ESKİ KODDA 403 PLAN_UPGRADE_REQUIRED (limit 0, falsy)');
  assert.equal(req.planLimits.competitorsPerSite, 1);
  assert.equal(req.planPackageId, null, 'handler paketi kapıdan öğreniyor');
});

test('FREE + competitorDiscovery kapısı: 403 (LLM parası satılmadı)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('competitorDiscovery'), req, mockRes());
  assert.equal(err?.statusCode, 403);
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.feature, 'competitorDiscovery');
  /* Sihirbazın 3. adımı bu 403'ü alıp "adım kapalı" diyordu. Artık kullanıcının
     1 rakip hakkı VAR; panel bunu ikinci bir istek atmadan öğrenebilmeli. */
  assert.equal(err.details.limits.competitorsPerSite, 1, 'reddedilen özellik ≠ kalan hak');
});

test('PRO + competitorDiscovery kapısı: geçer', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('competitorDiscovery'), req, mockRes());
  assert.equal(err, undefined);
});

test('sayısal kapı "kaç tane" sorabiliyor: FREE\'de enAz:4 → 403 + sayılar gövdede', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('competitorsPerSite', { enAz: 4 }), req, mockRes());
  assert.equal(err?.statusCode, 403);
  assert.equal(err.details.limit, 1, 'panel "1 hakkın var" yazabilsin');
  assert.equal(err.details.required, 4);
});

test('bilinmeyen tipteki limit kapıyı AÇMIYOR (sahte kapı üretilmesin)', async () => {
  // `taramaSikligi` bir dize: eski falsy kontrolünde HERKESE açık bir kapı olurdu.
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('taramaSikligi'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA GEÇİYORDU ("HAFTALIK" truthy)');
});

test('keşif ucu FREE\'ye açık DEĞİL: rota bayrağa bağlı', () => {
  assert.match(
    ROUTES_SRC,
    /discover-competitors[\s\S]{0,200}requirePlanFeature\('competitorDiscovery'\)/,
    'Keşif ucu sayısal limite bağlanırsa FREE hesap kotasız LLM çağırır.',
  );
});

// ───────────────────── uç sözleşmeleri ─────────────────────

test('POST /discover-competitors yanıtı competitorLimit taşıyor', async () => {
  /* Motor anahtarları testte boş → `discoverCompetitors` ağa çıkmadan [] döner
     (setup.js anahtarları siliyor). Ölçülen şey aday listesi değil, SÖZLEŞME. */
  const req = mockReq({
    user: { role: 'CLIENT', workspaceId: WS },
    body: { url: 'https://musteri.example', sector: 'boya', city: 'İstanbul' },
  });
  req.plan = 'PRO';
  req.planLimits = getPlanLimits('PRO');
  req.planPackageId = 'yapay-zeka-danismanlik';
  const res = mockRes();
  await discoverTenantCompetitors(req, res);
  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.competitors));
  assert.equal(res.body.limit, RAKIP_HEPSI, 'eski `limit` alanı korunuyor (istemci kırılmasın)');
  assert.equal(res.body.competitorLimit.limit, RAKIP_HEPSI);
  assert.equal(res.body.competitorLimit.packageId, 'yapay-zeka-danismanlik');
});

/* ⚠️ Aşağıdaki üçü KAYNAK üzerinden: handler'lar BullMQ `add()` çağırdığı için
   ağsız koşamıyor (dosya başlığındaki gerekçe). Kesilen rakibin yanıta konması
   ürün kararının GÖRÜNEN yüzü; sessizce düşerse kullanıcı yine bilmez. */
test('createTenant kesilen rakibi yanıta koyuyor + keşif kapalıysa "incelendi" damgalıyor', () => {
  const govde = CONTROLLER_SRC.slice(CONTROLLER_SRC.indexOf('export async function createTenant'));
  assert.match(govde, /competitorLimit: rakipSonuc\.competitorLimit/, 'yanıtta sözleşme yok');
  assert.match(
    govde,
    /if \(!etkinLimitler\.competitorDiscovery\) input\.competitorsReviewed = true;/,
    'Keşif kapalıyken damga yoksa WORKER otomatik keşfe düşer (ücretli LLM çağrısı).',
  );
  assert.ok(
    !/competitorLimit === 0 \? true/.test(govde),
    'Eski `limit === 0` kuralı geri gelmiş; FREE 1 rakip alınca korumayı bırakır.',
  );
});

test('triggerComparison kayıtlı listeyi de tavana vuruyor ve söylüyor', () => {
  const govde = CONTROLLER_SRC.slice(CONTROLLER_SRC.indexOf('export async function triggerComparison'));
  assert.match(govde, /competitorLimit,/, 'yanıtta sözleşme yok');
  // Plan düşen müşteride kayıtlı 8 rakip sessizce taranmasın.
  assert.match(govde, /rakipTavaniUygula\(tenant\.competitors/, 'kayıtlı liste tavansız geçiyor');
});

/* ⚠️ İKİNCİ TAVAN (plandan bağımsız): karşılaştırma motoru yalnız ilk 3 rakibi
   skorluyor. "Hepsi" satılan pakette bu farkı söylemezsek, karşılığı olmayan bir
   vaat kurmuş oluruz (bu depoda o sınıf iki kez çıktı). Sabit iki dosyada; bu
   test sürüklenmeyi yakalar. */
test('karşılaştırma motorunun 3 tavanı ile yanıttaki sayı aynı (drift kapanı)', () => {
  const m = COMPETITOR_ENGINE_SRC.match(/competitors\.filter\(Boolean\)\.slice\(0,\s*(\d+)\)/);
  assert.ok(m, 'competitorEngine.js içindeki rakip tavanı bulunamadı; sabit taşınmışsa bu testi güncelle');
  assert.equal(Number(m[1]), KARSILASTIRMA_MOTOR_TAVANI);
  assert.match(CONTROLLER_SRC, /scoredInComparison: Math\.min\(/, 'yanıt kaç rakibin skorlandığını söylemiyor');
});
