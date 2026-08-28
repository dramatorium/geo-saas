/**
 * BLOG ADRES (`dilim`) YARIŞI: iki ADMIN aynı anda yazarsa ikincisi 409 almalı.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 karşıt inceleme turu). `olustur`/`guncelle`
 *    OKU-SONRA-YAZ yapıyor: önce `findUnique({ dilim })`, sonra `create/update`.
 *    İki istek aynı anda gelirse ikisi de "adres boş" görüyor, ikinci yazma
 *    veritabanı `@unique` kısıtına takılıp `P2002` alıyor ve HİÇBİR YERDE
 *    yakalanmıyordu: kullanıcı üretimde "Beklenmeyen bir sunucu hatası oluştu."
 *    (500) görüyordu. Oysa hata kullanıcı hatası ve cümlesi zaten yazılı:
 *    "Bu adres zaten kullanılıyor." (409). Aynı sınıf `authController`ta üç
 *    yerde düzgün çevriliyor.
 *
 * ⚠️ YARIŞ GERÇEKTEN KOŞTURULUYOR, taklit edilmiyor: iki `olustur` çağrısı
 *    `Promise.all` ile başlatılıyor ve ikisi de `findUnique`ta askıya alınıyor.
 *    `test/helpers/fakePrisma.js` `blogYazisi.dilim` benzersizliğini gerçekten
 *    uyguluyor (bkz. `sahte-prisma-benzersizlik.test.js`), yani ikinci yazma
 *    burada da `P2002` alıyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import prisma from '../services/db/prisma.js';
import { guncelle, olustur } from '../controllers/blogController.js';
import { mockReq, mockRes } from './helpers/http.js';

const GOVDE = {
  dilim: 'ayni-adres',
  baslik: 'Başlık',
  ozet: 'Kısa özet',
  giris: ['giriş'],
  bolumler: [{ baslik: 'Bölüm', paragraflar: ['metin'] }],
};

beforeEach(() => {
  prisma.__reset();
});

test('⚠️⚠️ eşzamanlı iki POST: ikincisi 409, 500 DEĞİL', async () => {
  const birinci = mockRes();
  const ikinci = mockRes();

  const sonuclar = await Promise.allSettled([
    olustur(mockReq({ body: { ...GOVDE } }), birinci),
    olustur(mockReq({ body: { ...GOVDE } }), ikinci),
  ]);

  const reddedilen = sonuclar.filter((s) => s.status === 'rejected');
  assert.equal(reddedilen.length, 1, 'yarış hiç oluşmadı: bu test bir şey ölçmüyor');
  const hata = reddedilen[0].reason;
  assert.equal(hata.statusCode, 409,
    `ikinci yazıcı ${hata.statusCode} aldı; P2002 yakalanmıyor ve kullanıcı 500 görüyor`);
  assert.equal(hata.message, 'Bu adres zaten kullanılıyor.');

  assert.equal(await prisma.blogYazisi.count(), 1, 'yarışta iki satır yazılmış');
});

test('⚠️ guncelle: adres çakışması yarışta da 409', async () => {
  /* Aynı pencere `guncelle`de de var: `dilim` kontrolü ile `update` arasında
     başka bir yazıcı o adresi alabilir. */
  prisma.__seed('blogYazisi', [
    { id: 'a', dilim: 'birinci', baslik: 'A', ozet: 'a', giris: [], bolumler: [], rehberler: [], durum: 'TASLAK' },
    { id: 'b', dilim: 'ikinci', baslik: 'B', ozet: 'b', giris: [], bolumler: [], rehberler: [], durum: 'TASLAK' },
  ]);

  /* Çakışma ön kontrolünü BİLEREK kör ediyoruz: ölçmek istediğimiz şey o
     kontrolün ATLADIĞI pencere, yani veritabanının reddettiği yazma. */
  const orijinal = prisma.blogYazisi.findUnique.bind(prisma.blogYazisi);
  prisma.blogYazisi.findUnique = async (arg) => (arg?.where?.dilim ? null : orijinal(arg));
  try {
    await assert.rejects(
      () => guncelle(
        mockReq({ params: { id: 'a' }, body: { ...GOVDE, dilim: 'ikinci' } }),
        mockRes(),
      ),
      (err) => {
        assert.equal(err.statusCode, 409, 'P2002 yakalanmıyor: kullanıcı 500 görüyor');
        assert.equal(err.message, 'Bu adres zaten kullanılıyor.');
        return true;
      },
    );
  } finally {
    prisma.blogYazisi.findUnique = orijinal;
  }
});

test('yarış dışında normal çakışma yine 409 (ön kontrol korunuyor)', async () => {
  const ilk = mockRes();
  await olustur(mockReq({ body: { ...GOVDE } }), ilk);
  assert.equal(ilk.statusCode, 201);

  await assert.rejects(
    () => olustur(mockReq({ body: { ...GOVDE } }), mockRes()),
    (err) => err.statusCode === 409 && err.message === 'Bu adres zaten kullanılıyor.',
  );
});

test('guncelle: kayıt arada SİLİNMİŞSE 404 (500 değil)', async () => {
  /* Aynı pencerenin ikinci yarısı: `findUnique` kaydı gördü, `update` anında
     kayıt yok. Bu da kullanıcı hatası, altyapı arızası değil. */
  prisma.__seed('blogYazisi', [
    { id: 'a', dilim: 'birinci', baslik: 'A', ozet: 'a', giris: [], bolumler: [], rehberler: [], durum: 'TASLAK' },
  ]);
  const orijinal = prisma.blogYazisi.update.bind(prisma.blogYazisi);
  const yok = new Error('No BlogYazisi record found for update');
  yok.code = 'P2025';
  prisma.blogYazisi.update = async () => { throw yok; };
  try {
    await assert.rejects(
      () => guncelle(mockReq({ params: { id: 'a' }, body: { ...GOVDE, dilim: 'birinci' } }), mockRes()),
      (err) => err.statusCode === 404 && err.message === 'Yazı bulunamadı.',
    );
  } finally {
    prisma.blogYazisi.update = orijinal;
  }
});

test('⚠️ P2002 DIŞINDAKİ hata 409 sanılmıyor', async () => {
  /* Dar düzeltme geniş bir kör nokta açmasın: bağlantı arızası "adres dolu"
     diye sunulursa kullanıcı olmayan bir sorunu çözmeye çalışır. */
  const orijinal = prisma.blogYazisi.create.bind(prisma.blogYazisi);
  const hata = new Error('Can\'t reach database server');
  hata.code = 'P1001';
  prisma.blogYazisi.create = async () => { throw hata; };
  try {
    await assert.rejects(
      () => olustur(mockReq({ body: { ...GOVDE } }), mockRes()),
      (err) => {
        assert.equal(err.code, 'P1001', 'sağlayıcı hata kodu kayboldu');
        assert.notEqual(err.statusCode, 409);
        return true;
      },
    );
  } finally {
    prisma.blogYazisi.create = orijinal;
  }
});

test('⚠️ blog liste uçları TAVANLI (genel uç kimlik doğrulamasız)', () => {
  /* ⚠️⚠️ NEDEN VAR (2026-08-28). İki liste ucu da `take` taşımıyordu ve tabloyu
     BÜTÜN olarak döndürüyordu; `genelListe` üstelik kimlik doğrulaması olmadan
     herkese açık ve Next onu her sayfa üretiminde çağırıyor. Kardeş yüzey
     (`guncellemeController`) aynı turda aynı tavana bağlandı; iki controller'ın
     ayrışması bu depoda tekrar eden bir sınıf.
     ⚠️ Sayı DEĞİL, TAVANIN VARLIĞI kollanıyor: 200'ü büyütmek serbest, tavanı
        kaldırmak değil. */
  const kaynak = readFileSync(new URL('../controllers/blogController.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  for (const ad of ['listele', 'genelListe']) {
    const bas = kaynak.indexOf(`export async function ${ad}(`);
    assert.notEqual(bas, -1, `${ad} bulunamadı`);
    const govde = kaynak.slice(bas, kaynak.indexOf('\n}', bas));
    assert.match(
      govde,
      /take:\s*LISTE_TAVANI/,
      `${ad} tavansız: tablo büyüdükçe yanıt sınırsız büyür (genel uç kimliksiz)`,
    );
  }
});
