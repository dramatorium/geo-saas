/* Yazının paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { blogYazisi } from "@/lib/blogVerisi";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami · blog";

export default async function Image({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  /* ⚠️ Veri veritabanından. Yazı bulunamazsa (silinmiş, taslak, ya da API kısa
     süre düşmüş) kart genel başlıkla çiziliyor; `blogYazisi` throw etmiyor. */
  const { yazi: y } = await blogYazisi(dilim);
  return ogKarti(y?.baslik ?? "Blog", "Okami blog");
}
