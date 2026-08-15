/**
 * Mevcut blog yazılarını veritabanına taşır (`scripts/blog-tohum.json` -> BlogYazisi).
 *
 * KULLANIM (sunucuda, api konteynerinin içinden):
 *   docker compose exec -T api node scripts/blog-yazilarini-tasi.mjs
 *
 * ⚠️⚠️ TEKRAR ÇALIŞTIRILABİLİR (idempotent). Aynı `dilim` varsa ÜZERİNE YAZMAZ,
 *    atlar. Böylece yanlışlıkla ikinci kez koşturmak panelden yapılmış
 *    düzenlemeleri ezmiyor. Gerçekten yeniden yüklemek istiyorsan önce ilgili
 *    satırı sil.
 *
 * ⚠️ YAYIN DURUMU: taşınan yazılar YAYINDA olarak giriyor, çünkü hepsi zaten
 *    sitede yayındaydı. Taslak olarak girerlerse taşıma anında blog boşalırdı.
 *
 * ⚠️ TARİH KORUNUYOR: tohumdaki `tarih` alanı `yayinTarihi`ye yazılıyor.
 *    Bugünün tarihi verilseydi beş eski yazı da "bugün yayınlandı" görünür ve
 *    liste sırası bozulurdu.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const yazilar = JSON.parse(await readFile(path.join(KOK, 'scripts/blog-tohum.json'), 'utf8'));

let eklenen = 0;
let atlanan = 0;

for (const y of yazilar) {
  const mevcut = await prisma.blogYazisi.findUnique({ where: { dilim: y.dilim }, select: { id: true } });
  if (mevcut) {
    console.log(`  atlandı (zaten var): ${y.dilim}`);
    atlanan += 1;
    continue;
  }
  await prisma.blogYazisi.create({
    data: {
      dilim: y.dilim,
      baslik: y.baslik,
      ozet: y.ozet,
      giris: y.giris,
      bolumler: y.bolumler,
      rehberler: y.rehberler,
      yazar: y.yazar,
      yontemNotu: y.yontemNotu,
      durum: 'YAYINDA',
      yayinTarihi: new Date(y.tarih),
      olusturan: 'tasima',
    },
  });
  console.log(`  eklendi: ${y.dilim}`);
  eklenen += 1;
}

/* ——— DOĞRULAMA: metinler birebir mi? ———
   ⚠️ Taşımanın "çalıştı" demesi yetmez. Bölüm/paragraf/madde içeriği tohumla
      karşılaştırılıyor; biri tutmazsa taşıma sessizce içerik kaybetmiş olurdu.

   ⚠️⚠️ ANAHTAR SIRASINI NORMALLEŞTİRİYORUZ, ham `JSON.stringify` KARŞILAŞTIRMA.
      İlk sürüm ham karşılaştırıyordu ve 08-15'te üretimde BEŞ YAZININ BEŞİNDE
      DE yanlış alarm verdi, çıkış kodu 1 döndü. Sebep: Postgres `jsonb` anahtar
      sırasını KORUMUYOR (uzunluğa ve bayta göre yeniden diziyor), yani
      `{baslik, paragraflar, liste}` geri gelirken sırası değişiyor. Veri
      birebir doğruydu; yanlış olan kontroldü. Bağımsız doğrulama sonradan
      canlı API üzerinden yapıldı ve beşi de AYNI çıktı. */
function normalize(bolumler) {
  return (bolumler || []).map((b) => ({
    baslik: b?.baslik || '',
    paragraflar: b?.paragraflar || [],
    liste: b?.liste || [],
  }));
}

let hata = 0;
for (const y of yazilar) {
  const db = await prisma.blogYazisi.findUnique({ where: { dilim: y.dilim } });
  if (!db) { console.log(`  DOĞRULAMA HATASI: ${y.dilim} veritabanında yok`); hata += 1; continue; }
  const a = JSON.stringify(normalize(y.bolumler));
  const b = JSON.stringify(normalize(db.bolumler));
  if (a !== b) { console.log(`  DOĞRULAMA HATASI: ${y.dilim} bölümleri ayrışmış`); hata += 1; }
  if (db.baslik !== y.baslik || db.ozet !== y.ozet) {
    console.log(`  DOĞRULAMA HATASI: ${y.dilim} başlık/özet ayrışmış`);
    hata += 1;
  }
}

console.log(`\ntoplam ${yazilar.length} · eklenen ${eklenen} · atlanan ${atlanan} · doğrulama hatası ${hata}`);
await prisma.$disconnect();
process.exit(hata ? 1 : 0);
