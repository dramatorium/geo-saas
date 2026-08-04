"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, useInView, useReducedMotion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * RAKİPLER — panel kendi kendine geziyor.
 *
 * Bölüm görüş alanına girince dört madde SIRAYLA ilerler ve DÖNGÜ HÂLİNDE devam
 * eder; panel her maddede o kartın üstüne kayıp yakınlaşır. Kaydırmaya gerek yok.
 * Tur bitince (04) bir SOĞUMA süresi bekler, sonra 01'den başlar.
 *
 * Üç şey döngüyü keser:
 *   · bölüm görüş alanından çıkarsa   → duraklar (görünmeyen şey oynamasın)
 *   · imleç MADDE LİSTESİNİN üstüne gelirse → duraklar (okurken kart altından
     değişmesin). ⚠️ Önce tüm <section>'a bağlıydı; bölüm tam genişlikte olduğu
     için imleç sayfanın herhangi bir yerindeyken bile duraklatıyordu.
 *   · bir maddeye tıklanırsa          → tamamen durur, kontrol kullanıcıya geçer
 *
 * ⚠️ REDUCE-MOTION'DA DA ÇALIŞIR — kullanıcının kararı: "herkeste çalışmalı".
 *    Kapatmak yerine YUMUŞATILDI: içerik yine ilerliyor (dört madde sırayla
 *    geçiyor), ama panel kayıp yakınlaşmıyor — kadraj anında değişiyor ve
 *    üstüne kısa bir fade biniyor. Vestibüler rahatsızlık büyük TRANSLASYONDAN
 *    gelir; kesme/fade zaten reduce'un standart karşılığıdır.
 *    (Not: bu projede daha önce "animasyonsuz = anında kaldır" sert kesme
 *     yaratmıştı; o yüzden düz kesme değil fade.)
 * ⚠️ Vurgu yalnız renkle değil: terrakota ray + numara + parlak metin + panelin
 *    altında dört segmentli konum göstergesi + aria-live bildirim.
 *
 * ⚠️ ESKİ HÂLİ: madde blokları lg'de min-h-[46vh] idi ve panel sticky ile
 *    sabitleniyordu; ilerlemeyi scroll sürüyordu. Otomatik oynatmaya geçince o
 *    yüksekliğin sebebi kalmadı (bölüm 2.100px'ten ~700px'e indi) ve sticky
 *    gereksizleşti. Scroll'a geri dönülürse ikisi birlikte geri gelmeli.
 */

/* ——— GÖRSEL ODAKLAMA ———
   Koordinatlar gerçek panelden getBoundingClientRect ile ölçüldü
   (prototype-panel-demo.html · Rakipler, 1600×1290 CSS).
     tx% = (0,5 − cx·s) · 100      ty% = (Fh/(2·1290) − cy·s) · 100
   ⚠️ KELEPÇE: kayma sınırı x ∈ [−(s−1)·100, 0]. İlk denemede 04'ün x'i −139%
      idi, görsel çerçeveyi doldurmuyordu; sağdan panel zemini görünüyordu. */
const IMG_W = 1600;
const IMG_H = 1290;
const FRAME_H = 620;

const FOCUS = [
  { x: "-6%", y: "-12%", scale: 1.12 },
  { x: "-6%", y: "-36.5%", scale: 1.12 },
  { x: "-6%", y: "-63%", scale: 1.12 },
  { x: "-117%", y: "-163%", scale: 2.2 },
];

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

const DWELL = 1900;     // ms — bir maddede kalma süresi
const COOLDOWN = 4800;  // ms — tur bittikten sonra baştan başlamadan önceki bekleme

export function Competitors() {
  const ref = useRef<HTMLDivElement>(null);
  /* once:false — bölüm ekrandan çıkınca döngü duraklasın. Sonsuz döngüde
     görünmeyen bir şeyi döndürmek hem gereksiz iş hem pil. */
  const inView = useInView(ref, { amount: 0.35 });
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const [stopped, setStopped] = useState(false);   // tıklandı → kontrol kullanıcıda
  const [hover, setHover] = useState(false);       // imleç üstünde → duraklat

  /* Otomatik oynatma HERKESTE açık; reduce yalnız geçişin biçimini değiştiriyor. */
  const playing = inView && !stopped && !hover;
  const last = active >= ITEMS.length - 1;

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(
      () => setActive((i) => (i >= ITEMS.length - 1 ? 0 : i + 1)),
      last ? COOLDOWN : DWELL,
    );
    return () => clearTimeout(t);
  }, [playing, active, last]);

  return (
    <section className="band" ref={ref}>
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

        <div className="grid12 mt-12 items-start">
          {/* SOL — maddeler (düğme: tıklayınca oraya atlar, otomatik oynatma durur) */}
          <div className="col-span-full lg:col-span-5">
            <p className="lab">Panelde</p>

            <ol
              className="mt-5 flex flex-col"
              onMouseEnter={() => setHover(true)}
              onMouseLeave={() => setHover(false)}
            >
              {ITEMS.map((item, i) => {
                const on = active === i;
                return (
                  <li key={item.t}>
                    <button
                      type="button"
                      onClick={() => {
                        setStopped(true);
                        setActive(i);
                      }}
                      aria-current={on ? "true" : undefined}
                      className="w-full cursor-pointer border-l-2 py-5 pl-6 text-left transition-colors duration-300"
                      style={{ borderColor: on ? "var(--color-ac-fill)" : "var(--color-line-3)" }}
                    >
                      <span
                        className="font-mono text-xs tracking-[0.12em] transition-colors duration-300"
                        style={{ color: on ? "var(--color-ac)" : "var(--color-t3)" }}
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span
                        className="mt-1.5 block text-h4 font-medium tracking-[-0.012em] transition-colors duration-300"
                        style={{ color: on ? "var(--color-t1)" : "var(--color-t3)" }}
                      >
                        {item.t}
                      </span>
                      <span
                        className="mt-2 block max-w-prose text-[0.95rem] leading-relaxed transition-colors duration-300"
                        style={{ color: on ? "var(--color-t2)" : "var(--color-t3)" }}
                      >
                        {item.d}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* SAĞ — panel, aktif maddeye kayıp yakınlaşıyor */}
          <div className="col-span-full -order-1 lg:order-none lg:col-span-7">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
              className="relative overflow-hidden rounded-[var(--radius-surface)] bg-panel"
              style={{ aspectRatio: `${IMG_W} / ${FRAME_H}` }}
            >
              <motion.div
                className="absolute top-0 left-0 w-full"
                animate={reduce ? { ...FOCUS[active], opacity: [0.45, 1] } : FOCUS[active]}
                transition={
                  reduce
                    ? { default: { duration: 0 }, opacity: { duration: 0.28 } }
                    : { duration: 0.8, ease: [0.19, 1, 0.22, 1] }
                }
                style={{ transformOrigin: "0 0" }}
              >
                <Image
                  src="/img/panel-rakip-dark-v2.webp"
                  alt="Okami paneli — Rakipler ekranı: rakip görünürlüğü, pazar payı (SoV) ve seni geçtiği promptlar tablosu"
                  width={IMG_W}
                  height={IMG_H}
                  sizes="(max-width: 1024px) 100vw, 655px"
                  className="block h-auto w-full"
                />
              </motion.div>
            </motion.div>

            {/* konum göstergesi — aktif segment, oynarken dolan çubuk */}
            <div className="mt-4 flex items-center gap-2">
              {ITEMS.map((it, i) => (
                <span
                  key={it.t}
                  className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-line-3"
                >
                  <motion.span
                    className="absolute inset-y-0 left-0 bg-ac-fill"
                    initial={{ width: 0 }}
                    animate={{ width: i < active ? "100%" : i === active ? "100%" : 0 }}
                    transition={{
                      duration: i === active && playing ? DWELL / 1000 : 0.35,
                      ease: "linear",
                    }}
                  />
                </span>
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
