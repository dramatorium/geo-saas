"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  motion,
  motionValue,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import { spring, useYuklemedeGorunur } from "@/lib/motion";
import type { Kanit } from "@/app/basari-hikayeleri/vakalar";

/* ——— KANIT DESTESİ (yapışkan kartlar + hareket) ———
   Kullanıcı isteği (08-07): "görsellere animasyon ekle". Deste mekaniğinin
   kendisi (üst üste binen `sticky` kartlar) zaten vardı; buraya iki hareket
   katmanı eklendi:
     1) GİRİŞ — kart ilk kez görünürken opaklık + hafif yükselme.
     2) ÖRTÜLME — üstüne bir sonraki kart binerken küçülüp KARARIYOR, yani
        gerçekten "altta kalmış" gibi duruyor. Statik hâlde kartlar aynı
        parlaklıkta üst üste yığılıyordu ve deste düz bir liste gibi okunuyordu.

   ⚠️⚠️ TRANSFORM `figure`İN İÇİNDE, ÜSTÜNDE DEĞİL — VE ÖYLE KALMALI.
      `position:sticky`, transform'lu bir ATANIN içinde çalışmaz. Kartları bir
      `motion.div`e sarıp animasyon verseydin deste sessizce ölür, kartlar
      sıradan bir listeye dönerdi (hata mesajı yok, sadece efekt kaybolur).
      Bu yüzden `figure` düz bir element; `motion.div`ler onun ÇOCUĞU.
      Aynı sebeple bu bileşeni transform veya `overflow` taşıyan bir kaba alma.

   ⚠️ REDUCE-MOTION'DA HER İKİ KATMAN DA KAPALI, kartlar tam ölçek/parlaklıkta
      basılıyor. Yapışkanlık AÇIK KALIYOR — o bir kaydırma davranışı, animasyon
      değil; kapatmak sayfayı bozar, rahatsızlık üretmez.

   ⚠️ Görseller yapay zekâ ile BÜYÜTÜLMEDİ ve büyütülmeyecek: kartların
      üstünde "ekran görüntüsü rötuşsuz" iddiası var. Kanıt görseli yeniden
      üretilmez. */

/** Örtülen kartın ineceği ölçek ve parlaklık. Daha aşağısı desteyi "yamuk"
    gösteriyor, daha yukarısı efekti görünmez kılıyor. */
const ORT_OLCEK = 0.94;
const ORT_PARLAK = 0.62;

export function KanitDestesi({ kanit }: { kanit: Kanit[] }) {
  const reduce = useReducedMotion();
  const figurler = useRef<(HTMLElement | null)[]>([]);
  const { scrollY } = useScroll();

  /* Kart başına bir "ne kadar örtüldüm" değeri (0..1). Hook'lar döngüde
     çağrılamayacağı için değerler burada bir kez üretiliyor, `Kart` yalnız
     kendisininkini okuyor. */
  const [ortuler] = useState(() => kanit.map(() => motionValue(0)));

  /* ⚠️⚠️ ÖRTÜLME KARTLARIN KENDİ GEOMETRİSİNDEN, GLOBAL KAYDIRMA
     İLERLEMESİNDEN DEĞİL. Önce `useScroll({target: kap})` + kart başına
     `[i/n, (i+1)/n]` penceresi denendi ve YANLIŞ ÇALIŞTI: kanıt görselleri
     tembel yükleniyor, yüklendikçe kabın boyu büyüyor ve aynı kaydırma
     konumunda ilerleme GERİ DÜŞÜYOR. Ölçüm: örtülen kart kararıp sonra
     yeniden açılıyordu (parlaklık 0,63 → 0,72 → 0,80 → 0,97), yani en alttaki
     kart en üsttekinden parlak görünüyordu.

     Buradaki formül iki komşu kartın canlı `top` farkını okuyor: bir sonraki
     kartın üst kenarı benim üst kenarıma yaklaştıkça örtülmem 1'e gidiyor.
     Ölçü kaynağı sayfanın kendisi olduğu için görsel yüklenmesi, punto
     değişikliği ya da yeniden boyutlandırma bunu bozamaz — kendini düzeltir.

     ⚠️ Kare başına 2n adet `getBoundingClientRect` okunuyor (6 kart → 12).
        Hepsi TEK geçişte ve yalnız okuma; araya yazma girmediği için layout
        thrash yok. Kart sayısı ciddi artarsa burayı yeniden ölç. */
  const hesapla = useCallback(() => {
    const fs = figurler.current;
    for (let i = 0; i < ortuler.length; i++) {
      const ben = fs[i];
      const sonraki = fs[i + 1];
      if (!ben || !sonraki) {
        ortuler[i].set(0); // son kartın üstüne binen yok
        continue;
      }
      const a = ben.getBoundingClientRect();
      const b = sonraki.getBoundingClientRect();
      const oran = (b.top - a.top) / Math.max(1, a.height);
      ortuler[i].set(Math.min(1, Math.max(0, 1 - oran)));
    }
  }, [ortuler]);

  useMotionValueEvent(scrollY, "change", hesapla);

  useEffect(() => {
    if (reduce) return;
    hesapla();
    window.addEventListener("resize", hesapla, { passive: true });
    return () => window.removeEventListener("resize", hesapla);
  }, [hesapla, reduce]);

  return (
    /* ⚠️ SON KART İÇİN ALT BOŞLUK (`pb`): olmadan son kart yapışacak yol
       bulamıyor ve efekt son kartta bitmiş gibi duruyor. */
    <div className="mt-8 pb-[40svh]">
      {kanit.map((k, i) => (
        <Kart
          key={k.src}
          k={k}
          i={i}
          ortu={ortuler[i]}
          kaydet={(el) => {
            figurler.current[i] = el;
          }}
        />
      ))}
    </div>
  );
}

function Kart({
  k,
  i,
  ortu,
  kaydet,
}: {
  k: Kanit;
  i: number;
  ortu: MotionValue<number>;
  kaydet: (el: HTMLElement | null) => void;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const gorundu = useInView(ref, { once: true, amount: 0.15 });
  /* ⚠️ EMNİYET SUBABI — `once:true` kullanan her yerde zorunlu. Sayfa ortadan
     yenilenince ekranda duran kart kalıcı olarak gizli kalıyordu; gerekçe ve
     ölçümler lib/motion.ts'te. */
  const yuklemedeGorunur = useYuklemedeGorunur(ref);
  const acik = gorundu || yuklemedeGorunur;

  const olcek = useTransform(ortu, [0, 1], [1, ORT_OLCEK]);
  /* ⚠️⚠️ KARARMA `opacity` İLE DEĞİL `brightness` İLE — iki ayrı sebepten,
     ikisi de ölçüldü, geri çevirme:
       1) TASARIM: deste OPAK kartlardan oluşuyor. Örtülen kartı şeffaflaştırmak
          altındaki kartı sızdırır ve yığın camdan bir yığına döner; oysa
          istenen "gölgede kalmış kâğıt". Karartmak doğru karşılığı.
       2) TEKNİK: `opacity` BURADA ÇALIŞMIYOR. Dıştaki giriş animasyonu
          (`animate={{opacity:1}}`) alt öğenin opaklığını da sürüyor ve bu
          motion-value'yu eziyor. Ölçüm: satır içi stil `opacity:1` yazarken
          hesaplanan değer örtülmeyle ters yönde salınıyordu. `scale` ve
          `filter` aynı öğede sorunsuz; çakışan tek özellik opaklık. */
  const parlaklik = useTransform(
    ortu,
    [0, 1],
    ["brightness(1)", `brightness(${ORT_PARLAK})`],
  );

  return (
    /* ⚠️ `figure` DÜZ ELEMENT — transform verme, `sticky` ona bağlı.
       ⚠️ `top` sırayla 14px artıyor: binen kartların üst kenarı görünsün diye.
          Artışı büyütürsen son kart ekranın ortasına düşer, küçültürsen deste
          hissi kaybolur. Örtülme hesabı da bu farkı okuyor.
       ⚠️ ZEMİN OPAK OLMALI (`bg-bg`): saydam olsaydı alttaki kart görünür
          kalır, deste etkisi hiç oluşmazdı. */
    <figure
      ref={kaydet}
      className="bg-bg sticky pb-6"
      style={{ top: `calc(var(--nav-h) + 1.5rem + ${i * 14}px)` }}
    >
      <motion.div
        ref={ref}
        initial={reduce ? false : { opacity: 0, y: 28 }}
        animate={acik ? { opacity: 1, y: 0 } : undefined}
        transition={spring}
      >
        {/* ⚠️ `origin-top`: kart yukarı yapışık, merkezden küçülürse üst kenarı
            aşağı kaçıyor ve destenin kenar çizgileri düzensizleşiyor. */}
        <motion.div
          style={reduce ? undefined : { scale: olcek, filter: parlaklik }}
          className="origin-top"
        >
          <Image
            src={k.src}
            alt={k.alt}
            width={2400}
            height={1600}
            sizes="(max-width: 1024px) 100vw, 1140px"
            className="border-line-2 w-full rounded-[var(--radius-card)] border shadow-[0_18px_44px_rgba(0,0,0,.45)]"
          />
        </motion.div>
      </motion.div>
      <figcaption className="text-t3 mt-3 text-sm">{k.aciklama}</figcaption>
    </figure>
  );
}
