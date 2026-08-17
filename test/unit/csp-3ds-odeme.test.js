/**
 * CSP: 3D Secure akışının çalışabilmesi + gevşetmenin TEK SAYFAYA hapsi.
 *
 * ⚠️⚠️ NEDEN VAR (08-18, canlıda ölçülen kusur). Banka kartı Türkiye'de HER
 *    ZAMAN 3DS istiyor; kredi kartı frictionless geçebiliyor. Canlı denemede
 *    kredi kartı ÇALIŞTI, banka kartında "3DS penceresi açılmaya çalışıyor ama
 *    açılmıyor" belirtisi çıktı. Sebep `form-action 'self'`: 3DS akışı bankanın
 *    ACS adresine form POST'u yapıyor.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ GEVŞETMEYİ SINIRLAMAK. `form-action`ı her yerde
 *    açmak, enjekte edilmiş bir formla kimlik bilgisinin dış origin'e
 *    sızdırılmasına kapı açardı. İzin yalnız `/odeme`de; aşağıdaki testler
 *    diğer yolların KATI kaldığını ölçüyor. Biri düşerse güvenlik yönergesi
 *    sessizce site geneline yayılır.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { securityHeaders, cspNonce } from '../../middleware/securityHeaders.js';

/** Middleware zincirini koşturup CSP başlığını döndürür. */
function cspBasligi(yol) {
  const basliklar = {};
  const req = { path: yol, url: yol, method: 'GET', secure: true, headers: {} };
  const res = {
    locals: {},
    setHeader(ad, deger) { basliklar[String(ad).toLowerCase()] = deger; },
    getHeader(ad) { return basliklar[String(ad).toLowerCase()]; },
    removeHeader(ad) { delete basliklar[String(ad).toLowerCase()]; },
  };
  cspNonce(req, res, () => {});
  securityHeaders(req, res, () => {});
  return String(basliklar['content-security-policy'] || '');
}

/** Başlıktan tek bir yönergeyi çeker. */
function yonerge(baslik, ad) {
  const parca = baslik.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${ad} `));
  return parca || '';
}

test('⚠️⚠️ 3DS: /odeme sayfasinda form-action dis origine IZIN VERIYOR', () => {
  /* Banka kartinin ACS adresine POST edebilmesi icin sart. Bu satir dususe
     banka karti odemesi "3DS penceresi acilmiyor" belirtisiyle sessizce
     kirilir; hicbir sunucu hatasi olusmaz. */
  const fa = yonerge(cspBasligi('/odeme'), 'form-action');
  assert.ok(fa.includes('https:'), `/odeme form-action dis origine kapali: ${fa}`);
});

test('⚠️⚠️ 3DS: gevsetme BASKA YOLA SIZMIYOR', () => {
  /* `form-action 'self'`in var olus sebebi enjekte formla kimlik sizintisini
     engellemek. Gevsetme tek sayfada kalmali. */
  for (const yol of ['/', '/dashboard', '/billing', '/tesekkur', '/api/v1/billing/checkout']) {
    const fa = yonerge(cspBasligi(yol), 'form-action');
    assert.ok(!fa.includes('https:'), `gevsetme sizmis: ${yol} -> ${fa}`);
    assert.ok(fa.includes("'self'"), `${yol} form-action kaybolmus: ${fa}`);
  }
});

test('3DS: /odeme sayfasinda frame-src cerceveye izin veriyor', () => {
  const fs = yonerge(cspBasligi('/odeme'), 'frame-src');
  assert.ok(fs.includes('https:'), `/odeme frame-src kapali: ${fs}`);
});

test('3DS: frame-src de diger yollarda KATI', () => {
  const fs = yonerge(cspBasligi('/dashboard'), 'frame-src');
  assert.ok(!fs.includes('https:'), `frame-src gevsetmesi sizmis: ${fs}`);
});

test('3DS: gevsetme `http:` ICERMIYOR', () => {
  /* Duz http'ye form gondermek hicbir durumda mesru degil. */
  const baslik = cspBasligi('/odeme');
  for (const ad of ['form-action', 'frame-src']) {
    assert.ok(!/[^-]http:/.test(yonerge(baslik, ad)), `${ad} icinde http: var`);
  }
});

test('3DS: script-src ve nonce gevsetmeden ETKILENMEDI', () => {
  /* Regresyon kapisi: bu degisiklik yalniz iki yonergeye dokunmali. */
  const baslik = cspBasligi('/odeme');
  const ss = yonerge(baslik, 'script-src');
  assert.ok(ss.includes('nonce-'), 'nonce kaybolmus');
  assert.ok(ss.includes('https://cdn.iyzipay.com'), 'iyzico bundle izni kaybolmus');
  assert.ok(!ss.includes("'unsafe-inline'"), "script-src'e 'unsafe-inline' girmis");
});
