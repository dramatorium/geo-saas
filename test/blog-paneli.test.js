/**
 * Blog paneli: yetki sınırı, doğrulama ve derleme güvenliği.
 *
 * 08-15 kullanıcı isteği: "blog için ayrı panel sistemi, o panelde blog yazılıp
 * paylaşılabilir olsun; navbarda gözükmesin, sadece blog kısmında giriş olacak".
 *
 * ⚠️ Bu dosya ÜÇ farklı kırılma sınıfını kolluyor ve üçü de sessiz:
 *    1. Taslak yazının genel uçtan sızması (yayımlanmamış metin siteye düşer)
 *    2. Derleme anında API'ye bağlanma (deploy komple durur, 08-08'de yaşandı)
 *    3. Rotanın üç yerden birinde eksik kalması (panel bomboş görünür)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

/* ——— YETKİ ——— */

test('panel uçları ADMIN kapısının arkasında', () => {
  const rota = oku('routes/blog.js');
  const panelBlok = rota.slice(rota.indexOf('const panel = Router()'), rota.indexOf("router.use('/panel'"));
  assert.match(panelBlok, /panel\.use\(authenticate\)/, 'panel kimlik doğrulaması istemiyor.');
  assert.match(panelBlok, /panel\.use\(checkRole\(\['ADMIN'\]\)\)/,
    'panel ADMIN rolü istemiyor: yazı yazmak herkese açık olur.');
});

test('panel rotası :dilim parametresinden ÖNCE tanımlı', () => {
  /* Sonra tanımlanırsa Express `/api/blog/panel` isteğini `dilim = "panel"`
     diye eşler ve panel ucu 404 döner. Sessiz ve kafa karıştırıcı. */
  const rota = oku('routes/blog.js');
  assert.ok(rota.indexOf("router.use('/panel'") < rota.indexOf("router.get('/:dilim'"),
    'panel yolu :dilim parametresinden sonra tanımlanmış; panel 404 verir.');
});

test('genel uçlar YALNIZ yayında olanları döndürüyor', () => {
  const kontrol = oku('controllers/blogController.js');
  const genelListe = kontrol.slice(kontrol.indexOf('export async function genelListe'), kontrol.indexOf('export async function genelGetir'));
  const genelGetir = kontrol.slice(kontrol.indexOf('export async function genelGetir'));
  assert.match(genelListe, /durum: 'YAYINDA'/, 'genel liste taslakları da döndürüyor.');
  assert.match(genelGetir, /durum: 'YAYINDA'/, 'genel yazı ucu taslakları da döndürüyor.');
});

/* ——— DOĞRULAMA ——— */

test('adres (dilim) deseni zorlanıyor', () => {
  const kontrol = oku('controllers/blogController.js');
  assert.match(kontrol, /const DILIM_DESENI = \/\^\[a-z0-9\]/,
    'dilim deseni yok: büyük harf ya da boşluk içeren adres URL kırar.');
  assert.match(kontrol, /DILIM_DESENI\.test\(dilim\)/, 'desen hiç uygulanmıyor.');
});

test('özet 160 karakterle sınırlı', () => {
  /* Özet hem liste kartında hem meta açıklamasında kullanılıyor; aşarsa arama
     sonucunda cümle yarım görünür. */
  const kontrol = oku('controllers/blogController.js');
  assert.match(kontrol, /ozet: metin\(body\?\.ozet, 'Özet', \{ tavan: 160 \}\)/,
    'özet uzunluk sınırı kalkmış.');
});

test('boş bölümle yayınlanamıyor', () => {
  const kontrol = oku('controllers/blogController.js');
  const yayinla = kontrol.slice(kontrol.indexOf('export async function yayinla'), kontrol.indexOf('export async function yayindanKaldir'));
  assert.match(yayinla, /Bölümü olmayan yazı yayınlanamaz/,
    'gövdesi olmayan yazı yayınlanabiliyor: sitede boş sayfa çıkar.');
});

test('yayın tarihi ikinci yayında DEĞİŞMİYOR', () => {
  /* Değişseydi eski bir yazıyı düzeltmek onu listenin başına fırlatır ve
     okura "yeni yazı" gibi görünürdü. */
  const kontrol = oku('controllers/blogController.js');
  assert.match(kontrol, /yayinTarihi: mevcut\.yayinTarihi \|\| new Date\(\)/,
    'yayın tarihi her yayında yeniden yazılıyor.');
});

/* ——— DERLEME GÜVENLİĞİ ——— */

test('blog sayfaları derleme anında API çağırmıyor', () => {
  /* ⚠️⚠️ EN KRİTİK NÖBETÇİ. Landing kendi imajında derleniyor ve o aşamada
     `api:3000` YOK. `generateStaticParams` veri çekerse `next build`
     ECONNREFUSED ile kırılır ve DEPLOY KOMPLE DURUR. */
  const sayfa = oku('landing/src/app/blog/[dilim]/page.tsx');
  const blok = sayfa.slice(sayfa.indexOf('export function generateStaticParams'), sayfa.indexOf('export const revalidate'));
  assert.match(blok, /return \[\];/,
    'generateStaticParams veri çekiyor: landing derlemesi API olmadan kırılır.');
  assert.ok(!/await|fetch|blogListesi/.test(blok),
    'generateStaticParams içinde ağ çağrısı var: derleme API olmadan kırılır.');
});

test('veri katmanı hata yutuyor, throw etmiyor', () => {
  /* ⚠️ KURAL 08-20'DE İNCELDİ. Eskiden "hata yutuluyor mu" diye `return null`
     aranıyordu; artık katman ÜÇ sonuç döndürüyor (`ok` / `yok` / `hata`) ve
     yine hiç fırlatmıyor. İddia da o yüzden `catch` bloğunun FIRLATMAMASINA
     bakıyor, döndürdüğü şeklin adına değil.
     Gerekçe: "gelmedi" ile "yok" aynı şeye indirgenince, okunamayan bir liste
     "yazı yok" iddiasına, ulaşılamayan bir yazı da 404'e dönüşüyordu ve Next
     ikisini de önbelleğe alıyordu (canlıda ölçüldü, `test/blog-veri-
     dayanikliligi.test.js`). */
  const veri = oku('landing/src/lib/blogVerisi.ts');
  const yakala = veri.slice(veri.indexOf('} catch {'), veri.indexOf('} catch {') + 120);
  assert.ok(!/throw/.test(yakala),
    'fetch hatası fırlatılıyor: API kısa süre düşünce blog sayfası 500 verir.');
  assert.match(yakala, /return \{ durum: "hata" \}/, 'hata durumu bildirilmiyor');
  assert.match(veri, /export const revalidate|next: \{ revalidate/,
    'ISR yok: her ziyaret veritabanına düşer.');
});

/* ——— ROTA ÜÇ YERDE ——— */

test('/yazipaneli hem Express hem Next listesinde', () => {
  /* Yalnız biri eklenirse istek diğer tarafa düşer ve panel 404 olur. Aynı
     tuzak `/tesekkur` ve `/kurulum`da da yaşandı. */
  const sunucu = oku('server.js');
  const nextConfig = oku('landing/next.config.ts');
  assert.match(sunucu, /app\.get\('\/yazipaneli'/, "server.js '/yazipaneli' rotasını açmıyor.");
  assert.ok(nextConfig.includes('"/yazipaneli"'), 'next.config EXPRESS_YOLLARI içinde /yazipaneli yok.');
  assert.ok(nextConfig.includes('"/yazipaneli.js"'),
    'next.config içinde /yazipaneli.js yok: sayfa açılır ama betik 404 alır ve panel bomboş görünür.');
});

test('panel arama motorlarına kapalı', () => {
  const robots = oku('public/robots.txt');
  assert.ok(robots.includes('Disallow: /yazipaneli'), 'robots.txt paneli disallow etmiyor.');
  const html = oku('public/yazipaneli.html');
  assert.match(html, /name="robots" content="noindex, nofollow"/, 'panel sayfasında noindex yok.');
});

test('panel girişi navbarda DEĞİL, yalnız yazı sayfalarında', () => {
  /* 08-16: iki ayrı panel var, giriş de iki yazı sayfasında duruyor.
     Sayfalardan biri unutulursa o panele ulaşacak görünür yol kalmıyor. */
  const nav = oku('landing/src/components/sections/Nav.tsx');
  assert.ok(!nav.includes('yazipaneli'), 'panel bağlantısı navbara girmiş (kullanıcı kararına aykırı).');
  const footer = oku('landing/src/components/sections/Footer.tsx');
  assert.ok(!footer.includes('yazipaneli'), 'panel bağlantısı footer\'a girmiş.');
  for (const [ad, yol] of [['blog', 'landing/src/app/blog/page.tsx'], ['güncellemeler', 'landing/src/app/degisiklikler/page.tsx']]) {
    const sayfa = oku(yol);
      /* ⚠️ ÖNCE `sagUst={<YaziPaneliGirisi ` aranıyordu; o, ESKİ `YaziSayfasi`
         kabuğunun prop adıydı. Blog sayfası 2026-09-30'da o kabuktan çıktı ve
         test, koruduğu ŞEY (görünür panel girişi) dururken sırf prop adı
         değişti diye kırıldı. Kural artık bileşenin KULLANILDIĞINI arıyor;
         nerede durduğu tasarım kararı. */
      assert.match(sayfa, /<YaziPaneliGirisi\s/, `${ad} sayfasında panel girişi yok.`);
    assert.match(sayfa, /import \{ YaziPaneliGirisi \}/, `${ad} sayfası bileşeni içe aktarmıyor.`);
  }
});

test('⚠️ HER SAYFA KENDİ PANELİNE gidiyor, çapraz bağlanmıyor', () => {
  /* 08-16 kullanıcı kararı: "güncellemeler paneli blog panelinden ayrı olmalı,
     birbirleri ile karışmamalılar". Çapraz bağlanırsa kullanıcı changelog
     yazmaya giderken blog paneline düşer; sessiz ve kafa karıştırıcı. */
  const blog = oku('landing/src/app/blog/page.tsx');
  const gunc = oku('landing/src/app/degisiklikler/page.tsx');
  assert.match(blog, /hedef="\/yazipaneli"/, 'blog sayfası blog paneline bağlanmıyor.');
  assert.ok(!blog.includes('/guncellemepaneli'), 'blog sayfası güncelleme paneline bağlanmış.');
  assert.match(gunc, /hedef="\/guncellemepaneli"/, 'güncellemeler sayfası kendi paneline bağlanmıyor.');
  assert.ok(!gunc.includes('"/yazipaneli"'), 'güncellemeler sayfası blog paneline bağlanmış.');

  /* Bileşen varsayılan hedef VERMEMELİ: varsayılan olsaydı yeni bir sayfa
     eklenirken sessizce yanlış panele bağlanırdı. */
  const bilesen = oku('landing/src/components/ui/YaziPaneliGirisi.tsx');
  assert.match(bilesen, /\{ hedef, etiket \}: \{ hedef: string; etiket: string \}/,
    'hedef zorunlu alan değil; varsayılan hedef sessiz yanlış bağlantı üretir.');
  assert.ok(!/hedef = ["']/.test(bilesen), 'hedef için varsayılan değer konmuş.');
});

/* ——— TAŞIMA ——— */

test('tohum dosyası mevcut beş yazıyı taşıyor', () => {
  const tohum = JSON.parse(oku('scripts/blog-tohum.json'));
  assert.equal(tohum.length, 5, 'tohumdaki yazı sayısı değişmiş.');
  for (const y of tohum) {
    assert.ok(y.dilim && y.baslik && y.ozet, `${y.dilim}: zorunlu alan eksik.`);
    assert.ok(Array.isArray(y.bolumler) && y.bolumler.length > 0, `${y.dilim}: bölüm yok.`);
  }
});

test('taşıma betiği tekrar çalıştırılabilir (üzerine yazmıyor)', () => {
  const betik = oku('scripts/blog-yazilarini-tasi.mjs');
  assert.match(betik, /atlandı \(zaten var\)/,
    'taşıma mevcut kaydı eziyor: ikinci kez koşturmak panelden yapılan düzenlemeleri siler.');
  assert.match(betik, /durum: 'YAYINDA'/,
    'taşınan yazılar taslak giriyor: taşıma anında blog boşalır.');
  assert.match(betik, /yayinTarihi: new Date\(y\.tarih\)/,
    'taşıma tarihi korumuyor: beş eski yazı da bugün yayınlanmış görünür.');
});
