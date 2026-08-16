/**
 * `landing/src/lib/yazilar.ts` içindeki mevcut yazıları JSON tohumuna çevirir.
 *
 * NEDEN AYRI ADIM: taşıma betiği (`blog-yazilarini-tasi.mjs`) sunucuda
 * çalışıyor ve orada TypeScript derleyicisi yok. Bu betik geliştirme
 * makinesinde bir kez koşup `scripts/blog-tohum.json` üretiyor; taşıma o
 * JSON'u okuyor.
 *
 * ⚠️ ÇIKTI DEPOYA İŞLENİYOR. Böylece taşımanın girdisi sabit ve
 *    tekrarlanabilir; "taşımadan önce dosya değişmiş miydi" sorusu doğmuyor.
 * ⚠️ TS tipleri esbuild ile SÖKÜLÜYOR, elle regex ile değil: `import type`
 *    satırı ve tip bildirimleri elle ayıklanırsa bir gün sessizce yanlış
 *    ayrıştırılır.
 */
import { transform } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = path.join(KOK, 'landing/src/lib/yazilar.ts');
const HEDEF = path.join(KOK, 'scripts/blog-tohum.json');

const ts = await readFile(KAYNAK, 'utf8');
/* `import type` satırı tip-only, esbuild onu zaten düşürüyor. */
const { code } = await transform(ts, { loader: 'ts', format: 'esm', target: 'es2022' });
const modul = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const yazilar = modul.YAZILAR.map((y) => ({
  dilim: y.dilim,
  baslik: y.baslik,
  ozet: y.ozet,
  tarih: y.tarih,
  yazar: y.yazar ?? null,
  yontemNotu: y.yontemNotu ?? null,
  giris: y.giris ?? [],
  bolumler: y.bolumler ?? [],
  rehberler: y.rehberler ?? [],
}));

await writeFile(HEDEF, `${JSON.stringify(yazilar, null, 2)}\n`, 'utf8');
console.log(`${yazilar.length} yazı yazıldı -> scripts/blog-tohum.json`);
for (const y of yazilar) {
  const paragrafSayisi = y.bolumler.reduce((t, b) => t + (b.paragraflar?.length || 0), 0);
  const maddeSayisi = y.bolumler.reduce((t, b) => t + (b.liste?.length || 0), 0);
  console.log(`  ${y.dilim.padEnd(38)} bolum=${String(y.bolumler.length).padStart(2)} paragraf=${String(paragrafSayisi).padStart(3)} madde=${String(maddeSayisi).padStart(3)}`);
}
