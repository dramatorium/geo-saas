"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useReducedMotion } from "motion/react";

/**
 * HERO FONU — 4K sonsuz döngü.
 *
 * Görüntü Higgsfield'da üretildi: önce durağan kare (nano_banana_2), sonra o
 * kareden hareket (kling3_0_turbo, 5sn, 7,5 kredi).
 *
 * ⚠️ DÖNGÜ GERÇEKTEN SONSUZ, "yaklaşık" değil. Model kusursuz döngü üretmiyor;
 *    klip yerelde İLERİ + GERİ birleştirildi (ffmpeg reverse + concat), yani
 *    son kare ilk karenin aynısı. Ölçüldü: ilk↔son kare ortalama farkı
 *    0,52/255. Klibi değiştirirsen bu işlemi TEKRARLA, yoksa her 10 saniyede
 *    görünür bir zıplama olur.
 *
 * ⚠️ 4K BİR BÜYÜTMEDİR, yerel çözünürlük değil. Model 1284×716 verdi; 3840'a
 *    lanczos ile çıkarıldı. Yumuşak sisli görüntüde fark edilmiyor ama
 *    "4K native" diye anlatma. Yerel 4K isteniyorsa daha büyük çıktı veren bir
 *    modelle yeniden üretmek gerekir.
 *
 * ⚠️ ÇÖZÜNÜRLÜK JS'TE SEÇİLİYOR, <source media> ile DEĞİL. `media` niteliği
 *    <picture> özelliğidir; <video> içinde tarayıcı desteği güvenilmez ve
 *    telefonlar 4K dosyayı çekebiliyor. Burada ekran genişliği × piksel oranı
 *    ölçülüp tek bir kaynak seti veriliyor.
 *      4K seti   632KB webm / 1,77MB mp4
 *      1600 seti 120KB webm / 406KB mp4
 *
 * ⚠️ REDUCE-MOTION'DA HİÇ OYNAMAZ. Bu otonom bir döngü — kullanıcı kaydırmasa
 *    da döner. 07-12 kuralı: otonom döngüler reduce'ta oynamaz. O yolda
 *    durağan kare gösteriliyor, hiçbir bilgi kaybolmuyor.
 *
 * ⚠️ Poster durağan kare: video yüklenene kadar boşluk görünmesin diye.
 */

const YUKSEK_ESIK = 2200; // css px × dpr

export function HeroFon() {
  const reduce = useReducedMotion();
  const [dortK, setDortK] = useState<boolean | null>(null);

  useEffect(() => {
    const olc = () =>
      setDortK(window.innerWidth * (window.devicePixelRatio || 1) >= YUKSEK_ESIK);
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* reduce-motion ya da henüz ölçülmemişken durağan kare.
     Sunucu render'ı da bu dalı basıyor, yani hidrasyonda fark üretmiyor. */
  if (reduce || dortK === null) {
    return (
      <Image
        src="/img/hero-nefes.webp"
        alt=""
        fill
        sizes="100vw"
        priority
        className="object-cover object-center opacity-55"
      />
    );
  }

  const ek = dortK ? "-4k" : "";
  return (
    <video
      autoPlay
      muted
      loop
      playsInline
      poster="/img/hero-nefes.webp"
      aria-hidden
      className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
    >
      <source src={`/vid/nefes${ek}.webm`} type="video/webm" />
      <source src={`/vid/nefes${ek}.mp4`} type="video/mp4" />
    </video>
  );
}
