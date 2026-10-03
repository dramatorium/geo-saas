/**
 * SİHİRBAZ ADIM RAYI, TASARIM REFERANSININ C KALIBINDA.
 *
 * ⚠️⚠️ NE DEĞİŞTİ. Ray içeriğin ÜSTÜNDE yatay bir şeritti; referansta SOLDA ve
 *    DİKEY, her adım daire + başlık + ALT DEĞER taşıyor (girilen şey), yani
 *    kullanıcı geri dönmeden ne yazdığını görüyor.
 *
 * ⚠️⚠️ ÖNİZLEME SÜTUNU YAPILMADI, BİLEREK. Referansın üçüncü sütunu ajanın
 *    kurallarının canlı özeti; bizim sihirbazımızda kurulan şey bir kural seti
 *    değil, bir site kaydı. Özetlenecek bir şey uydurmak ekrana boş bir kutu
 *    koymak olurdu.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const CEKIRDEK = oku('panel/00-cekirdek.js');
const SIHIRBAZ = oku('panel/01-sihirbaz.js');
const CSS = oku('public/app.html');

const RAY = (() => {
  const i = CEKIRDEK.indexOf('function wizardProgress()');
  assert.notEqual(i, -1, 'wizardProgress bulunamadı');
  return CEKIRDEK.slice(i, CEKIRDEK.indexOf('\n}\n', i));
})();

test('⚠️⚠️ RAY DİKEY ve içerikle YAN YANA', () => {
  assert.match(SIHIRBAZ, /class="onb-duzen"/, 'iki sütunlu kap yok: ray içeriğin üstünde kalır');
  const i = CSS.indexOf('.okami-onb .onb-duzen{');
  assert.notEqual(i, -1, 'iki sütun kuralı yok');
  assert.match(CSS.slice(i, CSS.indexOf('}', i)), /grid-template-columns:minmax/, 'düzen iki sütun değil');
  const j = CSS.indexOf('.okami-onb .onb-stepper{');
  assert.match(CSS.slice(j, CSS.indexOf('}', j)), /flex-direction:column/, 'adım listesi dikey değil');
});

test('⚠️⚠️ ÇİZGİ TAMAMLANANLAR ARASINDA RENKLİ (ilerlemeyi çizgi de söylüyor)', () => {
  /* Referans F2-3: çizgi de ilerlemeyi gösteriyor, yalnız daireler değil. */
  assert.match(CSS, /\.okami-onb \.stp\.done:not\(:last-child\)::after\{ background:var\(--cyan\)/,
    'tamamlanan adımlar arası çizgi renklenmiyor');
  const i = CSS.indexOf('.okami-onb .stp:not(:last-child)::after{');
  const kural = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(kural, /width:2px/, 'çizgi dikey değil: yatay şeridin kuralı kalmış');
});

test('⚠️⚠️ ALT DEĞERLER GERÇEK DURUMDAN, metin uydurulmuyor', () => {
  assert.match(RAY, /const altDeger = \(label\)/, 'alt değer üreticisi yok');
  /* Her alt değer sihirbazın KENDİ durumundan okunuyor. */
  for (const alan of ['normalizedUrl', 'businessName', 'selectedCompetitorUrls']) {
    assert.ok(RAY.includes(`w.${alan}`), `alt değer ${alan} alanını okumuyor`);
  }
  /* ⚠️ GİRİLMEMİŞ ADIMIN ALT SATIRI HİÇ ÇİZİLMİYOR: boş bir satır
     "girildi ama boş" izlenimi verirdi. */
  assert.match(RAY, /deger \? `<span class="sv">/, 'boş alt değer de çiziliyor');
  /* ⚠️ Alt değer yalnız TAMAMLANAN adımda: aktif adımın değeri henüz
     girilmedi, göstermek yanlış olur. */
  assert.match(RAY, /durum === 'done' \? altDeger\(label\) : ''/, 'alt değer tamamlanmamış adımda da yazılıyor');
});

test('⚠️ SINIF ADLARI DEĞİŞMEDİ (mevcut kurallar ve nöbetçiler kopmuyor)', () => {
  for (const sinif of ['onb-stepper', 'stp', 'sd', 'sl']) {
    assert.ok(RAY.includes(sinif), `sınıf kaybolmuş: ${sinif}`);
  }
});

test('⚠️⚠️ DAR EKRANDA ESKİ YATAY ŞERİT GERİ GELİYOR', () => {
  /* Dikey ray 880px altında içeriği 170px'lik bir sütuna sıkıştırıyordu. */
  const i = CSS.indexOf('@media(max-width:880px){\n        .okami-onb .onb-duzen');
  assert.notEqual(i, -1, 'dar ekran kuralı yok: sihirbaz telefonda iki sütun kalır');
  const blok = CSS.slice(i, CSS.indexOf('\n      }', i));
  assert.match(blok, /grid-template-columns:1fr/, 'dar ekranda düzen tek sütuna inmiyor');
  assert.match(blok, /flex-direction:row/, 'dar ekranda şerit yatayına dönmüyor');
  /* Yatay şeritte alt değer için yer yok. */
  assert.match(blok, /\.sv\{ display:none/, 'dar ekranda alt değer gizlenmiyor: şerit taşar');
});

test('⚠️ ADIM SAYACI GERÇEK AKTİF ADIMDAN (sabit sayı değil)', () => {
  assert.match(RAY, /const aktifSira = labels\.findIndex/, 'aktif adım hesaplanmıyor');
  assert.match(RAY, /Adım \$\{aktifSira >= 0 \? aktifSira \+ 1 : 1\} \/ \$\{labels\.length\}/,
    'adım sayacı sabit ya da liste uzunluğundan bağımsız');
});
