/**
 * `kisitlayiciBirlesim` TİP KURALLARI (sentetik taban/övergü çiftleriyle).
 *
 * ⚠️ NEDEN AYRI DOSYA (08-14 kapanış denetimi): kuralın kendisi doğruydu ama
 *    yalnız YORUMLA ve BUGÜNKÜ KATALOGLA ayakta duruyordu. Katalogdaki üç paketin
 *    hiçbiri sayı övergüsü tanımlamıyor, yani `Math.min` dalı canlıda HİÇ
 *    koşmuyor; mevcut testler de yalnız gerçek kataloğu geziyor
 *    (`test/plan-paket-limitleri.test.js`). Buradaki çiftler sentetik: kural
 *    katalogdan bağımsız kilitleniyor.
 *
 * ⚠️⚠️ KIRILGANLIK ÖLÇÜMÜ (düzeltmenin sebebi): eski birleşim "taraflardan
 *    HERHANGİ BİRİ boolean ise boolean dalı" diyordu. Tek harflik bir katalog
 *    hatası (`boostRuns: true`) sayı beklenen yere boolean koyar:
 *      eski: Boolean(30) && Boolean(true) = true
 *      → `services/billing/usageService.js` → `operationQuota`: `limits.boostRuns || 0`
 *        bunu aynen geçirir
 *      → `used + 1 > true` karşılaştırması (JS: `1 > true` false, `2 > true` true)
 *      → AYLIK KOTA SESSİZCE 1'E DÜŞER.
 *    Artık tip uyuşmazlığı `TypeError` fırlatıyor ve katalog modül yüklenirken
 *    gezildiği için hata deploy'da/CI'da çıkıyor, ödeme yapan müşterinin
 *    isteğinde değil.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_PACKAGES,
  PLAN_LIMITS,
  getPaketLimitleri,
  kisitlayiciBirlesim,
} from '../../config/plans.js';

/* ───────────────────────── bayrak (boolean) ───────────────────────── */

test('bayrak: paket yalnız KAPATIR, asla açamaz', () => {
  assert.equal(kisitlayiciBirlesim({ injector: true }, { injector: true }).injector, true);
  assert.equal(kisitlayiciBirlesim({ injector: true }, { injector: false }).injector, false);
  // Asıl para deliği buydu: kademe vermiyorsa paket açamaz.
  assert.equal(kisitlayiciBirlesim({ injector: false }, { injector: true }).injector, false);
  assert.equal(kisitlayiciBirlesim({ injector: false }, { injector: false }).injector, false);
});

test('bayrak: kademede TANIMSIZ anahtar kapalı sayılır (satmadan hak açılmaz)', () => {
  const sonuc = kisitlayiciBirlesim({ injector: true }, { yeniHak: true });
  assert.equal(sonuc.yeniHak, false, 'kademede yoksa paket tek başına açamamalı');
  assert.equal(sonuc.injector, true, 'diğer haklar bozulmamalı');
});

/* ───────────────────────── sayı ───────────────────────── */

test('sayı: Math.min, iki yönde de (paket yalnız daraltır)', () => {
  assert.equal(kisitlayiciBirlesim({ boostRuns: 30 }, { boostRuns: 10 }).boostRuns, 10);
  assert.equal(kisitlayiciBirlesim({ boostRuns: 30 }, { boostRuns: 300 }).boostRuns, 30, 'paket kademeyi aşamaz');
  assert.equal(kisitlayiciBirlesim({ boostRuns: 0 }, { boostRuns: 300 }).boostRuns, 0);
  assert.equal(kisitlayiciBirlesim({ sites: 3 }, { sites: 0 }).sites, 0);
});

test('sayı: kademede TANIMSIZ anahtar 0 (kota açmak yalnız PLAN_LIMITS ile)', () => {
  assert.equal(kisitlayiciBirlesim({ sites: 3 }, { yeniKota: 50 }).yeniKota, 0);
});

/* ───────────────────────── tarama sıklığı ───────────────────────── */

test('taramaSikligi: yükseltme YALNIZ kademe zamanlanmış tarama veriyorsa geçer', () => {
  const acik = kisitlayiciBirlesim(
    { taramaSikligi: 'HAFTALIK', scheduledScans: true },
    { taramaSikligi: 'GÜNLÜK' },
  );
  assert.equal(acik.taramaSikligi, 'GÜNLÜK');

  const kapali = kisitlayiciBirlesim(
    { taramaSikligi: 'HAFTALIK', scheduledScans: false },
    { taramaSikligi: 'GÜNLÜK' },
  );
  assert.equal(kapali.taramaSikligi, 'HAFTALIK', 'FREE kademede satılmayan günlük tarama açılmamalı');
});

test('taramaSikligi: kısıtlama her zaman geçer, tanınmayan değer kademeye düşer', () => {
  assert.equal(
    kisitlayiciBirlesim({ taramaSikligi: 'GÜNLÜK', scheduledScans: true }, { taramaSikligi: 'HAFTALIK' }).taramaSikligi,
    'HAFTALIK',
  );
  assert.equal(
    kisitlayiciBirlesim({ taramaSikligi: 'GÜNLÜK', scheduledScans: true }, { taramaSikligi: 'GUNLUK' }).taramaSikligi,
    'GÜNLÜK',
    'ASCII yazım hatası sessizce hak açmamalı, kademe kalmalı',
  );
});

test('manualScanPeriod: LIFETIME daha kısıtlı, hangi tarafta olursa kazanır', () => {
  assert.equal(
    kisitlayiciBirlesim({ manualScanPeriod: 'MONTHLY' }, { manualScanPeriod: 'LIFETIME' }).manualScanPeriod,
    'LIFETIME',
  );
  assert.equal(
    kisitlayiciBirlesim({ manualScanPeriod: 'LIFETIME' }, { manualScanPeriod: 'MONTHLY' }).manualScanPeriod,
    'LIFETIME',
  );
});

/* ───────────────────────── TİP UYUŞMAZLIĞI (asıl düzeltme) ───────────────────────── */

test('sayı bekleyen yere boolean: FIRLATIR (eski kod sessizce `true` üretiyordu)', () => {
  assert.throws(
    () => kisitlayiciBirlesim({ boostRuns: 30 }, { boostRuns: true }, 'sahte-paket@PRO'),
    (err) => err instanceof TypeError
      && /boostRuns/.test(err.message)
      && /sahte-paket@PRO/.test(err.message),
    'ESKİ KODDA `true` DÖNÜYORDU ve aylık kota 1\'e düşüyordu',
  );
  assert.throws(() => kisitlayiciBirlesim({ sites: 3 }, { sites: false }), TypeError);
});

test('bayrak bekleyen yere sayı: FIRLATIR', () => {
  assert.throws(() => kisitlayiciBirlesim({ injector: true }, { injector: 1 }), TypeError);
  assert.throws(() => kisitlayiciBirlesim({ scheduledScans: false }, { scheduledScans: 0 }), TypeError);
});

test('metin bekleyen yere boolean/sayı: FIRLATIR (panel ham değeri basıyor)', () => {
  assert.throws(() => kisitlayiciBirlesim({ taramaSikligi: 'HAFTALIK' }, { taramaSikligi: true }), TypeError);
  assert.throws(() => kisitlayiciBirlesim({ manualScanPeriod: 'MONTHLY' }, { manualScanPeriod: 2 }), TypeError);
});

test('undefined övergü yok sayılır (kademe olduğu gibi kalır)', () => {
  const taban = { injector: true, boostRuns: 30 };
  assert.deepEqual(kisitlayiciBirlesim(taban, { injector: undefined }), taban);
  assert.deepEqual(kisitlayiciBirlesim(taban, {}), taban);
  assert.deepEqual(kisitlayiciBirlesim(taban, null), taban);
});

/* ───────── GERÇEK KATALOG: tip matrisi (açılış öz-denetiminin testteki ikizi) ───────── */

test('katalog × kademe: her etkin limit kademeyle AYNI tipte ve hiçbiri kademeyi aşmıyor', () => {
  const paketler = Object.values(BILLING_PACKAGES);
  /* ⚠️ 3 -> 2 (2026-09-07): SEO Paketi kaldırıldı. Alt sınır yine de PINLI:
     katalog boşalırsa bu test hiçbir satır ölçmeden yeşil kalır. */
  assert.ok(paketler.length >= 2, 'katalog boşalmış');
  let satir = 0;
  for (const plan of Object.keys(PLAN_LIMITS)) {
    const taban = PLAN_LIMITS[plan];
    for (const pkg of paketler) {
      const etkin = getPaketLimitleri(plan, pkg.id);
      satir += 1;
      for (const [anahtar, tabanDeger] of Object.entries(taban)) {
        assert.equal(
          typeof etkin[anahtar],
          typeof tabanDeger,
          `${pkg.id}@${plan} → ${anahtar} tipi kaydı: ${typeof etkin[anahtar]}`,
        );
        if (typeof tabanDeger === 'number') {
          assert.ok(etkin[anahtar] <= tabanDeger, `${pkg.id}@${plan} → ${anahtar} kademeyi aşıyor`);
        }
        if (typeof tabanDeger === 'boolean' && tabanDeger === false) {
          assert.equal(etkin[anahtar], false, `${pkg.id}@${plan} → ${anahtar} kapalı kademede açılmış`);
        }
      }
    }
  }
  assert.equal(satir, Object.keys(PLAN_LIMITS).length * paketler.length, 'matris eksik gezildi');
});
