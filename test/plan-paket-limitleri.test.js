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

test('SEO Paketi (PRO kademe): düzeltme araçları AÇIK, AI ölçümü SINIRLI', async () => {
  abonelikEkle('seo-danismanlik');
  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'PRO');
  assert.equal(access.packageId, 'seo-danismanlik');
  /* ⚠️⚠️ 09-03 KULLANICI KARARI: enjektör AÇILDI. Paket "sitendeki sorunları
     görürsün ama düzeltemezsin" diyordu ve kapalı olan dört kalemin dördü de
     düzeltme tarafındaydı (denetim uçları zaten plana kapılı değildi).
     ⚠️ Boost ile BİRLİKTE açıldı, ayrılamaz: üretilen JSON-LD/llms.txt siteye
        enjektörle gidiyor; biri açık diğeri kapalı olsaydı müşteri "üretildi
        ama yayınlanamıyor" ekranı görürdü. */
  assert.equal(access.limits.injector, true, 'enjektör kapatılmış: üretilen sinyal yayınlanamaz');
  assert.equal(access.limits.boostRuns, 5, 'Boost hakkı değişmiş (09-03 kullanıcı sayısı)');
  assert.equal(access.limits.contentDrafts, 15, 'içerik hakkı değişmiş (09-03 kullanıcı sayısı)');
  /* ⚠️ AI ÖLÇÜMÜ FARK OLARAK KALIYOR: paket ayrımı artık burada. */
  assert.equal(access.limits.rakipAiOlcumu, false, 'rakip AI ölçümü açılmış: paket farkı kalmaz');
  /* ⚠️⚠️ 08-14 ürün kararı İKİ KEZ değişti; bugünkü hâli: "SEO pakette ai ölçüm
     olmalı freedeki gibi". Yani ölçüm AÇIK (`aiVisibility`), otomatiği KAPALI
     (`otomatikAiTaramasi`), hak AYDA 2. Kademe kotası (30) bu satırla kısılıyor. */
  assert.equal(access.limits.aiVisibility, true, 'ölçüm bu pakette VAR');
  assert.equal(access.limits.manualScans, 2, 'ayda 2 ölçüm hakkı');
  assert.equal(access.limits.otomatikAiTaramasi, false, 'nöbet atıf taraması açmamalı');
  assert.equal(access.limits.scheduledScans, true, 'haftalık otomatik tarama satılıyor');
});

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
  abonelikEkle('seo-danismanlik', 'ACTIVE');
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
  abonelikEkle('seo-danismanlik', 'CANCELED');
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

test('⚠️ PAKET kapısı hâlâ çalışıyor: seo-danismanlik → 403 PLAN_UPGRADE_REQUIRED', async () => {
  /* ⚠️⚠️ ÖRNEK ÖZELLİK 09-03'TE DEĞİŞTİ. Bu test `injector`ı kullanıyordu ama
     o kapı SEO paketine AÇILDI. Testin konusu kapının KENDİSİ (paket
     övergüsünün kademeyi gerçekten kısması); `injector` bırakılsaydı test
     403 yerine geçiş görür ve sessizce yeşile dönerdi. Örnek, SEO paketinde
     hâlâ kapalı olan bir özellikle değiştirildi. */
  abonelikEkle('seo-danismanlik');
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('rakipAiOlcumu'), req, mockRes());
  assert.equal(err?.statusCode, 403, 'ESKİ KODDA BU SATIR DÜŞER: kapı kademeye bakıp geçiriyordu');
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.packageId, 'seo-danismanlik');
});

test('⚠️ enjektör SEO paketinde artık GEÇİYOR (09-03 kararının nöbetçisi)', async () => {
  abonelikEkle('seo-danismanlik');
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err, undefined, 'enjektör kapısı geri kapanmış: "üretildi ama yayınlanamıyor" ekranı doğar');
  assert.equal(req.planLimits.injector, true);
});

test('requirePlanFeature(injector): yapay-zeka-danismanlik → geçer', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.planLimits.injector, true);
});

test('assertTenantInjectorAccess: enjektörü OLMAYAN kademede 403 (edge de kapanır)', async () => {
  /* ⚠️ 09-03: SEO paketi artık enjektör veriyor, o yüzden kapalı örnek FREE
     kademesine çevrildi. Tenant yolunun kapısı korunuyor; değişen yalnız
     hangi planın kapattığı. */
  /* ⚠️ `__seed` EKLİYOR, EZMİYOR ve `beforeEach` çalışma alanını PRO
     tohumluyor; abonelik eklememek enjektörü KAPATMIYOR (kademe zaten
     veriyor). Kapalı örnek için AYRI bir FREE çalışma alanı kuruluyor. */
  prisma.__seed('workspace', [{ id: 'ws-free', name: 'Free W', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: 'tnt-free', name: 'F', url: 'https://f.example', workspaceId: 'ws-free' }]);
  await assert.rejects(
    () => assertTenantInjectorAccess('tnt-free'),
    (err) => err.statusCode === 403 && err.details.feature === 'injector',
  );
});

test('assertTenantInjectorAccess: seo-danismanlik artık GEÇİYOR (09-03)', async () => {
  abonelikEkle('seo-danismanlik');
  await assert.doesNotReject(() => assertTenantInjectorAccess(TENANT));
});

test('assertTenantInjectorAccess: workspace\'siz tenant (admin/pilot) hâlâ geçer', async () => {
  prisma.__seed('tenant', [{ id: 'tnt-pilot', name: 'Pilot', url: 'https://pilot.example', workspaceId: null }]);
  assert.equal(await assertTenantInjectorAccess('tnt-pilot'), 'ADMIN');
});

test('dashboard tenant detayı: seo-danismanlik → injectorAllowed TRUE (09-03 kararı)', async () => {
  /* ⚠️⚠️ BU SATIR 09-03'TE TERSİNE DÖNDÜ (kullanıcı kararı). Panelin kurulum
     kartı `injectorAllowed`a bakıyor; false kalsaydı enjektör açıldığı hâlde
     kart kapalı görünür ve müşteri üretilen sinyali yayınlayamazdı. */
  abonelikEkle('seo-danismanlik');
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.planAccess.injectorAllowed, true, 'panel kurulum kartı kapalı kalır');
  assert.equal(res.body.planAccess.packageId, 'seo-danismanlik');
});

test('dashboard tenant detayı: yapay-zeka → injectorAllowed true', async () => {
  abonelikEkle('yapay-zeka-danismanlik');
  const res = mockRes();
  await tenantDashboard(mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { id: TENANT } }), res);
  assert.equal(res.body.planAccess.injectorAllowed, true);
});

/* ───── BAYAT PAKET HİÇBİR ALANDA KADEMEDEN GENİŞ OLAMAZ (katalog geneli) ───── */

test('⚠️⚠️ bayat paket HİÇBİR alanda kademeden daha geniş değil (tüm paket × kademe)', async () => {
  /* Bu testin sebebi somut: "paket yalnız kısıtlar" cümlesi TAM DOĞRU DEĞİL.
     `kisitlayiciBirlesim` bir alanda paketin kademeyi YUKARI çekmesine izin
     veriyor (`taramaSikligi`, kademe `scheduledScans` verdiğinde). Terminal
     abonelik satırının paketi okunmaya başlayınca iptal edilmiş
     `kurumsal-danismanlik` PRO kademede tarama sıklığını GÜNLÜK'e çıkarıyordu:
     ödenmemiş bir hak ve tenant başına haftada 240 yerine GÜNDE 240 sağlayıcı
     çağrısı demek.

     ⚠️ Tek alan adı yazmak yerine katalogun TAMAMI geziliyor: ileride
        `kisitlayiciBirlesim`e ikinci bir yükseltme yolu eklenirse, o alanın
        adını kimse buraya yazmasa bile bu test kırılır. */
  const { listBillingPackages } = await import('../config/plans.js');
  const SIKLIK_SIRASI = { HAFTALIK: 1, 'GÜNLÜK': 2 };
  const genisMi = (anahtar, bayat, kademe) => {
    if (typeof kademe === 'boolean') return bayat === true && kademe === false;
    if (typeof kademe === 'number') return bayat > kademe;
    if (anahtar === 'taramaSikligi') return (SIKLIK_SIRASI[bayat] || 0) > (SIKLIK_SIRASI[kademe] || 0);
    if (anahtar === 'manualScanPeriod') return kademe === 'LIFETIME' && bayat !== 'LIFETIME';
    return false;
  };

  const paketler = listBillingPackages().map((p) => p.id);
  assert.ok(paketler.length >= 3, 'katalog okunamadı');
  const ihlaller = [];

  for (const kademe of ['FREE', 'PRO', 'AGENCY']) {
    const kademeLimitleri = getPlanLimits(kademe);
    for (const paket of paketler) {
      for (const durum of TERMINAL_ABONELIK_DURUMLARI) {
        await prisma.workspace.update({
          where: { id: WS },
          data: { plan: kademe, planPackageId: null },
        });
        abonelikEkle(paket, durum);
        const { limits } = await getWorkspacePlanAccess(WS);
        for (const [anahtar, kademeDeger] of Object.entries(kademeLimitleri)) {
          if (genisMi(anahtar, limits[anahtar], kademeDeger)) {
            ihlaller.push(
              `${kademe} + ${durum} ${paket}: ${anahtar} ${JSON.stringify(kademeDeger)} -> `
              + `${JSON.stringify(limits[anahtar])}`,
            );
          }
        }
      }
    }
  }

  assert.deepEqual(
    ihlaller, [],
    `Bayat (terminal) abonelik paketi kademeyi GENİŞLETTİ. Paket yalnız kısıtlamalı; `
    + `yeni bir yükseltme yolu eklendiyse services/billing/planLimits.js içindeki `
    + `bayat-kaynak kısıtlaması da güncellenmeli:\n${ihlaller.join('\n')}`,
  );
});
