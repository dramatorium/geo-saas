/**
 * DEĞİŞİKLİK DEFTERİNİN ÜRETKEN GÖRÜNÜMÜ nöbetçileri.
 *
 * ⚠️⚠️ NEDEN VAR. `services/ui/gorunumSemasi.js`e beş yeni bileşen eklendi
 *    (tablo, sütun grafik, zaman serisi, karşılaştırma, boş durum), panel
 *    hepsini çizmeyi biliyor, ama HİÇBİRİNİ ÜRETEN YOKTU: müşteri ekranda
 *    tablo görmüyordu. Bu dosya ilk üreticiyi ve onun dürüstlük kapılarını
 *    kilitliyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { degisiklikGorunumu } from '../services/coding/degisiklikGorunumu.js';
import { BILESENLER, EYLEMLER } from '../services/ui/gorunumSemasi.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't-gor';

beforeEach(async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'A', url: 'https://a.com', industryKeywords: [] } });
});

function satir(ek = {}) {
  return {
    tenantId: T, sayfaUrl: 'https://a.com/x', tur: 'IC_BAGLANTI', kademe: 0,
    hedef: 'govde', kanal: 'WORDPRESS', durum: 'ONERILDI',
    oncesi: 'a', sonrasi: 'b', ...ek,
  };
}
const turleri = (g) => g.gorunum.map((d) => d.tur);

/* ───────────────── boş durum ───────────────── */

test('⚠️⚠️ HİÇ KAYIT YOKKEN SIFIRLARLA DOLU TABLO ÇİZİLMİYOR', async () => {
  /* Sıfırlarla dolu bir tablo "ölçtük ve hepsi sıfır" gibi okunur; oysa henüz
     hiç öneri üretilmemiş olabilir. */
  const g = await degisiklikGorunumu({ tenantId: T });
  assert.ok(turleri(g).includes('bosDurum'), 'boş durum bileşeni kullanılmamış');
  assert.ok(!turleri(g).includes('tablo'), 'kayıt yokken tablo çizilmiş');
  const bos = g.gorunum.find((d) => d.tur === 'bosDurum');
  assert.equal(bos.sebep, 'veriYok');
  assert.equal(g.atilan, 0, 'düğümler şemadan geçemedi');
});

/* ───────────────── asıl dürüstlük ayrımı ───────────────── */

test('⚠️⚠️ "UYGULANDI" İLE "DOĞRULANDI" AYRI GÖSTERİLİYOR', async () => {
  /* Bu görünümün asıl varlık sebebi. İkisini toplayıp tek sayı basmak,
     canlıda hiç ölçülmemiş bir yazımı ölçülmüş gibi sunmak olurdu. */
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'UYGULANDI' }) });
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'UYGULANDI', sayfaUrl: 'https://a.com/y' }) });
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'DOGRULANDI', sayfaUrl: 'https://a.com/z' }) });

  const g = await degisiklikGorunumu({ tenantId: T });
  const k = g.gorunum.find((d) => d.tur === 'karsilastirma');
  assert.ok(k, 'karşılaştırma bileşeni üretilmemiş');

  /* ⚠️ Sayılar doğrulayıcıda BİÇİMLENDİRİLİYOR (dize) ve fark/yüzde/yön orada
     türetiliyor; aritmetik bilerek panelde değil. İlk yazımda ham sayı
     bekledim ve test kırmızı döndü: sözleşme buydu, kod değil. */
  assert.equal(k.onceki, '2', 'uygulanan sayısı yanlış');
  assert.equal(k.sonraki, '1', 'doğrulanan sayısı yanlış');
  assert.equal(k.fark, '-1', 'fark türetilmemiş ya da yanlış');
  assert.equal(k.yon, 'azalis');
  assert.notEqual(k.onceki, '3', 'iki sayı toplanmış');

  /* Etiketler ayrı ayrı görünüyor: kullanıcı hangi sayının ne olduğunu
     okuyabilmeli, yoksa "2 / 1" tek başına anlamsız. */
  assert.equal(k.oncekiEtiket, 'Uygulandı');
  assert.equal(k.sonrakiEtiket, 'Canlıda doğrulandı');
});

test('⚠️⚠️ YÖN SÖYLENİYOR (otomatik "yukarı = yeşil" yok)', async () => {
  /* Artış her zaman iyi değil; sözlük yön söylenmeden renk vermiyor. */
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'DOGRULANDI' }) });
  const g = await degisiklikGorunumu({ tenantId: T });
  const k = g.gorunum.find((d) => d.tur === 'karsilastirma');
  assert.equal(k.iyiYon, 'artis', 'doğrulanan sayısının artması iyi; yön bildirilmemiş');
});

/* ───────────────── uyarılar ───────────────── */

test('⚠️⚠️ GERİ ALINAMAYAN SATIRLAR SAKLANMIYOR', async () => {
  /* Ürün "her değişiklik geri alınabilir" diyor; bu sayı sıfır değilse o cümle
     o satırlar için geçerli DEĞİL ve kullanıcının bunu bilmesi gerekiyor. */
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'UYGULANDI', oncesi: null }) });
  const g = await degisiklikGorunumu({ tenantId: T });
  const uyarilar = g.gorunum.filter((d) => d.tur === 'uyari');
  assert.ok(uyarilar.some((u) => /geri alınamıyor/.test(u.metin)),
    'geri alınamayan satırlar hiç bildirilmiyor');
  assert.ok(uyarilar.some((u) => u.ton === 'kotu'), 'ton kötü değil');
});

test('⚠️ onay bekleyen varsa düğme çıkıyor ve eylem SÖZLÜKTE', async () => {
  /* ⚠️ Kademe 2 satırı: "onay bekleyen" artık YALNIZ insan onayı isteyenleri
     sayıyor (09-06 düzeltmesi). Kademe 0/1 satırı onay istemiyor ve panelde
     "2 onay bekliyor" deyip tıklanacak bir şey bulunmaması tam olarak
     düzeltilen hataydı. */
  await prisma.sayfaDegisikligi.create({
    data: satir({ durum: 'ONERILDI', tur: 'SCRIPT_DEFER', kademe: 2, hedef: 'head' }),
  });
  const g = await degisiklikGorunumu({ tenantId: T });
  const dugme = g.gorunum.find((d) => d.tur === 'dugme');
  assert.ok(dugme, 'onay bekleyen varken düğme yok');
  assert.ok(EYLEMLER.includes(dugme.eylem),
    `"${dugme.eylem}" panelin bildiği eylemler arasında değil; tıklanınca hiçbir şey yapmaz`);
});

test('⚠️ onay bekleyen yokken düğme de yok', async () => {
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'DOGRULANDI' }) });
  const g = await degisiklikGorunumu({ tenantId: T });
  assert.ok(!turleri(g).includes('dugme'), 'yapacak iş yokken düğme gösteriliyor');
});

/* ───────────────── kademe tablosu ───────────────── */

test('⚠️⚠️ KADEME TABLOSU ONAY GEREKLİLİĞİNİ `risk.js`TEN OKUYOR', async () => {
  /* İkinci bir kademe tablosu yazmak, kademe 2'nin onay kuralının iki yerde
     tanımlı olması ve zamanla ayrışması demekti. */
  await prisma.sayfaDegisikligi.create({ data: satir({ tur: 'SCRIPT_DEFER', kademe: 2, hedef: 'head' }) });
  const g = await degisiklikGorunumu({ tenantId: T });
  const t = g.gorunum.find((d) => d.tur === 'tablo' && /kademe/i.test(d.baslik || ''));
  assert.ok(t, 'kademe tablosu yok');
  const yurutme = t.satirlar.find((s) => /Yürütmeye/.test(s[0]));
  assert.ok(yurutme, 'kademe 2 satırı yok');
  assert.match(String(yurutme[2]), /Onayınız gerekiyor/, 'kademe 2 onaysız gösteriliyor');
  const ekleyen = t.satirlar.find((s) => /Yalnız ekleyen/.test(s[0]));
  assert.match(String(ekleyen[2]), /Onay gerekmiyor/);
});

/* ───────────────── sözleşme ───────────────── */

test('⚠️⚠️ ÜRETİCİ KENDİ ÇIKTISINI DOĞRULUYOR (atılan düğüm yok)', async () => {
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'UYGULANDI', oncesi: null }) });
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'ONERILDI', sayfaUrl: 'https://a.com/q' }) });
  const g = await degisiklikGorunumu({ tenantId: T });
  assert.equal(g.atilan, 0, `${g.atilan} düğüm şemadan geçemedi; ekran eksik çizilir`);
  assert.equal(g.kirpildi, false, 'görünüm tavana takılmış');
  for (const d of g.gorunum) {
    assert.ok(Object.hasOwn(BILESENLER, d.tur), `sözlük dışı bileşen: ${d.tur}`);
  }
});

test('⚠️⚠️ ÜRETİCİ HTML ÜRETMİYOR', () => {
  /* HTML üretmek, panelin `innerHTML` kullanmasını gerektirirdi ve o yol bu
     üründe kapalı. */
  const kod = readFileSync(path.join(KOK, 'services/coding/degisiklikGorunumu.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['innerHTML', '<div', '<span', '<table', 'createElement']) {
    assert.ok(!kod.includes(yasak), `üretici HTML üretiyor (${yasak})`);
  }
});

test('⚠️⚠️ İKİNCİ BİR OKUMA MODELİ KURULMADI', () => {
  /* Sayılar `ozet()`ten gelmeli; burada yeniden sorgu yazmak aynı gerçeğin
     ikinci kaydı ve zamanla iki farklı cevap demekti. */
  const kod = readFileSync(path.join(KOK, 'services/coding/degisiklikGorunumu.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(kod, /import \{ ozet \} from '\.\/degisiklik\.js'/, 'özet servisi kullanılmıyor');
  for (const yasak of ['prisma', 'findMany', 'groupBy', 'count(']) {
    assert.ok(!kod.includes(yasak), `üretici kendi sorgusunu yazıyor (${yasak})`);
  }
});

test('⚠️ kiracı kapsamı zorunlu', async () => {
  await assert.rejects(() => degisiklikGorunumu({}));
});

/* ───────────────── tüketici gerçekten var mı ───────────────── */

test('⚠️⚠️ GÖRÜNÜMÜ ÇİZEN BİR EKRAN VAR (üretici-tüketici zinciri kurulu)', () => {
  /* ⚠️ Bu turda tam olarak bu boşluk yakalandı: beş yeni bileşen eklendi,
     panel çizmeyi biliyordu, AMA HİÇBİRİNİ ÜRETEN YOKTU. Şimdi üretici var;
     tüketicisi de olmazsa aynı boşluğun öbür ucu oluşur. */
  const rota = readFileSync(path.join(KOK, 'routes/kodDegisikligi.js'), 'utf8');
  assert.match(rota, /router\.get\('\/:tenantId\/gorunum'/, 'görünüm ucu bağlı değil');

  const panel = readFileSync(path.join(KOK, 'panel/08e-dagitim.js'), 'utf8');
  assert.match(panel, /kod-degisikligi\/\{t\}\/gorunum/, 'panel görünümü hiç çekmiyor');
  assert.match(panel, /dagDuzeltmeCiz\(duzeltme\)/, 'çekilen görünüm çizilmiyor');
  assert.match(panel, /uretkenCiz\(govde, d\.gorunum/, 'görünüm ortak çiziciyle çizilmiyor');
});

test('⚠️⚠️ PANEL KARTI ELLE HTML ÜRETMİYOR', () => {
  /* Sunucudan gelen bileşen ağacını elle HTML'e çevirmek, hem `innerHTML`
     yolunu açar hem sözlüğün ikinci bir uygulamasını doğururdu. */
  const panel = readFileSync(path.join(KOK, 'panel/08e-dagitim.js'), 'utf8');
  const bas = panel.indexOf('function dagDuzeltmeCiz(');
  assert.ok(bas > -1, 'çizici bulunamadı');
  const govde = panel.slice(bas, panel.indexOf('\nfunction ', bas + 10));
  assert.ok(!govde.includes('innerHTML'), 'düzeltme kartı innerHTML kullanıyor');
  assert.ok(!/<div|<span|<table/.test(govde), 'düzeltme kartı elle HTML üretiyor');
});

test('⚠️⚠️ ÖZET SATIRI İKİ SAYIYI TOPLAMIYOR', () => {
  /* "Uygulandı" ile "sitede doğrulandı" ayrı gösterilmek zorunda; toplamak,
     canlıda hiç ölçülmemiş bir yazımı ölçülmüş gibi sunmak olurdu. */
  const panel = readFileSync(path.join(KOK, 'panel/08e-dagitim.js'), 'utf8');
  const bas = panel.indexOf('function dagDuzeltmeCiz(');
  const govde = panel.slice(bas, panel.indexOf('\nfunction ', bas + 10));
  assert.match(govde, /uygulandı · /, 'özet iki sayıyı ayrı göstermiyor');
  assert.ok(!/u \+ v|v \+ u/.test(govde), 'iki sayı toplanmış');
});

test('⚠️⚠️ ONAY İSTEMEYEN SATIR "ONAY BEKLİYOR" GÖSTERİLMİYOR', async () => {
  /* Ölçüldü: bir `PRECONNECT` (kademe 0) ve bir `GORSEL_LAZY` (kademe 1)
     yazıldığında panel "2 onay bekliyor" gösteriyor ve tıklanacak bir şey
     bulunmuyordu. Alanın kendi yorumu zaten "insan onayı isteyen" diyordu. */
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'ONERILDI', tur: 'PRECONNECT', kademe: 0, hedef: 'head' }) });
  await prisma.sayfaDegisikligi.create({ data: satir({ durum: 'ONERILDI', tur: 'GORSEL_LAZY', kademe: 1, sayfaUrl: 'https://a.com/y' }) });

  const g = await degisiklikGorunumu({ tenantId: T });
  assert.equal(g.ozet.onayBekleyen, 0, 'onay istemeyen satırlar onay bekliyor sayıldı');
  /* Ama görünmez de olmuyorlar: uygulanmayı bekliyorlar ve o ayrı bir sayı. */
  assert.equal(g.ozet.uygulamaBekleyen, 2, 'uygulanmayı bekleyen satırlar hiç sayılmıyor');
  assert.ok(!turleri(g).includes('dugme'), 'yapacak onay yokken düğme gösteriliyor');
});
