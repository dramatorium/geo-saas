"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";

/**
 * HERO FONU — KAYDIRMAYA BAĞLI SÜRÜKLENEN video. OTOMATİK OYNAMAZ.
 *
 * Kullanıcı isteği: "4k video scrolly animation olacak otomatik değil."
 * Video hiç `play()` edilmiyor; `currentTime` doğrudan kaydırmadan sürülüyor.
 * Kaydırmayı durdurursan görüntü durur, geri kaydırırsan geri sarar.
 *
 * Görsel Higgsfield'da üretildi: minyatür diorama karesi (nano_banana_2, 2k),
 * sonra o kareden yavaş kamera hareketi (kling3_0_turbo, 5sn), sonra
 * Topaz (topaz_video) ile 2160p'ye AI upscale.
 * ⚠️ Bu sahne hero'ya bilerek geri getirildi. Daha önce "sahne/obje olmasın"
 *    kararı vardı; kullanıcı Prisma referansıyla iki kez açıkça istedi.
 *
 * ⚠️ TÜM KARELER ANAHTAR KARE (ffmpeg -g 1 -keyint_min 1 -sc_threshold 0).
 *    Normal kodlamada anahtar kareler arası ~2sn olur ve `currentTime`
 *    atandığında tarayıcı en yakın anahtar kareye gider — kaydırırken görüntü
 *    kilitlenip sıçrar. Tüm-kare kodlama bunu çözüyor ama DOSYAYI BÜYÜTÜYOR;
 *    bedeli bilinçli. Kare hızı 10fps: sürükleme bir ekran boyu ~800px'de
 *    50 kare demek, yani ~16px'te bir kare — göz bunu sürekli görüyor.
 *      4K 3840px · 10fps · crf30 → 4,15MB
 *      1920px    · 10fps · crf25 → 2,40MB
 *
 * ⚠️ 4K ARTIK GERÇEK, AMA KAYNAK DEĞİL — TÜRETİLMİŞ. Model 1284×716 verdi;
 *    ilk denemede lanczos ile büyütmüştüm ve kullanıcı "4k değil, keskin
 *    gözükmüyor" dedi — haklıydı, lanczos detay uydurmaz. Şimdiki dosya
 *    Topaz AI upscale'inden geliyor. ÖLÇÜLDÜ (aynı kare, 900×600 kırpma,
 *    komşu-piksel kenar farkı): lanczos 1,87 → Topaz 2,42.
 *    Yeniden üretirsen ölç; kaynağı lanczos'a geri düşürme.
 *
 * ⚠️ CRF'İ YUKARI ÇEKME. crf36'da dosya 2,7MB'a iniyor ama Topaz'ın kazandırdığı
 *    yosun lifi / kaya yüzeyi detayı tam da orada eriyor — yani küçültme bu
 *    işin bütün amacını siliyor. Bedeli ödemeye değer bulundu.
 *
 * ⚠️ MOBİLDE VİDEO YOK, durağan kare var. İki sebep: 1,5MB'lık bir fon
 *    telefonda pahalı, ve iOS Safari duraklatılmış videoda `currentTime`
 *    atamasını takılarak işliyor — sürükleme orada akıcı değil.
 *
 * ⚠️ REDUCE-MOTION'DA DA VİDEO YOK. Kaydırmaya bağlı hareket 07-12 kuralına
 *    göre yaşar, ama burada mesele hareket değil: hiç oynatılmayacak 1,5-2,7MB
 *    indirmenin anlamı yok. Durağan kare aynı görüntüyü veriyor.
 *
 * ⚠️ preload="auto" ŞART. `metadata` ile bırakılırsa ilk kaydırmada video
 *    henüz tamponda olmadığı için kareler gelmiyor, sahne donuk duruyor.
 */

const GENIS_ESIK = 900; // altında video yok
const YUKSEK_ESIK = 2200; // css px × dpr — üstünde 4K

type Katman = null | "yok" | "1920" | "4k";

export function HeroFon() {
  const reduce = useReducedMotion();
  const [katman, setKatman] = useState<Katman>(null);
  const video = useRef<HTMLVideoElement>(null);
  const ekranY = useRef(800);
  const { scrollY } = useScroll();

  useEffect(() => {
    const olc = () => {
      ekranY.current = window.innerHeight;
      const g = window.innerWidth;
      const dpr = window.devicePixelRatio || 1;
      setKatman(g < GENIS_ESIK ? "yok" : g * dpr >= YUKSEK_ESIK ? "4k" : "1920");
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* Sürükleme: hero bir ekran boyunca çekilirken video baştan sona gidiyor.
     ⚠️ Aralık HeroSahne'deki çekilme aralığıyla AYNI (0 → ekran yüksekliği).
        Birini değiştirirsen diğerini de değiştir, yoksa video hero yerinde
        dururken bitiyor ya da hero gittikten sonra oynamaya devam ediyor. */
  useMotionValueEvent(scrollY, "change", (y) => {
    const v = video.current;
    if (!v || !v.duration || Number.isNaN(v.duration)) return;
    const o = Math.min(1, Math.max(0, y / ekranY.current));
    v.currentTime = o * v.duration;
  });

  if (reduce || katman === null || katman === "yok") {
    return (
      <Image
        src="/img/hero-sahne.webp"
        alt=""
        fill
        sizes="100vw"
        priority
        className="object-cover object-center opacity-70"
      />
    );
  }

  return (
    <video
      ref={video}
      muted
      playsInline
      preload="auto"
      poster="/img/hero-sahne.webp"
      aria-hidden
      className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
    >
      <source src={katman === "4k" ? "/vid/sahne-4k.mp4" : "/vid/sahne.mp4"} type="video/mp4" />
    </video>
  );
}
