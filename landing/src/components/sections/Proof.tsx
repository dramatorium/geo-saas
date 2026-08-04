"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight } from "@/components/ui/Icons";
import { ENGINES } from "@/components/ui/EngineLogos";
import { ease } from "@/lib/motion";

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
 * Panel kanıtı — ürün kahraman (Linear/Railway kalıbı).
 *
 * ÖNCESİ: 12sn AÇIK temalı döngü videosu. İki sorunu vardı — (1) karanlık sayfada
 * beyaz bir slab gibi duruyordu, (2) panelin metni ~9px'ti, yani ürünün ana kanıtı
 * okunamıyordu.
 * ŞİMDİ: gerçek panelden `data-theme="dark"` ile çekilmiş ekran + üstüne BÜYÜTÜLMÜŞ
 * tek kart. Bütünü de görüyorsun, bir detayı da gerçekten okuyabiliyorsun.
 * ⚠️ Görseller uydurma değil: prototype-panel-demo.html'in kendi ekranları,
 *    karanlık temada 1600×1100'de çekildi (scripts yok, tek seferlik yakalama).
 * ⚠️ panel-demo.webm/mp4 hâlâ diskte — açık temalı. Karanlık kurgu çekilirse
 *    buraya video geri gelebilir; şimdilik durağan kare daha okunur.
 */
export function PanelProof() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  /* Scroll'a bağlı DOĞRULMA: panel görüş alanına 3B'de hafif eğik, küçük ve
     aşağıda girer; bölüm ortalanırken düzleşip tam boyuna oturur.
     İlk deneme yalnız scale+y idi (0,94 → 1) — fark edilmeyecek kadar inceydi.
     rotateX eklendi, hareket artık okunuyor ama hâlâ tek bir jest.

     Otonom değil: kaydırdıkça ilerler, durursan durur (07-12 kuralı — scrub
     reduce-motion'da YAŞAR, o yüzden reduce'ta da açık bırakıldı).
     Yalnız transform animate ediliyor; layout hiç hesaplanmıyor. Bitiş karesi
     rotateX:0 / scale:1 olduğu için görsel son hâlinde tam keskin. */
  const { scrollYProgress } = useScroll({
    target: wrapRef,
    offset: ["start end", "center center"],
  });
  const rotateX = useTransform(scrollYProgress, [0, 1], [11, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [72, 0]);
  const opacity = useTransform(scrollYProgress, [0, 0.35], [0.55, 1]);

  return (
    <section className="band" aria-label="Panelden görünüm">
      <div className="wrap" ref={wrapRef}>
        {/* perspektif KAPTA durmalı; animate edilen öğenin kendisinde olursa
            rotateX düz bir ölçekleme gibi görünür, derinlik oluşmaz. */}
        <div className="relative [perspective:1800px]">
          {/* ⚠️ KENARLIK YOK: `border-line-2` (beyaz %8) 24px'lik köşelerde açık bir
              yay bırakıyordu. Ekran görüntüsünün KENDİ köşeleri temiz (rgb(9,13,20));
              beyazlık kaptan geliyordu. Görselin zemini sayfa zeminine çok yakın
              olduğu için kenarlıksız da sınır okunuyor. */}
          <motion.div
            style={reduce ? undefined : { rotateX, scale, y, opacity, transformOrigin: "50% 100%" }}
            className="overflow-hidden rounded-[var(--radius-big)] bg-panel will-change-transform"
          >
            <Image
              src="/img/panel-overview-dark-v2.webp"
              alt="Okami paneli — Genel Bakış ekranı: taranan prompt sayısı, aylık atıf, rakip açığı, görünürlük skoru ve öncelikli aksiyonlar"
              width={1600}
              height={1100}
              sizes="(max-width: 1200px) 100vw, 1140px"
              priority
              className="block h-auto w-full"
            />
          </motion.div>
        </div>

        {/* BÜYÜTÜLMÜŞ DETAY — panelin ÜSTÜNE değil, ALTINA.
            Üstüne konduğunda iki sorun çıkıyordu: (1) grafiği örtüyordu,
            (2) aynı kart panelin sağ üstünde küçük hâliyle zaten görünüyor,
            üst üste binince hata gibi okunuyordu. Şimdi kendi satırında,
            yanında ne olduğunu söyleyen metinle — dekor değil içerik. */}
        <div className="grid12 mt-12 items-center">
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={ease}
            className="col-span-full overflow-hidden rounded-[var(--radius-card)] bg-panel sm:col-span-3 lg:col-span-5"
          >
            <Image
              src="/img/card-skor-dark.webp"
              alt="Görünürlük skoru kartı — bu dönem %32, sektör hedefi %45, geçen dönem %28"
              width={1010}
              height={476}
              sizes="(max-width: 640px) 100vw, 460px"
              className="block h-auto w-full"
            />
          </motion.div>

          <Reveal className="col-span-full sm:col-span-3 lg:col-span-6 lg:col-start-7">
            <RevealItem>
              <p className="lab">Tek sayı, üç referans</p>
            </RevealItem>
            <RevealItem as="p">
              <span className="mt-4 block text-lead leading-relaxed text-t2">
                Görünürlük skoru tek başına bir şey söylemez. Panelde her zaman üç
                referansla birlikte durur: bu dönem, sektör hedefi, geçen dönem.
              </span>
            </RevealItem>
          </Reveal>
        </div>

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
