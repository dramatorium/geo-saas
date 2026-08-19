/**
 * DOKUNMA HEDEFİ ALT SINIRI (44px).
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-19/20, gerçek iPhone 13 emülasyonunda). Kayıt
 *    formundaki onay kutusu 13x13 piksel çiziliyordu (tarayıcı varsayılanı) ve
 *    o kutuyu işaretlemek KAYDOLMAK İÇİN ZORUNLU; kimlik ekranlarının alt
 *    bilgi bağlantıları 16-19px yüksekliğindeydi. Kılavuz 44px.
 *
 * ⚠️ PUNTO BÜYÜTÜLMEDİ, DOLGU EKLENDİ. Metin boyutunu artırmak tasarımı
 *    değiştirirdi; dikey dolgu görünümü aynı bırakıp vurulabilir alanı
 *    büyütüyor. `inline-flex` şart: `inline` öğede dikey dolgu satır kutusunu
 *    büyütmez, yani `padding` yazmak tek başına hiçbir şey yapmaz.
 *
 * ⚠️ BU TEST YALNIZ BİZİM YAZDIĞIMIZ KURALLARA BAKIYOR. Ölçümün kendisi
 *    tarayıcı gerektiriyor (ağa çıkan test yok, bkz. test/setup.js), o yüzden
 *    burada kuralın VARLIĞI kolllanıyor; sayı gerçek cihazda ölçüldü.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu } from './helpers/panelKaynak.js';

const HTML = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');
const KOD = panelKodu();

/** Bir CSS kuralının gövdesi. */
function kural(secici) {
  const at = HTML.indexOf(secici);
  assert.notEqual(at, -1, `kural bulunamadı: ${secici}`);
  return HTML.slice(HTML.indexOf('{', at) + 1, HTML.indexOf('}', HTML.indexOf('{', at)));
}

test('⚠️⚠️ kayıt onay kutusu parmakla vurulabiliyor', () => {
  /* Bu kutu işaretlenmeden kaydolunamıyor; 13px'lik bir hedef huniyi
     doğrudan vuruyordu. */
  const m = KOD.match(/<label[^>]*>\s*<input type="checkbox" name="consent"[^>]*>/);
  assert.ok(m, 'kayıt onay kutusu bulunamadı');
  const etiket = m[0];
  assert.match(etiket, /min-height:44px/, 'onay satırının 44px alt sınırı yok');
  assert.match(etiket, /width:20px;height:20px/, 'kutunun kendisi hâlâ tarayıcı varsayılanı (13px)');
  /* `box-sizing:border-box` olmadan `min-height` dolguyu HARİÇ tutar ve satır
     44'ü aşar; görsel olarak da bozar. */
  assert.match(etiket, /box-sizing:border-box/, 'min-height dolguyla birlikte hesaplanmıyor');
});

test('⚠️ kimlik ekranı bağlantıları 44px dokunma alanı taşıyor', () => {
  for (const [ad, secici] of [['alt bilgi', '.okami-auth .fmeta a{'], ['kayıt şeridi', '.okami-auth .fstrip a{']]) {
    const g = kural(secici);
    assert.match(g, /min-height:44px/, `${ad} bağlantısında 44px alt sınırı yok`);
    /* ⚠️ `inline` öğede dikey dolgu satır kutusunu büyütmez; kural yazılmış
       görünüp hiçbir şey yapmaz. Bu testin asıl kolladığı şey bu. */
    assert.match(g, /display:inline-flex/, `${ad} bağlantısı inline kalmış: dolgu hedefi büyütmez`);
  }
});

test('⚠️ punto DEĞİŞMEDİ (görünüm aynı kalsın)', () => {
  /* Hedefi büyütmenin ucuz yolu puntoyu artırmaktır ama o tasarımı değiştirir.
     Bu test, ileride birinin bu yola sapmasını engelliyor. */
  assert.match(kural('.okami-auth .fmeta{'), /font-size:12\.5px/, 'alt bilgi puntosu değişmiş');
  assert.match(kural('.okami-auth .fstrip{'), /font-size:13\.5px/, 'kayıt şeridi puntosu değişmiş');
});

test('⚠️ PANELDEKİ TIKLANABİLİR ÇİPLER de 44px alt sınırına giriyor', () => {
  /* 08-20'de sorgu önerileri `<button class="echip">` olarak eklendi. `.echip`
     bir ETİKET (`<span>`) için tasarlanmıştı ve ~26px çiziliyor; dokunmatik
     kuralı yazılmasaydı yeni düğmeler sessizce hedefin altında kalırdı.
     ⚠️ Kural `button.echip`e daraltıldı, `.echip`in tamamına DEĞİL: aynı sınıf
        tıklanmayan sameAs rozetlerinde de kullanılıyor ve onları şişirmek
        rozet şeridinin oranlarını bozardı. */
  const kaba = HTML.slice(HTML.indexOf('@media (pointer:coarse)'));
  assert.match(kaba, /\.okp button\.echip\{[^}]*min-height:var\(--tap\)/,
    'tıklanabilir çipler dokunma hedefi kuralının dışında');
  assert.ok(!/\.okp \.echip\{[^}]*min-height:var\(--tap\)/.test(kaba),
    'kural tüm çiplere uygulanmış: okunur rozetler de şişer');
});

test('⚠️ yeni sorgu satırlarının düğmeleri `.btn` sınıfını taşıyor', () => {
  /* `.btn` zaten `pointer:coarse` altında 44px alıyor. Kendi stilini yazan bir
     düğme o kuralın dışında kalırdı. */
  const fn = KOD.slice(KOD.indexOf('async function bindSorgular(root, tid)'));
  const govde = fn.slice(0, fn.indexOf('\n}\n'));
  for (const im of ['data-sorgu-sil', 'visSorguEkle', 'data-sorgu-geri']) {
    const at = govde.indexOf(im);
    assert.notEqual(at, -1, `${im} düğmesi bulunamadı`);
    /* ⚠️ Pencere SABİT KARAKTER SAYISI DEĞİL, etiketin KENDİSİ: öznitelik
       sırası değişince sabit pencere `class`ı kaçırıyor ve test davranış
       bozulmadan kırmızıya dönüyor (ilk yazımda tam bu oldu, 41 karakterlik
       bir öznitelik 40'lık pencereye sığmadı). */
    const etiket = govde.slice(govde.lastIndexOf('<button', at), govde.indexOf('>', at) + 1);
    assert.match(etiket, /class="btn"/, `${im} düğmesi \`.btn\` sınıfını taşımıyor (44px kuralı dışında kalır)`);
  }
});
