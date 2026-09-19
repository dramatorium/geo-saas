/**
 * HERO H1'İ KELİMELERİ BİRBİRİNE YAPIŞTIRMIYOR.
 *
 * KRİTİK: BU HATA BU DEPODA İKİ KEZ OLDU, İKİSİ DE CANLIDA YAKALANDI.
 *   1) 2026-08-10, KELİME ARASI: aralık `<span className="w-[0.26em]" />` ile
 *      veriliyordu, yani ekranda boşluk vardı ama METİNDE YOKTU.
 *        textContent -> "Yapay zekâdadominantolun."
 *      Çözüm: span'in İÇİNE kırılmaz boşluk (`\u00A0`) kondu. Düz boşluk
 *      yetmedi, çünkü `inline-block` kendi biçimlendirme bağlamı ve tek
 *      boşluk baştaki/sondaki sayılıp siliniyor.
 *   2) 2026-09-19, SATIR ARASI: başlık tek satırdan iki satıra çıkarıldı ve
 *      satır span'leri arasına hiçbir metin düğümü konmadı.
 *        textContent -> "Yapay zeka görünürlüğünüzüölçün, analiz edin..."
 *      Çözüm: son satır hariç her satırın sonuna `sr-only` boşluk.
 *
 * NEDEN ÖNEMLİ: bu sayfa YAPAY ZEKÂ GÖRÜNÜRLÜĞÜ satıyor ve h1 sayfanın en
 *   güçlü sinyali. Arama motorları, ekran okuyucular ve metin çıkaran LLM
 *   tarayıcıları başlığı bitişik okuyunca hem anahtar kelime eşleşmesi hem
 *   erişilebilirlik gidiyor. Kozmetik değil.
 *
 * UYARI: BU TEST KAYNAK TARIYOR, TARAYICI ÇALIŞTIRMIYOR (süit hermetik).
 *   Korunan şey AYIRICININ VARLIĞI. Gerçek metni doğrulamak istiyorsan
 *   canlıda `document.querySelector('h1').textContent` oku.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HERO = readFileSync(new URL('../landing/src/components/sections/Hero.tsx', import.meta.url), 'utf8');

/** `LINES` dizisindeki satır sayısı (her eleman bir `[{...}]` satırı). */
function satirSayisi() {
  const blok = /const LINES: Parca\[\]\[\] = \[([\s\S]*?)\n\];/.exec(HERO);
  assert.ok(blok, 'LINES dizisi bulunamadı; başlık yapısı değişmişse bu testi de gözden geçir.');
  return [...blok[1].matchAll(/^\s*\[\{/gm)].length;
}

test('⚠️⚠️ KELİME ARASI ayırıcı METİN taşıyor (boş span değil)', () => {
  assert.match(
    HERO, /className="inline-block w-\[0\.26em\]">\{"\\u00A0"\}<\/span>/,
    'Kelime arası span BOŞALTILMIŞ. Ekranda boşluk görünür ama textContent '
    + '"zekâdadominantolun." gibi bitişik çıkar (2026-08-10 canlı ölçümü). '
    + 'Span içindeki `\\u00A0` düz boşlukla DEĞİŞTİRİLEMEZ: inline-block kendi '
    + 'biçimlendirme bağlamı ve tek boşluk sıkıştırılıp siliniyor.',
  );
});

test('⚠️⚠️ ÇOK SATIRLI BAŞLIKTA satır arası ayırıcı var', () => {
  const n = satirSayisi();
  if (n < 2) return; // tek satırlık başlıkta ayırıcıya gerek yok
  assert.match(
    HERO, /li < LINES\.length - 1 && <span className="sr-only"> <\/span>/,
    `Başlık ${n} satır ama satırlar arasında metin düğümü YOK. Satır span'leri `
    + '`block` olduğu için innerText araya satır sonu koyar, textContent KOYMAZ '
    + 've metin çıkaran araçların çoğu textContent okuyor. Son satır hariç her '
    + 'satırın sonuna `sr-only` boşluk koy (2026-09-19 canlı bulgusu).',
  );
});

test('ayırıcı `sr-only`, görünür boşluk DEĞİL', () => {
  const n = satirSayisi();
  if (n < 2) return;
  assert.ok(
    !/<\/span>\s*\{" "\}\s*\n\s*<\/span>\s*\)\)\}\s*<\/h1>/.test(HERO),
    'Satır sonuna düz `{" "}` konmuş. Blok span\'in sonundaki boşluk CSS\'te '
    + 'sıkıştırılıyor ve sorun geri dönüyor; ayrıca satır kutusunun genişliğine '
    + 'katkı verip `text-balance` hesabını bozar. `sr-only` kullan.',
  );
});
