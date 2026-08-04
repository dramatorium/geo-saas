"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * SABİTLENEN PANEL — sayfanın ikinci scrollytelling noktası.
 *
 * Panel sağda ekrana sabitlenir; sol kolon kaydıkça dört madde sırayla
 * vurgulanır. Kaydırma burada GERÇEK BİR SIRAYA karşılık geliyor (panelde
 * neye bakacağının sırası), dekor değil — bu yüzden hak ediyor.
 *
 * ⚠️ Vurgu YALNIZ RENKLE değil: aktif maddede terrakota ray + numara + t1 metin,
 *    pasifte t3. Renk tek başına bilgi taşımıyor; rayın konumu da söylüyor.
 * ⚠️ Scroll'a bağlı olduğu için 07-12 kuralınca reduce-motion'da YAŞAR.
 *    Yine de hiçbir madde okunamaz hâle gelmiyor (t3 = 6,20:1 ✓).
 * ⚠️ MOBİLDE sabitleme YOK: tek kolonda panel ile liste üst üste binerdi.
 *    Orada normal akış — `-order-1` ile önce panel, sonra maddeler.
 * ⚠️ Madde bloklarının lg'de min-h-[46vh] olması ŞART: sticky'nin kayacak
 *    yolu buradan geliyor. Kısa bloklarla panel sabitlenmeden bölüm bitiyor.
 */

const ITEMS = [
  {
    t: "Rakip görünürlüğü karşılaştırması",
    d: "Her hedef sorguda sen ve rakiplerin yan yana. Hangi motorda kim çıkıyor, tek tabloda.",
  },
  {
    t: "Pazar payı (SoV)",
    d: "Kategorindeki toplam alıntılamanın yüzde kaçı sana ait, zaman içinde nasıl değişiyor.",
  },
  {
    t: "Seni geçtiği promptlar",
    d: "Rakibin önde olduğu sorguların listesi — hangi motorda geçtiğiyle birlikte.",
  },
  {
    t: "Sıra farkı",
    d: "Senin pozisyonun / onun pozisyonu. Kapatılacak mesafe rakamla duruyor.",
  },
];

export function Competitors() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();

  /* ⚠️ İLK DENEME bölüm ilerlemesinden (scrollYProgress × madde sayısı) hesaplıyordu
     ve vurgu BİR ADIM ÖNDE gidiyordu: gözün ortasındaki madde 02 iken 03 parlıyordu.
     Oran eşlemesi, maddelerin ekranda nerede durduğunu bilmiyor.
     Şimdi doğrudan ölçülüyor: ekran merkezine en yakın madde aktif. Gözün gördüğü
     ile her zaman aynı. */
  useMotionValueEvent(scrollY, "change", () => {
    const mid = window.innerHeight / 2;
    let best = 0;
    let bestD = Infinity;
    itemRefs.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setActive(best);
  });

  return (
    <section className="band">
      <div className="wrap">
        <Reveal className="max-w-[44rem]">
          <SectionHead eyebrow="Rakip nerede kazanıyor?" title="Prompt prompt gör." />
          <RevealItem as="p">
            <span className="mt-5 block text-lead leading-relaxed text-t2">
              Her hedef sorguda kim önde — pazar payı, sıra farkı ve seni geçtiği promptlar,
              hangi motorda olduğuyla birlikte.
            </span>
          </RevealItem>
        </Reveal>

        <div className="grid12 mt-14 items-start">
          {/* SOL — kayan liste */}
          <div ref={scrollRef} className="col-span-full lg:col-span-5">
            <p className="lab">Panelde</p>

            <ol className="mt-6 flex flex-col">
              {ITEMS.map((item, i) => {
                const on = reduce || active === i;
                return (
                  <li
                    key={item.t}
                    ref={(el) => {
                      itemRefs.current[i] = el;
                    }}
                    className="flex min-h-[12rem] flex-col justify-center border-l-2 py-6 pl-6 transition-colors duration-300 lg:min-h-[46vh]"
                    style={{ borderColor: on ? "var(--color-ac-fill)" : "var(--color-line-3)" }}
                  >
                    <span
                      className="font-mono text-xs tracking-[0.12em] transition-colors duration-300"
                      style={{ color: on ? "var(--color-ac)" : "var(--color-t3)" }}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h3
                      className="mt-2 transition-colors duration-300"
                      style={{ color: on ? "var(--color-t1)" : "var(--color-t3)" }}
                    >
                      {item.t}
                    </h3>
                    <p
                      className="mt-2.5 max-w-prose leading-relaxed transition-colors duration-300"
                      style={{ color: on ? "var(--color-t2)" : "var(--color-t3)" }}
                    >
                      {item.d}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* SAĞ — sabitlenen panel */}
          <div className="col-span-full -order-1 lg:order-none lg:sticky lg:top-24 lg:col-span-7 lg:self-start">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
              className="overflow-hidden rounded-[var(--radius-surface)] bg-panel"
            >
              <Image
                src="/img/panel-rakip-dark.webp"
                alt="Okami paneli — Rakipler ekranı: rakip görünürlüğü, pazar payı (SoV) ve seni geçtiği promptlar tablosu"
                width={1600}
                height={1100}
                sizes="(max-width: 1024px) 100vw, 655px"
                className="block h-auto w-full"
              />
            </motion.div>

            {/* nerede olduğun — panelin altında dört segment, ekran okuyucuya da bildiriliyor */}
            <div className="mt-4 hidden items-center gap-2 lg:flex">
              {ITEMS.map((it, i) => (
                <span
                  key={it.t}
                  className="h-0.5 flex-1 rounded-full transition-colors duration-300"
                  style={{ background: active === i ? "var(--color-ac-fill)" : "var(--color-line-3)" }}
                />
              ))}
            </div>
            <p className="sr-only" aria-live="polite">
              {active + 1}. madde: {ITEMS[active].t}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
