/**
 * GÜNCELLEME KAYITLARI (changelog): DAVRANIŞ testleri.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 karşıt inceleme turu). `guncelleme-paneli.test.js`
 *    yalnız KAYNAK METNİ regex'liyor, controller'ı hiç çağırmıyordu; üstelik
 *    `GuncellemeKaydi` sahte Prisma istemcisinde HİÇ tanımlı değildi, yani
 *    davranış testi yazmak teknik olarak mümkün de değildi. Kapsam sıfır olunca
 *    iki kusur ölçülmeden kaldı:
 *      (a) dört uçta `.catch(() => null)` HER Prisma hatasını yutuyordu;
 *          veritabanı bağlantısı koptuğunda operatör "Kayıt bulunamadı." (404)
 *          görüyor ve arızayı yanlış katmanda arıyordu,
 *      (b) `listele` ve `genelListe` `take` TAŞIMIYORDU; genel uç kimlik
 *          doğrulaması olmadan tabloyu BÜTÜN olarak döndürüyordu.
 *
 * ⚠️ BURADA YALNIZ `yeniden()` ÇAĞIRMAYAN yollar koşuluyor (hata dalları,
 *    listeler, taslak güncelleme). `yayinla`/`sil` başarı dalı Next tazeleme
 *    ucuna HTTP atıyor; süit ağsız kalmalı. Hata dalları `yeniden`den ÖNCE
 *    fırlattığı için burada sınanabiliyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import {
  genelListe,
  getir,
  guncelle,
  listele,
  olustur,
  sil,
} from '../controllers/guncellemeController.js';
import { mockReq, mockRes } from './helpers/http.js';

const GOVDE = { baslik: 'Yeni ölçüm ekranı', metin: 'Panelde motor kırılımı görünüyor.', tarih: '2026-08-20' };

beforeEach(() => {
  prisma.__reset();
});

/** Gerçek bir altyapı hatası (bağlantı koptu). Prisma bunu P1001 ile söylüyor. */
function baglantiHatasi() {
  const err = new Error('Can\'t reach database server');
  err.code = 'P1001';
  return err;
}

/** Bir tablo metodunu geçici olarak arızalandırır ve geri alma işlevi döner. */
function arizala(metot, hata) {
  const orijinal = prisma.guncellemeKaydi[metot];
  prisma.guncellemeKaydi[metot] = async () => { throw hata; };
  return () => { prisma.guncellemeKaydi[metot] = orijinal; };
}

/* ═══════ Temel akış (düzeneğin gerçekten çalıştığını gösteriyor) ═══════ */

test('olustur + getir: kayıt gerçekten yazılıyor ve okunuyor', async () => {
  const olusturRes = mockRes();
  await olustur(mockReq({ body: GOVDE, user: { sub: 'admin-1' } }), olusturRes);
  assert.equal(olusturRes.statusCode, 201);
  assert.equal(olusturRes.body.kayit.baslik, GOVDE.baslik);
  assert.equal(olusturRes.body.kayit.durum, 'TASLAK', 'yeni kayıt taslak doğmalı');
  assert.equal(olusturRes.body.kayit.olusturan, 'admin-1');

  const getirRes = mockRes();
  await getir(mockReq({ params: { id: olusturRes.body.kayit.id } }), getirRes);
  assert.equal(getirRes.statusCode, 200);
  assert.equal(getirRes.body.kayit.id, olusturRes.body.kayit.id);
});

test('bilinmeyen id 404 veriyor', async () => {
  await assert.rejects(
    () => getir(mockReq({ params: { id: 'yok' } }), mockRes()),
    (err) => err.statusCode === 404,
  );
});

/* ═══════ (a) Yutulan Prisma hatası ═══════ */

test('⚠️⚠️ guncelle: BAĞLANTI HATASI 404 DEĞİL, yukarı taşınıyor', async () => {
  /* Eskiden `.catch(() => null)` vardı: veritabanı erişilemezken operatöre
     "Kayıt bulunamadı." dönüyordu. Arıza o zaman veri katmanında değil, panel
     ya da yönlendirici katmanında aranır. */
  const geriAl = arizala('update', baglantiHatasi());
  try {
    await assert.rejects(
      () => guncelle(mockReq({ params: { id: 'her-hangi' }, body: GOVDE }), mockRes()),
      (err) => {
        assert.equal(err.code, 'P1001', 'sağlayıcı hata kodu kayboldu');
        assert.notEqual(err.statusCode, 404, 'altyapı arızası "kayıt yok" gibi sunuluyor');
        return true;
      },
    );
  } finally { geriAl(); }
});

test('guncelle: GERÇEKTEN olmayan kayıt yine 404', async () => {
  /* Dar düzeltme geniş bir kör nokta açmasın: P2025 hâlâ 404. */
  await assert.rejects(
    () => guncelle(mockReq({ params: { id: 'yok' }, body: GOVDE }), mockRes()),
    (err) => err.statusCode === 404,
  );
});

test('guncelle: var olan TASLAK kaydı güncelliyor (yeniden() çağrılmıyor)', async () => {
  const olusturRes = mockRes();
  await olustur(mockReq({ body: GOVDE }), olusturRes);
  const { id } = olusturRes.body.kayit;

  const res = mockRes();
  await guncelle(mockReq({ params: { id }, body: { ...GOVDE, baslik: 'Düzeltilmiş başlık' } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.kayit.baslik, 'Düzeltilmiş başlık');
});

test('⚠️⚠️ sil: BAĞLANTI HATASI 404 DEĞİL, yukarı taşınıyor', async () => {
  const geriAl = arizala('delete', baglantiHatasi());
  try {
    await assert.rejects(
      () => sil(mockReq({ params: { id: 'her-hangi' } }), mockRes()),
      (err) => {
        assert.equal(err.code, 'P1001');
        assert.notEqual(err.statusCode, 404);
        return true;
      },
    );
  } finally { geriAl(); }
});

test('sil: olmayan kayıt 404', async () => {
  await assert.rejects(
    () => sil(mockReq({ params: { id: 'yok' } }), mockRes()),
    (err) => err.statusCode === 404,
  );
});

/* ═══════ (b) Tavansız liste ═══════ */

const TOHUM = 250;
const TAVAN = 200;

function cokKayitTohumla() {
  prisma.__seed('guncellemeKaydi', Array.from({ length: TOHUM }, (_, i) => ({
    id: `g-${String(i).padStart(4, '0')}`,
    baslik: `Girdi ${i}`,
    metin: 'kısa açıklama',
    tarih: new Date(2026, 0, 1 + i),
    durum: 'YAYINDA',
  })));
}

test('⚠️⚠️ genelListe TAVANLI: herkese açık uç tabloyu bütün olarak dökmüyor', async () => {
  cokKayitTohumla();
  const res = mockRes();
  await genelListe(mockReq({}), res);
  assert.ok(res.body.kayitlar.length < TOHUM, 'genel uçta tavan YOK: tablo bütün olarak dönüyor');
  assert.equal(res.body.kayitlar.length, TAVAN, `tavan ${TAVAN} olmalı`);
  // Kaybolan uç EN ESKİ olmalı: sıralama `tarih desc`.
  assert.equal(res.body.kayitlar[0].id, `g-${String(TOHUM - 1).padStart(4, '0')}`,
    'sıralama bozulmuş: tavan en YENİ girdileri düşürüyor');
});

test('⚠️ panel listesi de TAVANLI', async () => {
  cokKayitTohumla();
  const res = mockRes();
  await listele(mockReq({}), res);
  assert.ok(res.body.kayitlar.length < TOHUM, 'panel listesinde tavan YOK');
  assert.equal(res.body.kayitlar.length, TAVAN);
});

test('genelListe YALNIZ yayında olanları veriyor (taslak sızmıyor)', async () => {
  prisma.__seed('guncellemeKaydi', [
    { id: 'y1', baslik: 'Yayında', metin: 'm', tarih: new Date(2026, 5, 1), durum: 'YAYINDA' },
    { id: 't1', baslik: 'Taslak', metin: 'm', tarih: new Date(2026, 5, 2), durum: 'TASLAK' },
  ]);
  const res = mockRes();
  await genelListe(mockReq({}), res);
  assert.deepEqual(res.body.kayitlar.map((k) => k.id), ['y1'],
    'yayımlanmamış duyuru siteye düşüyor');
});
