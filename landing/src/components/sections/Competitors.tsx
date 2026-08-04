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

/* ——— GÖRSEL ODAKLAMA ———
   Panel tek görsel; madde değiştikçe o maddenin anlattığı KARTA kayıp yakınlaşıyor.
   Koordinatlar gerçek panelden ölçüldü (prototype-panel-demo.html · Rakipler,
   1600×1290 CSS): kartların bounding box'ları getBoundingClientRect ile alındı.

   Matematik — sarmalayıcının transformOrigin'i 0 0, boyu görselin 1× hâli:
     tx% = (0,5 − cx·s) · 100
     ty% = (Fh/(2·1290) − cy·s) · 100      Fh = çerçeve yüksekliği (620)
   cx/cy hedef bölgenin merkezinin görsel içindeki oranı, s yakınlaştırma. */
const IMG_W = 1600;
const IMG_H = 1290;
const FRAME_H = 620;

/* ⚠️ KELEPÇE — ilk denemede 04'ün x'i −139% idi ve görsel çerçeveyi DOLDURMUYORDU:
   sağ kenardan panel zemini görünüyordu. Kayma miktarının sınırı var:
     x%  ∈ [−(s−1)·100 , 0]
     y%  ∈ [(Fh/IMG_H − s)·(IMG_H/IMG_W)·... ] → pratikte: −(s·IMG_H − FRAME_H)/IMG_H·100
   s=1,12 → x ∈ [−12, 0]   · y ∈ [−63,9 , 0]
   s=2,20 → x ∈ [−120, 0]  · y ∈ [−172 , 0]
   Aşağıdaki değerler bu aralıkların içinde; 03'ün y'si −66,5 → −63, 04'ün x'i
   −139 → −120 olarak kelepçelendi. */
const FOCUS = [
  { x: "-6%", y: "-12%", scale: 1.12 },     // 01 · Rakip Görünürlüğü kartı
  { x: "-6%", y: "-36.5%", scale: 1.12 },   // 02 · Pazar Payı (SoV) kartı
  { x: "-6%", y: "-63%", scale: 1.12 },     // 03 · Seni Geçtiği Promptlar tablosu
  { x: "-117%", y: "-163%", scale: 2.2 },   // 04 · tablonun poz. kolonları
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

          {/* SAĞ — sabitlenen panel, aktif maddeye YAKINLAŞIYOR */}
          <div className="col-span-full -order-1 lg:order-none lg:sticky lg:top-24 lg:col-span-7 lg:self-start">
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
                animate={reduce ? FOCUS[0] : FOCUS[active]}
                transition={{ duration: 0.75, ease: [0.19, 1, 0.22, 1] }}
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
