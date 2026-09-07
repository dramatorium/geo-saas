/**
 * FATURA TAKİBİ: hiçbir ödeme faturasız kalmasın.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). Fatura kesmek yasal yükümlülük ama üründe "bu
 *    ödemenin faturası kesildi mi" bilgisi HİÇ yoktu; üstelik fatura bilgileri
 *    de hiçbir yere yazılmıyordu (checkout'ta iyzico'ya iletilip
 *    unutuluyordu). Yani fatura kesilemez durumdaydık.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: BELGE TÜRÜ TAHMİN EDİLMİYOR. Müşteri e-Fatura
 *    mükellefiyse ona e-Arşiv kesmek GEÇERLİ BELGE ÜRETMEZ. Elimizdeki tek
 *    sinyal VKN/TCKN uzunluğu ve o yalnız "birey mi şirket mi" diyor,
 *    mükellefiyeti söylemiyor. "Şirketse e-Fatura" varsaymak, sisteme kayıtlı
 *    olmayan her şirkete yanlış belge kesmek olurdu. Şirkette tür BELİRSİZ
 *    kalıyor ve operatöre soruluyor.
 *
 * ⚠️ Bu katman SAĞLAYICIDAN BAĞIMSIZ: fatura ister FastEntegre panelinden elle
 *    kesilsin ister bir entegratörün API'siyle otomatik, tablo ve akış aynı.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  belgeTuruOner, faturaKaydiAc, bekleyenFaturalar, faturaKesildi, faturaBasarisiz,
} from '../services/billing/faturaTakibi.js';

const WS = 'ws-fatura';

const BIREY = {
  contactName: 'Ayşe Yılmaz', identityNumber: '11111111111',
  address: 'Adres 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};
const SIRKET = { ...BIREY, contactName: 'Örnek Ltd Şti', identityNumber: '1111111111' };

function odemeEkle({ id = 'pay-1', status = 'PAID', snapshot = BIREY, amount = 9000, createdAt = new Date() } = {}) {
  prisma.__seed('payment', [{
    id, workspaceId: WS, provider: 'iyzico', providerRef: `ref-${id}`,
    packageId: 'yapay-zeka-danismanlik', billingType: 'SUBSCRIPTION', amount,
    currency: 'TRY', status, planGranted: status === 'PAID' ? 'PRO' : null,
    billingSnapshot: snapshot, paidAt: status === 'PAID' ? createdAt : null, createdAt,
  }]);
  return prisma.payment.findUnique({ where: { id } });
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', planSource: 'SUBSCRIPTION' }]);
});

/* ─────────────── belge türü ─────────────── */

test('BELGE TURU: TCKN (11 hane) -> E_ARSIV', () => {
  /* Birey e-Fatura mükellefi OLAMAZ, burada kesin konuşabiliyoruz. */
  assert.equal(belgeTuruOner(BIREY), 'E_ARSIV');
});

test('⚠️⚠️ BELGE TURU: VKN (10 hane) -> BELIRSIZ, "e-Fatura" DIYE TAHMIN ETMIYOR', () => {
  /* Bu dosyanın en önemli testi. 10 haneli VKN o şirketin e-Fatura sistemine
     KAYITLI olduğunu söylemiyor; kayıtlıysa e-Fatura, değilse e-Arşiv. Tahmin
     etmek, kayıtlı olmayan her şirkete yanlış belge kesmek olurdu. */
  assert.equal(belgeTuruOner(SIRKET), 'BELIRSIZ');
  assert.notEqual(belgeTuruOner(SIRKET), 'E_FATURA', 'sirkete korlemesine e-Fatura atanmis');
});

test('BELGE TURU: kimlik yoksa/bozuksa BELIRSIZ', () => {
  assert.equal(belgeTuruOner(null), 'BELIRSIZ');
  assert.equal(belgeTuruOner({ identityNumber: '123' }), 'BELIRSIZ');
});

/* ─────────────── kayıt açma ─────────────── */

test('⚠️⚠️ KAYIT: odenmis her odeme icin fatura kaydi aciliyor', async () => {
  /* Bu düşerse ödeme faturasız kalır ve kimse fark etmez. */
  const odeme = await odemeEkle();
  const kayit = await faturaKaydiAc(odeme);

  assert.ok(kayit, 'fatura kaydi acilmadi');
  assert.equal(kayit.durum, 'BEKLIYOR');
  assert.equal(kayit.belgeTuru, 'E_ARSIV');
});

test('⚠️ KAYIT: ODENMEMIS odemeye kayit ACILMIYOR', async () => {
  /* PENDING bir ödemeye fatura beklemek, tahsil edilmemiş satış için fatura
     beklemek olurdu; FAILED için zaten anlamsız. */
  const bekleyen = await odemeEkle({ id: 'pay-pending', status: 'PENDING' });
  assert.equal(await faturaKaydiAc(bekleyen), null);

  const basarisiz = await odemeEkle({ id: 'pay-failed', status: 'FAILED' });
  assert.equal(await faturaKaydiAc(basarisiz), null);

  assert.equal((await prisma.invoice.findMany({ where: {} })).length, 0);
});

test('⚠️ KAYIT: IDEMPOTENT, ikinci cagri yeni kayit ACMIYOR', async () => {
  /* Callback iki kez koşarsa aynı tahsilat için iki belge beklenmemeli. */
  const odeme = await odemeEkle();
  const bir = await faturaKaydiAc(odeme);
  const iki = await faturaKaydiAc(odeme);

  assert.equal(iki.id, bir.id);
  assert.equal((await prisma.invoice.findMany({ where: {} })).length, 1);
});

test('⚠️⚠️ KAYIT: ODEME BASINA TEK fatura (veritabani kisiti)', async () => {
  /* Uygulama katmanı atlansa bile ikinci kayıt açılamamalı. */
  const odeme = await odemeEkle();
  await faturaKaydiAc(odeme);

  await assert.rejects(
    () => prisma.invoice.create({ data: { paymentId: odeme.id, workspaceId: WS } }),
    (e) => e.code === 'P2002',
    'ayni odeme icin IKINCI fatura kaydi acilabiliyor',
  );
});

test('⚠️ KAYIT: hata ODEME AKISINI BOZMUYOR (yutuluyor)', async () => {
  /* Para alındı, plan verildi; fatura kaydı burada patlarsa fırlatmak çalışan
     bir ödemeyi geri almak olurdu. Operatör eksik faturayı listeden görür. */
  const odeme = await odemeEkle();
  const bozukDb = { invoice: { findUnique: async () => { throw new Error('db down'); } } };

  const sonuc = await faturaKaydiAc(odeme, { db: bozukDb });
  assert.equal(sonuc, null, 'hata firlatilmis, odeme akisi bozulur');
});

/* ─────────────── bekleyenler listesi ─────────────── */

test('⚠️ LISTE: bekleyenler ESKIDEN YENIYE siralaniyor', async () => {
  /* Yeniden eskiye sıralasaydık unutulmuş eski bir fatura listenin dibinde
     kaybolurdu; bu listenin var olma sebebi tam olarak onu görmek. */
  const eski = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
  await faturaKaydiAc(await odemeEkle({ id: 'pay-eski', createdAt: eski }));
  await faturaKaydiAc(await odemeEkle({ id: 'pay-yeni' }));

  const liste = await bekleyenFaturalar();
  assert.equal(liste.length, 2);
  assert.equal(liste[0].odemeId, 'pay-eski', 'en uzun bekleyen ustte degil');
});

test('LISTE: musteri bilgisi ve tutar TASINIYOR (operator fatura kesebilsin)', async () => {
  await faturaKaydiAc(await odemeEkle({ snapshot: SIRKET, amount: 15000 }));

  const [satir] = await bekleyenFaturalar();
  assert.equal(satir.tutar, 15000);
  assert.equal(satir.musteri.identityNumber, SIRKET.identityNumber);
  assert.equal(satir.musteri.address, SIRKET.address);
  assert.equal(satir.belgeTuru, 'BELIRSIZ', 'sirket icin tur belirsiz kalmali');
});

test('LISTE: KESILMIS fatura listede GORUNMUYOR', async () => {
  const kayit = await faturaKaydiAc(await odemeEkle());
  await faturaKesildi(kayit.id, { invoiceNumber: 'GIB2026000000001', belgeTuru: 'E_ARSIV' });

  assert.deepEqual(await bekleyenFaturalar(), []);
});

/* ─────────────── kesildi işaretleme ─────────────── */

test('⚠️⚠️ KESILDI: FATURA NUMARASI olmadan isaretlenemiyor', async () => {
  /* Numarasız "kesildi" işareti doğrulanamaz: uyuşmazlıkta hangi belgeden
     bahsettiğimizi söyleyemeyiz. */
  const kayit = await faturaKaydiAc(await odemeEkle());
  await assert.rejects(
    () => faturaKesildi(kayit.id, { invoiceNumber: '', belgeTuru: 'E_ARSIV' }),
    /Fatura numarası/i,
  );
  assert.equal((await prisma.invoice.findUnique({ where: { id: kayit.id } })).durum, 'BEKLIYOR');
});

test('⚠️⚠️ KESILDI: belge turu BELIRSIZ kalamiyor', async () => {
  /* Kesilmiş bir faturanın türü bilinmek zorunda; bilinmiyorsa zaten
     kesilmemiştir. */
  const kayit = await faturaKaydiAc(await odemeEkle({ snapshot: SIRKET }));
  await assert.rejects(
    () => faturaKesildi(kayit.id, { invoiceNumber: 'GIB1', belgeTuru: 'BELIRSIZ' }),
    /Belge türü/i,
  );
});

test('KESILDI: numara, tur ve tarih yaziliyor', async () => {
  const kayit = await faturaKaydiAc(await odemeEkle({ snapshot: SIRKET }));
  const an = new Date('2026-08-18T10:00:00.000Z');

  const guncel = await faturaKesildi(
    kayit.id,
    { invoiceNumber: 'GIB2026000000042', belgeTuru: 'E_FATURA', not: 'portalden kesildi' },
    { simdi: an },
  );

  assert.equal(guncel.durum, 'KESILDI');
  assert.equal(guncel.belgeTuru, 'E_FATURA');
  assert.equal(guncel.invoiceNumber, 'GIB2026000000042');
  assert.equal(guncel.issuedAt.valueOf(), an.valueOf());
});

test('⚠️ KESILDI: idempotent ve NUMARA DEGISMIYOR', async () => {
  /* Kesilmiş bir belgenin numarası sabittir; ikinci çağrı onu ezmemeli. */
  const kayit = await faturaKaydiAc(await odemeEkle());
  await faturaKesildi(kayit.id, { invoiceNumber: 'GIB-ILK', belgeTuru: 'E_ARSIV' });
  const ikinci = await faturaKesildi(kayit.id, { invoiceNumber: 'GIB-IKINCI', belgeTuru: 'E_FATURA' });

  assert.equal(ikinci.invoiceNumber, 'GIB-ILK', 'kesilmis faturanin numarasi degistirilmis');
  assert.equal(ikinci.belgeTuru, 'E_ARSIV');
});

/* ─────────────── başarısız ─────────────── */

test('BASARISIZ: sebep yaziliyor, listede kalmiyor', async () => {
  const kayit = await faturaKaydiAc(await odemeEkle());
  const guncel = await faturaBasarisiz(kayit.id, { hataMesaji: 'VKN bulunamadı' });

  assert.equal(guncel.durum, 'BASARISIZ');
  assert.match(guncel.hataMesaji, /VKN/);
  assert.deepEqual(await bekleyenFaturalar(), [], 'basarisiz fatura BEKLIYOR listesinde');
});

test('⚠️ BASARISIZ: KESILMIS fatura basarisiz YAPILAMIYOR', async () => {
  /* Belge var; geri alınması iptal işlemidir, başarısızlık değil. */
  const kayit = await faturaKaydiAc(await odemeEkle());
  await faturaKesildi(kayit.id, { invoiceNumber: 'GIB1', belgeTuru: 'E_ARSIV' });

  await assert.rejects(
    () => faturaBasarisiz(kayit.id, { hataMesaji: 'x' }),
    /Kesilmiş fatura/i,
  );
});
