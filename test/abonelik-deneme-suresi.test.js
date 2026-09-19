/**
 * ABONELİKTE 7 GÜNLÜK DENEME: KART ALINIR, 7. GÜNDE ÇEKİLİR.
 *
 * KRİTİK: TETİKLEYİCİ (2026-09-19 kullanıcı kararı). Ücretsiz paket yerine
 *    ücretli paketlere deneme süresi konuyor. iyzico'da deneme, ödeme PLANINDA
 *    (`trialPeriodDays`) tanımlı; abonelik hemen ACTIVE oluyor ve ilk sipariş
 *    deneme bitince oluşuyor.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL KORUDUĞU ŞEY: DENEMEDE PARA ÇEKİLMEDİĞİ HÂLDE
 *    ÖDEME ALINMIŞ GİBİ DAVRANILMAMASI. Değişiklikten önceki kod, abonelik
 *    ACTIVE olur olmaz ödemeyi KOŞULSUZ `PAID` yazıyordu; deneme açıldığında
 *    bunun anlamı şuydu:
 *      · hiç çekilmemiş tutar için ödeme satırı `PAID`,
 *      · o satır üzerinden FATURA KAYDI açılması,
 *      · müşteriye "Ödemeniz alındı" e-postası.
 *    Yani almadığımız paranın faturası ve duyurusu. Üç kapı da bu dosyada.
 *
 * ⚠️ PLAN ERİŞİMİ YİNE AÇILIYOR ve bu bilerek: deneme zaten ürünü
 *    kullandırmak için var. "Ödeme yok" ile "yetki yok" aynı şey değil.
 *
 * ⚠️ DENEME SÜRESİ BURADA SABİT DEĞİL: testler iyzico'nun döndürdüğü tarihi
 *    kullanıyor. Koda 7 sabitlemek, iyzico'daki plan değişince sessizce
 *    yanlış tarih göstermek olurdu.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { processIyzicoCallback } from '../services/payments/paymentService.js';
import { abonelikDenemesi } from '../services/payments/iyzicoClient.js';

const WS = 'ws-deneme';
const GUN = 86400000;

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Deneme W', plan: 'FREE' }]);
  prisma.__seed('user', [{
    id: 'u-deneme', workspaceId: WS, email: 'sahip@ornek.com', createdAt: new Date('2026-01-01'),
  }]);
});

afterEach(() => mock.restoreAll());

function odemeTohumu() {
  prisma.__seed('payment', [{
    id: 'pay-deneme',
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: 'token-deneme',
    packageId: 'yapay-zeka-danismanlik',
    billingType: 'SUBSCRIPTION',
    amount: '15000.00',
    currency: 'TRY',
    status: 'PENDING',
  }]);
}

/** iyzico checkout sonucu; `trial` verilirse deneme süreli plan taklit edilir. */
function mockIyzico({ trial = null } = {}) {
  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'success',
      conversationId: 'pay-deneme',
      token: 'token-deneme',
      data: {
        referenceCode: 'sub-deneme',
        customerReferenceCode: 'cust-deneme',
        pricingPlanReferenceCode: 'plan-ref',
        subscriptionStatus: 'ACTIVE',
        startDate: Date.now(),
        endDate: Date.now() + 30 * GUN,
        ...(trial ? { trialDays: trial.gun, trialEndDate: trial.bitis } : {}),
      },
    }),
  }));
}

/* ═════════ 1. YARDIMCININ KENDİSİ ═════════ */

test('abonelikDenemesi: GELECEKTEKİ bitiş = denemede', () => {
  const bitis = Date.now() + 7 * GUN;
  const d = abonelikDenemesi({ trialDays: 7, trialEndDate: bitis });
  assert.equal(d.denemede, true);
  assert.equal(d.gun, 7);
  assert.equal(d.bitis.getTime(), bitis);
});

test('⚠️⚠️ abonelikDenemesi: GEÇMİŞTEKİ bitiş deneme SAYILMIYOR', () => {
  /* Yenileme webhook'unda da aynı detay geliyor ve deneme çoktan bitmiş
     oluyor. Tarihe bakılmasaydı her yenilemede "deneme" sanılır ve para
     çekildiği hâlde ödeme satırı TRIAL yazılırdı. */
  const d = abonelikDenemesi({ trialDays: 7, trialEndDate: Date.now() - GUN });
  assert.equal(d.denemede, false);
  assert.equal(d.bitis, null);
});

test('abonelikDenemesi: deneme alanı YOKSA deneme yok', () => {
  const d = abonelikDenemesi({ startDate: Date.now(), endDate: Date.now() + 30 * GUN });
  assert.equal(d.denemede, false);
});

test('abonelikDenemesi: bitiş yoksa gün sayısından türetiliyor', () => {
  const bas = Date.now();
  const d = abonelikDenemesi({ trialDays: 7, startDate: bas });
  assert.equal(d.denemede, true);
  assert.equal(Math.round((d.bitis.getTime() - bas) / GUN), 7);
});

/* ═════════ 2. DENEMEYLE BAŞLAYAN ABONELİK ═════════ */

test('⚠️⚠️ DENEMEDE: ödeme PAID DEĞİL, paidAt YOK, plan YİNE AÇILIYOR', async () => {
  odemeTohumu();
  const bitis = Date.now() + 7 * GUN;
  mockIyzico({ trial: { gun: 7, bitis } });

  const sonuc = await processIyzicoCallback({ token: 'token-deneme' });

  const odeme = await prisma.payment.findUnique({ where: { id: 'pay-deneme' } });
  assert.equal(odeme.status, 'TRIAL', 'denemede ödeme PAID yazılıyor: alınmamış para');
  assert.equal(odeme.paidAt, null, 'denemede paidAt doldurulmuş: ciro raporu bu satırı sayar');
  assert.equal(odeme.planGranted, 'PRO', 'plan kaydı düşmüş');

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'PRO', 'deneme başladı ama yetki açılmamış');

  assert.equal(sonuc.trial, true, 'çağırana deneme olduğu bildirilmiyor');
});

test('⚠️⚠️ DENEMEDE: abonelik satırına ilk çekim tarihi yazılıyor', async () => {
  odemeTohumu();
  const bitis = Date.now() + 7 * GUN;
  mockIyzico({ trial: { gun: 7, bitis } });

  await processIyzicoCallback({ token: 'token-deneme' });

  const abonelik = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.ok(abonelik, 'abonelik satırı açılmamış');
  assert.ok(abonelik.trialEndsAt, 'ilk çekim tarihi yazılmamış: müşteri ne zaman ödeyeceğini göremez');
  assert.equal(new Date(abonelik.trialEndsAt).getTime(), bitis);
});

test('⚠️⚠️ DENEMEDE FATURA KAYDI AÇILMIYOR', async () => {
  odemeTohumu();
  mockIyzico({ trial: { gun: 7, bitis: Date.now() + 7 * GUN } });

  await processIyzicoCallback({ token: 'token-deneme' });

  const faturalar = await prisma.invoice.findMany({ where: {} });
  assert.deepEqual(faturalar, [], 'çekilmemiş para için fatura kaydı açılmış');
});

/* ═════════ 3. DENEMESİZ ABONELİK DEĞİŞMEDİ ═════════ */

test('DENEME YOKSA davranış AYNI: ödeme PAID ve paidAt dolu', async () => {
  odemeTohumu();
  mockIyzico({ trial: null });

  const sonuc = await processIyzicoCallback({ token: 'token-deneme' });

  const odeme = await prisma.payment.findUnique({ where: { id: 'pay-deneme' } });
  assert.equal(odeme.status, 'PAID', 'denemesiz abonelikte ödeme PAID yazılmıyor');
  assert.ok(odeme.paidAt, 'denemesiz abonelikte paidAt boş');
  assert.ok(!sonuc.trial, 'denemesiz abonelik deneme sanılıyor');

  const abonelik = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.equal(abonelik.trialEndsAt ?? null, null, 'deneme yokken ilk çekim tarihi yazılmış');
});
