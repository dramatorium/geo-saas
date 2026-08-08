"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import { useReveal, useYuklemedeGorunur, viewportOnce } from "@/lib/motion";

/**
 * Bölüm girişi. `Reveal` kap, `Reveal.Item` çocuk.
 * Reduce-motion'da her ikisi de son hâline basılır (kesme yok, gecikme yok).
 */
export function Reveal({
  children,
  className = "",
  stagger = 0.06,
  as: As = "div",
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
  as?: "div" | "section" | "ul" | "ol";
}) {
  const { container } = useReveal(stagger);
  const M = motion[As] as typeof motion.div;

  /* ⚠️ EMNİYET SUPABI — SİLME. Sayfa ortadan yenilendiğinde ekranda duran
     kartlar kalıcı olarak gizli kalıyordu. Gerekçe ve ölçümler
     `useYuklemedeGorunur` tanımında (lib/motion.ts). */
  const kap = useRef<HTMLDivElement>(null);
  const yuklemedeGorunur = useYuklemedeGorunur(kap);

  return (
    <M
      ref={kap}
      className={className}
      variants={container}
      initial="hidden"
      animate={yuklemedeGorunur ? "show" : undefined}
      whileInView="show"
      viewport={viewportOnce}
    >
      {children}
    </M>
  );
}

export function RevealItem({
  children,
  className = "",
  as: As = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "li" | "h2" | "p" | "article";
}) {
  const { item } = useReveal();
  const M = motion[As] as typeof motion.div;
  return (
    <M className={className} variants={item}>
      {children}
    </M>
  );
}

/** İki satırlı başlık motifi — gri üst satır + koyu alt satır.
 *  Gri satır artık .55 alfa (3,75:1). Eskisi .30 idi → 1,91:1, AA altı. */
/* ⚠️ `ledeClass` VARSAYILANI `text-lead` (17px) VE SAYFADA YEDİ YERDE
   KULLANILIYOR (hero, SSS, nasil, kimler, fiyat...). Tek bir bölümün lede'sini
   küçültmek için `--text-lead` token'ına ya da buradaki varsayılana DOKUNMA:
   yedisi birden değişir. Sadece o bölüme `ledeClass` geç. */
export function SectionHead({
  eyebrow,
  title,
  lede,
  ledeClass = "text-lead",
  className = "",
}: {
  eyebrow?: string;
  title: string;
  lede?: string;
  ledeClass?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <RevealItem as="h2">
        {eyebrow && <span className="eyebrow-line">{eyebrow}</span>}
        {title}
      </RevealItem>
      {lede && (
        <RevealItem as="p">
          <span className={`mt-4 block leading-relaxed text-t2 measure-wide ${ledeClass}`}>{lede}</span>
        </RevealItem>
      )}
    </div>
  );
}
