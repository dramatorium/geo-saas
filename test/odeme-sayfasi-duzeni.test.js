/**
 * `/odeme` sayfasının DÜZEN değişmezleri.
 *
 * ⚠️ Bu sayfanın içeriğinin çoğu BİZİM DEĞİL: kart formunu iyzico kendi
 *    markup'ıyla `#iyzipay-checkout-form` kabına çiziyor ve onun DOM'una kural
 *    yazmak kalıcı olarak kapalı (gerekçe `.sf-kart.tema-koyu` CSS'inde:
 *    denendi, form koyu-üstüne-koyu olup fiilen görünmez oldu). Bizim
 *    kontrolümüzde olan şey ÇERÇEVE: üst bar, başlık, ızgara ve sipariş özeti.
 *    Bu testler yalnız o çerçeveyi kolluyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../public/odeme.html', import.meta.url), 'utf8');

test('⚠️⚠️ başlık IZGARANIN DIŞINDA (iki kolon aynı çizgiden başlasın)', () => {
  /* ÖLÇÜLEN KUSUR (08-19): `.sf-baslik` sol kolonun İÇİNDEYDİ. Sipariş özetinin
     üst kenarı başlıkla hizalanıyor, kart formu ise ~78px aşağıdan başlıyordu;
     ekranda iki sütun kaymış görünüyordu. Başlık kendi satırına alınınca ikisi
     de aynı çizgiden başlıyor.
     ⚠️ Mobilde de doğru sonucu veriyor: ızgara tek kolona düşüp `.oz-kutu`
        `order:-1` ile öne geçiyor, sıra "başlık → özet → kart formu" oluyor. */
  const baslikAt = HTML.indexOf('<div class="sf-baslik">');
  const izgaraAt = HTML.indexOf('<div class="sf-grid">');
  assert.ok(baslikAt !== -1 && izgaraAt !== -1, 'başlık ya da ızgara bulunamadı');
  assert.ok(
    baslikAt < izgaraAt,
    'başlık ızgaranın İÇİNE geri konmuş: sipariş özeti ile kart formu farklı yükseklikte başlar.',
  );
});

test('⚠️ sipariş özetinde özellik listesi ile fiyat satırları AYRILMIŞ', () => {
  /* İkisi farklı türde bilgi ve arada hiçbir sınır yokken "Öncesi ve sonrası
     ölçümü" ile "Liste fiyatı" tek bir liste gibi okunuyordu. */
  const kural = HTML.match(/\.oz-ozellik\{[^}]*\}/);
  assert.ok(kural, '.oz-ozellik kuralı bulunamadı');
  assert.match(kural[0], /border-bottom\s*:/, 'özellik listesi ile fiyat satırları arasında ayırıcı yok');
});

test('⚠️ vazgeç bağlantısı EYLEM gibi görünüyor', () => {
  /* Düz, soluk bir metin etiket gibi okunuyordu ve ödemeden vazgeçmek isteyen
     kullanıcı çıkışı göremiyordu. `--faint` en soluk jeton; bağlantı için değil. */
  const kural = HTML.match(/\.sf-geri\{[^}]*\}/);
  assert.ok(kural, '.sf-geri kuralı bulunamadı');
  assert.ok(!/color:var\(--faint\)/.test(kural[0]), 'vazgeç bağlantısı en soluk jetonu kullanıyor');
  assert.match(HTML, /\.sf-geri::before\{[^}]*content\s*:\s*"←"/, 'geri okunun görsel işareti yok');
});

test('⚠️⚠️ iyzico`nun DOM`una kural YAZILMIYOR', () => {
  /* Kalıcı karar (`31e56b1` geri alındı): iyzico'nun torunlarına renk/zemin
     kuralı vermek formu fiilen görünmez yaptı. Karartma TEK bir `filter` ile,
     BİZİM kabımızda yapılıyor; o hiçbir şeyi gizleyemez ya da taşıyamaz. */
  assert.match(HTML, /\.sf-kart\.tema-koyu\{\s*filter:invert\(/, 'koyu kaplama filtresi kaybolmuş');
  for (const kotu of ['#iyzipay-checkout-form ', '.sf-kart *', '.sf-kart >']) {
    assert.ok(!HTML.includes(`${kotu}{`), `iyzico DOM'una kural yazılmış: ${kotu}`);
  }
});

test('üst bar ile içerik AYNI sol hizada', () => {
  /* Logo ile başlık aynı çizgide durmazsa sayfa iki parça gibi görünür. */
  const bar = HTML.match(/\.sf-bar-ic\{[^}]*max-width:(\d+)px/);
  const wrap = HTML.match(/\.sf-wrap\{[^}]*max-width:(\d+)px/);
  assert.ok(bar && wrap, 'genişlik kuralları bulunamadı');
  assert.equal(bar[1], wrap[1], 'üst bar ile içerik farklı genişlikte: logo ve başlık hizası kayar');
});

/* ═══════════ KOYU KAPLAMA: TEK SAYI, İKİ UÇ ═══════════ */

/** WCAG bağıl parlaklık (gri için tek kanal yeter, yine de tam formül). */
function parlaklik(v) {
  const s = v / 255;
  const k = s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  return 0.2126 * k + 0.7152 * k + 0.0722 * k;
}
function kontrast(a, b) {
  const [x, y] = [parlaklik(a), parlaklik(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** CSS'teki `invert(a)` değeri. */
function invertDegeri() {
  const m = HTML.match(/\.sf-kart\.tema-koyu\{\s*filter:invert\(([\d.]+)\)/);
  assert.ok(m, 'koyu kaplama filtresi bulunamadı');
  return Number(m[1]);
}

test('⚠️⚠️ koyu kaplama İKİ UCU birden koruyor (zemin + metin)', () => {
  /* ⚠️⚠️ TEK SAYI İKİ ŞEYİ BİRDEN BELİRLİYOR ve ters yönde: `invert(a)` beyazı
     `255*(1-a)`, siyahı `255*a` yapıyor. Zemin AÇILDIKÇA metin KOYULAŞIR, yani
     kontrast iki uçtan birden erir. Değeri "biraz açalım" diye elle oynatmak,
     kart formunun metnini sessizce okunmaz hâle getirebilir; bu ekranda
     kullanıcı kart numarası yazıyor.
     Bu yüzden nöbetçi sayıyı değil SONUCU ölçüyor. */
  const a = invertDegeri();
  const zemin = Math.round(255 * (1 - a));   // iyzico'nun beyazı → kart zemini
  const metin = Math.round(255 * a);         // iyzico'nun siyah metni → metin
  const oran = kontrast(metin, zemin);
  assert.ok(
    oran >= 7,
    `kart formunda metin/zemin kontrastı ${oran.toFixed(2)}:1 (invert(${a}) → zemin #${zemin.toString(16)}, `
    + `metin #${metin.toString(16)}). AAA eşiği 7; burada kullanıcı kart numarası yazıyor, AA yetmez.`,
  );
});

test('⚠️ kart zemini SİPARİŞ ÖZETİ kutusuyla aynı tonda', () => {
  /* Kullanıcı isteği (08-19): kart formu sayfa zemini (#1b1b1e) tonundaydı,
     sipariş özeti kutusunun tonuna (`--inset`) çekildi. İkisi ayrışırsa ekranda
     üç ayrı koyu ton olur ve düzen dağılır.
     ⚠️ `invert` NÖTR gri veriyor; hedefin mavi tonu yakalanamıyor (gri üstünde
        `hue-rotate` etkisiz). Kanal başına 6 birim tolerans o yüzden. */
  const hedef = HTML.match(/--inset:\s*#([0-9a-f]{6})/i);
  assert.ok(hedef, '--inset jetonu bulunamadı');
  const beklenen = parseInt(hedef[1].slice(0, 2), 16);
  const gercek = Math.round(255 * (1 - invertDegeri()));
  assert.ok(
    Math.abs(gercek - beklenen) <= 6,
    `kart zemini #${gercek.toString(16)}, sipariş özeti #${hedef[1]}: iki koyu ton ayrışmış`,
  );
});
