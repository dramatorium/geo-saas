/**
 * ANA SAYFA SSS — yapısal veri ile işaretleme AYRIŞMASIN.
 *
 * ⚠️⚠️ NEDEN VAR: `FAQPage` şeması `lib/anaSayfaSss.ts`ten üretiliyor, sorular
 *    ise `YeniLanding.tsx` içindeki işaretlemede duruyor. İkisi ayrı yerde
 *    olduğu için biri güncellenip öteki unutulabilir. O an Google'a sayfada
 *    OLMAYAN bir soru bildirmiş oluruz; bu yapısal veri ihlali ve zengin
 *    sonuç cezası sebebi.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

function cozHtml(t) {
  return t
    .replace(/&#x27;/g, "'").replace(/&rsquo;/g, '’').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
}

test('⚠️⚠️ FAQPage soruları ana sayfadaki işaretlemeyle birebir aynı', () => {
  const veri = oku('landing/src/lib/anaSayfaSss.ts');
  const sema = [...veri.matchAll(/soru:\s*"((?:[^"\\]|\\.)*)"/g)]
    .map((m) => m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));

  const bilesen = oku('landing/src/components/landing/YeniLanding.tsx');
  const isaret = [...bilesen.matchAll(/aria-controls="sss-c\d+">([\s\S]*?)<span/g)]
    .map((m) => cozHtml(m[1].replace(/<[^>]+>/g, '')));

  assert.ok(sema.length > 0, 'lib/anaSayfaSss.ts içinde soru bulunamadı');
  assert.equal(sema.length, isaret.length,
    `şemada ${sema.length} soru var, işaretlemede ${isaret.length}: biri güncellenmiş öteki unutulmuş`);
  assert.deepEqual(sema, isaret,
    'FAQPage şeması ile sayfadaki sorular ayrışmış: şema sayfada olmayan bir soru bildiriyor');
});
