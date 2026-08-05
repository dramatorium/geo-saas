import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { HeroSahne } from "@/components/sections/HeroSahne";
import { TrustBand, PanelProof } from "@/components/sections/Proof";
import { Audiences } from "@/components/sections/Audiences";
import { ScanChat } from "@/components/sections/ScanChat";
import { Capabilities } from "@/components/sections/Capabilities";
import { Process } from "@/components/sections/Process";
import { Statement } from "@/components/sections/Statement";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";

/* SIRA — denetim notu: eskisinde hero-proof · prf · pvw · ship arka arkaya
   geliyordu; ziyaretçi kime hitap edildiğini öğrenmeden 3.225px ürün ekranı
   görüyordu. `Audiences` (kimler) yukarı alındı.

   `Statement` (tam ekran söz) önce fiyatlandırmadan hemen önceydi; kullanıcı
   "o kısım buradan sonrasına gelmeli" deyince HERO'NUN HEMEN ALTINA taşındı.
   Akış şimdi: vaat (hero) → güven (logolar) → döngünün adı (Ölç·Düzelt·Kanıtla)
   → ürünün kendisi. Tonal bant ikiye ayrıldı: burada bir kez, fiyattan
   itibaren bir kez daha.

   `Competitors` ("Rakip nerede kazanıyor") KALDIRILDI — kullanıcı o slotta
   "nasıl çalışır" istedi, `Process` oraya alındı. Rakip anlatısı kaybolmadı:
   Audiences'ta madde, Pricing'de "rakip takibi" satırı, LivePanel'de canlı
   "Rakip açığı" metriği + "Rakipler" sekmesi duruyor.
   Yan fayda: Process'in kuyruğundaki "rakamı görüşmede netleştiriyoruz"
   cümlesi artık ₺2.990/₺9.990 yazan tablonun hemen üstünde durmuyor —
   hizmet işi (kapsama göre) ile SaaS paketi (liste fiyatı) birbirine
   karışmıyor. */

export default function Page() {
  return (
    <>
      <Nav />
      <main id="main">
        {/* STICKY CARD FLOW — hero yerinde sabitlenir, söz bölümü ÜSTÜNE kayar.
            Kurulum: ortak bir `relative` kap; hero `sticky top-0 z-0`, üstüne
            gelen bölüm `relative z-10` ve OPAK zeminli (bg-deep) — saydam olursa
            hero'nun üstünden okunur.
            ⚠️ Kap şart: sticky, en yakın kaydırma atasının SONUNA kadar yapışır.
               Kap olmasaydı hero sayfanın tamamı boyunca ekranda kalırdı. */}
        <div className="relative">
          <HeroSahne>
            <Hero />
            <TrustBand />
          </HeroSahne>
          <div className="relative z-10">
            <Statement />
          </div>
        </div>

        <PanelProof />
        <Audiences />
        <ScanChat />
        <Process />
        <Capabilities />
        <Pricing />
        <Faq />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
