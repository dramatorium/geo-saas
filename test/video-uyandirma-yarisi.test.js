import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * NÖBETÇİ: kaydırmayla sürülen video KENDİ KENDİNE oynamasın.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-09, kullanıcı iPhone'da bildirdi: "bazen mobilde
 *    hero arka planı kendi kendine oynuyor"). Bu videoların sözleşmesi
 *    "`play()` edilmez, kareler kaydırmadan sürülür". Tek istisna iOS için
 *    yazılan UYANDIRMA: bir kez `play()` + hemen `pause()`.
 *    Hata oradaydı: `hazir` ancak `await` bittikten SONRA true oluyordu, yani
 *    bekleme süresince gelen her tetik (dokunma, tekerlek, sekme görünürlüğü)
 *    kapıdan geçip bir `play()` daha çağırıyordu. A'nın `pause()`u ile B'nin
 *    `play()`i sıralanınca video yeniden başlıyor ve B'nin sözü gecikirse
 *    serbestçe oynuyordu. "Arada bir" olması yarışın doğası.
 *
 * ⚠️⚠️ MUTASYONLA ÖLÇÜLDÜ (Chrome, 390x844, canlı derleme): ikinci hat
 *    kaldırılınca dışarıdan bir `play()` çağrısı videoyu SERBEST bırakıyor ve
 *    kaydırma sıfırken kare 38 -> 66 -> 121 ilerliyor. Hat yerindeyken
 *    `paused` true kalıyor ve kare 38'de duruyor.
 *
 * ⚠️ İDDİALAR KAYNAKTAN: bu depoda testler tarayıcısız koşuyor. Davranış
 *    ölçümü commit notunda; burada tutulan şey İKİ HATTIN DA yerinde olması.
 */
describe('video uyandırma: kendi kendine oynama koruması', () => {
  const kaynak = readFileSync('landing/src/lib/videoUyandirma.ts', 'utf8');
  /* Yorumları at: iddialar GERÇEK kod üzerinde kurulsun (bu dosyada gerekçe
     yorumları da aynı kelimeleri içeriyor). */
  const kod = kaynak.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  test('birinci hat: aynı anda tek uyandırma (uçuşta bayrağı)', () => {
    assert.match(kod, /let ucusta = false;/, 'uçuş bayrağı yok');
    assert.match(
      kod,
      /if \(iptal \|\| hazir\.current \|\| ucusta\) return;\s*\n\s*ucusta = true;/,
      'kapı `ucusta`yı okumuyor ya da hemen kapatmıyor: eşzamanlı `play()` yine mümkün',
    );
  });

  test('bayrak `finally` ile bırakılıyor (ilk red kapıyı kilitlemesin)', () => {
    /* `catch` içinde bırakmak yetmez: başarı dalında da bırakılmalı ve
       `iptal` erken dönüşü de bayrağı bırakmalı. Tek doğru yer `finally`. */
    assert.match(kod, /\}\s*finally\s*\{\s*ucusta = false;\s*\}/,
      '`ucusta` `finally` ile bırakılmıyor: bir red sonrası yeniden deneme kapısı kalıcı kapanır');
  });

  test('ikinci hat: uyandıktan sonra oynatma anında durduruluyor', () => {
    assert.match(kod, /const oynamayiDurdur = \(\) => \{\s*\n?\s*if \(hazir\.current && !v\.paused\) v\.pause\(\);/,
      'oynatmayı durduran ikinci hat yok ya da koşulu değişmiş');
    for (const olay of ['play', 'playing']) {
      assert.ok(
        kod.includes(`v.addEventListener("${olay}", oynamayiDurdur)`),
        `\`${olay}\` olayı dinlenmiyor: tarayıcının kendi başlattığı oynatma yakalanmaz`,
      );
      assert.ok(
        kod.includes(`v.removeEventListener("${olay}", oynamayiDurdur)`),
        `\`${olay}\` dinleyicisi temizlikte sökülmüyor`,
      );
    }
  });

  test('⚠️ ikinci hat UYANDIRMAYI engellemiyor (koşul `hazir` bekliyor)', () => {
    /* Koşulsuz bir duraklatıcı, uyandırmanın kendi `play()`ini de anında
       keserdi ve iOS'ta kare hiç boyanmazdı; yani düzeltmek istediği şeyden
       daha büyük bir hata olurdu. */
    assert.ok(
      !/const oynamayiDurdur = \(\) => \{\s*\n?\s*v\.pause\(\);/.test(kod),
      'duraklatıcı koşulsuz: uyandırmanın kendi oynatmasını da keser',
    );
  });
});
