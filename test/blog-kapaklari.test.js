/**
 * Blog kapak görselleri: dosya varlığı, eşleşmenin tamlığı, bağlanmış olması.
 *
 * Kullanıcı isteği (09-30): "tüm bunlara higgsfieldden güzel görseller koy".
 * Öncesinde on üç kart da o yazının OG kartını basıyordu ve liste tek tip
 * görünüyordu.
 *
 * ⚠️ Bu dosya ÜÇ sessiz kırılmayı kolluyor:
 *    1. Eşleşmede adı geçen bir dilimin dosyası yok -> kart kırık görsel
 *       gösterir, derleme hata VERMEZ (public/ derlenmiyor).
 *    2. Yazılar veritabanından geliyor; panelden yayınlanan yeni bir yazının
 *       eşleşmesi olmuyor. Yedek yol çalışmazsa o kart kapaksız kalır.
 *    3. Bileşen eski OG kartına geri dönerse liste yine tek tip olur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const KAYNAK = 'landing/src/lib/blogKapaklari.ts';
const KLASOR = 'landing/public/img/blog';

/** Kaynaktaki KAPAKLI dizisini okur (TypeScript'i çalıştırmadan). */
function kapakliDilimler() {
  const s = oku(KAYNAK);
  const blok = s.slice(s.indexOf('const KAPAKLI = ['), s.indexOf('] as const;'));
  return [...blok.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]);
}

/** Kaynaktaki sürüm ekini okur (`const SURUM = '-p2';`). */
function surumEki() {
  const m = oku(KAYNAK).match(/const SURUM = '([^']*)';/);
  assert.ok(m, 'SURUM sabiti yok: kapak adresleri sürümsüz, önbellek eskiyi servis eder');
  return m[1];
}

test('⚠️⚠️ kapak adresleri SÜRÜM EKİ taşıyor (önbellek eskiyi vermesin)', () => {
  /* ÖLÇÜLMÜŞ KUSUR (2026-10-03): kapaklar değiştirildi ve AYNI dosya adlarına
     yazıldı. Dağıtım gitti ama canlı eski görselleri servis etmeye devam etti:
     `cache-control: max-age=2592000` (30 gün) ve `last-modified` hâlâ eski
     dosyanın tarihiydi. İçerik değişince ADRES de değişmek zorunda. */
  const s = oku(KAYNAK);
  assert.match(surumEki(), /^-\w+$/, 'sürüm eki boş ya da biçimsiz');
  for (const fn of ['kapakKaynagi', 'kapakSeti']) {
    const i = s.indexOf('export function ' + fn);
    assert.notEqual(i, -1, `${fn} yok`);
    const govde = s.slice(i, s.indexOf('\n}', i));
    assert.match(govde, /\$\{SURUM\}/, `${fn} sürüm ekini kullanmıyor: o yol önbellekte eski kalır`);
  }
});

test('eşleşmedeki her dilimin iki genişlikte dosyası var', () => {
  const dilimler = kapakliDilimler();
  const ek = surumEki();
  assert.ok(dilimler.length >= 13, `KAPAKLI beklenenden kısa: ${dilimler.length}`);
  for (const d of dilimler) {
    for (const g of [760, 1200]) {
      const yol = path.join(root, KLASOR, `${d}-${g}${ek}.webp`);
      assert.ok(existsSync(yol), `kapak dosyası yok: ${d}-${g}${ek}.webp`);
    }
  }
});

test('klasörde eşleşmesi olmayan dosya yok', () => {
  /* Artık kullanılmayan bir kapak imajda yer kaplamaya devam eder ve
     hangisinin canlı olduğu belirsizleşir.
     ⚠️ ESKİ SÜRÜM DE SAHİPSİZ SAYILIYOR: sürüm ekiyle birlikte eski dosyalar
        silinmeli, yoksa her sürümde klasör iki katına çıkar. */
  const dilimler = new Set(kapakliDilimler());
  const ek = surumEki();
  const desen = new RegExp(`-(760|1200)${ek}\\.webp$`);
  for (const dosya of readdirSync(path.join(root, KLASOR))) {
    if (!dosya.endsWith('.webp')) continue;
    assert.match(dosya, desen, `klasörde eski sürüm kapak var: ${dosya} (sürüm eki "${ek}" değil)`);
    const taban = dosya.replace(desen, '');
    assert.ok(dilimler.has(taban), `klasörde sahipsiz kapak var: ${dosya}`);
  }
});

test('bilinmeyen dilim de kapaksız kalmıyor ve sonuç DEĞİŞMİYOR', () => {
  /* Yedek yol sunucuda ve tarayıcıda aynı sonucu vermeli; `Math.random`
     ya da tarih kullanılsaydı hidrasyon uyuşmazlığı olurdu. */
  const s = oku(KAYNAK);
  /* ⚠️ YORUMLAR AYIKLANIYOR: dosyanın kendi açıklaması "Math.random bu
     yüzden kullanılamaz" diyor ve ham metinde arama bunu KOD sanıyordu. */
  const kod = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random|Date\.now/.test(kod),
    'kapak seçimi rastgele: sunucu ile istemci farklı kapak üretir.');

  const blok = kod.slice(kod.indexOf('function sabitSayi'));
  assert.match(blok, /charCodeAt/, 'yedek yol dilimden türetilmiyor.');
  assert.match(blok, /KAPAKLI\[.*%\s*KAPAKLI\.length\]/s,
    'yedek yol listeden seçim yapmıyor: liste dışı bir ada düşebilir.');
});

test('liste bileşeni kapakları KULLANIYOR, OG kartına dönmemiş', () => {
  const b = oku('landing/src/components/landing/BlogListe.tsx');
  assert.match(b, /kapakKaynagi\(y\.dilim\)/, 'kart kapak kaynağını kullanmıyor.');
  assert.match(b, /srcSet=\{kapakSeti\(y\.dilim\)\}/, 'iki genişlik verilmiyor.');
  assert.ok(!/src=\{`\/blog\/\$\{y\.dilim\}\/opengraph-image`\}/.test(b),
    'kart yine OG kartını basıyor: on üç kapak da aynı görünür.');
  /* `sizes` kart türüne göre: yan kartlar masaüstünde 184px, buna 1200
     piksellik dosyayı indirtmek görünen genişliğin altı katı. */
  assert.match(b, /olcu="yan"/, 'yan kartlara kendi ölçüsü verilmemiş.');
  assert.match(b, /olcu="buyuk"/, 'öne çıkan büyük karta kendi ölçüsü verilmemiş.');
});

/* ⚠️⚠️ LİSANS KAYDI EŞLEŞMEYLE SENKRON (2026-10-02). Kapaklar artık Pexels
   fotoğrafları ve her birinin sahibi `public/img/blog/LISANS.md`te yazılı.
   Pexels atıf zorunlu tutmuyor, ama kayıt olmadan bir fotoğraf kaldırıldığında
   ya da lisansı değiştiğinde hangi kapağın etkilendiği BULUNAMAZ. Kapak
   eklenip kayda satır yazılmazsa bu nöbetçi görür. */
test('⚠️⚠️ her kapağın LİSANS kaydı var (kaynak ve sahip izlenebilir)', () => {
  const kayit = oku(KLASOR + '/LISANS.md');
  for (const dilim of kapakliDilimler()) {
    assert.ok(
      kayit.includes('`' + dilim + '`'),
      `${dilim}: LISANS.md'de satırı yok. Kapak eklerken kaynağı da yaz; `
      + 'fotoğraf kaldırılırsa ya da lisansı değişirse izi kalmaz.',
    );
  }
  assert.match(kayit, /pexels\.com\/license/, 'lisans metnine bağlantı yok');
});
