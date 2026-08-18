/* Kategori sayfasının paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te,
   Satori tuzakları (yalnız flexbox, açık `display:flex`, Tailwind sınıfı
   geçmez, font gömülü) orada yazılı. Buradaki tek iş başlığı vermek.

   ⚠️ Üst yazıdaki sayı `kategoriRehberleri`den TÜRETİLİYOR, elle yazılmıyor;
      gerekçe ve derleme-anı notu `geo/opengraph-image.tsx`te. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { kategoriRehberleri } from "@/lib/rehberler";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
/* ⚠️ AYIRAÇ "·", uzun tire DEĞİL: kardeş kartlarda (`rehber`, `sss`, `blog`)
   "Okami — X" yazıyor ama depo kuralı uzun tireyi yasaklıyor ve sitenin kendi
   ayıracı zaten "·" (her sayfanın `<title>`ı "X · Okami"). Geri çevirme. */
export const alt = "Okami · Yapay zekâ danışmanlığı";

export default function Image() {
  const n = kategoriRehberleri("danismanlik").length;
  return ogKarti("Yapay zekâ danışmanlığı", `${n} rehber · Okami`);
}
