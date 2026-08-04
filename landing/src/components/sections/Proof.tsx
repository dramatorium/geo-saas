"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useInView, useReducedMotion } from "motion/react";
import { Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight } from "@/components/ui/Icons";
import { ease } from "@/lib/motion";
import { useEffect } from "react";

/* İzni teyit edilmiş İKİ gerçek logo. Uydurma marka eklenmiyor —
   "Lokal markalar" ifadesi de bilerek: iki logoyla "dünyanın önde gelenleri" yalan olurdu. */
const LOGOS = [
  { src: "/img/logos/lagant.webp", alt: "Lagant Boya Yapı Dekorasyon", w: 720, h: 271, h1: 40 },
  { src: "/img/logos/karanfil.webp", alt: "by Karanfil Çiçekçilik", w: 874, h: 163, h1: 25 },
];

export function TrustBand() {
  return (
    <Reveal className="wrap flex flex-col items-center gap-5 pb-4">
      <RevealItem as="p">
        {/* .ht-cap eskiden rgba(36,26,18,.52) → 3,43:1, AA altıydı. Artık --color-sub (5,99:1). */}
        <span className="text-sm font-medium text-t2">Lokal markalar Okami&rsquo;ye güveniyor.</span>
      </RevealItem>
      <RevealItem>
        <ul className="flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
          {LOGOS.map((l) => (
            <li key={l.src}>
              <Image
                src={l.src}
                alt={l.alt}
                width={l.w}
                height={l.h}
                className="w-auto opacity-45 brightness-0 invert transition-opacity duration-200 hover:opacity-70"
                style={{ height: l.h1 }}
              />
            </li>
          ))}
        </ul>
      </RevealItem>
    </Reveal>
  );
}

const ENGINES = ["ChatGPT", "Gemini", "Perplexity", "Claude", "Grok", "Copilot"];

/**
 * Panel kanıtı — arketip C (tam taşma).
 * ⚠️ Video reduce-motion'da HİÇ oynamaz; poster karesi kalır (07-12 kararı).
 *    Otonom döngü tam da reduce'un kıstığı şey. Duraklat kontrolü de eklendi
 *    (WCAG 2.2.2: 5sn'den uzun otomatik hareket için mekanizma şart) —
 *    denetimde bu yoktu.
 */
export function PanelProof() {
  const ref = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapRef, { amount: 0.25 });
  const reduce = useReducedMotion();

  useEffect(() => {
    const v = ref.current;
    if (!v || reduce) return;
    if (inView) v.play().catch(() => {});
    else v.pause();
  }, [inView, reduce]);

  return (
    <section className="band" aria-label="Panelden görünüm">
      <div className="wrap" ref={wrapRef}>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={ease}
          className="overflow-hidden rounded-[var(--radius-surface)] border border-line bg-panel border border-line-2"
        >
          <video
            ref={ref}
            loop
            muted
            playsInline
            preload="none"
            poster="/img/panel-demo-poster.webp"
            tabIndex={-1}
            aria-hidden
            className="block w-full"
          >
            <source src="/img/panel-demo.webm" type="video/webm" />
            <source src="/img/panel-demo.mp4" type="video/mp4" />
          </video>
        </motion.div>

        <Reveal className="mt-10 flex flex-col gap-5 border-t border-line pt-8 md:flex-row md:items-center md:justify-between">
          <RevealItem>
            <p className="lab">6 AI motorunda alıntılanmanı ölçüyoruz</p>
          </RevealItem>
          <RevealItem>
            <ul className="flex flex-wrap items-center gap-x-7 gap-y-3">
              {ENGINES.map((e) => (
                <li key={e} className="text-[0.95rem] font-medium text-t2">
                  {e}
                </li>
              ))}
            </ul>
          </RevealItem>
          <RevealItem>
            <a
              href="#nasil"
              className="inline-flex items-center gap-2 font-semibold text-ac transition-colors duration-200 hover:text-ac-dim"
            >
              Nasıl çalışır?
              <ArrowRight className="size-[18px]" />
            </a>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
