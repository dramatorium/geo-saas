"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, useReducedMotion } from "motion/react";

/**
 * TAM EKRAN SÖZ — hero'nun hemen altında.
 *
 * İşi: ürünün döngüsünü tek nefeste söylemek. Hero vaadi kurar, bu bölüm
 * vaadin ADINI koyar, sonrasında ürün onu gösterir. Sayfanın geri kalanı sola dayalı editoryal;
 * burası bilerek ortalı ve tam ekran — ritim değişimi bölümlerin arasına
 * bir duraklama koyuyor.
 *
 * ⚠️ METİN UYDURMA DEĞİL: üç kelime sayfanın kendi yapısı (ölç → düzelt → kanıtla),
 * alttaki cümle ise SSS'teki cevabın birebir aynısı ("Uydurma sonuç üretiyor
 * musunuz?"). Yeni bir iddia eklenmedi.
 *
 * ⚠️ ZEMİN sayfa rengiyle AYNI (bg), tonal bant DEĞİL. Önce bg-deep + yuvarlak
 *    üst köşe denendi: karanlık sayfada sayfadan daha koyu bir şerit boşluk gibi
 *    okunuyordu ("şu siyahlık olmamalı"). Aynı tonda olunca hero temiz bir
 *    silinme ile örtülüyor; kart kenarı görünmüyor, gerek de yok.
 *
 * ⚠️ HAREKET scroll.a bağlı, otonom değil: kaydırdıkça kelimeler sırayla
 * aydınlanır, durursan durur. 07-12 kuralına göre reduce-motion'da YAŞAR —
 * o yüzden kelimeler hiçbir anda görünmez olmuyor, yalnız t3 → t1 arası
 * renk değiştiriyor. Okunurluk her karede korunuyor.
 */

const WORDS = ["Ölç.", "Düzelt.", "Kanıtla."];

export function Statement() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  return (
    <section
      ref={ref}
      className="flex min-h-[100svh] items-center bg-bg py-16"
      aria-label="Okami'nin çalışma döngüsü"
    >
      <div className="wrap w-full">
        <div className="mx-auto max-w-4xl text-center">
          <p className="lab">Ölçmekle kalmıyoruz</p>

          <h2 className="mt-8 font-display text-[clamp(3rem,9vw,7rem)] leading-[1.02] tracking-[-0.035em]">
            {WORDS.map((w, i) => (
              <Word key={w} text={w} index={i} progress={scrollYProgress} reduce={!!reduce} />
            ))}
          </h2>

          <p className="mx-auto mt-12 max-w-[42rem] text-lead leading-relaxed text-balance text-t2">
            Tüm skorlar gerçek motor yanıtlarına dayanır; doğrulanmamış hiçbir şeyi
            &ldquo;kanıt&rdquo; diye göstermeyiz. Bir iyileştirmenin işe yaradığını söylemeden
            önce before/after ölçümüyle doğrularız.
          </p>
        </div>
      </div>
    </section>
  );
}

function Word({
  text,
  index,
  progress,
  reduce,
}: {
  text: string;
  index: number;
  progress: ReturnType<typeof useScroll>["scrollYProgress"];
  reduce: boolean;
}) {
  /* Her kelime kendi aralığında aydınlanıyor. Aralıklar bölümün görüş alanındaki
     ilerlemesine göre: bölüm ortalanırken üçü de sırayla t1'e ulaşıyor. */
  const start = 0.18 + index * 0.12;
  const color = useTransform(
    progress,
    [start, start + 0.14],
    ["var(--color-t3)", "var(--color-t1)"],
  );

  return (
    <motion.span
      className="block"
      style={reduce ? { color: "var(--color-t1)" } : { color }}
    >
      {text}
    </motion.span>
  );
}
