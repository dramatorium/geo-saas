/**
 * Maketin DAR EKRAN düzeni: yapışkan kart yığınları, yatay kayan şeritler,
 * mobil alt çubuk.
 *
 * 2026-10-01 kullanıcı istekleri: "mobil uyumluluğu arşa çıkar", "bu kartlar
 * sticky note olsun", "burası da sticky olsun mobilde", "fiyatlar kısmı
 * sağdan sola kaydırılabilsin mobilde", "başla butonu beyaz", "ilk ölçüm
 * ücretsiz ve kart istenmezi kaldır", "burayı mobilde ortala".
 *
 * ⚠️⚠️ BU DOSYANIN VAR OLMA SEBEBİ: buradaki kuralların HEPSİ sessizce
 *    kırılıyor. `position: sticky` bir ızgara öğesinde hiçbir şey yapmaz
 *    (hata vermez, yığın düz listeye döner); negatif marj eşlik eden dolgu
 *    olmadan sayfayı yatay kaydırılır yapar; `flex-wrap: wrap` geri gelirse
 *    sekmeler dört satıra sarar. Hiçbiri derlemeyi durdurmaz.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

/** Bir dosyadaki `@media (max-width: <px>)` bloğunun gövdesini döndürür. */
function medya(dosya, px) {
  const s = oku(dosya);
  const bloklar = [];
  const re = new RegExp(`@media \\(max-width: ${px}px\\)\\s*\\{`, 'g');
  let m;
  while ((m = re.exec(s))) {
    let derinlik = 1;
    let i = m.index + m[0].length;
    const bas = i;
    while (i < s.length && derinlik > 0) {
      if (s[i] === '{') derinlik++;
      else if (s[i] === '}') derinlik--;
      i++;
    }
    bloklar.push(s.slice(bas, i - 1));
  }
  assert.ok(bloklar.length > 0, `${dosya} içinde max-width:${px} bloğu yok.`);
  return bloklar.join('\n');
}

/* ——— YAPIŞKAN KART YIĞINLARI ——— */

for (const [ad, dosya, kap, kart] of [
  ['bento', 'landing/src/styles/maket/bento.css', '.bento', '.bento-kart'],
  ['iş akışı', 'landing/src/styles/maket/is-akisi.css', '.is-akisi-kartlar', '.is-akisi-kart'],
]) {
  test(`⚠️⚠️ ${ad} yığını FLEX kapta, ızgarada değil`, () => {
    /* `position: sticky` bir ızgara öğesinde İŞE YARAMIYOR: yapışkan öğenin
       kapsayan bloğu ızgarada kendi hücresi oluyor, hücre de öğenin boyunda,
       yani yapışacak yer yok. Kural sessizce etkisiz kalır ve yığın düz
       listeye döner. Hiçbir yerde hata görünmez. */
    const blok = medya(dosya, 600);
    const kapKurali = blok.slice(blok.indexOf(`${kap} {`), blok.indexOf(`${kart} {`));
    assert.match(kapKurali, /display:\s*flex/,
      `${ad} kabı flex değil: yapışkan yığın sessizce düz listeye döner.`);
    assert.ok(!/grid-template-columns/.test(kapKurali),
      `${ad} kabı hâlâ ızgara: yapışkanlık etkisiz kalır.`);
  });

  test(`${ad} kartları ARTAN top ile yapışıyor`, () => {
    const blok = medya(dosya, 600);
    assert.match(blok, new RegExp(`${kart.replace('.', '\\.')}[^}]*position:\\s*sticky`),
      `${ad} kartları yapışkan değil.`);
    /* Hepsi aynı `top`ta olsaydı kartlar birbirini tam örtüp sıra
       kaybolurdu; her biri bir öncekinden aşağıda. */
    for (const n of [2, 3, 4]) {
      assert.match(blok, new RegExp(`nth-child\\(${n}\\)[^}]*--yapiskan-ust[^}]*\\+\\s*\\d+px`),
        `${ad} ${n}. kartının kendi top değeri yok: kartlar üst üste tam örtüşür.`);
    }
  });
}

test('`--yapiskan-ust` jetonu tanımlı', () => {
  /* Yığınların yapıştığı çizgi yapışkan menünün altı. Jeton kaybolursa
     `calc()` geçersiz olur ve kartlar menünün arkasına girer. */
  const taban = oku('landing/src/styles/maket/taban.css');
  assert.match(taban, /--yapiskan-ust:\s*\d+px/, '`--yapiskan-ust` tanımı yok.');
});

/* ——— YATAY KAYAN ŞERİTLER ——— */

test('⚠️⚠️ fiyat şeridi kabın PAYINDAN kaçıyor ve pay VAR', () => {
  /* Şerit `margin-inline` ile kabın dışına taşıyor; kap o payı kurmazsa
     şerit sayfayı 32px genişletir. ÖLÇÜLDÜ (390px): pay eklenmeden önce
     yatay taşma 16px, `.fkart` sol kenarı x=0. İkisi birlikte çalışıyor. */
  const blok = medya('landing/src/styles/maket/fiyat.css', 600);
  assert.match(blok, /\.fiyat-kartlar\s*\{[^}]*overflow-x:\s*auto/s,
    'fiyat kartları yatay kaymıyor.');
  assert.match(blok, /\.fiyat-kartlar\s*\{[^}]*margin-inline:\s*calc\(-1 \* var\(--kenar\)\)/s,
    'şerit kabın dışına taşmıyor: ilk/son kart ekran kenarına yapışır.');
  assert.match(blok, /\.fiyat-kartlar\s*\{[^}]*padding-inline:\s*var\(--kenar\)/s,
    'şeridin iç dolgusu yok: negatif marj yatay taşma üretir.');

  const blok900 = medya('landing/src/styles/maket/fiyat.css', 900);
  assert.match(blok900, /\.fiyat\s*\{\s*padding-inline:\s*var\(--kenar\)/,
    'bölümün kenar payı yok: negatif marj sayfayı 32px genişletir.');

  assert.match(blok, /\.fkart\s*\{[^}]*scroll-snap-align/s,
    'kartlar hizaya oturmuyor: kaydırma yarım kart bırakır.');
});

test('⚠️ panel turu sekmeleri SARMIYOR, tek satırda kayıyor', () => {
  /* ÖLÇÜLDÜ (390px): sarmalı hâlinde beyaz kapsül 342x192px, kontrol ettiği
     panel ise 287x136px. Sekme kutusu paneli hem örtüyor hem ondan büyüktü. */
  const blok = medya('landing/src/styles/maket/sahne.css', 900);
  const kural = blok.slice(blok.indexOf('.sahne-sekmeler {'), blok.indexOf('.sahne-sekmeler::'));
  assert.match(kural, /flex-wrap:\s*nowrap/, 'sekmeler hâlâ sarıyor.');
  assert.match(kural, /overflow-x:\s*auto/, 'sekme şeridi kaymıyor.');
  assert.ok(!/min-height:\s*192px/.test(kural),
    'dört satırlık yükseklik payı duruyor: şerit tek satır, pay yanlış.');
});

/* ——— KIYAS BAŞLIĞI ——— */

test('GEO/SEO kıyas başlığı dar ekranda ORTALI', () => {
  const blok = medya('landing/src/styles/maket/kiyas.css', 900);
  assert.match(blok, /\.kiyas-ust\s*\{[^}]*text-align:\s*center/s,
    'kıyas başlık bloğu dar ekranda sola yaslı: sayfanın öteki bölüm ' +
    'başlıkları ortalı, tek bu ayrıksı kalır.');
  /* Tablo ve kapanış paragrafı okunacak içerik, ortalanmamalı. */
  assert.ok(!/\.kiyas-kapanis\s*\{[^}]*text-align:\s*center/s.test(blok),
    'kapanış paragrafı ortalanmış: uzun metin satır başlarını kaybeder.');
});

/* ——— MOBİL ALT ÇUBUK ——— */

test('mobil alt çubuğun düğmesi BEYAZ', () => {
  const s = oku('landing/src/components/ui/MobilKabuk.tsx');
  const bag = s.slice(s.indexOf('href="/register"'));
  assert.match(bag, /bg-white/, 'alt çubuk düğmesi beyaz değil.');
  assert.ok(!/bg-mavi/.test(bag), 'düğme hâlâ mavi hap.');
  /* Beyaz hapta koyu metin şart: `text-white` kalırsa etiket görünmez. */
  assert.match(bag, /text-\[#17171a\]/, 'beyaz hapta koyu metin yok.');
});

test('alt çubuğun ikinci satırı KALDIRILMIŞ', () => {
  const s = oku('landing/src/components/ui/MobilKabuk.tsx');
  const kod = s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  assert.ok(!/İlk ölçüm ücretsiz/.test(kod),
    'alt çubukta "İlk ölçüm ücretsiz · kart istenmez" satırı geri gelmiş.');
  assert.ok(!/2 dakikada/.test(kod),
    '"2 dakikada" iddiası geri gelmiş: ölçümle çelişiyor (p95 ~34 dk).');
});
