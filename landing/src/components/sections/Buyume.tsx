"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useScrubSpring } from "@/lib/motion";

/**
 * BÜYÜME — sayfanın TEK AYDINLIK bölümü. 0'dan yükselen ok + üç kitle.
 *
 * Kullanıcı tarifi: "aydınlık full screen bir şey gelsin, 0'dan yukarı çıkan bir
 * ok; 0-25 marka ve büyüme ekipleri (küçük işletme görseli), 25-60 içerik
 * ajansları (biraz daha büyük işletme), 60-100 kurucular ve KOBİ (gökdelen)."
 *
 * ⚠️ KARANLIK → AYDINLIK GEÇİŞİ: panel sayfa renginde (#1b1b1e) GELİYOR, ekranı
 *    tamamen kapladıktan SONRA kreme açılıyor. Doğrudan krem zeminle bindirseydi
 *    üst kenarında sert bir yatay çizgi doğardı — aynı hata terrakota bölümünde
 *    dört kez yapıldı ve dördü de reddedildi (notlar Statement.tsx'te).
 *    Bindirme kenarı görünürken iki taraf da sayfa rengi; bloom pin başladıktan
 *    sonra oluyor, yani kenar hiçbir zaman iki farklı rengi ayırmıyor.
 *
 * ⚠️ RENKLER BURADA YEREL, token DEĞİL. globals.css'teki --color-t1/t2/t3 KOYU
 *    zemin için ayarlı; krem üstünde hepsi AA altında kalıyor. Bu bölüm sayfanın
 *    tek aydınlık yüzeyi olduğu için renkler burada sabit yazılı.
 *    ÖLÇÜLDÜ (krem #f4f1ea üstünde): başlık #1f1a16 → 14,8:1 · gövde #4a423b →
 *    7,4:1 · vurgu #b8481f → 4,6:1. ⚠️ Vurgu için #bf4d24 KULLANMA: krem
 *    üstünde 4,49:1 ile AA'nın altında kalıyor (ölçüm 08-01), #b8481f onun
 *    bir tık koyu kesimi.
 */

const KREM = "#f4f1ea";
const KOYU = "#1b1b1e";

/* ⚠️ ARALIKLAR KULLANICININ VERDİĞİ ORANLAR — değiştirirken üçünün de
   toplamının 1 olduğuna dikkat et, yoksa arada boş kare oluşuyor. */
const ASAMALAR = [
  {
    ara: [0, 0.25] as [number, number],
    baslik: "Marka ve büyüme ekipleri",
    metin:
      "Kendi kategorinizde AI'ın kimi andığını bilmek, rakibin önde olduğu yerleri kapatmak istiyorsunuz.",
    gorsel: "/img/buyume-1.webp",
    olcek: 0.52,
  },
  {
    ara: [0.25, 0.6] as [number, number],
    baslik: "SEO ve içerik ajansları",
    metin:
      "GEO'yu yeni bir hizmet kalemi olarak müşterinize satmak ve birden çok müşteriyi tek yerden yönetmek istiyorsunuz.",
    gorsel: "/img/buyume-2.webp",
    olcek: 0.74,
  },
  {
    ara: [0.6, 1] as [number, number],
    baslik: "Kurucular ve KOBİ'ler",
    metin:
      "Teknik ekibiniz yok; sitenizin AI'a hazır olmasını istiyorsunuz ama bunu kendiniz kurmak istemiyorsunuz.",
    gorsel: "/img/buyume-3.webp",
    olcek: 1,
  },
];

/* ⚠️ Aşamalar ARASINDA yumuşak geçiş: her aşama kendi aralığının hemen
   öncesinde belirip hemen sonrasında sönüyor. Sert kesme denendi, aşama
   değişimi "slayt atlıyor" gibi okunuyordu. */
const PAY = 0.06;

function Asama({
  p,
  i,
}: {
  p: ReturnType<typeof useTransform<number, number>>;
  i: number;
}) {
  const a = ASAMALAR[i];
  const [bas, son] = a.ara;
  const opacity = useTransform(
    p,
    [bas - PAY, bas + PAY, son - PAY, son + PAY],
    [0, 1, 1, 0],
    { clamp: true },
  );
  const y = useTransform(p, [bas - PAY, bas + PAY], [26, 0], { clamp: true });
  return (
    <motion.div style={{ opacity, y }} className="absolute inset-x-0 top-0">
      <p className="font-mono text-xs font-bold tracking-[0.14em] uppercase" style={{ color: "#b8481f" }}>
        {String(i + 1).padStart(2, "0")} / 03
      </p>
      <h3
        className="mt-4 font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1.15] font-semibold tracking-[-0.02em]"
        style={{ color: "#1f1a16" }}
      >
        {a.baslik}
      </h3>
      <p
        className="mt-4 max-w-[30rem] text-lead leading-relaxed"
        style={{ color: "#4a423b" }}
      >
        {a.metin}
      </p>
    </motion.div>
  );
}

function Bina({
  p,
  i,
}: {
  p: ReturnType<typeof useTransform<number, number>>;
  i: number;
}) {
  const a = ASAMALAR[i];
  const [bas, son] = a.ara;
  const opacity = useTransform(
    p,
    [bas - PAY, bas + PAY, son - PAY, son + PAY],
    [0, 1, 1, 0],
    { clamp: true },
  );
  /* Görsel kendi aşaması boyunca hafifçe yaklaşıyor — kullanıcı "zoom yapılır"
     dedi. Ölçek aşamadan aşamaya da büyüyor (0,52 → 0,74 → 1,00): küçük dükkân,
     orta bina, gökdelen. */
  const scale = useTransform(p, [bas - PAY, son + PAY], [a.olcek * 0.9, a.olcek * 1.06], {
    clamp: true,
  });
  return (
    <motion.div
      style={{ opacity, scale }}
      className="absolute inset-0 flex items-end justify-center will-change-transform"
    >
      <Image
        src={a.gorsel}
        alt=""
        width={1024}
        height={1024}
        className="h-full w-auto object-contain"
        sizes="(max-width: 1024px) 60vw, 40vw"
      />
    </motion.div>
  );
}

export function Buyume() {
  const kap = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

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

  /* ⚠️ ZEMİN BLOOM'U HAM İLERLEMEDEN. Yaya bağlanırsa bindirme kenarı ekranın
     tepesindeyken zemin çoktan kremleşmiş olabiliyor ve tam da kaçınmak
     istediğimiz sert çizgi doğuyor. */
  /* ⚠️ ÜÇ NOKTALI ARALIK, İKİ DEĞİL — açık TUTUŞ noktasıyla. İki noktayla
     ([0, 0.12] → [KOYU, KREM]) yazılmıştı ve ÖLÇÜLDÜ: zemin %15'te kreme
     ulaşıp sonra geri kararıyordu (%40 rgb(175,173,169) · %75 rgb(89,88,88) ·
     %95 rgb(39,39,42)). Aynı tuzağa Statement.tsx'te de düşülmüştü, notu
     orada da var: clamp'e güvenme, tutuşu elle yaz. */
  const zemin = useTransform(ham, [0, 0.12, 1], [KOYU, KREM, KREM]);
  /* İçerik zemin döndükten SONRA giriyor; erken girerse koyu zeminde koyu
     metin bir an okunmaz oluyor. */
  const icerikOpak = useTransform(ham, [0.1, 0.2], [0, 1], { clamp: true });

  /* ——— OK ——— 0'dan yukarı. Uzunluk ilerlemeyi izliyor. */
  const okYuk = useTransform(p, [0, 1], [0, 100]);
  const okD = useTransform(okYuk, (v) => `M 12 100 L 12 ${100 - v}`);
  const basOpak = useTransform(p, [0.05, 0.14], [0, 1], { clamp: true });
  const basY = useTransform(okYuk, (v) => 100 - v);

  const [asama, setAsama] = useState(0);
  useEffect(() => {
    return p.on("change", (v) => {
      setAsama(v < 0.25 ? 0 : v < 0.6 ? 1 : 2);
    });
  }, [p]);

  return (
    <section
      ref={kap}
      className="relative z-30 lg:-mt-[100svh] lg:h-[300svh]"
      aria-label="Kimlerle çalışıyoruz"
      id="kimler"
    >
      <motion.div
        style={{ backgroundColor: zemin }}
        className="sticky top-0 flex h-[100svh] items-center overflow-hidden"
      >
        <motion.div style={{ opacity: icerikOpak }} className="wrap w-full">
          <div className="grid12 items-center gap-y-12">
            {/* ok + aşama metni */}
            <div className="col-span-full flex gap-8 lg:col-span-6">
              {/* ⚠️ Ok SVG, görsel değil: her ekranda keskin ve tek bayt
                  indirilmiyor. vector-effect ile çizgi kalınlığı ölçekten
                  bağımsız kalıyor. */}
              <svg
                viewBox="0 0 24 100"
                preserveAspectRatio="none"
                className="h-[clamp(13rem,26vh,20rem)] w-6 shrink-0 overflow-visible"
                aria-hidden
              >
                <line x1="12" y1="100" x2="12" y2="0" stroke="#d9d2c6" strokeWidth="1.5" />
                <motion.path
                  d={okD}
                  stroke="#b8481f"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
                <motion.g style={{ opacity: basOpak, y: basY }}>
                  <path
                    d="M 12 -6 L 6.5 2 L 17.5 2 Z"
                    fill="#b8481f"
                    vectorEffect="non-scaling-stroke"
                  />
                </motion.g>
              </svg>

              <div className="relative min-h-[16rem] flex-1">
                {ASAMALAR.map((_, i) => (
                  <Asama key={i} p={p} i={i} />
                ))}
              </div>
            </div>

            {/* binalar */}
            <div className="relative col-span-full h-[clamp(15rem,42vh,26rem)] lg:col-span-6">
              {ASAMALAR.map((_, i) => (
                <Bina key={i} p={p} i={i} />
              ))}
            </div>
          </div>
        </motion.div>

        <p className="sr-only">
          Okami üç kitleyle çalışıyor: {ASAMALAR.map((a) => a.baslik).join(", ")}. Şu anki bölüm:{" "}
          {ASAMALAR[asama].baslik}.
        </p>
      </motion.div>
    </section>
  );
}
