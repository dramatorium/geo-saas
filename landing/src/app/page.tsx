import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { TrustBand, PanelProof } from "@/components/sections/Proof";
import { Audiences } from "@/components/sections/Audiences";
import { ScanChat } from "@/components/sections/ScanChat";
import { Competitors } from "@/components/sections/Competitors";
import { Capabilities } from "@/components/sections/Capabilities";
import { Process } from "@/components/sections/Process";
import { Statement } from "@/components/sections/Statement";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";

/* SIRA DEĞİŞTİ — denetim notu: eskisinde hero-proof · prf · pvw · ship arka arkaya
   geliyordu; ziyaretçi kime hitap edildiğini öğrenmeden 3.225px ürün ekranı görüyordu.
   `Audiences` (kimler) yukarı alındı: ürünün nasıl göründüğü → kime olduğu → nasıl işlediği.
   Tonal bant `Pricing` ile başlıyor: "ürün ne yapar" yarısı bitti, "nasıl alınır" başladı. */

export default function Page() {
  return (
    <>
      <Nav />
      <main id="main">
        <Hero />
        <TrustBand />
        <PanelProof />
        <Audiences />
        <ScanChat />
        <Competitors />
        <Capabilities />
        <Process />
        <Statement />
        <Pricing />
        <Faq />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
