"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * NASIL ÇALIŞIYORUZ — sayfanın SCROLL SÜRÜCÜLÜ scrollytelling noktası.
 *
 * Dört adım kaydırıldıkça sırayla açılır; sağdaki panel her adımda o adımın
 * gerçekten karşılık geldiği EKRANI gösterir. Kaydırma burada gerçek bir sıraya
 * karşılık geliyor (işin adımları), dekor değil.
 *
 * ⚠️ Tempoyu OKUYAN veriyor, sayfa değil: süreç zaten sırayla okunan bir şey,
 *    kendi kendine dönen slayta çevirmenin anlamı yok. (Bu bölüm, otomatik
 *    oynayan Rakipler bölümünün yerine geldi — o kaldırıldı.)
 *
 * ⚠️ EKRANLAR UYDURMA DEĞİL: dördü de prototype-panel-demo.html'den karanlık
 *    temada çekildi. Eşleme gerçekten doğru:
 *      1 Tanışma      → panelin BOŞ durumu ("Henüz veri yok, ilk taramayı başlat")
 *      2 Durum tespiti → AI Görünürlük (zaman çizelgesi + motor performansı)
 *      3 Kurulum      → Kurulum ekranı (WordPress / Worker / Edge API + kod)
 *      4 Ölçüm/rapor  → Genel Bakış (dolu panel)
 *    Boş durum özellikle değerli: "başlamadan önce böyle" diyen tek dürüst kare.
 *
 * ⚠️ ADIM YÜKSEKLİĞİ 52vh'DEN 34vh'YE İNDİ (mobildeki min-h-[15rem] tamamen
 *    kalktı, yükseklik artık içerikten geliyor). 52vh'de bu bölüm tek başına
 *    sayfanın ~%24'ünü yiyordu — fiyat bölümünün 2,4 katı — ve her karede
 *    ekranın yarısı boş kalıyordu. 34vh'nin altına inilmemeli: sağdaki
 *    sabitlenen panel ~380px, adım bloğu ondan çok kısalırsa panel değişimi
 *    okunmadan geçiyor.
 * ⚠️ Aktif adım, ekran merkezine en yakın bloktan hesaplanıyor. Oran eşlemesi
 *    (progress × adım sayısı) denendi ve vurguyu bir adım öne kaydırdı —
 *    bloğun ekranda NEREDE durduğunu bilmiyor, geri dönme.
 * ⚠️ MOBİLDE GÖRSEL YOK. Denendi: her adımın altında akıyordu ama 390px'te
 *    316×184'e düşüyor ve panel metni okunamıyor — bu sayfanın ilk denetiminde
 *    "ürünün ana kanıtı 9px'te gösteriliyor" diye eleştirdiğim şeyin aynısı.
 *    Adımlar metin olarak zaten tam; ürünün kendisi mobilde PanelProof'ta
 *    gösteriliyor — orası ekran görüntüsü değil, gerçek DOM, o yüzden 390px'te
 *    de okunuyor.
 * ⚠️ priority YOK ve olmamalı: sabitlenen kutu mobilde display:none. priority
 *    verilseydi <link rel=preload> ile o görsel mobilde de indirilirdi — hiç
 *    gösterilmeyen bir dosya için. Lazy kalınca gizli öğe hiç istek atmıyor.
 *    Bölüm sayfanın çok altında, LCP adayı da değil.
 */

const STEPS = [
  {
    n: "Adım 1",
    title: "Tanışma görüşmesi",
    body: "Ne sattığınızı, hangi sorgularda anılmak istediğinizi ve bugün nerede olduğunuzu konuşuruz. Uygun değilsek bunu ilk görüşmede söyleriz.",
    when: "Tipik: 30 dakika · ücretsiz",
    img: "/img/adim-1-bos.webp",
    alt: "Okami paneli — henüz veri yok durumu: ilk taramayı başlat çağrısı",
  },
  {
    n: "Adım 2",
    title: "Durum tespiti",
    body: "Hedef sorgularınız 6 AI motorunda ölçülür, sitenizin yapısal sinyalleri denetlenir. Çıktı: nerede anılıyorsunuz, nerede anılmıyorsunuz, neden.",
    when: "Tipik: 1 hafta",
    img: "/img/adim-2-gorunurluk.webp",
    alt: "Okami paneli — AI Görünürlük ekranı: zaman çizelgesi, yükselen/düşen sorgular ve motor performansı (Gemini %41, OpenAI %38, Perplexity %29)",
  },
  {
    n: "Adım 3",
    title: "Kurulum ve yayın",
    body: "Eksik yapısal varlıklar üretilir ve sitenizde yayına alınır. Kendi ekibiniz yapacaksa dosyaları ve kurulum yolunu devrederiz.",
    when: "Tipik: 2–4 hafta",
    img: "/img/adim-3-kurulum.webp",
    alt: "Okami paneli — Kurulum ekranı: WordPress eklentisi, Cloudflare Worker ve Edge API seçenekleri ile kurulum kodu",
  },
  {
    n: "Adım 4",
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

export function Process() {
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", () => {
    const mid = window.innerHeight / 2;
    let best = 0;
    let bestD = Infinity;
    stepRefs.current.forEach((el, i) => {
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
    <section className="band" id="nasil">
      <div className="wrap">
        <Reveal className="max-w-[44rem]">
          <SectionHead
            title="Nasıl çalışıyoruz"
            lede="Ücretsiz tarama bir başlangıç noktası; asıl iş ondan sonrası. Tipik bir çalışma dört adımda yürür."
          />
        </Reveal>

        <div className="grid12 mt-14 items-start">
          {/* SOL — kayan adımlar */}
          <ol className="col-span-full flex flex-col lg:col-span-5">
            {STEPS.map((s, i) => {
              const on = reduce || active === i;
              return (
                <li
                  key={s.n}
                  ref={(el) => {
                    stepRefs.current[i] = el;
                  }}
                  className="flex flex-col justify-center border-l-2 py-7 pl-6 transition-colors duration-300 lg:min-h-[34vh]"
                  style={{ borderColor: on ? "var(--color-ac-fill)" : "var(--color-line-3)" }}
                >
                  <span
                    className="font-mono text-xs font-bold tracking-[0.12em] transition-colors duration-300"
                    style={{ color: on ? "var(--color-ac)" : "var(--color-t3)" }}
                  >
                    {s.n.toUpperCase()}
                  </span>
                  <h3
                    className="mt-2 transition-colors duration-300"
                    style={{ color: on ? "var(--color-t1)" : "var(--color-t3)" }}
                  >
                    {s.title}
                  </h3>
                  <p
                    className="mt-3 max-w-prose leading-relaxed transition-colors duration-300"
                    style={{ color: on ? "var(--color-t2)" : "var(--color-t3)" }}
                  >
                    {s.body}
                  </p>
                  <p
                    className="mt-4 text-sm font-semibold transition-colors duration-300"
                    style={{ color: on ? "var(--color-t1)" : "var(--color-t3)" }}
                  >
                    {s.when}
                  </p>

                </li>
              );
            })}
          </ol>

          {/* SAĞ — sabitlenen panel, adıma göre ekran değiştiriyor */}
          <div className="col-span-full hidden lg:sticky lg:top-24 lg:col-span-7 lg:block lg:self-start">
            <div className="relative aspect-[1600/930] overflow-hidden rounded-[var(--radius-surface)] bg-panel">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={active}
                  initial={{ opacity: 0, scale: reduce ? 1 : 1.015 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0.22 : 0.45, ease: [0.19, 1, 0.22, 1] }}
                  className="absolute inset-0"
                >
                  <Image
                    src={STEPS[active].img}
                    alt={STEPS[active].alt}
                    width={1600}
                    height={930}
                    sizes="655px"
                    className="block h-auto w-full"
                  />
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="mt-4 flex items-center gap-2">
              {STEPS.map((s, i) => (
                <span
                  key={s.n}
                  className="h-0.5 flex-1 rounded-full transition-colors duration-300"
                  style={{ background: active === i ? "var(--color-ac-fill)" : "var(--color-line-3)" }}
                />
              ))}
            </div>
            <p className="sr-only" aria-live="polite">
              {STEPS[active].n}: {STEPS[active].title}
            </p>
          </div>
        </div>

        <Reveal className="grid12 mt-20 border-t border-line pt-12" stagger={0.07}>
          {SHAPES.map((s) => (
            <RevealItem key={s.title} className="col-span-full sm:col-span-3 lg:col-span-4">
              <h4 className="text-h4">{s.title}</h4>
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-t2">{s.body}</p>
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
