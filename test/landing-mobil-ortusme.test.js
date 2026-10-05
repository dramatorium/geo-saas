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

test('⚠️⚠️ AÇILAN MENÜ TAM EKRAN (yapışık haldeki sabit yükseklik EZİLİYOR)', () => {
  /* ⚠️ İDDİA 2026-10-05'TE GÜNCELLENDİ: menü kapsülün büyümüş hâli olmaktan
     çıkıp TAM EKRAN oldu (kullanıcı kararı). Eski kusur da bu değişiklikle
     kökten kapandı: yükseklik artık içeriğe değil EKRANA bağlı, yani
     `yapisik` haldeki `height: 48px` kuralının ezilip ezilmediği sorusu
     ortadan kalkmıyor ama cevabı sabit.
     ⚠️ Seçici `.yapisik`i de taşımak ZORUNDA: tek sınıflı bir kural (0-2-0)
        o 0-3-0'lık kuralı yenemez. */
  const blok = TABAN.match(/\.ustmenu-sarmal\.yapisik\.menu-acik \.ustmenu \{([\s\S]*?)\}/);
  assert.ok(blok, 'yapışık + açık menü kuralı yok: kapsül 48px\'te kilitli kalır');
  assert.match(blok[1], /position:\s*fixed/, 'açık menü tam ekran değil');
  assert.match(blok[1], /inset:\s*0/, 'açık menü ekranı kaplamıyor');
  assert.match(blok[1], /height:\s*100svh/, 'yükseklik `svh` ile verilmemiş (iOS adres çubuğu)');
  /* ⚠️ `dvh` YASAK: adres çubuğu kaydırırken büyüyüp küçülüyor ve menü her
     dokunuşta zıplardı (aynı gerekçe `soz.css` pist tanımında). */
  assert.ok(!/height:\s*100dvh/.test(blok[1]), '`dvh` kullanılmış: menü kaydırırken zıplar');
  /* Açık menünün zemini OPAK olmak zorunda; saydam kalırsa arkasından sayfa
     okunuyor. Tam ekranda sayfa rengi (`--zemin`) kullanılıyor. */
  assert.match(blok[1], /background:\s*var\(--zemin\)/, 'açık menünün zemini kaldırılmış');

  /* ⚠️ SARMALIN KENDİ Z'Sİ DE YÜKSELMELİ: menü sarmalın içinde ve sarmal
     `z-index: 50`; sayfanın yapışkan alt çağrı çubuğu da z-50 ve DOM'da
     SONRA geldiği için eşitlikte o kazanıyordu. */
  assert.match(TABAN, /\.ustmenu-sarmal\.menu-acik \{ z-index: 90; \}/,
    'sarmalın z-index\'i yükseltilmemiş: alt çağrı çubuğu menünün üstünde kalır');
  assert.match(TABAN, /html\.menu-acik-govde \.mobil-alt-cta \{ display: none; \}/,
    'menü açıkken alt çağrı çubuğu gizlenmiyor: iki ayrı "Ücretsiz başla" üst üste biner');
});

test('⚠️⚠️ MENÜ AÇIKKEN GÖVDE KAYDIRMASI KİLİTLİ ve KONUM GERİ VERİLİYOR', () => {
  /* Menü tam ekran olduğu için arkadaki sayfanın kayması GÖRÜNMÜYOR;
     kullanıcı menüyü kapatınca kendini bambaşka bir yerde buluyor.
     ⚠️ iOS'ta `overflow:hidden` tek başına yetmiyor: `position:fixed` +
        kaydırma konumunu saklayıp geri vermek gerekiyor. */
  const js = readFileSync(path.join(KOK, 'landing/public/maket/menu.js'), 'utf8');
  assert.match(js, /document\.body\.style\.position = 'fixed'/, 'gövde kaydırması kilitlenmiyor');
  assert.match(js, /window\.scrollTo\(0, kaydirma\)/, 'kapanışta kaydırma konumu geri verilmiyor');
  assert.match(js, /classList\.toggle\('menu-acik-govde', acik\)/,
    'belge köküne sınıf yazılmıyor: alt çağrı çubuğu gizlenemez');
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
