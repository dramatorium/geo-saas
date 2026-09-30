/* ⚠️⚠️ 2026-09-30: eski `sections/Nav` YERINE ortak `MaketNav`.
   Once alt sayfalar acik gri kapsullu, mavi dugmeli eski navbari kullaniyordu
   ve ana sayfa yeni koyu navbari; ayni sitede iki ayri ust menu vardi.
   `Nav.tsx` SILINMEDI, yalnizca buradan cagrilmiyor.
   ⚠️ Capalar `MaketNav` icinde `usePathname` ile yola gore uretiliyor:
      alt sayfada `/#fiyatlar`, ana sayfada `#fiyatlar`. Ciplak capa alt
      sayfada hicbir sey yapmaz. */
import { MaketNav } from "@/components/landing/MaketNav";
/* ⚠️⚠️ 2026-09-30: eski `sections/Footer` YERINE ortak `MaketKunye`.
   Ana sayfa maket footerini, alt sayfalar eskisini kullaniyordu; ikisi farkli
   sayida ic baglanti veriyordu. `Footer.tsx` SILINMEDI, yalnizca cagrilmiyor.
   ⚠️ `bindirme` destegi MaketKunye'de YOK ve gerekmiyor: o destek eski
      footerin yapiskan bindirmesi icindi, maket footerinde bindirme yok. */
import { MaketKunye } from "@/components/landing/MaketKunye";

/* ——— ALT SAYFA KABUĞU ———
   Ana sayfa dışındaki her sayfanın (blog, değişiklikler, vakalar ve vaka
   detayı) nav + footer kabuğu. Tek yerde duruyor ki dört sayfa birbirinden
   ayrışmasın.

   ⚠️⚠️ `bindirme={false}` BU KABUĞUN VAR OLMA SEBEBİ. Footer'ın varsayılan
      hâli `-mt-[var(--footer-bindirme)]` ile kendinden önceki bölümün üzerine
      92svh biniyor; ana sayfada bunun tutunacağı yer var (page.tsx'teki boş
      div). Alt sayfalarda YOK — bindirme açık kalırsa footer içeriğin son
      ekranını yiyip yutuyor. Buraya elle `<Footer />` yazma, kabuğu kullan.

   ⚠️ NAV'IN ÇAPALARI (`/#fiyat` vb.) buradan çalışıyor: alt sayfada tam
      gezinme, ana sayfada `YumusakKaydirma` yakalayıp yumuşak kaydırma.
      Nav.tsx'teki nota bak.

   ⚠️ 404 (`not-found.tsx`) BU KABUĞU KULLANMIYOR — orada tam ekran üzgün kurt
      klibi var ve kendi çıkış butonunu taşıyor. Nav/footer eklemek istenirse
      ayrı bir karar; buraya sessizce dahil etme. */
export function AltSayfa({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MaketNav />
      {children}
      <MaketKunye />
    </>
  );
}
