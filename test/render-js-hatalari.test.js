/**
 * RENDER ZİNCİRİ: JS hataları render servisinden sağlık ölçere kadar taşınıyor mu.
 *
 * ⚠️⚠️ NEDEN VAR. `services/coding/sayfaSagligi.js` kademe 2 (betik sırasına
 *    dokunan) bir kod değişikliğinden sonra "sayfa hâlâ çalışıyor mu" diye
 *    soruyor ve o soruyu YALNIZ JS hatalarına bakarak cevaplayabiliyor:
 *    etiketi yerinde duran bir sayfa konsolda hata basıp çalışmıyor olabilir.
 *    2026-09-06'da ölçüldüğünde render servisinde `pageerror` HİÇ
 *    GEÇMİYORDU, yani kademe 2 doğrulaması hiçbir zaman `SAGLIKLI`
 *    dönemiyordu. Zincir üç dosyaya yayılı ve biri kopunca ölçüm SESSİZCE
 *    ölür: servis toplar, istemci taşır, ölçer okur.
 *
 * ⚠️ Render servisi AYRI BİR KAPTA koşuyor (`geo-render-service/`) ve burada
 *    çalıştırılmıyor; onun tarafı kaynak üzerinden kilitleniyor. İstemci ve
 *    ölçer gerçekten çağrılıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderYanitiCoz } from '../services/render/renderClient.js';
import { saglikOlc } from '../services/coding/sayfaSagligi.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sunucu = () => readFileSync(path.join(KOK, 'geo-render-service/server.js'), 'utf8');
const istemci = () => readFileSync(path.join(KOK, 'services/render/renderClient.js'), 'utf8');

/* ───────────────── halka 1: servis topluyor ───────────────── */

test('⚠️⚠️ RENDER SERVİSİ `pageerror` TOPLUYOR', () => {
  const kod = sunucu();
  assert.match(kod, /page\.on\('pageerror'/, 'JS hataları hiç toplanmıyor');
  assert.match(kod, /jsHatalari/, 'toplanan hatalar yanıta konmuyor');
});

test('⚠️⚠️ TOPLANAN HATALAR YANITTA GERÇEKTEN DÖNÜYOR', () => {
  /* Toplayıp döndürmemek, bu depoda dört kez yakalanan sınıfın kendisi:
     kod pakette var ama sonucu hiçbir yere ulaşmıyor. */
  const kod = sunucu();
  const bas = kod.indexOf('const html = await page.content()');
  const donus = kod.slice(bas, bas + 400);
  assert.match(donus, /jsHatalari,/, 'hatalar dönüş nesnesinde yok');
  assert.match(donus, /jsHataSayisi,/, 'toplam sayı dönüş nesnesinde yok');
});

test('⚠️⚠️ `console` HATA SAYILMIYOR (bilinçli)', () => {
  /* `console.error` çoğu sitede gürültü (analitik, üçüncü taraf uyarıları) ve
     onu hata saymak sağlam sayfaları bozuk göstererek DOĞRU ÇALIŞAN bir
     değişikliği geri aldırırdı. */
  const kod = sunucu().replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/page\.on\(\s*['"]console['"]/.test(kod), 'konsol gürültüsü hata sayılıyor');
});

test('⚠️ hata metinlerinin tavanı var', () => {
  /* Hatalı bir sayfa saniyede yüzlerce hata basabiliyor; hepsini taşımak
     yanıtı şişirirdi. */
  const kod = sunucu();
  assert.match(kod, /MAX_JS_ERRORS/, 'tavan yok');
  assert.match(kod, /jsHatalari\.length < MAX_JS_ERRORS/, 'tavan uygulanmıyor');
  /* ⚠️ Tavana takılan hatalar SAYILMAYA devam ediyor: "20 hata gördük" ile
     "20'den fazla hata vardı" farklı şeyler. */
  assert.match(kod, /jsHataSayisi \+= 1;/, 'tavan üstü hatalar sayılmıyor');
});

/* ───────────────── halka 2: istemci taşıyor ───────────────── */

test('⚠️⚠️ İSTEMCİ HATALARI TAŞIYOR', () => {
  const c = renderYanitiCoz({
    html: '<html><body>x</body></html>',
    status: 200,
    finalUrl: 'https://a.com/',
    jsHatalari: ['ReferenceError: gtag is not defined'],
    jsHataSayisi: 1,
  });
  assert.deepEqual(c.jsHatalari, ['ReferenceError: gtag is not defined']);
  assert.equal(c.jsHataSayisi, 1);
  assert.equal(c.status, 200);
});

test('⚠️⚠️ ALAN YOKSA `undefined` KALIYOR, BOŞ DİZİYE ÇEVRİLMİYOR', () => {
  /* `[]` "toplandı, hata yoktu"; `undefined` "hiç toplanmadı". Yokluğu boş
     diziye çevirmek, ölçemediğimiz bir sayfayı temiz sayfa gibi göstermek
     olurdu. Eski bir render servisi sürümü bu alanı hiç göndermiyor. */
  const c = renderYanitiCoz({ html: '<html><body>x</body></html>', status: 200 });
  assert.equal(c.jsHatalari, undefined, 'ölçülmemiş hâl boş diziye çevrilmiş');
  assert.equal(c.jsHataSayisi, undefined);
});

test('⚠️ BOŞ DİZİ boş dizi olarak korunuyor', () => {
  const c = renderYanitiCoz({ html: '<html><body>x</body></html>', jsHatalari: [], jsHataSayisi: 0 });
  assert.deepEqual(c.jsHatalari, [], 'ölçülmüş ve temiz sonuç kayboldu');
  assert.equal(c.jsHataSayisi, 0);
});

test('⚠️ bozuk yanıt uydurulmuyor', () => {
  assert.equal(renderYanitiCoz(null), null);
  assert.equal(renderYanitiCoz({}), null);
  assert.equal(renderYanitiCoz({ html: '' }), null);
  /* Dizi olmayan bir `jsHatalari` "hata yok" sayılmıyor. */
  const c = renderYanitiCoz({ html: '<html></html>', jsHatalari: 'ReferenceError' });
  assert.equal(c.jsHatalari, undefined);
});

test('⚠️⚠️ İKİNCİ BİR RENDER İSTEMCİSİ YOK', () => {
  /* Aynı işi yapan ikinci bir istemci, iki sürümün zamanla ayrışması demekti.
     `renderUrl` yeni yola devrediyor, kendi isteğini atmıyor. */
  const kod = istemci();
  const bas = kod.indexOf('export async function renderUrl(url)');
  const govde = kod.slice(bas, kod.indexOf('\n}', bas));
  assert.match(govde, /renderUrlAyrintili\(url\)/, 'renderUrl ayrıntılı yola devretmiyor');
  assert.ok(!govde.includes('axios.post'), 'renderUrl kendi isteğini atıyor; ikinci istemci');
  assert.equal((kod.match(/axios\.post\(/g) || []).length, 1, 'birden fazla render isteği yolu var');
});

/* ───────────────── halka 3: ölçer okuyor ───────────────── */

const SAGLAM = `<!doctype html><html lang="tr"><head><title>Deneme</title></head><body><main><h1>Başlık</h1>`
  + `<p>${'Bu sayfada yeterince metin var. '.repeat(20)}</p></main></body></html>`;

test('⚠️⚠️ HATA TOPLANMAMIŞSA BOYUT "ÖLÇÜLEMEDİ" (sağlıklı değil)', () => {
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM });
  assert.equal(r.boyutlar.jsHatalari.durum, 'OLCULEMEDI');
  assert.notEqual(r.durum, 'SAGLIKLI', 'ölçülmemiş sayfa sağlıklı ilan ediliyor');
});

test('⚠️⚠️ BOŞ DİZİ GERÇEK BİR ÖLÇÜM: sayfa sağlıklı olabiliyor', () => {
  /* Zincirin varlık sebebi bu satır: `[]` gelmeden kademe 2 hiçbir zaman
     `SAGLIKLI` dönemiyordu. */
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] });
  assert.notEqual(r.boyutlar.jsHatalari.durum, 'OLCULEMEDI');
  assert.equal(r.durum, 'SAGLIKLI');
});

test('⚠️⚠️ GERÇEK JS HATASI SAYFAYI SAĞLIKLI SAYDIRMIYOR', () => {
  const r = saglikOlc({
    oncekiHtml: SAGLAM,
    sonrakiHtml: SAGLAM,
    jsHatalari: ['ReferenceError: jQuery is not defined'],
  });
  assert.notEqual(r.durum, 'SAGLIKLI');
  assert.ok(r.bulgular.some((b) => (b.boyutlar || []).includes('jsHatalari')),
    'JS hatası bulgu üretmiyor');
});

test('⚠️⚠️ İSTEMCİNİN DÖNDÜRDÜĞÜ ŞEKİL ÖLÇERİN OKUDUĞU ŞEKİLLE AYNI', () => {
  /* Üç dosyanın sözleşmesi burada birleşiyor: istemcinin çıktısı doğrudan
     ölçere veriliyor. Alan adı değişirse burası kırmızıya döner. */
  const cozulen = renderYanitiCoz({ html: SAGLAM, status: 200, jsHatalari: [] });
  const r = saglikOlc({
    oncekiHtml: SAGLAM,
    sonrakiHtml: cozulen.html,
    jsHatalari: cozulen.jsHatalari,
    sonrakiDurumKodu: cozulen.status,
  });
  assert.equal(r.durum, 'SAGLIKLI');
});
