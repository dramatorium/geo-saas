"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useInView, useReducedMotion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { spring, useYuklemedeGorunur } from "@/lib/motion";

/* Arketip B — bölünmüş kanıt, 4/8, İKİSİ DE ÜSTTEN HİZALI.
   Denetim: eski `prf`de başlık 168px'ten, içerik 310px'ten başlıyordu (142px kaçık)
   ve sol kolonda bilgi taşımayan, mobilde tamamen gizlenen dekoratif bir kart vardı. */

const ENGINE_HITS = [
  { name: "Gemini", hit: true },
  { name: "Perplexity", hit: true },
  { name: "ChatGPT", hit: false },
  { name: "AI Overviews", hit: false },
  { name: "Claude", hit: false },
  { name: "Grok", hit: false },
];

export function ScanChat() {
  const ref = useRef<HTMLDivElement>(null);
  const gorusAlani = useInView(ref, { once: true, amount: 0.25 });
  /* ⚠️ Yenilemede sohbet balonları gizli kalıyordu — bkz. useYuklemedeGorunur. */
  const yuklemede = useYuklemedeGorunur(ref);
  const inView = gorusAlani || yuklemede;
  const reduce = useReducedMotion();

  /* Sayfanın tek "kurgulanmış an"ı: mesajlar sırayla düşer.
     Reduce-motion'da hepsi zaten yerinde — gecikme de yok. */
  const msg = (i: number) =>
    reduce
      ? { initial: false as const, animate: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y: 14 },
          animate: inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 },
          transition: { ...spring, delay: 0.15 + i * 0.55 },
        };

  return (
    <section className="band">
      <div className="wrap grid12 items-start">
        <div className="col-span-full md:col-span-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <Reveal>
            <SectionHead eyebrow="Rakipler ölçer." title="Biz düzeltip kanıtlarız." />
            <RevealItem as="p">
              <span className="mt-5 block text-lead leading-relaxed text-t2">
                Sorguyu sor, hangi motorda anıldığını gör, eksik yapısal sinyali aynı yerden
                yayına al.
              </span>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full md:col-span-6 lg:col-span-8" ref={ref}>
          <div className="overflow-hidden rounded-[var(--radius-surface)] border border-line bg-panel">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <span className="text-sm font-medium text-t2">Hızlı tarama</span>
              <span className="lab">demo</span>
            </div>

            <div className="flex flex-col gap-4 p-5 sm:p-6">
              {/* 1 — kullanıcı */}
              <motion.p
                {...msg(0)}
                className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-elev border border-line-2 px-4 py-3 text-[0.95rem] leading-relaxed text-t1"
              >
                &ldquo;en iyi yapı market İstanbul&rdquo; — bu sorguda görünüyor muyum?
              </motion.p>

              {/* 2 — Okami */}
              <motion.div {...msg(1)} className="flex max-w-[92%] items-start gap-3">
                <Image
                  src="/img/logo-okami-mark-moon.svg"
                  alt=""
                  width={150}
                  height={150}
                  className="mt-1 size-6 shrink-0"
                />
                <div className="rounded-2xl rounded-tl-md bg-raise px-4 py-3">
                  <p className="text-[0.95rem] leading-relaxed">
                    6 motordan <strong className="font-semibold">2&rsquo;sinde</strong> anılıyorsun.
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {ENGINE_HITS.map((e) => (
                      <li
                        key={e.name}
                        className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm ${
                          e.hit
                            ? "border-line-2 bg-elev font-medium text-t1"
                            : "border-line bg-transparent text-t3"
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${e.hit ? "bg-pos" : "bg-line-3"}`}
                          aria-hidden
                        />
                        {e.name}
                        <span className="sr-only">{e.hit ? " — anılıyor" : " — anılmıyor"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>

              {/* 3 — kullanıcı */}
              <motion.p
                {...msg(2)}
                className="ml-auto w-fit rounded-2xl rounded-br-md bg-elev border border-line-2 px-4 py-3 text-[0.95rem] text-t1"
              >
                Neden?
              </motion.p>

              {/* 4 — Okami + eylem */}
              <motion.div {...msg(3)} className="flex max-w-[92%] items-start gap-3">
                <Image
                  src="/img/logo-okami-mark-moon.svg"
                  alt=""
                  width={150}
                  height={150}
                  className="mt-1 size-6 shrink-0"
                />
                <div className="rounded-2xl rounded-tl-md bg-raise px-4 py-3">
                  <p className="text-[0.95rem] leading-relaxed">
                    Hizmet sayfanda <strong className="font-semibold">FAQPage şeması</strong> yok ve{" "}
                    <strong className="font-semibold">llms.txt</strong> kapsam satırı eksik —
                    motorlar seni bu sorguya bağlayamıyor. 3 yapısal varlık hazır.
                  </p>
                  <Button href="#iletisim" className="mt-4" size="md">
                    Sitene deploy et
                  </Button>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
