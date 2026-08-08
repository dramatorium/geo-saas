/* Yazının paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { yaziBul } from "@/lib/yazilar";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami — blog";

export default async function Image({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  const y = yaziBul(dilim);
  return ogKarti(y?.baslik ?? "Blog", "Okami blog");
}
