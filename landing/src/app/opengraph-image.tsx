/* Sayfanın paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te — gerekçeler
   ve Satori tuzakları orada. Buradaki tek iş başlığı vermek. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami — Yapay zekâda lider olun.";

export default function Image() {
  return ogKarti("Yapay zekâda lider olun.", "Yapay zekâ görünürlüğü ölçümü ve GEO");
}
