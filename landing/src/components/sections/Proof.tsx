"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight } from "@/components/ui/Icons";
import { ENGINES } from "@/components/ui/EngineLogos";
import { LivePanel } from "@/components/sections/LivePanel";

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

/**
 * PANEL TURU — sabitlenen sahnede panelin üstünde gezen KAMERA.
 *
 * Kullanıcı: "bazı bölgelere yakınlaşsın, sayıya, grafiğe, sonra diğer kısma
 * geçsin, her şey 3B hissettirsin." Yani tek jestlik bir doğrulma değil,
 * panelin içinde yol alan bir kamera.
 *
 * ⚠️ PANEL EKRAN GÖRÜNTÜSÜ DEĞİL, GERÇEK DOM — ve bu tesadüf değil, bu
 *    bölümün tüm mantığı buna dayanıyor:
 *      · 2,4× yakınlaşınca metin bulanıklaşmıyor, vektör olarak yeniden
 *        çiziliyor. .webp koysaydık yakınlaşma bulanık bir kırpma olurdu.
 *      · 3B dönüşümün altında grafiğin imleç/dokunma etkileşimi ÇALIŞMAYA
 *        DEVAM EDİYOR (ölçüldü: dönüşüm altındayken ipucu "Nis · %45" veriyor).
 *    Buraya statik görsel koyma.
 *
 * ⚠️ KAMERA MATEMATİĞİ (KAMERA dizisindeki cx, cy, s) — SIRA ÖNEMLİ:
 *      Motion `transform`u `translate(...) scale(...)` sırasıyla üretiyor,
 *      yani ÖNCE ölçekleniyor sonra ötelenıyor. transformOrigin "0 0" ile:
 *        normalize u noktası → u·s + t
 *      Bölgeyi kabın ortasına getirmek için:
 *        tx = 0,5 − cx·s   ·   ty = 0,5 − cy·s
 *      Kenardan boşluk görünmesin diye kelepçe:
 *        tx, ty ∈ [1−s , 0]
 *    ⚠️ İLK SÜRÜMDE `0,5/s − cx` YAZILMIŞTI. O, `scale(s) translate(t)`
 *       sırasının formülü — Motion'ın sırası bunun TERSİ. Sonuç: bölgeler
 *       merkeze gelmiyor, skor halkası ve aksiyon kartı kadrajın sağ
 *       kenarında yarı kesik kalıyordu. Sırayı değiştirirsen formülü de
 *       değiştir.
 *    ⚠️ Kelepçe ŞART. Competitors bölümünde bir ara unutulmuştu ve panelin
 *       arkasındaki zemin kadrajda görünüyordu.
 *
 * ⚠️ perspective KAPTA durmalı; animate edilen öğenin kendisine verilirse
 *    rotate düz bir ölçekleme gibi görünür, derinlik oluşmaz.
 * ⚠️ reduce-motion: scrub yaşıyor (07-12) ama yay anlık ve açılar yumuşak.
 * ⚠️ MOBİLDE TUR YOK. 390px'te 2,4× yakınlaşma panelin yarısını kadraj dışına
 *    atıyor ve kullanıcı nereye baktığını kaybediyor. Mobilde panel düz,
 *    tam genişlikte ve sabitlemesiz duruyor.
 */

type Durak = {
  s: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lab: string;
  metin: string;
};

/* ⚠️ cx/cy/s TAHMİN DEĞİL, ÖLÇÜLDÜ. Panelin kendi DOM'undan (1299×612)
   her bölgenin normalize merkezi ve boyu alındı:
     KPI şeridi   cx .298 cy .293  w .520 h .248
     Aktivite     cx .289 cy .698  w .549 h .583
     Skor halkası cx .761 cy .287  w .387 h .298
     Aksiyonlar   cx .772 cy .628  w .403 h .405
   Ölçek formülü: s = 0,85 / max(w, h) — bölge kadrajın %85'ini doldursun.
   İlk sürümde değerler elle tahmin edilmişti; skor halkası kadrajın sağ
   kenarında yarı kesik kalıyor, grafiğin üstü kırpılıyordu. Bölge ekleyip
   çıkarırken AYNI ölçümü yap, göz kararı verme. */
const KAMERA: Durak[] = [
  {
    s: 1,
    cx: 0.5,
    cy: 0.5,
    rx: 13,
    ry: -9,
    lab: "Genel Bakış",
    metin:
      "Taranan prompt, aylık atıf, rakip açığı, görünürlük skoru ve öncelikli aksiyonlar — hepsi tek ekranda.",
  },
  {
    s: 1.75,
    cx: 0.298,
    cy: 0.293,
    rx: 6,
    ry: -7,
    lab: "Üç sayı",
    metin:
      "Her sayının altında son dönemin eğrisi ve bir önceki döneme göre farkı var. Tek başına bir rakam değil, yönü belli bir rakam.",
  },
  {
    s: 1.55,
    cx: 0.289,
    cy: 0.698,
    rx: -5,
    ry: 6,
    lab: "Zaman içinde",
    metin:
      "6 motorun birleşik atıf oranı. Günlük, haftalık, aylık, yıllık — imleci gezdirince her nokta kendi ayını ve değerini veriyor.",
  },
  {
    s: 2.2,
    cx: 0.761,
    cy: 0.287,
    rx: 5,
    ry: 8,
    lab: "Tek sayı, üç referans",
    metin:
      "Görünürlük skoru tek başına bir şey söylemez. Panelde her zaman üç referansla durur: bu dönem, sektör hedefi, geçen dönem.",
  },
  {
    s: 2.05,
    cx: 0.772,
    cy: 0.628,
    rx: -4,
    ry: 7,
    lab: "Sırada ne var",
    metin:
      "Öncelikli aksiyonlar: skoru en çok yükseltecek işler, her birinin etkisi ve eforu etiketli.",
  },
];

/* tx/ty — bkz. yukarıdaki KAMERA MATEMATİĞİ notu */
function kadraj(d: Durak) {
  const alt = 1 - d.s;
  const kelepce = (v: number) => Math.min(0, Math.max(alt, v));
  return { tx: kelepce(0.5 - d.cx * d.s), ty: kelepce(0.5 - d.cy * d.s) };
}

export function PanelProof() {
  const kap = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [durak, setDurak] = useState(0);

  const { scrollYProgress } = useScroll({ target: kap, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setDurak(Math.min(KAMERA.length - 1, Math.max(0, Math.floor(v * KAMERA.length))));
  });

  const d = KAMERA[durak];
  const { tx, ty } = kadraj(d);
  const gecis = reduce
    ? { duration: 0.25 }
    : ({ type: "spring", stiffness: 62, damping: 20, mass: 1.1 } as const);

  return (
    <section className="band pb-0" aria-label="Panelden görünüm">
      {/* ——— MASAÜSTÜ: kamera turu ——— */}
      <div ref={kap} className="relative hidden h-[340vh] lg:block">
        <div className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                "radial-gradient(55% 45% at 50% 46%, rgba(191,77,36,.22) 0%, transparent 72%)",
            }}
            aria-hidden
          />

          <div className="relative z-10 mx-auto w-full max-w-[1320px] px-[var(--gutter)]">
            <div className="[perspective:1600px]">
              <motion.div
                animate={{ rotateX: reduce ? 0 : d.rx, rotateY: reduce ? 0 : d.ry }}
                transition={gecis}
                className="overflow-hidden rounded-[var(--radius-big)] will-change-transform"
              >
                {/* kamera katmanı — kelepçeli scale + translate */}
                <motion.div
                  animate={{ scale: d.s, x: `${tx * 100}%`, y: `${ty * 100}%` }}
                  transition={gecis}
                  style={{ transformOrigin: "0 0" }}
                  className="will-change-transform"
                >
                  <LivePanel />
                </motion.div>
              </motion.div>
            </div>

            {/* altyazı + durak rayı */}
            <div className="mt-8 flex items-end justify-between gap-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={d.lab}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
                  transition={{ duration: reduce ? 0.2 : 0.4, ease: [0.19, 1, 0.22, 1] }}
                  className="max-w-[46rem]"
                >
                  <p className="lab text-ac">{d.lab}</p>
                  <p className="mt-3 text-lead leading-relaxed text-t2">{d.metin}</p>
                </motion.div>
              </AnimatePresence>

              <div className="flex shrink-0 items-center gap-2">
                {KAMERA.map((x, i) => (
                  <span
                    key={x.lab}
                    className="h-0.5 w-8 rounded-full transition-colors duration-300"
                    style={{
                      background: i <= durak ? "var(--color-ac-fill)" : "var(--color-line-3)",
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {d.lab}: {d.metin}
          </p>
        </div>
      </div>

      {/* ——— MOBİL: tur yok, panel düz ——— */}
      <div className="wrap lg:hidden">
        <LivePanel />
      </div>

      <div className="wrap">
        {/* ⚠️ "Tek sayı, üç referans" bloğu BURADAN KALDIRILDI — kamera turunun
            dördüncü durağı birebir aynı cümleyi söylüyor. İki kez yazmak
            sayfanın kendini tekrar etmesi olurdu. */}
        <Reveal className="mt-16 flex flex-col gap-5 border-t border-line pt-8 md:flex-row md:items-center md:justify-between">
          <RevealItem>
            <p className="lab">6 AI motorunda alıntılanmanı ölçüyoruz</p>
          </RevealItem>
          <RevealItem>
            <ul className="flex flex-wrap items-center gap-x-7 gap-y-3">
              {ENGINES.map((e) => (
                <li
                  key={e.name}
                  className="inline-flex items-center gap-2 text-[0.95rem] font-medium text-t2 transition-colors duration-200 hover:text-t1"
                >
                  <span className="grid size-[22px] place-items-center">{e.icon}</span>
                  {e.name}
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
