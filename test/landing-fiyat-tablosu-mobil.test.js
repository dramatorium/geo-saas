/* ═══════════ FİYAT KARŞILAŞTIRMA TABLOSU: DAR EKRAN ═══════════
 *
 * ⚠️⚠️ SÜTUN SAYISI 2026-10-02'DE 4'TEN 6'YA ÇIKTI (giriş basamağı + özellik
 *    sütunu). 390px'te yatay kaydırma artık zorunlu ve yapışık eksen olmadan
 *    tablo iki soruyu birden cevapsız bırakıyor:
 *      · sağa kaydırınca HANGİ SATIR (özellik adı ekrandan çıkıyor)
 *      · aşağı kaydırınca HANGİ PAKET (sütun başlığı yukarıda kalıyor)
 *    Aynı kural `Pricing.tsx` tarafında zaten vardı; canlı landing
 *    (`YeniLanding.tsx`) ayrı CSS kullanıyor ve orada YOKTU.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(path.join(KOK, 'landing/src/styles/maket/fiyat.css'), 'utf8');
const TSX = readFileSync(path.join(KOK, 'landing/src/components/landing/YeniLanding.tsx'), 'utf8');

/** Bir seçicinin bloğunu döndürür. */
function blok(secici) {
  const i = CSS.indexOf(secici + ' {');
  assert.notEqual(i, -1, `${secici} kuralı yok`);
  return CSS.slice(i, CSS.indexOf('}', i));
}

test('⚠️⚠️ tablo dar ekranda YATAY KAYIYOR', () => {
  assert.match(blok('.fiyat-tablo'), /overflow-x:\s*auto/,
    'kaydırma yok: altı sütun 390px\'e sığmaz ve tablo sayfayı yatay taşırır');
});

test('⚠️⚠️ SÜTUN BAŞLIĞI YAPIŞIK (aşağı kaydırınca hangi pakete bakıldığı kaybolmasın)', () => {
  const b = blok('.fiyat-tablo thead th');
  assert.match(b, /position:\s*sticky/, 'sütun başlığı yapışık değil');
  assert.match(b, /top:\s*0/, 'yapışma noktası yok');
  assert.match(b, /background:/, 'zemin opak değil: altından kayan hücreler başlığın içinden okunur');
});

test('⚠️⚠️ SATIR BAŞLIĞI YAPIŞIK (sağa kaydırınca hangi satıra bakıldığı kaybolmasın)', () => {
  const b = blok('.fiyat-tablo tbody th');
  assert.match(b, /position:\s*sticky/, 'satır başlığı yapışık değil');
  assert.match(b, /left:\s*0/, 'yapışma noktası yok');
  assert.match(b, /background:/, 'zemin opak değil');
  assert.match(b, /min-width:/, 'genişlik sınırı yok: uzun özellik adları tek kelimeye sıkışır');
});

test('⚠️ İKİ EKSENİN KESİŞTİĞİ HÜCRE ikisinin de ÜSTÜNDE', () => {
  /* z-index sırası yanlışsa köşe hücresi kayan satırların altında kalıyor ve
     tablo kaydırılırken o köşede iki metin üst üste biniyor. */
  const kose = blok('.fiyat-tablo thead th:first-child');
  const kosez = Number((kose.match(/z-index:\s*(\d+)/) || [])[1]);
  const basz = Number((blok('.fiyat-tablo thead th').match(/z-index:\s*(\d+)/) || [])[1]);
  const satirz = Number((blok('.fiyat-tablo tbody th').match(/z-index:\s*(\d+)/) || [])[1]);
  assert.ok(kosez > basz && kosez > satirz,
    `köşe hücresi (${kosez}) sütun (${basz}) ve satır (${satirz}) başlıklarının üstünde olmalı`);
});

test('⚠️⚠️ `border-collapse: separate` ŞART (yapışık hücrede kenarlık kaybolur)', () => {
  /* `collapse` ile hücre kenarlıkları tabloya ait olur ve yapışık (sticky)
     hücrede ÇİZİLMEZ: satırlar arası çizgi kaydırırken kayboluyordu. Kenarlık
     bu yüzden hücrelerin kendisine verildi. */
  const b = blok('.fiyat-tablo table');
  assert.match(b, /border-collapse:\s*separate/,
    'collapse kullanılıyor: yapışık başlıkta satır çizgisi çizilmez');
  assert.match(b, /border-spacing:\s*0/, 'separate ile aralık sıfırlanmazsa hücreler arası boşluk doğar');
});

test('⚠️ her satırın hücre sayısı sütun sayısıyla aynı (kayma sessiz olmasın)', () => {
  const i = TSX.indexOf('id="fiyat-karsilastirma"');
  assert.notEqual(i, -1, 'karşılaştırma tablosu bulunamadı');
  const tablo = TSX.slice(i, TSX.indexOf('</table>', i));
  const sutun = (tablo.match(/<th scope="col">/g) || []).length;
  assert.ok(sutun >= 5, `sütun sayısı beklenenden az: ${sutun}`);
  for (const m of tablo.matchAll(/<tr><th scope="row">([^<]+)<\/th>([\s\S]*?)<\/tr>/g)) {
    const hucre = (m[2].match(/<td/g) || []).length;
    assert.equal(hucre, sutun - 1,
      `"${m[1]}" satırı ${hucre} hücre taşıyor, sütun sayısı ${sutun - 1}: tablo kayar ve `
      + 'her satır bir sonraki paketin değerini gösterir');
  }
});
