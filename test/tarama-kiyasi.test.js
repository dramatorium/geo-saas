/**
 * Tarama kıyası: "düzeldi" iddiasının kapısı.
 *
 * Buradaki testlerin asıl işi mutlu yolu doğrulamak değil; bir bulgunun
 * KAYBOLMASIYLA DÜZELMESİNİ ayırt etmek. Link kümesi kırpıldığı için
 * (`technicalCrawl.js` MAX_LINKS) kaybolan bir bulgu pekâlâ "bu turda hiç
 * bakılmadı" olabilir ve onu düzelmiş saymak, müşteriye yapılmamış bir işi
 * yapılmış gibi göstermek olurdu.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { taramaKiyasla, normalizeUrl } from '../services/seo/taramaKiyasi.js';

const tarama = (over = {}) => ({
  results: {
    brokenLinks: [],
    redirectChains: [],
    duplicates: [],
    pagesCrawled: 10,
    linksChecked: 3,
    checkedLinks: [],
    ...over,
  },
});

test('iki tarama yoksa kıyas yapılmaz ve sebebi yazılır', () => {
  const k = taramaKiyasla(tarama(), null);
  assert.equal(k.kiyaslanabilir, false);
  assert.match(k.neden, /en az iki tarama/);
  assert.equal(k.ozet.duzelen, 0);
});

test('DÜZELDİ: bulgu ancak güncel taramada GERÇEKTEN kontrol edildiyse düzelmiş sayılır', () => {
  const onceki = tarama({ brokenLinks: [{ url: 'https://a.com/x', status: 404 }] });
  const guncel = tarama({ brokenLinks: [], checkedLinks: ['https://a.com/x'] });

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kirikLink.duzelen.length, 1);
  assert.equal(k.kirikLink.belirsiz.length, 0);
  assert.equal(k.ozet.duzelen, 1);
});

test('⚠️ KONTROL EDİLMEYEN bulgu düzelmiş SAYILMAZ, belirsize düşer', () => {
  const onceki = tarama({ brokenLinks: [{ url: 'https://a.com/x', status: 404 }] });
  // Bu turda başka bir link kontrol edildi; /x'e hiç bakılmadı.
  const guncel = tarama({ brokenLinks: [], checkedLinks: ['https://a.com/baska'] });

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kirikLink.duzelen.length, 0, 'kontrol edilmeyen bulgu düzeldi sayılamaz');
  assert.equal(k.kirikLink.belirsiz.length, 1);
  assert.equal(k.ozet.duzelen, 0);
  assert.equal(k.ozet.belirsiz, 1);
});

test('⚠️ ESKİ KAYIT (checkedLinks yok): hiçbir bulgu düzeldi diye iddia edilmez', () => {
  const onceki = tarama({ brokenLinks: [{ url: 'https://a.com/x', status: 404 }] });
  const guncel = { results: { brokenLinks: [], redirectChains: [], duplicates: [], pagesCrawled: 10 } };

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kirikLink.duzelenDogrulanabilir, false, 'kontrol listesi yoksa doğrulanabilir değil');
  assert.equal(k.kirikLink.duzelen.length, 0);
  assert.equal(k.kirikLink.belirsiz.length, 1);
});

test('YENİ ve SÜREN bulgular ayrılır', () => {
  const onceki = tarama({ brokenLinks: [{ url: 'https://a.com/eski', status: 404 }] });
  const guncel = tarama({
    brokenLinks: [{ url: 'https://a.com/eski', status: 404 }, { url: 'https://a.com/yeni', status: 500 }],
    checkedLinks: ['https://a.com/eski', 'https://a.com/yeni'],
  });

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kirikLink.suren.length, 1);
  assert.equal(k.kirikLink.yeni.length, 1);
  assert.equal(k.kirikLink.yeni[0].url, 'https://a.com/yeni');
  assert.equal(k.kirikLink.duzelen.length, 0);
});

test('⚠️ KOPYA DENETİMİ ATLANDIYSA kategori kıyaslanmaz (boş liste "düzeldi" değildir)', () => {
  const onceki = tarama({ duplicates: [{ urls: ['https://a.com/1', 'https://a.com/2'] }] });
  const guncel = tarama({ duplicates: [], kopyaDenetimiAtlandi: true });

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kopyaKiyaslanabilir, false);
  assert.equal(k.kopya.duzelen.length, 0, 'bastırılmış denetim düzelme sayılamaz');
  assert.match(k.kopyaNedeni, /kopya içerik denetimi atlandı/i);
});

test('kopya grubu düzeldiyse düzeldi sayılır (grup listesi tam üretiliyor, kırpma yok)', () => {
  const onceki = tarama({ duplicates: [{ urls: ['https://a.com/1', 'https://a.com/2'] }] });
  const guncel = tarama({ duplicates: [] });

  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kopyaKiyaslanabilir, true);
  assert.equal(k.kopya.duzelen.length, 1);
});

test('URL normalizasyonu: sondaki eğik çizgi ve host büyük/küçük harfi bulgu üretmez', () => {
  assert.equal(normalizeUrl('https://A.com/x/'), normalizeUrl('https://a.com/x'));

  const onceki = tarama({ brokenLinks: [{ url: 'https://A.com/x/', status: 404 }] });
  const guncel = tarama({ brokenLinks: [{ url: 'https://a.com/x', status: 404 }], checkedLinks: ['https://a.com/x'] });
  const k = taramaKiyasla(guncel, onceki);
  assert.equal(k.kirikLink.suren.length, 1, 'aynı adres sürüyor sayılmalı');
  assert.equal(k.kirikLink.yeni.length, 0);
  assert.equal(k.kirikLink.duzelen.length, 0);
});

test('ham Prisma satırı da düzleştirilmiş gövde de kabul edilir', () => {
  const ham = { results: { brokenLinks: [{ url: 'https://a.com/x', status: 404 }], redirectChains: [], duplicates: [] } };
  const duz = { brokenLinks: [], redirectChains: [], duplicates: [], checkedLinks: ['https://a.com/x'] };
  const k = taramaKiyasla(duz, ham);
  assert.equal(k.kiyaslanabilir, true);
  assert.equal(k.kirikLink.duzelen.length, 1);
});
