/* Kategori sayfasının paylaşım kartı. Ortak çizim `src/lib/og-kart.tsx`te,
   Satori tuzakları (yalnız flexbox, açık `display:flex`, Tailwind sınıfı
   geçmez, font gömülü) orada yazılı. Buradaki tek iş başlığı vermek.

   ⚠️ ALT REHBERLERİN KARTI VARDI, KATEGORİNİN KENDİSİNİN YOKTU: `/geo`
      paylaşıldığında kök layout'un genel kartı çıkıyordu (08-19'da kapandı).
   ⚠️ Üst yazıdaki sayı `kategoriRehberleri`den TÜRETİLİYOR, elle yazılmıyor.
      Sebep: `/sss` kartında "35 soru" sabit yazılı ve soru sayısı değişince
      sessizce yalan oluyor.
      ⚠️ Kart derleme anında üretiliyor (build çıktısında `○`, `ƒ` değil, çünkü
         dinamik parametresi yok). Yani sayı istek anında değil, bir sonraki
         yayında güncelleniyor; `rehberler.ts` ile arasında build'den başka
         kopukluk yok, doğru kalıyor. */
import { ogKarti, OG_BOYUT, OG_TIP } from "@/lib/og-kart";
import { kategoriRehberleri } from "@/lib/rehberler";

export const size = OG_BOYUT;
export const contentType = OG_TIP;
/* ⚠️ AYIRAÇ "·", uzun tire DEĞİL: kardeş kartlarda (`rehber`, `sss`, `blog`)
   "Okami — X" yazıyor ama depo kuralı uzun tireyi yasaklıyor ve sitenin kendi
   ayıracı zaten "·" (her sayfanın `<title>`ı "X · Okami"). Geri çevirme. */
export const alt = "Okami · GEO ve yapay zekâ görünürlüğü";

export default function Image() {
  const n = kategoriRehberleri("geo").length;
  return ogKarti("GEO ve yapay zekâ görünürlüğü", `${n} rehber · Okami`);
}
