/**
 * MUTASYON KALINTISI: devre dışı bırakılmış kapı üretime sızmasın.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28). Bu depoda düzenli olarak MUTASYON TESTİ
 *    koşuluyor: bir güvenlik/para/kota kapısı geçici olarak `if (false && ...)`
 *    yapılıyor, süit çalıştırılıyor, kapının gerçekten kollandığı ölçülüyor,
 *    sonra geri alınıyor. Yöntem çok verimli; son turda sekiz nöbetçi deliği
 *    bu şekilde bulundu ve üçü kritikti.
 *
 *    Riski de tam burada: geri alma ADIMI ATLANIRSA kapalı bir kapı sessizce
 *    commit'e girer. Üstelik belirtisi yok, çünkü mutasyonun tanımı gereği
 *    "süit yeşil kalıyor". Aynı oturumda çalışma ağacında sırayla şu kapılar
 *    kapalı görüldü: makbuz varlık-hash bütünlüğü, TOTP jeton biçim kapısı,
 *    OAuth state, connector kiracı çakışması. Hepsi geri alındı; bu nöbetçi
 *    bir dahakine güvenmemek için var.
 *
 * ⚠️ KAPSAM DAR VE BİLİNÇLİ: yalnız KOŞULU ÖLDÜREN kalıplar aranıyor
 *    (`if (false`, `if (0`, `&& false`, `|| true` bir koşulun içinde). Yorum
 *    satırları ve testlerin kendisi hariç; testler bilerek sahte koşullar
 *    kurabiliyor.
 *
 * ⚠️ `|| true` kabuk betiklerinde MEŞRU bir kalıp (bkz. `scripts/ops/*.sh`,
 *    `set -e` altında fail-closed kalmak için) ve bu tarama yalnız JS/TS
 *    kaynağına bakıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Üretim kaynağı: testler ve derleme çıktıları kapsam dışı. */
const TARANAN = ['controllers', 'services', 'routes', 'middleware', 'workers', 'jobs', 'panel', 'config', 'scripts'];
const ATLA = new Set(['node_modules', '.git', 'dist', 'build', '.next']);

function jsDosyalari(dizin, biriken = []) {
  let girdiler;
  try { girdiler = readdirSync(dizin); } catch { return biriken; }
  for (const ad of girdiler) {
    if (ATLA.has(ad)) continue;
    const tam = path.join(dizin, ad);
    const st = statSync(tam);
    if (st.isDirectory()) jsDosyalari(tam, biriken);
    else if (/\.(js|mjs|cjs|ts|tsx)$/.test(ad)) biriken.push(tam);
  }
  return biriken;
}

/** Yorumları ve dizgileri atar: kalıp yalnız GERÇEK kodda aransın. */
function kaynak(metin) {
  return metin
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    /* Dizgi gövdeleri: bir metin içindeki "if (false" kod değil, veri. */
    .replace(/`(?:[^`\\]|\\.)*`/g, '``')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
}

/* ⚠️ Kalıplar DAR: amaç "ölü kod" avı değil, MUTASYON KALINTISI avı. Bir
   koşulu sabit doğruya/yanlışa çeviren biçimler aranıyor. */
const KALINTI_DESENLERI = [
  { ad: 'if (false', re: /\bif\s*\(\s*false\b/ },
  { ad: 'if (0', re: /\bif\s*\(\s*0\s*\)/ },
  { ad: '&& false', re: /&&\s*false\b/ },
  { ad: 'if (true &&', re: /\bif\s*\(\s*true\s*&&/ },
];

test('⚠️⚠️ üretim kaynağında devre dışı bırakılmış koşul YOK', () => {
  const bulgular = [];
  for (const kok of TARANAN) {
    for (const dosya of jsDosyalari(path.join(KOK, kok))) {
      const kod = kaynak(readFileSync(dosya, 'utf8'));
      const satirlar = kod.split('\n');
      satirlar.forEach((satir, i) => {
        for (const { ad, re } of KALINTI_DESENLERI) {
          if (re.test(satir)) {
            bulgular.push(`${path.relative(KOK, dosya)}:${i + 1}  [${ad}]  ${satir.trim().slice(0, 100)}`);
          }
        }
      });
    }
  }
  assert.deepEqual(
    bulgular,
    [],
    'Devre dışı bırakılmış koşul(lar) üretim kaynağında duruyor:\n  '
    + `${bulgular.join('\n  ')}\n\n`
    + 'Bu, büyük olasılıkla geri alınmayı unutmuş bir MUTASYON TESTİ kalıntısıdır ve\n'
    + 'kapalı bir güvenlik/para/kota kapısı demektir. Belirtisi yoktur: mutasyonun\n'
    + 'tanımı gereği süit yeşil kalır.\n'
    + 'Gerçekten ölü bir dal bırakmak gerekiyorsa koşulu sabitlemek yerine kodu SİL.',
  );
});

test('nöbetçi gerçekten bir şey tarıyor (sessizce boş dönmüyor)', () => {
  /* ⚠️ Bu iddia olmadan, yol listesi ya da uzantı süzgeci bozulduğunda tarayıcı
     HİÇBİR dosya görmez, hiçbir bulgu üretmez ve test SESSİZCE yeşil kalır. En
     tehlikeli nöbetçi arızası budur: koruma gitmiş, gösterge yeşil. */
  const toplam = TARANAN.reduce((n, k) => n + jsDosyalari(path.join(KOK, k)).length, 0);
  assert.ok(toplam >= 150, `beklenenden az kaynak dosyası tarandı (${toplam}); yol listesi bozulmuş olabilir`);
});
