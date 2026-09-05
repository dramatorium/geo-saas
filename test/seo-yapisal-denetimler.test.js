/**
 * SİTE YAPISI · ÜRÜN SAYFASI · ŞABLON RİSKİ · NAP · KONU HARİTASI nöbetçileri
 * (katalog D'nin kalan boşlukları).
 *
 * ⚠️⚠️ BEŞ ASIL İDDİA:
 *    1. "ÖKSÜZ" İDDİASI TARAMA KAPSAMINA BAĞLI ve bu saklanmıyor. Sınırlı bir
 *       taramada bir sayfa öksüz görünür ama olmayabilir; kullanıcı var olmayan
 *       bir sorunu düzeltmemeli.
 *    2. FİYAT YAPILANDIRILMIŞ VERİDEN OKUNUR, METİNDEN ÇIKARILMAZ. Yanlış fiyat,
 *       yanlış satış demek.
 *    3. ŞABLON RİSKİ BİR FREN: yanlış yapılmış şablon sitenin TAMAMINI
 *       cezalandırır, o yüzden risk yüksekken üretim önerilmiyor.
 *    4. GOOGLE BUSINESS PROFILE DENETLENMİYOR ve her yanıtta yazıyor.
 *    5. KÜME ADI UYDURULMUYOR: merkezdeki içeriğin kendi başlığı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { siteYapisi, adresAnahtari } from '../services/seo/siteYapisi.js';
import { urunSayfasiDenetle, jsonLdBloklari } from '../services/seo/urunSayfasi.js';
import { sablonRiski, ortusme, INCE_ESIGI } from '../services/seo/sablonRiski.js';
import { napTutarliligi, telefonAnahtari, adAnahtari } from '../services/seo/napTutarliligi.js';
import { konuHaritasi, kumele, EN_AZ_UYE } from '../services/knowledge/kumeleme.js';
import prisma from '../services/db/prisma.js';

/* ───────────────── site yapısı ───────────────── */

test('öksüz ve çıkmaz sayfalar bulunuyor', () => {
  const r = siteYapisi({
    sayfalar: [
      { url: 'https://x.com/', links: ['https://x.com/a'] },
      { url: 'https://x.com/a', links: ['https://x.com/'] },
      { url: 'https://x.com/gizli', links: [] },
    ],
    baslangic: 'https://x.com/',
  });
  assert.deepEqual(r.oksuzler, ['https://x.com/gizli']);
  assert.ok(r.cikmazlar.includes('https://x.com/gizli'));
  assert.deepEqual(r.ulasilamayan, ['https://x.com/gizli']);
});

test('⚠️⚠️ ANA SAYFA ÖKSÜZ SAYILMIYOR', () => {
  /* Ana sayfaya iç bağlantı olmaması normaldir; bulgu üretmek her sitede
     sahte bir uyarı olurdu. */
  const r = siteYapisi({
    sayfalar: [
      { url: 'https://x.com/', links: ['https://x.com/a'] },
      { url: 'https://x.com/a', links: [] },
    ],
    baslangic: 'https://x.com/',
  });
  assert.deepEqual(r.oksuzler, [], 'ana sayfa öksüz bildirildi');
});

test('⚠️⚠️ KAPSAM SINIRI SÖYLENİYOR (öksüz iddiası kesin değil)', () => {
  const r = siteYapisi({ sayfalar: [{ url: 'https://x.com/a', links: [] }] });
  assert.equal(r.kapsamTam, false, 'başlangıç sayfası yokken kapsam tam sayıldı');
  assert.match(r.not, /kesin değildir/);
});

test('⚠️ TARANMAMIŞ sayfaya giden bağlantı kenar sayılmıyor', () => {
  /* Sayılsaydı derinlik ve öksüzlük sayıları bozulurdu. */
  const r = siteYapisi({
    sayfalar: [{ url: 'https://x.com/', links: ['https://x.com/taranmadi'] }],
    baslangic: 'https://x.com/',
  });
  assert.equal(r.sayfaSayisi, 1);
  assert.deepEqual(r.cikmazlar, ['https://x.com/'], 'taranmayan hedef çıkış sayıldı');
});

test('adres anahtarı www ve sondaki eğik çizgiyi eşitliyor', () => {
  assert.equal(adresAnahtari('https://www.x.com/a/'), adresAnahtari('http://x.com/a'));
});

/* ───────────────── ürün sayfası ───────────────── */

const URUN_HTML = (offer) => `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Product', name: 'Boya', image: 'https://x.com/i.png', description: 'iyi', offers: offer,
})}</script>`;

test('⚠️⚠️ FİYAT YALNIZ YAPILANDIRILMIŞ VERİDEN OKUNUYOR', () => {
  /* Sayfa metninde "300 TL" yazması fiyat DEĞİLDİR; yanlış fiyat yanlış satış. */
  const r = urunSayfasiDenetle('<p>Sadece 300 TL!</p>');
  assert.equal(r.urunVar, false, 'metinden fiyat çıkarıldı');
  assert.equal(r.urun, null);
  assert.match(r.not, /ürün şeması bulunmadı/i);
});

test('⚠️ ürün şeması yoksa "sorun yok" DENMİYOR', () => {
  const r = urunSayfasiDenetle('<html><body>merhaba</body></html>');
  assert.match(r.not, /okuyamıyor/, 'ürün olarak okunamadığı söylenmiyor');
});

test('⚠️⚠️ PARA BİRİMSİZ FİYAT ENGEL', () => {
  const r = urunSayfasiDenetle(URUN_HTML({ '@type': 'Offer', price: 300 }));
  assert.equal(r.urunVar, true);
  const b = r.bulgular.find((x) => x.kod === 'PARA_BIRIMI_YOK');
  assert.ok(b, 'para birimsiz fiyat geçti');
  assert.equal(b.onem, 'engel');
});

test('eksik stok uyarı, eksik fiyat engel', () => {
  const r = urunSayfasiDenetle(URUN_HTML({ '@type': 'Offer', priceCurrency: 'TRY' }));
  assert.equal(r.bulgular.find((x) => x.kod === 'FIYAT_YOK').onem, 'engel');
  assert.equal(r.bulgular.find((x) => x.kod === 'STOK_YOK').onem, 'uyari');
});

test('⚠️ VARYANT: çok teklifte fiyat aralığı beklenıyor', () => {
  const r = urunSayfasiDenetle(URUN_HTML([
    { '@type': 'Offer', price: 300, priceCurrency: 'TRY', availability: 'InStock' },
    { '@type': 'Offer', price: 500, priceCurrency: 'TRY', availability: 'InStock' },
  ]));
  assert.ok(r.bulgular.some((x) => x.kod === 'VARYANT_ARALIGI_YOK'),
    'iki farklı fiyat tek fiyat gibi gösterilebilir ve müşteri yanılır');
});

test('⚠️⚠️ BOZUK ŞEMA SESSİZ GEÇMİYOR', () => {
  const { bozuk } = jsonLdBloklari('<script type="application/ld+json">{bozuk</script>');
  assert.equal(bozuk, 1);
  const r = urunSayfasiDenetle('<script type="application/ld+json">{bozuk</script>');
  assert.ok(r.bulgular.some((x) => x.kod === 'BOZUK_SEMA'), 'arama motoru da okuyamıyor, sessiz geçilemez');
});

test('@graph içindeki ürün bulunuyor', () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', name: 'X', offers: { '@type': 'Offer', price: 1, priceCurrency: 'TRY' } }],
  })}</script>`;
  assert.equal(urunSayfasiDenetle(html).urunVar, true);
});

/* ───────────────── şablon riski ───────────────── */

test('⚠️⚠️ TEK SAYFADAN RİSK "YOK" DEĞİL "ÖLÇÜLEMEDİ"', () => {
  const r = sablonRiski({ sayfalar: [{ url: 'https://x.com/a', metin: 'metin' }] });
  assert.equal(r.riskSeviyesi, 'OLCULEMEDI');
  assert.equal(r.uretimeUygun, null, 'ölçülemeyen risk "uygun" sayıldı');
});

test('⚠️⚠️ YÜKSEK RİSKTE ÜRETİM ÖNERİLMİYOR (fren)', () => {
  const kisa = 'kısa metin';
  const r = sablonRiski({
    sayfalar: [
      { url: 'https://x.com/1', metin: kisa },
      { url: 'https://x.com/2', metin: kisa },
      { url: 'https://x.com/3', metin: kisa },
    ],
  });
  assert.equal(r.riskSeviyesi, 'YUKSEK');
  assert.equal(r.uretimeUygun, false, 'yüksek riskte üretim önerildi');
});

test('zengin ve farklı içerikte risk düşük', () => {
  const uret = (k) => Array.from({ length: INCE_ESIGI + 20 }, (_, i) => `${k}${i}`).join(' ');
  const r = sablonRiski({
    sayfalar: [
      { url: 'https://x.com/1', metin: uret('alfa') },
      { url: 'https://x.com/2', metin: uret('beta') },
    ],
  });
  assert.equal(r.riskSeviyesi, 'DUSUK');
  assert.equal(r.uretimeUygun, true);
});

test('⚠️ örtüşme ANLAM değil KELİME ölçüyor ve bu yazılı', () => {
  assert.equal(ortusme('boya badana ustası', 'boya badana ustası'), 1);
  assert.ok(ortusme('boya ustası', 'yazılım geliştirici') < 0.2);
  const r = sablonRiski({ sayfalar: [{ url: 'a', metin: 'x' }, { url: 'b', metin: 'y' }] });
  assert.match(r.not, /kelime düzeyinde/);
});

/* ───────────────── NAP ───────────────── */

test('⚠️⚠️ GOOGLE BUSINESS PROFILE DENETLENMEDİĞİ HER YANITTA YAZILI', () => {
  const r = napTutarliligi({ kaynaklar: [{ kaynak: 'a', telefon: '0212' }] });
  assert.equal(r.gbpDenetlendi, false);
  assert.match(r.not, /Google Business Profile/);
});

test('telefon biçim farkı FARK sayılmıyor', () => {
  assert.equal(telefonAnahtari('+90 (212) 333 44 55'), telefonAnahtari('02123334455'));
  const r = napTutarliligi({
    kaynaklar: [
      { kaynak: 'site', telefon: '+90 212 333 44 55' },
      { kaynak: 'profil', telefon: '02123334455' },
    ],
  });
  assert.equal(r.alanlar.find((a) => a.alan === 'telefon').durum, 'TUTARLI');
});

test('gerçek fark FARKLI olarak bildiriliyor', () => {
  const r = napTutarliligi({
    kaynaklar: [
      { kaynak: 'site', telefon: '02123334455' },
      { kaynak: 'profil', telefon: '02129998877' },
    ],
  });
  assert.equal(r.farkVar, true);
  assert.equal(r.alanlar.find((a) => a.alan === 'telefon').durum, 'FARKLI');
});

test('⚠️⚠️ BOŞ ALAN "TUTARLI" SAYILMIYOR', () => {
  /* Hiç doldurulmamış bir profili sağlıklı göstermek olurdu. */
  const r = napTutarliligi({ kaynaklar: [{ kaynak: 'site' }, { kaynak: 'profil' }] });
  assert.deepEqual(r.eksikAlanlar.sort(), ['ad', 'adres', 'telefon']);
  assert.ok(r.alanlar.every((a) => a.durum === 'EKSIK'));
});

test('⚠️ TEK KAYNAKTAN tutarlılık ölçülemiyor', () => {
  const r = napTutarliligi({ kaynaklar: [{ kaynak: 'site', telefon: '0212' }] });
  assert.equal(r.alanlar.find((a) => a.alan === 'telefon').durum, 'TEK_KAYNAK');
  assert.equal(r.farkVar, false);
});

test('şirket eki adı farklı göstermiyor', () => {
  assert.equal(adAnahtari('Lagant Yapı A.Ş.'), adAnahtari('Lagant Yapı'));
});

/* ───────────────── konu haritası ───────────────── */

function parca(kaynakId, gomme, baslik) {
  return { kaynak: 'ICERIK', kaynakId, baslik, metin: baslik, gomme, gommeModeli: 'm1' };
}

test('yakın parçalar aynı kümede, uzaklar ayrı', () => {
  const { kumeler } = kumele([
    parca('a', [1, 0, 0], 'boya fiyatları'),
    parca('b', [0.98, 0.19, 0], 'boya metrekare fiyatı'),
    parca('c', [0, 1, 0], 'garanti şartları'),
    parca('d', [0.05, 0.99, 0], 'garanti süresi'),
  ]);
  assert.equal(kumeler.length, 2, `iki küme bekleniyordu: ${JSON.stringify(kumeler.map((k) => k.etiket))}`);
});

test('⚠️⚠️ KÜME ADI UYDURULMUYOR (merkezdeki içeriğin başlığı)', () => {
  const { kumeler } = kumele([
    parca('a', [1, 0], 'boya fiyatları'),
    parca('b', [0.99, 0.14], 'boya metrekare fiyatı'),
  ]);
  assert.ok(['boya fiyatları', 'boya metrekare fiyatı'].includes(kumeler[0].etiket),
    'küme adı gerçek bir başlıktan gelmiyor');
});

test('⚠️⚠️ TEK ELEMANLI KÜME "KÜME" SAYILMIYOR', () => {
  /* Her parçayı küme ilan etmek "34 konunuz var" gibi anlamsız bir sayı
     üretirdi. */
  const { kumeler, tekBasina } = kumele([
    parca('a', [1, 0], 'x'), parca('b', [0.99, 0.14], 'y'), parca('c', [0, 1], 'z'),
  ]);
  assert.equal(kumeler.length, 1);
  assert.equal(kumeler[0].uyeSayisi >= EN_AZ_UYE, true);
  assert.equal(tekBasina.length, 1, 'tek başına kalan gizlendi');
});

test('⚠️ kümeleme deterministik (aynı girdi aynı sonuç)', () => {
  const girdi = [parca('a', [1, 0], 'x'), parca('b', [0.99, 0.14], 'y'), parca('c', [0, 1], 'z')];
  const bir = JSON.stringify(kumele(girdi).kumeler);
  const iki = JSON.stringify(kumele([...girdi].reverse()).kumeler);
  assert.equal(bir, iki, 'küme sonucu girdi sırasına bağlı');
});

test('⚠️⚠️ İNDEKS YOKSA "KONUNUZ YOK" DENMİYOR', async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: 't1', name: 'X', url: 'https://x.com', industryKeywords: [] } });
  const r = await konuHaritasi({ tenantId: 't1' });
  assert.equal(r.indeksKuruldu, false);
  assert.match(r.not, /anlamına GELMEZ/);
});

test('⚠️ farklı modelle gömülmüş satır haritaya girmiyor ve sayılıyor', async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: 't1', name: 'X', url: 'https://x.com', industryKeywords: [] } });
  for (const [i, model] of ['m1', 'm1', 'eski'].entries()) {
    await prisma.knowledgeChunk.create({
      data: {
        tenantId: 't1', kaynak: 'ICERIK', kaynakId: `k${i}`, metin: `metin ${i}`, metinOzeti: `h${i}`,
        gomme: [1, 0], gommeModeli: model, gommeBoyutu: 2,
      },
    });
  }
  const r = await konuHaritasi({ tenantId: 't1' });
  assert.equal(r.parcaSayisi, 2);
  assert.equal(r.uzayDisi, 1);
  assert.match(r.not, /farklı bir modelle/);
});

test('kapsamsız çağrı fırlatıyor', async () => {
  await assert.rejects(() => konuHaritasi({}), /tenantId zorunlu/);
});
