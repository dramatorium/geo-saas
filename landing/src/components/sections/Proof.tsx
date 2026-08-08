"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  cubicBezier,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useScrubSpring } from "@/lib/motion";
import { Reveal, RevealItem } from "@/components/ui/Reveal";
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

const YAY_KAMERA = { stiffness: 52, damping: 24, mass: 1.15, restDelta: 0.0003 } as const;
const YAY_ANLIK = { stiffness: 4000, damping: 200, restDelta: 0.00001 } as const;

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
    /* ⚠️ ETİKET "Genel Bakış" İDİ, 08-07'de "Tek panel her iş" oldu (kullanıcı
       isteği). Eskisi panelin sekme adını tekrar ediyordu: aynı karede
       LivePanel'in sahte arayüzünde de "Genel Bakış" yazan bir sekme var, yani
       etiket ekranda iki kez okunuyordu ve hiçbir şey söylemiyordu.
       ⚠️ `.lab` sınıfı metni CSS ile versal yapıyor; kaynakta cümle düzeninde
          kalsın, buraya BÜYÜK HARFLE yazma (diğer duraklar da öyle). */
    lab: "Tek panel her iş",
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi metrik
       sayıyordu ("Taranan prompt, aylık atıf, rakip açığı, görünürlük skoru ve
       öncelikli aksiyonlar, hepsi tek ekranda."); yenisi acıyla açıp faydayla
       kapıyor. Metrik listesi kaybolmadı, zaten ekranda görünüyor.
       ⚠️ "yapay zekâ" şapkalı yazıldı: hero ve alt cümle de öyle, aynı karede
          iki yazım hata gibi duruyor. */
    metin:
      "Dağılmış verilere veda edin. Hızlı analizden öncelikli görevlere kadar yapay zekâ arama sıralamalarınızı tek bir kontrol panelinden yönetin.",
  },
  {
    s: 1.75,
    cx: 0.298,
    cy: 0.293,
    rx: 6,
    ry: -7,
    lab: "Üç sayı",
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi mekanizmayı
       anlatıyordu ("her sayının altında son dönemin eğrisi ve bir önceki
       döneme göre farkı var"); yenisi aynı şeyi okuma biçimi üzerinden
       söylüyor: anlık fotoğraf değil, trendi olan hikâye.
       ⚠️ "yapay zekâ" şapkalı: sayfanın geri kalanıyla aynı yazım. */
    metin:
      "Ekranda öylece duran, dilsiz rakamları unutun. Sitenizin yapay zekâdaki performansını anlık bir fotoğraf gibi değil, geçmişi ve trendi olan bir hikâye gibi okuyun.",
  },
  {
    s: 1.55,
    cx: 0.289,
    cy: 0.698,
    rx: -5,
    ry: 6,
    lab: "Zaman içinde",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi arayüzü
         tarif ediyordu ("imleci gezdirince her nokta kendi ayını ve değerini
         veriyor"); yenisi ne işe yaradığını söylüyor.
         ⚠️ "yıllık" ve imleç etkileşimi metinden düştü ama panelde DURUYOR;
            metin özellik saymayı bıraktı, özellik kaybolmadı. */
      "Altı motorun ortak nabzı. Sadece genel gidişatı değil; günlük, haftalık ve aylık bazda tam olarak hangi noktada olduğunuzu net verilerle inceleyin.",
  },
  {
    s: 2.2,
    cx: 0.761,
    cy: 0.287,
    rx: 5,
    ry: 8,
    lab: "Tek sayı, üç referans",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi panelin
         nasıl gösterdiğini anlatıyordu; yenisi okuyucuya nasıl okuyacağını
         söylüyor ve üç ekseni açıkça adlandırıyor.
         ⚠️ İki noktadan sonra KÜÇÜK HARF: devamı bağımsız bir cümle değil,
            sıralama. TDK kuralı bu yönde; kullanıcının taslağında "Geçen"
            büyüktü, düzeltildi. */
      "Çıplak bir rakam kafa karıştırır. Görünürlüğünüzü her zaman üç eksende okuyun: geçen dönemki hâliniz, şu anki konumunuz ve pazarın sizden beklediği sektör hedefi.",
  },
  {
    s: 2.05,
    cx: 0.772,
    cy: 0.628,
    rx: -4,
    ry: 7,
    lab: "Sırada ne var",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Beş durağın
         sonuncusu; eskisi ekrandaki alanı tarif ediyordu, yenisi seçim
         yorgunluğuyla açıp önceliklendirmeyle kapıyor. Turdaki beş metin artık
         aynı dilde: acı, sonra fayda. */
      "Yüzlerce olasılık arasında kaybolmayın. En düşük eforla en yüksek etkiyi yaratacak öncelikli görevleriniz her an elinizin altında.",
  },
];

/* tx/ty — bkz. yukarıdaki KAMERA MATEMATİĞİ notu */
function kelepce(v: number, s: number) {
  return Math.min(0, Math.max(1 - s, v));
}

/* Segment içi yumuşatma: kamera duraktan ayrılırken hızlanıp yaklaşırken
   yavaşlıyor. Doğrusal bırakılırsa hareket "motorlu kızak" gibi oluyor. */
const SINEMA = cubicBezier(0.65, 0, 0.35, 1);

export function PanelProof() {
  const kap = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [durak, setDurak] = useState(0);

  const { scrollYProgress: ham } = useScroll({ target: kap, offset: ["start start", "end end"] });

  /* ⚠️ ÇIKIŞ İZLEYİCİSİ. Sabitlenen sahne, kabının dibine geldikten sonra bir
     ekran boyunca yukarı süzülerek çıkar. O sırada panel önce kadrajdan çıkıyor,
     geriye sahnenin ALT ŞERİDİ kalıyordu — yani boş bir ekranda asılı duran bir
     ilerleme rayı. Ölçüldü: scrollY 6.600'de ekranın üst ~290px'i bomboş, içinde
     yalnız "05 / 05" rayı. Kullanıcının gördüğü "siyah boşluk" buydu.
     Çözüm süreyi kısaltmak değil (çıkış her sticky sahnede bir ekrandır),
     sahneyi çıkarken SÖNDÜRMEK: ekranda "dolu ama boş" bir kare kalmıyor. */
  const { scrollYProgress: cikisHam } = useScroll({
    target: kap,
    offset: ["end end", "end start"],
  });
  /* ⚠️ ÇIKIŞ SÖNÜMÜ HAM İLERLEMEDEN, yaydan DEĞİL. Kamera yayı bilerek ağır
     (stiffness 52); sönümü de ona bağlayınca hızlı kaydırmada sahne geride
     kalıyor ve çoktan geçilmiş bir bölümün ilerleme rayı ekranda asılı
     görünüyordu. Sönüm gecikmemeli: sahne gittiyse gitmiş olmalı. */
  const sahneOpak = useTransform(cikisHam, [0, 0.4], [1, 0]);

  /* ⚠️ DİP ERİMESİ — sahne, üstüne binen SAYILAR bölümünün kenarının hemen
     üstünde sayfa zeminine eriyor. Gelen bölüme gölge/gradyan EKLEME; aynı
     çözüm hero→terrakota geçişinde de kullanıldı, gerekçesi HeroSahne.tsx'te.
     Sebep: Sayılar bölümü `-mt-[100svh]` ile bu sahnenin üstüne biniyor ve
     zemini sayfa rengi; sahnenin kartı ise daha koyu. Ölçüldü — kenarda
     üst rgb(11,15,22) → alt rgb(27,27,30), her kaydırma noktasında 18'lik
     basamak. Erimeden sonra kesecek kontrast kalmıyor.
     ⚠️ Sürücü HAM ilerleme (`ham`), kamera yayı DEĞİL: gelen bölüm kaydırmayla
        birebir hareket ediyor, maskeyi ağır yaya bağlarsan geride kalıp
        çizgiyi geri getirir.
     ⚠️ `pist` = kabın yüksekliği − ekran. Sahne tam bu mesafe boyunca
        sabitleniyor, yani gelen bölümün kenarı = pist × (1 − ham). */
  const [pist, setPist] = useState(0);
  const [vh, setVh] = useState(0);
  useEffect(() => {
    const olc = () => {
      setVh(window.innerHeight);
      if (kap.current) setPist(kap.current.offsetHeight - window.innerHeight);
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);
  const sahneMaske = useTransform(ham, (v) => {
    const kenar = Math.max(0, pist * (1 - v));
    const bant = 140;
    return `linear-gradient(to bottom, #000 ${Math.max(0, kenar - bant)}px, transparent ${kenar}px)`;
  });
  /* ⚠️ Yay bilerek AĞIR (stiffness 52). Turun tamamı tek bir kamera hareketi;
     sert bir yay onu "hızlı düzeltme" gibi gösteriyor. Ağır yay film hissi
     veriyor. reduce-motion'da anlık. */
  /* ⚠️ KAMERA, BİNDİRME BAŞLAMADAN ÖNCE BİTİYOR — kullanıcı isteği:
     "şunu 5'e tamamladıktan sonra bu kısım gelsin".
     Sayılar bölümü `-mt-[100svh]` ile bu sahnenin üstüne biniyor, yani kenarı
     ekranın altından girmeye SABİTLEMENİN BİTİMİNDEN BİR EKRAN ÖNCE başlıyor.
     Ham ilerlemeye bağlı bırakılınca kamera o anda 1260/2160 = 0,583'te, yani
     ekranda "03 / 05" yazarken bindirme başlıyordu.
     Çözüm: kamera ilerlemesini `bindirmeBasi` oranına sıkıştır. Kamera orada
     1'e ulaşıp 5. durakta BEKLİYOR, bindirme o beklerken geliyor.
     ⚠️ Kabın boyu 340vh → 440vh yapıldı, bu SIKIŞTIRMANIN BEDELİ. 340'ta
        kalsaydı beş durak 2160px yerine 1260px'e sığar, tur %40 hızlanırdı;
        sinematik tempo iki kez açıkça istendi, korunması gerekiyordu.
        Şimdi kamera yine ~2160px sürüyor.
     ⚠️ MASKE bu değere DEĞİL, ham ilerlemeye bağlı kalmalı: o, bindiren
        bölümün kenarını takip ediyor, kamerayı değil. */
  const bindirmeBasi = pist > 0 && vh > 0 ? Math.max(0.2, (pist - vh) / pist) : 0.7;
  const ilerleme = useTransform(ham, (v) => Math.min(1, v / bindirmeBasi));
  const p = useScrubSpring(ilerleme, reduce ? YAY_ANLIK : YAY_KAMERA);

  /* ⚠️ KAMERA SÜREKLİ, DURAKLARA ZIPLAMIYOR.
     İlk sürüm `useState(durak)` + `animate={{...}}` idi: kamera beş poz
     arasında sıçrıyordu, aralarda hiç hareket yoktu ve sahne "slayt" gibi
     okunuyordu. Şimdi ilerleme duraklar arasında SÜRÜKLENİYOR — kamera her
     an hareket hâlinde. Duraklar yalnız yörüngenin kontrol noktaları.
     Altyazı hâlâ ayrık (metin interpolasyona gelmez), ama geçişi aynı faza
     bağlı. */
  const ara = (al: (d: Durak) => number) =>
    useTransform(p, (v) => {
      const n = KAMERA.length - 1;
      const t = Math.min(n - 1e-6, Math.max(0, v * n));
      const i = Math.floor(t);
      const f = SINEMA(t - i);
      return al(KAMERA[i]) + (al(KAMERA[i + 1] ?? KAMERA[i]) - al(KAMERA[i])) * f;
    });

  const sMV = ara((d) => d.s);
  const cxMV = ara((d) => d.cx);
  const cyMV = ara((d) => d.cy);
  const rotateX = ara((d) => (reduce ? 0 : d.rx));
  const rotateY = ara((d) => (reduce ? 0 : d.ry));

  const x = useTransform([sMV, cxMV], ([sv, cv]: number[]) =>
    `${kelepce(0.5 - cv * sv, sv) * 100}%`,
  );
  const y = useTransform([sMV, cyMV], ([sv, cv]: number[]) =>
    `${kelepce(0.5 - cv * sv, sv) * 100}%`,
  );

  useMotionValueEvent(p, "change", (v) => {
    const n = KAMERA.length - 1;
    setDurak(Math.min(n, Math.max(0, Math.round(v * n))));
  });

  const d = KAMERA[durak];

  return (
    <section className="band pb-0" id="nasil" data-bolum="nasil" aria-label="Panelden görünüm">
      {/* ——— MASAÜSTÜ: kamera turu ——— */}
      <div ref={kap} className="relative hidden h-[440vh] lg:block">
        <motion.div
          style={{ opacity: sahneOpak, maskImage: sahneMaske, WebkitMaskImage: sahneMaske }}
          className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden"
        >
          {/* ⚠️ LETTERBOX KALDIRILDI, GERİ EKLEME.
              Sahnenin üstüne/altına 5,5vh'lik `bg-black` bant koyuyordu.
              Sayfanın zemini saf siyah DEĞİL; bant sayfadan ayrışıp iki koyu
              şerit olarak okunuyordu ve kullanıcı bunu üç kez "siyah boşluk"
              diye bildirdi. Tam sayfa taramasında saf siyah (#000) boyayan tek
              öğe buydu (mutlak 5.251-5.299 ve 6.131-6.179).
              Sinema hissi bantla değil; köşe karartması, 3B kamera ve
              sabitlenen sahne zaten onu veriyor. */}
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                "radial-gradient(55% 45% at 50% 46%, rgba(191,77,36,.22) 0%, transparent 72%)",
            }}
            aria-hidden
          />

          {/* ⚠️ pb-[11rem] ALTYAZI İÇİN AYRILMIŞ PAY. Altyazı artık akışta değil,
              sahnenin altına sabitlenmiş; bu dolgu olmadan panel serbest kalıp
              aşağı büyüyor ve altyazının ÜSTÜNE biniyor (ölçüldü: aralarındaki
              mesafe −6px ile −14px, yani çakışma). Altyazı bloğunun yüksekliğini
              veya bottom değerini oynatırsan burayı da oynat. */}
          <div className="relative z-10 mx-auto w-full max-w-[1320px] px-[var(--gutter)] pb-[11rem]">
            <div className="[perspective:1600px]">
              <motion.div
                style={{ rotateX, rotateY }}
                className="relative overflow-hidden rounded-[var(--radius-big)] will-change-transform"
              >
                {/* kamera katmanı — kelepçeli scale + translate, SÜREKLİ */}
                <motion.div
                  style={{ scale: sMV, x, y, transformOrigin: "0 0" }}
                  className="will-change-transform"
                >
                  <LivePanel />
                </motion.div>

              </motion.div>
            </div>

          </div>

          {/* ⚠️ ALTYAZI SAHNENİN ALTINA SABİT, panelin akışında DEĞİL.
              Önce panelin hemen altındaydı (mt-8) ve üstüne bir de yukarı
              çeken paralaks vardı: ölçüldü, panelle arası tur boyunca 54px'ten
              12px'e düşüyordu — yani altyazı panele yapışıyordu — altta ise
              81-123px boş kalıyordu.
              Şimdi altyazı sabit bir yerde duruyor (letterbox bandının hemen
              üstünde), panel kalan alanda ortalanıyor. Sinema altyazısı gibi:
              yeri değişmez, içeriği değişir.
              ⚠️ Panelin pb-[11rem] payıyla birlikte çalışıyor; birini
                 oynatırsan diğerini de oynat, yoksa çakışırlar. */}
          <div className="absolute inset-x-0 bottom-[3.5rem] z-30">
            <div className="mx-auto flex w-full max-w-[1320px] items-end justify-between gap-8 px-[var(--gutter)]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={d.lab}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: reduce ? 0.2 : 0.4, ease: [0.19, 1, 0.22, 1] }}
                  className="max-w-[44rem]"
                >
                  <p className="lab text-ac">{d.lab}</p>
                  <p className="mt-3 text-lead leading-relaxed text-t1">{d.metin}</p>
                </motion.div>
              </AnimatePresence>

              {/* durak rayı + sayaç */}
              <div className="flex shrink-0 items-center gap-3 pb-1">
                <div className="flex items-center gap-1.5">
                  {KAMERA.map((x, i) => (
                    <span
                      key={x.lab}
                      className="h-[3px] rounded-full transition-all duration-500"
                      style={{
                        width: i === durak ? 30 : 14,
                        background:
                          i === durak
                            ? "var(--color-ac)"
                            : i < durak
                              ? "var(--color-ac-fill)"
                              : "var(--color-line-3)",
                      }}
                    />
                  ))}
                </div>
                <span className="font-mono text-xs text-t3 tabular-nums">
                  {String(durak + 1).padStart(2, "0")} / {String(KAMERA.length).padStart(2, "0")}
                </span>
              </div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {d.lab}: {d.metin}
          </p>
        </motion.div>
      </div>

      {/* ——— MOBİL: tur yok, panel düz ——— */}
      <div className="wrap lg:hidden">
        <LivePanel />
      </div>

      {/* ⚠️ BU BÖLÜMDEN İKİ BLOK KALDIRILDI, geri eklemeden önce oku:
          · "Tek sayı, üç referans" — kamera turunun dördüncü durağı birebir
            aynı cümleyi söylüyor.
          · MOTOR ŞERİDİ ("6 AI motorunda alıntılanmanı ölçüyoruz" + altı logo
            + "Fiyatlandırmayı gör") — hemen altına gelen Sayılar bandı aynı
            şeyi söylüyor. Logolar kaybolmasın diye Odak'ın metin altı şeridine
                taşındı (bir ara Stats'taydı, o bölüm kaldırıldı). */}
    </section>
  );
}
