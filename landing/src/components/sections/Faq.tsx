"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight, ChevronDown } from "@/components/ui/Icons";
import { ease } from "@/lib/motion";

/* ⚠️ DÜZEN ÜSTÜNDEKİ KARŞILAŞTIRMA TABLOSUYLA AYNI RİTİMDE — kullanıcı
   isteği ("sss'in tasarımını yukarıdaki gibi yap"). Eskiden 12'li gridde
   4+8 iki sütundu: solda sabitlenmiş başlık, sağda sorular. Yani sorular
   sayfanın üçte birinden başlıyordu ve hemen üstündeki tam genişlik
   tablosuyla iki ayrı hizada duruyordu.
   Şimdi: başlık üstte, sorular TAM GENİŞLİK, satır ayracı ve dikey ritim
   tabloyla aynı (`border-line/60`).
   ⚠️ `border-line-3` → `border-line/60`: tablo o tonu kullanıyor, iki blok
      üst üste gelince farklı ayraç rengi göze batıyordu. */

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
      <div className="wrap">
        <Reveal>
          <SectionHead eyebrow="Sık sorulanlar." title="Kısa cevaplar." />
        </Reveal>

        <Reveal className="mt-10 flex flex-col" stagger={0.05}>
          {QA.map((item, i) => (
            <RevealItem
              key={item.q}
              className="border-b border-line/60 first:border-t first:border-line/60"
            >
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

        {/* ⚠️ "Tüm soruları gör" ARTIK LİSTENİN ALTINDA, başlığın yanında değil:
            tam genişlik düzeninde sol sütun kalmadı. Yeri de daha doğru —
            dört soruyu okuyup cevabını bulamayan kişi tam buraya iner. */}
        <Reveal className="mt-8">
          <a
            href="/sss.html"
            className="inline-flex items-center gap-2 font-semibold text-ac transition-colors duration-200 hover:text-ac-dim"
          >
            Tüm soruları gör
            <ArrowRight className="size-[18px]" />
          </a>
        </Reveal>
      </div>
    </section>
  );
}
