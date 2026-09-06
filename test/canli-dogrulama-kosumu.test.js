/**
 * CANLI DOĞRULAMA nöbetçileri: damgadan ÖLÇÜME.
 *
 * ⚠️⚠️ NEDEN VAR. `services/coding/sayfaSagligi.js` yazıldı (beş boyutlu
 *    ölçüm, 12/12 mutasyon yakalanıyor) ama hiçbir yerden çağrılmıyordu;
 *    `degisiklik.js` içindeki `DOGRULANDI` geçişi ise ölçüm YAPMADAN damga
 *    vuruyordu ve bunu yorumunda açıkça söylüyordu. Yani defterdeki "canlıda
 *    doğrulandı" sayısı, çağıranın sözüne dayanan bir iddiaydı ve ürünün en
 *    çok korunan ayrımı ("uygulandı" ≠ "doğrulandı") ölçümsüz duruyordu.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { canliDogrulamaKosumu, SEBEP } from '../services/coding/canliDogrulamaKosumu.js';
import { DURUM } from '../services/coding/degisiklik.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't-dog';
const ADRES = 'https://a.com/x';
const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(6);
const SONRASI = '<img src="/f.jpg" alt="Çatı">';

/** Değişikliğin UYGULANMIŞ göründüğü canlı sayfa. */
const UYGULANMIS = `<!doctype html><html lang="tr"><head><title>T</title></head><body>`
  + `<main><h1>Başlık</h1><p>${uzun}</p>${SONRASI}</main></body></html>`;
/** Değişikliğin sayfada HİÇ olmadığı hâl. */
const UYGULANMAMIS = `<!doctype html><html lang="tr"><head><title>T</title></head><body>`
  + `<main><h1>Başlık</h1><p>${uzun}</p><img src="/f.jpg"></main></body></html>`;

beforeEach(async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'A', url: 'https://a.com', industryKeywords: [] } });
});

async function satirAc(ek = {}) {
  return prisma.sayfaDegisikligi.create({
    data: {
      tenantId: T, sayfaUrl: ADRES, tur: 'ALT_METIN', kademe: 0, hedef: 'govde',
      kanal: 'WORDPRESS', durum: DURUM.UYGULANDI, secici: 'main > img',
      oncesi: '<img src="/f.jpg">', sonrasi: SONRASI,
      uygulananAn: new Date(2026, 8, 1), ...ek,
    },
  });
}
const sayfaVer = (html, ek = {}) => async () => (html ? { html, durumKodu: 200, ...ek } : null);

/* ───────────────── ölçüm gerçekten yapılıyor ───────────────── */

test('⚠️⚠️ SAYFADA GÖRÜLEN DEĞİŞİKLİK "DOĞRULANDI"YA GEÇİYOR', async () => {
  const s = await satirAc();
  const r = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(UYGULANMIS, { jsHatalari: [] }) });

  assert.equal(r.dogrulanan, 1, `doğrulanamadı: ${JSON.stringify(r.satirlar)}`);
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.DOGRULANDI);
  assert.ok(kayit.dogrulananAn, 'doğrulama anı yazılmamış');
});

test('⚠️⚠️ SAYFADA OLMAYAN DEĞİŞİKLİK "DOĞRULANDI" SAYILMIYOR', async () => {
  /* Damgayı ölçüm yapmadan vurmak tam olarak düzeltilen hataydı. */
  const s = await satirAc();
  const r = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(UYGULANMAMIS, { jsHatalari: [] }) });

  assert.equal(r.dogrulanan, 0, 'sayfada olmayan değişiklik doğrulandı');
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.notEqual(kayit.durum, DURUM.DOGRULANDI);
  assert.equal(kayit.dogrulananAn, null);
});

/* ───────────────── ölçemedik ≠ sonuç ───────────────── */

test('⚠️⚠️ SAYFA ÇEKİLEMEZSE SATIR `UYGULANDI` KALIYOR', async () => {
  /* "Doğrulayamadık" bir sonuç değil, bir BEKLEME durumu: bir sonraki koşumda
     yeniden denenmeli. `BASARISIZ` yazmak olmayan bir arıza uydurmak,
     `DOGRULANDI` yazmak ise ölçmediğimiz şeyi ölçmüş gibi göstermek olurdu. */
  const s = await satirAc();
  const r = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(null) });

  assert.equal(r.olculemeyen, 1);
  assert.equal(r.dogrulanan, 0);
  assert.equal(r.bozulan, 0);
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.UYGULANDI, 'ölçülemeyen satırın durumu değişti');
  assert.equal(r.satirlar[0].sonuc, SEBEP.SAYFA_ALINAMADI);
});

test('⚠️⚠️ KADEME 2\'DE JS HATASI ÖLÇÜLMEDEN "DOĞRULANDI" DENMİYOR', async () => {
  /* Kademe 2'nin canlı doğrulaması "sayfa hâlâ çalışıyor mu" sorusunu soruyor
     ve o soru yalnız JS hatalarına bakarak cevaplanabiliyor. Statik çekimde
     `jsHatalari` HİÇ gelmiyor (boş dizi değil) ve ölçer o boyutu "ölçülemedi"
     işaretliyor. */
  const s = await satirAc({
    tur: 'SCRIPT_DEFER', kademe: 2, secici: 'script',
    oncesi: '<script src="/a.js"></script>', sonrasi: '<script defer src="/a.js"></script>',
  });
  const html = `<!doctype html><html lang="tr"><head><title>T</title></head><body>`
    + `<main><p>${uzun}</p></main><script defer src="/a.js"></script></body></html>`;

  const statik = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(html) });
  assert.equal(statik.dogrulanan, 0, 'JS hataları ölçülmeden kademe 2 doğrulandı');
  assert.equal((await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } })).durum, DURUM.UYGULANDI);

  /* Render servisi hataları getirdiğinde aynı satır doğrulanabiliyor. */
  const olculmus = await canliDogrulamaKosumu({
    tenantId: T, sayfaGetir: sayfaVer(html, { jsHatalari: [] }),
  });
  assert.equal(olculmus.dogrulanan, 1, 'JS hataları ölçüldüğünde de doğrulanamıyor');
});

/* ───────────────── bozulma ───────────────── */

test('⚠️⚠️ BOZULMA OTOMATİK GERİ ALMA TETİKLEMİYOR', async () => {
  /* Geri alma kanala YAZMA gerektiriyor ve bu modül siteye yazmıyor. Otomatik
     tetiklemek, yanlış bir ölçümün müşterinin sayfasını kendi başına
     değiştirmesi demekti. */
  const s = await satirAc({ tur: 'SCRIPT_DEFER', kademe: 2 });
  /* Gövdesi boşalmış sayfa: ölçer içerik kaybını `BOZULDU` sayıyor. */
  const bozuk = '<!doctype html><html lang="tr"><head><title>T</title></head><body><main></main></body></html>';
  const r = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(bozuk, { jsHatalari: [] }) });

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.notEqual(kayit.durum, DURUM.GERI_ALINDI, 'ölçüm kendi başına geri aldı');
  if (r.bozulan) {
    assert.equal(kayit.durum, DURUM.BASARISIZ);
    assert.ok(kayit.hataMesaji, 'başarısız satırın sebebi yazılmamış');
  }
});

/* ───────────────── kapsam ve verimlilik ───────────────── */

test('⚠️ aynı sayfa için tek çekim yapılıyor', async () => {
  /* Sayfa başına beş değişiklik için beş istek atmak müşterinin sitesini
     döverdi. */
  await satirAc({ secici: 'main > img' });
  await satirAc({ secici: 'main > p', oncesi: '<p>', sonrasi: SONRASI });
  await satirAc({ secici: 'main > h1', oncesi: '<h1>', sonrasi: SONRASI });

  let cagri = 0;
  await canliDogrulamaKosumu({
    tenantId: T,
    sayfaGetir: async () => { cagri += 1; return { html: UYGULANMIS, durumKodu: 200, jsHatalari: [] }; },
  });
  assert.equal(cagri, 1, `aynı sayfa ${cagri} kez çekildi`);
});

test('⚠️ bekleyen satır yoksa uydurma sonuç dönmüyor', async () => {
  const r = await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(UYGULANMIS) });
  assert.equal(r.olculdu, false);
  assert.equal(r.sebep, SEBEP.BEKLEYEN_YOK);
  assert.equal(r.dogrulanan, 0);
});

test('⚠️⚠️ BAŞKA KİRACININ SATIRI DOKUNULMUYOR', async () => {
  await prisma.tenant.create({ data: { id: 't2', name: 'B', url: 'https://b.com', industryKeywords: [] } });
  const baskasi = await prisma.sayfaDegisikligi.create({
    data: {
      tenantId: 't2', sayfaUrl: ADRES, tur: 'ALT_METIN', kademe: 0, hedef: 'govde',
      kanal: 'WORDPRESS', durum: DURUM.UYGULANDI, secici: 'main > img',
      oncesi: '<img src="/f.jpg">', sonrasi: SONRASI, uygulananAn: new Date(),
    },
  });
  await satirAc();
  await canliDogrulamaKosumu({ tenantId: T, sayfaGetir: sayfaVer(UYGULANMIS, { jsHatalari: [] }) });

  const digeri = await prisma.sayfaDegisikligi.findUnique({ where: { id: baskasi.id } });
  assert.equal(digeri.durum, DURUM.UYGULANDI, 'başka kiracının satırı değiştirildi');
});

/* ───────────────── zincir ───────────────── */

const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

test('⚠️⚠️ ZİNCİR KURULU: uç -> koşum -> ölçer -> defter', () => {
  const kosum = oku('services/coding/canliDogrulamaKosumu.js');
  assert.match(kosum, /from '\.\/sayfaSagligi\.js'/, 'ölçer çağrılmıyor');
  assert.match(kosum, /from '\.\/degisiklik\.js'/, 'defter çağrılmıyor');
  assert.match(oku('controllers/kodDegisikligiController.js'), /canliDogrulamaKosumu/, 'controller koşumu çağırmıyor');
  assert.match(oku('routes/kodDegisikligi.js'), /router\.post\('\/:tenantId\/dogrula'/, 'uç bağlı değil');
});

test('⚠️⚠️ KOŞUM SİTEYE YAZMIYOR', () => {
  /* Ölçen katmanın yazma yetkisi olsaydı, yanlış bir ölçüm müşterinin
     sayfasını kendi başına değiştirebilirdi. */
  const kod = oku('services/coding/canliDogrulamaKosumu.js')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['geriAl', 'topluUygula', 'topluOnayla', 'degisiklikYaz', 'axios.post']) {
    assert.ok(!kod.includes(yasak), `ölçüm katmanı yazma yolu açmış (${yasak})`);
  }
});

test('⚠️ ikinci bir kademe hesabı kurulmadı', () => {
  /* Tür sözlüğü ile satırdaki kolonun BÜYÜĞÜNÜ alan mantık `degisiklik.js`te;
     kopyası, kademe 2 kapısının iki farklı cevabı demek olurdu. */
  const kod = oku('services/coding/canliDogrulamaKosumu.js');
  assert.match(kod, /import \{ durumGecir, DURUM, kademeCoz \} from '\.\/degisiklik\.js'/,
    'kademe hesabı defterden alınmıyor');
  assert.ok(!/Math\.max\(.*kademe/.test(kod), 'kademe hesabının ikinci kopyası var');
});

test('⚠️⚠️ ÖLÇER DEĞİŞMEZİ: İÇERİK YOKSA MUTLAKA BİR BULGU ÜRETİLİYOR', async () => {
  /* ⚠️ Bu nöbetçi bir MUTASYON KAÇAĞINDAN doğdu: koşumdaki `icerikVar`
     kapısını `true` sabitlemek hiçbir testi kırmadı, çünkü içerik yokken
     `uygulamaOlc` zaten `DEGISIKLIK_UYGULANMAMIS` bulgusu üretiyor ve ikinci
     koşul düşüyor. Kapıyı silmek yerine ölçerin değişmezini kilitliyorum:
     bu değişmez bozulursa (içerik yok ama bulgu da yok) defterin en sonuçlu
     damgası tek bir bulgu listesine bağlı kalırdı. */
  const { uygulamaOlc } = await import('../services/coding/sayfaSagligi.js');

  const yok = uygulamaOlc({
    degisiklik: { beklenen: [['<b>hic-olmayan</b>']] },
    oncekiHtml: null,
    sonrakiHtml: '<html><body><p>bambaska</p></body></html>',
  });
  assert.equal(yok.olcumler[0].sonraki, 0, 'ön koşul: içerik gerçekten yok');
  assert.ok(yok.bulgular.length > 0, 'içerik yok ama hiç bulgu üretilmedi');
  assert.ok(yok.bulgular.some((b) => b.kod !== 'ONCEKI_HTML_YOK'),
    'içerik yokken ÜRETİLEN TEK bulgu `ONCEKI_HTML_YOK`; koşumdaki `icerikVar` '
    + 'kapısı artık GEREKLİ ve davranışsal testi yazılmalı');

  /* Kontrol: içerik VARSA (ve önceki sayfa yoksa) tek bulgu `ONCEKI_HTML_YOK`. */
  const var_ = uygulamaOlc({
    degisiklik: { beklenen: [['<b>burada</b>']] },
    oncekiHtml: null,
    sonrakiHtml: '<html><body><b>burada</b></body></html>',
  });
  assert.deepEqual([...new Set(var_.bulgular.map((b) => b.kod))], ['ONCEKI_HTML_YOK']);
});
