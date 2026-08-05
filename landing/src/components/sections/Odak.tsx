"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ENGINES } from "@/components/ui/EngineLogos";
import { useScrubSpring } from "@/lib/motion";

/**
 * ODAK — kayan metin + ekranın ortasında SABİT netlik bandı + kurt + motor şeridi.
 *
 * Kullanıcı tarifi: "yazı aşağıya kaydırınca diğer yazılar geliyor bu arada ama
 * üst ve alt blurlu oluyor ortası bulursuz" — yani kelimeler tek tek AYDINLANMIYOR;
 * metin bloğu kayıyor ve ekranın ortasındaki banda giren satır netleşiyor.
 *
 * ⚠️ NASIL KURULDU (iki kopya, tek maske):
 *      · alt katman: aynı metin, SABİT yarıçaplı blur, aria-hidden
 *      · üst katman: aynı metin keskin, ekranın ORTASINA maskeli
 *    İkisi birlikte kayıyor, maske ekrana sabit. Hangi satır bandın içindeyse o
 *    keskin görünüyor.
 * ⚠️ backdrop-filter DENEME. Ata elemanda opacity<1, filter ya da mask-image
 *    varsa sessizce ölüyor; bu sayfanın çekilme deseni (HeroSahne) tam
 *    olarak o üçünü kullanıyor. Sabit yarıçaplı kopya + hareketli maske tek
 *    ata-korumalı yol.
 * ⚠️ Blur DEĞERİ animasyonlanmıyor, sabit. HeroSahne'de blur bilerek reddedildi
 *    ama oradaki blur her karede DEĞİŞİYORDU; burada katman bir kez rasterlenip
 *    yalnız ötelenıyor, maliyeti compositor'da.
 *
 * ⚠️ SÖNÜK METNİN OPAKLIĞI 0,5'İN ALTINA İNMESİN. Ölçüldü (#1b1b1e üstünde,
 *    --color-t1): 0,45 → 4,24:1 · 0,47 → 4,48:1 · 0,50 → 4,91:1. WCAG AA eşiği
 *    (4,5:1) 0,48'de geçiliyor. Referanstaki "neredeyse görünmez" alt satırlar
 *    bu zeminde okunmaz metin demek olurdu.
 *
 * ⚠️ KURT: kaydırmaya bağlı, OTOMATİK OYNAMAZ — hero fonuyla aynı desen.
 *    Kamera kilitli, yakınlaştırma yok (kullanıcı şartı); ölçüldü, öznenin
 *    yüksekliği klip boyunca 217–221px (sapma %1,8). Kaydırınca yalnız
 *    bakış yönü değişiyor.
 * ⚠️ mix-blend-lighten ŞART. Klip SAF SİYAH zeminli; sayfa zemini #1b1b1e.
 *    Düz konsa siyah bir dikdörtgen olarak ayrışırdı. `lighten` her kanalda
 *    max(zemin, kaynak) aldığı için siyah zemin sayfa rengine düşüyor, kurt
 *    (daha açık) görünüyor — kutunun kenarı tamamen kayboluyor.
 */

/* ⚠️ METİN ÜÇ AJANIN YAZDIĞI ÜÇ ADAYDAN SEÇİLDİ, dürüstlük filtresinden geçti.
   Elenen iddialar ve GEREKÇELERİ (aynı hataya düşme):
     · "Onları sitende biz yayına alıyoruz" — Pricing MATRIX'te "Yapısal sinyal
       deploy" satırının Ücretsiz sütunu "—"; koşulsuz yazmak fiyat tablosuyla
       çelişiyordu.
     · "Motorlar siteni yeniden tarayınca aynı soruları tekrar soruyoruz" —
       otomatik yeniden ölçüm ima ediyor; Ücretsiz'de "1 manuel tarama".
     · "Bir motor yanıt vermediğinde eksik kaldığını söyleriz" — sayfada
       karşılığı YOK, doğrulanmamış ürün davranışı.
     · "Bu işte iddia çok, kanıt az" — ölçülmemiş pazar iddiası.
   Kalan metin TEK BİR ürün vaadi vermiyor, yalnız problemi kuruyor. Tek somut
   iddiası (aynı sorunun motordan motora değişmesi) ScanChat'teki ENGINE_HITS
   ile birebir kanıtlı. Buraya vaat EKLEME. */
const CUMLELER: { t: string; v?: boolean }[][] = [
  [{ t: "Arama " }, { t: "bir liste verir", v: true }, { t: "." }],
  [{ t: "Onuncu sıradasın, yine de bulunabilirsin." }],
  [{ t: "AI cevap verir. " }, { t: "Tek bir metin", v: true }, { t: "," }],
  [{ t: "içinde birkaç kaynak." }],
  [{ t: "Markan orada yoksa geride değilsin — " }, { t: "yoksun", v: true }, { t: "." }],
  [{ t: "İkinci sayfa yok", v: true }, { t: ", kaydırılacak sonuç yok." }],
  [{ t: "Eksik olduğunu kimse görmüyor." }],
  [{ t: "Soruyu soran görmüyor, " }, { t: "ölçmediğin sürece sen de", v: true }, { t: "." }],
  [{ t: "Üstelik o tek metin her motorda başka." }],
  [{ t: "Altı motor, altı ayrı cevap", v: true }, { t: "." }],
  [{ t: "Birinde anılman, diğerinde de anıldığın anlamına gelmez." }],
];

/* Netlik bandı — ekranın ortasında. Yüzdeler bilerek geniş: dar bir bant
   satırları tek tek "yakıp söndürüyor", geniş bant okuma ritmini bozmuyor. */
const BANT =
  "linear-gradient(to bottom, transparent 18%, #000 36%, #000 64%, transparent 82%)";

/* ⚠️ Bulanık kopyanın kendi sönümü. Olmadan uzak satırlar ekranın en tepesine ve
   dibine kadar tam güçte gidiyor; referansta oralar sönüyor ve şeridin/nav'ın
   üstüne yazı binmiş gibi durmuyor. */
const SONUM =
  "linear-gradient(to bottom, transparent 2%, #000 22%, #000 74%, transparent 94%)";

export function Odak() {
  const kap = useRef<HTMLElement>(null);
  const metinRef = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduce = useReducedMotion();

  const [vh, setVh] = useState(0);
  const [metinBoy, setMetinBoy] = useState(0);
  const [genis, setGenis] = useState(0);

  useEffect(() => {
    const olc = () => {
      setVh(window.innerHeight);
      setGenis(window.innerWidth);
      if (metinRef.current) setMetinBoy(metinRef.current.offsetHeight);
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* Sabitlenmenin tamamı: kap 300svh, sahne 100svh → pist 200svh. */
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

  /* Metin bloğu: ilk satır bandın ALTINDAN girer, son satır bandın ÜSTÜNDEN
     çıkar. Ölçülen yüksekliğe göre hesaplanıyor — sabit yüzde verilirse uzun
     ekranda metin bitmeden pist bitiyor. */
  /* ⚠️ YOL, METİN EKRANDAN KISA OLSA DA YETMEK ZORUNDA. İlk sürümde
     `son = -(metinBoy - vh*0.58)` yazılmıştı: yazı küçültülünce blok (≈440px)
     ekranın %58'inden (≈522px) kısa kaldı, `son` POZİTİFE döndü ve metin 296px
     yol alıp duruyordu — satırların çoğu banda hiç girmiyordu.
     Doğrusu uçları bandın dışında tanımlamak: blok bandın ALTINDAN girer
     (üstü %70'te), bandın ÜSTÜNDEN çıkar (altı %30'da). Yol = vh*0,40 + metinBoy,
     yani metin ne kadar kısa olursa olsun her satır banttan geçiyor. */
  const bas = vh ? vh * 0.7 : 630;
  const son = vh ? vh * 0.3 - metinBoy : -600;
  const y = useTransform(p, [0, 1], [bas, son]);

  /* Kurt: kaydırma bakış yönünü sürüyor. Hero fonundaki seek yönetiminin
     aynısı — kare bazlı ayıklama + aynı anda tek uçuşta seek. */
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
  useMotionValueEvent(ham, "change", (v) => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    const kare = Math.round(Math.min(1, Math.max(0, v)) * (el.duration * FPS - 1));
    if (kare === sonKare.current) return;
    sonKare.current = kare;
    hedef.current = (kare + 0.5) / FPS;
    uygula();
  });

  /* ⚠️ Dip erimesi — bu bölümün üstüne binen bir şey YOK (ardından normal
     akış geliyor), o yüzden maske gerekmiyor. Sonradan bir bölüm bindirilirse
     HeroSahne.tsx'teki dip erimesi desenini buraya da ekle. */

  const masaustu = genis >= 1024;
  const kurtKaynak = genis * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1) >= 2200
    ? "/vid/kurt-2x.mp4"
    : "/vid/kurt.mp4";

  const Metin = ({ bulanik }: { bulanik: boolean }) => (
    <div
      ref={bulanik ? undefined : metinRef}
      className="font-display text-[clamp(1.15rem,2.05vw,1.8rem)] leading-[1.5] font-semibold tracking-[-0.015em]"
    >
      {CUMLELER.map((satir, i) => (
        <p key={i} className={bulanik ? "text-t1" : "text-t1"}>
          {satir.map((par, j) => (
            <span key={j} className={par.v ? "" : "opacity-55"}>
              {par.t}
            </span>
          ))}
        </p>
      ))}

      {/* ——— MOTOR ŞERİDİ ———
          ⚠️ EKRANIN DİBİNE SABİT DEĞİL, METNİN İÇİNDE. Önce `absolute bottom-0`
             idi; kullanıcı "bunları şu yazının tam altına al" dedi. Metnin
             parçası olunca hem son cümlenin ("Altı motor, altı ayrı cevap.")
             görsel karşılığı oluyor, hem netlik bandından o da geçiyor.
          ⚠️ RENKSİZ: `grayscale` + düşük opaklık (kullanıcı isteği). Renkli
             bırakılırsa metinden dikkat çalıyor.
          ⚠️ 640px ALTINDA YALNIZ İKON. Ölçüldü: 6 logo + ad tek satırda 533,9px
             istiyor, 390px ekranda 342px var. */}
      <ul className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 sm:gap-x-9">
        {ENGINES.map((e) => (
          <li
            key={e.name}
            className="inline-flex items-center gap-2 text-sm font-normal text-t3 opacity-45 grayscale"
          >
            <span className="grid size-[20px] shrink-0 place-items-center">{e.icon}</span>
            <span className="hidden sm:inline">{e.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <section
      ref={kap}
      className="relative z-20 lg:-mt-[100svh] lg:h-[300svh]"
      aria-label="Arama ile AI cevabı arasındaki fark"
    >
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden bg-bg">
        {/* ——— KURT ———
            ⚠️ aria-hidden: dekoratif. Metin bağımsız okunuyor. */}
        {masaustu && !reduce && (
          <video
            ref={video}
            muted
            playsInline
            preload="auto"
            poster="/img/kurt-afis.webp"
            aria-hidden
            /* ⚠️ onSeeked OLMAZSA VİDEO SANİYEDE 2,5 KARE OYNAR. `mesgul` kilidi
               yalnız burada açılıyor; unutulduğunda tek çıkış 400ms'lik emniyet
               supabı kalıyor. ÖLÇÜLDÜ (1800px pist, 500px/sn): 121 karenin
               yalnız 8'i sunuluyordu, her biri ~50 ekran karesi ekranda
               kalıyordu ve tüm kaydırmada 9 seek doğuyordu. Kullanıcı bunu
               "video kasıyor" diye bildirdi. HeroFon.tsx'te bu satır var;
               seek yönetimini kopyalarken bunu da kopyala. */
            onSeeked={() => {
              mesgul.current = false;
              uygula();
            }}
            className="pointer-events-none absolute right-[-3%] bottom-0 h-[88%] w-auto mix-blend-lighten"
          >
            <source src={kurtKaynak} type="video/mp4" />
          </video>
        )}

        {/* ⚠️ MASKELER EKRAN YÜKSEKLİĞİNDE bir kaba uygulanıyor (absolute inset-0),
            metnin kendi kutusuna DEĞİL. Metin kutusuna uygulanınca bant metinle
            birlikte kayıyor ve "ekranın ortasında sabit netlik" diye bir şey
            kalmıyor — istenen tam tersi. */}
        <div className="wrap absolute inset-0">
          <div className="relative h-full">
            {/* bulanık taban — dekoratif kopya */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 overflow-hidden blur-[5px]"
              style={{ maskImage: SONUM, WebkitMaskImage: SONUM }}
            >
              <motion.div style={{ y }} className="absolute inset-x-0 top-0 max-w-[46rem]">
                <Metin bulanik />
              </motion.div>
            </div>
            {/* keskin katman — GERÇEK metin, ekranın ortasındaki banda maskeli */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ maskImage: BANT, WebkitMaskImage: BANT }}
            >
              <motion.div style={{ y }} className="absolute inset-x-0 top-0 max-w-[46rem]">
                <Metin bulanik={false} />
              </motion.div>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}
