/**
 * Paket-bazlı yetki kapıları (08-14 para düzeltmesi).
 *
 * ⚠️ Bulgu: `config/plans.js` her paket için `limitler` övergüsü tanımlıyordu
 *    (`seo-danismanlik` → `injector:false`) ama TÜM kapılar kademeye
 *    (`getPlanLimits(workspace.plan)`) bakıyordu. Üç paketin de kademesi PRO
 *    olduğu için ₺10.000'lik SEO Paketi müşterisine landing matrisinde ✗
 *    olan injector (eklenti .zip + edge anahtarı) açılıyordu.
 * ⚠️ Bu dosyadaki "seo-danismanlik → 403" testleri ESKİ KODDA DÜŞER (eski kod
 *    hiç hata döndürmezdi). "yapay-zeka/kurumsal → geçer" ve "abonelik yok →
 *    kademe" testleri ise ödeme yapan mevcut müşterinin hakkının kapanmadığını
 *    doğrular (regresyon kapanı).
 *
 * ⚠️⚠️ İKİNCİ TUR (08-14): övergü SİMETRİKTİ, yani ters yönde de eziyordu.
 *    Ölçüm: plan FREE'ye indirilmiş ama ACTIVE `kurumsal-danismanlik` satırı
 *    duran workspace'te `limits.injector = true`, `taramaSikligi = 'GÜNLÜK'`,
 *    `injectorAllowed = true`. Yani ters ibraz/tahsilat sorunu yüzünden FREE'ye
 *    düşürülen müşteri injector .zip'i indirmeye ve edge anahtarı üretmeye devam
 *    ediyordu. Aşağıdaki "FREE taban + ACTIVE paket" testleri ESKİ KODDA DÜŞER.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature, assertTenantInjectorAccess } from '../middleware/planAccess.js';
import { getWorkspacePlanAccess, TERMINAL_ABONELIK_DURUMLARI } from '../services/billing/planLimits.js';
import { getPlanLimits } from '../config/plans.js';
import { TERMINAL_SUBSCRIPTION_STATUSES } from '../services/payments/paymentService.js';
import { tenantDashboard } from '../controllers/dashboardController.js';
import { updateWorkspacePlan } from '../controllers/adminController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
/* ⚠️ adminController → dlq.js → Redis bağlantısı açılıyor; kapatılmazsa alt-süreç
   test bitince ASILI KALIR (admin-data-health.test.js ile aynı desen, aynı ders). */
import { cacheConnection, connection } from '../services/queue/connection.js';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

const WS = 'ws-paket';
const TENANT = 'tnt-paket';

function abonelikEkle(packageId, status = 'ACTIVE') {
  prisma.__seed('billingSubscription', [{
    id: `sub-${packageId}-${status}`,
    workspaceId: WS,
    provider: 'iyzico',
    packageId,
    plan: 'PRO',
    status,
    subscriptionReferenceCode: `ref-${packageId}-${status}`,
    pricingPlanReferenceCode: 'plan-ref',
  }]);
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Paket', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.example', workspaceId: WS }]);
});

// ───────────── etkin limit çözümü ─────────────


/* ⚠️⚠️ ÜÇ TEST 2026-09-07'DE KALDIRILDI, konuları kalktı: "SEO Paketi (PRO
   kademe): düzeltme araçları AÇIK, AI ölçümü SINIRLI", "PAKET kapısı hâlâ
   çalışıyor: seo-danismanlik → 403" ve "dashboard tenant detayı:
   seo-danismanlik → injectorAllowed TRUE". Üçü de kaldırılan paketin KENDİ
   sayılarını/kapısını ölçüyordu.
   MEKANİZMA KALKMADI: paket övergüsünün kademeyi kısması, `requirePlanFeature`
   403 gövdesi ve `injectorAllowed` alanı bu dosyada başka testlerle kilitli
   kalmaya devam ediyor. Eski hâlleri git geçmişinde. */

test('SEO + AI SEO Paketi injector VERİR (ödeme yapan müşterinin hakkı kapanmıyor)', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.limits.injector, true);
});

test('SEO + AI SEO Paketi Pro GÜNLÜK tarama sıklığı taşır', async () => {
  abonelikEkle('kurumsal-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.limits.taramaSikligi, 'GÜNLÜK');
  assert.equal(access.limits.injector, true);
});

test('abonelik satırı YOKSA yalnız kademe limitleri (eski kayıtların geçiş davranışı)', async () => {
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, null);
  assert.equal(access.limits.injector, true, 'PRO kademesi injector veriyor, kimsenin hakkı kapanmıyor');
});

test('iptal/ödenmemiş abonelik bir hakkı AÇAMAZ (bayat satır kademeyi genişletmesin)', async () => {
  /* ⚠️ BU TEST 2026-08-19'da YENİDEN YAZILDI. Eski hâli `access.packageId`in
     terminal durumda `null` OLMASINI şart koşuyordu ve tam olarak o kural
     bir güvenlik açığıydı (bir alttaki teste bak). Testin korumak istediği
     asıl değişmez "bayat satır özellik AÇMASIN"dı; onu paket kimliğinin
     yokluğuyla değil, LİMİTLERİN kendisiyle ölçmek gerekiyordu. */
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  abonelikEkle('yapay-zeka-danismanlik', 'CANCELED');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'FREE');
  const free = getPlanLimits('FREE');
  assert.equal(access.limits.injector, false, 'iptal sonrası injector kapalı');
  assert.equal(access.limits.boostRuns, free.boostRuns, 'bayat paket kotayı büyütemez');
  assert.equal(access.limits.manualScans, free.manualScans, 'bayat paket tarama hakkı ekleyemez');
  assert.equal(access.limits.otomatikAiTaramasi, false, 'bayat paket nöbeti açamaz');
});

test('⚠️⚠️ ABONELİĞİ İPTAL ETMEK ÖDENMEMİŞ HAKKI AÇMIYOR', async () => {
  /* ÖLÇÜLEN AÇIK (2026-08-19). `abonelikIptalEt` yalnız `status`u CANCELED
     yapıyor; `Workspace.plan` BİLEREK ücretli kademede kalıyor (müşteri dönem
     sonuna kadar erişimini koruyor) ve `abonelikDevraldi` sağlama sırasında
     `planPackageId`i null'lamış oluyor. Terminal durumda paket övergüsünü
     tamamen düşürünce İKİ paket kaynağı da susuyor ve müşteri kademenin
     TAMAMINI alıyordu. Ölçüm:
       ONCE  (ACTIVE)  : injector:false boostRuns:0  manualScans:2  rakip:3
       SONRA (CANCELED): injector:true  boostRuns:30 manualScans:30 rakip:25
     Yani ₺9.000'lik paketi alıp tek düğmeye basan müşteri ₺15.000-20.000'lik
     hakları açıyordu; abone olup iptal etmek tekrarlanabilir olduğu için
     döngü kurulabiliyordu.

     ⚠️ Bu, iki DOĞRU kararın kesişiminde doğan bir delikti ve iki test onu
        ayrı ayrı yeşil gösteriyordu: biri "iptalden sonra plan PRO kalır"
        diyor, öteki "terminal abonelik övergü vermez" diyor. Kesişimini
        (plan ücretli + abonelik terminal) hiçbiri ölçmüyordu. */
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'PRO', planPackageId: null },
  });
  abonelikEkle('yapay-zeka-danismanlik', 'ACTIVE');
  const once = await getWorkspacePlanAccess(WS);

  /* `abonelikIptalEt`in veritabanına YAPTIĞI TEK ŞEY: */
  await prisma.billingSubscription.update({
    where: { workspaceId: WS },
    data: { status: 'CANCELED', canceledAt: new Date() },
  });
  const sonra = await getWorkspacePlanAccess(WS);

  for (const alan of ['injector', 'boostRuns', 'contentDrafts', 'manualScans',
    'competitorsPerSite', 'otomatikAiTaramasi', 'rakipAiOlcumu']) {
    assert.deepEqual(
      sonra.limits[alan], once.limits[alan],
      `iptal "${alan}" hakkını değiştirdi (${JSON.stringify(once.limits[alan])} -> `
      + `${JSON.stringify(sonra.limits[alan])}); iptal etmek yetki GENİŞLETEMEZ`,
    );
  }
});

test('bayat abonelik paketi, tek çekimle alınan CANLI paketi EZMİYOR', async () => {
  /* Sıra kuralının nöbetçisi. Müşteri A paketinden çıkıp tek çekimle B'yi
     aldıysa canlı yetki B'dir. Bayat A satırı öne geçerse müşteri ödediği
     paketin değil eskisinin kısıtını alır. */
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'PRO', planPackageId: 'yapay-zeka-danismanlik' },
  });
  abonelikEkle('yapay-zeka-danismanlik', 'CANCELED');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, 'yapay-zeka-danismanlik', 'canlı tek çekim paketi kazanmalı');
  assert.equal(access.limits.injector, true, 'ödenen paketin hakkı bayat satır yüzünden kapanmamalı');
});

// ───────── TERS YÖN: kademe TAVAN, paket genişletemez (08-14 ikinci tur) ─────────

test('FREE kademe + ACTIVE kurumsal-danismanlik: injector KAPALI, sıklık HAFTALIK', async () => {
  // Ters ibraz/tahsilat sorunu senaryosu: operatör planı FREE'ye çekti, abonelik
  // satırı ACTIVE kaldı (iyzico tarafı henüz iptal edilmedi).
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  abonelikEkle('kurumsal-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'FREE');
  assert.equal(access.packageId, 'kurumsal-danismanlik', 'abonelik terminal değil, paket okunuyor');
  assert.equal(access.limits.injector, false, 'ESKİ KODDA true DÖNÜYORDU: paket kademeyi eziyordu');
  assert.equal(access.limits.taramaSikligi, 'HAFTALIK', 'ESKİ KODDA GÜNLÜK DÖNÜYORDU');
  assert.equal(access.limits.contentDrafts, 0, 'FREE kotaları aynen duruyor');
});

test('FREE kademe + ACTIVE yapay-zeka-danismanlik: injector kapıları 403 veriyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  abonelikEkle('yapay-zeka-danismanlik');

  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA GEÇİYORDU: FREE müşteri .zip indirebiliyordu');

  await assert.rejects(
    () => assertTenantInjectorAccess(TENANT),
    (hata) => hata.statusCode === 403 && hata.details.feature === 'injector',
    'edge anahtarı üretimi de kapanmalı',
  );
});

test('dashboard tenant detayı: FREE + ACTIVE kurumsal → injectorAllowed false', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  abonelikEkle('kurumsal-danismanlik');
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.planAccess.injectorAllowed, false, 'ESKİ KODDA true DÖNÜYORDU');
});

test('admin planı FREE\'ye indirince erişim GERÇEKTEN kapanıyor + canlı abonelik raporlanıyor', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const res = mockRes();
  await updateWorkspacePlan(
    mockReq({ user: { role: 'ADMIN', sub: 'admin-1' }, params: { workspaceId: WS }, body: { plan: 'FREE' } }),
    res,
  );
  assert.equal(res.body.workspace.plan, 'FREE');
  // Operatör "Plan güncellendi." görüp geçmesin: tahsilat sürüyor, iyzico'da da iptal şart.
  assert.equal(res.body.activeSubscription?.packageId, 'yapay-zeka-danismanlik');
  assert.equal(res.body.activeSubscription?.status, 'ACTIVE');
  assert.equal(res.body.subscriptionLookupFailed, false);

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.limits.injector, false, 'ESKİ KODDA plan düşse de injector AÇIK kalıyordu');
});

test('terminal abonelik durumları paymentService ile aynı kümede (drift kapanı)', () => {
  assert.deepEqual(
    [...TERMINAL_ABONELIK_DURUMLARI].sort(),
    [...TERMINAL_SUBSCRIPTION_STATUSES].sort(),
  );
});

// ───────────── gerçek kapılar ─────────────


