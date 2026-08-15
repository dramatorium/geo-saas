/**
 * Servis edilen kaynakta kişisel künye olmasın (nöbetçi).
 *
 * Panelin derleme adımı YOK: `public/app.js` ve yanındaki betikler tarayıcıya
 * HAM gidiyor. Yani o dosyalardaki her satır "kaynağı görüntüle" ile okunabiliyor.
 * 08-15'te canlıda ölçüldü: `public/app.js` içinde ev adresi + VKN + tam ad
 * geçiyordu (ölü `renderTerms()` fonksiyonunda, üretimde ulaşılamayan kod).
 * Panele giren herkes yasal sayfaya hiç uğramadan adresi okuyabiliyordu.
 *
 * Yasal yükümlülük (6563 s. E-Ticaret K. md.3) YERİNDE: künye yayımlanan
 * sözleşme sayfasında basılıyor (`landing/src/app/sozlesme`, künyeyi
 * `landing/src/lib/kunye.ts`ten okuyor). Orası Next ile derleniyor ve künye
 * yalnız o sayfanın çıktısına giriyor.
 *
 * Aranan değerler kunye.ts'ten OKUNUYOR, buraya elle yazılmıyor: künye
 * değişirse test yeni değeri kovalasın, eskisini değil. Ayrıca bu test
 * dosyasının kendisi adresi içermemiş oluyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kunye = readFileSync(path.join(root, 'landing/src/lib/kunye.ts'), 'utf8');

function kunyeAlani(ad) {
  const m = kunye.match(new RegExp(`${ad}:\\s*"([^"]+)"`));
  return m ? m[1] : null;
}

/* Tarayıcıya ham giden metin uzantıları. Görsel/font aranmıyor. */
const METIN_UZANTILARI = new Set(['.js', '.html', '.css', '.txt', '.json', '.xml', '.svg', '.webmanifest']);

function servisEdilenDosyalar(dizin) {
  const cikti = [];
  for (const ad of readdirSync(dizin)) {
    const tam = path.join(dizin, ad);
    const d = statSync(tam);
    if (d.isDirectory()) { cikti.push(...servisEdilenDosyalar(tam)); continue; }
    if (METIN_UZANTILARI.has(path.extname(ad).toLowerCase())) cikti.push(tam);
  }
  return cikti;
}

test('künye alanları kunye.ts içinden okunabiliyor', () => {
  assert.ok(kunyeAlani('adres'), 'kunye.ts içinde adres alanı bulunamadı; test kör kalır.');
  assert.ok(kunyeAlani('vkn'), 'kunye.ts içinde vkn alanı bulunamadı; test kör kalır.');
});

test('public/ altındaki servis edilen dosyalarda ev adresi ve VKN geçmiyor', () => {
  const adres = kunyeAlani('adres');
  const vkn = kunyeAlani('vkn');
  /* Adres tam metin olarak aranmıyor: parçası da yeter, biçim değişebilir
     ("No: 8 D: 6" yerine "No:8 D:6" gibi). Sokak adı yeterince ayırt edici. */
  const sokak = adres.split(/[,·]/)[0].trim();
  const aranan = [
    { ad: 'kayıtlı adres (sokak)', deger: sokak },
    { ad: 'VKN', deger: vkn },
  ];

  const dosyalar = servisEdilenDosyalar(path.join(root, 'public'));
  assert.ok(dosyalar.length > 5, 'public/ altında beklenenden az dosya tarandı; test kör kalmış olabilir.');

  const bulgular = [];
  for (const dosya of dosyalar) {
    const metin = readFileSync(dosya, 'utf8');
    for (const { ad, deger } of aranan) {
      if (metin.includes(deger)) {
        bulgular.push(`${path.relative(root, dosya)} icinde ${ad} geciyor`);
      }
    }
  }
  assert.deepEqual(bulgular, [],
    'Servis edilen kaynakta kişisel künye var. Bu dosyalar derlenmeden tarayıcıya gidiyor,\n'
    + 'yani içerik "kaynağı görüntüle" ile herkese açık. Künye yalnız Next tarafında\n'
    + '(landing/src/lib/kunye.ts + sozlesme sayfası) durmalı.\n'
    + 'Bulgular:\n  ' + bulgular.join('\n  '));
});
