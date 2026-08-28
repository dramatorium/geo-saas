/* Rehberin paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { rehberBul } from "@/lib/rehberler";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami · rehber";

export default async function Image({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  const r = rehberBul(`danismanlik/${dilim}`);
  return ogKarti(r?.baslik ?? "Rehber", "Okami rehberleri");
}
