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

/** Bölüm başlığı: h2, isteğe bağlı üst satır (`eyebrow`) ve lede.
 *  İki satırlı motif: `eyebrow` verilirse h2'nin içinde gri bir üst satır
 *  basılıyor; rengi `.eyebrow-line` kuralında (globals.css, t3). Burada eskiden
 *  ".55 alfa (3,75:1)" yazıyordu; krem dönemin değeriydi, geçerli değil. */
/* ⚠️⚠️ BAŞLIK VARSAYILANI (2026-09-13, kullanıcının onayladığı "tek bölüm
   başlığı ölçeği" planı). h2 önceden SINIFSIZDI ve taban kuraldan
   `--font-head` (o gün Urbanist) ile `--text-h2` (44px) alıyordu; anlatı
   bölümlerinin başlıkları ise Archivo ve `text-bolum`. Aynı sayfada iki
   başlık sistemi okunuyordu. Varsayılan artık anlatı başlıklarının sınıfı:
   Archivo, `text-bolum` (1440px'te 56px), 1.1 satır aralığı.
   ⚠️ ÇAĞIRANLAR: Pricing, Faq, Contact (ana sayfada), Audiences ve ScanChat
      (sayfada değil). Hiçbiri `titleClass` geçmiyor, beşi birden değişti.
   ⚠️ Tek bir bölümün başlığını ayırmak için yalnız o bölüme `titleClass`
      geç; varsayılana dokunursan beşi birden değişir.
   ⚠️ Geri almak için varsayılanı "" yap: h2 taban kurala düşer (44px; aile
      o kuralda da artık Archivo). */
/* ⚠️ `ledeClass` VARSAYILANI `text-lead` (17px). Tek bir bölümün lede'sini
   küçültmek için `--text-lead` jetonuna ya da buradaki varsayılana DOKUNMA,
   bu bileşeni kullanan her bölüm birden değişir; yalnız o bölüme `ledeClass`
   geç (Fiyat öyle yapıyor). Eski not "sayfada yedi yerde" diyordu; 2026-09-13
   taramasında lede basan çağıranlar yalnız Pricing ve Audiences. */
export function SectionHead({
  eyebrow,
  title,
  lede,
  ledeClass = "text-lead",
  titleClass = "font-display text-bolum leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-t1",
  className = "",
}: {
  eyebrow?: string;
  title: string;
  /* DÜĞÜM KABUL EDİYOR (2026-09-14): fiyat bölümünün lede'i Yöntem bölümüne
     bağlantı veriyor (`Pricing.tsx`, lede notu). Düz metin geçen çağıranlar
     değişmedi. */
  lede?: React.ReactNode;
  ledeClass?: string;
  titleClass?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <RevealItem as="h2" className={titleClass}>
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
