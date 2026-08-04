"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight, ChevronDown } from "@/components/ui/Icons";
import { ease } from "@/lib/motion";

/* Denetim: başlık ORTALI (merkez 720), altındaki liste SOLA DAYALI (merkez 548)
   → 172px kaçık iki eksen. Tek eksene indi: her şey sola dayalı, arketip A. */

const QA = [
  {
    q: "Uydurma sonuç üretiyor musunuz?",
    a: "Hayır. Tüm skorlar gerçek motor yanıtlarına dayanır; doğrulanmamış hiçbir şeyi “kanıt” diye göstermeyiz. Bir iyileştirmenin işe yaradığını söylemeden önce before/after ölçümüyle doğrularız.",
  },
  {
    q: "Kod yazmam gerekiyor mu?",
    a: "Hayır. Üç yol var: WordPress eklentisi, Cloudflare Worker ya da doğrudan Edge API. İlk ikisi kod gerektirmez.",
  },
  {
    q: "Sonuçları ne kadar sürede görürüm?",
    a: "İlk görünürlük skorunuzu ~2 dakikada alırsınız. Yapısal iyileştirmelerin etkisi, motorlar sitenizi yeniden taradıkça (genelde günler içinde) before/after ölçümüyle doğrulanır.",
  },
  {
    q: "Mevcut SEO çalışmamın yerine mi geçiyor?",
    a: "Hayır. Okami sitenizin sıralamasını değiştirmez; AI motorlarının sizi anlayıp alıntılayabilmesi için gereken yapısal sinyalleri üretir. SEO ajansınızla birlikte çalışır.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <section className="band bg-deep" id="sss">
      <div className="wrap grid12 items-start">
        <div className="col-span-full lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <Reveal>
            <SectionHead eyebrow="Sık sorulanlar." title="Kısa cevaplar." />
            <RevealItem>
              <a
                href="/sss.html"
                className="mt-6 inline-flex items-center gap-2 font-semibold text-ac transition-colors duration-200 hover:text-ac-dim"
              >
                Tüm soruları gör
                <ArrowRight className="size-[18px]" />
              </a>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full lg:col-span-8">
          <Reveal className="flex flex-col" stagger={0.05}>
            {QA.map((item, i) => (
              <RevealItem key={item.q} className="border-b border-line-3 first:border-t first:border-line-3">
                <h3>
                  <button
                    type="button"
                    onClick={() => setOpen(open === i ? null : i)}
                    aria-expanded={open === i}
                    aria-controls={`faq-a-${i}`}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left text-h4 font-semibold transition-colors duration-200 hover:text-ac"
                  >
                    {item.q}
                    <motion.span
                      animate={{ rotate: open === i ? 180 : 0 }}
                      transition={ease}
                      className="grid shrink-0 text-ac"
                    >
                      <ChevronDown />
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {open === i && (
                    <motion.div
                      id={`faq-a-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={ease}
                      className="overflow-hidden"
                    >
                      <p className="max-w-prose pb-6 leading-relaxed text-t2">{item.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
