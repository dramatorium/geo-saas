/**
 * Sembolik ₺100 ABONELİK test paketi.
 *
 * ⚠️⚠️ TEK ÇEKİMDEN FARKI: bu paket YİNELENEN. İptal edilmezse her ay çeker ve
 *    sağlayıcı tarafındaki plana bağlı. O yüzden var olma koşulu daha sıkı:
 *    bayrak + İKİ plan referansı. Referanssız bir abonelik paketi checkout
 *    anında `201052` verirdi; sessiz kalmaktansa katalogda hiç görünmesin.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Env'i AYARLI TUTARAK çalıştırır.
 *
 * ⚠️ ÖNCEKİ SÜRÜM YANLIŞTI ve iki testi kırıyordu: env'i `finally`de geri
 *    yüklüyordu, oysa `getTestAbonelikPaketi` bayrağı MODÜL YÜKLENİRKEN değil
 *    ÇAĞRI ANINDA okuyor. Yani assertion'lar env geri alındıktan sonra
 *    koşuyordu. Tek çekim paketinden farkı bu: o modül yüklenirken donuyor.
 *    Üretimde ikisi de doğru (env süreç boyunca sabit), yalnız test bunu
 *    bilmek zorunda.
 */
async function katalogla({ bayrak, giris, liste }, calistir) {
  const eski = {
    b: process.env.BILLING_TEST_PAKETI,
    g: process.env.IYZICO_TEST_GIRIS_PLAN_REFERENCE,
    l: process.env.IYZICO_TEST_LISTE_PLAN_REFERENCE,
  };
  const yaz = (ad, deger) => { if (deger === null || deger === undefined) delete process.env[ad]; else process.env[ad] = deger; };
  yaz('BILLING_TEST_PAKETI', bayrak);
  yaz('IYZICO_TEST_GIRIS_PLAN_REFERENCE', giris);
  yaz('IYZICO_TEST_LISTE_PLAN_REFERENCE', liste);
  try {
    const m = await import(`../../config/plans.js?a=${encodeURIComponent(`${bayrak}|${giris}|${liste}`)}`);
    return await calistir(m);
  } finally {
    yaz('BILLING_TEST_PAKETI', eski.b ?? null);
    yaz('IYZICO_TEST_GIRIS_PLAN_REFERENCE', eski.g ?? null);
    yaz('IYZICO_TEST_LISTE_PLAN_REFERENCE', eski.l ?? null);
  }
}

const TAM = { bayrak: 'true', giris: 'ref-giris', liste: 'ref-liste' };

test('⚠️⚠️ BAYRAK KAPALI: referanslar dolu olsa bile paket YOK', async () => {
  await katalogla({ ...TAM, bayrak: 'false' }, (m) => {
    assert.equal(m.getTestAbonelikPaketi(), null);
    assert.equal(m.getAnyPackage(m.TEST_ABONELIK_ID), null, 'birlesik katalogda gorunuyor');
  });
});

test('⚠️⚠️ REFERANS EKSIK: bayrak acik olsa bile paket YOK', async () => {
  /* Referanssiz abonelik paketi checkout aninda 201052 verirdi. */
  for (const eksik of [{ giris: null }, { liste: null }, { giris: null, liste: null }]) {
    await katalogla({ ...TAM, ...eksik }, (m) => {
      assert.equal(m.getTestAbonelikPaketi(), null, `eksik referansla paket cozuldu: ${JSON.stringify(eksik)}`);
    });
  }
});

test('UC KOSUL TAM: paket ₺100 aylik abonelik olarak cozuluyor', async () => {
  await katalogla(TAM, (m) => {
  const p = m.getTestAbonelikPaketi();
  assert.ok(p, 'uc kosul tamken paket yok');
  assert.equal(p.priceTRY, 100);
  assert.equal(p.indirimliTRY, 100, 'giris plani liste ile ayni tutarda olmali');
  assert.equal(p.billingType, 'SUBSCRIPTION');
  assert.equal(p.interval, 'MONTHLY');
  assert.equal(p.plan, 'PRO');
  assert.equal(p.testPaketi, true, 'test damgasi yok; panel onu urun karti sanir');
  });
});

test('⚠️ YETKI: test aboneligi GERCEK paketle AYNI limitleri veriyor', async () => {
  /* Farkli yetki verirse test edilen sey urun olmaz. */
  await katalogla(TAM, (m) => {
    /* ⚠️ ÖNCE PAKETİN VAR OLDUĞU ölçülüyor. Bu satır olmadan test SAHTE
       GEÇİYORDU: paket null olunca `getPaketLimitleri` iki tarafta da kademe
       limitlerine düşüyor ve eşitlik trivially sağlanıyor. */
    assert.ok(m.getAnyPackage(m.TEST_ABONELIK_ID), 'paket yok, karsilastirma anlamsiz');
    assert.deepEqual(
      m.getPaketLimitleri('PRO', m.TEST_ABONELIK_ID),
      m.getPaketLimitleri('PRO', 'yapay-zeka-danismanlik'),
    );
  });
});

test('KATALOG: getAnyPackage test aboneligini buluyor', async () => {
  /* Bulamazsa checkout paketi cozemez ve makbuzda paket adi bos kalir. */
  await katalogla(TAM, (m) => {
    assert.equal(m.getAnyPackage(m.TEST_ABONELIK_ID)?.billingType, 'SUBSCRIPTION');
    assert.equal(m.getAnyPackage('yapay-zeka-danismanlik')?.billingType, 'SUBSCRIPTION');
    assert.equal(m.getAnyPackage('yapay-zeka-danismanlik-tek-aylik')?.billingType, 'ONE_TIME');
  });
});

test('KATALOG: test aboneligi GERCEK paket listesine SIZMIYOR', async () => {
  /* `listBillingPackages` panelin urun kartlarini besliyor; oraya girerse
     ₺100'e PRO veren bir kart gercek paketlerin yaninda satilik gorunur. */
  await katalogla(TAM, (m) => {
    const adlar = m.listBillingPackages().map((p) => p.id);
    assert.ok(!adlar.includes(m.TEST_ABONELIK_ID), 'test aboneligi gercek katalogda');
    /* ⚠️ 2 -> 3 (2026-10-02, `baslangic-paketi` eklendi). Sayi elle pinli ve
       oyle kalmali: paket sessizce eksilirse ya da sizarsa bu iddia onu
       gormeden yesil kalir. */
    assert.equal(adlar.length, 3);
  });
});
