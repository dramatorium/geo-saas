/**
 * Kendi yürüttüğümüz yinelenen çekimin durum makinesi.
 *
 * ⚠️⚠️ BU DOSYANIN EN ÖNEMLİ TESTİ ÇİFT ÇEKİM KAPISI. Bir dönem için ikinci
 *    satır açılamamalı; kapıyı uygulama değil veritabanı tutuyor
 *    (`@@unique([mandateId, periodStart])`). O kapı düşerse çakışan iki koşu
 *    müşteriden iki kez para çeker ve bu, üründeki en kötü hata türü.
 *
 * ⚠️ Sağlayıcı çağrısı YOK: bu katman bilerek yalnız durum makinesi. Para
 *    hareketi ayrı katmanda ve testleri de orada.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  yetkiOlustur, yetkiIptal, vaktiGelenYetkiler, donemKap,
  sonrakiCekimAni, ODEME_ONCESI_GUN,
} from '../services/billing/recurringMandate.js';
import { getAnyPackage } from '../config/plans.js';

const WS = 'ws-yinelenen';
const KART = 'kart-yinelenen';
const AYLIK = 'seo-danismanlik-tek-aylik';

const AN = new Date('2026-09-01T10:00:00.000Z');

function kurulum({ planPaidUntil = null } = {}) {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'FREE', planPaidUntil, planSource: 'MANUAL', planPackageId: null,
  }]);
  prisma.__seed('storedCard', [{
    id: KART, workspaceId: WS, provider: 'iyzico',
    cardUserKey: 'cuk-1', cardToken: 'tok-1', lastFour: '4242', cardType: 'DEBIT_CARD',
  }]);
}

beforeEach(() => kurulum());

/* ─────────────── yetki kurulumu ─────────────── */

test('YETKI: aylik tek cekim paketiyle kuruluyor, tutar DONDURULUYOR', async () => {
  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  assert.equal(y.status, 'ACTIVE');
  assert.equal(y.packageId, AYLIK);
  /* ⚠️ Tutar katalogtan ONAY ANINDA kopyalanıyor. Çekim anında okusaydık bir
     zam, müşterinin onaylamadığı tutarı sessizce çekerdi. */
  assert.equal(Number(y.amountTRY), getAnyPackage(AYLIK).priceTRY);
  assert.equal(y.consentAt.valueOf(), AN.valueOf(), 'onay ani kaydedilmemis');
});

test('⚠️⚠️ YETKI: AKTIF ABONELIGI olana kurulmuyor (iki motor cakismasi)', async () => {
  /* İkisi birden olsaydı hangisinin planı verdiği belirsizleşir ve müşteriden
     İKİ KEZ para çekilirdi. Aynı kapının tersi `createOneTimeCheckout`ta. */
  prisma.__seed('billingSubscription', [{
    id: 'sub-1', workspaceId: WS, provider: 'iyzico', packageId: 'seo-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'r1', pricingPlanReferenceCode: 'p1',
  }]);

  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN }),
    /aktif bir abonelik/i,
  );
});

test('YETKI: TERMINAL abonelik engel DEGIL', async () => {
  /* İptal etmiş müşteri yinelenen çekime geçebilmeli; yoksa bayat bir satır
     müşteriyi kalıcı olarak kilitlerdi. */
  prisma.__seed('billingSubscription', [{
    id: 'sub-2', workspaceId: WS, provider: 'iyzico', packageId: 'seo-danismanlik',
    plan: 'PRO', status: 'CANCELED', subscriptionReferenceCode: 'r2', pricingPlanReferenceCode: 'p2',
  }]);

  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  assert.equal(y.status, 'ACTIVE');
});

test('⚠️ YETKI: ABONELIK paketiyle kurulmuyor', async () => {
  /* Abonelik paketi verilirse sağlayıcı planına düşerdi ve bu motorun var olma
     sebebi (banka kartı) ortadan kalkardı. */
  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: 'seo-danismanlik' }, { simdi: AN }),
    /tek çekim paketiyle/i,
  );
});

test('⚠️ YETKI: YILLIK tek cekim paketiyle kurulmuyor', async () => {
  /* Yıllık paketi aylık tekrarlasaydık müşteriden her ay bir yıllık ücret
     çekerdik. Ayrı bir kapı, çünkü yıllık da `ONE_TIME`. */
  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: 'seo-danismanlik-tek-yillik' }, { simdi: AN }),
    /aylık paketle/i,
  );
});

test('YETKI: baskasinin karti kullanilamiyor', async () => {
  prisma.__seed('workspace', [{ id: 'ws-baska', name: 'B', plan: 'FREE', planSource: 'MANUAL' }]);
  prisma.__seed('storedCard', [{
    id: 'kart-baska', workspaceId: 'ws-baska', provider: 'iyzico',
    cardUserKey: 'cuk-2', cardToken: 'tok-2',
  }]);

  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: 'kart-baska', packageId: AYLIK }, { simdi: AN }),
    /Saklı kart bulunamadı/i,
  );
});

test('YETKI: SILINMIS kartla kurulmuyor', async () => {
  await prisma.storedCard.update({ where: { id: KART }, data: { deletedAt: AN } });
  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN }),
    /silinmiş/i,
  );
});

test('YETKI: ikinci kez kurulamiyor (mevcut aktif yetki)', async () => {
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await assert.rejects(
    () => yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN }),
    /zaten bir yinelenen çekim/i,
  );
});

test('YETKI: IPTAL sonrasi yeniden kurulabiliyor', async () => {
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await yetkiIptal(WS, { by: 'CUSTOMER' }, { simdi: AN });

  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  assert.equal(y.status, 'ACTIVE');
  assert.equal(y.canceledAt, null, 'iptal izi temizlenmemis');
  assert.equal(y.failureCount, 0, 'basarisizlik sayaci temizlenmemis');
});

/* ─────────────── takvim ─────────────── */

test('⚠️ TAKVIM: ilk cekim odenmis surenin BITISINDEN ONCE', async () => {
  /* Bitiş gününde çekseydik ve çekim başarısız olsaydı, müşteri daha ilk
     tekrar denemeden erişimini kaybederdi. Erken çekmek bir şey kaybettirmiyor:
     `tekCekimSuresiniUzat` yeni süreyi mevcut bitişin üstüne ekliyor. */
  const bitis = new Date('2026-10-01T10:00:00.000Z');
  kurulum({ planPaidUntil: bitis });

  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  const beklenen = new Date(bitis.getTime() - ODEME_ONCESI_GUN * 24 * 60 * 60 * 1000);
  assert.equal(y.nextChargeAt.valueOf(), beklenen.valueOf());
  assert.equal(sonrakiCekimAni(bitis).valueOf(), beklenen.valueOf());
});

test('TAKVIM: odenmis sure YOKSA ilk cekim hemen', async () => {
  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  assert.equal(y.nextChargeAt.valueOf(), AN.valueOf());
});

test('TAKVIM: GECMIS bitis tarihi ileriye sayilmiyor', async () => {
  kurulum({ planPaidUntil: new Date('2026-08-01T10:00:00.000Z') });
  const y = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  assert.equal(y.nextChargeAt.valueOf(), AN.valueOf(), 'gecmis tarihten cekim ani turetilmis');
});

/* ─────────────── vakti gelenler ─────────────── */

test('SIRA: vakti gelen ACTIVE ve PAST_DUE yetkiler cikiyor, gelecek olan cikmiyor', async () => {
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  assert.equal((await vaktiGelenYetkiler({ simdi: AN })).length, 1);

  await prisma.recurringMandate.update({ where: { workspaceId: WS }, data: { status: 'PAST_DUE' } });
  assert.equal((await vaktiGelenYetkiler({ simdi: AN })).length, 1, 'PAST_DUE sirada gorunmuyor');

  await prisma.recurringMandate.update({ where: { workspaceId: WS }, data: { status: 'CANCELED' } });
  assert.equal((await vaktiGelenYetkiler({ simdi: AN })).length, 0, 'iptal edilmis yetki cekiliyor');
});

test('SIRA: vakti GELMEMIS yetki cikmiyor', async () => {
  kurulum({ planPaidUntil: new Date('2026-12-01T10:00:00.000Z') });
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  assert.equal((await vaktiGelenYetkiler({ simdi: AN })).length, 0);
});

/* ─────────────── ÇİFT ÇEKİM KAPISI ─────────────── */

test('⚠️⚠️ CIFT CEKIM: ayni donem IKINCI KEZ kapilamiyor', async () => {
  /* Bu dosyanın en önemli testi. Kapı veritabanında
     (`@@unique([mandateId, periodStart])`); ikinci koşu P2002 alıp null
     dönmeli ve o tur hiçbir şey yapmamalı. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  const birinci = await donemKap(yetki);
  assert.ok(birinci?.yeni, 'ilk kapma basarisiz');

  const ikinci = await donemKap(yetki);
  assert.equal(ikinci, null, 'AYNI DONEM IKINCI KEZ KAPILDI, cift cekim mumkun');

  const satirlar = await prisma.recurringCharge.findMany({ where: { mandateId: yetki.id } });
  assert.equal(satirlar.length, 1, `donem basina bir satir olmali, ${satirlar.length} var`);
});

test('⚠️⚠️ CIFT CEKIM: donem anahtari TARIH DEGERINE gore calisiyor', async () => {
  /* Ayrı bir `Date` nesnesi aynı anı gösterdiğinde de çakışma sayılmalı.
     Kimlik karşılaştırması yapan bir düzenek bu testi SAHTE GEÇİRİRDİ; sahte
     istemci bu yüzden değere göre karşılaştırıyor. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await donemKap(yetki);

  /* Aynı anı gösteren AYRI bir nesne. */
  const kopya = { ...yetki, nextChargeAt: new Date(yetki.nextChargeAt.valueOf()) };
  assert.notEqual(kopya.nextChargeAt, yetki.nextChargeAt, 'test kurulumu yanlis: ayni nesne');

  assert.equal(await donemKap(kopya), null, 'ayni an farkli nesne cakisma saymadi');
});

test('⚠️⚠️ CIFT CEKIM: KISIT VERITABANINDA, uygulama katmaninda degil', async () => {
  /* ⚠️⚠️ ÖNCEKİ TEST TEK BAŞINA YETMİYOR ve sebebi ince: `donemKap` önce
     `findFirst` yapıyor, yani ikinci çağrı UYGULAMA katmanında dönüyor ve
     veritabanı kısıtı hiç denenmiyor. `@@unique` kaldırılsa o test yine
     geçerdi. Burada kısıtın kendisi ölçülüyor: aynı (mandateId, periodStart)
     ile ikinci ekleme P2002 vermeli. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  const veri = { mandateId: yetki.id, periodStart: yetki.nextChargeAt, status: 'CLAIMED' };

  await prisma.recurringCharge.create({ data: veri });
  await assert.rejects(
    () => prisma.recurringCharge.create({ data: { ...veri, periodStart: new Date(yetki.nextChargeAt.valueOf()) } }),
    (e) => e.code === 'P2002',
    'donem tekilligi VERITABANINDA yok; cakisan iki kosu iki kez para ceker',
  );
});

test('⚠️⚠️ CIFT CEKIM: YARIS durumunda ikinci kosu P2002 yiyip cekiliyor', async () => {
  /* Gerçek yarış: iki koşu da `findFirst` yaptı, ikisi de boş gördü, sonra
     ikisi de yazmaya kalktı. `findFirst`i boş döndüren bir kabukla o anı
     kuruyorum; `create` gerçek sahte istemciye gidiyor, yani kısıt canlı.
     `donemKap` bu durumda ÇÖKMEMELI, `null` dönüp turu atlamalı. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  const kabuk = {
    recurringCharge: {
      findFirst: async () => null,
      create: (arg) => prisma.recurringCharge.create(arg),
    },
  };

  const birinci = await donemKap(yetki, { db: kabuk });
  assert.ok(birinci?.yeni, 'ilk kosu yazamadi');

  const ikinci = await donemKap(yetki, { db: kabuk });
  assert.equal(ikinci, null, 'yaris kaybeden kosu null donmedi; cift cekim mumkun');

  const satirlar = await prisma.recurringCharge.findMany({ where: { mandateId: yetki.id } });
  assert.equal(satirlar.length, 1, `yarista ${satirlar.length} satir olustu`);
});

test('⚠️⚠️ CIFT CEKIM: BASARILI donem tekrar denenmiyor', async () => {
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  const { charge } = await donemKap(yetki);
  await prisma.recurringCharge.update({
    where: { id: charge.id }, data: { status: 'SUCCEEDED', succeededAt: AN },
  });

  assert.equal(await donemKap(yetki), null, 'odenmis donem yeniden kapildi');
});

test('⚠️⚠️ CIFT CEKIM: SONUCU BILINMEYEN (CLAIMED) donem korlemesine tekrar DENENMIYOR', async () => {
  /* Kapılmış ama sonuçlanmamış satır, sağlayıcı çağrısının ortasında sürecin
     öldüğü anlamına gelir: o çekimin gerçekleşip gerçekleşmediğini bilmiyoruz.
     Varsayılan DOKUNMA. Az çekmek, iki kez çekmekten iyidir. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await donemKap(yetki);

  assert.equal(await donemKap(yetki), null, 'sonucu bilinmeyen donem tekrar denendi');
});

test('TEKRAR DENEME: BASARISIZ donem AYNI satiri kullaniyor', async () => {
  /* Yeni dönem açsaydı her başarısızlık ayrı bir dönem sayılır ve tekrar
     deneme sayacı hiç dolmazdı. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  const { charge } = await donemKap(yetki);
  await prisma.recurringCharge.update({
    where: { id: charge.id }, data: { status: 'FAILED', attemptCount: 1, failureCode: '10051' },
  });

  const tekrar = await donemKap(yetki);
  assert.ok(tekrar, 'basarisiz donem tekrar denenemedi');
  assert.equal(tekrar.yeni, false);
  assert.equal(tekrar.charge.id, charge.id, 'yeni satir acilmis');
  assert.equal(tekrar.charge.attemptCount, 1, 'deneme sayaci sifirlanmis');
});

test('DONEM: FARKLI donem ayri satir aciyor', async () => {
  /* Kapı dönemi kilitliyor, yetkiyi değil: sonraki ay yeniden çekilebilmeli. */
  const yetki = await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await donemKap(yetki);

  const sonraki = { ...yetki, nextChargeAt: new Date('2026-10-01T10:00:00.000Z') };
  const ikinci = await donemKap(sonraki);
  assert.ok(ikinci?.yeni, 'sonraki donem kapilamadi');

  const satirlar = await prisma.recurringCharge.findMany({ where: { mandateId: yetki.id } });
  assert.equal(satirlar.length, 2);
});

/* ─────────────── iptal ─────────────── */

test('⚠️ IPTAL: erisimi ANINDA KESMIYOR', async () => {
  /* Müşteri ödediği ayı sonuna kadar kullanmalı; planı hemen düşürmek,
     parasını aldığımız günleri geri almak olurdu. */
  const bitis = new Date('2026-10-01T10:00:00.000Z');
  kurulum({ planPaidUntil: bitis });
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO', planSource: 'ONE_TIME' } });
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });

  await yetkiIptal(WS, { by: 'CUSTOMER' }, { simdi: AN });

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'PRO', 'iptal plani ANINDA dusurdu');
  assert.equal(ws.planPaidUntil.valueOf(), bitis.valueOf(), 'odenmis sure kisaltildi');
});

test('IPTAL: idempotent', async () => {
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  const bir = await yetkiIptal(WS, { by: 'CUSTOMER' }, { simdi: AN });
  const iki = await yetkiIptal(WS, { by: 'OPERATOR' }, { simdi: new Date('2026-09-05T00:00:00.000Z') });

  assert.equal(iki.canceledBy, bir.canceledBy, 'ikinci iptal ilkini ezdi');
  assert.equal(iki.canceledAt.valueOf(), bir.canceledAt.valueOf());
});

test('IPTAL: iptal edilmis yetki cekim sirasina GIRMIYOR', async () => {
  await yetkiOlustur({ workspaceId: WS, storedCardId: KART, packageId: AYLIK }, { simdi: AN });
  await yetkiIptal(WS, { by: 'CUSTOMER' }, { simdi: AN });
  assert.equal((await vaktiGelenYetkiler({ simdi: AN })).length, 0);
});
