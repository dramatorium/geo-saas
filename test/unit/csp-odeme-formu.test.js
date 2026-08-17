/**
 * CSP: iyzico ödeme formunun betik kaynakları.
 *
 * ⚠️⚠️ NEDEN VAR (08-18, canlıda ölçülen kusur). Canlıya geçince ödeme formu
 *    ÇİZİLMEDİ. Belirti aldatıcıydı: checkout BAŞARIYLA başlıyor (token ve
 *    `checkoutFormContent` dönüyor, sunucu 201), yalnız formun kendi
 *    `bundle.js`i CSP'ye takıldığı için ekran boş kalıyordu. Tarayıcı
 *    engellenen adresi verdi: `cdn.iyzipay.com/checkoutform/v2/bundle.js`.
 *
 *    Kodun kendi yorumu bu ayrımı ÖNCEDEN haber vermişti ("sandbox ve canlı
 *    ayrı host") ama canlı hostu YANLIŞ tahmin ediyordu (`static` sanıyordu).
 *    Yorumdaki tahmin test edilmediği için yanlışlığı ancak canlı ödemede
 *    ortaya çıktı.
 *
 * ⚠️ Bu test üç hostu da kilitliyor. Biri düşerse ödeme sessizce çizilmez
 *    hâle gelir: hiçbir sunucu hatası, hiçbir 4xx, yalnız boş ekran.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const kaynak = readFileSync(new URL('../../middleware/securityHeaders.js', import.meta.url), 'utf8');

/** `script-src` dizisinin metni. */
function scriptSrcBlogu() {
  const bas = kaynak.indexOf("'script-src': [");
  assert.ok(bas > 0, 'script-src bulunamadi');
  return kaynak.slice(bas, kaynak.indexOf('],', bas));
}

test('⚠️⚠️ CSP: iyzico form bundle hostlarinin UCU de script-src te', () => {
  /* sandbox-static → sandbox testi · cdn → CANLI ödeme · static → iyzico'nun
     dokumanlarinda gecen ucuncu host; ucu de dursun ki ortam degisince odeme
     sessizce kirilmasin. */
  const blok = scriptSrcBlogu();
  for (const host of ['https://sandbox-static.iyzipay.com', 'https://cdn.iyzipay.com', 'https://static.iyzipay.com']) {
    assert.ok(blok.includes(host), `script-src te eksik: ${host} — bu host dusunce odeme formu CIZILMEZ`);
  }
});

test('CSP: nonce hala uretiliyor (satir-ici iyziInit blogu icin)', () => {
  /* Iyzico IKI ayri izin istiyor ve biri digerinin yerine gecmiyor: nonce
     sunucudan gelen satir-ici blok icin, host izni onun indirdigi bundle icin. */
  assert.match(scriptSrcBlogu(), /nonce-\$\{res\.locals\?\.cspNonce/);
});

test('CSP: `unsafe-inline` script-src e GIRMEDI', () => {
  /* Odeme formu icin politikayi delmek yerine nonce + dar host izni secildi;
     bu dosyanin tum durusu buna dayali. */
  assert.ok(!scriptSrcBlogu().includes("'unsafe-inline'"), "script-src'e 'unsafe-inline' girmis");
});

test('CSP: cdn.iyzipay.com font izni de duruyor', () => {
  /* Ayni host hem font hem betik veriyor ama izinler AYRI; birini eklerken
     digerini dusurmek, odeme yedek fontla cizilmesine yol acar. */
  const bas = kaynak.indexOf("'font-src':");
  const blok = kaynak.slice(bas, kaynak.indexOf('],', bas));
  assert.ok(blok.includes('https://cdn.iyzipay.com'), 'font-src ten cdn.iyzipay.com dusmus');
});
