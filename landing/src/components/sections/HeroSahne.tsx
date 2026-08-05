"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion, useScroll, useTransform, useReducedMotion } from "motion/react";
import { useScrubSpring } from "@/lib/motion";

/**
 * HERO SAHNESİ — sabitlenen hero + ÇEKİLME hareketi.
 *
 * Neden var: hero `sticky top-0` ile yerinde duruyor ve üstüne terrakota bölüm
 * biniyor. Ölçüldü — o geçiş boyunca (900px kaydırma) hero'da HİÇBİR ŞEY
 * olmuyordu: `opacity 1 / transform none / filter none`. Düz koyu bir
 * dikdörtgen hero'yu yutuyordu, sonra renk 198px'te bir anda patlıyordu.
 * Kullanıcı "daha smooth olsun" dedi; eksik olan, hero'nun GİDİYOR gibi
 * davranmasıydı.
 *
 * Çekilme: hafifçe küçülüp yukarı süzülüyor ve soluyor. Üstüne binen bölüm
 * böylece "kapak" değil, "önüne geçen katman" gibi okunuyor.
 *
 * ⚠️ BLUR YOK ve olmasın. Tam ekran `filter: blur()` kaydırma sırasında orta
 *    seviye cihazlarda kare düşürüyor; üstelik terrakota bölümün ÇIKIŞI zaten
 *    blur kullanıyor, ikisi arka arkaya gelince tekrar gibi duruyor.
 *    scale + opacity + y yalnız kompozit katmanda çalışıyor, bedavaya yakın.
 *
 * ⚠️ SÜRÜCÜ scrollY, bölümün kendi ref'i DEĞİL. Sebep: hero `sticky`, yani
 *    yapışıkken getBoundingClientRect'i sabit kalıyor ve useScroll'un
 *    hedef-tabanlı offset'leri (["start start","end start"]) hiçbir zaman 1'e
 *    ulaşmıyor. Ekran yüksekliğine göre ölçmek tek doğru yol.
 *
 * ⚠️ REDUCE-MOTION: scrub yaşar (07-12 kuralı) ama opaklık 0,45'e kadar
 *    düşmez — 0,72'de duruyor. Hero'nun içeriği o yolda hiçbir karede
 *    okunmaz hâle gelmiyor.
 */

export function HeroSahne({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  /* Aynı gerekçe Statement'takiyle bir: ham kaydırma sert takip ediyor.
     reduce-motion'da yay yok — yay, kaydırma bittikten sonra da süren bir
     harekettir. */
  const surucu = useScrubSpring(
    scrollY,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.01 }
      : { stiffness: 110, damping: 28, restDelta: 0.4 },
  );
  const [vh, setVh] = useState(0);

  useEffect(() => {
    const olc = () => setVh(window.innerHeight);
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* 800 yalnız ilk render'ın (vh henüz 0) yedeği; mount'tan sonra gerçek
     ekran yüksekliği geçiyor. scrollY 0'da her iki değerde de sonuç aynı
     olduğu için hidrasyonda fark üretmiyor. */
  const bitis = vh || 800;

  const scale = useTransform(surucu, [0, bitis], [1, 0.93]);
  const y = useTransform(surucu, [0, bitis], [0, -44]);
  const opacity = useTransform(surucu, [0, bitis], [1, reduce ? 0.72 : 0.45]);

  return (
    <div className="sticky top-0 z-0">
      <motion.div
        style={reduce ? { opacity } : { opacity, scale, y }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}
