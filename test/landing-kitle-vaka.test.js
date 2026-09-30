/**
 * Landing: "Kimlerle çalışıyoruz" ve "Başarı hikayeleri" bölümleri.
 *
 * Kullanıcı isteği (09-30 içerik planı): iki bölüm de ana sayfada h2 olarak
 * bulunacak. Maket tasarımına geçerken ikisi de sayfadan düşmüştü.
 *
 * ⚠️ Bu dosya DÖRT sessiz kırılmayı kolluyor:
 *    1. Vaka sayıları bileşene elle yazılırsa vaka sayfasıyla ayrışır ve
 *       "doğrulanmış sayı" iddiası çürür. Hata vermez, sadece eskir.
 *    2. `VAKALAR` istemci bileşeninden çağrılırsa vakanın tüm gövdesi her
 *       ziyaretçinin paketine girer. Derleme başarılı olur, kimse görmez.
 *    3. Üç kitle metni yeniden kopyalanırsa 08-28'de bir kez yaşanan
 *       ayrışma tekrarlanır (`Audiences.tsx` hâlâ eski başlıklarda).
 *    4. Kitle bölümünün ortak zemin çizgisi, ızgara boşluğu sıfır olduğu
 *       için tek parça. Boşluk verilirse çizgi üçe bölünür ve bölümün tek
 *       savı (ölçek karşılaştırması) sessizce kaybolur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
/** Yorumları ayıklar: kurallar KOD hakkında, yorum metni hakkında değil. */
const kodu = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

/* ——— İKİSİ DE SAYFADA ——— */

test('iki bölüm de ana sayfada duruyor', () => {
  const y = kodu(oku('landing/src/components/landing/YeniLanding.tsx'));
  assert.match(y, /<MaketKitle \/>/, '"Kimlerle çalışıyoruz" bölümü sayfadan düşmüş.');
  assert.match(y, /\{vakaBolumu\}/, 'başarı hikayeleri yuvası sayfadan düşmüş.');

  const p = kodu(oku('landing/src/app/page.tsx'));
  assert.match(p, /vakaBolumu=\{<MaketVaka \/>\}/,
    'başarı hikayeleri bölümü sayfaya verilmiyor: yuva boş kalır ve hata vermez.');
});

test('bölüm çapaları duruyor', () => {
  /* Menüdeki "Başarı hikayeleri" bağlantısı `#basari-hikayeleri`ye gidiyor;
     çapa kaybolursa bağlantı sessizce sayfanın başında kalıyor. */
  const k = oku('landing/src/components/landing/MaketKitle.tsx');
  const v = oku('landing/src/components/landing/MaketVaka.tsx');
  assert.match(k, /id="kimler"/);
  assert.match(v, /id="basari-hikayeleri"/);

  const nav = oku('landing/src/components/landing/MaketNav.tsx');
  assert.match(nav, /basari-hikayeleri/, 'menüdeki başarı hikayeleri bağlantısı gitmiş.');
});

/* ——— VAKA: SAYI TEK KAYNAKTAN ——— */

test('vaka bölümü sayıları KOPYALAMIYOR', () => {
  const v = kodu(oku('landing/src/components/landing/MaketVaka.tsx'));
  assert.match(v, /import \{ VAKALAR \}/, 'vaka verisi tek kaynaktan okunmuyor.');
  /* JSX metin düğümlerinde rakam aramak yerine vakadaki gerçek değerleri
     arıyoruz: biri bileşene yazılmışsa kopyalanmış demektir. */
  for (const deger of ['154', '4.350', '118', 'Lagant']) {
    assert.ok(!v.includes(`>${deger}`) && !v.includes(`"${deger}"`),
      `vaka değeri bileşene elle yazılmış: ${deger}`);
  }
});

test('kart ORTAK bileşenden geliyor', () => {
  /* ⚠️ Kartın kendisi `VakaKart`ta: ana sayfa ile `/basari-hikayeleri`
     listesi iki ayrı kart yazdığı sürece ayrışmışlardı (liste İKİ metrik
     gösteriyordu ve `kaynak` satırı yoktu). Kartın içeriğine dair kurallar
     `alt-sayfa-dili.test.js`te. */
  const v = kodu(oku('landing/src/components/landing/MaketVaka.tsx'));
  assert.match(v, /<VakaKart /, 'ana sayfa ortak kartı kullanmıyor.');
  assert.ok(!/m\.deger|m\.kaynak/.test(v), 'kart burada yeniden yazılmış.');
});

test('vaka verisi İSTEMCİ paketine girmiyor', () => {
  const v = oku('landing/src/components/landing/MaketVaka.tsx');
  assert.ok(!/^"use client"/m.test(v),
    'MaketVaka istemci bileşeni olmuş: vakanın tüm gövdesi pakete girer.');
  const y = kodu(oku('landing/src/components/landing/YeniLanding.tsx'));
  assert.ok(!/VAKALAR|vakalar["']/.test(y),
    'istemci bileşeni vaka verisini doğrudan okuyor: tüm gövde pakete girer.');
});

test('tek vaka varken ızgaraya geçmiyor', () => {
  /* Tek elemanlı bir ızgara "diğerleri nerede" sorusunu doğuruyor. */
  const v = kodu(oku('landing/src/components/landing/MaketVaka.tsx'));
  assert.match(v, /vakalar\.length > 1/, 'düzen vaka sayısına bakmıyor.');
});

/* ——— KİTLE: TEK KAYNAK VE ORTAK ZEMİN ——— */

test('üç kitle metni TEK KAYNAKTA', () => {
  const lib = oku('landing/src/lib/kitleler.ts');
  assert.match(lib, /Startup ve kuruluş aşamasındaki ekipler/);
  assert.match(lib, /KOBİ'ler/);
  assert.match(lib, /Büyük ve kurumsal şirketler/);

  for (const dosya of [
    'landing/src/components/landing/MaketKitle.tsx',
    'landing/src/components/sections/Buyume.tsx',
  ]) {
    const s = kodu(oku(dosya));
    assert.match(s, /KITLELER/, `${dosya} tek kaynağı okumuyor.`);
    assert.ok(!s.includes('Startup ve kuruluş aşamasındaki ekipler'),
      `${dosya} kitle metnini yeniden kopyalamış.`);
  }
});

test('ölçek ve dip bilgisi kayıp değil', () => {
  /* Bu iki sayı bölümün savını taşıyor: dükkân gökdelenin yarısı kadar ve
     üçü aynı çizgiye oturuyor. Kaybolurlarsa geriye üç kil bina kalır. */
  const lib = oku('landing/src/lib/kitleler.ts');
  const olcekler = [...lib.matchAll(/olcek:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(olcekler, [0.52, 0.74, 1], 'ölçekler değişmiş.');
  const dipler = [...lib.matchAll(/dip:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  assert.equal(dipler.length, 3, 'dip ölçüsü eksik.');
  assert.ok(dipler.every((d) => d > 0.5 && d < 1), 'dip ölçüsü aralık dışı.');

  const k = kodu(oku('landing/src/components/landing/MaketKitle.tsx'));
  assert.match(k, /"--olcek": k\.olcek/, 'ölçek CSS`e geçmiyor.');
  assert.match(k, /"--dip": k\.dip/, 'dip CSS`e geçmiyor.');
});

test('ortak zemin çizgisi TEK PARÇA kalıyor', () => {
  const css = oku('landing/src/styles/maket/kitle.css');
  const izgara = css.slice(css.indexOf('.kitle-izgara {'), css.indexOf('.kitle-oge {'));
  assert.match(izgara, /gap:\s*0/,
    'ızgaraya boşluk verilmiş: zemin çizgisi üçe bölünür ve karşılaştırma kaybolur.');
  const kare = css.slice(css.indexOf('.kitle-kare {'), css.indexOf('.kitle-kare img'));
  assert.match(kare, /border-bottom:\s*1px solid/, 'zemin çizgisi kaldırılmış.');
});
