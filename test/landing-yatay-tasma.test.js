/**
 * LANDING YATAY TAŞMASI — dekoratif katmanların sayfayı yana kaydırması.
 *
 * ⚠️⚠️ NEDEN VAR. Hero'da iki dekoratif katman var ve ikisi de kabının
 *    DIŞINA taşacak biçimde konumlanıyor (negatif inset). Taşma görünmüyor,
 *    çünkü katmanlar ya saydam ya çok soluk; ama tarayıcı onları kaydırma
 *    alanına SAYIYOR ve sayfa parmakla yana kayıyor. Belirtisi "sayfa
 *    kıpırdıyor", sebebi görünmez bir kutu. Bu sınıf bu depoda ÜÇ kez çıktı:
 *
 *      08-10  perde `-inset-x-12` sabitken 375px'te sayfa 24px kayıyordu
 *      08-27  kap `max-w-4xl` -> `max-w-5xl` olunca eşik bayatladı ve taşma
 *             1024-1119px arasında geri geldi (ölçüldü: 16px / 10px / 1px)
 *      08-28  `.ac-parilti::before` %12 yatay sızıntı, 360-700px arasında
 *             12-36px taşma (ölçüldü, canlı)
 *
 * ⚠️⚠️ ÇÖZÜM "BÖLÜME KIRPMA KOYMAK" DEĞİL. İki kez denendi, ikisinde de
 *    hero fonunu bozdu: fon `w-screen` ile bölümün dışına taşıp tam genişlik
 *    oluyor, `overflow-x: clip` onu `wrap` genişliğine hapsediyor ve geniş
 *    ekranda iki yanda siyah bant kalıyor. Gerekçe Hero.tsx'te de yazılı.
 *    Taşma her zaman KAYNAĞINDA kesilecek.
 *
 * ⚠️ Bu nöbetçi kaynağı METİN olarak okuyor, tarayıcı çalıştırmıyor. Yani
 *    "taşma var mı" sorusunu değil, "taşmayı engelleyen kural yerinde mi"
 *    sorusunu cevaplıyor. Gerçek ölçüm tarayıcıda yapıldı ve rakamlar
 *    yukarıda; buradaki iş o kararların sessizce geri alınmasını önlemek.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HERO = readFileSync(new URL('../landing/src/components/sections/Hero.tsx', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../landing/src/app/globals.css', import.meta.url), 'utf8');

/** Yorumları atar: iddialar yalnız GERÇEK kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/* Tailwind `max-w-*` ölçeğinden piksel karşılığı (yalnız hero'da kullanılanlar). */
const MAX_W_PX = {
  'max-w-3xl': 768,
  'max-w-4xl': 896,
  'max-w-5xl': 1024,
  'max-w-6xl': 1152,
  'max-w-7xl': 1280,
};

/* Perdenin geniş ekrandaki sızıntısı (Tailwind `-inset-x-12` = 3rem). */
const GENIS_SIZINTI_PX = 48;

test('⚠️⚠️ hero perdesinin eşiği KABIN GENİŞLİĞİYLE tutarlı', () => {
  const kod = kaynak(HERO);

  /* Metin kabı: `mx-auto max-w-*` taşıyan sarmalayıcı. */
  const kap = kod.match(/className="relative mx-auto (max-w-\w+) text-center"/);
  assert.ok(kap, 'hero metin kabı bulunamadı (className kalıbı değişmiş olabilir)');
  const kapPx = MAX_W_PX[kap[1]];
  assert.ok(kapPx, `${kap[1]} için piksel karşılığı tanımlı değil, MAX_W_PX'e ekle`);

  /* Perde: geniş ekranda -inset-x-12'ye geçen dekoratif katman. */
  const perde = kod.match(/-inset-x-6 min-\[(\d+)px\]:-inset-x-12 -inset-y-10/);
  assert.ok(
    perde,
    'perdenin responsive inset kalıbı bulunamadı; `lg:`e geri dönülmüş olabilir. ' +
      'Sabit bir breakpoint YETMEZ: eşik kabın genişliğine bağlı, gerekçe Hero.tsx"te.',
  );
  const esik = Number(perde[1]);

  /* Kabın yanında GENIS_SIZINTI_PX kadar boşluk kalması için gereken en küçük ekran. */
  const gereken = kapPx + 2 * GENIS_SIZINTI_PX;
  assert.ok(
    esik >= gereken,
    `perde eşiği ${esik}px ama kap ${kap[1]} (${kapPx}px) ile en az ${gereken}px olmalı; ` +
      `bu aralıkta sayfa yana kayar (08-27'de tam bu şekilde kırıldı)`,
  );
});

test('⚠️⚠️ aksan parıltısının YATAY sızıntısı yok', () => {
  const blok = CSS.match(/\.ac-parilti::before\s*\{[\s\S]*?\n\}/);
  assert.ok(blok, '.ac-parilti::before bloğu bulunamadı');
  const govde = kaynak(blok[0]);

  const inset = govde.match(/inset:\s*(-?[\d.]+%)\s+(-?[\d.]+(?:%|px|rem)?)\s*;/);
  assert.ok(inset, `.ac-parilti::before içinde iki değerli \`inset\` yok: ${govde}`);

  const yatay = inset[2];
  assert.ok(
    /^0(px|rem|%)?$/.test(yatay),
    `parıltının yatay inset'i "${yatay}"; sıfır olmalı. Bu sınıfın tek kullanıcısı ` +
      'hero arama formu ve form dar ekranda kenar boşluğundan kenar boşluğuna uzanıyor, ' +
      'yani yanında sızacak yer YOK (ölçüldü: %12 iken 640px"te sayfa 36px taşıyordu).',
  );
});

test('parıltının görünen boyu kutu daralınca telafi edildi', () => {
  /* ⚠️ Yatay inset sıfırlanınca kutu formun %124"ünden %100"üne indi. Gradyanın
     yatay yarıçapı da %58"den %72"ye çıkarılmasaydı parıltı GERÇEKTEN küçülürdü.
     İkisi birbirine bağlı; biri değişip öteki kalırsa görsel sessizce bozulur. */
  const blok = CSS.match(/\.ac-parilti::before\s*\{[\s\S]*?\n\}/)[0];
  const g = kaynak(blok).match(/radial-gradient\(\s*(\d+)%\s+(\d+)%\s+at/);
  assert.ok(g, '.ac-parilti::before içinde iki yarıçaplı radial-gradient yok');
  assert.equal(
    g[1],
    '72',
    'gradyanın YATAY yarıçapı %72 olmalı: kutu %124"ten %100"e indiği için ' +
      'eski %58 parıltıyı görünür biçimde küçültür',
  );
});

test('⚠️ hero bölümüne kırpma EKLENMEMİŞ (iki kez denendi, fonu bozdu)', () => {
  const kod = kaynak(HERO);
  const bolum = kod.match(/<section\s+id="hero"[\s\S]*?className="([^"]*)"/);
  assert.ok(bolum, 'hero <section> className bulunamadı');
  assert.doesNotMatch(
    bolum[1],
    /overflow-(hidden|clip|x-clip)/,
    'hero bölümüne kırpma konmuş: fon `w-screen` ile dışarı taşıyor, kırpma onu ' +
      '`wrap` genişliğine hapsediyor ve geniş ekranda iki yanda siyah bant kalıyor ' +
      '(08-10"da kullanıcı bildirdi, 08-28"de 1600px"te tekrar ölçüldü)',
  );
});
