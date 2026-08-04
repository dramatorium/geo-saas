"use client";

import { motion } from "motion/react";
import { usePress } from "@/lib/motion";
import { ArrowRight } from "./Icons";

/* Denetim: tek sayfada 4 farklı yarıçap (999/16/14/12) ve İKİ farklı birincil renk
   (terrakota "Ücretsiz tara" ile mor-siyah "Pro'ya geç") vardı — ziyaretçi ana eylemi
   şekilden ayırt edemiyordu. Burada üç varyant var, hepsi pill, tek birincil renk. */

type Variant = "primary" | "secondary" | "ghost";

/* TEK BUTON STİLİ — beyaz dolgu, koyu metin, yuvarlatılmış dikdörtgen (referans:
   Linear'ın "Sign up" butonu). Terrakota dolgu kaldırıldı; aksan artık yalnız
   metin, tik ve rozetlerde yaşıyor. Hiyerarşi renkle değil KONUMLA kuruluyor. */
const base =
  "inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold leading-tight " +
  "cursor-pointer transition-colors duration-200 select-none";

/* `sm` YALNIZ nav içindir. Eski landing 39px idi; kullanıcı "küçült" deyince
   ~32pxe indi. Bar 53pxte kalsın diye hapın dikey dolgusu 6 → 11px çıkarıldı.
   min-h-11 (44px) bilerek YOK — 44px kuralı dokunmatik hedefler için; nav CTA.sı
   masaüstünde imleçle kullanılıyor, mobilde hamburger paneline düşüyor (orada tam boy). */
const sizes = {
  sm: "px-3.5 py-[6px] text-[0.8rem] leading-[1.45]",
  md: "px-5 py-3 text-[0.95rem] min-h-11",
  lg: "px-6 py-3.5 text-base min-h-12",
} as const;

const variants: Record<Variant, string> = {
  primary: "bg-t1 text-bg hover:bg-white",
  secondary: "bg-t1 text-bg hover:bg-white",
  ghost: "bg-transparent text-ac hover:text-ac-dim px-1.5 py-1 min-h-0 font-semibold",
};

type Props = {
  children: React.ReactNode;
  href?: string;
  variant?: Variant;
  size?: keyof typeof sizes;
  arrow?: boolean;
  className?: string;
  type?: "button" | "submit";
  onClick?: () => void;
  "aria-label"?: string;
};

export function Button({
  children,
  href,
  variant = "primary",
  size = "md",
  arrow,
  className = "",
  type = "button",
  onClick,
  ...rest
}: Props) {
  const press = usePress();
  const cls = `${base} ${variant === "ghost" ? "" : sizes[size]} ${variants[variant]} ${className}`;
  const inner = (
    <>
      {children}
      {arrow && <ArrowRight className="size-[18px] shrink-0" />}
    </>
  );

  if (href) {
    return (
      <motion.a href={href} className={cls} {...press} {...rest}>
        {inner}
      </motion.a>
    );
  }
  return (
    <motion.button type={type} onClick={onClick} className={cls} {...press} {...rest}>
      {inner}
    </motion.button>
  );
}
