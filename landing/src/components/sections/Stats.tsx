"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useMotionValue, useReducedMotion } from "motion/react";

/**
 * SAYILAR — motorların hemen altında, 0'dan yukarı sayan bant.
 *
 * ⚠️ DÖRDÜ DE UYDURMA DEĞİL, sayfanın başka yerlerinde ZATEN iddia edilmiş
 *    şeyler; burada topluca gösteriliyor:
 *      6 motor        → Pricing, LivePanel, panel turu
 *      ~2 dakika      → Hero ("2 dakikada sonuç alın") ve SSS
 *      3 kurulum yolu → SSS: WordPress eklentisi · Cloudflare Worker · Edge API
 *      3 keşif dosyası→ Capabilities: llms.txt · ai-plugin.json · JSON-LD
 *    ⚠️ Buraya MÜŞTERİ SAYISI, BÜYÜME ORANI gibi bir şey ekleme. Sayfanın
 *       duruşu "doğrulanmamış hiçbir şeyi kanıt diye göstermeyiz"; ölçülmemiş
 *       bir rakam bu bölümde o duruşu tek başına bozar.
 *
 * ⚠️ SAYMA OTONOM BİR ANİMASYON — reduce-motion'da çalışmaz (07-12 kuralı).
 *    O yolda sayılar doğrudan son değerinde basılır; hiçbir bilgi kaybolmaz.
 * ⚠️ Bir kez oynar (`once: true`). Kaydırıp geri dönünce yeniden saymaz;
 *    yoksa sayfada dolaşırken sürekli kıpırdayan bir bant oluyor.
 */

const EASE = [0.19, 1, 0.22, 1] as const;

const SAYILAR = [
  {
    n: 6,
    on: "",
    son: "",
    baslik: "AI motoru",
    alt: "ChatGPT · Gemini · Perplexity · Claude · Grok · Copilot",
  },
  {
    n: 2,
    on: "~",
    son: " dk",
    baslik: "İlk skor",
    alt: "Kredi kartı gerekmez, kurulum beklemez",
  },
  {
    n: 3,
    on: "",
    son: "",
    baslik: "Kurulum yolu",
    alt: "WordPress · Cloudflare Worker · Edge API — ilk ikisi kodsuz",
  },
  {
    n: 3,
    on: "",
    son: "",
    baslik: "Keşif dosyası",
    alt: "llms.txt · ai-plugin.json · JSON-LD",
  },
];

function Sayac({ to, on, son, play }: { to: number; on: string; son: string; play: boolean }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? to : 0);
  const [gosterilen, setGosterilen] = useState(reduce ? to : 0);

  useEffect(() => {
    if (reduce) {
      mv.set(to);
      setGosterilen(to);
      return;
    }
    if (!play) return;
    const c = animate(mv, to, { duration: 1.1, ease: EASE });
    const bag = mv.on("change", (v) => setGosterilen(Math.round(v)));
    return () => {
      c.stop();
      bag();
    };
  }, [play, to, mv, reduce]);

  return (
    <span>
      {on}
      {gosterilen}
      {son}
    </span>
  );
}

export function Stats() {
  const ref = useRef<HTMLDivElement>(null);
  const play = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();

  return (
    <section className="band pt-0" aria-label="Okami'yi tarif eden sayılar">
      <div className="wrap">
        <div ref={ref} className="grid12 border-t border-line pt-12">
          {SAYILAR.map((s, i) => (
            <motion.div
              key={s.baslik}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={play || reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
              transition={{ duration: 0.5, ease: EASE, delay: reduce ? 0 : 0.07 * i }}
              className="col-span-full sm:col-span-3 lg:col-span-3"
            >
              <p className="font-display text-[clamp(2.6rem,4.6vw,3.6rem)] leading-none font-semibold tracking-[-0.03em] text-t1 tabular-nums">
                <Sayac to={s.n} on={s.on} son={s.son} play={play} />
              </p>
              <p className="mt-3 font-semibold text-t1">{s.baslik}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-t3">{s.alt}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
