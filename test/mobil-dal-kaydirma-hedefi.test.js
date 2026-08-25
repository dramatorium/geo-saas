/**
 * MOBİL DAL EKLERKEN KAYDIRMA HEDEFİNİ KOPARMA.
 *
 * ⚠️⚠️ NEDEN VAR — GERÇEK GERİLEME (2026-08-25, kullanıcı bildirdi).
 *    Üç bölüme "mobilde sabitlenmiş sahne yok" dalı eklendi. Dal `masaustu`
 *    bayrağıyla ERKEN DÖNÜYOR ve o dalda `ref={kap}` BASILMIYORDU.
 *    `masaustu` ilk render'da false olduğu için `useScroll({ target: kap })`
 *    NULL bir hedefle kuruluyor; bayrak sonradan true olunca hedef mount
 *    oluyor ama framer-motion'ın ölçüm etkisi BİR DAHA KOŞMUYOR ve ilerleme
 *    sonsuza kadar 0'da kalıyor.
 *
 * ⚠️⚠️ KUSUR CHROMIUM'DA GÖRÜNMÜYOR. Ölçüldü (1440x900):
 *      Chromium: #kimler dashoffset 223 → 109 → 0   (çalışıyor)
 *      WebKit  : #kimler dashoffset 223 → 223 → 223 (ÇİZİLMİYOR)
 *      Chromium: #baglanti currentTime 1,4 → 3,48   (çalışıyor)
 *      WebKit  : #baglanti currentTime 0,02 → 0,02  (BOŞ KUTU)
 *    Yani yalnız Chrome'da bakan biri "çalışıyor" der. Bu dosya kaynakta
 *    kolluyor, tarayıcıya gerek kalmadan.
 *
 * ⚠️ İkinci kusur aynı sınıftan: `useVideoUyandirma(video, etkin)` etkisi
 *    `[video, etkin]`e bağlı ve `if (!v) return` ile çıkıyor. `etkin` video
 *    mount olmadan ÖNCE true olursa etki bir daha koşmuyor, WebKit
 *    uyandırması hiç yapılmıyor. `etkin` koşuluna `masaustu` girmeli.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DOSYALAR = [
  'landing/src/components/sections/Capabilities.tsx',
  'landing/src/components/sections/Buyume.tsx',
];

const oku = (p) =>
  readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');

for (const dosya of DOSYALAR) {
  const ad = dosya.split('/').pop();

  test(`${ad}: ⚠️⚠️ mobil dal da kaydırma hedefini (ref={kap}) BASIYOR`, () => {
    const s = oku(dosya);
    /* Bu bileşen `useScroll` ile bir hedefe bağlıysa, o hedef HER dalda
       basılmalı. `ref={kap}` sayısı, erken dönüş sayısından fazla olmalı. */
    if (!/useScroll\(\{\s*\n?\s*target:\s*kap/.test(s)) return; // bu dosya hedefe bağlı değil

    const erkenDonus = (s.match(/if \(!masaustu\) \{/g) || []).length;
    const refSayi = (s.match(/ref=\{kap\}/g) || []).length;
    assert.ok(
      refSayi > erkenDonus,
      `${ad}: ${erkenDonus} erken dönüş var ama yalnız ${refSayi} yerde ` +
        '`ref={kap}` basılıyor. Mobil dal hedefi basmazsa `useScroll` NULL ' +
        'ile kuruluyor ve WebKit\'te ilerleme sonsuza kadar 0 kalıyor.',
    );
  });
}

test('⚠️⚠️ video uyandırması `masaustu` koşuluna bağlı', () => {
  /* `etkin` video mount olmadan önce true olursa etki bir daha koşmuyor.
     Videosu masaüstüne özel olan her bölümde `masaustu` koşulda olmalı. */
  for (const dosya of [
    'landing/src/components/sections/Capabilities.tsx',
    'landing/src/components/sections/Odak.tsx',
  ]) {
    const s = oku(dosya);
    const m = s.match(/useVideoUyandirma\(\s*video,\s*([^)]+)\)/);
    if (!m) continue;
    assert.match(
      m[1],
      /masaustu/,
      `${dosya.split('/').pop()}: \`useVideoUyandirma\` koşulunda \`masaustu\` yok. ` +
        'Video mobilde hiç mount edilmiyorsa etki bayat bağımlılıkla kalıyor ' +
        've WebKit kare basmıyor (Safari\'de sahne boş kutu).',
    );
  }
});
