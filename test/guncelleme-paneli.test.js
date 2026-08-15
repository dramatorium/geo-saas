/**
 * Güncellemeler (changelog) paneli: yetki, doğrulama, yenileme ve derleme.
 *
 * 08-16 kullanıcı isteği: "aynı yazı olayını güncellemeler kısmı içinde yap,
 * elle yazmak istiyorum". Blogla aynı sözleşme, daha basit gövde.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

test('panel uçları ADMIN kapısında, genel uç yalnız yayında olanları veriyor', () => {
  const rota = oku('routes/guncellemeler.js');
  assert.match(rota, /panel\.use\(authenticate\)/, 'kimlik doğrulaması yok.');
  assert.match(rota, /panel\.use\(checkRole\(\['ADMIN'\]\)\)/, 'ADMIN rolü istenmiyor.');
  assert.ok(rota.indexOf("router.use('/panel'") < rota.indexOf("router.get('/'"),
    'panel yolu genel yoldan sonra tanımlanmış; panel 404 verir.');

  const kontrol = oku('controllers/guncellemeController.js');
  const genel = kontrol.slice(kontrol.indexOf('export async function genelListe'));
  assert.match(genel, /durum: 'YAYINDA'/,
    'genel uç taslakları da döndürüyor: yayımlanmamış duyuru siteye düşer.');
});

test('tarih doğrulanıyor, geçersizse 400', () => {
  const kontrol = oku('controllers/guncellemeController.js');
  assert.match(kontrol, /Number\.isNaN\(tarih\.getTime\(\)\)/,
    'tarih doğrulanmıyor: geçersiz tarih veritabanına düşer ve sayfa "Invalid Date" basar.');
});

test('metin kısa tutuluyor (sayfanın kendi kuralı)', () => {
  /* `/degisiklikler` sayfasının vaadi "tarihli, kısa, abartısız". Uzun anlatım
     blogun işi; sınır o kuralı koruyor. */
  const kontrol = oku('controllers/guncellemeController.js');
  assert.match(kontrol, /metin\(body\?\.metin, 'Metin', 1200\)/, 'metin uzunluk sınırı kalkmış.');
});

test('yayınlama /degisiklikler sayfasını tazeliyor', () => {
  const kontrol = oku('controllers/guncellemeController.js');
  const yayinla = kontrol.slice(kontrol.indexOf('export async function yayinla'), kontrol.indexOf('export async function yayindanKaldir'));
  assert.match(yayinla, /yeniden\(\[\], \['\/degisiklikler'\]\)/,
    'yayınlanan kayıt sayfayı tazelemiyor: sitede önbellek süresi dolana kadar görünmez.');
});

test('yenileme ucu /degisiklikler yolunu kabul ediyor', () => {
  /* ⚠️ Uç izin verilen yolları dar tutuyor. `/degisiklikler` listeye
     eklenmezse Express çağırır, Next reddeder ve kayıt geç görünür. */
  const uc = oku('landing/src/app/api/yenile/route.ts');
  assert.match(uc, /y === "\/degisiklikler"/, 'yenileme ucu /degisiklikler yolunu reddediyor.');
});

test('blog dilimi yokken /blog boşuna tazelenmiyor', () => {
  const yardimci = oku('services/blog/nextYenile.js');
  assert.match(yardimci, /dilimler\.filter\(Boolean\)\.length/,
    'changelog yayınlarken blog önbelleği de düşürülüyor; gereksiz.');
});

test('changelog sayfası derleme anında API çağırmıyor', () => {
  const veri = oku('landing/src/lib/guncellemeVerisi.ts');
  assert.match(veri, /catch \{[\s\S]{0,200}return \[\];/,
    'fetch hatası yutulmuyor: derleme API olmadan kırılır ve deploy durur.');
  const sayfa = oku('landing/src/app/degisiklikler/page.tsx');
  assert.match(sayfa, /export const revalidate/, 'ISR yok: her ziyaret veritabanına düşer.');
  assert.ok(!sayfa.includes('generateStaticParams'),
    'changelog tek sayfa, generateStaticParams gereksiz ve derleme riski.');
});

test('panel iki sekmeli ve uçları ayrı', () => {
  const js = oku('public/yazipaneli.js');
  assert.match(js, /const BLOG_TABANI = '\/api\/blog\/panel'/, 'blog taban yolu yok.');
  assert.match(js, /const GUNCELLEME_TABANI = '\/api\/guncellemeler\/panel'/, 'güncelleme taban yolu yok.');
  /* ⚠️ Sekmeler şablonla üretiliyor (`data-sekme="${ad}"`), düz metin arama
     yanlış sebeple kırılıyordu. Üretim çağrısına ve bağlayıcıya bakılıyor. */
  assert.match(js, /yap\('guncelleme', 'Güncellemeler'\)/, 'Güncellemeler sekmesi üretilmiyor.');
  assert.match(js, /data-sekme="\$\{ad\}"/, 'sekme düğmeleri işaretlenmiyor.');
  assert.match(js, /guncellemeListesiEkrani\(\)/, 'sekme tıklaması güncelleme listesine bağlanmamış.');
  /* ⚠️ `api()` taban parametresi almazsa ikinci sekme sessizce blog uçlarına
     gider ve kayıtlar yanlış tabloya yazılır. */
  assert.match(js, /async function api\(yol, secenek = \{\}, taban = BLOG_TABANI\)/,
    'api() taban yolu parametresi almıyor.');
});

test('changelog formu blogun bölüm yapısını taşımıyor', () => {
  /* Sayfanın kuralı: kısa girdi. Bölüm/paragraf yapısı eklenirse changelog
     ikinci bir bloga döner. */
  const js = oku('public/yazipaneli.js');
  const form = js.slice(js.indexOf('function guncellemeFormCiz'), js.indexOf('function guncellemeFormuOku'));
  assert.ok(!form.includes('bolumEkleBtn') && !form.includes('data-ekle-paragraf'),
    'changelog formuna bölüm yapısı sızmış.');
  assert.match(form, /id="gTarih" type="date"/, 'tarih alanı yok ya da date tipinde değil.');
});
