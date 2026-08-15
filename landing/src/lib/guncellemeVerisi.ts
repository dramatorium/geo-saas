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

export async function guncellemeListesi(): Promise<GuncellemeKaydi[]> {
  try {
    const yanit = await fetch(`${TABAN}/api/guncellemeler`, {
      next: { revalidate: YENILEME },
      signal: AbortSignal.timeout(8000),
    });
    if (!yanit.ok) return [];
    const govde = (await yanit.json()) as { error?: boolean; kayitlar?: GuncellemeKaydi[] };
    if (govde?.error || !Array.isArray(govde?.kayitlar)) return [];
    return govde.kayitlar;
  } catch {
    /* ⚠️ Sessiz boş dönüş: sayfa "İlk kayıt henüz yazılmadı" ekranına düşüyor,
       500 sayfasına değil. */
    return [];
  }
}
