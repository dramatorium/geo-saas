/**
 * Servis edilen betiklerden yorumların silinmesi (nöbetçi).
 *
 * Kullanıcı bunu iki kez bildirdi: panelin ve çerez bandının derleme adımı yok,
 * yani `public/app.js` ve `cerez.js` yazıldığı hâliyle, yorumları dâhil servis
 * ediliyordu. Ölçüm (08-15, canlı): `/app.js` token istemeden 200, 911.934 bayt,
 * 13.598 satır, 1.066'sı yorum; `/cerez.js` 553 satır, başında 40 satırlık
 * gerekçe bloğu. Yorumlar kodun NE yaptığını değil NEDEN öyle yaptığını
 * anlatıyor: ölçülen hatalar, alınan tavizler, bilinen zayıf noktalar.
 *
 * Bu dosya iki şeyi koruyor:
 *   1. Derleme adımı hatta bağlı kalsın (kopması sessiz olurdu).
 *   2. Ürün çıktısı olan HTML işaretçileri silinmesin.
 *
 * İKİNCİSİ NEDEN KRİTİK: `<!-- Okami -->` / `<!-- /Okami -->` müşterinin
 * sitesine giren snippet'in sınır işaretleri; enjektör kendi bloğunu onlara
 * bakarak buluyor ve güncelliyor. Uzunluk kuralı bir gün onları silerse belirti
 * "müşterinin snippet'i güncellenmiyor" olur ve sebebi buraya kadar izlenemez.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { htmlYorumlariniAyikla } from '../scripts/build-js.mjs';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

test('ürün işaretçileri ayıklamadan sağ çıkıyor', () => {
  const girdi = '<div><!-- Okami --><script>1</script><!-- /Okami --></div>';
  const { kod, silinen } = htmlYorumlariniAyikla(girdi);
  assert.ok(kod.includes('<!-- Okami -->'), 'snippet başlangıç işaretçisi silinmiş.');
  assert.ok(kod.includes('<!-- /Okami -->'), 'snippet bitiş işaretçisi silinmiş.');
  assert.equal(silinen, 0);
});

test('uzun ve çok satırlı iç notlar siliniyor', () => {
  const uzun = '<!-- Bu bir ic muhakeme notu ve kirk karakterden uzun oldugu icin silinmeli -->';
  const cokSatir = '<!-- ilk satir\n   ikinci satir -->';
  const { kod, silinen } = htmlYorumlariniAyikla(`<div>${uzun}${cokSatir}</div>`);
  assert.equal(silinen, 2);
  assert.ok(!kod.includes('ic muhakeme'), 'uzun not silinmemiş.');
  assert.ok(!kod.includes('ikinci satir'), 'çok satırlı not silinmemiş.');
});

test('kısa düzen etiketleri korunuyor (aşırı silme yok)', () => {
  const { kod, silinen } = htmlYorumlariniAyikla('<div><!-- SOL KOLON --><!-- /ekran: seo --></div>');
  assert.equal(silinen, 0, 'kısa düzen etiketleri de siliniyor; kural fazla agresif.');
  assert.ok(kod.includes('SOL KOLON'));
});

test('app.js içindeki ürün işaretçileri hâlâ duruyor', () => {
  /* Kaynak taraf: işaretçiler kaldırılırsa ayıklama kuralı da anlamsızlaşır ve
     enjektör sessizce bozulur. */
  const appjs = panelKaynagi();
  assert.ok(appjs.includes('<!-- Okami -->'), 'snippet başlangıç işaretçisi kaynakta yok.');
  assert.ok(appjs.includes('<!-- /Okami -->'), 'snippet bitiş işaretçisi kaynakta yok.');
});

test('derleme adımı iki imaja da bağlı', () => {
  /* Express imajı: panel + ödeme betikleri. */
  const dockerfile = oku('Dockerfile');
  assert.match(dockerfile, /RUN npm run build:js/,
    'Dockerfile build:js çalıştırmıyor: panel yorumlarıyla yayınlanır.');
  assert.ok(dockerfile.indexOf('npm run build:js') < dockerfile.indexOf('ENV NODE_ENV=production'),
    'build:js NODE_ENV=production sonrasına kalmış; esbuild devDependency, o noktada erişilemez.');

  /* Landing imajı: ÜRETİMDE SERVİS EDİLEN cerez.js burada. `/cerez.js`
     Caddyfile @express listesinde yok, yani istek Next'e gidiyor; panelin
     app.html'i de aynı yolu kullanıyor. */
  const landingDockerfile = oku('landing/Dockerfile');
  assert.match(landingDockerfile, /RUN npm run build:js/,
    'landing/Dockerfile build:js çalıştırmıyor: üretimde servis edilen cerez.js yorumlarıyla yayınlanır.');
  assert.ok(landingDockerfile.indexOf('npm run build:js') < landingDockerfile.indexOf('/app/public ./public'),
    'build:js, public/ runner aşamasına kopyalandıktan sonra çalışıyor; etkisi olmaz.');
});

test('derleme adımı testlere ve CI verify aşamasına bağlanmamış', () => {
  /* Bu ŞART. Depodaki `public/app.js`i düz metin olarak okuyan onlarca nöbetçi
     test var; sıkıştırılmış dosyayı okumaya başlarlarsa toplu hâlde kırılırlar.
     Sıkıştırma yalnız imajın içinde olmalı. */
  const pkg = JSON.parse(oku('package.json'));
  for (const ad of ['pretest', 'prebuild', 'prestart']) {
    assert.ok(!pkg.scripts?.[ad]?.includes('build:js'),
      `${ad} build:js çağırıyor: çalışma ağacındaki okunaklı kaynak sıkıştırılır.`);
  }
  assert.ok(!pkg.scripts.test.includes('build:js'), 'test betiği build:js çağırıyor.');

  const landingPkg = JSON.parse(oku('landing/package.json'));
  assert.ok(!landingPkg.scripts?.prebuild?.includes('build:js'),
    'landing prebuild build:js çağırıyor: yerelde derleme yapan kişi sıkıştırılmış dosyayı depoya işler.');

  const ci = oku('.github/workflows/ci.yml');
  assert.ok(!ci.includes('build:js'),
    'CI verify aşaması build:js çalıştırıyor: testler sıkıştırılmış kaynağı okur.');
});

test('esbuild iki tarafta da devDependency', () => {
  const pkg = JSON.parse(oku('package.json'));
  assert.ok(pkg.devDependencies?.esbuild, 'kökte esbuild yok.');
  assert.ok(!pkg.dependencies?.esbuild, 'esbuild üretim bağımlılığı olmuş; imajı gereksiz şişirir.');
  const landingPkg = JSON.parse(oku('landing/package.json'));
  assert.ok(landingPkg.devDependencies?.esbuild, 'landing tarafında esbuild yok.');
});

/* ═══════════ HTML KABUKLARI DA TEMİZLENİYOR (08-20) ═══════════ */

test('⚠️⚠️ servis edilen HER HTML kabuğu temizlik listesinde', () => {
  /* ÖLÇÜLEN YAPISAL BOŞLUK: `build-js.mjs` tasarımı gereği yalnız `.js`
     işliyordu. Oysa `public/app.html` TEK BAŞINA 621 yorum satırı taşıyordu ve
     `/dashboard`, `/login`, `/register`, `/admin`, `/billing`, `/profil` dâhil
     her panel adresinde aynı belge basılıyor. `serveVersionedHtml` hiçbir şey
     silmiyor, yalnız `?v=` damgası ve nonce ekliyor.
     ⚠️ `server.js`ten okunuyor: yeni bir kabuk servis edilirse test kırılır. */
  /* ⚠️⚠️ YORUMLAR AYIKLANIYOR. İlk sürüm `server.js`i ham metin olarak tarıyordu
     ve `index.html`i yakaladı; oysa o ad bir YORUMUN içinde geçiyor ("kök
     rotası 08-12'de kaldırıldı"), dosya artık yok ve rota da yok. Nöbetçinin
     kapsamı, koruduğu şeyin sınırı kadar olmalı: burada korunan şey CANLI
     rotalar, yorumdaki tarihçe değil. */
  const sunucu = readFileSync(new URL('../server.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const betik = readFileSync(new URL('../scripts/build-js.mjs', import.meta.url), 'utf8');
  const servisEdilen = [...sunucu.matchAll(/serveVersionedHtml\('([^']+\.html)'/g)].map((m) => m[1]);
  assert.ok(servisEdilen.length >= 3, `servis edilen kabuk bulunamadı (${servisEdilen.length})`);
  for (const ad of servisEdilen) {
    assert.ok(
      betik.includes(`'public/${ad}'`),
      `\`${ad}\` tarayıcıya servis ediliyor ama build-js.mjs HTML_HEDEFLER listesinde yok: `
      + 'yorumları canlıda okunabilir kalır.',
    );
  }
});

test('⚠️⚠️ statik servis edilen panel betikleri de listede', () => {
  /* `public/yazipaneli.js` ve `public/guncellemepaneli.js` listede DEĞİLDİ ama
     içlerinde "build:js yorumları siliyor" yazıyordu; dosyanın kendi güvencesi
     yanlıştı ve tam da o yüzden kimse kontrol etmedi. */
  const betik = readFileSync(new URL('../scripts/build-js.mjs', import.meta.url), 'utf8');
  for (const ad of ['public/yazipaneli.js', 'public/guncellemepaneli.js']) {
    assert.ok(betik.includes(`'${ad}'`), `${ad} temizlik listesinde yok`);
  }
});

test('⚠️ HTML temizliği CSS yorumlarını da kapsıyor (asıl hacim orada)', () => {
  /* `app.html`in iç notlarının çoğu satır içi `<style>` bloklarında; yalnız
     HTML yorumu silmek hacmin küçük bir kısmını alır. */
  const betik = readFileSync(new URL('../scripts/build-js.mjs', import.meta.url), 'utf8');
  assert.match(betik, /stilYorumlariniAyikla/, '`<style>` blokları temizlenmiyor');
  assert.match(betik, /loader: 'css'/, 'CSS gerçek ayrıştırıcıyla değil regexle işleniyor olabilir');
});
