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
  /* ⚠️ KURAL "boş dizi dön" DEĞİL, "THROW ETME" (2026-08-22). Veri katmanı üç
     değerli hâle geldi (`{kayitlar, hata}`) çünkü "gelmedi" ile "yok" aynı
     ekrana düşüyordu ve boş render ISR önbelleğine giriyordu. Korunan asıl
     kural şu: derleme anında API ayakta değil, fırlatırsa `next build`
     ECONNREFUSED ile kırılır ve deploy durur. */
  assert.match(veri, /catch \{[\s\S]{0,200}return \{ ok: false \};/,
    'fetch hatası yutulmuyor: derleme API olmadan kırılır ve deploy durur.');
  /* ⚠️ Yorumlar ayıklanıyor: "asla throw etmiyor" diye AÇIKLAYAN bir yorum,
     naif bir taramada ihlal gibi görünüyor (bu tuzağa bu depoda daha önce iki
     kez düşüldü). */
  const kod = veri.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
  assert.doesNotMatch(kod, /\bthrow\b/, 'veri katmanı fırlatıyor: derleme kırılır');
  assert.match(veri, /hata: true/, '"gelmedi" ile "yok" ayrılmıyor: boş render önbelleğe girer');
  const sayfa = oku('landing/src/app/degisiklikler/page.tsx');
  assert.match(sayfa, /export const revalidate/, 'ISR yok: her ziyaret veritabanına düşer.');
  assert.ok(!sayfa.includes('generateStaticParams'),
    'changelog tek sayfa, generateStaticParams gereksiz ve derleme riski.');
});

/* ——— İKİ PANEL AYRI ———
   08-16 kullanıcı kararı: "güncellemeler paneli blog panelinden ayrı olmalı,
   birbirleri ile karışmamalılar". Önce tek panelde iki sekmeydi ve `api()`
   taban yolunu parametre alıyordu; taban yanlış geçilirse changelog kayıtları
   sessizce blog ucuna gidiyordu. Aşağıdaki nöbetçiler o yüzeyin geri
   gelmediğini kolluyor. */

test('⚠️ changelog paneli KENDİ dosyasında, blog paneliyle karışmıyor', () => {
  const gunc = oku('public/guncellemepaneli.js');
  const blog = oku('public/yazipaneli.js');

  assert.match(gunc, /const TABAN = '\/api\/guncellemeler\/panel'/, 'güncelleme taban yolu yok.');
  assert.ok(!gunc.includes('/api/blog/panel'),
    'güncelleme paneli blog ucunu tanıyor: kayıtlar yanlış tabloya gidebilir.');

  assert.match(blog, /const BLOG_TABANI = '\/api\/blog\/panel'/, 'blog taban yolu yok.');
  assert.ok(!blog.includes('/api/guncellemeler'),
    'blog paneli changelog ucunu tanıyor: iki içerik türü yine karışır.');

  /* ⚠️ `api()` artık taban parametresi ALMAMALI: parametre geri gelirse yanlış
     uca istek atmanın yolu da geri gelir. */
  assert.match(gunc, /async function api\(yol, secenek = \{\}\)/, 'güncelleme api() fazladan parametre alıyor.');
  assert.match(blog, /async function api\(yol, secenek = \{\}\)/, 'blog api() fazladan parametre alıyor.');

  /* Sekme yüzeyi tamamen gitmiş olmalı. */
  assert.ok(!blog.includes('data-sekme') && !blog.includes('function sekmeler'),
    'blog panelinde sekme yüzeyi duruyor.');
  assert.ok(!gunc.includes('data-sekme'), 'güncelleme panelinde sekme yüzeyi var.');
  assert.ok(!blog.includes('guncellemeListesiEkrani') && !blog.includes('guncellemeFormCiz'),
    'changelog işlevi hâlâ blog panelinde.');
});

test('/guncellemepaneli üç yerde birden tanımlı', () => {
  /* Aynı tuzak `/yazipaneli`, `/tesekkur` ve `/kurulum`da yaşandı: sayfa
     Express'te açılır ama betik Next'in 404'ünü alır ve panel bomboş görünür. */
  const sunucu = oku('server.js');
  const nextConfig = oku('landing/next.config.ts');
  const robots = oku('public/robots.txt');
  assert.match(sunucu, /app\.get\('\/guncellemepaneli'/, "server.js '/guncellemepaneli' rotasını açmıyor.");
  assert.ok(nextConfig.includes('"/guncellemepaneli"'), 'next.config EXPRESS_YOLLARI içinde /guncellemepaneli yok.');
  assert.ok(nextConfig.includes('"/guncellemepaneli.js"'),
    'next.config içinde /guncellemepaneli.js yok: sayfa açılır ama betik 404 alır.');
  assert.ok(robots.includes('Disallow: /guncellemepaneli'), 'robots.txt paneli disallow etmiyor.');
  const html = oku('public/guncellemepaneli.html');
  assert.match(html, /name="robots" content="noindex, nofollow"/, 'panel sayfasında noindex yok.');
  assert.match(html, /src="\/guncellemepaneli\.js"/, 'panel kendi betiğini yüklemiyor.');
  assert.ok(!html.includes('/yazipaneli.js'), 'güncelleme paneli blog betiğini yüklüyor.');
});

test('changelog formu blogun bölüm yapısını taşımıyor', () => {
  /* Sayfanın kuralı: kısa girdi. Bölüm/paragraf yapısı eklenirse changelog
     ikinci bir bloga döner. */
  const js = oku('public/guncellemepaneli.js');
  const form = js.slice(js.indexOf('function guncellemeFormCiz'), js.indexOf('function guncellemeFormuOku'));
  assert.ok(!form.includes('bolumEkleBtn') && !form.includes('data-ekle-paragraf'),
    'changelog formuna bölüm yapısı sızmış.');
  assert.match(form, /id="gTarih" type="date"/, 'tarih alanı yok ya da date tipinde değil.');
});
