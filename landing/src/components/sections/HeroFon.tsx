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
 * ⚠️ DÖNGÜ TEK YÖNLÜ ve kusursuz. Model kusursuz döngü üretmiyor; klip
 *    yerelde ÇAPRAZ GEÇİŞLE kapatıldı: ana klip 0,9sn'den başlıyor, baştaki
 *    0,9sn alfa ile sona eritiliyor — böylece iki uç da AYNI kareye denk
 *    geliyor. Ölçüldü: ilk↔son kare farkı 1,01/255, süre 4,125sn.
 *    ⚠️ ÖNCE İLERİ+GERİ (ping-pong) yapılmıştı; kusursuzdu ama hareket
 *       gözle görülür şekilde geri sarıyordu, kullanıcı "sağ sonra sol
 *       etmesin" dedi. Ping-pong'a geri dönme.
 *    ⚠️ Reçete ilk denemede yanlış kurulmuştu: kuyruğa eklenen kopya
 *       source[0,9]'da bitiyordu, source[0]'da değil — fark 11,27/255 çıktı.
 *       Ana klibin 0,9'dan BAŞLAMASI şart.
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
 *      4K seti   170KB webm / 586KB mp4
 *      1600 seti  37KB webm / 141KB mp4
 *    (blur gömülü olduğu için bunlar bulanıklık ÖNCESİNİN dörtte biri)
 *
 * ⚠️ REDUCE-MOTION'DA HİÇ OYNAMAZ. Bu otonom bir döngü — kullanıcı kaydırmasa
 *    da döner. 07-12 kuralı: otonom döngüler reduce'ta oynamaz. O yolda
 *    durağan kare gösteriliyor, hiçbir bilgi kaybolmuyor.
 *
 * ⚠️ BLUR VİDEOYA GÖMÜLÜ (ffmpeg gblur sigma=8), CSS filter DEĞİL.
 *    Tam ekran video üstünde CSS blur her karede yeniden hesaplanıyor ve orta
 *    seviye cihazlarda kare düşürüyor. Gömülü blur bedava; üstelik bulanık
 *    görüntü çok daha iyi sıkışıyor — 4K webm 633KB'dan 170KB'a düştü.
 * ⚠️ Poster de AYNI bulanıklıkta olmalı (video ilk karesinden üretildi),
 *    yoksa video yüklenirken keskinden bulanığa bir sıçrama görünüyor.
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
