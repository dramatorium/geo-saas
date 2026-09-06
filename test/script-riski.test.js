/**
 * `defer` GÜVENLİK MOTORU NÖBETÇİLERİ (services/coding/scriptRiski.js).
 *
 * ⚠️⚠️ BEŞ ASIL İDDİA, hepsi mutasyonla ölçüldü (motorun ilgili kuralı tek tek
 *    kapatıldı, her seferinde bu dosya kırmızıya döndü):
 *    1. ÖLÇÜLEMEYEN DURUM GÜVENLİ DEĞİL. Gövdesi elimizde olmayan betik
 *       "muhtemelen güvenli" değil, `guvenli: false`.
 *    2. `document.write` ENGEL, uyarı değil: defer ile o çağrı tamamen yok
 *       sayılır ve arıza SESSİZ olur.
 *    3. Ertelenen betiğin tanımladığı global'i SONRAKİ kod kullanıyorsa engel.
 *    4. `async` duran betikte defer sıra garantisi vermez; uyarı zorunlu.
 *    5. İlk boyamadan önce çalışması gereken betik (tema başlatıcı, rıza
 *       kapısı) ertelenemez. Bu deponun kendi `cerez.js` ve `theme-init.js`
 *       dosyaları fixture olarak kullanılıyor, uydurma örnek değil.
 *
 * ⚠️ ALTINCI İDDİA, tersten: motor "her şeye hayır" diyen bir kapı DEĞİL.
 *    Güvenli yolun gerçekten ulaşılabilir olduğunu doğrulayan testler var;
 *    olmasaydı `guvenli: false` döndüren boş bir gövde bütün nöbetçileri
 *    geçerdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  scriptleriCozumle,
  deferGuvenliMi,
  iskeletCikar,
  tanimlayicilariCikar,
  olasiGlobalAdlari,
  dosyaAdiCoz,
  ENGEL,
  UYARI,
  ENGEL_SINIFI,
  KESINLIK,
} from '../services/coding/scriptRiski.js';
import { KADEME, TURLER, turPolitikasi } from '../services/coding/risk.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/** Sayfa kabuğu; betikler `head` ve `body` parçalarından geliyor. */
function sayfa({ head = '', govde = '' } = {}) {
  return `<!doctype html>\n<html lang="tr">\n<head>\n${head}\n<title>Deneme</title>\n</head>\n<body>\n<p>içerik</p>\n${govde}\n</body>\n</html>`;
}

const kodlar = (liste) => liste.map((x) => x.kod);

/* ───────────────────── çözümleme ───────────────────── */

test('scriptleriCozumle: kaynak, satır içi, async/defer, type ve bölge okunuyor', () => {
  const html = sayfa({
    head: [
      '<script src="/a.js"></script>',
      '<script async src="https://cdn.example.com/b.js?v=2"></script>',
      '<script type="module" src="/c.mjs"></script>',
      '<script type="application/ld+json">{"@type":"Organization"}</script>',
      '<script>var x = 1;</script>',
    ].join('\n'),
    govde: '<script defer src="/d.js"></script>',
  });
  const s = scriptleriCozumle(html);
  assert.equal(s.length, 6);

  assert.deepEqual(
    s.map((x) => [x.sira, x.kaynak, x.satirIci, x.async, x.defer, x.type, x.bolge]),
    [
      [0, '/a.js', false, false, false, null, 'head'],
      [1, 'https://cdn.example.com/b.js?v=2', false, true, false, null, 'head'],
      [2, '/c.mjs', false, false, false, 'module', 'head'],
      [3, null, true, false, false, 'application/ld+json', 'head'],
      [4, null, true, false, false, null, 'head'],
      [5, '/d.js', false, false, true, null, 'body'],
    ],
  );

  /* ⚠️ Boolean öznitelik `.attr()` ile okunmuyor: cheerio `<script async>`
     için `attr('async')` çağrısında 'async' döndürüyor, başka bir sürümde ''
     dönse koşul sessizce false olurdu. Öznitelik VARLIĞINA bakılıyor. */
  assert.equal(s[1].async, true);
  assert.equal(s[1].dosyaAdi, 'b.js');

  /* type=module zaten ertelenmiş sayılır, JSON-LD ise hiç çalıştırılmaz. */
  assert.equal(s[2].modul, true);
  assert.equal(s[2].ertelenmisSayilir, true);
  assert.equal(s[3].calistirilabilir, false);
  assert.equal(s[4].calistirilabilir, true);
  assert.equal(s[5].ertelenmisSayilir, true);
});

test('⚠️⚠️ ÖLÇÜLEMEYEN ALAN `null`, `false` DEĞİL', () => {
  const html = sayfa({ govde: '<script src="/dis.js"></script>' });
  const [dis] = scriptleriCozumle(html);
  assert.equal(dis.icerikVar, false);
  /* `false` "baktık, document.write yok" demek olurdu. Hiç bakmadık. */
  assert.equal(dis.documentWrite, null);
  assert.equal(dis.takmaAdliWrite, null);
  assert.equal(dis.icerikUzunluk, null);

  const olculen = scriptleriCozumle(html, { icerikler: { '/dis.js': 'var a = 1;' } })[0];
  assert.equal(olculen.icerikVar, true);
  assert.equal(olculen.documentWrite, false);
});

test('src ve satır içi gövde birlikteyse gövde YOK SAYILIYOR (tarayıcı da sayar)', () => {
  const html = sayfa({ govde: '<script src="/dis.js">document.write("yok sayılır")</script>' });
  const [s] = scriptleriCozumle(html);
  assert.equal(s.satirIci, false);
  /* Tarayıcı src varken satır içi gövdeyi çalıştırmaz; onu ölçüm sayıp
     "document.write var" demek yanlış bir engel üretirdi. */
  assert.equal(s.documentWrite, null);
});

/* ───────────────────── değişmez 1: ölçülemeyen güvenli değil ───────────────────── */

test('⚠️⚠️ GÖVDESİ OKUNAMAYAN DIŞ BETİK GÜVENLİ DEĞİL', () => {
  const html = sayfa({ govde: '<script src="/js/uygulama.js"></script>' });
  const r = deferGuvenliMi(html, '/js/uygulama.js');

  assert.equal(r.guvenli, false, 'ölçülemeyen betik güvenli sayıldı');
  assert.deepEqual(kodlar(r.engeller), [ENGEL.ICERIK_OKUNAMADI]);
  assert.equal(r.engeller[0].sinif, ENGEL_SINIFI.OLCULEMEDI);
  assert.equal(r.engeller[0].kesinlik, KESINLIK.OLCULEMEDI);
  assert.match(r.engeller[0].mesaj, /ÖLÇÜLEMEDİ/);
  assert.match(r.engeller[0].mesaj, /güvenli değildir/);
});

test('⚠️⚠️ "MUHTEMELEN GÜVENLİ" DİYE BİR ÇIKTI YOK', () => {
  const r = deferGuvenliMi(sayfa({ govde: '<script src="/x.js"></script>' }), '/x.js');
  const metin = JSON.stringify(r);
  for (const yasak of ['muhtemelen güvenli', 'büyük ihtimalle güvenli', 'sanırım']) {
    assert.ok(!metin.toLowerCase().includes(yasak), `çıktı "${yasak}" diyor`);
  }
  /* Sınır ve onay hatırlatması ÇIKTININ İÇİNDE olmak zorunda. */
  assert.match(r.gerekce, /statik/i);
  assert.match(r.gerekce, /insan onayı zorunlu/);
  assert.ok(r.sinir.length > 40);
  assert.match(r.sinir, /sezgidir, kesinlik değil/);
});

test('⚠️⚠️ HEDEFİN GÖVDESİ OKUNSA BİLE SONRAKİ BETİK OKUNAMADIYSA GÜVENLİ DEĞİL', () => {
  /* Canlıda kıran kombinasyon: kütüphanenin gövdesi elimizde, onu kullanan
     uygulama betiğininki değil. Kırılma KULLANAN tarafta oluyor. */
  const html = sayfa({
    head: '<script src="/lib.js"></script>\n<script src="/uygulama.js"></script>',
  });
  const r = deferGuvenliMi(html, '/lib.js', { icerikler: { '/lib.js': 'window.lib = {};' } });
  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.SONRAKI_BETIK_OKUNAMADI));
  assert.equal(
    r.engeller.find((e) => e.kod === ENGEL.SONRAKI_BETIK_OKUNAMADI).sinif,
    ENGEL_SINIFI.OLCULEMEDI,
  );
});

test('iki gövde aynı adrese uyuyorsa hiçbiri kullanılmıyor (yanlış dosyayı okumaktansa ölçme)', () => {
  const html = sayfa({ govde: '<script src="/vendor/main.js"></script>' });
  const r = deferGuvenliMi(html, '/vendor/main.js', {
    icerikler: { 'main.js': 'var a = 1;', '/vendor/main.js?x': 'var b = 2;' },
  });
  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.ICERIK_OKUNAMADI));
  assert.ok(kodlar(r.uyarilar).includes(UYARI.ICERIK_ESLESMESI_BELIRSIZ));
});

/* ───────────────────── değişmez 2: document.write ENGEL ───────────────────── */

test('⚠️⚠️ document.write ENGEL (uyarı değil) ve TEK BAŞINA yeter', () => {
  const html = sayfa({ govde: '<script src="/reklam.js"></script>' });
  const r = deferGuvenliMi(html, '/reklam.js', {
    icerikler: { '/reklam.js': 'document.write("<div class=\\"reklam\\"></div>");' },
  });
  assert.equal(r.guvenli, false);
  /* deepEqual: başka bir engel bunu gizlemesin. Mutasyonda `document.write`
     kontrolü kaldırılınca liste boşalıyor ve test kırmızıya dönüyor. */
  assert.deepEqual(kodlar(r.engeller), [ENGEL.DOCUMENT_WRITE]);
  assert.equal(r.engeller[0].sinif, ENGEL_SINIFI.RISK);
  assert.equal(r.engeller[0].kesinlik, KESINLIK.OLCULDU);
  assert.match(r.engeller[0].mesaj, /YOK SAYILIR/);
  /* Uyarı listesine DÜŞMEMELİ: uyarı "gör ve devam et" demek. */
  assert.ok(!kodlar(r.uyarilar).includes(ENGEL.DOCUMENT_WRITE));
});

test('document.writeln ve document["write"] de yakalanıyor', () => {
  const html = sayfa({ govde: '<script src="/a.js"></script>' });
  const r1 = deferGuvenliMi(html, '/a.js', { icerikler: { '/a.js': 'document.writeln("x");' } });
  assert.deepEqual(kodlar(r1.engeller), [ENGEL.DOCUMENT_WRITE]);

  const r2 = deferGuvenliMi(html, '/a.js', { icerikler: { '/a.js': 'document["write"]("x");' } });
  assert.deepEqual(kodlar(r2.engeller), [ENGEL.DOCUMENT_WRITE]);
});

test('YORUMDA ya da DİZGEDE geçen document.write engel üretmiyor', () => {
  /* Yanlış pozitif nöbetçisi: ham metinde arayan bir sürüm burada da engel
     üretiyordu. Bu deponun cerez.js dosyası tam olarak böyle uzun yorumlar
     taşıyor, yani sorun kuramsal değil. */
  const html = sayfa({ govde: '<script src="/temiz.js"></script>' });
  const icerik = [
    '/* Eski sürüm document.write kullanıyordu, artık kullanmıyor. */',
    '// document.write("asla")',
    'var sablon = "<script>document.write(1)<\\/script>";',
    'console.log(sablon.length);',
  ].join('\n');
  const r = deferGuvenliMi(html, '/temiz.js', { icerikler: { '/temiz.js': icerik } });
  assert.ok(!kodlar(r.engeller).includes(ENGEL.DOCUMENT_WRITE), 'yorum/dizge engel sanıldı');
  assert.equal(r.guvenli, true);
});

test('alıcısı çözülemeyen .write( çağrısı UYARI olarak yazılıyor (kör nokta itiraf ediliyor)', () => {
  const html = sayfa({ govde: '<script src="/kucultulmus.js"></script>' });
  const r = deferGuvenliMi(html, '/kucultulmus.js', {
    icerikler: { '/kucultulmus.js': 'var d = document; d.write("x");' },
  });
  assert.ok(kodlar(r.uyarilar).includes(UYARI.TAKMA_ADLI_WRITE));
  assert.match(r.uyarilar.find((u) => u.kod === UYARI.TAKMA_ADLI_WRITE).mesaj, /takma ad/i);
});

/* ───────────────────── değişmez 3: global çakışması ───────────────────── */

test('⚠️⚠️ SONRAKİ SATIR İÇİ KOD ERTELENEN BETİĞİN GLOBAL\'İNİ KULLANIYORSA ENGEL', () => {
  const html = sayfa({
    head: '<script src="/rehber.js"></script>',
    govde: '<script>rehber.baslat({ hiz: 2 });</script>',
  });
  const r = deferGuvenliMi(html, '/rehber.js', {
    icerikler: { '/rehber.js': 'window.rehber = { baslat: function () {} };' },
  });
  assert.equal(r.guvenli, false);
  assert.deepEqual(kodlar(r.engeller), [ENGEL.GLOBAL_CAKISMASI]);
  const e = r.engeller[0];
  assert.equal(e.sinif, ENGEL_SINIFI.RISK);
  assert.equal(e.kesinlik, KESINLIK.OLCULDU);
  assert.deepEqual(e.detay.cakismalar[0].adlar, ['rehber']);
  assert.deepEqual(e.detay.cakismalar[0].olculenAdlar, ['rehber']);
  assert.equal(e.detay.cakismalar[0].satirIci, true);
});

test('window.X üzerinden kullanım da yakalanıyor (nokta erişimi eleme tuzağı)', () => {
  /* `window.gtag(...)` yazan blok, `.` sonrası adları eleyen bir tarayıcıda
     "hiçbir global kullanmıyor" görünüyordu. */
  const html = sayfa({
    head: '<script src="/olcum.js"></script>',
    govde: '<script>window.olcumBasla("sayfa");</script>',
  });
  const r = deferGuvenliMi(html, '/olcum.js', {
    icerikler: { '/olcum.js': 'window.olcumBasla = function (ad) { return ad; };' },
  });
  assert.deepEqual(kodlar(r.engeller), [ENGEL.GLOBAL_CAKISMASI]);
});

test('window["X"] köşeli biçimi de yakalanıyor (mutasyon kaçırdı, test eklendi)', () => {
  /* Nokta biçimi silinip köşeli biçim bırakıldığında hiçbir test kırılmıyordu.
     Küçültülmüş kod ve CMS eklentileri global'e sık sık köşeli parantezle
     dokunuyor; bu dal kapanırsa çakışma sessizce görünmez olur. */
  const html = sayfa({
    head: '<script src="/olcum.js"></script>',
    govde: '<script>window["olcumBasla"]("sayfa");</script>',
  });
  const r = deferGuvenliMi(html, '/olcum.js', {
    icerikler: { '/olcum.js': 'window["olcumBasla"] = function (ad) { return ad; };' },
  });
  assert.deepEqual(kodlar(r.engeller), [ENGEL.GLOBAL_CAKISMASI]);
  assert.deepEqual(r.engeller[0].detay.cakismalar[0].olculenAdlar, ['olcumBasla']);
});

test('çakışma dosya adı SEZGİSİNDEN geliyorsa çıktı bunu TAHMİN diye işaretliyor', () => {
  /* UMD paketleri global'i `e.Swiper = t()` gibi takma ad üzerinden yazıyor;
     gövde elimizde olsa bile ölçüm o adı görmüyor. Dosya adı sezgisi devrede
     kalmak zorunda, ama sonuç "ölçüldü" diye sunulmamalı. */
  const html = sayfa({
    head: '<script src="/js/swiper.min.js"></script>',
    govde: '<script>new Swiper(".galeri");</script>',
  });
  const r = deferGuvenliMi(html, '/js/swiper.min.js', {
    icerikler: { '/js/swiper.min.js': '!function (e, t) { e.Swiper = t(); }(this, function () { return function () {}; });' },
  });
  assert.deepEqual(kodlar(r.engeller), [ENGEL.GLOBAL_CAKISMASI]);
  const e = r.engeller[0];
  assert.equal(e.kesinlik, KESINLIK.SEZGI, 'tahmin, ölçüm diye sunuldu');
  assert.deepEqual(e.detay.cakismalar[0].sezgiAdlar, ['Swiper']);
  assert.deepEqual(e.detay.cakismalar[0].olculenAdlar, []);
  assert.match(e.mesaj, /TAHMİN/);
});

test('DOM hazır sarmalayıcısı engeli KALDIRMIYOR, yalnız not düşüyor', () => {
  const html = sayfa({
    head: '<script src="/rehber.js"></script>',
    govde: '<script>document.addEventListener("DOMContentLoaded", function () { rehber.baslat(); });</script>',
  });
  const r = deferGuvenliMi(html, '/rehber.js', {
    icerikler: { '/rehber.js': 'window.rehber = { baslat: function () {} };' },
  });
  /* Ertelenen betikler DOMContentLoaded'dan ÖNCE çalışır, yani bu kullanım
     kırılmayabilir; ama kullanımın gerçekten sarmalayıcının içinde olduğunu
     statik analiz göremiyor. "Belki" güvenli demek değil. */
  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.GLOBAL_CAKISMASI));
  assert.ok(kodlar(r.uyarilar).includes(UYARI.DOM_HAZIR_SARMALAYICI));
});

test('⚠️ ÖNCE gelen satır içi kullanım engel DEĞİL (aşırı engelleme nöbetçisi)', () => {
  /* Hedeften ÖNCE çalışan blok zaten hedeften önce çalışıyordu; defer bu
     ilişkiyi değiştirmez. Buraya engel koyan bir sürüm, her sayfada her
     betiği reddederdi. */
  const html = sayfa({
    head: '<script>rehber.baslat();</script>\n<script src="/rehber.js"></script>',
  });
  const r = deferGuvenliMi(html, '/rehber.js', {
    icerikler: { '/rehber.js': 'window.rehber = { baslat: function () {} };' },
  });
  assert.deepEqual(r.engeller, []);
  assert.equal(r.guvenli, true);
});

test('sonraki betik async ise çakışma sayılmıyor (sırası zaten garanti değildi)', () => {
  const html = sayfa({
    head: '<script src="/rehber.js"></script>',
    govde: '<script async src="/gec.js"></script>',
  });
  const r = deferGuvenliMi(html, '/rehber.js', {
    icerikler: {
      '/rehber.js': 'window.rehber = { baslat: function () {} };',
      '/gec.js': 'rehber.baslat();',
    },
  });
  assert.deepEqual(r.engeller, []);
});

/* ───────────────────── değişmez 4: async ───────────────────── */

test('⚠️⚠️ ASYNC DURAN BETİKTE defer SIRA GARANTİSİ VERMİYOR', () => {
  const html = sayfa({ head: '<script async src="/olcum.js"></script>' });
  const r = deferGuvenliMi(html, '/olcum.js', { icerikler: { '/olcum.js': 'var a = 1;' } });

  const uyari = r.uyarilar.find((u) => u.kod === UYARI.ASYNC_SIRA_GARANTISI_YOK);
  assert.ok(uyari, 'async uyarısı yok');
  assert.match(uyari.mesaj, /GARANTİ DEĞİLDİR/);

  /* Uyarı tek başına yetmiyor: değişiklik uygulanırsa hiçbir şey değişmez ama
     operatör sıralamayı düzelttiğini sanır. O yüzden ETKISIZ engeli de var. */
  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.ASYNC_VAR));
  assert.equal(r.engeller.find((e) => e.kod === ENGEL.ASYNC_VAR).sinif, ENGEL_SINIFI.ETKISIZ);
  assert.equal(r.etkisiz, true, 'sayfayı bozan risk ile etkisiz değişiklik ayrışmıyor');
});

/* ───────────────────── değişmez 5: ilk boyama ───────────────────── */

test('⚠️⚠️ GERÇEK cerez.js: RIZA KAPISI ERTELENEMEZ', () => {
  /* Fixture uydurma değil: bu dosya bugün yayında ve app.html'de head'in
     BAŞINDA, async DEĞİL. Gerekçesi kendi başlığında yazılı. */
  const cerez = oku('public/cerez.js');
  const html = sayfa({
    head: [
      '<script src="/cerez.js" data-piksel="yalniz-giris"></script>',
      '<script src="https://www.googletagmanager.com/gtag/js?id=AW-1"></script>',
    ].join('\n'),
  });
  const r = deferGuvenliMi(html, '/cerez.js', { icerikler: { '/cerez.js': cerez } });

  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.ILK_BOYAMA_ONCESI));
  const boyama = r.engeller.find((e) => e.kod === ENGEL.ILK_BOYAMA_ONCESI);
  assert.equal(boyama.kesinlik, KESINLIK.OLCULDU, 'rıza sinyali içerikten ÖLÇÜLEBİLİR olmalı');
  assert.ok(
    boyama.detay.isaretler.some((i) => i.kaynak === 'icerik'),
    'yalnız dosya adına bakılmış; içerikteki consent sinyali görülmemiş',
  );

  /* Rıza kapısı ertelenirse etiket ondan ÖNCE ateşlenir. */
  assert.ok(kodlar(r.engeller).includes(ENGEL.RIZA_KAPISI_SIRASI));
});

test('⚠️⚠️ GERÇEK theme-init.js: FLASH ÖNLEYİCİ ERTELENEMEZ', () => {
  const tema = oku('public/theme-init.js');
  const html = sayfa({ head: '<script src="/theme-init.js"></script>' });
  const r = deferGuvenliMi(html, '/theme-init.js', { icerikler: { '/theme-init.js': tema } });

  assert.equal(r.guvenli, false);
  const boyama = r.engeller.find((e) => e.kod === ENGEL.ILK_BOYAMA_ONCESI);
  assert.ok(boyama, 'tema başlatıcı ertelenebilir sanıldı');
  assert.equal(boyama.kesinlik, KESINLIK.OLCULDU);
  assert.ok(
    boyama.detay.isaretler.some((i) => /documentElement/.test(i.aciklama)),
    'documentElement üzerine erken yazma görülmemiş',
  );
});

test('içerik ölçülemese bile bilinen rıza satıcısı adresi engel üretiyor', () => {
  const html = sayfa({ head: '<script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js"></script>' });
  const r = deferGuvenliMi(html, 0);
  assert.equal(r.guvenli, false);
  assert.ok(kodlar(r.engeller).includes(ENGEL.ILK_BOYAMA_ONCESI));
});

test('⚠️ wp-content/themes/... YOLU tema başlatıcı SANILMIYOR', () => {
  /* Ölçüldü: desen tam adrese uygulanınca her WordPress betiği "tema
     başlatıcı" çıkıyordu ve motor kullanılamaz hâle geliyordu. Desen dosya
     adına uygulanıyor. */
  const html = sayfa({ govde: '<script src="/wp-content/themes/astra/js/main.js"></script>' });
  const r = deferGuvenliMi(html, 'main.js', {
    icerikler: { '/wp-content/themes/astra/js/main.js': 'function ac() { return 1; } ac();' },
  });
  assert.ok(!kodlar(r.engeller).includes(ENGEL.ILK_BOYAMA_ONCESI), 'WordPress yolu yanlış engellendi');
  assert.equal(r.guvenli, true);
});

/* ───────────────────── güvenli yol gerçekten var mı ───────────────────── */

test('⚠️⚠️ GÜVENLİ YOL ULAŞILABİLİR (yoksa bütün nöbetçiler boş bir "hayır" ile geçerdi)', () => {
  const html = sayfa({ govde: '<script src="/js/galeri.js"></script>' });
  const r = deferGuvenliMi(html, '/js/galeri.js', {
    icerikler: { '/js/galeri.js': 'function kur() { return document.querySelectorAll(".g").length; } kur();' },
  });
  assert.equal(r.guvenli, true);
  assert.deepEqual(r.engeller, []);
  /* Güvenli sonuç bile onay kapısını kaldırmıyor. */
  assert.equal(r.insanOnayi, true);
  assert.match(r.gerekce, /insan onayı zorunlu/);
});

/* ───────────────────── etkisiz değişiklikler ───────────────────── */

test('etkisiz değişiklikler engel sayılıyor ve RİSK ile karıştırılmıyor', () => {
  const durumlar = [
    ['<script>var a = 1;</script>', 0, ENGEL.SATIR_ICI_DEFER_ETKISIZ],
    ['<script defer src="/a.js"></script>', 0, ENGEL.ZATEN_DEFER],
    ['<script type="module" src="/b.mjs"></script>', 0, ENGEL.MODUL_ZATEN_ERTELENMIS],
    ['<script type="module">import "./x.js";</script>', 0, ENGEL.MODUL_ZATEN_ERTELENMIS],
    ['<script type="application/ld+json">{"a":1}</script>', 0, ENGEL.CALISTIRILABILIR_DEGIL],
    ['<template><script src="/t.js"></script></template>', 0, ENGEL.ETKISIZ_KAPSAYICI],
  ];
  for (const [parca, ix, beklenen] of durumlar) {
    const r = deferGuvenliMi(sayfa({ govde: parca }), ix);
    assert.equal(r.guvenli, false, `${parca} güvenli sayıldı`);
    assert.ok(kodlar(r.engeller).includes(beklenen), `${parca} icin ${beklenen} yok: ${kodlar(r.engeller)}`);
    assert.equal(
      r.engeller.find((e) => e.kod === beklenen).sinif,
      ENGEL_SINIFI.ETKISIZ,
      `${parca} etkisiz yerine risk sayıldı`,
    );
  }
});

test('ÖLÇÜM: <noscript> içindeki betik hiç öğe olarak görünmüyor', () => {
  /* Beklenti "ETKISIZ_KAPSAYICI engeli" idi, ölçüm başka çıktı: cheerio
     parse5'i scripting AÇIK kipte çalıştırdığı için `<noscript>` içeriği METİN
     olarak ayrıştırılıyor ve orada script ÖĞESİ hiç oluşmuyor. Sonuç doğru
     yönde (o betik zaten çalışmıyor, sıraya da giremiyor) ama sebebi farklı;
     motorun noscript dalı bugün ölü ve bu test onu kayda geçiriyor. */
  const html = sayfa({ govde: '<noscript><script src="/n.js"></script></noscript><script src="/x.js"></script>' });
  const s = scriptleriCozumle(html);
  assert.deepEqual(s.map((x) => x.kaynak), ['/x.js']);
  assert.deepEqual(kodlar(deferGuvenliMi(html, '/n.js').engeller), [ENGEL.HEDEF_YOK]);
});

test('template içindeki betik SONRAKİ betik hesabına girmiyor', () => {
  const html = sayfa({
    head: '<script src="/lib.js"></script>',
    govde: '<template><script src="/inert.js"></script></template>',
  });
  const r = deferGuvenliMi(html, '/lib.js', { icerikler: { '/lib.js': 'var a = 1;' } });
  /* Hiç çalışmayan bir betiğin sırası bozulamaz; buna engel demek gerçek bir
     öneriyi boşuna reddetmek olurdu. */
  assert.deepEqual(r.engeller, []);
  assert.ok(!kodlar(r.uyarilar).includes(UYARI.SIRA_TERSINE_DONUYOR));
});

/* ───────────────────── seçici çözümü ───────────────────── */

test('seçici: indeks, CSS ve adres ile çözülüyor; bulunamayan sessizce geçmiyor', () => {
  const html = sayfa({
    head: '<script src="/a.js" id="birinci"></script>',
    govde: '<script src="https://cdn.example.com/js/b.js"></script>',
  });
  assert.equal(deferGuvenliMi(html, 0).hedef.kaynak, '/a.js');
  assert.equal(deferGuvenliMi(html, '#birinci').hedef.kaynak, '/a.js');
  assert.equal(deferGuvenliMi(html, 'script[src="/a.js"]').hedef.kaynak, '/a.js');
  assert.equal(deferGuvenliMi(html, 'b.js').hedef.kaynak, 'https://cdn.example.com/js/b.js');

  const yok = deferGuvenliMi(html, '/olmayan.js');
  assert.equal(yok.guvenli, false);
  assert.deepEqual(kodlar(yok.engeller), [ENGEL.HEDEF_YOK]);
  assert.equal(yok.hedef, null);

  const bozuk = deferGuvenliMi(html, 'script[[[');
  assert.equal(bozuk.guvenli, false);
  assert.deepEqual(kodlar(bozuk.engeller), [ENGEL.SECICI_GECERSIZ]);

  const bosSayfa = deferGuvenliMi(sayfa(), 0);
  assert.equal(bosSayfa.guvenli, false);
  assert.deepEqual(kodlar(bosSayfa.engeller), [ENGEL.HEDEF_YOK]);
});

test('bir seçici birden çok betiğe uyuyorsa toplu karar verilmiyor', () => {
  const html = sayfa({ head: '<script src="/a.js"></script>\n<script src="/b.js"></script>' });
  const r = deferGuvenliMi(html, 'script');
  assert.equal(r.guvenli, false);
  assert.deepEqual(kodlar(r.engeller), [ENGEL.COKLU_HEDEF]);
  /* risk.js: kademe 2 toplu uygulanamaz. Bu engel o kuralın karşılığı. */
  assert.equal(turPolitikasi(TURLER.SCRIPT_DEFER.kod).topluUygulanabilir, false);
});

/* ───────────────────── çıktı sözleşmesi ───────────────────── */

test('⚠️⚠️ ÇIKTI KADEME 2 SÖZLEŞMESİNİ TAŞIYOR ve politikayı risk.js\'ten alıyor', () => {
  const politika = turPolitikasi(TURLER.SCRIPT_DEFER.kod);
  const r = deferGuvenliMi(sayfa({ govde: '<script src="/a.js"></script>' }), 0);
  assert.equal(r.kademe, KADEME.YURUTME);
  assert.equal(r.kademe, 2);
  assert.equal(r.insanOnayi, true);
  assert.equal(r.insanOnayi, politika.insanOnayi);
  assert.equal(r.canliDogrulama, politika.canliDogrulama);
  /* "Etiket yerinde" yetmez; sayfanın hâlâ çalıştığı sorulmalı. */
  assert.equal(r.canliDogrulama, 'SAYFA_CALISIYOR');
  assert.ok(r.onayNotu.includes('insan onayı zorunlu'));
  assert.equal(r.toplamScript, 1);
});

test('sıra tersine dönüyor uyarısı, çakışma bulunmasa bile veriliyor', () => {
  const html = sayfa({
    head: '<script src="/a.js"></script>',
    govde: '<script>var bagimsiz = 1;</script>',
  });
  const r = deferGuvenliMi(html, '/a.js', { icerikler: { '/a.js': 'var a = 1;' } });
  assert.equal(r.guvenli, true);
  assert.ok(kodlar(r.uyarilar).includes(UYARI.SIRA_TERSINE_DONUYOR));
  assert.ok(kodlar(r.uyarilar).includes(UYARI.ERKEN_KONUM));
});

test('aynı girdi aynı çıktıyı veriyor (deterministik, sıralı)', () => {
  const html = sayfa({
    head: '<script src="/cerez.js"></script>',
    govde: '<script>gtag("event", "x"); rehber.ac();</script>',
  });
  const ic = { icerikler: { '/cerez.js': 'window.gtag = function () {}; window.rehber = {};' } };
  const bir = JSON.stringify(deferGuvenliMi(html, 0, ic));
  const iki = JSON.stringify(deferGuvenliMi(html, 0, ic));
  assert.equal(bir, iki);
});

test('bozuk ya da boş girdi çökmüyor', () => {
  for (const html of ['', null, undefined, '<html', '<script>']) {
    const r = deferGuvenliMi(html, 0);
    assert.equal(typeof r.guvenli, 'boolean');
    assert.equal(r.guvenli, false);
    assert.ok(Array.isArray(scriptleriCozumle(html)));
  }
});

/* ───────────────────── birim: kaynak tarayıcısı ───────────────────── */

test('iskeletCikar: yorum ve dizge siliniyor, şablon ifadesi KORUNUYOR', () => {
  const kod = 'var a = "gizli"; /* yorum */ var b = `metin ${rehber.x} son`; // kuyruk\nvar c = 1;';
  const iskelet = iskeletCikar(kod);
  assert.ok(!iskelet.includes('gizli'));
  assert.ok(!iskelet.includes('yorum'));
  assert.ok(!iskelet.includes('metin'));
  /* `${}` içi korunmasaydı oradaki global kullanımı kaçardı. */
  assert.ok(iskelet.includes('rehber.x'));
  assert.equal(iskelet.length, kod.length, 'uzunluk korunmuyor, konumlar kayar');

  const korunmus = iskeletCikar(kod, { dizgeleriKoru: true });
  assert.ok(korunmus.includes('gizli'));
  assert.ok(!korunmus.includes('yorum'));
});

test('iskeletCikar: regex içindeki tırnak tarayıcıyı kaydırmıyor', () => {
  const kod = 'var re = /["\']/g; document.write("gercek");';
  assert.ok(/\bdocument\s*\.\s*write\s*\(/.test(iskeletCikar(kod)), 'regex sonrası kod kayboldu');
});

test('regex bayrakları tanımlayıcı sanılmıyor (mutasyon kaçırdı, test eklendi)', () => {
  /* Bayraklar atlanmazsa `/rehber/gi` sonrasında `gi` bir global kullanımı
     gibi listeye giriyor. Tek başına zararsız görünüyor ama çakışma taraması
     ad KESİŞİMİNE bakıyor; listeye giren her uydurma ad sahte engel riski. */
  const r = tanimlayicilariCikar('var re = /rehber/gi; var d = /x/msy; rehber.ac();');
  assert.ok(!r.kullanilan.includes('gi'), 'regex bayrağı tanımlayıcı sanıldı');
  assert.ok(!r.kullanilan.includes('msy'), 'regex bayrağı tanımlayıcı sanıldı');
  assert.ok(r.kullanilan.includes('rehber'));
});

test('window["X"] birim düzeyinde de ayrışıyor', () => {
  const r = tanimlayicilariCikar('window["disari"] = 1; window["oku"]();');
  assert.ok(r.pencereyeYazilan.includes('disari'));
  assert.ok(r.kullanilan.includes('oku'));
});

test('tanimlayicilariCikar: kullanılan, tanımlanan ve pencereye yazılan ayrışıyor', () => {
  const r = tanimlayicilariCikar('var yerel = 1; window.disari = function () {}; rehber.ac(); var t = { ac: 1 };');
  assert.ok(r.kullanilan.includes('rehber'));
  assert.ok(!r.kullanilan.includes('yerel'), 'yerel bildirim global kullanımı sayıldı');
  assert.ok(!r.kullanilan.includes('ac'), 'nesne anahtarı/özellik adı global sanıldı');
  assert.ok(r.ustDuzeyTanimlanan.includes('yerel'));
  assert.ok(r.pencereyeYazilan.includes('disari'));
});

test('IIFE içindeki var GLOBAL sayılmıyor (theme-init.js kalıbı)', () => {
  const r = tanimlayicilariCikar('(function () { var tema = "light"; })();');
  assert.ok(!r.ustDuzeyTanimlanan.includes('tema'));
});

test('şablon ifadesi süslü parantez dengesini BOZMUYOR (derinlik sayacı kaymıyor)', () => {
  /* Mutasyon kaçırdı, test bu yüzden eklendi: iskelette `${` içindeki açılış
     parantezi silinince kapanış parantezi karşılıksız kalıyor ve derinlik
     sayacı bir kademe aşağı düşüyor. Sonuç: blok içindeki bildirim GLOBAL
     sanılıyor, sahte çakışma engelleri doğuyor ve motor gereksiz yere "hayır"
     demeye başlıyor. */
  const r = tanimlayicilariCikar('if (x) { var t = `deger ${b}`; var ic = 1; }\nvar dis = 2;');
  assert.ok(r.ustDuzeyTanimlanan.includes('dis'));
  assert.ok(!r.ustDuzeyTanimlanan.includes('ic'), 'blok içindeki bildirim üst düzey (global) sanıldı');
  assert.ok(r.kullanilan.includes('b'), 'şablon ifadesindeki kullanım kayboldu');
});

test('olasiGlobalAdlari SEZGİ üretiyor, dosya adı sürüm/min eklerinden temizleniyor', () => {
  assert.deepEqual(olasiGlobalAdlari('https://cdn.x/jquery-3.6.0.min.js'), ['$', 'Jquery', 'jQuery', 'jquery']);
  assert.ok(olasiGlobalAdlari('/js/swiper.min.js').includes('Swiper'));
  assert.ok(olasiGlobalAdlari('https://www.googletagmanager.com/gtag/js?id=G-1').includes('dataLayer'));
  assert.deepEqual(olasiGlobalAdlari(null), []);
  assert.equal(dosyaAdiCoz('/a/b/c.js?v=1#x'), 'c.js');
});

/* ───────────────────── modülün kendi disiplini ───────────────────── */

test('⚠️⚠️ MOTOR BİR MODELE SORMUYOR: ağ, LLM ve rastgelelik yok', () => {
  const kaynak = oku('services/coding/scriptRiski.js');

  /* İçe aktarımlar tek tek sayılıyor, "axios geçiyor mu" gibi metin araması
     DEĞİL: `axios` sözcüğü bilinen-global sözlüğünde geçiyor ve o arama kendi
     sözlüğümüzü yakalayıp yalancı kırmızı üretmişti. */
  const importlar = [...kaynak.matchAll(/^import[^;]*from\s+'([^']+)';/gm)].map((m) => m[1]);
  assert.deepEqual(importlar, ['cheerio', './risk.js'], `beklenmeyen içe aktarım: ${importlar}`);

  for (const yasak of ['fetch(', 'Math.random', 'new Date(', 'process.env', 'require(']) {
    assert.ok(!kaynak.includes(yasak), `motor "${yasak}" kullanıyor`);
  }
  /* ⚠️ Yasaklı dizgeler HARF HARF kuruluyor, düz yazılmıyor: bu test dosyası da
     aynı kurala tabi ve nöbetçiyi düz yazmak, yasakladığı karakteri depoya
     kendi eliyle sokmak olurdu. Kural: uzun tire yok, dil "ölçüm/sonuç". */
  const uzunTire = String.fromCharCode(0x2014);
  assert.ok(!kaynak.includes(uzunTire), 'kaynakta uzun tire var');
  const yasakDil = new RegExp(`kan[i${String.fromCharCode(0x131)}]t|pro${'of'}`, 'i');
  assert.ok(!yasakDil.test(kaynak), 'kaynakta yasak dil var; ölçüm/sonuç/doğrulama kullanılmalı');
});

/* ═══════════ 09-06 DENETİM BULGULARININ NÖBETÇİLERİ ═══════════ */

test('⚠️⚠️ İSKELET SENKRONU KAYBEDERSE `document.write` "YOK" DENMİYOR', async () => {
  /* ⚠️ 09-06 denetim bulgusu, ölçüldü. `iskeletCikar` elle yazılmış bir
     tarayıcı; postfix `++` sonrası gelen bölmeyi regex başlangıcı sanıp
     satırın kalanını boşluyor. Küçültülmüş kod tek satır olduğu için yutulan
     bölge dosyanın büyük kısmı olabiliyor:
       var i=0,n=4,r=i++/n,q=document.write("<div id=x></div>"),z=n/2;
     Sonuç `documentWrite: false` idi, yani `KESINLIK.OLCULDU` ağırlığındaki
     `DOCUMENT_WRITE` engeli düşüyor ve "ölçtük, temiz" raporlanıyordu.
     Doğru cevap "bilmiyoruz": `null`. */
  const kod = 'var i=0,n=4,r=i++/n,q=document.write("<div id=x></div>"),z=n/2;';
  const html = `<html><body><script src="/js/kutuphane.js"></script></body></html>`;
  /* `scriptleriCozumle` DOĞRUDAN dizi döndürüyor; ilk yazımda sarmalayıcı bir
     nesne bekledim ve test kırmızı döndü. */
  const [betik] = scriptleriCozumle(html, { icerikler: { '/js/kutuphane.js': kod } });
  assert.ok(betik, 'betik çözümlenemedi');
  assert.notEqual(betik.documentWrite, false,
    'iskelet senkronu kaybetmiş ama sonuç "bakıldı ve yok" diyor');

  /* Kontrol grubu: aynı kod postfix olmadan yazıldığında ÖLÇÜLÜYOR. */
  const temiz = 'var i=0,n=4,r=i/n,q=document.write("<div id=x></div>"),z=n/2;';
  const [temizBetik] = scriptleriCozumle(html, { icerikler: { '/js/kutuphane.js': temiz } });
  assert.equal(temizBetik.documentWrite, true, 'kontrol grubu: düz kodda ölçüm çalışmıyor');
});

test('⚠️⚠️ "ÇALIŞAN BETİK" TANIMI İKİ DOSYADA AYNI', async () => {
  /* ⚠️ 09-06 denetim bulgusu. `scriptRiski` `text/jsx`, `text/babel` ve
     `module/javascript` tiplerini çalıştırılabilir sayıp `defer` analizine
     sokuyordu; `sayfaSagligi` onları "veri" sayıp KAYBOLDUKLARINI görmüyordu.
     Ölçüldü: `type="text/babel"` bir betik tamamen silindiğinde sonuç
     `SAGLIKLI`, düz bir betik silindiğinde `BOZULDU`. Aynı sayfa, iki gerçek. */
  const { CALISTIRILABILIR_TIPLER } = await import('../services/coding/scriptRiski.js');
  const kaynak = readFileSync(path.join(KOK, 'services/coding/sayfaSagligi.js'), 'utf8');
  assert.match(kaynak, /import \{ CALISTIRILABILIR_TIPLER \} from '\.\/scriptRiski\.js'/,
    'sağlık ölçer ikinci bir liste tutuyor');
  assert.match(kaynak, /const CALISAN_BETIK_TURLERI = CALISTIRILABILIR_TIPLER;/,
    'liste kardeşinden alınmıyor');

  /* Davranış: `text/babel` betiğin kaybolması artık görülüyor. */
  const { saglikOlc } = await import('../services/coding/sayfaSagligi.js');
  const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(6);
  const once = `<!doctype html><html lang="tr"><head><title>T</title></head><body><main><p>${uzun}</p>`
    + '<script type="text/babel" src="/b.js"></script></main></body></html>';
  const sonra = `<!doctype html><html lang="tr"><head><title>T</title></head><body><main><p>${uzun}</p></main></body></html>`;
  const r = saglikOlc({ oncekiHtml: once, sonrakiHtml: sonra, jsHatalari: [] });
  assert.notEqual(r.durum, 'SAGLIKLI', 'çalışan betik silindi ama sağlıklı sayıldı');
  assert.ok(CALISTIRILABILIR_TIPLER.has('text/babel'));
});
