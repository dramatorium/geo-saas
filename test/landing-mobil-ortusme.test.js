/* ═══════════ LANDING: MOBİLDE ÖRTÜŞME VE TAŞMA ═══════════
 *
 * 2026-10-05 kullanıcı bildirimi: "mobildeki bu sorunları gider ... her telefon
 * için uyumlu olmalı". Dört kusur ölçüldü (başsız Chrome, gerçek telefon
 * öykünmesi; 320/360/375/390/402/430/768/1280):
 *
 *   1. AÇILAN MENÜ SAYDAM GÖRÜNÜYORDU. Sayfa kaydırılınca devreye giren
 *      `.ustmenu-sarmal.yapisik .ustmenu { height: 48px }` (0-3-0) dar ekran
 *      kuralı `.ustmenu { height: auto }` (0-1-0) üzerinde SIRAYA BAKILMADAN
 *      kazanıyordu. Kapsül 48px'te kilitleniyor, menü satırları kapsülün
 *      BOYALI ALANININ DIŞINA taşıp sayfanın üstünde zeminsiz duruyordu.
 *   2. BÖLÜM BAŞLIĞI GRADYANIN ALTINDA KALIYORDU. `.hero-zemin`
 *      konumlandırılmış (`absolute; z-index:0`) ve sabit 396px; `.sahne-alt-kap`
 *      konumsuz olduğu için boyama sırası gereği gradyan METNİN ÜSTÜNE
 *      geliyordu. Masaüstünde panel uzun olduğu için başlık 396'nın altında
 *      kalıyor, telefonda panelin zoom'u düşünce bandın İÇİNE giriyordu.
 *   3. FOOTER'DAKİ DEV "OKAMI" KIRPILIYORDU: metin kabından %3,7 taşıyordu ve
 *      oran SEKİZ GENİŞLİKTE DE aynıydı, yani kusur mobile özgü değildi.
 *   4. TURUNCU BÖLÜMÜN SON PARAGRAFI CÜMLE ORTASINDA KESİLİYORDU: bir sonraki
 *      bölüm (`.ustkat`) yapışık sahnenin üstüne kayarken metnin altını
 *      yiyordu. Telefonda aynı metin daha çok satıra sarıyor ve blok tam
 *      bindirme bölgesine düşüyor.
 *
 * ⚠️ BU NÖBETÇİ TARAYICIDA ÖLÇMÜYOR, kuralın yerinde durduğunu kolluyor.
 *    Ölçümün kendisi başsız Chrome + iPhone simülatörüyle yapıldı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (y) => readFileSync(path.join(KOK, y), 'utf8');
const TABAN = oku('landing/src/styles/maket/taban.css');
const FOOTER = oku('landing/src/styles/maket/footer.css');
const SOZ = oku('landing/src/styles/maket/soz.css');

test('⚠️⚠️ AÇILAN MENÜ: yapışık haldeki sabit yükseklik EZİLİYOR', () => {
  /* Kural olmadan menü 48px'lik kapsülde kilitli kalıyor ve satırlar
     zeminsiz kalıyor. Seçici `.yapisik`i de taşımak ZORUNDA: tek sınıflı
     bir kural (0-2-0) o 0-3-0'lık kuralı yenemez. */
  assert.match(TABAN, /\.ustmenu-sarmal\.yapisik\.menu-acik \.ustmenu\s*\{[^}]*height:\s*auto/,
    'yapışık + açık menü yüksekliği serbest bırakılmamış: satırlar kapsülün dışına taşar');
  assert.match(TABAN, /\.ustmenu-sarmal\.menu-acik \.ustmenu/,
    'yapışık olmayan açık menü için kural yok');
  /* Açık menünün zemini OPAK olmak zorunda; saydam kalırsa arkasından sayfa
     okunuyor (dosyanın kendi notu da bunu söylüyor). */
  const acik = TABAN.match(/\.menu-acik \.ustmenu \{([^}]*)\}/);
  assert.ok(acik, 'açık menü bloğu yok');
  assert.match(acik[1], /background:\s*var\(--kat\)/, 'açık menünün zemini kaldırılmış');
});

test('⚠️⚠️ BÖLÜM BAŞLIĞI hero gradyanının ÜSTÜNDE', () => {
  /* `.hero-zemin` konumlandırılmış ve z-index:0; konumsuz bir kardeşin METNİ
     onun altında kalır. Kardeşi `.hero-panel` aynı sebeple zaten
     `position:relative; z-index:1` taşıyor. */
  assert.match(TABAN, /\.sahne-alt-kap \{[^}]*position:\s*relative/,
    'bölüm başlığı bloğu konumlandırılmamış: hero gradyanı metnin üstüne boyanır');
  assert.match(TABAN, /\.sahne-alt-kap \{[^}]*z-index:\s*1/, 'z-index verilmemiş');
  /* ⚠️ Ters çözüm YASAK: `.hero-zemin`e negatif z-index vermek onu kartın
     kendi zemininin de altına düşürür ve renkli yüzey tamamen kaybolur. */
  const zemin = TABAN.match(/\.hero-zemin \{([^}]*)\}/);
  assert.ok(zemin, 'hero zemini bulunamadı');
  assert.ok(!/z-index:\s*-/.test(zemin[1]), 'hero zeminine negatif z-index verilmiş: renkli yüzey kaybolur');
});

test('⚠️⚠️ FOOTER DEV YAZISI kabına SIĞIYOR', () => {
  /* Ölçüldü: 30.82cqw metni kabından %3,7 taşırıyordu ve oran sekiz
     genişlikte de aynıydı (1.035-1.038). 30.82/1.037 = 29.72; 29.6 seçildi,
     altında ~%0,4 nefes payı var. */
  const m = FOOTER.match(/\.kunye-dev \{[\s\S]*?font-size:\s*([\d.]+)cqw/);
  assert.ok(m, 'dev yazının punto kuralı bulunamadı');
  const deger = Number(m[1]);
  assert.ok(deger <= 29.8, `dev yazı puntosu ${deger}cqw: kabından taşar (üst sınır 29.8)`);
  assert.ok(deger >= 28, `dev yazı puntosu ${deger}cqw: gereksiz küçülmüş`);
});

test('⚠️⚠️ TELEFONDA BİNDİRME YOK ve PİST AYNI KADAR KISA', () => {
  /* ⚠️ ÜÇÜ BİRLİKTE DEĞİŞİR (dosyaların kendi kuralı): pist, yapışık sahne,
     örtü. Yalnız örtüyü kaldırmak turuncu bölümün sonuna boş bir ekran
     bırakır; yalnız pisti kısaltmak kesilmeyi sürdürür. */
  const mobil = TABAN.slice(TABAN.indexOf('.ustkat {'));
  assert.match(mobil, /@media \(max-width: 900px\) \{\s*\.ustkat \{ margin-top: 0; \}/,
    'telefonda bindirme kaldırılmamış: son paragraf cümle ortasında kesilir');
  /* Pist, kaldırılan 100svh kadar kısalmış olmalı (320 -> 220, 260 -> 160). */
  assert.match(SOZ, /@media \(max-width: 900px\) \{\s*\.soz \{ height: 220vh/,
    '900px altında pist kısaltılmamış');
  assert.match(SOZ, /\.soz \{ height: 160vh/, '600px altında pist kısaltılmamış');
  /* Geniş ekranda bindirme DURUYOR: orada kesilme ölçülmedi. */
  assert.match(TABAN, /\.ustkat \{[\s\S]*?margin-top: -100svh;/,
    'geniş ekrandaki bindirme de kaldırılmış: geçiş tamamen kayboldu');
});
