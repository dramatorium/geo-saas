/**
 * PAKET MERDİVENİ: her kart bir ÖNCEKİ kartın adını söylüyor mu.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-07, canlıda görüldü). SEO Paketi satıştan
 *    kaldırılınca AI SEO kartı "SEO Paketi'ndeki her şey +" demeye DEVAM etti:
 *    kart, katalogda karşılığı olmayan bir pakete atıf yapıyordu ve müşteri
 *    "hangi SEO Paketi" diye soracaktı. Süitin tamamı yeşildi, çünkü `devam`
 *    zincirini kolluyan hiçbir nöbetçi yoktu.
 *
 * ⚠️ Ölçüt METİN EŞLEŞMESİ DEĞİL, ZİNCİR: `devam` metni bir önceki kartın
 *    `ad`ını İÇERMELİ. Böylece kart eklenip çıkarıldığında ya da yeniden
 *    adlandırıldığında zincir kendiliğinden kırmızıya döner.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'landing/src/lib/paketler.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

/** Kartları dosya sırasında `{ ad, devam }` olarak çıkarır. */
function kartlar() {
  const bas = KAYNAK.indexOf('export const PAKETLER');
  assert.ok(bas > 0, 'PAKETLER bulunamadı: dosya yeniden düzenlenmiş olabilir');
  const govde = KAYNAK.slice(bas);
  const out = [];
  const re = /ad:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(govde)) !== null) {
    /* Bir sonraki `ad:`e kadar olan dilimde `devam:` aranıyor; kartın kendi
       alanı olduğundan emin olmak için sınır bir sonraki kart. */
    const sonrakiAd = govde.indexOf('ad: "', m.index + 5);
    const dilim = govde.slice(m.index, sonrakiAd > 0 ? sonrakiAd : undefined);
    const d = dilim.match(/devam:\s*"([^"]+)"/);
    out.push({ ad: m[1], devam: d ? d[1] : null });
  }
  return out;
}

test('⚠️⚠️ her kartın "her şey +" metni BİR ÖNCEKİ kartın adını söylüyor', () => {
  const k = kartlar();
  assert.ok(k.length >= 3, `beklenenden az kart bulundu (${k.length}): ayrıştırma bozuk`);

  assert.equal(k[0].devam, null,
    'ilk kartta "her şey +" olamaz: altında bir basamak yok');

  for (let i = 1; i < k.length; i += 1) {
    assert.ok(k[i].devam,
      `"${k[i].ad}" kartında merdiven metni yok: müşteri ne eklendiğini göremiyor`);
    assert.ok(k[i].devam.includes(k[i - 1].ad),
      `"${k[i].ad}" kartı "${k[i].devam}" diyor ama bir önceki kart "${k[i - 1].ad}". `
      + 'Kart eklenmiş, çıkarılmış ya da yeniden adlandırılmış olabilir; '
      + 'merdiven var olmayan bir pakete atıf yapıyor.');
  }
});

test('⚠️ merdiven metni katalogda GERÇEKTEN olan bir paketi anıyor', () => {
  /* İkinci yön: zincir kendi içinde tutarlı olup da kataloga yabancı bir ad
     taşıyamaz (kartın `ad`ı ile satılan paketin adı ayrışmasın). */
  const k = kartlar();
  const adlar = new Set(k.map((x) => x.ad));
  for (const kart of k.slice(1)) {
    const eslesen = [...adlar].filter((a) => kart.devam.includes(a));
    assert.ok(eslesen.length >= 1,
      `"${kart.ad}" kartının merdiven metni ("${kart.devam}") hiçbir kartın adını içermiyor`);
  }
});
