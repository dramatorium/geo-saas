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
