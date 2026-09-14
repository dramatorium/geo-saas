import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * NÖBETÇİ: `.band` katmanda kalsın, yoksa `pt-*`/`pb-*` SESSİZCE ölür.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-09 ölçümü). `.band { padding-block: ... }` globals'ta
 *    KATMANSIZ yazılmıştı. Katmansız CSS, Tailwind'in `@layer utilities`
 *    yardımcılarını yeniyor; sonuçta `band` taşıyan bir bölüme verilen dolgu
 *    yardımcısı hiçbir şey yapmıyordu. Belirti sessiz: `#nasil` bölümü aylardır
 *    `pb-0` yazıyordu ama hesaplanmış padding-bottom 96px'ti.
 *    Aynı tuzak bu dosyada bir kez daha yaşandı (globals'taki `@layer base`
 *    notu onun kalıntısı), yani tekrar eden bir hata sınıfı.
 *
 * ⚠️ İDDİA KAYNAKTAN, TARAYICIDAN DEĞİL: test kümesi tarayıcısız koşuyor.
 *    Burada tutulan şey kuralın KATMANDA olması; hesaplanmış piksel değeri
 *    tarayıcı ölçümüne ait ve commit notlarında duruyor.
 */
describe('landing: .band katmanda mı', () => {
  const css = readFileSync('landing/src/app/globals.css', 'utf8');
  const yorumsuz = css.replace(/\/\*[\s\S]*?\*\//g, '');

  /** `@layer ... { ... }` bloklarını süzer, geriye KATMANSIZ CSS kalır. */
  function katmansiz(metin) {
    let kalan = '';
    let i = 0;
    for (;;) {
      const m = /@layer[^{]*\{/g;
      m.lastIndex = i;
      const bul = m.exec(metin);
      if (!bul) {
        kalan += metin.slice(i);
        return kalan;
      }
      kalan += metin.slice(i, bul.index);
      let derinlik = 1;
      let j = m.lastIndex;
      while (j < metin.length && derinlik > 0) {
        if (metin[j] === '{') derinlik += 1;
        else if (metin[j] === '}') derinlik -= 1;
        j += 1;
      }
      i = j;
    }
  }

  test('`.band` kuralı katmansız CSS`te DEĞİL', () => {
    const disarda = katmansiz(yorumsuz);
    assert.ok(
      !/\.band\s*\{/.test(disarda),
      '`.band` katmansız yazılmış: `band` taşıyan bölümlerde `pt-*`/`pb-*` sessizce çalışmaz',
    );
    /* Kural KAYBOLMASIN da: katmana taşınırken silinmiş olmasın. */
    assert.ok(/\.band\s*\{[^}]*padding-block/.test(yorumsuz), '`.band` kuralı hiç yok');
  });

  test('panel turu bölümü dolgu yardımcılarını hâlâ taşıyor', () => {
    /* Bu iddia yukarıdakini ANLAMLI kılıyor: kural katmana alındı çünkü bu
       bölüm dolguyu yardımcıyla veriyor. Yardımcılar kalkarsa katman
       düzeltmesi de sebepsiz kalır ve bir sonraki kişi geri alabilir. */
    const sonuc = readFileSync('landing/src/components/sections/Sonuc.tsx', 'utf8');
    const bolum = sonuc.slice(sonuc.indexOf('id="nasil"') - 200, sonuc.indexOf('id="nasil"') + 40);
    /* ⚠️ 2026-09-12: kullanıcı hero ile panel arasındaki boşluğu adım adım
       sıfırlattı (`pt-[50svh] md:pt-[100svh]` -> `pt-0`). Sonra tur Anlat
       bloğunun içine taşındı. Testin amacı değişmedi: bölüm dolguyu hâlâ
       yardımcı sınıflarla veriyor, o yüzden `.band` katmanda kalmalı. */
    for (const sinif of ['pt-0', 'pb-0']) {
      assert.ok(bolum.includes(sinif), `#nasil bölümünde ${sinif} yok`);
    }
  });
});
