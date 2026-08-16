"use client";

import { useReducedMotion } from "motion/react";
import { ArrowRight } from "@/components/ui/Icons";

/* ——— "SAYFANIN BAŞINA DÖN" ———
   ⚠️⚠️ NEDEN BAĞLANTI DEĞİL DÜĞME (08-14 ölçümü): footer'daki ok `<a href="#">`
      idi ve 38 sayfanın HEPSİNDE aynıydı. `href="#"` adres çubuğuna `#`
      bırakıyor ve geçmişe boş bir kayıt atıyor: kullanıcı geri tuşuna
      bastığında hiçbir yere gitmiyor, aynı sayfada kalıyor.
   ⚠️ Ana sayfada `YumusakKaydirma` motoru `#`i yakalayıp yumuşak taşıyordu,
      yani kusur GÖRÜNMÜYORDU; ama motor reduce-motion ve dokunmatikte HİÇ
      kurulmuyor (bilinçli), orada davranış sert zıplama + kirli geçmişti.
      Düğmede iki durum da temiz.
   ⚠️ Hedef bir çapa DEĞİL (`#top` gibi): çapa da adres çubuğuna yazılır ve
      aynı geçmiş kirliliğini üretir.
   ⚠️ reduce-motion'a saygı: kaydırmayı animasyonla ele geçirmek tam olarak o
      tercihin koruduğu şey; o hâlde anında atlıyoruz.
   ⚠️ `aria-label` KALMAK ZORUNDA: düğmenin görünür metni yok, yalnız ok
      ikonu var. */
export function BasaDon() {
  const reduce = useReducedMotion();
  return (
    <button
      type="button"
      aria-label="Sayfanın başına dön"
      onClick={() =>
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })
      }
      className="grid size-11 shrink-0 place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1"
    >
      <ArrowRight className="size-4 -rotate-90" />
    </button>
  );
}
