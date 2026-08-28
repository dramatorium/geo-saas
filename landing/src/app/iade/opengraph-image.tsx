/* Sayfanın paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te — gerekçeler
   ve Satori tuzakları orada. Buradaki tek iş başlığı vermek. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
export const alt = "Okami · İptal ve İade Koşulları";

export default function Image() {
  return ogKarti("İptal ve İade Koşulları", "Yasal belgeler");
}
