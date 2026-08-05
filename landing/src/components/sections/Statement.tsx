"use client";

import { useRef } from "react";
import Image from "next/image";
import {
  cubicBezier,
  motion,
  useScroll,
  useTransform,
  useReducedMotion,
  type MotionValue,
} from "motion/react";
import { useScrubSpring } from "@/lib/motion";

/**
 * TAM EKRAN SÖZ — hero'nun hemen altındaki BÖLÜM GEÇİŞİ.
 *
 * İşi: ürünün döngüsünü tek nefeste söylemek. Hero vaadi kurar, bu bölüm
 * vaadin ADINI koyar, sonrasında ürün onu gösterir.
 *
 * ⚠️ YAPI: dışta 320vh'lik bir kap, içinde `sticky top-0` tam ekran sahne.
 *    Kaydırdıkça sahne yerinde sabit kalır ve İÇERİK sahne sahne açılır.
 *    Kap yüksekliği = sahne süresi. Kısaltırsan vuruşlar üst üste biner;
 *    aşağıdaki V tablosu 0–1 aralığına göre yazılı, ikisini birlikte oynat.
 *
 * ⚠️ ZEMİN GEÇİŞİ: bölüm karanlıkta (#09090b) başlar, terrakotaya (#bf4d24)
 *    yıkanır, çıkarken karanlığa döner. Sayfanın tek renkli bölümü burası —
 *    marka rengi ilk kez BÜYÜK görünüyor. Tabasco'nun kırmızı bölümünün
 *    karşılığı; oradaki kırmızı→beyaz akışı burada olamaz çünkü Okami
 *    karanlık-tek-tema, beyaz bir bölüm sayfanın tamamını bozardı.
 *
 * ⚠️ KONTRAST GARANTİSİ — doku `mix-blend-multiply`. Multiply YALNIZCA
 *    karartır, yani alan hiçbir noktada #bf4d24'ten açık olamaz. Beyaz metin
 *    #bf4d24 üstünde 4,88:1 (ölçüldü); kenarlar karardıkça oran daha da
 *    yükseliyor. `screen`/`overlay`'e çevirirsen bu garanti KAYBOLUR ve metin
 *    parlak noktalarda okunmaz hâle gelebilir.
 *    Kap `isolate`: harmanlama arkadaki sabitlenmiş hero'ya sızmasın diye.
 *
 * ⚠️ DOKU Higgsfield'da üretildi (nano_banana_2, 2k), 1920'ye indirilip
 *    cwebp -q72 ile 30KB'a düştü. VİDEO DEĞİL ve olmamalı: kaydırmaya bağlı
 *    bir sahnede video scrub edilemez, ağırdır ve reduce-motion'da durdurmak
 *    gerekir. Tek kare + scroll'a bağlı dönüşüm aynı hissi bedelsiz veriyor.
 *
 * ⚠️ METİN UYDURMA DEĞİL: üç kelime sayfanın kendi yapısı (ölç → düzelt →
 *    kanıtla), alttaki cümle SSS'teki cevabın birebir aynısı.
 *
 * ⚠️ REDUCE-MOTION: scrub YAŞAR (07-12 kuralı) — zemin geçişi, doku ve ayraç
 *    çalışmaya devam eder. Kapanan tek şey blur ve y kaymaları.
 */

const WORDS = ["Ölç.", "Düzelt.", "Kanıtla."];

/* ⚠️ SÜRÜCÜLER YAYLANDIRILIYOR. useScroll ham kaydırma değerini veriyor;
   her şey kaydırmaya BİREBİR yapışık olunca hareket sert ve tekerlek
   basamaklarına takılıyor gibi okunuyor. Yay araya küçük bir gecikme ve
   yumuşak oturma koyuyor — "pahalı" hissinin büyük kısmı bu.
   ⚠️ restDelta küçük tutulmalı: büyük olursa renk geçişi son adımda sıçrıyor.
   ⚠️ reduce-motion'da yay KULLANILMIYOR: yay, kullanıcı kaydırmayı bıraktıktan
      SONRA da devam eden bir harekettir, yani otonom sayılır. O yolda ham
      değer geçiyor, scrub yine çalışıyor ama takip birebir. */
const YAY = { stiffness: 110, damping: 28, restDelta: 0.0004 } as const;
/* reduce-motion yolunda yay ANLIK yapılıyor, DEVRE DIŞI bırakılmıyor.
   ⚠️ `reduce ? ham : yay` diye sürücüyü takas etmek denendi ve BOZDU:
      useTransform girdisinin kimliği mount'tan sonra değişince bağ kopuyor,
      ölçümde üç kelime de p=0,3'te birden 1,00'e fırlıyordu. Tek bir
      MotionValue kimliği kalsın, yalnız config değişsin. */
const YAY_ANLIK = { stiffness: 4000, damping: 200, restDelta: 0.00001 } as const;

/* Vuruşların içi de doğrusal değil: giriş yavaşlayarak oturuyor. */
const YUMUSAK = cubicBezier(0.22, 1, 0.36, 1);

/* Yay, dalları eşikle ayırmayı zorunlu kılıyor — sıfırın hemen etrafında
   binde birlik değerlerde gezinip dal değiştirebiliyor. */
const EPS = 0.002;

/* VURUŞ TABLOSU — hepsi sabitlenmiş sahnenin 0–1 ilerlemesinde.
   Vuruşlar bilerek bindirmeli: biri bitmeden diğeri başlıyor, böylece sahne
   "duruyor sonra zıplıyor" yerine akıyor. */
/* ⚠️ HER ARALIK AÇIK "TUT" NOKTASIYLA BİTİYOR ([a, b, 1] → [0, 1, 1]).
   İki noktalı aralık ([a,b] → [0,1]) yazıldığında kelimeler kendi vuruşlarında
   1'e ulaşıp SONRA p=1'e kadar doğrusal olarak 0'a sönüyordu — ölçüldü:
   p=0,5'te üç kelime 0,74 / 0,89 / 0,57 (üçüncüsü doğru, ilk ikisi sönmüş).
   Clamp'e güvenme, tutuşu elle yaz. Aralıklar ayrıca MODÜL DÜZEYİNDE sabit:
   her render'da yeni dizi üretmek useTransform'u gereksiz yere yeniliyordu. */
const TUT = 1;
const KELIME_ARALIK: [number, number, number][] = [0, 1, 2].map((i) => [
  0.18 + i * 0.12,
  0.32 + i * 0.12,
  TUT,
]);

const V = {
  girisYikama: [0, 0.1] as [number, number],
  etiket: [0.08, 0.2, TUT] as [number, number, number],
  ayrac: [0.56, 0.66, TUT] as [number, number, number],
  paragraf: [0.64, 0.78, TUT] as [number, number, number],
};
const ACIL: [number, number, number] = [0, 1, 1];

/* İki hex arasında doğrusal karışım. Motion'ın renk interpolasyonu tek bir
   MotionValue üstünde çalışıyor; burada iki ayrı evre birleştirildiği için
   karışımı elle yapmak gerekiyor. */
function karistir(a: string, b: string, t: number) {
  const k = Math.min(1, Math.max(0, t));
  const ay = (i: number) => parseInt(a.slice(1 + i * 2, 3 + i * 2), 16);
  const by = (i: number) => parseInt(b.slice(1 + i * 2, 3 + i * 2), 16);
  const c = (i: number) => Math.round(ay(i) + (by(i) - ay(i)) * k);
  return `rgb(${c(0)}, ${c(1)}, ${c(2)})`;
}

export function Statement() {
  const kap = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  /* offset: kap üstü ekran üstüne değince 0, kap altı ekran altına değince 1 —
     yani tam olarak sahnenin sabit kaldığı süre. */
  const { scrollYProgress: pHam } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });

  /* ⚠️ İKİNCİ İZLEYİCİ — YÜKSELİŞ EVRESİ. `p` ancak bölüm ekranın üstüne
     yapıştıktan SONRA 0'dan başlıyor; ondan önceki ~1 ekranlık tırmanış
     boyunca 0'da sabit kalıyor. Ölçüldü: o 900px boyunca zemin rgb(9,9,11),
     doku 0,00 — yani düz koyu bir dikdörtgen hero'yu yutuyor, sonra renk
     198px'te bir anda patlıyordu. "Geçiş sert" hissinin kaynağı buydu.
     `yukselis` tam o boşluğu ölçüyor: bölümün üstü ekranın altına değince 0,
     ekranın üstüne değince 1. */
  const { scrollYProgress: yukselisHam } = useScroll({
    target: kap,
    offset: ["start end", "start start"],
  });

  /* ⚠️ ÜÇÜNCÜ İZLEYİCİ — AYRILIŞ EVRESİ, ve bu bölümün en önemli ayrıntısı.
     Sticky bir sahne, kabının dibine geldikten SONRA bir ekran boyunca yukarı
     süzülerek çıkar. Çıkış solması eskiden `p`'nin kuyruğuna ([0,82–1])
     bağlıydı; yani içerik, sahne HÂLÂ TAM EKRANDAYKEN sıfıra iniyordu ve
     ardından bomboş bir sahne bir ekran boyunca sürükleniyordu.
     Ölçüldü: scrollY 2679–3079 arasında parlak piksel %0,00 — 400px kapkara
     ekran. Çözüm süreyi kısaltmak değil, solmayı sahnenin GERÇEK ayrılışına
     bağlamak: artık içerik, sahne yukarı çıkarken soluyor, o yüzden ekranda
     hiçbir an "dolu ama görünmez" bir kare kalmıyor. */
  const { scrollYProgress: cikisHam } = useScroll({
    target: kap,
    offset: ["end end", "end start"],
  });

  const cfg = reduce ? YAY_ANLIK : YAY;
  const p = useScrubSpring(pHam, cfg);
  const yukselis = useScrubSpring(yukselisHam, cfg);
  const cikis = useScrubSpring(cikisHam, cfg);

  /* Zemin iki evreye yayıldı: tırmanırken karanlıktan ARA TONA (#7d3116),
     yapıştıktan sonra tam terrakotaya. Böylece renk yolculuğu 198px'e
     sıkışmıyor, ~1.100px'e yayılıyor.
     ⚠️ Ara ton tesadüfi değil: #09090b ile #bf4d24 arasının yaklaşık ortası.
        Daha açık seçilirse tırmanan bölümün üst kenarı sayfadan ayrışıyor ve
        sert bir çizgi olarak görünüyor. */
  const zemin = useTransform([yukselis, p, cikis], ([r, pp, c]: number[]) =>
    c > EPS
      ? karistir("#bf4d24", "#1b1b1e", c / 0.85)
      : pp <= EPS
        ? karistir("#1b1b1e", "#7d3116", r)
        : pp < V.girisYikama[1]
          ? karistir("#7d3116", "#bf4d24", pp / V.girisYikama[1])
          : "#bf4d24",
  );

  /* doku: tırmanırken zaten belirmeye başlıyor — ekranda sürekli bir şey
     oluyor, "hiçbir şey, hiçbir şey, sonra renk" ritmi kırılıyor. */
  const dokuYukselis = useTransform(yukselis, [0.25, 1], [0, 0.3]);
  const dokuPin = useTransform(p, [0, 0.12], [0.3, 0.6]);
  const dokuCikis = useTransform(cikis, [0, 0.7], [0.6, 0]);
  const dokuOpacity = useTransform(
    [yukselis, dokuYukselis, dokuPin, dokuCikis],
    ([, ry, py, cy]: number[]) => (cikis.get() > EPS ? cy : p.get() <= EPS ? ry : py),
  );
  const dokuScale = useTransform([yukselis, p], ([r, pp]: number[]) =>
    pp <= EPS ? 1.55 - 0.2 * r : 1.35 - 0.3 * pp,
  );
  const dokuRotate = useTransform([yukselis, p], ([r, pp]: number[]) =>
    pp <= EPS ? -10 + 4 * r : -6 + 10 * pp,
  );

  /* ⚠️ ÖN KENAR MASKESİ KALDIRILDI, GERİ EKLEME.
     Tırmanan bölümün üst kenarını yumuşatmak için ekranın %58'i kadar bir
     geçiş bandı vardı. Kenarı yumuşatıyordu ama BEDELİ ağırdı: yarı saydam
     terrakota, hero'nun arama çubuğunun ve "kredi kartı gerekmez" satırının
     ÜSTÜNE yayılıp onları yıkıyordu (kullanıcının karesinde net görülüyor).
     Sert kenar, okunmayan bir CTA'dan iyidir. */

  /* çıkış: içerik bulanıklaşıp küçülerek çekilir, altındaki PanelProof biner */
  const cikisOpacity = useTransform(cikis, [0.02, 0.6], [1, 0]);
  const cikisScale = useTransform(cikis, [0.02, 0.6], [1, 0.94]);
  const blurPx = useTransform(cikis, [0.02, 0.6], [0, 10]);
  const filter = useTransform(blurPx, (v) => `blur(${v}px)`);

  const etiketOpacity = useTransform(p, V.etiket, ACIL, { ease: YUMUSAK });
  const etiketY = useTransform(p, V.etiket, [18, 0, 0], { ease: YUMUSAK });

  /* ⚠️ KENAR EŞLEYİCİ — bölümün ÜST KENARI hero'nun üstünde sert bir yatay
     çizgi olarak görünüyordu. Ölçüldü (1512px, kaydırma 780, kenar viewport
     y=20): üstü rgb(26,27,31), altı rgb(91,35,16) — geçiş TEK PİKSEL.
     Sebep: zemin, tırmanış boyunca ısınıyor (#1b1b1e → #7d3116), ama kenar
     ekranın tepesine yaklaştığında — yani en görünür olduğu anda — renk çoktan
     ısınmış oluyor; üstteki hero ise hâlâ soğuk sayfa zemini.

     ⚠️ HERO'YU YIKAMAZ, bu yüzden eski maskeyle karıştırma. Daha önce bölümün
        önüne saydamlığa giden bir maske konmuştu; o maske BÖLÜMÜ saydamlaştırıp
        altındaki hero'yu gösterdiği için terrakota CTA'nın üstüne yıkanıyordu ve
        kullanıcı kaldırttı. Buradaki katman bölümün KENDİ OPAK zemininin
        ÜSTÜNDE duruyor: saydamlaştığı yerde altından hero değil, bölümün kendi
        zemini + dokusu çıkıyor. Üst ucu sayfa zemininin tam rengi (#1b1b1e),
        alt ucu tamamen saydam — iki uç da olması gereken şeye eşit.
     ⚠️ Bitiş rengi `transparent` DEĞİL, alfası 0 olan AYNI renk. `transparent`
        siyaha doğru interpolasyon yapıp ortada koyu bir bant bırakıyor.
     ⚠️ Yapıştıktan sonra SÖNMELİ: pin sırasında kenar zaten ekranın üstünde,
        katman kalırsa ekranın ilk 160px'ini boş yere soğutur. */
  const kenarGecis = "linear-gradient(to bottom, #1b1b1e 0%, rgba(27,27,30,0) 100%)";
  const kenarOpacity = useTransform(p, [0, 0.04], [1, 0]);

  const ayracScale = useTransform(p, V.ayrac, ACIL, { ease: YUMUSAK });
  const paraOpacity = useTransform(p, V.paragraf, ACIL, { ease: YUMUSAK });
  const paraY = useTransform(p, V.paragraf, [24, 0, 0], { ease: YUMUSAK });

  return (
    <section ref={kap} className="relative h-[320vh]" aria-label="Okami'nin çalışma döngüsü">
      <motion.div
        style={{ backgroundColor: zemin }}
        className="sticky top-0 isolate flex h-[100svh] items-center overflow-hidden"
      >
        {/* doku katmanı — multiply, bkz. kontrast notu */}
        <motion.div
          style={{ opacity: dokuOpacity, scale: dokuScale, rotate: dokuRotate }}
          className="pointer-events-none absolute inset-[-12%] mix-blend-multiply will-change-transform"
          aria-hidden
        >
          <Image src="/img/soz-ember.webp" alt="" fill sizes="100vw" className="object-cover" />
        </motion.div>


        <motion.div
          style={
            reduce ? { opacity: cikisOpacity } : { opacity: cikisOpacity, scale: cikisScale, filter }
          }
          className="wrap relative w-full will-change-transform"
        >
          <div className="mx-auto max-w-4xl text-center">
            <motion.p
              style={reduce ? { opacity: etiketOpacity } : { opacity: etiketOpacity, y: etiketY }}
              className="font-mono text-xs font-bold tracking-[0.14em] text-white/75 uppercase"
            >
              Ölçmekle kalmıyoruz
            </motion.p>

            <h2 className="mt-8 font-display text-[clamp(2.6rem,7.4vw,5.6rem)] leading-[1.02] tracking-[-0.035em] text-white">
              {WORDS.map((w, i) => (
                <Kelime key={w} metin={w} i={i} p={p} reduce={!!reduce} />
              ))}
            </h2>

            <motion.span
              style={{ scaleX: ayracScale }}
              className="mx-auto mt-10 block h-px w-32 origin-center bg-white/45"
              aria-hidden
            />

            <motion.p
              style={reduce ? { opacity: paraOpacity } : { opacity: paraOpacity, y: paraY }}
              className="mx-auto mt-8 max-w-[42rem] text-lead leading-relaxed text-balance text-white"
            >
              Tüm skorlar gerçek motor yanıtlarına dayanır; doğrulanmamış hiçbir şeyi
              &ldquo;kanıt&rdquo; diye göstermeyiz. Bir iyileştirmenin işe yaradığını söylemeden
              önce before/after ölçümüyle doğrularız.
            </motion.p>
          </div>
        </motion.div>
      </motion.div>

      {/* ⚠️ KENAR EŞLEYİCİ — STICKY KUTUNUN İÇİNDE DEĞİL, KARDEŞİ. İki kez
          yanlış yere kondu, ikisi de ölçümle elendi:
            · dokunun ALTINDA → mix-blend-multiply onu karartıyordu, üst ucu
              #1b1b1e yerine rgb(22,20,21) çıktı, dikiş 17,75'te kaldı.
            · sticky kutunun İÇİNDE, top-0 → kutu `overflow-hidden` olduğu için
              sınır satırının üstüne taşamıyordu; kenar kesirli piksele denk
              geldiğinden o tek satır yarı terrakota kalıyordu
              (y=19 rgb(27,28,31) · y=20 rgb(44,28,24) · y=21 rgb(28,27,30)).
              Dışarıdan `shadow-[0_-1px_0]` da denendi: yalnız BİR ÜSTTEKİ
              satırı boyadığı için 25 → 21, yani işe yaramadı.
          Şimdi bölümün doğrudan çocuğu ve 1px YUKARIDAN başlıyor; bölüm
          `overflow-hidden` olmadığı için kırpılmıyor, sticky kutudan sonra
          geldiği için onun üstüne boyanıyor.
          ⚠️ Hero'yu YIKAMAZ: altında bölümün kendi opak zemini var, saydamlaştığı
             yerde hero değil o zemin çıkıyor. Eski maske bölümün KENDİSİNİ
             saydamlaştırdığı için terrakota CTA'nın üstüne yıkanıyordu. */}
      <motion.div
        style={{ backgroundImage: kenarGecis, opacity: kenarOpacity }}
        className="pointer-events-none absolute inset-x-0 -top-px h-[161px]"
        aria-hidden
      />
    </section>
  );
}

function Kelime({
  metin,
  i,
  p,
  reduce,
}: {
  metin: string;
  i: number;
  p: MotionValue<number>;
  reduce: boolean;
}) {
  const aralik = KELIME_ARALIK[i];
  const opacity = useTransform(p, aralik, ACIL, { ease: YUMUSAK });
  const y = useTransform(p, aralik, ["0.42em", "0em", "0em"], { ease: YUMUSAK });
  /* Kelime kendi vuruşunda İNİYOR. Eskiden yalnız t3→t1 renk değişimiydi;
     sahne yapısı kurulunca renk tek başına "bir şey oldu" hissi vermiyordu. */
  return (
    <motion.span className="block will-change-transform" style={reduce ? { opacity } : { opacity, y }}>
      {metin}
    </motion.span>
  );
}
