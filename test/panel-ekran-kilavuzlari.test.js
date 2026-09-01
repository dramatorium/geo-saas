import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { panelKaynagi } from './helpers/panelKaynak.js';

/* ═══════ EKRAN KILAVUZLARI NÖBETÇİSİ (09-01) ═══════
   Kullanıcı isteği: her ekranın başlığında bilgi düğmesi, tıklayınca o
   ekrana ÖZEL kılavuz. Bu süit üç kırılma biçimini kilitler:
   1. KAPSAM: markup'a giren müşteri ekranı kılavuzsuz kalamaz.
   2. SİLİNME: başlık metni textContent ile yazılırsa düğme siliniyordu
      (09-01'de ölçüldü); o desen geri gelemez.
   3. STİL KAPSAMI: kılavuz ortüsü body'ye ekleniyor; seçicileri .okp
      önekiyle yazmak onları İŞLEVSİZ bırakıyordu (09-01'de ölçüldü:
      kart stilsiz akmış, telefonda 82px taşma). */

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');

const KILAVUZ = oku('panel/03-kilavuz.js');
const HTML = oku('public/app.html');

function kilavuzAnahtarlari() {
  const blok = KILAVUZ.slice(KILAVUZ.indexOf('var KILAVUZLAR'), KILAVUZ.indexOf('var _kilavuzTetik'));
  return [...blok.matchAll(/^  ([a-z]+): \{/gm)].map((m) => m[1]);
}

test('kılavuz kapsamı: markup + yönetim ekranlarının hepsi kılavuzlu', () => {
  /* Ekran listesi elle değil MARKUP'tan: yeni ekran eklenince bu test onu
     kendiliğinden ister. Ekranların çoğu app.html'de değil panel
     şablonlarında (05 hero'ları, 07 admin) tanımlı; o yüzden iki kaynak
     birlikte taranıyor. Bilinçli hariçler:
     - rehber: kendisi zaten kılavuz ekranı; kılavuzun kılavuzu olmaz.
     - soon: "yakında" yer tutucusu, anlatacak kontrolü yok. */
  const kaynak = HTML + panelKaynagi();
  const markup = [...kaynak.matchAll(/data-screen="([a-z]+)"/g)].map((m) => m[1]);
  const beklenen = new Set(markup.filter((e) => e !== 'rehber' && e !== 'soon'));
  const olan = new Set(kilavuzAnahtarlari());
  const eksik = [...beklenen].filter((e) => !olan.has(e));
  const fazla = [...olan].filter((e) => !beklenen.has(e));
  assert.deepEqual(eksik, [], 'kılavuzu olmayan ekran(lar) var');
  assert.deepEqual(fazla, [], 'markup\'ta olmayan ekrana kılavuz yazılmış (ölü kayıt)');
  assert.ok(beklenen.size >= 12, 'ekran listesi şüpheli küçük: ' + beklenen.size);
});

test('her kılavuz kaydı dolu: başlık + özet + en az 1 bölüm, bölümlerde madde', () => {
  for (const a of kilavuzAnahtarlari()) {
    const bas = KILAVUZ.indexOf('  ' + a + ': {');
    const son = KILAVUZ.indexOf('\n  },', bas);
    const kayit = KILAVUZ.slice(bas, son);
    assert.match(kayit, /baslik: '[^']{8,}'/, a + ': başlık eksik/kısa');
    assert.match(kayit, /ozet: '[^']{20,}'/, a + ': özet eksik/kısa');
    const bolum = [...kayit.matchAll(/\{ t: '[^']+', m: \[/g)].length;
    assert.ok(bolum >= 1, a + ': hiç bölüm yok');
    const madde = [...kayit.matchAll(/^        '/gm)].length;
    assert.ok(madde >= 2, a + ': maddeler şüpheli az (' + madde + ')');
  }
});

test('başlık güncellemesi düğmeyi silemez: greet h1 yazımı metin düğümüyle', () => {
  const veri = yorumsuz(oku('panel/06-veri.js'));
  const i = veri.indexOf(".querySelector('.greet h1')");
  assert.ok(i > -1, 'greet h1 seçimi kayıp');
  const pencere = veri.slice(i, i + 600);
  assert.ok(!/h1\.textContent\s*=/.test(pencere),
    'h1.textContent yazımı geri gelmiş; kılavuz düğmesini siler (09-01 ölçümü)');
  assert.match(pencere, /nodeValue|createTextNode/, 'metin-düğümü güncellemesi kayıp');
});

test('düğme takma çağrıları: wire başında + yönetim ekranı enjekte edilince', () => {
  const gb = yorumsuz(oku('panel/05-genel-bakis.js'));
  const cagri = [...gb.matchAll(/kilavuzDugmeleriniTak\(document\)/g)].length;
  assert.equal(cagri, 2, 'takma çağrısı ' + cagri + ' yerde; wireOverview + admin enjeksiyonu = 2 olmalı');
  const adminIdx = gb.indexOf('adminScreenHtml());');
  assert.ok(adminIdx > -1 && gb.slice(adminIdx, adminIdx + 300).includes('kilavuzDugmeleriniTak'),
    'yönetim ekranı enjekte edildikten sonra düğme takılmıyor');
});

test('kılavuz stilleri body kapsamında: ortu seçicileri .okp öneksiz + z-index 160 + telefon sheet', () => {
  assert.ok(HTML.includes('.klv-ortu{ position:fixed;'), 'ortu kuralı kayıp');
  /* Yorumsuz taranıyor: stil bloğunun kendi UYARI yorumu hatayı örnek
     olarak anlatıyor ve o örnek kural sanılmamalı. */
  const HTMLy = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.okp \.klv-(ortu|kart|bas|kapat|ozet|icerik|b|l)\b/.test(HTMLy),
    'ortu/kart seçicisine .okp öneki dönmüş; body\'deki ortuyle eşleşmez (09-01 ölçümü)');
  assert.match(HTML, /\.klv-ortu\{[^}]*z-index:160/, 'ortu z değeri 160 değil');
  const mobil = HTML.slice(HTML.indexOf('Telefonda kılavuz alttan'));
  assert.match(mobil.slice(0, 400), /\.klv-ortu\{ align-items:flex-end/, 'telefon sheet hizası kayıp');
  /* Düğme .okp İÇİNDE kalır; onun önekli kuralı ve 44px dokunma genişletmesi. */
  assert.ok(HTML.includes('.okp .klv-ac{'), 'düğme kuralı kayıp');
  assert.match(HTML, /\.okp \.klv-ac::after\{[^}]*inset:calc\(-10px\/1\.2\)/, 'dokunma genişletmesi kayıp');
});

test('Escape yalnız kılavuzu kapatır ve olayı diğer kapanışlara taşımaz', () => {
  const govde = yorumsuz(KILAVUZ);
  const i = govde.indexOf("e.key !== 'Escape'");
  assert.ok(i > -1, 'Escape dinleyicisi kayıp');
  assert.ok(govde.slice(i, i + 300).includes('stopImmediatePropagation'),
    'stopImmediatePropagation kayıp: tek Escape kılavuzla birlikte çekmeceyi de kapatır');
});

test('kılavuz metinleri sade dil kuralına uyar (görünür jargon yok)', () => {
  /* Kılavuz metinleri şablon değil düz string; gorunen-dil-sade süitinin
     >x< tarayıcısı onları göremiyor. Burada dosyanın yorumsuz gövdesi
     taranıyor; istisnalar orada olduğu gibi maskeleniyor. */
  const govde = yorumsuz(KILAVUZ)
    .replace(/Tenant ID/g, '□').replace(/Edge Anahtar\S*/g, '□');
  const YASAK = /\b(injector|boost|verdict|lift|deploy|prompt|workspace|SERP|revision|enjeksiyon|tenant|SoV)\b|atıf/i;
  const m = govde.match(YASAK);
  assert.equal(m, null, 'kılavuzda görünür jargon: ' + (m && m[0]));
});
