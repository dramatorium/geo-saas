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

/* ═══════ 2026-08-24: DOKUNMATİK ERGONOMİ (gerçek iPhone Safari ölçümü) ═══════ */

/** `@media (pointer: coarse)` bloğunun gövdesi. */
function dokunmatikBlok() {
  const at = HTML.indexOf('DOKUNMATİK ERGONOMİ');
  assert.notEqual(at, -1, 'dokunmatik ergonomi bloğu bulunamadı');
  const bas = HTML.indexOf('@media (pointer: coarse){', at);
  assert.notEqual(bas, -1, '`@media (pointer: coarse)` bloğu yok');
  /* Blok iç içe süslü parantez taşıyor; dengeleyerek kapanışı bul. */
  let derinlik = 0;
  for (let i = HTML.indexOf('{', bas); i < HTML.length; i += 1) {
    if (HTML[i] === '{') derinlik += 1;
    else if (HTML[i] === '}') { derinlik -= 1; if (derinlik === 0) return HTML.slice(bas, i + 1); }
  }
  throw new Error('blok kapanışı bulunamadı');
}

test('⚠️⚠️ iOS ZORLA YAKINLAŞTIRMA kapalı: dokunmatikte alanlar 16px', () => {
  /* ⚠️⚠️ ÖLÇÜLEN KUSUR (2026-08-24, gerçek iPhone Safari + WebKit). `/register`
     ekranında BEŞ alan, `/login` ekranında İKİ alan 14px'ti. iOS Safari, yazı
     tipi 16px'in ALTINDA olan bir alana odaklanınca sayfayı zorla yakınlaştırıyor
     ve kendiliğinden geri çıkmıyor; kullanıcı her alanda bir kez bunu yaşıyor.
     İki ekran da huninin tam ortası: biri müşteri kazanma, öteki geri dönme anı.
     ⚠️ 16px SINIRDIR: 15,9px yetmez, kural "küçükse yakınlaştır" biçiminde. */
  const b = dokunmatikBlok();
  assert.match(b, /font-size:16px/, 'dokunmatikte alan puntosu 16px değil: iOS yakınlaştırması geri gelir');
  for (const secici of ['.okami-auth .input', '.okami-onb .input']) {
    assert.ok(b.includes(secici), `${secici} 16px kuralının kapsamında değil`);
  }
  /* `select` de odaklanabilir bir alan ve aynı davranışı tetikliyor. */
  assert.match(b, /select\.input/, 'açılır liste 16px kuralının dışında kalmış');
});

test('⚠️⚠️ `pointer: coarse` kullanılıyor, `max-width` DEĞİL', () => {
  /* Kural genişliğe değil GİRDİ TÜRÜNE bağlı olmak zorunda: iPad de iOS Safari
     çalıştırıyor ve aynı yakınlaştırmayı yapıyor ama 1024px genişliğinde, yani
     telefon kırılımına hiç girmiyordu. Fare kullanan masaüstü 14px'te kalıyor,
     yani tasarım dili değişmiyor. */
  const b = dokunmatikBlok();
  assert.match(b, /^@media \(pointer: coarse\)/, 'blok girdi türüne bağlı değil');
});

test('⚠️⚠️ `select`E YÜKSEKLİK KURALI YOK (ölçülmüş gerileme)', () => {
  /* ⚠️ BU TEST BİR GERİLEMEYİ KİLİTLİYOR. İlk denemede buraya
     `select.input{ min-height:48px; padding-top:0; padding-bottom:0 }` yazıldı.
     Sebep ölçüm aracıydı: Playwright'ın WebKit'i yerel açılır listeyi 22px
     çiziyor ve kusur varmış gibi gösteriyor. GERÇEK iOS Safari'de (iPhone 17
     simülatörü, dört varyant yan yana):
        bugünkü hâli (appearance:auto)  -> 44px  ✓ zaten kılavuzda
        min-height:48px + padding:0     -> 29px  ✗ DAHA KÖTÜ
     iOS yerel select'te yazarın `min-height`ini yok sayıyor ama dikey dolguyu
     KULLANIYOR; dolguyu sıfırlamak tek başına küçültüyordu.
     Ders: form kontrollerinde emülatör ölçümüne göre karar verme. */
  /* ⚠️ YORUMLAR AYIKLANIYOR. Blok, kaldırılan kuralı AÇIKLAYAN bir yorum
     taşıyor; naif bir tarama kendi açıklamasını ihlal sanıyor (bu tuzağa bu
     depoda daha önce iki kez düşüldü, `studio-arayuz-wp` notuna bak). */
  const b = dokunmatikBlok().replace(/\/\*[\s\S]*?\*\//g, ' ');
  assert.doesNotMatch(b, /select\.input\{[^}]*min-height/,
    'select\'e min-height yazılmış: iOS bunu yok sayıyor, dolgu sıfırlanırsa alan KÜÇÜLÜYOR');
  assert.doesNotMatch(b, /select\.input\{[^}]*padding-top:0/,
    'select dolgusu sıfırlanmış: gerçek iOS\'ta 44px → 29px gerilemesi');
});

test('⚠️ küçük kontroller GÖRÜNÜMÜ büyümeden 44px vurulabiliyor', () => {
  /* Gerçek iPhone Safari'de ölçüldü (`pointer:coarse = true`):
       göz düğmesi     çizim 30px → 44px vuruluyor
       beni hatırla    çizim 21px → 44px vuruluyor
       şifremi unuttum çizim 17px → 44px vuruluyor
     Düğmeyi gerçekten 44px çizmek göz ikonunu şifre alanının dışına taşırdı
     (alan yüksekliği 48px); bu yüzden görünmez `::before` ile hedef taşınıyor.
     Aynı desen bu dosyada `.switch::before` ve `.act .chk::before` için de var. */
  const b = dokunmatikBlok();
  for (const [ad, secici] of [
    ['şifre göster/gizle', '.pwtog::before'],
    ['beni hatırla', '.rem::before'],
    ['bağlantılar', '.flink::before'],
    ['onay kutusu', '.rem .box::before'],
  ]) {
    assert.ok(b.includes(secici), `${ad} için hedef genişletmesi yok (${secici})`);
  }
  /* Konumlandırma olmadan `::before` hiçbir şey yapmaz. */
  assert.match(b, /position:absolute/, 'genişletme konumlandırılmamış: hiçbir etkisi olmaz');
});

test('⚠️ punto MASAÜSTÜNDE değişmedi (tasarım dili korunuyor)', () => {
  /* 16px yalnız dokunmatikte; fare kullanan masaüstü 14px'te kalmalı, yoksa
     bütün kimlik ekranlarının tipografisi kayar. */
  const disari = HTML.slice(0, HTML.indexOf('DOKUNMATİK ERGONOMİ'));
  assert.match(disari, /\.okami-auth \.input\{[^}]*font-size:14px/,
    'masaüstü alan puntosu 14px değil: değişiklik dokunmatikle sınırlı kalmamış');
});
