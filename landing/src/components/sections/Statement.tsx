"use client";

import { useRef } from "react";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
  animate,
  cubicBezier,
  motion,
  useMotionValue,
  useMotionValueEvent,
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
 * ⚠️⚠️ METİN 08-07'DE TAMAMEN DEĞİŞTİ, ESKİSİNE DÖNME. Eski hâli:
 *    üst etiket "ÖLÇMEKLE KALMIYORUZ", başlık "Ölç. Düzelt. Doğrula.",
 *    paragraf ise SSS'teki dürüstlük taahhüdünün birebir aynısıydı ("tüm
 *    skorlar gerçek motor yanıtlarına dayanır, doğrulanmamış hiçbir şeyi
 *    sonuç diye göstermeyiz"). Kullanıcı üçünü birden değiştirdi: bölüm artık
 *    ürünün DÖNGÜSÜNÜ değil, PAZARIN DURUMUNU ve vaadi söylüyor.
 *    ⚠️ Üst etiket KALDIRILDI, geri ekleme; `V.etiket` vuruşu ve `etiketOpacity`
 *       ile birlikte silindi, vuruş tablosu ona göre öne çekildi.
 *    ⚠️ BAŞLIK ARTIK İKİ SATIR, üç değil. `SATIRLAR` dizisinin uzunluğu vuruş
 *       tablosunu besliyor; satır ekler/çıkarırsan tablo kendini ayarlar ama
 *       `ayrac`/`paragraf` vuruşlarını elle kontrol et, yoksa üst üste biner.
 *    ⚠️⚠️ PARAGRAFTAKİ "100 milyondan fazla" RAKAMI KAYNAKSIZ ve kullanıcının
 *       kendi cümlesi. Bu sayfanın geri kalanı "kaynağı olmayan sayı
 *       yayımlamayız" diyor (vaka sayfasında her metriğin `kaynak` alanı
 *       ZORUNLU). Rakam değişecekse ya da bir denetimde sorulursa: bu bilinçli
 *       bir pazarlama cümlesi, ölçüm iddiası değil. Kaynak eklenirse buraya da
 *       yaz.
 *
 * ⚠️ REDUCE-MOTION: scrub YAŞAR (07-12 kuralı) — zemin geçişi, doku ve ayraç
 *    çalışmaya devam eder. Kapanan tek şey blur ve y kaymaları.
 */

/* ⚠️ İKİ SATIR: tek satırda 44 karakter, `clamp(2.6rem,7.4vw,5.6rem)` puntoda
   geniş ekranda kaba sarıyor ve satır sonu rastgele yere düşüyor. Virgülden
   bölmek hem ölçüyü hem cümlenin nefesini koruyor. */
const SATIRLAR = ["Varlığınızı ölçeklendirin,", "iş yükünüzü değil."];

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
/* ⚠️ VURUŞLAR ÖNE ÇEKİLDİ (eskiden 0,18 + i·0,12). Üst etiket kalkınca ilk
   vuruşun beklemesi için sebep kalmadı; 0,18'de bırakılsaydı sahne yapıştıktan
   sonra ~340px boyunca boş terrakota duruyordu. Satır sayısı `SATIRLAR`dan
   geliyor, elle 3 yazma. */
const KELIME_ARALIK: [number, number, number][] = SATIRLAR.map((_, i) => [
  0.1 + i * 0.14,
  0.26 + i * 0.14,
  TUT,
]);

const V = {
  /* ⚠️ 0,1'den 0,24'e GENİŞLETİLDİ. Renk yolculuğunun TAMAMI artık burada
     geçiyor (tırmanışta bölüm sayfa zemininden ayrışmıyor, sebebi `zemin`
     tanımında yazılı). 0,1'de kalsaydı ~198px'e sıkışırdı — eski notun
     "renk bir anda patlıyor" dediği hâl. 0,24 ≈ 475px, yumuşak açılıyor. */
  girisYikama: [0, 0.24] as [number, number],
  /* ⚠️ `etiket` VURUŞU SİLİNDİ (üst etiket kaldırıldı). Ayraç ve paragraf da
     öne çekildi: başlık iki satırda 0,40'ta bitiyor, eski 0,56 başlangıcı
     arada ölü bir boşluk bırakıyordu. */
  ayrac: [0.44, 0.54, TUT] as [number, number, number],
  paragraf: [0.52, 0.68, TUT] as [number, number, number],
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

  /* ⚠️ TIRMANIŞTA ZEMİN SAYFA ZEMİNİNİN TAM RENGİ — ISINMIYOR, BİLEREK.
     Bu, iki ayrı kullanıcı şikâyetinin ortak çözümü; ikisini de geri getirme:

     1) Zemin tırmanışta ısınırken (#1b1b1e → #7d3116), üst kenar ekranın
        tepesine yaklaştığında — yani kenarın EN GÖRÜNÜR olduğu anda — renk
        çoktan ısınmış oluyordu; üstteki hero ise hâlâ soğuk sayfa zemini.
        Ölçüldü (kaydırma 780, kenar y=20): üstü rgb(26,27,31), altı
        rgb(91,35,16), geçiş TEK PİKSEL. Sert çizgi.
     2) Bunu kapatmak için üste 161px'lik bir renk eşleyici gradyan konmuştu.
        Çizgiyi öldürdü (sıçrama 110 → 3,5) ama BU SEFER terrakotanın tepesine
        koyu gri bir bant bıraktı — kullanıcı onu da istemedi. Ölçüldü:
        y=20 rgb(27,27,30) → y=185 rgb(95,35,16), yani bandın tamamı o katman.

     Şimdiki kural: üst kenar ekrandayken bölüm sayfa zeminiyle AYNI renk, o
     yüzden kenar diye bir şey yok — kaplama katmanına da gerek kalmadı.
     Terrakota ancak bölüm ekranı TAMAMEN kapladıktan sonra, tüm yüzeyde
     birden açılıyor; band oluşamaz çünkü ayrışacak bir kenar kalmıyor.
     ⚠️ "Tırmanışta hiçbir şey olmuyor" diye ara ton EKLEME — tırmanışta hero
        geri çekiliyor (ölçek + opaklık), olan şey o. Ara ton eklersen 1. madde
        birebir geri gelir. */
  /* ⚠️⚠️ ZEMİN RENGİ HAM SÜRÜCÜDEN (`pHam`/`cikisHam`), YAYDAN DEĞİL.
     Yay hareketin "pahalı" hissini veriyor ama RENK ondan beslenmemeli:
     hızlı yukarı kaydırmada konum anında 0'a oturuyor, yay birkaç kare
     geriden geliyor ve bölüm ekrandan çıktığı hâlde terrakota asılı kalıyor —
     hero'nun dibi bir an turuncu yanıp sönüyor. Kullanıcı bunu
     "hızlıca yukarı çıkınca heronun alt kısmı o renk oluyor sonra gidiyor"
     diye bildirdi; ÖLÇÜLDÜ: kaydırma 0'a ulaştıktan SONRA iki kare daha
     terrakota (%26 → %5 → %0). Aynı ders HeroSahne'de de yazılı: konumla
     eşleşmesi gereken şey (maske, zemin rengi) hama bağlanır, yalnız
     HAREKET yaya bağlanır.
     ⚠️ Sürücü kimliği mount'tan SONRA değişmiyor — dosyanın başındaki
        "`reduce ? ham : yay` takası bağı koparıyor" uyarısı bu değişikliği
        kapsamıyor; burada baştan sona aynı iki MotionValue kullanılıyor. */
  const zemin = useTransform([pHam, cikisHam], ([pp, c]: number[]) =>
    c > EPS
      ? karistir("#bf4d24", "#1b1b1e", c / 0.85)
      : pp < V.girisYikama[1]
        ? karistir("#1b1b1e", "#bf4d24", pp / V.girisYikama[1])
        : "#bf4d24",
  );

  /* ⚠️ DOKU TIRMANIŞTA GÖRÜNMÜYOR (eskiden 0 → 0,3 ile beliriyordu).
     Sebep zeminle aynı: doku katmanı `overflow-hidden` kutunun içinde, yani
     bölümün üst kenarında DÜZ BİR ÇİZGİYLE kesiliyor. Zemini sayfa rengine
     eşitleyip kenarı görünmez yaptıktan sonra tek başına doku o kenarı geri
     getiriyordu — multiply olduğu için kesik tarafı belirgin şekilde koyu.
     Artık renk açılışıyla birlikte, ekran tamamen kaplandıktan SONRA geliyor.
     ⚠️ dokuPin 0,3'ten değil 0'DAN başlamak zorunda: tırmanışta 0 olduğu için
        0,3'ten başlasaydı pin'in ilk karesinde sıçrardı. */
  const dokuYukselis = useTransform(yukselis, [0, 1], [0, 0]);
  const dokuPin = useTransform(p, V.girisYikama, [0, 0.6]);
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

  /* çıkış: içerik bulanıklaşıp küçülerek çekilir, altındaki PanelSonuc biner */
  const cikisOpacity = useTransform(cikis, [0.02, 0.6], [1, 0]);
  const cikisScale = useTransform(cikis, [0.02, 0.6], [1, 0.94]);
  const blurPx = useTransform(cikis, [0.02, 0.6], [0, 10]);
  const filter = useTransform(blurPx, (v) => `blur(${v}px)`);

  /* ——— SAYAÇ TETİĞİ ———
     ⚠️⚠️ BU SCRUB DEĞİL, KENDİ KENDİNE AKAN ANİMASYON. Dosyanın geri kalanı
        kaydırmaya bağlı; sayaç bir eşiği geçince başlayıp kendi süresinde
        bitiyor. Kaydırmaya bağlansaydı yukarı aşağı gidip gelirken sürekli
        yeniden sayardı.
     ⚠️ Bayrak TEK YÖNLÜ: bir kez true olduktan sonra false'a dönmüyor.
     ⚠️ EŞİK `V`ye BAĞLI, sabit sayı DEĞİL — paragraf vuruşunu oynatırsan
        kendiliğinden kayıyor. `V.paragraf` [0,52 → 0,68], eşik ortası.
     ⚠️ REDUCE-MOTION'DA YOK: sayaç doğrudan 100 yazıyor.
     ⚠️ 08-08: BURADA BİR DE "gökkuşağı geçişi" VARDI (başlığın üstünden bir
        kez renk bandı süzülüyordu) — kullanıcı isteğiyle KALDIRILDI. Geri
        istenirse `globals.css`teki `.gokkusagi-gecis` de silindi, ikisi
        birlikte yazılmalı; oradaki `background-position` tuzağı için
        CONTEXT.md'nin 08-08 kaydına bak. */
  const SAYAC_ESIK = (V.paragraf[0] + V.paragraf[1]) / 2;
  const [sayacBasla, setSayacBasla] = useState(false);
  const esikKontrol = (v: number) => {
    if (!reduce && v > SAYAC_ESIK) setSayacBasla(true);
  };
  useMotionValueEvent(p, "change", esikKontrol);
  /* ⚠️ Sayfa doğrudan bu bölümün ortasına açılırsa (çapa, yenileme, geri
     tuşu) `change` HİÇ tetiklenmeyebiliyor; ilk karede mevcut değeri de oku.
     Bu satır olmadan sayaç o senaryoda sessizce hiç oynamıyor. */
  useEffect(() => {
    if (!reduce) esikKontrol(p.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, reduce]);

  const ayracScale = useTransform(p, V.ayrac, ACIL, { ease: YUMUSAK });
  const paraOpacity = useTransform(p, V.paragraf, ACIL, { ease: YUMUSAK });
  const paraY = useTransform(p, V.paragraf, [24, 0, 0], { ease: YUMUSAK });

  return (
    <section
      ref={kap}
      id="dongu"
      data-bolum="dongu"
      className="relative h-[320vh]"
      aria-label="Okami'nin çalışma döngüsü"
    >
      <motion.div
        style={{ backgroundColor: zemin }}
        /* ⚠️ PANELİN ÜST KENARINA HİÇBİR ŞEY EKLEME — ne gölge, ne çizgi, ne
           renk geçişi. Bu bölgede DÖRT deneme yapıldı, dördü de kullanıcı
           tarafından reddedildi; sırayla:
             1) zemin tırmanışta ısınıyordu   → sert renk çizgisi
             2) 161px renk eşleyici gradyan   → terrakotanın tepesinde gri bant
             3) 1px gölge / kenar kaplaması   → sınır satırı yarı terrakota
             4) yukarı doğru yumuşak gölge    → koyu şerit ("gölge olmasın")
           İstenen: kenar TAMAMEN görünmez. Bunu sağlayan tek şey, panelin
           tırmanış boyunca sayfa zeminiyle AYNI renk olması — `zemin` notuna
           bak. Kenarı "okunur kılmak" iyi bir fikir gibi görünüyor; değil. */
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
            {/* ⚠️ Üst etiket ("ÖLÇMEKLE KALMIYORUZ") kaldırıldı; başlıktaki
                `mt-8` de onunla birlikte gitti, yoksa sahnenin tepesinde
                sebepsiz boşluk kalıyor. */}
            <h2 className="font-display text-[clamp(2.6rem,7.4vw,5.6rem)] leading-[1.02] tracking-[-0.035em] text-white">
              {SATIRLAR.map((w, i) => (
                <Kelime key={w} metin={w} i={i} p={p} reduce={!!reduce} />
              ))}
            </h2>

            <motion.span
              style={{ scaleX: ayracScale }}
              className="mx-auto mt-10 block h-px w-32 origin-center bg-white/45"
              aria-hidden
            />

            {/* ⚠️ `motion.p` DEĞİL `motion.div`: metin iki paragraf, `<p>`
                içine `<p>` konamaz. Kullanıcının cümlesi de iki blok hâlinde
                geldi, tek paragrafa sıkıştırmak vurguyu düşürüyor. */}
            <motion.div
              style={reduce ? { opacity: paraOpacity } : { opacity: paraOpacity, y: paraY }}
              className="mx-auto mt-8 flex max-w-[42rem] flex-col gap-3 text-lead leading-relaxed text-balance text-white"
            >
              <p>
                Her gün <Sayac hedef={100} basla={sayacBasla} reduce={!!reduce} /> milyondan fazla
                insan yapay zeka ile arama yapıyor. Tavsiye edilmeyen markalar geride kalıyor.
              </p>
              <p>Okami, sizin markanızın onlardan biri olmamasını sağlıyor.</p>
            </motion.div>
          </div>
        </motion.div>
      </motion.div>

    </section>
  );
}

/* ——— 0'DAN 100'E SAYAN RAKAM ———
   Kullanıcı isteği (08-08): paragraftaki "100" yerinde dursun ama görünürken
   0'dan 100'e çıksın.

   ⚠️⚠️ SABİT GENİŞLİK ŞART. Bunlar olmadan metin sayarken SAĞA KAYIYOR: "0"
      bir karakter, "100" üç karakter ve arkasındaki "milyondan fazla insan…"
      her basamak değişiminde yeniden diziliyor.

   ⚠️⚠️ AMA GENİŞLİĞİ `ch` İLE VERME — İLK SÜRÜM `w-[3ch]` İDİ VE BOZUKTU.
      `1ch` CSS'te "0" glifinin ilerleme genişliği, ama bu fontta ölçüldü:
      `3ch` = 25px iken "100" gerçekte **31,2px** çiziyor. Rakam kutuyu 6,2px
      TAŞIYORDU; `inline-block` taşmayı kırpmadığı için "100" arkasındaki
      "milyondan" kelimesine 2,7px kala yapışıyordu — kullanıcı "birleşmiş
      gibi" diye bunu gösterdi. `w-[3.5ch]` gibi bir yamayla düzeltme, aynı
      tahmin hatası başka fontta/punto'da geri gelir.

   ⚠️⚠️ ÇÖZÜM: GÖRÜNMEZ NİHAİ DEĞER KUTUYU ÖLÇÜYOR. Dıştaki `inline-block`
      `visibility:hidden` bir "100" kopyasıyla kendini boyutlandırıyor, sayan
      rakam onun ÜSTÜNE `absolute` biniyor. Genişlik artık tanım gereği tam
      doğru (sihirli sayı yok), taban çizgisi de görünmez kopyadan geliyor.
      Görünmez kopya `aria-hidden` atanın içinde, ekran okuyucuya zaten
      gitmiyor.

   ⚠️ `mr-[0.2em]` KULLANICI İSTEĞİ ("birleşmiş gibi, biraz boşluk yap").
      Kutu doğru boyutlandıktan sonra bile "100" ile "milyondan" arasında
      yalnız normal kelime boşluğu kalıyordu — ölçüldü: **2,7px**, bu punto
      için gözle "yapışık" okunuyor. 0,2em ≈ 3,6px ekleyip araya ~6,3px
      koyuyor. `em` bilerek: punto değişirse boşluk da ölçekleniyor.

   ⚠️⚠️ EKRAN OKUYUCUYA ARA DEĞERLER GİTMESİN. Animasyonlu rakam `aria-hidden`,
      yanındaki `sr-only` kopya sabit "100" diyor. Bu ayrım olmadan ekran
      okuyucu saniyede onlarca kez değişen bir sayı okumaya çalışır.

   ⚠️ `animate()` DÖNÜŞÜ TEMİZLENİYOR: bölüm DOM'dan çıkarsa çalışan animasyon
      kapanmış bir bileşene `setState` yapmasın.

   ⚠️ Rakam KAYNAKSIZ — bu dosyanın en üstündeki nota bak. Animasyon eklemek
      onu doğrulamış olmuyor; kaynak bulunana kadar iddia olduğu gibi duruyor. */
function Sayac({ hedef, basla, reduce }: { hedef: number; basla: boolean; reduce: boolean }) {
  const mv = useMotionValue(0);
  /* ⚠️⚠️ BAŞLANGIÇ DEĞERİ `reduce`'a BAĞLANAMAZ (bkz. `Pricing.tsx`): `reduce`
     sunucuda HER ZAMAN false, reduce açık istemcide true → sunucu "0" basarken
     istemci ilk render'da "100" basıyor ve React 19 hydration metin uyuşmazlığı
     veriyor. İki tarafta da 0'dan başla; reduce'ta değeri aşağıdaki effect
     ata — effect yalnız istemcide çalışır. */
  const [n, setN] = useState(0);

  useEffect(() => {
    if (reduce) {
      setN(hedef);
      return;
    }
    if (!basla) return;
    const kontrol = animate(mv, hedef, { duration: 1.4, ease: [0.22, 0.61, 0.36, 1] });
    const birak = mv.on("change", (v) => setN(Math.round(v)));
    return () => {
      kontrol.stop();
      birak();
    };
  }, [basla, hedef, mv, reduce]);

  return (
    <>
      <span aria-hidden className="relative mr-[0.2em] inline-block tabular-nums">
        {/* kutuyu ölçen görünmez nihai değer — gerekçe yukarıda */}
        <span className="invisible">{hedef}</span>
        <span className="absolute top-0 left-0">{n}</span>
      </span>
      <span className="sr-only">{hedef}</span>
    </>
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
