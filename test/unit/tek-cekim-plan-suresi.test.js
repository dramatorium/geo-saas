/**
 * Tek çekim ödemesinin SÜRE ve YETKİ değişmezleri.
 *
 * ⚠️⚠️ BU KATMAN PARAYA VE ERİŞİME AYNI ANDA DOKUNUYOR. İki yönde de sessiz
 *    hata mümkün:
 *      · Süre bitirici çalışmazsa bir kez ödeyen müşteri SONSUZA kullanır.
 *      · Fazla çalışırsa ödemesi süren müşterinin erişimi kesilir.
 *    Üstelik ikisi de kimseye hata vermez. O yüzden her kural kendi testinde.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createFakePrisma } from '../helpers/fakePrisma.js';
import { suresiDolanPlanlariDusur, tekCekimSuresiniUzat, GECIKME_PAYI_MS } from '../../services/billing/planExpiry.js';
import { getPaketLimitleri, getOneTimePackage, getAnyPackage, ONE_TIME_PACKAGES, YILLIK_AY_CARPANI } from '../../config/plans.js';

const GUN = 24 * 60 * 60 * 1000;
const SIMDI = new Date('2026-09-01T12:00:00.000Z');

async function ws(db, uzerine = {}) {
  return db.workspace.create({
    data: {
      id: uzerine.id || 'w1', name: 'Test', plan: 'PRO',
      planSource: 'ONE_TIME', planPaidUntil: null, ...uzerine,
    },
  });
}

/* ─────────────── Süre bitirici ─────────────── */

test('SURE: dolmus tek cekim plani FREE ye dusuyor', async () => {
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: new Date(SIMDI.getTime() - 10 * GUN) });

  const sonuc = await suresiDolanPlanlariDusur({ db, simdi: SIMDI });
  assert.equal(sonuc.dusurulen, 1);
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'FREE');
});

test('SURE: DOLMAMIS plana dokunulmuyor', async () => {
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: new Date(SIMDI.getTime() + 5 * GUN) });

  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 0);
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'PRO');
});

test('SURE: GECIKME PAYI icinde dusurulmuyor', async () => {
  /* ⚠️ Saat farki, gecikmis webhook ya da odeme anindaki kayma yuzunden
     musteriyi odedigi gunun sonunda kapi disinda birakmayalim. */
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: new Date(SIMDI.getTime() - (GECIKME_PAYI_MS / 2)) });

  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 0);
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'PRO');
});

test('⚠️ SURE: ABONELIK plani ASLA dusurulmuyor', async () => {
  /* Abonelikte durumu iyzico webhook'u yurutuyor. Buradan FREE'ye cekmek,
     odemesi devam eden musterinin erisimini keserdi. */
  const db = createFakePrisma();
  await ws(db, { planSource: 'SUBSCRIPTION', planPaidUntil: new Date(SIMDI.getTime() - 100 * GUN) });

  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 0);
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'PRO');
});

test('⚠️ SURE: ELLE atanmis plan ASLA dusurulmuyor', async () => {
  /* Pilot ve operator karari planlar sure tasimiyor. `MANUAL` varsayilan
     oldugu icin bu is yayina ciktigi gun HICBIR mevcut musteriyi etkilemiyor. */
  const db = createFakePrisma();
  await ws(db, { planSource: 'MANUAL', planPaidUntil: new Date(SIMDI.getTime() - 100 * GUN) });

  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 0);
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'PRO');
});

test('SURE: idempotent, ikinci tur ayni satiri gormuyor', async () => {
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: new Date(SIMDI.getTime() - 10 * GUN) });

  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 1);
  assert.equal((await suresiDolanPlanlariDusur({ db, simdi: SIMDI })).dusurulen, 0);
});

test('SURE: dusurme YALNIZ daraltiyor, plani yukseltmiyor', async () => {
  /* ⚠️ Tek yonlu olmasi sart: 08-14'te kapatilan delik yetkiyi ACAN bir
     yoldu. Bu is hicbir kosulda plan YUKSELTMEMELI. */
  const db = createFakePrisma();
  await ws(db, { id: 'w1', plan: 'FREE', planPaidUntil: new Date(SIMDI.getTime() - 10 * GUN) });

  await suresiDolanPlanlariDusur({ db, simdi: SIMDI });
  assert.equal((await db.workspace.findUnique({ where: { id: 'w1' } })).plan, 'FREE');
});

test('SURE: planPaidUntil TEMIZLENMIYOR (kayit kaliyor)', async () => {
  const bitis = new Date(SIMDI.getTime() - 10 * GUN);
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: bitis });

  await suresiDolanPlanlariDusur({ db, simdi: SIMDI });
  const satir = await db.workspace.findUnique({ where: { id: 'w1' } });
  assert.ok(satir.planPaidUntil, 'sure bilgisi silinmis; ne zamana kadar odendigi kayboldu');
  assert.equal(satir.planSource, 'ONE_TIME', 'koken silinmis; odeme hic yapilmamis gibi gorunuyor');
});

/* ─────────────── Süre uzatma ─────────────── */

test('UZATMA: ilk odeme bugunden baslayip ay ekliyor', async () => {
  const db = createFakePrisma();
  await ws(db, { plan: 'FREE', planSource: 'MANUAL' });

  const { planPaidUntil } = await tekCekimSuresiniUzat('w1', { plan: 'PRO', ayAdedi: 1 }, { db, simdi: SIMDI });
  const beklenen = new Date(SIMDI.getTime()); beklenen.setMonth(beklenen.getMonth() + 1);
  assert.equal(planPaidUntil.toISOString(), beklenen.toISOString());

  const satir = await db.workspace.findUnique({ where: { id: 'w1' } });
  assert.equal(satir.plan, 'PRO');
  assert.equal(satir.planSource, 'ONE_TIME');
});

test('⚠️ UZATMA: ERKEN yenileyen musteri kalan suresini KAYBETMIYOR', async () => {
  /* Uzerine yazsaydik, suresi dolmadan yenileyen musteri odedigi gunleri
     kaybederdi. Yeni sure mevcut bitisin USTUNE ekleniyor. */
  const kalan = new Date(SIMDI.getTime() + 20 * GUN);
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: kalan });

  const { planPaidUntil } = await tekCekimSuresiniUzat('w1', { plan: 'PRO', ayAdedi: 1 }, { db, simdi: SIMDI });
  const beklenen = new Date(kalan.getTime()); beklenen.setMonth(beklenen.getMonth() + 1);
  assert.equal(planPaidUntil.toISOString(), beklenen.toISOString(), 'kalan sure yutuldu');
});

test('UZATMA: suresi GECMIS musteri bugunden basliyor', async () => {
  /* Gecmis tarihe eklemek, odedigi ayin bir kismini yemis olurdu. */
  const db = createFakePrisma();
  await ws(db, { planPaidUntil: new Date(SIMDI.getTime() - 60 * GUN) });

  const { planPaidUntil } = await tekCekimSuresiniUzat('w1', { plan: 'PRO', ayAdedi: 1 }, { db, simdi: SIMDI });
  const beklenen = new Date(SIMDI.getTime()); beklenen.setMonth(beklenen.getMonth() + 1);
  assert.equal(planPaidUntil.toISOString(), beklenen.toISOString());
});

test('UZATMA: yillik 12 ay ekliyor', async () => {
  const db = createFakePrisma();
  await ws(db, { plan: 'FREE' });
  const { planPaidUntil } = await tekCekimSuresiniUzat('w1', { plan: 'PRO', ayAdedi: 12 }, { db, simdi: SIMDI });
  const beklenen = new Date(SIMDI.getTime()); beklenen.setMonth(beklenen.getMonth() + 12);
  assert.equal(planPaidUntil.toISOString(), beklenen.toISOString());
});

/* ─────────────── Yetki: ödeme yöntemi ayrıcalık yaratmıyor ─────────────── */

test('⚠️⚠️ YETKI: tek cekim paketi abonelik kardesiyle AYNI limitleri veriyor', async () => {
  /* ⚠️ Bu testin varlik sebebi: `getPaketLimitleri` eskiden yalniz
     `BILLING_PACKAGES`e bakiyordu. Tek cekim paketi orada bulunamayinca overgu
     COZULEMEZ ve musteri kademenin TAMAMINI alirdi. Yani banka kartiyla odeyen
     SEO Danismanligi musterisi, kredi kartiyla odeyenin alamadigi injector'i
     acardi: 08-14'te olculerek kapatilan deligin birebir aynisi, bu sefer
     ODEME YONTEMINE gore. */
  for (const kaynak of ['yapay-zeka-danismanlik', 'yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    const abonelik = getPaketLimitleri('PRO', kaynak);
    for (const donem of ['aylik', 'yillik']) {
      const tek = getPaketLimitleri('PRO', `${kaynak}-tek-${donem}`);
      assert.deepEqual(tek, abonelik, `${kaynak}-tek-${donem} farkli yetki veriyor`);
    }
  }
});

test('YETKI: tek cekim paketi kademeyi GENISLETEMIYOR', async () => {
  /* Overgu tek yonlu: yalniz kisar. FREE kademede tek cekim paketi PRO
     limitlerini ACAMAZ. */
  const free = getPaketLimitleri('FREE', null);
  const tek = getPaketLimitleri('FREE', 'kurumsal-danismanlik-tek-yillik');
  assert.equal(tek.sites, free.sites);
  assert.ok(tek.manualScans <= free.manualScans, 'tek cekim FREE kademeyi genisletti');
});

test('KATALOG: altı tek çekim paketi var ve fiyatları aboneliğin katı', async () => {
  /* ⚠️ ALTI -> DÖRT (2026-09-07, SEO Paketi kaldırıldı) -> ALTI (2026-10-02,
     Başlangıç Paketi eklendi: aylık + yıllık kardeşi). Sayı elle pinli, çünkü
     katalog sessizce eksilirse aşağıdaki fiyat iddiaları o paketi hiç görmeden
     yeşil kalır. */
  assert.equal(Object.keys(ONE_TIME_PACKAGES).length, 6);
  const aylik = getOneTimePackage('yapay-zeka-danismanlik-tek-aylik');
  const yillik = getOneTimePackage('yapay-zeka-danismanlik-tek-yillik');
  /* ⚠️ Fiyat İKİ KEZ değişti, ikisi de kullanıcı kararı:
       2026-09-07  15.000 -> 9.990  (düşüş)
       2026-09-20   9.990 -> 10.000 (yuvarlama; ekrandaki indirimli rakam
                                     9.000 çıksın diye, liste onun %111'i)
     Sayı ELLE PINLI ve öyle kalmalı: fiyat sessizce değişemesin, bu bir
     ticari karar. Katalogda değiştirirsen buraya da yaz. */
  assert.equal(aylik.priceTRY, 10000);
  /* ⚠️⚠️ ÇARPAN 12'DEN 9,6'YA İNDİ (2026-08-28, kullanıcı kararı: yıllık peşinde
     %20 indirim). Bu test o kararı YAKALADIĞI için doğru çalıştı: sabit `10000*12`
     yazılıydı ve fiyat sessizce değişemedi.
     ⚠️ Sayı artık SABİT DEĞİL, tek kaynaktan (`YILLIK_AY_CARPANI`) okunuyor;
        sabit yazmak aynı testi bir sonraki fiyat kararında yine kırardı ve
        kolladığı şey fiyatın kendisi değil, fiyatın TEK KAYNAKTAN türetilmesi.
     ⚠️ Çarpanın landing ile aynı olduğunu ayrı bir nöbetçi kolluyor
        (`test/billing-landing-fiyat.test.js`); orada ayrışma ölçülmüştü. */
  assert.equal(YILLIK_AY_CARPANI, 9.6, 'yillik carpani degismis; bu bir FIYAT karari, sessizce yapilamaz');
  /* ⚠️⚠️ BU SATIR BİR ÜRÜN KUSURUNU GİZLİYORDU. Beklenen değeri `Math.round`
     ile hesaplayıp ürünü yuvarlamadan karşılaştırıyordu; liste fiyatları 9,6
     çarpanıyla tam sayı verdiği sürece (15.000 x 9,6 = 144.000) iki taraf
     aynı sayıya düşüyor ve kusur görünmüyordu. Fiyat 9.999'a inince çarpım
     95.990,4 çıktı, yani kuruşun altında bir tutar. Ürün artık yuvarlıyor
     (`config/plans.js` -> `tekCekimTuret`) ve bu iddia da tam sayı olduğunu
     AYRICA kolluyor.
     ⚠️ 09-20'de liste 10.000 olunca çarpım yine tam sayı (96.000); yuvarlama
        kusuru bu fiyatta GÖRÜNMEZ. Yuvarlama iddiasını bu yüzden silme, bir
        sonraki küsuratlı fiyatta yine tek koruma o olacak. */
  assert.equal(yillik.priceTRY, Math.round(10000 * YILLIK_AY_CARPANI), 'yillik fiyat carpandan turetilmiyor');
  assert.ok(Number.isInteger(yillik.priceTRY),
    `yillik fiyat tam sayi degil (${yillik.priceTRY}): kurusun altinda tutar odeme saglayicisina gonderilemez`);
  assert.ok(Number.isInteger(aylik.priceTRY), 'aylik fiyat tam sayi degil');
  assert.equal(aylik.billingType, 'ONE_TIME');
  assert.equal(aylik.plan, getAnyPackage('yapay-zeka-danismanlik').plan, 'ayni hizmet farkli kademe veriyor');
});

test('KATALOG: getAnyPackage her iki katalogda da buluyor', async () => {
  assert.equal(getAnyPackage('yapay-zeka-danismanlik').billingType, 'SUBSCRIPTION');
  assert.equal(getAnyPackage('yapay-zeka-danismanlik-tek-aylik').billingType, 'ONE_TIME');
  assert.equal(getAnyPackage('olmayan-paket'), null);
});
