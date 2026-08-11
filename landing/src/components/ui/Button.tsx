"use client";

import { motion } from "motion/react";
import { usePress } from "@/lib/motion";
import { ArrowRight } from "./Icons";

/* Denetim: tek sayfada 4 farklı yarıçap (999/16/14/12) ve İKİ farklı birincil renk
   (terrakota "Ücretsiz tara" ile mor-siyah "Pro'ya geç") vardı — ziyaretçi ana eylemi
   şekilden ayırt edemiyordu. Burada üç varyant var, hepsi pill, tek birincil renk. */

type Variant = "primary" | "secondary" | "ghost";

/* TEK BUTON STİLİ — beyaz dolgu, koyu metin, DİKDÖRTGENİMSİ (radius 6px).
   Referans Linear'ın "Sign up" butonu; Linear'ın kendi ölçeğinde de --radius-8 var.
   ⚠️ Nav CTA'sı bir ara 15px yapılmıştı (kabın 22px yarıçapı − 7px dolgu = iç içe
      yarıçap kuralı). Geometrik olarak doğruydu ama 31px'lik butonda hapa dönüyordu;
      kullanıcı "daha dikdörtgenimsi" dedi. Sonra 8px de yumuşak bulundu; 8/6/4 yan yana üretilip 6px seçildi.
      Tüm butonlar tek değerde: 6px (Linear ölçeğinde --radius-6). Terrakota dolgu kaldırıldı; aksan artık yalnız
   metin, tik ve rozetlerde yaşıyor. Hiyerarşi renkle değil KONUMLA kuruluyor. */
const base =
  "group inline-flex items-center justify-center gap-1.5 rounded-[6px] font-semibold leading-tight " +
  "cursor-pointer transition-[background,box-shadow] duration-200 select-none";

/* `sm` YALNIZ nav içindir. Eski landing 39px idi; kullanıcı "küçült" deyince
   ~32pxe indi. Bar 53pxte kalsın diye hapın dikey dolgusu 6 → 11px çıkarıldı.

   ⚠️⚠️ 08-11 DÜZELTMESİ — ESKİ NOT YANLIŞTI. Burada "min-h-11 (44px) bilerek
      YOK, çünkü nav CTA'sı mobilde hamburger paneline düşüyor" yazıyordu.
      ÖLÇÜLDÜ (375×812): buton üst çubukta GÖRÜNÜR durumda, 84×30px —
      hamburger panelindeki kopyaya EK olarak duruyor (`Nav.tsx` mobilde
      etiketi "Başla"ya kısaltıyor, gizlemiyor). Yani muafiyetin dayandığı
      varsayım yanlıştı ve sayfanın en önemli dönüşüm hedefi mobilde 30px
      yükseklikle kalıyordu.
   ⚠️ ÇÖZÜM GÖRSEL BOYUTU DEĞİŞTİRMİYOR: `min-height` verilseydi 44+14=58px
      olur ve 53px'lik bar taşardı. Onun yerine görünmez bir `::after`
      katmanı butonu dikeyde 44px'lik bir dokunma alanına yayıyor (WCAG 2.5.5
      için kabul edilen teknik). Genişlik zaten 84px, yatayda genişletme
      gereksiz. Bar yüksekliği ve tipografi AYNI kaldı. */
const sizes = {
  sm:
    "px-3.5 py-[6px] text-[0.8rem] leading-[1.45] " +
    "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 " +
    "after:-translate-y-1/2 after:content-['']",
  md: "px-5 py-3 text-[0.95rem] min-h-11",
  lg: "px-6 py-3.5 text-base min-h-12",
} as const;

/* Beyaz butona DERİNLİK: karanlık zeminde düz beyaz bir dikdörtgen kâğıt gibi
   duruyor. Çok hafif dikey gradyan (üst aydınlık → alt bir tık kısık) yüzeyi
   ışık almış gibi gösteriyor; hover'da düz beyaza çıkıp "yanıyor".
   ⚠️ Gölge değil gradyan: koyu zeminde drop-shadow zaten görünmüyor. */
const variants: Record<Variant, string> = {
  primary:
    "bg-white bg-gradient-to-b from-white to-[#e6e4df] text-bg " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.4)] " +
    "hover:from-white hover:to-white",
  secondary:
    "bg-white bg-gradient-to-b from-white to-[#e6e4df] text-bg " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.4)] " +
    "hover:from-white hover:to-white",
  ghost: "bg-transparent text-ac hover:text-ac-dim px-1.5 py-1 min-h-0 font-semibold shadow-none",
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
      {arrow && (
        <ArrowRight className="size-[18px] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
      )}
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
