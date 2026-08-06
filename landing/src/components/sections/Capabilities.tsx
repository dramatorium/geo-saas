"use client";

import { useEffect, useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { useHoverLift, useScrubSpring } from "@/lib/motion";

/**
 * BAĞLANTILAR VE ÇIKTILAR — tipografik sandviç + kaydırmaya bağlı 3B dizilim,
 * sonra üç kart.
 *
 * Kullanıcı referansı: Tabasco'nun "IT WAS ONLY THE START / [ürün dizilimi] /
 * MEET THE EVOLUTION" düzeni. Mekaniği aynen alındı: küçük bir üst satır, dev
 * bir başlık, ortada ürünler, altta vurgu kutulu ikinci dev başlık.
 *
 * ⚠️ ÜÇ OBJE = ÜÇ YETENEK, sırası kartlarla AYNI olmak zorunda:
 *    MCP sunucusu · Search Console bağlantısı · Keşif dosyaları.
 *    Videodaki dizilim de bu sırada; kartların sırasını değiştirirsen video
 *    yalan söyler.
 *
 * ⚠️ VARLIK ZİNCİRİ (yeniden üretmen gerekirse):
 *      Higgsfield `nano_banana_pro` → üç kil obje, beyaz üstünde izole
 *      Tripo `tripo_h3_1_image_to_3d` → her biri GLB (gerçek geometri)
 *      three.js sahnesi + Chrome ile kare kare render → ffmpeg → mp4/webm
 *    Betikler scratchpad'de (render/sahne.html · render/cek.mjs).
 *    ⚠️ KAMERA HAREKETİ AI DEĞİL, DETERMİNİSTİK. Higgsfield'a video ürettirmek
 *       daha kısa yoldu ama üç obje arasında tutarlılık ve kamera kontrolü
 *       garanti değil; GLB'den render edince aynı kare her seferinde aynı.
 *
 * ⚠️ VİDEO OTOMATİK OYNAMIYOR, KAYDIRMAYA BAĞLI — hero fonu ve kurt bölümüyle
 *    aynı desen. Seek yönetimi de birebir oradan kopyalandı; `onSeeked` ve
 *    `onLoadedMetadata` satırlarını silme, gerekçeleri aşağıda.
 */

const CARDS = [
  {
    title: "MCP sunucusu",
    body: "MCP konuşan ajanlar Okami'ye doğrudan bağlanır; geo_audit aracıyla siteni kendileri tarar.",
    code: [
      { t: "// AI ajanı Okami'ye bağlanır", c: "cm" },
      { t: "POST /mcp", c: "kw" },
      { t: '{ "method": "tools/call",', c: "" },
      { t: '  "params": { "name": "geo_audit",', c: "" },
      { t: '    "arguments": { "url": "orneksite.com" } } }', c: "" },
    ],
    span: "lg:col-span-6",
  },
  {
    title: "Search Console bağlantısı",
    body: "Google hesabını bir kez bağla; arama tarafındaki veri panele kendiliğinden akmaya başlasın.",
    chain: ["Okami", "Search Console", "Senkron"],
    meta: "tıklama · gösterim · ortalama sıra · sorgu",
    span: "lg:col-span-6",
  },
  {
    title: "Keşif dosyaları",
    body: "Motorların okuduğu yapısal dosyalar üretilir ve sitende yayına alınır — tahmine yer kalmaz.",
    code: [
      { t: "$ curl orneksite.com/llms.txt", c: "kw" },
      { t: "✓ llms.txt — hizmet kapsamı", c: "ok" },
      { t: "✓ ai-plugin.json — araç yüzeyi", c: "ok" },
      { t: "✓ JSON-LD — Organization", c: "ok" },
    ],
    span: "lg:col-span-12",
  },
];

function Code({ lines }: { lines: { t: string; c: string }[] }) {
  return (
    <pre className="scroll-x mt-5 rounded-[var(--radius-ctl)] border border-line bg-deep px-4 py-4 font-mono text-sm leading-relaxed text-t2">
      <code>
        {lines.map((l, i) => (
          <div
            key={i}
            className={
              l.c === "cm"
                ? "text-[#a2917f]"
                : l.c === "kw"
                  ? "text-[#f0a878]"
                  : l.c === "ok"
                    ? "text-[#8fd6a8]"
                    : ""
            }
          >
            {l.t}
          </div>
        ))}
      </code>
    </pre>
  );
}

/* ——— SAHNE ——— */
function Sahne() {
  const kap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduce = useReducedMotion();
  const [genis, setGenis] = useState(0);

  useEffect(() => {
    const olc = () => setGenis(window.innerWidth);
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  const { scrollYProgress: ham } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });
  const p = useScrubSpring(
    ham,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.0001 }
      : { stiffness: 130, damping: 30, restDelta: 0.0003 },
  );

  /* ⚠️ HER ARALIK AÇIK TUTUŞ NOKTALI (son değer tekrar ediyor). İki noktalı
     yazılırsa Motion bunu tarayıcının native ViewTimeline'ına devrediyor ve
     eksik %100 karesini elemanın taban stilinden uyduruyor — bu sayfada aynı
     tuzağa dört kez düşüldü (Statement, Buyume ×2, Odak). */
  /* ⚠️⚠️ ÜST BLOK KAYDIRMAYA BAĞLI DEĞİL, `whileInView` — ve bu bilerek.
     Önce `useTransform(p, [0, 0.08, 1], [0, 1, 1])` yazılmıştı: sabitlenme
     başlamadan ilerleme HEP 0 olduğu için bölüme girerken başlık da 0
     opaklıkta kalıyordu ve ekran BOMBOŞ görünüyordu. Kullanıcı bunu düz koyu
     bir ekran görüntüsüyle bildirdi ("göremedim").
     Aynı hata Buyume'de de yapılmıştı; oradaki ders: bir bölümün GİRİŞİNDE
     görünmesi gereken şeyi sabitlenme ilerlemesine bağlama. */
  const altOpak = useTransform(p, [0.5, 0.62, 1], [0, 1, 1]);
  const altY = useTransform(p, [0.5, 0.62, 1], [26, 0, 0]);
  /* Vurgu kutusu soldan sağa açılıyor — Tabasco'daki kırmızı kutunun karşılığı. */
  const kutuEn = useTransform(p, [0.6, 0.76, 1], ["0%", "100%", "100%"]);

  /* ⚠️ VİDEO SEEK YÖNETİMİ — HeroFon/Odak ile birebir aynı, kopyalarken
     eksiltme. Kare bazlı ayıklama + aynı anda TEK uçuşta seek + 400ms emniyet
     supabı. `onSeeked` olmazsa video saniyede ~2,5 kare oynuyor ve kullanıcı
     bunu "video kasıyor" diye bildiriyor (ölçüldü: 121 karenin yalnız 8'i
     sunuluyordu). */
  const FPS = 24;
  const sonKare = useRef(-1);
  const hedef = useRef<number | null>(null);
  const mesgul = useRef(false);
  const basladi = useRef(0);
  const uygula = () => {
    const v = video.current;
    if (!v || hedef.current === null) return;
    if (mesgul.current && performance.now() - basladi.current < 400) return;
    const t = hedef.current;
    hedef.current = null;
    mesgul.current = true;
    basladi.current = performance.now();
    v.currentTime = t;
  };
  /* ⚠️ Meta veri gelince ilk kareyi bir kez sür: sayfa bu bölümün ortasında
     yenilenirse ilerleme değişmediği için tek bir seek bile doğmuyor ve video
     0. karede donuyor. */
  const ilkKareyiSur = () => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    const kare = Math.round(Math.min(1, Math.max(0, p.get())) * (el.duration * FPS - 1));
    sonKare.current = kare;
    el.currentTime = (kare + 0.5) / FPS;
  };
  useMotionValueEvent(p, "change", (v) => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    const kare = Math.round(Math.min(1, Math.max(0, v)) * (el.duration * FPS - 1));
    if (kare === sonKare.current) return;
    sonKare.current = kare;
    hedef.current = (kare + 0.5) / FPS;
    uygula();
  });

  /* ⚠️ 1024px ALTINDA VİDEO YOK, afiş var. Kurt bölümünde ölçüldü: mobilde
     scrub hem ağır hem de sahne küçülünce okunmuyor. Kap yüksekliği yine de
     SIFIR OLMAYAN bir pist bırakmalı, yoksa ilerleme tek karede 0'dan 1'e
     sıçrıyor ve bölüm boş çiziliyor. */
  const masaustu = genis >= 1024;

  return (
    <div ref={kap} className="relative h-[250svh] lg:h-[360svh]">
      {/* ⚠️ ÜST BOŞLUK NAV İÇİN, ALT BOŞLUK NEFES İÇİN — ikisi de şart.
          Boşluksuz hâlde ÖLÇÜLDÜ: üst satır sabit nav hapının ALTINDA kalıyor,
          üst etiket tamamen örtülüyor, alt satır ekranın dibinden taşıyordu.
          ⚠️ `min-h-0` da şart: video kutusu `flex-1` ile kalan yeri alıyor ama
             flex öğesinin varsayılan `min-height:auto` değeri küçülmesini
             engelliyor; metin büyüyünce kalan yer eksiye düşüp taşma
             yerine kutuyu kırpıyordu. */}
      <div className="sticky top-0 flex h-[100svh] flex-col items-center justify-center gap-[clamp(0.5rem,2vh,1.5rem)] overflow-hidden bg-bg pt-[max(4.5rem,9svh)] pb-[6svh]">
        <motion.div
          initial={reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: reduce ? 0 : 0.6, ease: [0.22, 0.61, 0.36, 1] }}
          className="wrap text-center"
        >
          <p className="font-mono text-[0.7rem] font-bold tracking-[0.32em] text-t3 uppercase sm:text-xs">
            Üç bağlantı · üç çıktı
          </p>
          <h2 className="mt-3 font-display text-[clamp(1.75rem,5vw,4.25rem)] leading-[0.95] font-semibold tracking-[-0.035em] text-t1 uppercase">
            Panel sadece başlangıç
          </h2>
        </motion.div>

        {/* ——— OBJE DİZİLİMİ ——— */}
        <div className="relative w-full max-w-[58rem] min-h-0 flex-1">
          {masaustu && !reduce ? (
            <video
              ref={video}
              muted
              playsInline
              preload="auto"
              poster="/img/baglanti-afis.webp"
              aria-hidden
              onLoadedMetadata={ilkKareyiSur}
              onSeeked={() => {
                mesgul.current = false;
                uygula();
              }}
              /* ⚠️ YAN KENARLAR ERİTİLİYOR — süs değil, DİKİŞ KAPATIYOR.
                 `object-contain` üst/altta boşluk bıraktığı için orada sayfa
                 zemini görünüyor ve dikiş yok; SOL/SAĞDA ise videonun gerçek
                 kenarı sayfaya değiyor. Kaynak kare tam #1b1b1e olduğu hâlde
                 kodlama sonrası içerisi 2 basamak açık kalıyor (29,28,31 vs
                 27,27,30) ve bu fark koyu düz zeminde DİKEY BİR BANT olarak
                 okunuyor — kullanıcı bunu bir kırpıntıyla bildirdi.
                 Yatay maske o 2 basamağı görünmez hâle getiriyor; objeler
                 ortada olduğu için %10'luk erime hiçbir şeyi kesmiyor.
                 ⚠️ Dikey maske EKLEME: gerek yok ve ok/gölge diplerini yer. */
              style={{
                maskImage:
                  "linear-gradient(to right, transparent 0, #000 10%, #000 90%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to right, transparent 0, #000 10%, #000 90%, transparent 100%)",
              }}
              className="pointer-events-none absolute inset-0 size-full object-contain"
            >
              <source src="/vid/baglanti.webm" type="video/webm" />
              <source src="/vid/baglanti.mp4" type="video/mp4" />
            </video>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="/img/baglanti-afis.webp"
              alt=""
              aria-hidden
              className="absolute inset-0 size-full object-contain"
            />
          )}
        </div>

        <motion.div style={{ opacity: altOpak, y: altY }} className="wrap text-center">
          <h3 className="font-display text-[clamp(1.75rem,5vw,4.25rem)] leading-[0.95] font-semibold tracking-[-0.035em] text-t1 uppercase">
            Gerisi{" "}
            {/* ⚠️ Vurgu kutusu metnin ARKASINDA, `-z-10` ile: metni örtmemesi
                için. Kutuya `overflow-hidden` + genişleyen iç katman; doğrudan
                `width` animasyonu yazılırsa her karede yerleşim tetikleniyor. */}
            <span className="relative inline-block whitespace-nowrap">
              <motion.span
                aria-hidden
                style={{ width: kutuEn }}
                className="absolute inset-y-[0.06em] left-[-0.12em] -z-10 block rounded-[0.06em] bg-[#bf4d24]"
              />
              <span className="px-[0.12em]">sitende</span>
            </span>{" "}
            çalışır
          </h3>
        </motion.div>
      </div>
    </div>
  );
}

export function Capabilities() {
  const lift = useHoverLift();
  return (
    <section id="baglanti" aria-label="Bağlantılar ve çıktılar">
      <Sahne />

      <div className="band pt-0">
        <div className="wrap">
          <Reveal>
            <SectionHead
              eyebrow="Panelin ötesinde."
              title="Bağlantılar ve çıktılar"
              className="max-w-[42rem]"
            />
          </Reveal>

          <Reveal className="grid12 mt-10">
            {CARDS.map((c) => (
              <RevealItem key={c.title} className={`col-span-full ${c.span}`}>
                <motion.article
                  {...lift}
                  className="flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-panel p-6 sm:p-7"
                >
                  <h3>{c.title}</h3>
                  <p className="mt-3 max-w-prose text-t2">{c.body}</p>

                  {c.chain && (
                    <>
                      <ul className="mt-5 flex flex-wrap items-center gap-2">
                        {c.chain.map((s, i) => (
                          <li key={s} className="flex items-center gap-2">
                            <span className="rounded-full border border-line bg-raise px-3 py-1.5 text-sm font-medium">
                              {s}
                            </span>
                            {i < c.chain!.length - 1 && (
                              <span className="text-t3" aria-hidden>
                                →
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-4 font-mono text-sm text-t3">{c.meta}</p>
                    </>
                  )}

                  {c.code && <Code lines={c.code} />}
                </motion.article>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
