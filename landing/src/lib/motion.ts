/**
 * OKAMI — hareket dili (Framer Motion / `motion/react`).
 *
 * Tek yerden tanımlanıyor ki sayfa boyunca aynı fizik kullanılsın. Denetimde
 * eski landing'in sorunu hareketin YOKLUĞU değil, her bölümün kendi süresini/
 * eğrisini yazmasıydı — tıpkı ızgarada olduğu gibi.
 *
 * ⚠️ REDUCE-MOTION: kullanıcının makinesinde Reduce Motion AÇIK; yani bu proje
 * için reduce yolu birincil deneyim, "bozuk yedek" değil. Kural (07-12 kararı):
 *   · giriş animasyonları → KESME değil, son hâle anında basılır (opacity 1, y 0)
 *   · scroll-orantılı ilerleme → YAŞAR (otonom değil; kullanıcı kaydırdıkça işler)
 *   · otonom döngüler (video, ambient) → HİÇ oynamaz
 * Bunu her bileşende tekrar yazmamak için `useReveal()` hazır varyant döndürür.
 */

import { useRef } from "react";
import {
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
  type MotionValue,
  type SpringOptions,
  type Transition,
  type Variants,
} from "motion/react";

/**
 * KAYDIRMA YAYI — `useSpring(scrollYProgress)` yerine BUNU kullan.
 *
 * ⚠️ NEDEN: `useScroll` ilk render'da 0 döndürüyor, gerçek değeri ancak
 *    ölçümden sonra veriyor. Düz `useSpring` o sıçramayı ANİMASYONLA
 *    kapatıyor — yani sayfayı ortadan yenileyince yay 0'dan gerçek konuma
 *    SÜPÜRÜYOR ve yol üstündeki her kareyi bir anlığına gösteriyor.
 *    Ölçüldü (kamera turu, turun 1.200px altında yenileme):
 *      +120ms bant 27px · +400ms 50px · +800ms 50px · +1.600ms 16px
 *    yani 0 olması gereken iki letterbox bandı ekranda beliriyordu — sayfayı
 *    yenileyince görünen "iki siyah boşluk" tam olarak buydu.
 *
 * Çözüm: İLK gerçek ölçümde yay animasyonsuz olarak oraya ATLIYOR (`jump`),
 * sonrasında normal yaylanıyor. Yumuşaklık korunuyor, süpürme yok.
 */
export function useScrubSpring(kaynak: MotionValue<number>, config: SpringOptions) {
  const yay = useSpring(kaynak, config);
  const ilk = useRef(true);
  useMotionValueEvent(kaynak, "change", (v) => {
    if (ilk.current) {
      ilk.current = false;
      yay.jump(v);
    }
  });
  return yay;
}

/** Yay: 21st.dev'in "tactile" hissi — ama abartısız. ~380ms'de oturur. */
export const spring: Transition = {
  type: "spring",
  stiffness: 260,
  damping: 30,
  mass: 0.9,
};

/** Mikro etkileşim: 150–300ms bandı (UX kuralı duration-timing). */
export const snap: Transition = { type: "spring", stiffness: 420, damping: 32 };

export const ease: Transition = { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] };

/**
 * Bölüm girişi. Kap `stagger` dağıtır, çocuklar `item` ile gelir.
 * transform + opacity dışında hiçbir şey animate edilmiyor (layout thrash yok).
 */
export function useReveal(stagger = 0.06) {
  const reduce = useReducedMotion();

  const container: Variants = {
    hidden: {},
    show: {
      transition: reduce
        ? { staggerChildren: 0, delayChildren: 0 }
        : { staggerChildren: stagger, delayChildren: 0.04 },
    },
  };

  const item: Variants = reduce
    ? { hidden: { opacity: 1, y: 0 }, show: { opacity: 1, y: 0 } }
    : { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: spring } };

  return { container, item, reduce };
}

/** Kart/buton kaldırma. Layout kaydırmaz — sadece transform. */
export function useHoverLift() {
  const reduce = useReducedMotion();
  if (reduce) return {};
  return {
    whileHover: { y: -3, transition: snap },
    whileTap: { y: -1, scale: 0.995, transition: snap },
  };
}

export function usePress() {
  const reduce = useReducedMotion();
  if (reduce) return {};
  return {
    whileHover: { scale: 1.02, transition: snap },
    whileTap: { scale: 0.97, transition: snap },
  };
}

/** Görüş alanına girince bir kez — sayfa boyunca aynı eşik. */
export const viewportOnce = { once: true, amount: 0.2, margin: "0px 0px -8% 0px" } as const;
