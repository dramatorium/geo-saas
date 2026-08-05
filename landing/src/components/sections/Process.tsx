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
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * NASIL ÇALIŞIYORUZ — sabitlenen sahnede ANLATILAN panel.
 *
 * Kullanıcı Tabasco'nun biber sahnelerini referans verdi: obje ekranda kalıyor,
 * dönüşüyor, metin yanında değişiyor. Buradaki karşılığı panelin kendisi —
 * boş başlıyor, doluyor, kuruluyor, kanıtlanıyor. "Dönüşen obje" numara değil,
 * ürünün gerçek hikâyesi.
 *
 * ⚠️ AYRI BİR BÖLÜM OLARAK KURULMADI, MEVCUT BÖLÜM DÖNÜŞTÜ. Kullanıcı önce
 *    "motorların altına yeni bölüm" dedi; ama sayfada zaten sabitlenen panel +
 *    değişen metin olan bölüm burasıydı. İkincisini kurmak aynı şeyi iki kez
 *    anlatmak olurdu.
 *
 * ⚠️ PANEL ÇAPRAZ GEÇİŞLE KAYBOLMUYOR, YER DEĞİŞTİRİYOR. Referansın çekirdeği
 *    bu: obje sürekli ekranda, değişen şey metin ve objenin İÇİ. Paneli de
 *    fade-out/fade-in yapmak "slayt" hissi veriyordu; şimdi tek panel sağa-sola
 *    kayıyor, içindeki ekran çapraz geçiyor.
 *
 * ⚠️ EKRANLAR UYDURMA DEĞİL: dördü de prototype-panel-demo.html'den karanlık
 *    temada çekildi. Eşleme gerçek: boş durum → görünürlük → kurulum → rapor.
 *    Boş durum özellikle değerli, "başlamadan önce böyle" diyen tek dürüst kare.
 *
 * ⚠️ VURGU KUTUSU tek kelimede ve terrakota dolgu üstünde BEYAZ metin
 *    (#bf4d24 + beyaz = 4,88:1, ölçüldü). Kutuyu açık renge çevirirsen metni
 *    de koyulaştırman gerekir.
 *
 * ⚠️ MOBİLDE YAN YANA DEĞİL, ALT ALTA ve sahne sabitlenmiyor. 390px'te panel
 *    yarım genişlikte okunmuyor; sabitlenmiş sahnede de dört adım tek ekrana
 *    sığmıyor. Mobil sürüm bilerek düz akıyor.
 */

const STAGES = [
  {
    n: "01",
    once: "Başlangıçta panel",
    vurgu: "BOŞ",
    title: "Tanışma görüşmesi",
    body: "Ne sattığınızı, hangi sorgularda anılmak istediğinizi ve bugün nerede olduğunuzu konuşuruz. Uygun değilsek bunu ilk görüşmede söyleriz.",
    when: "Tipik: 30 dakika · ücretsiz",
    img: "/img/adim-1-bos.webp",
    alt: "Okami paneli — henüz veri yok durumu: ilk taramayı başlat çağrısı",
  },
  {
    n: "02",
    once: "Sonra her sorgu",
    vurgu: "ÖLÇÜLÜR",
    title: "Durum tespiti",
    body: "Hedef sorgularınız 6 AI motorunda ölçülür, sitenizin yapısal sinyalleri denetlenir. Çıktı: nerede anılıyorsunuz, nerede anılmıyorsunuz, neden.",
    when: "Tipik: 1 hafta",
    img: "/img/adim-2-gorunurluk.webp",
    alt: "Okami paneli — AI Görünürlük ekranı: zaman çizelgesi, yükselen/düşen sorgular ve motor performansı (Gemini %41, OpenAI %38, Perplexity %29)",
  },
  {
    n: "03",
    once: "Eksik sinyal",
    vurgu: "YAYINLANIR",
    title: "Kurulum ve yayın",
    body: "Eksik yapısal varlıklar üretilir ve sitenizde yayına alınır. Kendi ekibiniz yapacaksa dosyaları ve kurulum yolunu devrederiz.",
    when: "Tipik: 2–4 hafta",
    img: "/img/adim-3-kurulum.webp",
    alt: "Okami paneli — Kurulum ekranı: WordPress eklentisi, Cloudflare Worker ve Edge API seçenekleri ile kurulum kodu",
  },
  {
    n: "04",
    once: "Ve değişim",
    vurgu: "KANITLANIR",
    title: "Ölçüm ve rapor",
    body: "Aynı sorgular düzenli aralıkla yeniden ölçülür. Değişimi önce/sonra olarak raporlarız — arttıysa da artmadıysa da.",
    when: "Aylık · sürekli",
    img: "/img/adim-4-rapor.webp",
    alt: "Okami paneli — Genel Bakış: taranan prompt, aylık atıf, rakip açığı ve görünürlük skoru dolu hâlde",
  },
];

const SHAPES = [
  {
    title: "Durum tespiti",
    body: "Tek seferlik proje. Ölçüm + denetim + ne yapılması gerektiği. Devamını getirmek zorunda değilsiniz.",
  },
  {
    title: "Sürekli çalışma",
    body: "Aylık. Üretim, yayın ve ölçüm birlikte yürür. Kapsam site sayısına ve hedef sorgu sayısına göre belirlenir.",
  },
  {
    title: "Ajans / white-label",
    body: "Müşteri sayısına göre. Panel sizin adınıza çalışır, raporu siz sunarsınız.",
  },
];

/* Panel 56%, metin 36% genişlikte; ikisi de sol kenardan konumlanıp kendi
   genişliklerinin yüzdesi kadar kaydırılıyor. Sağ uca oturtmak için:
   panel (100−56)/56 = %78,6 · metin (100−36)/36 = %177,8.
   ⚠️ ÜÇÜ BİRLİKTE DEĞİŞİR. Genişliklerden birini oynatırsan buradaki yüzdeyi
      de yeniden hesapla, yoksa panel kenardan taşar ya da ortada boşluk kalır. */
const PANEL_SAG = "78.6%";
const METIN_SAG = "177.8%";
const KAYMA = { type: "spring", stiffness: 90, damping: 22, mass: 0.9 } as const;
const CIKIS = [0.19, 1, 0.22, 1] as const;

export function Process() {
  const kap = useRef<HTMLDivElement>(null);
  const [aktif, setAktif] = useState(0);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: kap, offset: ["start start", "end end"] });

  /* Aşama, sabitlenmiş sahnenin ilerlemesinden. Ölçüm eşiği ortada değil,
     her aşamaya eşit pay: 4 aşama → 0,25'lik dilimler. */
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const i = Math.min(STAGES.length - 1, Math.max(0, Math.floor(v * STAGES.length)));
    setAktif(i);
  });

  const s = STAGES[aktif];
  const solda = aktif % 2 === 1; // tek aşamalarda panel solda

  return (
    <section className="band" id="nasil">
      <div className="wrap">
        <Reveal className="max-w-[44rem]">
          <SectionHead
            title="Nasıl çalışıyoruz"
            lede="Ücretsiz tarama bir başlangıç noktası; asıl iş ondan sonrası. Panel dört adımda doluyor."
          />
        </Reveal>
      </div>

      {/* ——— MASAÜSTÜ: sabitlenen sinema sahnesi ——— */}
      <div ref={kap} className="relative mt-14 hidden h-[360vh] lg:block">
        <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden">
          {/* köşe karartması — sahneyi sayfadan ayırıyor, obje öne çıkıyor */}
          <div
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                "radial-gradient(105% 78% at 50% 46%, transparent 32%, rgba(0,0,0,.72) 100%)",
            }}
            aria-hidden
          />

          <div className="wrap relative h-full w-full">
            <div className="absolute inset-x-[var(--gutter)] top-1/2 -translate-y-1/2">
              {/* PANEL — sahnede kalıyor, yalnız yer değiştiriyor */}
              <motion.div
                animate={{ x: solda ? "0%" : PANEL_SAG }}
                transition={reduce ? { duration: 0 } : KAYMA}
                className="absolute top-1/2 left-0 w-[56%] -translate-y-1/2"
              >
                <div className="relative aspect-[1600/930] overflow-hidden rounded-[var(--radius-surface)] border border-line-2 bg-panel shadow-[0_40px_90px_-30px_rgba(0,0,0,.9)]">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={s.img}
                      initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: reduce ? 0.2 : 0.55, ease: CIKIS }}
                      className="absolute inset-0"
                    >
                      <Image
                        src={s.img}
                        alt={s.alt}
                        width={1600}
                        height={930}
                        sizes="56vw"
                        className="block h-auto w-full"
                      />
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>

              {/* METİN — panelin karşı tarafında */}
              <motion.div
                animate={{ x: solda ? METIN_SAG : "0%" }}
                transition={reduce ? { duration: 0 } : KAYMA}
                className="absolute top-1/2 left-0 w-[36%] -translate-y-1/2"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={s.n}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 26 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: -18 }}
                    transition={{ duration: reduce ? 0.2 : 0.5, ease: CIKIS }}
                  >
                    <p className="font-mono text-xs font-bold tracking-[0.14em] text-ac">
                      ADIM {s.n}
                    </p>

                    <h3 className="mt-5 font-display text-[clamp(2rem,3.4vw,3.1rem)] leading-[1.06] tracking-[-0.03em] text-t1">
                      {s.once}{" "}
                      <span className="inline-block bg-ac-fill px-2.5 pb-0.5 text-white">
                        {s.vurgu}
                      </span>
                    </h3>

                    <p className="mt-6 max-w-prose leading-relaxed text-t2">{s.body}</p>
                    <p className="mt-5 text-sm font-semibold text-t1">{s.when}</p>
                  </motion.div>
                </AnimatePresence>

                {/* ilerleme rayı */}
                <div className="mt-10 flex items-center gap-2">
                  {STAGES.map((x, i) => (
                    <span
                      key={x.n}
                      className="h-0.5 flex-1 rounded-full transition-colors duration-300"
                      style={{
                        background: i <= aktif ? "var(--color-ac-fill)" : "var(--color-line-3)",
                      }}
                    />
                  ))}
                  <span className="ml-3 font-mono text-xs text-t3">
                    {s.n} / {STAGES.length.toString().padStart(2, "0")}
                  </span>
                </div>
              </motion.div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            Adım {s.n}: {s.title}
          </p>
        </div>
      </div>

      {/* ——— MOBİL: düz akış, sabitleme yok ——— */}
      <div className="wrap mt-12 lg:hidden">
        <ol className="flex flex-col gap-14">
          {STAGES.map((x) => (
            <li key={x.n}>
              <p className="font-mono text-xs font-bold tracking-[0.14em] text-ac">ADIM {x.n}</p>
              <h3 className="mt-3 font-display text-[clamp(1.7rem,7vw,2.2rem)] leading-[1.08] tracking-[-0.03em] text-t1">
                {x.once}{" "}
                <span className="inline-block bg-ac-fill px-2 pb-0.5 text-white">{x.vurgu}</span>
              </h3>
              <p className="mt-4 leading-relaxed text-t2">{x.body}</p>
              <p className="mt-4 text-sm font-semibold text-t1">{x.when}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="wrap">
        <Reveal className="grid12 mt-20 border-t border-line pt-12" stagger={0.07}>
          {SHAPES.map((x) => (
            <RevealItem key={x.title} className="col-span-full sm:col-span-3 lg:col-span-4">
              <h4 className="text-h4">{x.title}</h4>
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-t2">{x.body}</p>
            </RevealItem>
          ))}
          <RevealItem className="col-span-full">
            <p className="mt-4 text-t2">
              Rakamı görüşmede netleştiriyoruz — kapsamı bilmeden fiyat vermek ikimizi de yanıltır.
            </p>
          </RevealItem>
        </Reveal>
      </div>
    </section>
  );
}
