/**
 * `landing/public/` altındaki ham betiklerden yorumları siler.
 *
 * NEDEN AYRI BİR DOSYA: landing kendi imajında ve kendi build bağlamında
 * (`context: ./landing`) derleniyor, depo kökündeki `scripts/build-js.mjs`
 * oraya hiç girmiyor. İkisi aynı işi yapıyor, sebebi kopyala-yapıştır değil
 * derleme topolojisi.
 *
 * ⚠️⚠️ ÜRETİMDE SERVİS EDİLEN KOPYA BU. `cerez.js` `Caddyfile`daki `@express`
 *    listesinde YOK, yani istek Next'e gidiyor ve Next kendi `public/`inden
 *    veriyor. Panelin `app.html`i de `/cerez.js` yüklüyor ve o istek de aynı
 *    yere düşüyor. Yani KÖKTEKİ `public/cerez.js` sıkıştırılsa bile tek başına
 *    hiçbir şey değişmez; asıl dosya burası. (İkisi yine de senkron tutulmalı,
 *    gerekçe dosyanın kendi başında.)
 *
 * ⚠️ SADECE YORUM VE BOŞLUK SİLİNİYOR, ad kısaltma YOK: `cerez.js` klasik
 *    betik ve `window.okamiCerez` global sözleşmesi var; ad kısaltma orada
 *    sessiz kırılma üretir. Gerekçenin uzun hâli kökteki `scripts/build-js.mjs`
 *    başında.
 *
 * ⚠️ ÇALIŞMA AĞACINA DOKUNUR, o yüzden `prebuild`e BAĞLANMADI. Yalnız
 *    `landing/Dockerfile` builder aşamasından çağrılıyor. `npm run build`e
 *    otomatik bağlanırsa yerelde derleme yapan kişi sıkıştırılmış dosyayı
 *    depoya işler ve okunaklı kaynağı kaybederiz.
 */
import { transform } from 'esbuild';
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEDEFLER = ['public/cerez.js'];

for (const bagil of HEDEFLER) {
  const yol = path.join(KOK, bagil);
  let kaynak;
  try { kaynak = await readFile(yol, 'utf8'); } catch { continue; }
  const once = (await stat(yol)).size;

  const sonuc = await transform(kaynak, {
    minifyWhitespace: true,
    minifySyntax: false,
    minifyIdentifiers: false,
    legalComments: 'none',
    target: 'es2022',
    loader: 'js',
    sourcefile: bagil,
  });

  await writeFile(yol, sonuc.code, 'utf8');
  const sonra = (await stat(yol)).size;
  const kazanc = once ? Math.round((1 - sonra / once) * 100) : 0;
  console.log(`  ${bagil}  ${(once / 1024).toFixed(1)} KB -> ${(sonra / 1024).toFixed(1)} KB (-%${kazanc})`);
}
console.log('landing build:js — yorumlar silindi.');
