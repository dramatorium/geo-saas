/**
 * RAPOR: PDF HER PAKETTE, AYRINTI ÜÇ KADEMELİ.
 *
 * ⚠️⚠️ İKİ ÜRÜN KARARI (2026-10-05, kullanıcı):
 *    1. "hepsine pdf olarak verilmeli" — PDF düğmesi kilide BAKMIYOR.
 *    2. "büyüme ve diğeri rapor detaylı olmalı" — ayrıntı artık üç kademeli:
 *       ücretsiz ve Başlangıç TEMEL, üstteki iki paket AYRINTILI.
 *
 * ⚠️⚠️ İKİSİ BİRBİRİNİ KESİYOR VE ASIL TUZAK ORADA: PDF herkese açıldığı için
 *    kilitli bulgunun çıktıya sızması artık MÜMKÜN. PDF ekranın kopyası
 *    olmak zorunda; ekranda vermediğimiz şeyi dosyada vermek kademe ayrımını
 *    sessizce delerdi ve kimse fark etmezdi (kusur yalnız ücretsiz hesabın
 *    çıktısında görünür).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPlanLimits, getPaketLimitleri } from '../config/plans.js';

const oku = (yol) => readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8');
const yorumsuz = (m) => m.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');

const RAPOR = oku('panel/08i-rapor.js');
const CSS = oku('public/app.html');

test('⚠️⚠️ PDF DÜĞMESİ KİLİDE BAKMIYOR (her pakette basılıyor)', () => {
  const kod = yorumsuz(RAPOR);
  assert.match(kod, /id="raporPdf"/, 'PDF düğmesi yok');
  /* Düğme şablonda SABİT duruyor; `kilitli` ile sarılsaydı ücretsiz hesapta
     hiç çizilmezdi ve karar sessizce delinirdi. */
  const i = kod.indexOf('id="raporPdf"');
  const once = kod.slice(Math.max(0, i - 400), i);
  assert.ok(!/kilitli\s*\?/.test(once), 'PDF düğmesi kilit koşuluna bağlanmış');
  assert.match(kod, /window\.print\(\)/, 'düğme yazdırmayı çağırmıyor');
});

test('⚠️ PDF düğmesi BİR KEZ bağlanıyor (iki yazdırma penceresi açılmasın)', () => {
  /* `raporEkraniAcildi` her ekran açılışında koşuyor. İşaretsiz bırakılsaydı
     her açılışta bir dinleyici daha eklenir, üçüncü açılışta tek tıklama üç
     yazdırma penceresi açardı. */
  const kod = yorumsuz(RAPOR);
  const i = kod.indexOf('function raporPdfDugmesiniBagla(');
  assert.notEqual(i, -1, 'bağlayıcı yok');
  const govde = kod.slice(i, kod.indexOf('\n}', i));
  assert.match(govde, /dataset\.wired/, 'bağlayıcı idempotent değil');
});

test('⚠️⚠️ YAZDIRMADA SAYFADA YALNIZ RAPOR KALIYOR', () => {
  const blok = CSS.slice(CSS.indexOf('@media print{'));
  assert.ok(blok.startsWith('@media print{'), 'yazdırma bloğu yok');
  const govde = blok.slice(0, blok.indexOf('\n  }') + 4);
  /* Kabuk parçaları çıktıya girmemeli. */
  for (const sinif of ['.sidebar', '.topbar', '.tabbar', '.fab', '.sitefoot']) {
    assert.ok(govde.includes(sinif), `yazdırmada gizlenmeyen kabuk parçası: ${sinif}`);
  }
  /* Rapor DIŞINDAKİ ekranlar kapalı: biri açık kalsaydı çıktı iki raporla
     başlardı (ekranların hepsi aynı kapsayıcıda). */
  assert.match(govde, /\.screen:not\(\[data-screen="rapor"\]\)/,
    'yazdırmada öteki ekranlar kapatılmıyor');
  /* ⚠️ `zoom` kalkmalı: `.okp` ekranda 1,2 ölçekli ve kâğıtta satır taşırıyor. */
  assert.match(govde, /zoom:1/, 'yazdırmada ekran ölçeği sıfırlanmıyor');
  /* PDF düğmesinin kendisi çıktıda olmamalı. */
  assert.ok(govde.includes('#raporPdf'), 'PDF düğmesi çıktıya giriyor');
});

test('⚠️⚠️ KİLİTLİ BULGU ÇIKTIYA SIZAMAZ: PDF ekranın kopyası', () => {
  /* Tek çizici var (`raporCiz`) ve yazdırma onun bastığı DOM'u alıyor; ayrı
     bir "yazdırma sürümü" üretilseydi kilit orada unutulabilirdi. */
  const kod = yorumsuz(RAPOR);
  assert.equal((kod.match(/function raporCiz\(/g) || []).length, 1,
    'ikinci bir rapor çizici eklenmiş: kilit birinde unutulur');
  const i = kod.indexOf('function raporBulguSatiri(');
  const govde = kod.slice(i, kod.indexOf('\n}', i));
  assert.match(govde, /kilitli/, 'bulgu satırı kilidi okumuyor');
  /* Yazdırma kuralları kilitli satırı AÇMAMALI. */
  const blok = CSS.slice(CSS.indexOf('@media print{'));
  assert.ok(!/kilit/i.test(blok.slice(0, blok.indexOf('\n  }') + 4)),
    'yazdırma kuralları kilitli bölüme dokunuyor');
});

test('⚠️⚠️ RAPOR AYRINTISI KENDİ BAYRAĞINDA, `contentDrafts`ta DEĞİL', () => {
  /* Önce panel İÇERİK ÜRETİM hakkına bakıp RAPOR AYRINTISINA karar
     veriyordu; içerik kapısı bir gün değişse rapor sessizce açılacaktı. */
  const kod = yorumsuz(RAPOR);
  const i = kod.indexOf('function raporKilitliMi(');
  const govde = kod.slice(i, kod.indexOf('\n}', i));
  assert.match(govde, /panelOzellikAcik\('raporDetayi'\)/, 'rapor kilidi kendi bayrağını okumuyor');
  assert.ok(!/contentDrafts/.test(govde), 'rapor kilidi hâlâ içerik kotasına bağlı');
});

test('⚠️⚠️ ÜÇ KADEME: ücretsiz + Başlangıç TEMEL, üstteki iki paket AYRINTILI', () => {
  assert.equal(getPlanLimits('FREE').raporDetayi, false, 'ücretsiz pakette ayrıntı açık');
  /* ⚠️ ÜÇ ÜCRETLİ PAKETİN ÜÇÜ DE PRO KADEMESİNDE: ayrımı kademe değil paket
     övergüsü kuruyor. Kademe üzerinden yazılan bir iddia Başlangıç'ı
     AYRINTILI gösterirdi. */
  assert.equal(getPaketLimitleri('PRO', 'baslangic-paketi').raporDetayi, false,
    'Başlangıç paketinde ayrıntı açık kalmış');
  for (const paket of ['yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    assert.equal(getPaketLimitleri('PRO', paket).raporDetayi, true, `${paket}: ayrıntı kapanmış`);
  }
});

test('⚠️ kilitli pakette bulguların SAYISI ve TÜRÜ yine açık', () => {
  /* Kilit bir sayıyı gizliyor, varlığını değil: tersi raporu boş bir reklam
     panosuna çevirirdi. Bu kural 10-05 kademelemesinden SONRA da geçerli ve
     artık iki kademeyi birden ilgilendiriyor (ücretsiz + Başlangıç). */
  const kod = yorumsuz(RAPOR);
  const i = kod.indexOf('function raporCiz(');
  const govde = kod.slice(i, kod.indexOf('\n}\n', i));
  assert.match(govde, /raporSayimKartlari\(/, 'sayım kartları kilitli pakette de basılmıyor');
  assert.match(govde, /kilitli \? Math\.min\(2, /, 'kilitli pakette hiç açık bulgu kalmamış');
});

test('Başlangıç paketi temel raporda yanlışlıkla ücretsiz diye adlandırılmıyor', () => {
  const kod = yorumsuz(RAPOR);
  assert.match(kod, /kilitli \? 'Temel rapor' : 'Ayrıntılı rapor'/);
  assert.match(kod, /Temel raporda bulguların sayısını/);
  assert.doesNotMatch(kod, /ücretli pakette açılıyor/,
    'Başlangıç ücretli olduğu halde ayrıntıları kilitli; bu metin yanlış yükseltme vaadi verir');
});
