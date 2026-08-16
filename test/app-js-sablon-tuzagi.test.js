/**
 * ŞABLON DİZESİ İÇİNDEKİ HTML YORUMUNDA TERS TIRNAK — tekrarlayan üretim hatası.
 *
 * ⚠️⚠️ BU TEST ÜÇ KEZ YAŞANMIŞ BİR KUSURUN KARŞILIĞI, temkin değil.
 *    `public/app.js` ekranları şablon dizeleriyle (`` ` ``) üretiyor. O dizelerin
 *    içine yazılan HTML yorumlarına ters tırnak konulduğunda dize ERKEN KAPANIYOR
 *    ve devamı "etiketli şablon" (tagged template) olarak ayrıştırılıyor.
 *
 * ⚠️⚠️ `node --check` BUNU YAKALAYAMAZ — sonuç sözdizimsel olarak GEÇERLİ kalıyor.
 *    Hata ancak çalışma zamanında `TypeError: "<div class=..." is not a function`
 *    olarak çıkıyor. 2026-08-10'da bu yüzden üretimde TÜM authShell ekranları
 *    (şifremi unuttum · şifre sıfırlama · e-posta doğrulama · yeniden gönder ·
 *    2FA) bomboş açıldı; CI yeşildi.
 *
 * ⚠️ Bu yüzden kural basit ve tavizsiz: app.js'teki HTML yorumlarında ters tırnak
 *    OLMAYACAK. Kod adı yazacaksan tırnaksız yaz (fcard, .okami-auth gibi).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('public/app.js: HTML yorumlarının içinde ters tırnak olmamalı', () => {
  const kaynak = panelKaynagi();
  const suclular = [...kaynak.matchAll(/<!--[\s\S]*?-->/g)]
    .filter((m) => m[0].includes('`'))
    .map((m) => {
      const satir = kaynak.slice(0, m.index).split('\n').length;
      return `app.js:${satir} → ${m[0].slice(0, 80).replace(/\s+/g, ' ')}…`;
    });

  assert.deepEqual(
    suclular,
    [],
    'Şablon dizesi içindeki HTML yorumunda ters tırnak var. Dize erken kapanıp '
      + 'etiketli şablona dönüşür ve ekran çalışma zamanında boş açılır '
      + '(node --check bunu göremez). Kod adlarını tırnaksız yaz:\n' + suclular.join('\n'),
  );
});
