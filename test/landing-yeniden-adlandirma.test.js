/**
 * PAKET ADI YENİDEN ADLANDIRMASININ BEŞ YÜZEYİ.
 *
 * ⚠️⚠️ NEDEN VAR. Paket adları 2026-08-27'de değişti (Deneme -> Test et,
 *    SEO Danışmanlığı -> SEO Paketi, Yapay Zeka Danışmanlığı -> SEO + AI SEO
 *    Paketi, Kurumsal Danışmanlık -> SEO + AI SEO Paketi Pro). Commit mesajı
 *    "48 dosya, hepsi tutarlı" diyordu; ÖLÇÜLDÜ ve DEĞİLDİ: `public/llms.txt`,
 *    `public/llms-full.txt` ve `panel/02-hesap.js` bir tur daha "Deneme" dedi.
 *    Ad yüzeyler arasında ayrışınca kullanıcı ekranda bir ad, e-postada ya da
 *    AI cevabında başka bir ad görüyor.
 *
 * ⚠️⚠️ BU DOSYA BİR TUR BOYUNCA YOKTU AMA DÖRT YERDE ANILIYORDU
 *    (`Pricing.tsx`, `paketler.ts`, `panel/02-hesap.js`, ve kardeşi
 *    `Odak.tsx`). Yani kod "bunu bir nöbetçi kolluyor" diyordu ve kollamıyordu:
 *    olmayan bir güvence, hiç güvence olmamasından kötü. Gerileme denetimi
 *    yakaladı, dosya bunun üzerine yazıldı.
 *
 * ⚠️ KİMLİKLER KAPSAM DIŞI, bilerek: `seo-danismanlik` gibi paket KİMLİKLERİ
 *    veritabanında, iyzico aboneliklerinde ve `/register?paket=` bağlantılarında
 *    geçiyor ve DEĞİŞMEZ. Bu dosya yalnız GÖRÜNEN ADLARI kolluyor. Kimlikleri
 *    `test/billing-landing-fiyat.test.js` ve katalog testleri tutuyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8');

const PRICING = oku('landing/src/components/sections/Pricing.tsx');
const PAKETLER = oku('landing/src/lib/paketler.ts');
const HESAP = oku('panel/02-hesap.js');
const LLMS = oku('public/llms.txt');
const LLMS_FULL = oku('public/llms-full.txt');

/** Yorumları atar: iddialar yalnız GERÇEK kod/metin üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Ücretsiz kartın adını TEK KAYNAKTAN, `paketler.ts`ten okur.
 * ⚠️ Sabit yazmıyoruz: ad bir daha değişirse bu test onu izlemeli, ona karşı
 *    kırılmamalı. Kolladığı şey adın kendisi değil, BEŞ YÜZEYİN AYNI olması.
 */
function ucretsizKartAdi() {
  const kod = kaynak(PAKETLER);
  const blok = kod.match(/\{[^{}]*id:\s*"deneme"[\s\S]*?\}/);
  const m = (blok ? blok[0] : kod).match(/ad:\s*"([^"]+)"/);
  assert.ok(m, 'ücretsiz kartın `ad` alanı paketler.ts\'te bulunamadı');
  return m[1];
}

/* 2026-08-27 öncesinden kalan adlar. Hiçbir yüzeyde GÖRÜNEN metin olarak
   kalmamalı. `danismanlik` KİMLİK parçası olduğu için burada yok. */
const ESKI_ADLAR = ['SEO Danışmanlığı', 'Yapay Zeka Danışmanlığı', 'Kurumsal Danışmanlık'];

test('⚠️⚠️ ücretsiz kartın adı BEŞ yüzeyde de aynı', () => {
  const ad = ucretsizKartAdi();
  assert.ok(ad.length >= 3, `ücretsiz kart adı şüpheli kısa: "${ad}"`);

  /* 1) Fiyat tablosunun ilk sütunu */
  const sutunlar = kaynak(PRICING).match(/const SUTUNLAR[^=]*=\s*\[([\s\S]*?)\]/);
  assert.ok(sutunlar, 'Pricing.tsx içinde SUTUNLAR bulunamadı');
  assert.match(
    sutunlar[1],
    new RegExp(`["']${ad}["']`),
    `karşılaştırma tablosunun ilk sütunu "${ad}" demiyor`,
  );

  /* 2) Panelin plan adı sözlüğü.
     ⚠️ BU YÜZEY BİR TUR BOYUNCA HİÇBİR NÖBETÇİNİN KAPSAMINDA DEĞİLDİ ve tam
        da o yüzden eskimişti. Panel "Deneme" derken landing "Test et" diyordu. */
  const planAdi = kaynak(HESAP).match(/PLAN_ADI\s*=\s*\{([\s\S]*?)\}/);
  assert.ok(planAdi, 'panel/02-hesap.js içinde PLAN_ADI sözlüğü bulunamadı');
  const free = planAdi[1].match(/FREE:\s*'([^']+)'/) || planAdi[1].match(/FREE:\s*"([^"]+)"/);
  assert.ok(free, 'PLAN_ADI.FREE bulunamadı');
  assert.equal(free[1], ad, `panel "${free[1]}" diyor, landing "${ad}"`);

  /* 3-4) AI motorlarının okuduğu iki kamu dosyası */
  for (const [dosyaAdi, metin] of [['public/llms.txt', LLMS], ['public/llms-full.txt', LLMS_FULL]]) {
    assert.ok(
      metin.includes(ad),
      `${dosyaAdi} ücretsiz kartı "${ad}" adıyla anmıyor; AI cevaplarında eski ad kalır`,
    );
  }
});

test('⚠️ eski paket adları hiçbir GÖRÜNEN yüzeyde kalmamış', () => {
  const yuzeyler = [
    ['landing/src/components/sections/Pricing.tsx', kaynak(PRICING)],
    ['landing/src/lib/paketler.ts', kaynak(PAKETLER)],
    ['panel/02-hesap.js', kaynak(HESAP)],
    ['public/llms.txt', LLMS],
    ['public/llms-full.txt', LLMS_FULL],
  ];
  const bulunan = [];
  for (const [dosya, metin] of yuzeyler) {
    for (const eski of ESKI_ADLAR) {
      if (metin.includes(eski)) bulunan.push(`${dosya}: "${eski}"`);
    }
  }
  assert.deepEqual(
    bulunan,
    [],
    `2026-08-27 öncesinden kalan paket adı var:\n  ${bulunan.join('\n  ')}\n`
    + 'Kullanıcı ekranda bir ad, e-postada ya da AI cevabında başka bir ad görür.',
  );
});

test('⚠️ paket KİMLİKLERİ değişmemiş (ad serbest, kimlik değil)', () => {
  /* Kimlikler veritabanında, iyzico aboneliklerinde ve `/register?paket=`
     bağlantılarında geçiyor. Yeniden adlandırma turlarında bunlara dokunmak,
     ödeme kaydı olan müşterilerin planını kopartır. */
  for (const kimlik of ['seo-danismanlik', 'yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    assert.ok(
      PAKETLER.includes(kimlik),
      `paket kimliği "${kimlik}" landing kataloğundan düşmüş; /register?paket= bağlantıları kırılır`,
    );
  }
});
