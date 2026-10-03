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
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, 'landing/public/maket', p), 'utf8');
const KURT = oku('hero-ascii-kurt.js');
const SOZ = oku('soz.js');
const SAYFA = oku('sayfa.js');

/* ───────── ASCII kurt ───────── */

test('⚠️⚠️ ASCII kurt ZAYIF CİHAZDA dönmüyor', () => {
  assert.match(KURT, /hardwareConcurrency/, 'çekirdek sayısı okunmuyor');
  assert.match(KURT, /deviceMemory/, 'bellek okunmuyor');
  /* Döngüyü yeniden kuran her çağrı kapıdan geçmeli; biri atlanırsa animasyon
     zayıf cihazda geri döner ve kusur sessiz olur. */
  const devam = [...KURT.matchAll(/raf\s*=\s*requestAnimationFrame\(frame\)/g)];
  assert.ok(devam.length >= 2, `beklenen döngü sürdürme sayısı bulunamadı: ${devam.length}`);
  for (const m of devam) {
    const satirBasi = KURT.lastIndexOf('\n', m.index);
    const satir = KURT.slice(satirBasi, m.index + 40);
    assert.match(satir, /zayifCihaz/, `kapısız döngü sürdürme var: ${satir.trim().slice(0, 80)}`);
  }
});

test('⚠️⚠️ ASCII kurt KARE BÜTÇESİNE bağlı (60 fps değil)', () => {
  assert.match(KURT, /KARE_ARALIGI/, 'kare bütçesi yok: ekran hızında koşuyor');
  const m = KURT.match(/const KARE_ARALIGI = 1000 \/ (\d+);/);
  assert.ok(m, 'kare aralığı okunamadı');
  const fps = Number(m[1]);
  assert.ok(fps <= 30, `kare hızı ${fps}: ASCII sahnede 24 yeterli, üstü boşa iş`);
});

test('⚠️ ASCII kurt animasyon kapalıyken de BİR KARE çiziyor (sahne kaybolmuyor)', () => {
  /* Zayıf cihazda döngü durmalı ama ekran BOŞ KALMAMALI: boş bir kutu
     "bir şey yüklenemedi" izlenimi verir. `frame()` koşulsuz bir kez
     çağrılıyor. */
  assert.match(KURT, /\n\s*frame\(\);/, 'açılışta tek kare çizimi yok');
});

test('⚠️ metin dizi + join ile kuruluyor (kare başına 4.320 string birleştirme yok)', () => {
  assert.ok(!/ln\s*\+=/.test(KURT), 'satır içi string birleştirme geri gelmiş');
  assert.match(KURT, /\.join\(''\)/, 'dizi birleştirme yok');
});

/* ───────── kaydırma animasyonu ───────── */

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

test('⚠️ zayıf cihaz ölçütü İKİ DOSYADA AYNI', () => {
  const olcut = (s) => (s.match(/cekirdek <= (\d+)/) || [])[1] + '/' + (s.match(/bellek <= (\d+)/) || [])[1];
  assert.equal(olcut(KURT), olcut(SOZ),
    'iki dosya farklı eşik kullanıyor: bir cihaz birinde zayıf, ötekinde güçlü sayılır');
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
