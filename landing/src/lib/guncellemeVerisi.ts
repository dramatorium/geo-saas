/* ——— GÜNCELLEME (changelog) VERİSİ ———
   08-16 kullanıcı isteği: girdiler panelden elle yazılıyor, koddan değil.

   ⚠️⚠️ DERLEME ANINDA API AYAKTA DEĞİL. `lib/blogVerisi.ts` ile aynı kural:
      hata verirse BOŞ dönüyor, asla throw etmiyor. Aksi hâlde `next build`
      ECONNREFUSED ile kırılır ve deploy komple durur. */

export type GuncellemeKaydi = {
  id: string;
  baslik: string;
  metin: string;
  /** ISO 8601. Liste buna göre yeniden eskiye sıralı geliyor. */
  tarih: string;
};

const TABAN = process.env.EXPRESS_ORIGIN || "http://api:3000";
const YENILEME = 300;

/**
 * ⚠️⚠️ "VERİ GELMEDİ" İLE "VERİ YOK" AYRI DÖNÜYOR (2026-08-22 denetim bulgusu).
 *    Eskiden üç ayrı başarısızlık (yanıt ok değil, gövde hatalı, fetch patladı)
 *    tek bir boş diziye iniyordu ve sayfa "İlk kayıt henüz yazılmadı" basıyordu.
 *    Express konteyneri yeniden başlarken ISR yeniden üretimi tetiklenirse BOŞ
 *    RENDER ÖNBELLEĞE giriyor: kayıtlar dururken changelog kendini "hiç
 *    yazılmamış" gösteriyor.
 *    ⚠️ Kardeş yüzey `lib/blogVerisi.ts` bu olayı 08-20'de CANLIDA ölçüp üç
 *       düzeltme almıştı (üç değerli sonuç, `no-store` ile ikinci deneme, ayrı
 *       `hata` alanı). Changelog aynı gün aynı yenileme listesine eklenmişti ama
 *       düzeltmelerin HİÇBİRİNİ almamıştı.
 *    Changelog satış yüzeyi: boş bir changelog "bu ürün bakılmıyor" demek.
 *
 * ⚠️ DERLEME ANINDA API AYAKTA DEĞİL: burada da asla throw edilmiyor, yoksa
 *    `next build` ECONNREFUSED ile kırılır ve deploy komple durur.
 */
async function birDeneme(tekrar: boolean): Promise<{ ok: true; kayitlar: GuncellemeKaydi[] } | { ok: false }> {
  try {
    const yanit = await fetch(`${TABAN}/api/guncellemeler`, {
      ...(tekrar ? { cache: "no-store" as const } : { next: { revalidate: YENILEME } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!yanit.ok) return { ok: false };
    const govde = (await yanit.json()) as { error?: boolean; kayitlar?: GuncellemeKaydi[] };
    if (govde?.error || !Array.isArray(govde?.kayitlar)) return { ok: false };
    return { ok: true, kayitlar: govde.kayitlar };
  } catch {
    return { ok: false };
  }
}

export async function guncellemeListesi(): Promise<{ kayitlar: GuncellemeKaydi[]; hata: boolean }> {
  const ilk = await birDeneme(false);
  if (ilk.ok) return { kayitlar: ilk.kayitlar, hata: false };
  /* ⚠️ Tek deneme yetmiyor: asıl senaryo konteynerin yeniden başlaması ve o
     pencere saniyeler sürüyor. Blog tarafındaki gecikme ile aynı. */
  await new Promise((r) => setTimeout(r, 400));
  const ikinci = await birDeneme(true);
  if (ikinci.ok) return { kayitlar: ikinci.kayitlar, hata: false };
  return { kayitlar: [], hata: true };
}
