/* ═══════════ LANDING: AĞIR İŞİN KAPILARI ═══════════
 *
 * 2026-10-03 kullanıcı bildirimi: "landing page bazı cihazlarda donmalara
 * sebep oluyormuş". Ölçüldü, üç kaynak çıktı ve üçü de ana iş parçacığında:
 *
 *   1. ASCII kurt (`hero-ascii-kurt.js`): kare başına 3.650 nokta × ~20
 *      aritmetik işlem + 4.320 hücrelik metin üretimi + `textContent` ile tam
 *      metin değişimi (layout + paint). 60 fps'de saniyede ~4,4 milyon işlem.
 *   2. `soz.js` çıkış animasyonu: her kaydırma karesinde `filter: blur()`
 *      yarıçapı değişiyor, tarayıcı tam ekran bir katmanı baştan
 *      rasterleştiriyor.
 *   3. Söz bölümü videosu: `autoPlay` ile başlıyor ve EKRANDAN ÇIKINCA DA
 *      oynamaya devam ediyordu; kardeş video (`hero-bulut-video`) bu kapıyı
 *      en baştan taşıyordu, bu dosyada eksikti.
 *
 * ⚠️⚠️ BU NÖBETÇİ PERFORMANSI ÖLÇMÜYOR, KAPILARIN DURDUĞUNU ölçüyor. Gerçek
 *    ölçüm tarayıcı ister (ve bu depoda `page.mouse.wheel` sahte jank ürettiği
 *    için kaydırma ölçümü ayrıca zor). Burada kolladığımız şey: biri kapıyı
 *    kaldırırsa sessiz kalmasın.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, 'landing/public/maket', p), 'utf8');
const SOZ = oku('soz.js');
const SAYFA = oku('sayfa.js');
const YENI_LANDING = readFileSync(
  path.join(KOK, 'landing/src/components/landing/YeniLanding.tsx'),
  'utf8',
);
const SAYFA_TSX = readFileSync(path.join(KOK, 'landing/src/app/page.tsx'), 'utf8');

/* ───── ASCII kurt: ARTIK YOK ───── */

test('⚠️⚠️ ASCII KURT GERİ GELMİYOR (en ağır ana-iş-parçacığı kalemiydi)', () => {
  /* ⚠️⚠️ 2026-10-11'de kullanıcı isteğiyle KALDIRILDI ("kurt 3d kafa
     olmasın"). Buradaki dört iddia onun kare bütçesini, zayıf cihaz kapısını
     ve string birleştirmesini kolluyordu; kaynak gidince konuları kalmadı.
     Yerine KALDIRILMIŞ OLMASI kilitleniyor: geri koyan biri o kapıları
     yeniden yazmak zorunda kalsın, kazara geçmesin.
     ⚠️ Ölçülmüştü: kare başına 3.650 nokta × ~20 işlem + 4.320 hücrelik
        metin üretimi, 60 fps'de saniyede ~4,4 milyon işlem. */
  assert.ok(
    !existsSync(path.join(KOK, 'landing/public/maket/hero-ascii-kurt.js')),
    'hero-ascii-kurt.js geri gelmiş: kare bütçesi ve zayıf cihaz kapısı da yeniden yazılmalı',
  );
  assert.ok(!/hero-ascii-kurt/.test(SAYFA_TSX), 'sayfa betiiği hala yüklüyor');
  assert.ok(
    !/id="hero-ascii-kurt"/.test(YENI_LANDING),
    'hero markup\'ında ASCII kurt kabı geri gelmiş',
  );
});

test('⚠️ HERO SİS VİDEOSU DA YOK (otomatik oynayan üçüncü video)', () => {
  /* Aynı turda kaldırıldı ("arkaplanda sis falan olmasın"). Otomatik oynayan
     her video bu dosyanın konusu; geri gelirse görünürlük kapısı da şart. */
  assert.ok(
    !/hero-bulut-video/.test(YENI_LANDING),
    'hero sis videosu geri gelmiş: görünürlük ve sekme kapıları yeniden kurulmalı',
  );
});


test('⚠️⚠️ kaydırmada BULANIKLIK zayıf cihazda kapalı', () => {
  const m = SOZ.match(/style\.filter\s*=\s*([^;]+);/);
  assert.ok(m, 'filter ataması bulunamadı');
  assert.match(m[1], /zayifCihaz/,
    'blur her cihazda açık: her kaydırma karesinde tam ekran katman yeniden rasterleşir');
});

test('⚠️ ÇIKIŞ OPAKLIĞI her cihazda AÇIK (kapanan yalnız süsleme)', () => {
  /* Opaklık kapanırsa sahne çıkarken kaybolmaz ve bir sonraki bölümün üstüne
     biner; kapatılan şey yalnız bulanıklık olmalı. */
  const m = SOZ.match(/ic\.style\.opacity\s*=\s*([^;]+);/);
  assert.ok(m, 'opaklık ataması yok');
  assert.ok(!/zayifCihaz/.test(m[1]), 'opaklık da kapatılmış: sahne çıkışta kaybolmaz');
});

test('⚠️ zayıf cihaz ölçütü TANIMLI duruyor', () => {
  /* ⚠️ Önce İKİ dosya karşılaştırılıyordu (`hero-ascii-kurt.js` ile `soz.js`);
     kurt 10-11'de kaldırılınca karşılaştıracak ikinci dosya kalmadı. Ölçütün
     KENDİSİ hâlâ kilitli: silinirse zayıf cihaz kapısı sessizce açılır.
     ⚠️ İkinci bir dosya bu ölçütü kullanmaya başlarsa karşılaştırmayı geri koy. */
  assert.match(SOZ, /cekirdek <= \d+/, 'zayıf cihaz çekirdek eşiği kalkmış');
  assert.match(SOZ, /bellek <= \d+/, 'zayıf cihaz bellek eşiği kalkmış');
});

/* ───────── videolar ───────── */

test('⚠️⚠️ HER OTOMATİK VİDEO görünürlük kapısında', () => {
  for (const [ad, kod] of [['soz.js', SOZ], ['sayfa.js', SAYFA]]) {
    assert.match(kod, /IntersectionObserver/,
      `${ad}: video ekrandan çıkınca da kod çözmeye devam eder (sürekli CPU ve pil)`);
  }
});

test('⚠️ video SEKME GİZLENİNCE de duruyor', () => {
  for (const [ad, kod] of [['soz.js', SOZ], ['sayfa.js', SAYFA]]) {
    assert.match(kod, /visibilitychange/, `${ad}: arka plan sekmesinde kod çözme sürüyor`);
  }
});
