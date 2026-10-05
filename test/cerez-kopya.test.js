/**
 * `cerez.js` İKİ YERDE DURUYOR — kopyalar ayrışmasın.
 *
 * ⚠️⚠️ BU TEST ÖLÇÜLMÜŞ BİR HATANIN KARŞILIĞI, temkin değil: 2026-08-10'da
 *    çerez şeridi düzeltmesi `public/cerez.js`e yazıldı, deploy yeşil geçti,
 *    ama canlıda hiçbir şey değişmedi — çünkü ön kapı Next ve `/cerez.js`
 *    `landing/public/cerez.js`ten servis ediliyor. Fark yalnız yeni koddu,
 *    yani dosyalar o güne kadar birebir aynıydı: sessiz ayrışma tam olarak
 *    böyle oluyor ve hiçbir test/CI adımı görmüyordu.
 *
 * ⚠️ İçerik DEĞİL, EŞİTLİK denetleniyor: hangisinin "doğru" olduğu bu testin
 *    işi değil; ikisinden birine dokunup diğerini unutmak kırmızı vermeli.
 *
 * ⚠️ Bir gün tek kaynağa indirilirse (derleme adımıyla kopyalama) bu test
 *    silinebilir — o zamana kadar tek koruma bu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KOPYALAR = [
  ['public/cerez.js', 'landing/public/cerez.js'],
  ['public/favicon.svg', 'landing/public/favicon.svg'],
  /* ⚠️ BASLIK YAZI TIPI (2026-10-05): `/odeme` ve `/tesekkur` landing'in
     baslik ailesini kullaniyor ama BACKEND'den sunuluyor, yani dosya iki
     yerde birden duruyor. Landing tarafinda yazi tipi degistirilip buraya
     tasinmazsa iki yuzey AYRI yazi tipiyle cikar ve fark yalniz odeme
     akisinda gorunur. */
  ['public/fonts/spacegrotesk-var-latin.woff2', 'landing/public/fonts/spacegrotesk-var-latin.woff2'],
];

for (const [a, b] of KOPYALAR) {
  test(`${a} ile ${b} birebir aynı olmalı`, () => {
    /* ⚠️ IKILI DOSYALAR DA KARSILASTIRILIYOR: yazi tipi metin degil, `utf8`
       okumak onu bozardi ve iki bozuk kopya "ayni" cikardi. */
    const ikili = /\.(woff2?|png|jpg|webp|mp4|webm)$/.test(a);
    if (ikili) {
      const ilkB = readFileSync(path.join(KOK, a));
      const ikinciB = readFileSync(path.join(KOK, b));
      assert.ok(ilkB.equals(ikinciB), `${a} ve ${b} ayrışmış (ikili dosya).`);
      return;
    }
    const ilk = readFileSync(path.join(KOK, a), 'utf8');
    const ikinci = readFileSync(path.join(KOK, b), 'utf8');
    assert.equal(
      ilk,
      ikinci,
      `${a} ve ${b} ayrışmış. Ön kapı Next olduğu için canlıda servis edilen ${b}; `
        + `yalnız ${a}'i düzenlersen değişiklik kullanıcıya HİÇ ulaşmaz. İkisini de güncelle.`,
    );
  });
}
