/**
 * YAZI VE GÜNCELLEME PANELLERİNİN GİRİŞ AKIŞI (nöbetçi).
 *
 * `public/yazipaneli.js` ve `public/guncellemepaneli.js` İKİZ ve elle senkron
 * tutuluyor (ortak modül yok; gerekçesi iki dosyanın başında yazılı). Bu yüzden
 * aşağıdaki iddiaların çoğu İKİSİNE BİRDEN uygulanıyor: birini düzeltip
 * diğerini unutmak bu depoda defalarca yaşandı.
 *
 * Kapatılan üç kusur:
 *
 *   1. `girisKap` kimliği İKİ öğedeydi. Yazı formu `#ekran` içine
 *      `<div id="girisKap">` basıyordu; `#ekran` da `#kabuk`un içinde, yani
 *      BELGE SIRASINDA sayfanın kendi giriş kabından ÖNCE geliyordu. Form
 *      açıkken oturum düşünce `girisEkrani` önce `#kabuk`u gizliyor, sonra
 *      `getElementById('girisKap')` az önce gizlenen kabuğun İÇİNDEKİ öğeyi
 *      buluyordu: giriş kartı görünmeyen bir kaba basılıyor, ekran bembeyaz
 *      kalıyor, tıklanacak hiçbir şey olmuyordu. Tek çıkış F5 ve o da
 *      bellekteki yazıyı götürüyordu.
 *
 *   2. 2FA'lı admin bu panellere HİÇ giremiyordu. Sunucu iki adımlı doğrulamada
 *      HTTP 200 ile `{ error:false, totpRequired:true }` dönüyor, yani
 *      `yanit.ok` DOĞRU ve hata fırlatılmıyor: eski satır depoya `"undefined"`
 *      DİZESİNİ yazıyor, sonraki istek `Bearer undefined` gönderiyor ve
 *      kullanıcı "yetkin yok" mesajıyla giriş ekranına dönüyordu. Ekranda TOTP
 *      alanı olmadığı için döngü kapalıydı. Jeton ANA PANELLE ORTAK olduğu
 *      için aynı tarayıcıdaki /dashboard sekmesinin oturumu da bozuluyordu.
 *
 *   3. `govde.user?.role` diye bir alan YOK; sunucu `role`u KÖKTE gönderiyor.
 *      Rol hiç yazılmıyordu: rozet ya boş kalıyor ya da aynı tarayıcıda başka
 *      hesapla açılmış oturumdan kalan BAYAT rolü gösteriyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/** Yorumları eler: bir düzeltmeyi AÇIKLAYAN yorum, düzelttiği deseni anmak
 *  zorunda ve yorumları taramayan bir nöbetçi kendi açıklamasına takılır. */
const yorumsuz = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^\s*\/\/.*$/gm, ' ');

const PANELLER = [
  { ad: 'yazipaneli', js: yorumsuz(oku('public/yazipaneli.js')), html: oku('public/yazipaneli.html') },
  { ad: 'guncellemepaneli', js: yorumsuz(oku('public/guncellemepaneli.js')), html: oku('public/guncellemepaneli.html') },
];

const AUTH_KONTROLCU = oku('controllers/authController.js');

/* ═══════ 1. TEK BİR `girisKap` ═══════ */

test('⚠️⚠️ `girisKap` kimliği sayfada TEK: form içine ikinci bir tane basılmıyor', () => {
  for (const p of PANELLER) {
    const htmlSayisi = (p.html.match(/id="girisKap"/g) || []).length;
    assert.equal(htmlSayisi, 1, `${p.ad}.html içinde girisKap kimliği ${htmlSayisi} kez geçiyor.`);
    assert.ok(!/id="girisKap"/.test(p.js),
      `${p.ad}.js ekrana ikinci bir id="girisKap" basıyor: oturum düşünce giriş kartı GİZLENMİŞ kabuğun içine çizilir ve ekran bembeyaz kalır.`);
  }
});

test('⚠️⚠️ giriş kabı KABUĞUN DIŞINDAN seçiliyor (getElementById kestirmesi yok)', () => {
  for (const p of PANELLER) {
    assert.match(p.js, /function girisKabi\(\)\s*\{\s*return document\.querySelector\('body > #girisKap'\);/,
      `${p.ad}.js giriş kabını kabuğun dışına sabitlemiyor.`);
    assert.ok(!/getElementById\('girisKap'\)/.test(p.js),
      `${p.ad}.js hâlâ getElementById('girisKap') kullanıyor: belge sırasındaki İLKİ, yani kabuğun içindeki öğe seçilebilir.`);
    /* Kap gerçekten kabuğun DIŞINDA duruyor olmalı; içine taşınırsa seçici
       doğru ama sonuç yine görünmez bir kart olurdu. */
    const kabukBas = p.html.indexOf('<div id="kabuk"');
    const kapBas = p.html.indexOf('<div id="girisKap"');
    assert.ok(kabukBas !== -1 && kapBas > kabukBas, `${p.ad}.html yapısı beklenenden farklı.`);
    const arasi = p.html.slice(kabukBas, kapBas);
    const acilan = (arasi.match(/<div/g) || []).length;
    const kapanan = (arasi.match(/<\/div>/g) || []).length;
    assert.ok(kapanan >= acilan, `${p.ad}.html: giriş kabı #kabuk'un İÇİNE taşınmış; kabuk gizlenince kart da görünmez olur.`);
  }
});

test('⚠️ giriş ekranına düşerken panel gövdesi boşaltılıyor', () => {
  for (const p of PANELLER) {
    const bas = p.js.indexOf('function girisEkrani(mesaj)');
    assert.notEqual(bas, -1, `${p.ad}: girisEkrani bulunamadı.`);
    const bolum = p.js.slice(bas, bas + 500);
    assert.match(bolum, /innerHTML = ''/,
      `${p.ad}: eski form gizlenmiş kabuğun içinde duruyor; çakışma yüzeyi açık kalıyor ve çıkıştan sonra önceki oturumun içeriği bir an görünüyor.`);
  }
});

/* ═══════ 2. İKİ ADIMLI DOĞRULAMA ═══════ */

test('⚠️⚠️ totpRequired yanıtında depoya HİÇBİR ŞEY yazılmıyor', () => {
  for (const p of PANELLER) {
    const bas = p.js.indexOf("fetch('/api/auth/login'");
    assert.notEqual(bas, -1, `${p.ad}: giriş isteği bulunamadı.`);
    const bolum = p.js.slice(bas, bas + 1200);

    const totpAt = bolum.indexOf('totpRequired');
    const yazmaAt = bolum.indexOf('localStorage.setItem(JETON_ANAHTARI');
    assert.ok(totpAt !== -1, `${p.ad}: totpRequired dalı hiç ele alınmıyor; depoya "undefined" dizesi yazılır ve kullanıcı içeri hiç giremez.`);
    assert.ok(yazmaAt !== -1, `${p.ad}: jeton yazma satırı bulunamadı.`);
    assert.ok(totpAt < yazmaAt, `${p.ad}: totpRequired kontrolü jeton yazımından SONRA; "undefined" yine depoya girer.`);

    assert.match(bolum, /if \(!govde\?\.token\) throw/,
      `${p.ad}: jeton doğrulanmadan yazılıyor; gövde şekli değişirse aynı tuzak geri gelir.`);
    assert.match(bolum, /iki adımlı doğrulama/,
      `${p.ad}: kullanıcıya çıkış yolu söylenmiyor; ekranda TOTP alanı olmadığı için döngü kapalı kalır.`);
  }
});

test('⚠️ sunucu 2FA\'da GERÇEKTEN 200 + totpRequired dönüyor (sözleşme iki tarafta)', () => {
  /* İstemci tarafını kilitlemek tek başına yetmez: sunucu bir gün 401 dönmeye
     başlarsa bu dal ölü kod olur ve kimse fark etmez. */
  const bas = AUTH_KONTROLCU.indexOf('export async function login');
  const govde = AUTH_KONTROLCU.slice(bas, AUTH_KONTROLCU.indexOf('export async function', bas + 10));
  assert.match(govde, /res\.status\(200\)\.json\(\{ error: false, totpRequired: true \}\)/,
    'sunucu artık 2FA\'da 200 + totpRequired dönmüyor; panellerdeki dal gözden geçirilmeli.');
});

/* ═══════ 3. ROL KÖKTEN OKUNUYOR ═══════ */

test('⚠️⚠️ rol `govde.role` okunuyor, olmayan `govde.user.role` değil', () => {
  for (const p of PANELLER) {
    assert.ok(!/govde\.user\?\.role|govde\.user\.role/.test(p.js),
      `${p.ad}: olmayan bir alan okunuyor; rol hiç yazılmıyor ve rozet bayat kalıyor.`);
    assert.match(p.js, /rolYaz\(govde\.role\)/, `${p.ad}: rol kökten okunmuyor.`);
  }
});

test('⚠️ rol yoksa eski anahtar SİLİNİYOR (bayat rol kapanıyor)', () => {
  for (const p of PANELLER) {
    assert.match(p.js, /function rolYaz\(rol\)[\s\S]{0,220}removeItem\(ROL_ANAHTARI\)/,
      `${p.ad}: yeni rol yokken eski anahtar silinmiyor; başka hesapla açılmış oturumdan kalan rol rozette görünmeye devam eder.`);
    /* Çıkışta da aynı huniden geçmeli, yoksa iki ayrı temizleme kuralı olur. */
    const bas = p.js.indexOf('cikisBtn.onclick');
    const bolum = p.js.slice(bas, bas + 300);
    assert.match(bolum, /rolYaz\(null\)/, `${p.ad}: çıkışta rol tek huniden temizlenmiyor.`);
  }
});

test('⚠️ sunucu rolü KÖKTE gönderiyor (sözleşme iki tarafta)', () => {
  const bas = AUTH_KONTROLCU.indexOf('export async function login');
  const govde = AUTH_KONTROLCU.slice(bas, AUTH_KONTROLCU.indexOf('export async function', bas + 10));
  assert.match(govde, /res\.status\(200\)\.json\(\{ error: false, token[^}]*role: user\.role/,
    'sunucu rolü artık kökte göndermiyor; panellerdeki okuma da değişmeli.');
  assert.ok(!/user: \{ role/.test(govde), 'sunucu rolü user nesnesine taşımış.');
});

/* ═══════ DAVRANIŞSAL: iki aday varken hangisi seçiliyor ═══════ */

/**
 * Bir fonksiyonun kaynağını çıkarıp çalıştırılabilir hâle getirir.
 *
 * ⚠️ Bu iki betik `type="module"` ve hiçbir şey export etmiyor (tarayıcıda tek
 *    parça çalışıyorlar), yani import edilemiyorlar. Panel tarafındaki
 *    `test/helpers/panelKaynak.js` aynı sorunu aynı yolla çözüyor.
 */
function fonksiyonuKur(kaynak, imza, baglam) {
  const at = kaynak.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  let i = kaynak.indexOf('{', kaynak.indexOf(')', at));
  let derinlik = 1;
  i += 1;
  while (i < kaynak.length && derinlik > 0) {
    if (kaynak[i] === '{') derinlik += 1;
    else if (kaynak[i] === '}') derinlik -= 1;
    i += 1;
  }
  const govde = kaynak.slice(at, i);
  const ad = imza.replace(/^function\s+/, '').replace(/\(.*$/, '');
  const adlar = Object.keys(baglam);
  // eslint-disable-next-line no-new-func
  return new Function(...adlar, `${govde}\nreturn ${ad};`)(...adlar.map((k) => baglam[k]));
}

test('⚠️⚠️ iki aday varken KABUĞUN DIŞINDAKİ seçiliyor (çalıştırılarak ölçüldü)', () => {
  /* Ölçülen kırılmanın tam benzetimi: belgede iki `#girisKap` var ve
     `getElementById` BELGE SIRASINDAKİ İLKİ olan, kabuğun içindeki gizli öğeyi
     döndürüyor. Doğru seçici o tuzağa düşmemeli. */
  const icteki = { ad: 'kabuk-icindeki-gizli-kap' };
  const disardaki = { ad: 'sayfanin-kendi-giris-kabi' };
  const belge = {
    // Belge sırasındaki İLK eşleşme (tarayıcının davranışı).
    getElementById: (id) => (id === 'girisKap' ? icteki : null),
    querySelector: (s) => (s === 'body > #girisKap' ? disardaki : null),
  };
  for (const p of PANELLER) {
    const ham = oku(`public/${p.ad}.js`);
    const fn = fonksiyonuKur(ham, 'function girisKabi()', { document: belge });
    assert.equal(fn(), disardaki,
      `${p.ad}: giriş kartı gizlenmiş kabuğun içindeki kaba basılıyor; ekran bembeyaz kalır ve tek çıkış F5 olur.`);
  }
});
