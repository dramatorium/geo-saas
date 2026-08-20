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

/**
 * ⚠️⚠️ TEK DENEME YETMİYORDU (08-20, canlıda ölçüldü). Yazı yayınlandıktan
 *    sonra `/blog` yeniden üretildi, o anki tek çekim boş döndü ve Next BOŞ
 *    RENDER'I ÖNBELLEĞE ALDI: liste sayfası yedi yazı dururken "İlk yazı
 *    hazırlanıyor" diyordu. Sayfanın kendi yorumu "üç ay güncellenmeyen bir
 *    blog, hiç olmayan bloktan daha kötü görünüyor" diyor; burada ürün
 *    kendini TERK EDİLMİŞ gösteriyordu.
 *    Geçici kesinti (konteyner yeniden başlaması, anlık ağ) genelde saniyeler
 *    sürüyor; tek bir tekrar denemesi bu sınıfın çoğunu kapatıyor.
 * ⚠️ Tekrar denemesi ÖNBELLEĞE GİRMİYOR (`cache:'no-store'`): ilk denemenin
 *    başarısızlığı Next'in fetch önbelleğine yazılmış olabiliyor.
 */
/**
 * ⚠️ ÜÇ SONUÇ, İKİ DEĞİL: `yok` (sunucu 404 dedi, kayıt gerçekten yok) ile
 *    `hata` (ulaşılamadı/bozuk cevap) AYRI. Eskiden ikisi de `null`du ve yazı
 *    sayfası ikisinde de `notFound()` çağırıyordu: geçici bir kesinti,
 *    YAYINDA olan bir yazıyı 404'e çeviriyor ve Next o 404'ü önbelleğe
 *    alıyordu. Aynı sınıf listede de vardı (aşağıda).
 */
type Sonuc<T> = { durum: "ok"; govde: T } | { durum: "yok" } | { durum: "hata" };

async function birDeneme<T>(yol: string, tekrar: boolean): Promise<Sonuc<T>> {
  try {
    const yanit = await fetch(`${TABAN}${yol}`, {
      ...(tekrar ? { cache: "no-store" as const } : { next: { revalidate: YENILEME } }),
      signal: AbortSignal.timeout(8000),
    });
    if (yanit.status === 404) return { durum: "yok" };
    if (!yanit.ok) return { durum: "hata" };
    const govde = (await yanit.json()) as { error?: boolean } & Record<string, unknown>;
    if (govde?.error) return { durum: "hata" };
    return { durum: "ok", govde: govde as T };
  } catch {
    return { durum: "hata" };
  }
}

async function cek<T>(yol: string): Promise<Sonuc<T>> {
  const ilk = await birDeneme<T>(yol, false);
  /* `yok` tekrar denenmiyor: sunucu net cevap verdi, ikinci istek yalnız
     gereksiz yük olurdu. */
  if (ilk.durum !== "hata") return ilk;
  await new Promise((r) => setTimeout(r, 400));
  return birDeneme<T>(yol, true);
}

/**
 * ⚠️⚠️ "VERİ GELMEDİ" İLE "VERİ YOK" AYRI DÖNÜYOR (08-20 düzeltmesi).
 *    Eskiden ikisi de boş dizi oluyordu ve sayfa "İlk yazı hazırlanıyor"
 *    basıyordu; yani okunamayan bir liste, YAZI OLMADIĞI iddiasına
 *    dönüşüyordu. Bu deponun tekrar eden hata sınıfı: veri yokluğunu ölçüm
 *    gibi sunmak. Çağıran ikisini ayırt edip farklı şey yazabilsin.
 */
export async function blogListesi(): Promise<{ yazilar: BlogOzet[]; hata: boolean }> {
  const s = await cek<{ yazilar: BlogOzet[] }>("/api/blog");
  if (s.durum !== "ok") return { yazilar: [], hata: true };
  return { yazilar: Array.isArray(s.govde.yazilar) ? s.govde.yazilar : [], hata: false };
}

/**
 * ⚠️ `hata:true` iken çağıran `notFound()` ÇAĞIRMAMALI: yayında olan bir yazıyı
 *    geçici kesinti yüzünden 404'e çevirmek, hem kullanıcıya hem arama
 *    motoruna yanlış bilgi verir ve Next o 404'ü önbelleğe alır.
 */
export async function blogYazisi(dilim: string): Promise<{ yazi: BlogYazisi | null; hata: boolean }> {
  const s = await cek<{ yazi: BlogYazisi }>(`/api/blog/${encodeURIComponent(dilim)}`);
  if (s.durum === "hata") return { yazi: null, hata: true };
  if (s.durum === "yok") return { yazi: null, hata: false };
  return { yazi: s.govde.yazi ?? null, hata: false };
}

/** Liste kartında ve yazı başında gösterilen tarih. */
export function tarihYaz(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(d);
}
