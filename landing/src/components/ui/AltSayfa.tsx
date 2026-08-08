import { Nav } from "@/components/sections/Nav";
import { Footer } from "@/components/sections/Footer";

/* ——— ALT SAYFA KABUĞU ———
   Ana sayfa dışındaki her sayfanın (blog, değişiklikler, vakalar ve vaka
   detayı) nav + footer kabuğu. Tek yerde duruyor ki dört sayfa birbirinden
   ayrışmasın.

   ⚠️⚠️ `bindirme={false}` BU KABUĞUN VAR OLMA SEBEBİ. Footer'ın varsayılan
      hâli `-mt-[var(--footer-bindirme)]` ile kendinden önceki bölümün üzerine
      92svh biniyor; ana sayfada bunun tutunacağı yer var (page.tsx'teki boş
      div). Alt sayfalarda YOK — bindirme açık kalırsa footer içeriğin son
      ekranını yiyip yutuyor. Buraya elle `<Footer />` yazma, kabuğu kullan.

   ⚠️ BÖLÜM SAYACI (`BolumSayaci`) BURAYA GİRMİYOR, bilerek: `data-bolum`
      işaretli dokuz bölümü ana sayfada arıyor, alt sayfada hiçbirini bulamaz
      ve boş bir ray olarak asılı kalır.

   ⚠️ NAV'IN ÇAPALARI (`/#fiyat` vb.) buradan çalışıyor: alt sayfada tam
      gezinme, ana sayfada `YumusakKaydirma` yakalayıp yumuşak kaydırma.
      Nav.tsx'teki nota bak.

   ⚠️ 404 (`not-found.tsx`) BU KABUĞU KULLANMIYOR — orada tam ekran üzgün kurt
      klibi var ve kendi çıkış butonunu taşıyor. Nav/footer eklemek istenirse
      ayrı bir karar; buraya sessizce dahil etme. */
export function AltSayfa({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      {children}
      <Footer bindirme={false} />
    </>
  );
}
