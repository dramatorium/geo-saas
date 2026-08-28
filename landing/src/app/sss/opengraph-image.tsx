/* Sayfanın paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te — gerekçeler
   ve Satori tuzakları orada. Buradaki tek iş başlığı vermek.

   ⚠️⚠️ SORU SAYISI TÜRETİLİYOR, ELLE YAZILMIYOR. Kart 2026-08-28'e kadar
      "35 soru" diyordu, `lib/sss.ts` ise 39 girdi taşıyordu: paylaşım kartı
      sessizce yalan söylüyordu ve kimse fark etmiyordu (kart yalnız sosyal
      medyada görünüyor, sayfada değil).
      Kardeş kart bu tuzağı ÖNCEDEN bildirmişti ve doğrusunu yapıyordu:
      `src/app/geo/opengraph-image.tsx` → `kategoriRehberleri("geo").length`.
   ⚠️ Kart derleme anında üretiliyor (dinamik parametresi yok), yani sayı
      istek anında değil bir sonraki yayında güncelleniyor; `sss.ts` ile
      arasında build'den başka kopukluk yok. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { SSS } from "@/lib/sss";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
/* ⚠️ AYIRAÇ "·", uzun tire DEĞİL: depo kuralı uzun tireyi yasaklıyor ve
   sitenin kendi ayıracı zaten "·" (her sayfanın `<title>`ı "X · Okami"). */
export const alt = "Okami · Yapay Zekâ, GEO ve SEO Hakkında Merak Edilenler";

export default function Image() {
  return ogKarti("Yapay Zekâ, GEO ve SEO Hakkında Merak Edilenler", `${SSS.length} soru · Bilgi merkezi`);
}
