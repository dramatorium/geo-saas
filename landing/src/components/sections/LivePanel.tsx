"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";

/**
 * CANLI PANEL — ekran görüntüsünün yerine gerçek DOM.
 *
 * Neden: kullanıcı "sayılar falan çizgiler çıksın yukarı, canlı gözüksün" dedi.
 * Statik .webp'nin içi oynatılamaz; bu blok panelin üst yarısını DOM olarak
 * yeniden kuruyor, böylece sayaçlar sayabiliyor ve çizgiler çizilebiliyor.
 *
 * ⚠️ RAKAMLAR UYDURMA DEĞİL: hepsi prototype-panel-demo.html'in Genel Bakış
 *    ekranındaki değerlerin aynısı (24 · 7 · −12 · %38 · %32/45/28 · 4.2).
 *    Sparkline noktaları da panelin kendi <polyline> verisinden alındı.
 * ⚠️ REDUCE-MOTION: sayaç ve çizim ZAMANA bağlı (otonom) animasyonlardır —
 *    07-12 kuralına göre reduce'ta çalışmazlar. O yolda her şey doğrudan
 *    son değerinde render edilir; hiçbir bilgi kaybolmaz.
 * ⚠️ Ekran okuyucu için sayılar zaten son metin hâlinde; sayaç yalnız görsel.
 */

const EASE = [0.19, 1, 0.22, 1] as const;

/* ——— sayaç ——— */
function Counter({
  to,
  play,
  prefix = "",
  suffix = "",
  duration = 1.1,
}: {
  to: number;
  play: boolean;
  prefix?: string;
  suffix?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? to : 0);
  const [shown, setShown] = useState(reduce ? to : 0);

  useEffect(() => {
    if (reduce || !play) return;
    const controls = animate(mv, to, { duration, ease: EASE });
    const unsub = mv.on("change", (v) => setShown(Math.round(v)));
    return () => {
      controls.stop();
      unsub();
    };
  }, [play, to, duration, mv, reduce]);

  return (
    <span>
      {prefix}
      {String(shown).replace("-", "\u2212")}
      {suffix}
    </span>
  );
}

/* ——— çizilen sparkline ——— */
function Spark({ points, play, tone }: { points: string; play: boolean; tone: "pos" | "neg" }) {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 96 30" fill="none" className="h-[26px] w-24 overflow-visible">
      <motion.polyline
        points={points}
        stroke={tone === "pos" ? "var(--color-pos)" : "var(--color-neg)"}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: play || reduce ? 1 : 0 }}
        transition={{ duration: 0.9, ease: EASE }}
      />
    </svg>
  );
}

const KPI = [
  {
    label: "Taranan prompt",
    to: 24,
    delta: "6",
    up: true,
    points: "0,22 14,20 28,18 42,15 56,13 70,10 82,9 96,6",
  },
  {
    label: "Aylık atıf",
    to: 7,
    delta: "2",
    up: true,
    points: "0,24 14,22 28,21 42,17 56,15 70,12 82,11 96,8",
  },
  {
    label: "Rakip açığı",
    to: -12,
    delta: "3",
    up: false,
    points: "0,8 14,11 28,10 42,14 56,16 70,19 82,18 96,22",
  },
];

const ACTIONS = [
  { t: "FAQPage schema ekle (hizmet sayfaları)", etki: "yüksek", efor: "düşük" },
  { t: '"laminat parke" promptuna içerik üret', etki: "yüksek", efor: "orta" },
  { t: "llms.txt'e hizmet kapsamı satırı ekle", etki: "orta", efor: "düşük" },
];

export function LivePanel() {
  const ref = useRef<HTMLDivElement>(null);
  const play = useInView(ref, { once: true, amount: 0.25 });
  const reduce = useReducedMotion();

  /* skor halkası: 32/100 → çevrenin %32'si */
  const ring = useMotionValue(reduce ? 0.32 : 0);
  const dash = useTransform(ring, (v) => `${v} 1`);
  useEffect(() => {
    if (reduce || !play) return;
    const c = animate(ring, 0.32, { duration: 1.2, ease: EASE });
    return () => c.stop();
  }, [play, ring, reduce]);

  const rise = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: play ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 },
          transition: { duration: 0.5, ease: EASE, delay: 0.06 * i },
        };

  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-[var(--radius-big)] bg-[#0b0f16]"
      role="img"
      aria-label="Okami paneli — Genel Bakış: 24 taranan prompt, 7 aylık atıf, −12 rakip açığı, %38 birleşik atıf oranı, görünürlük skoru %32 (sektör hedefi %45, geçen dönem %28) ve öncelikli aksiyonlar"
    >
      {/* üst bar */}
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-3.5">
        <span className="flex items-center gap-2">
          <Image src="/img/logo-okami-mark-moon.svg" alt="" width={134} height={134} className="size-5" />
          <span className="text-sm font-semibold text-white/90">Okami</span>
        </span>
        <span className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/85">
          Genel Bakış
        </span>
        {["AI Görünürlük", "SEO", "İçerik", "Rakipler"].map((t) => (
          <span key={t} className="hidden text-xs text-white/55 sm:inline">
            {t}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <span className="hidden h-6 w-32 rounded-md bg-white/[0.05] md:block" />
          <span className="grid size-6 place-items-center rounded-full bg-pos/80 text-[10px] font-bold text-black">
            DH
          </span>
        </span>
      </div>

      <div className="grid gap-4 p-5 lg:grid-cols-[1.55fr_1fr]">
        {/* SOL */}
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            {KPI.map((k, i) => (
              <motion.div
                key={k.label}
                {...rise(i)}
                className="rounded-xl bg-white/[0.03] p-4"
              >
                <p className="font-mono text-[10px] tracking-[0.1em] text-white/55 uppercase">
                  {k.label}
                </p>
                <p className="mt-2 font-display text-[1.9rem] leading-none font-semibold text-white tabular-nums">
                  <Counter to={k.to} play={play} />
                </p>
                <div className="mt-3 flex items-end justify-between">
                  <Spark points={k.points} play={play} tone={k.up ? "pos" : "neg"} />
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      k.up ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg"
                    }`}
                  >
                    {k.up ? "▲" : "▼"} {k.delta}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>

          {/* alan grafiği */}
          <motion.div {...rise(3)} className="rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-white/90">AI Görünürlük Aktivitesi</p>
                <p className="mt-0.5 text-xs text-white/55">Haftalık birleşik atıf oranı · 6 motor</p>
              </div>
              <span className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[10px] text-white/70">
                1Y
              </span>
            </div>

            <p className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-2xl font-semibold text-white tabular-nums">
                %<Counter to={38} play={play} />
              </span>
              <span className="rounded-full bg-pos/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-pos">
                ▲ 3.45%
              </span>
            </p>

            <svg viewBox="0 0 320 90" className="mt-3 w-full" fill="none" aria-hidden>
              <defs>
                <linearGradient id="okami-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-pos)" stopOpacity="0.28" />
                  <stop offset="1" stopColor="var(--color-pos)" stopOpacity="0" />
                </linearGradient>
                <clipPath id="okami-clip">
                  <motion.rect
                    x="0"
                    y="0"
                    height="90"
                    initial={reduce ? { width: 320 } : { width: 0 }}
                    animate={{ width: play || reduce ? 320 : 0 }}
                    transition={{ duration: 1.35, ease: EASE }}
                  />
                </clipPath>
              </defs>
              <g clipPath="url(#okami-clip)">
                <path
                  d="M0,70 C24,66 40,58 62,60 C86,62 96,40 118,30 C138,21 150,44 172,52 C196,60 208,44 232,40 C256,36 268,52 292,44 L320,34 L320,90 L0,90 Z"
                  fill="url(#okami-area)"
                />
                <path
                  d="M0,70 C24,66 40,58 62,60 C86,62 96,40 118,30 C138,21 150,44 172,52 C196,60 208,44 232,40 C256,36 268,52 292,44 L320,34"
                  stroke="var(--color-pos)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </g>
              <motion.circle
                cx="118"
                cy="30"
                r="4"
                fill="var(--color-pos)"
                initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: play || reduce ? 1 : 0 }}
                transition={{ duration: 0.3, delay: reduce ? 0 : 0.75 }}
              />
            </svg>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-white/50">
              {["Oca", "Mar", "May", "Tem", "Eyl"].map((m) => (
                <span key={m}>{m}</span>
              ))}
            </div>
          </motion.div>
        </div>

        {/* SAĞ */}
        <div className="flex flex-col gap-4">
          <motion.div {...rise(1)} className="rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white/90">Görünürlük Skoru</p>
              <span className="rounded-full bg-pos/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-pos">
                ▲ 4.2
              </span>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <div className="relative size-[92px] shrink-0">
                <svg viewBox="0 0 36 36" className="size-full -rotate-90">
                  <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="3.4" />
                  <motion.circle
                    cx="18"
                    cy="18"
                    r="15.9"
                    fill="none"
                    stroke="var(--color-pos)"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    pathLength={1}
                    style={{ strokeDasharray: dash }}
                  />
                </svg>
                <span className="absolute inset-0 grid place-items-center text-center">
                  <span className="font-display text-xl leading-none font-semibold text-white tabular-nums">
                    <Counter to={32} play={play} suffix="%" />
                  </span>
                </span>
              </div>

              <ul className="flex-1 text-xs">
                {[
                  ["Bu dönem", "%32", "bg-pos"],
                  ["Sektör hedefi", "%45", "bg-white"],
                  ["Geçen dönem", "%28", "bg-white/30"],
                ].map(([l, v, dot], i) => (
                  <li
                    key={l}
                    className={`flex items-center justify-between py-1.5 ${i < 2 ? "border-b border-white/[0.06]" : ""}`}
                  >
                    <span className="flex items-center gap-2 text-white/60">
                      <span className={`size-1.5 rounded-full ${dot}`} />
                      {l}
                    </span>
                    <span className="font-medium text-white/90 tabular-nums">{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>

          <motion.div {...rise(2)} className="rounded-xl bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white/90">Öncelikli Aksiyonlar</p>
            <p className="mt-0.5 text-xs text-white/55">Skoru en çok yükseltecek işler</p>
            <ul className="mt-3 flex flex-col gap-3">
              {ACTIONS.map((a, i) => (
                <motion.li
                  key={a.t}
                  {...(reduce
                    ? {}
                    : {
                        initial: { opacity: 0, x: -8 },
                        animate: play ? { opacity: 1, x: 0 } : { opacity: 0, x: -8 },
                        transition: { duration: 0.45, ease: EASE, delay: 0.5 + i * 0.12 },
                      })}
                  className="flex items-start gap-2.5"
                >
                  <span className="mt-0.5 size-3.5 shrink-0 rounded border border-white/20" />
                  <span>
                    <span className="block text-xs leading-snug text-white/85">{a.t}</span>
                    <span className="mt-1 flex gap-1.5">
                      <span className="rounded bg-pos/12 px-1.5 py-0.5 font-mono text-[9px] text-pos">
                        Etki: {a.etki}
                      </span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-white/50">
                        Efor: {a.efor}
                      </span>
                    </span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
