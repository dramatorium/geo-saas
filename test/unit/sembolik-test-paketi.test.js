/**
 * Sembolik ₺100 test paketi: VAR OLMA KOŞULU ve yetki eşitliği.
 *
 * ⚠️⚠️ BU PAKET ₺100'E PRO VERİYOR. Katalogda yanlışlıkla kalırsa gerçek bir
 *    müşteri onu satın alabilir. Buradaki testlerin asıl işi paketin
 *    ÇALIŞTIĞINI değil, bayrak kapalıyken HİÇ VAR OLMADIĞINI kilitlemek.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

/* ⚠️ Katalog modül yüklenirken bayrağı okuyor, yani env'i sonradan değiştirmek
   yetmez: iki durumu ayrı ayrı YÜKLEYEREK ölçüyoruz. Sorgu dizesi ES modül
   önbelleğini atlatmak için. */
async function katalogYukle(bayrak) {
  const onceki = process.env.BILLING_TEST_PAKETI;
  process.env.BILLING_TEST_PAKETI = bayrak;
  try {
    return await import(`../../config/plans.js?bayrak=${encodeURIComponent(String(bayrak))}`);
  } finally {
    if (onceki === undefined) delete process.env.BILLING_TEST_PAKETI;
    else process.env.BILLING_TEST_PAKETI = onceki;
  }
}

test('⚠️⚠️ BAYRAK KAPALI: test paketi katalogda HIC YOK', async () => {
  /* "Gizli ama var" birakmak, kaynagi goren herkes icin ₺100'e PRO demekti.
     Uc bilinen id ile cagrilsa bile paket cozulmemeli. */
  const m = await katalogYukle('false');
  assert.equal(m.getOneTimePackage(m.TEST_PAKETI_ID), null, 'bayrak kapaliyken paket cozuluyor');
  assert.equal(m.getAnyPackage(m.TEST_PAKETI_ID), null, 'birlesik katalogda gorunuyor');
  assert.ok(!(m.TEST_PAKETI_ID in m.ONE_TIME_PACKAGES), 'katalogda satir var');
});

test('BAYRAK KAPALI: gercek paketler etkilenmiyor', async () => {
  const m = await katalogYukle('false');
  /* ⚠️ 4 -> 6 (2026-10-02, Başlangıç Paketi'nin aylık + yıllık kardeşi).
     Sayı elle pinli: sembolik test paketi sızarsa ya da gerçek bir paket
     sessizce düşerse bu satır görür. */
  assert.equal(Object.keys(m.ONE_TIME_PACKAGES).length, 6);
  assert.ok(m.getOneTimePackage('yapay-zeka-danismanlik-tek-aylik'));
});

test('BAYRAK ACIK: paket ₺100, PRO, 1 ay', async () => {
  const m = await katalogYukle('true');
  const p = m.getOneTimePackage(m.TEST_PAKETI_ID);
  assert.ok(p, 'bayrak acikken paket yok');
  assert.equal(p.priceTRY, 100);
  assert.equal(p.plan, 'PRO');
  assert.equal(p.ayAdedi, 1, 'sure 1 ay degil; yanlislikla satilirsa erisim gec kapanir');
  assert.equal(p.billingType, 'ONE_TIME');
  assert.equal(p.testPaketi, true, 'test damgasi yok; loglarda ayirt edilemez');
});

test('⚠️ BAYRAK ACIK: test paketi GERCEK paketle AYNI yetkiyi veriyor', async () => {
  /* Test paketi gercek paketten farkli yetki verirse test ettigin sey urun
     olmaz. Ayrica farkli limit, overgu cozumunde sessiz bir ayrisma demek. */
  const m = await katalogYukle('true');
  const gercek = m.getPaketLimitleri('PRO', 'yapay-zeka-danismanlik');
  const test = m.getPaketLimitleri('PRO', m.TEST_PAKETI_ID);
  assert.deepEqual(test, gercek, 'test paketi farkli limit veriyor');
});

test('BAYRAK: yalniz tam "true" aciyor', async () => {
  /* Yanlislikla '1', 'evet', 'TRUE' yazilmasi paketi ACMAMALI: belirsiz
     degerde KAPALI kalmak, belirsiz degerde ACIK kalmaktan iyidir. */
  for (const deger of ['1', 'evet', 'TRUE', 'yes', '']) {
    const m = await katalogYukle(deger);
    assert.equal(m.getOneTimePackage(m.TEST_PAKETI_ID), null, `"${deger}" degeri paketi acti`);
  }
});
