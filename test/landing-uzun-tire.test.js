/**
 * UZUN TİRE (—) GÖRÜNEN METİNDE YASAK.
 *
 * ⚠️⚠️ KULLANICININ AÇIK KURALI, üslup tercihi değil: "Uzun tire yasak; yerine
 *    virgül, noktalı virgül, parantez." Kural cevaplar, commit mesajları ve kod
 *    için birlikte geçerli; bu nöbetçi KULLANICININ GÖRDÜĞÜ metni kolluyor.
 *
 * ⚠️⚠️ ÖLÇÜM (2026-08-28). Landing kaynağında 886 uzun tire vardı ve düz bir
 *    grep bunu kullanılamaz kılıyordu. Yorumlar ayıklandığında geriye GÖRÜNEN
 *    metinde 62 tane kaldı:
 *      · 15 paylaşım kartı `alt` metni ("Okami — X")   → "Okami · X"
 *      · 35 rehber cümlesi (`lib/rehberler.ts`)
 *      ·  6 blog cümlesi (`lib/yazilar.ts`)
 *      ·  3 iade sayfası maddesi + 1 vaka listesi girişi
 *      ·  1 mobil ray göstergesi (`Buyume.tsx`, en görünürü)
 *    Hepsi temizlendi; bu test kaçağın geri gelmesini kolluyor.
 *
 * ⚠️ `alt` METNİ DE GÖRÜNEN METİNDİR: ekran okuyucu okuyor ve görsel
 *    yüklenmediğinde yazı olarak çıkıyor. 15 paylaşım kartının 15'inde de uzun
 *    tire vardı; hiçbiri "sadece meta veri" değil.
 *
 * ⚠️ YORUMLAR KAPSAM DIŞI, BİLEREK: bu deponun değeri gerekçe notlarında ve
 *    onlarda uzun tire yaygın. Kapsamı yorumlara açmak isterseniz önce 800+
 *    satırlık bir temizlik gerekir; o ayrı bir karar.
 *
 * ⚠️ EN DASH (–) KAPSAM DIŞI: tarih/sayı aralıklarında doğru işaret o
 *    ("Şub–Tem 2026", "1–2 hafta") ve kullanıcının kuralı uzun tireyi
 *    hedefliyor. Kapsamı genişletirsen o aralıkları da yeniden yaz.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { yorumlariAyikla } from './helpers/gorunenMetin.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* HTML varlığı da aynı karakteri basıyor; `&mdash;` yazarak kuralı dolanmak
   mümkün olmasın (mobil ray göstergesi tam olarak öyle yazılmıştı). */
const DESENLER = [
  ['—', 'uzun tire'],
  ['&mdash;', '&mdash; (uzun tire varlığı)'],
  ['&#8212;', '&#8212; (uzun tire varlığı)'],
];

function tsxDosyalari(dizin, toplam = []) {
  for (const ad of readdirSync(path.join(KOK, dizin), { withFileTypes: true })) {
    const yol = `${dizin}/${ad.name}`;
    if (ad.isDirectory()) tsxDosyalari(yol, toplam);
    else if (/\.(tsx|ts)$/.test(ad.name)) toplam.push(yol);
  }
  return toplam;
}

test('⚠️⚠️ landing`in GÖRÜNEN metninde uzun tire yok', () => {
  const bulgular = [];
  for (const yol of tsxDosyalari('landing/src')) {
    const gorunen = yorumlariAyikla(readFileSync(path.join(KOK, yol), 'utf8'));
    gorunen.split('\n').forEach((satir, i) => {
      for (const [desen, ad] of DESENLER) {
        if (satir.includes(desen)) bulgular.push(`${yol}:${i + 1} (${ad}): ${satir.trim().slice(0, 120)}`);
      }
    });
  }
  assert.deepEqual(bulgular, [],
    'görünen metinde uzun tire var. Yerine virgül, noktalı virgül ya da parantez kullan:\n  '
    + bulgular.join('\n  '));
});

test('⚠️ paylaşım kartlarının `alt` metni "Okami ·" ile ayrılıyor', () => {
  /* ⚠️ ÖNCEKİ TESTİN ALT KÜMESİ DEĞİL: o "uzun tire olmasın" diyor, bu "ayıraç
     TUTARLI olsun" diyor. 15 kart tek tek düzeltildiği için biri yeniden
     yazılırken en-tire ya da düz tireye kayabilir; sitenin ayıracı "·". */
  const hatalar = [];
  for (const yol of tsxDosyalari('landing/src')) {
    if (!yol.endsWith('opengraph-image.tsx')) continue;
    const kaynak = readFileSync(path.join(KOK, yol), 'utf8');
    const alt = kaynak.match(/export const alt = "([^"]+)"/);
    if (!alt) { hatalar.push(`${yol}: alt metni yok`); continue; }
    if (!alt[1].startsWith('Okami')) continue; // başka bir kalıp seçilmişse karışma
    if (/Okami\s[-‐-―]/.test(alt[1])) hatalar.push(`${yol}: "${alt[1]}"`);
  }
  assert.deepEqual(hatalar, [],
    'paylaşım kartı `alt` metninde tire ayıracı var, sitenin ayıracı "·":\n  ' + hatalar.join('\n  '));
});
