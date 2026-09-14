import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * NÖBETÇİ: genel odak halkası katmanda kalsın, odak sınıfları sessizce ölmesin.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-13 denetim bulgusu). globals.css'teki
 *    `:focus-visible { outline: ...; border-radius: 4px }` kuralı KATMANSIZDI.
 *    Katmansız CSS, Tailwind'in `@layer utilities` yardımcılarını yendiği için
 *    bileşenlerdeki `focus-visible:outline-*` sınıflarının hiçbiri
 *    uygulanmıyordu. Ölçüldü (1440x900, Tab ile klavye kipi, düzeltmeden
 *    önce): 16 odak noktasının 16'sında halka terrakota, ofset 3px, köşe 4px;
 *    mavi hap düğmeler odakta köşeli dikdörtgene dönüyordu.
 *    Bu depoda aynı hata sınıfının ÜÇÜNCÜ örneği: önce `.band` dolgusu
 *    (test/landing-band-katmani.test.js), sonra başlık/paragraf marjı.
 * ⚠️ KATMANA ALMANIN YAN ETKİSİ de burada kollanıyor: Tailwind v4'te
 *    `outline-none` `--tw-outline-style` değişkenini `none` yapıyor ve aynı
 *    öğedeki `focus-visible:outline-*` çizgisini de siliyor. İletişim formunun
 *    alanları tam bu bileşimi taşıyordu; kural katmana alınınca halkasız
 *    kalacaklardı.
 * ⚠️ İDDİA KAYNAKTAN, TARAYICIDAN DEĞİL: test kümesi tarayıcısız koşuyor.
 *    Hesaplanmış renk, ofset ve köşe değerleri tarayıcı ölçümüne ait
 *    (Button.tsx ODAK HALKASI notu).
 */

/** `@layer ... { ... }` bloklarını süzer, geriye KATMANSIZ CSS kalır.
    (test/landing-band-katmani.test.js ile aynı yöntem.) */
function katmansiz(metin) {
  let kalan = '';
  let i = 0;
  for (;;) {
    const m = /@layer[^{]*\{/g;
    m.lastIndex = i;
    const bul = m.exec(metin);
    if (!bul) return kalan + metin.slice(i);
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

function tsxDosyalari(dizin, toplam = []) {
  for (const ad of readdirSync(dizin, { withFileTypes: true })) {
    const yol = path.join(dizin, ad.name);
    if (ad.isDirectory()) tsxDosyalari(yol, toplam);
    else if (ad.name.endsWith('.tsx')) toplam.push(yol);
  }
  return toplam;
}

describe('landing: genel odak halkası katmanda', () => {
  const css = readFileSync('landing/src/app/globals.css', 'utf8');
  const yorumsuz = css.replace(/\/\*[\s\S]*?\*\//g, '');

  test('katmansız CSS`te halka çizen bir `:focus-visible` kuralı yok', () => {
    /* `.no-ring` (outline: none) bilerek katmansız: halkayı kapatan kaçış
       kapısı her şeyi yenmeli. `.gemini-parilti:focus-visible` halka çizmiyor. */
    const kacaklar = [...katmansiz(yorumsuz).matchAll(/([^{}]*:focus-visible[^{}]*)\{([^}]*)\}/g)]
      .filter(([, , govde]) => /outline\s*:/.test(govde) && !/outline\s*:\s*none/.test(govde))
      .map(([, secici]) => secici.trim());
    assert.deepEqual(
      kacaklar,
      [],
      `katmansız odak kuralı Tailwind'in focus-visible sınıflarını sessizce yeniyor: ${kacaklar.join(', ')}`,
    );
  });

  test('genel kural duruyor, 2px çizgi ve köşeye dokunmuyor', () => {
    /* Sessiz yeşil koruması: kural silinirse yukarıdaki test "kaçak yok" diye
       boşa geçerdi. */
    const genel = [...yorumsuz.matchAll(/(^|[\s}]):focus-visible\s*\{([^}]*)\}/g)];
    assert.equal(genel.length, 1, 'genel `:focus-visible` kuralı bulunamadı ya da birden fazla');
    const govde = genel[0][2];
    assert.match(govde, /outline\s*:\s*2px solid/, 'genel odak halkası 2px çizgi değil');
    assert.ok(
      !/border-radius/.test(govde),
      'genel odak kuralı köşeyi değiştiriyor: hap düğmeler ve köşesiz öğeler odakta şekil değiştirir',
    );
  });

  test('açık nav çubuğu halka rengini koyuya çeviriyor', () => {
    /* Terrakota halka açık çubukta 1,62:1, mavi 2,64:1 (hesap); odak
       göstergesi 3:1 istiyor. Nav.tsx, çubuğun kabındaki not. */
    const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
    assert.match(yorumsuz, /:focus-visible\s*\{[^}]*var\(--odak-rengi/, 'genel kural `--odak-rengi` değişkenini okumuyor');
    assert.ok(nav.includes('[--odak-rengi:var(--color-bg)]'), 'nav çubuğu genel halka rengini koyuya çevirmiyor');
    const dugmeler = [...nav.matchAll(/<Button[\s\S]*?>/g)].map((m) => m[0]).filter((b) => !b.includes('w-full'));
    assert.equal(dugmeler.length, 2, `çubukta iki Button bekleniyordu, ${dugmeler.length} bulundu`);
    for (const b of dugmeler) {
      assert.ok(b.includes('focus-visible:!outline-bg'), `çubuktaki düğme mavi halkayla kalmış (açık zeminde 2,64:1): ${b.slice(0, 120)}`);
    }
  });
});

describe('landing: outline-none odak halkasını silmesin', () => {
  test('aynı sınıf dizesinde `outline-none` ile `focus-visible:outline` birlikte yok', () => {
    /* ⚠️ Dizeler `"a " + "b"` biçiminde satırlara bölünebiliyor (Contact.tsx
       `field`); birleştirilmeden taranırsa bileşim görünmez. */
    const bulgular = [];
    for (const yol of tsxDosyalari('landing/src')) {
      const kaynak = readFileSync(yol, 'utf8').replace(/"\s*\+\s*"/g, ' ');
      for (const [, dize] of kaynak.matchAll(/"([^"\n]*)"/g)) {
        if (/(^|\s)(?:[\w-]+:)*outline-none(\s|$)/.test(dize) && /(^|\s)focus-visible:outline(-|\s|$)/.test(dize)) {
          bulgular.push(`${yol}: ${dize.slice(0, 160)}`);
        }
      }
    }
    assert.deepEqual(
      bulgular,
      [],
      'outline-none aynı öğedeki focus-visible halkasını siliyor (Tailwind v4 --tw-outline-style):\n  ' + bulgular.join('\n  '),
    );
  });
});
