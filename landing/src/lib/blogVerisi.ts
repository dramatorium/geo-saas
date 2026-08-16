import type { RehberBolum } from "@/lib/rehberler";

/* ——— BLOG VERİSİ ARTIK VERİTABANINDAN ———
   08-15 kullanıcı isteği: "blog için ayrı panel sistemi, o panelde blog yazılıp
   paylaşılabilir olsun". Yazılar `yazilar.ts` içindeki sabit diziden çıkıp
   `BlogYazisi` tablosuna taşındı; Next onları Express üzerinden çekiyor.

   ⚠️⚠️ DERLEME ANINDA API AYAKTA DEĞİL. Landing kendi imajında derleniyor ve o
      aşamada `api:3000` YOK. Bu yüzden:
        · `generateStaticParams` veri ÇEKMİYOR (boş dönüyor),
        · buradaki fetch'ler hata verirse boş sonuç dönüyor, ASLA throw etmiyor.
      Aksi hâlde `next build` ECONNREFUSED ile kırılır ve deploy komple durur.
      Bu tam olarak 08-08'de `EXPRESS_ORIGIN` build-arg olmadığında yaşandı.

   ⚠️ ISR: yanıtlar `revalidate` ile önbelleğe alınıyor, yani blog HÂLÂ hızlı ve
      her ziyaret veritabanına düşmüyor. Panelden yayınlanınca Express
      `/api/yenile` ucunu çağırıp önbelleği anında düşürüyor, yazı beklemeden
      görünüyor. */

export type BlogYazisi = {
  dilim: string;
  baslik: string;
  ozet: string;
  /** ISO 8601. Yayın tarihi; liste buna göre sıralı geliyor (yeni -> eski). */
  yayinTarihi: string | null;
  yazar?: string | null;
  yontemNotu?: string | null;
  giris: string[];
  bolumler: RehberBolum[];
  rehberler?: string[];
};

export type BlogOzet = Pick<BlogYazisi, "dilim" | "baslik" | "ozet" | "yayinTarihi" | "yazar">;

/* Sunucu tarafı adres. Rewrite'lar build zamanında gömülüyor ama bu fetch
   ÇALIŞMA ZAMANINDA yapılıyor, o yüzden aynı değişkeni burada da okuyoruz. */
const TABAN = process.env.EXPRESS_ORIGIN || "http://api:3000";

/** Yeniden doğrulama aralığı (saniye). Panelden yayınlanınca zaten anında
    tazeleniyor; bu yalnız emniyet ağı. */
const YENILEME = 300;

async function cek<T>(yol: string): Promise<T | null> {
  try {
    const yanit = await fetch(`${TABAN}${yol}`, {
      next: { revalidate: YENILEME },
      signal: AbortSignal.timeout(8000),
    });
    if (!yanit.ok) return null;
    const govde = (await yanit.json()) as { error?: boolean } & Record<string, unknown>;
    if (govde?.error) return null;
    return govde as T;
  } catch {
    /* ⚠️ SESSİZ BOŞ DÖNÜŞ, BİLEREK: derleme sırasında ve API kısa süre
       düştüğünde sayfa ÇÖKMEMELİ. Boş liste "henüz yazı yok" ekranına
       düşüyor, 500 sayfasına değil. */
    return null;
  }
}

export async function blogListesi(): Promise<BlogOzet[]> {
  const govde = await cek<{ yazilar: BlogOzet[] }>("/api/blog");
  return Array.isArray(govde?.yazilar) ? govde.yazilar : [];
}

export async function blogYazisi(dilim: string): Promise<BlogYazisi | null> {
  const govde = await cek<{ yazi: BlogYazisi }>(`/api/blog/${encodeURIComponent(dilim)}`);
  return govde?.yazi ?? null;
}

/** Liste kartında ve yazı başında gösterilen tarih. */
export function tarihYaz(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(d);
}
