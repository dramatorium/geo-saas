/* Vaka detayının paylaşım kartı — başlık VAKALAR verisinden geliyor.
   ⚠️ `generateStaticParams` yok: üst segmentteki sayfa zaten SSG ve Next bu
      görseli aynı parametrelerle statik üretiyor. Vaka eklenince kart da
      kendiliğinden geliyor. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { vakaBul } from "../vakalar";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami · başarı hikayesi";

export default async function Image({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  const v = vakaBul(dilim);
  return ogKarti(v?.baslik ?? "Başarı hikayesi", v ? `${v.musteri} · Başarı hikayesi` : undefined);
}
