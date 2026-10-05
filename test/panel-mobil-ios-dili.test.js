/**
 * MOBİL PANEL · iOS GRUPLANMIŞ LİSTE DİLİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-10-05, kullanıcı kararı). "Mobil paneli de modernize
 *    et layout" isteğine dört yön sunuldu ve **iOS yerel uygulama dili**
 *    seçildi: büyük başlık, bölüm etiketi, kart yerine gruplanmış blok.
 *    Plan: `docs/referans/panel-tasarim/MOBIL-IOS-DILI.md`.
 *
 * ⚠️⚠️ BU TUR BİR ONARIM DEĞİL, YÖN KARARI. Önce ölçüldü ve düzen sağlıklıydı
 *    (hero 87px, ilk kart y=125, sayfa 2,9 ekran, yatay taşma yok). Bu not
 *    gerekçenin dürüst kalması için: "eski düzen bozuktu" demiyoruz.
 *
 * ⚠️ İKİ ESKİ KARAR BİLEREK ÇEVRİLDİ; ikisi de burada kilitli ki sessizce
 *    geri dönmesinler ya da gerekçesiz değiştirilmesinler.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(path.join(KOK, 'public/app.html'), 'utf8');
const BLOK_BAS = CSS.indexOf('MOBİL PANEL · iOS GRUPLANMIŞ LİSTE DİLİ');
const BLOK = BLOK_BAS === -1 ? '' : CSS.slice(BLOK_BAS);

test('⚠️⚠️ iOS dili bloğu EN SONDA (önceki telefon kuralları onu ezmesin)', () => {
  assert.notEqual(BLOK_BAS, -1, 'iOS dili bloğu yok');
  /* Telefon kurallarının bir kısmı dosyanın çok yukarısında ve aynı
     özgüllükte (`.card` üç ayrı yerde). Yukarı taşınırsa sessizce ezilir;
     bu depoda aynı sıra tuzağı sekiz kez çıktı. */
  /* ⚠️ KENDİ KURALIMIZI SAYMIYORUZ: iOS bloğu da bir `.okp .card{` yazıyor
     ve `lastIndexOf` onu buluyordu; iddia kendi kendini ölçüp hep kırmızı
     yanıyordu. Ölçüt, BLOKTAN ÖNCEKİ son kart kuralı. */
  const oncekiler = CSS.slice(0, BLOK_BAS);
  const sonCard = oncekiler.lastIndexOf('.okp .card{');
  assert.notEqual(sonCard, -1, 'önceki kart kuralı bulunamadı');
  assert.ok(BLOK_BAS > sonCard,
    'iOS bloğu önceki `.okp .card` kuralından ÖNCE: kart dönüşümü sessizce eziliyor');
});

test('⚠️⚠️ MASAÜSTÜ DEĞİŞMİYOR: bütün kurallar telefon bloğunda', () => {
  const medya = BLOK.indexOf('@media (max-width:672px){');
  assert.notEqual(medya, -1, 'iOS dili telefon bloğuna alınmamış');
  /* Blok başlığı ile medya sorgusu arasında kural olmamalı. */
  const once = BLOK.slice(0, medya);
  assert.ok(!/\.okp[^*\n]*\{/.test(once.replace(/\/\*[\s\S]*?\*\//g, '')),
    'telefon kapısının ÖNÜNDE kural var: masaüstü de değişir');
});

test('⚠️⚠️ BÜYÜK BAŞLIK TEK KURAL, EKRAN LİSTESİ DEĞİL', () => {
  /* Liste yazılsaydı yeni bir ekran eklendiğinde sessizce küçük başlıkla
     kalırdı. Genel Bakış hariç çünkü oradaki `h1` ekran adı değil, bir
     selamlama ("Tekrar hoş geldin"); blanket kural renkli bloğun ortasına
     koyu bir selamlama düşürmüştü (telefonda görüldü). */
  assert.match(BLOK, /\.okp:not\(\[data-ekran="overview"\]\) \.greet h1\{/,
    'büyük başlık kuralı tek seçiciye indirilmemiş');
  assert.ok(!/display:block !important/.test(BLOK),
    '`!important` ile blanket açma geri gelmiş: Genel Bakış\'ın selamlaması büyük başlık olur');
});

test('⚠️⚠️ ÖLÇÜ SATIRI TEK SIRADA (delta değerin yanında)', () => {
  /* İlk yazımda `.foot` ikinci şebeke satırındaydı ve her ölçü satırı 76px'e
     çıkıyordu: üç satır tek başına 228px yiyordu. Değerin yanına alınınca
     168px'e indi (telefonda ölçüldü). */
  assert.match(BLOK, /\.kpi \.num\{ grid-column:3; grid-row:1; \}/, 'değer ilk satırda değil');
  assert.match(BLOK, /\.kpi \.foot\{\s*grid-column:4; grid-row:1;/, 'delta ikinci satıra düşüyor');
  /* Dördüncü sütun AÇILIYOR: delta için değerin hücresine girmek yerine
     kendi sütunu. */
  assert.match(BLOK, /grid-template-columns:auto minmax\(0,1fr\) auto auto;/,
    'delta için dördüncü sütun açılmamış');
});

test('⚠️ SPARKLINE TELEFONDA GİZLİ, DELTA KALIYOR', () => {
  /* 96px'lik çizgi satırda değerle yarışıyor ve iOS liste satırlarında
     grafik yok. Delta KALIYOR çünkü o bir SAYI, süs değil. */
  assert.match(BLOK, /\.kpi \.spark\{ display:none; \}/, 'sparkline satırda duruyor');
  assert.ok(!/\.kpi \.delta\{ display:none/.test(BLOK), 'delta da gizlenmiş: satır sayıyı kaybeder');
});

test('⚠️⚠️ MARKUP DEĞİŞMEDİ: dönüşüm `display:contents` ile', () => {
  /* `.top` kutusu çözülüyor ve `.lbl` ile `.ic` doğrudan satırın şebekesine
     giriyor. Markup'a dokunmadan satır kurmanın tek yolu bu; binder'lara
     dokunmamak da bu turun kuralı. */
  assert.match(BLOK, /\.kpi \.top\{ display:contents; \}/,
    '`display:contents` yok: satır kurmak için markup değiştirilmiş olmalı');
});

test('⚠️ PLAN BELGESİ DURUYOR ve ölçümü kaydediyor', () => {
  const plan = readFileSync(path.join(KOK, 'docs/referans/panel-tasarim/MOBIL-IOS-DILI.md'), 'utf8');
  assert.match(plan, /ÖNCE ÖLÇÜLDÜ/, 'plan ölçümü kaydetmiyor');
  assert.match(plan, /yön kararı/, 'planın "onarım değil" notu düşmüş');
  assert.match(plan, /Masaüstü DEĞİŞMİYOR/i, 'masaüstü kuralı plandan düşmüş');
});
