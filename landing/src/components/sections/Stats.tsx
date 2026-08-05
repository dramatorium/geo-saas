"use client";

import { useEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { ENGINES } from "@/components/ui/EngineLogos";
import { useScrubSpring, useYuklemedeGorunur } from "@/lib/motion";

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
    alt: "",
    logolar: true,
  },
  {
    n: 2,
    on: "~",
    son: " dk",
    baslik: "İlk skor",
    logolar: false,
    alt: "Kredi kartı gerekmez, kurulum beklemez",
  },
  {
    n: 3,
    on: "",
    son: "",
    baslik: "Kurulum yolu",
    logolar: false,
    alt: "WordPress · Cloudflare Worker · Edge API — ilk ikisi kodsuz",
  },
  {
    n: 3,
    on: "",
    son: "",
    baslik: "Keşif dosyası",
    logolar: false,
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
  const inView = useInView(ref, { once: true, amount: 0.4 });
  /* ⚠️ Yenilemede sayaçlar 0'da donuyordu — bkz. useYuklemedeGorunur. */
  const yuklemede = useYuklemedeGorunur(ref);
  const play = inView || yuklemede;
  const reduce = useReducedMotion();

  /* ⚠️ ÇEKİLME (kullanıcı: "kaydırdıkça bunu küçült").
     Hero'daki çekilmenin aynısı ama SÜRÜCÜSÜ FARKLI, karıştırma:
     HeroSahne MUTLAK scrollY kullanıyor (0 → ekran yüksekliği) çünkü sayfanın
     en üstündeki bölüm o. Bu bölüm sayfanın ORTASINDA, o yüzden ilerleme
     elemana göre ölçülüyor. Offset ["start start","end start"]: bölümün üstü
     ekranın üstüne değince 0, altı ekranın üstüne değince 1 — yani tam olarak
     bölümün ekrandan çıkma süresi.
     ⚠️ Değerler hero'yla AYNI (0,86 / -44 / 0,45) — sayfa boyunca tek bir
        çekilme dili olsun; ikisini ayrı ayrı kurcalama. */
  const kap = useRef<HTMLElement>(null);
  /* ⚠️ offset ["start start","end end"] — kap 200svh, sahne 100svh, yani bu
     aralık TAM OLARAK sabitlenmenin süresi. Bir ara ["start start","end start"]
     yazılmıştı ve bölüm o zaman sticky DEĞİLDİ: ölçüldü, içerik scrollY≈7460'ta
     ekrandan çıkarken çekilme 7832'ye kadar sürüyordu — aralığın %41'i
     görünmeyen bir öğeyi animasyonluyordu ve kullanıcının gördüğü son kare
     ölçek 0,925 / opaklık 0,68'de kalıyordu (hedef 0,86 / 0,45). Sabitleme
     olmadan bu hareket tamamlanamaz. */
  const { scrollYProgress: cikisHam } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });
  const cikis = useScrubSpring(
    cikisHam,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.0001 }
      : { stiffness: 110, damping: 28, restDelta: 0.0004 },
  );
  const cScale = useTransform(cikis, [0, 1], [1, 0.86]);
  const cY = useTransform(cikis, [0, 1], [0, -44]);
  const cOpak = useTransform(cikis, [0, 1], [1, reduce ? 0.72 : 0.45]);

  /* ⚠️ DİP ERİMESİ — üstüne binen bölümün kenarının hemen üstünde sayfa
     zeminine eriyor. Gelen bölüme gölge/çizgi/gradyan EKLEME; gerekçe
     HeroSahne.tsx ve Statement.tsx'te, orada dört deneme reddedildi.
     Kenar = ekran yüksekliği × (1 − ilerleme): bindiren bölüm bu kabın
     dibinden bir ekran önce başlıyor, yani sabitlenmenin bittiği an
     kenarı ekranın tepesine varıyor. HAM ilerleme kullanılıyor — yaya
     bağlanırsa maske geride kalıp çizgiyi geri getirir. */
  const [vh, setVh] = useState(0);
  useEffect(() => {
    const olc = () => setVh(window.innerHeight);
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);
  const dipMaske = useTransform(cikisHam, (v) => {
    const kenar = Math.max(0, (vh || 900) * (1 - v));
    return `linear-gradient(to bottom, #000 ${Math.max(0, kenar - 140)}px, transparent ${kenar}px)`;
  });

  return (
    /* ⚠️ TAM EKRAN + PANELİN ÜSTÜNE BİNİYOR (kullanıcı isteği).
       Mekanizma hero→terrakota geçişinin aynısı: panel turunun sahnesi
       `sticky` olduğu için kabının son ekranında yukarı süzülerek çıkıyor;
       bu bölüm `-mt-[100svh]` ile tam o bölgeye oturuyor ve `z-10` + OPAK
       zeminle onun üstüne biniyor.
       ⚠️ Bindirme yalnız `lg`de: kamera turu `hidden lg:block`, mobilde
          panelin yerinde kısa bir yedek var. Negatif marjı kırılımsız
          verirsen mobilde bu bölüm bir önceki bölümün içine gömülüyor.
       ⚠️ Zemin OPAK olmak zorunda (`bg-bg`); saydam bırakılırsa altındaki
          panel sahnesi bu bölümün yazılarının arasından okunuyor.
       ⚠️ Zemin sayfa rengiyle AYNI, bilerek: farklı bir ton verilirse
          bindirme kenarında yatay çizgi doğuyor — aynı hata terrakota
          bölümünde dört kez yapıldı, notlar Statement.tsx'te. */
    <section
      ref={kap}
      className="relative z-10 lg:-mt-[100svh] lg:h-[200svh]"
      aria-label="Okami'yi tarif eden sayılar"
    >
      {/* ⚠️ SABİTLENEN SAHNE + 1 EKRANLIK PİST (kap 200svh). İki şeyi birden
          çözüyor: (1) çekilme ekranda TAMAMLANIYOR — sabitleme olmadan
          içerik hareket bitmeden ekrandan çıkıyordu, (2) altında bindirmeye
          ayrılacak 100svh doğuyor; kap 100svh iken bölümün NET yüksekliği
          sıfırdı (h 900 + mt -900) ve üstüne hiçbir şey binemiyordu. */}
      <motion.div
        style={{ maskImage: dipMaske, WebkitMaskImage: dipMaske }}
        className="sticky top-0 flex min-h-[100svh] items-center overflow-hidden bg-bg py-24"
      >
      {/* ⚠️ Çekilme İÇERİĞE uygulanıyor, bölümün kendisine DEĞİL. Bölüm
          küçültülseydi opak zemini de küçülür, kenarlarında altındaki panel
          sahnesi görünürdü — bindirmenin tüm amacı bu zeminin tam kaplaması. */}
      <motion.div
        style={reduce ? { opacity: cOpak } : { opacity: cOpak, scale: cScale, y: cY }}
        className="wrap w-full will-change-transform"
      >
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
              {s.logolar ? (
                /* ⚠️ LOGOLAR BURAYA TAŞINDI. Eskiden PanelProof'un altında ayrı
                   bir "motor şeridi" vardı; bu bant aynı şeyi söylediği için o
                   şerit kaldırıldı ama altı marka logosu sayfadan tamamen
                   kaybolmasın diye buraya alındı. Düz metin liste yerine
                   logolar duruyor — tanınırlık metinden güçlü. */
                <ul className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
                  {ENGINES.map((e) => (
                    <li key={e.name} className="inline-flex items-center gap-1.5 text-sm text-t3">
                      <span className="grid size-[18px] shrink-0 place-items-center">{e.icon}</span>
                      {e.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-sm leading-relaxed text-t3">{s.alt}</p>
              )}
            </motion.div>
          ))}
        </div>
        </motion.div>
      </motion.div>
    </section>
  );
}
