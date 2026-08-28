/**
 * İLETİŞİM FORMU: E-POSTA YA DA TELEFON — İKİSİNDEN EN AZ BİRİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28, kullanıcı PC tasarım geri bildirimi sayfa 12):
 *    "E-Posta zorunlu olmamalı. Ya telefon (whatsapp) yada email ile
 *     iletişime geçilebilmeli, isteğe bağlı."
 *
 * ⚠️⚠️ BU KURAL ÜÇ HALKAYA BİRDEN DOKUNUYOR ve biri kopunca form SESSİZCE
 *    kırılıyor — üstelik istemci tarafı "gönderdim" diyip backend 400
 *    döndüğü için kusur ancak kullanıcı şikâyet edince görülüyor:
 *      1. istemci doğrulaması (Contact.tsx)  — gevşetilmezse form hiç gitmez
 *      2. `required` niteliği                — kalırsa tarayıcı engeller
 *      3. sunucu doğrulaması (contactController) — gevşetilmezse 400 döner
 *    ⚠️ ÜÇÜNCÜSÜ İKİ AYRI YERDE: `looksLikeEmail` kontrolü VE geçici-e-posta
 *       guard'ı. Guard `validateRegistrationEmail('')` ile boş adresi
 *       geçersiz sayıp telefonla gelen mesajı yine 400'e düşürürdü; ilk
 *       düzeltmede tam bu atlanmıştı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p) =>
  readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');

const SUNUCU = oku('controllers/contactController.js');
const ISTEMCI = oku('landing/src/components/sections/Contact.tsx');

test('⚠️⚠️ SUNUCU: e-posta tek başına zorunlu DEĞİL', () => {
  assert.match(SUNUCU, /if \(!email && !phone\)/,
    'sunucuda "ikisi de boş" kuralı yok: ya e-posta hâlâ zorunlu ya da hiçbiri zorunlu değil');
  assert.match(SUNUCU, /if \(email && !looksLikeEmail\(email\)\)/,
    'biçim denetimi koşulsuz: boş e-posta "geçersiz" sayılıp telefonla gönderimi engeller');
});

test('⚠️⚠️ SUNUCU: geçici e-posta guard\'ı yalnız e-posta VARSA koşuyor', () => {
  /* Bu iddia ayrı bir test çünkü ilk düzeltmede atlandı ve tek başına
     kuralı iptal ediyordu. */
  const at = SUNUCU.indexOf('validateRegistrationEmail(');
  assert.notEqual(at, -1, 'guard çağrısı bulunamadı');
  const once = SUNUCU.slice(Math.max(0, at - 120), at);
  assert.match(once, /data\.email\s*\n?\s*\?/,
    'guard koşulsuz çağrılıyor: boş e-postayla gelen mesaj yine 400 alır');
});

test('⚠️ İSTEMCİ: doğrulama ikisinden birini kabul ediyor', () => {
  assert.match(ISTEMCI, /!eposta && !telefon/,
    'istemcide "ikisi de boş" kuralı yok');
  assert.match(ISTEMCI, /else if \(eposta &&/,
    'biçim denetimi koşulsuz: boş e-posta hata veriyor');
});

test('⚠️ İSTEMCİ: e-posta alanında `required` YOK', () => {
  /* `required` kalırsa tarayıcı formu hiç göndermez ve yukarıdaki üç
     düzeltmenin hiçbiri devreye girmez. */
  const at = ISTEMCI.indexOf('name="email"');
  assert.notEqual(at, -1, 'e-posta alanı bulunamadı');
  const alan = ISTEMCI.slice(at, ISTEMCI.indexOf('/>', at));
  assert.doesNotMatch(alan, /\brequired\b/,
    'e-posta alanı hâlâ `required`: tarayıcı telefonla gönderimi engeller');
});
