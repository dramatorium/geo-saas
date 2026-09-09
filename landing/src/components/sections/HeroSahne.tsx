"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useScroll, useTransform, useReducedMotion } from "motion/react";
import { useScrubSpring } from "@/lib/motion";
import { useSabitEkranY } from "@/lib/ekranYuksekligi";

/**
 * HERO SAHNESİ — sabitlenen hero + ÇEKİLME hareketi.
 *
 * Neden var: hero `sticky top-0` ile yerinde duruyor ve üstüne terrakota bölüm
 * biniyor. Ölçüldü — o geçiş boyunca (900px kaydırma) hero'da HİÇBİR ŞEY
 * olmuyordu: `opacity 1 / transform none / filter none`. Düz koyu bir
 * dikdörtgen hero'yu yutuyordu, sonra renk 198px'te bir anda patlıyordu.
 * Kullanıcı "daha smooth olsun" dedi; eksik olan, hero'nun GİDİYOR gibi
 * davranmasıydı.
 *
 * Çekilme: hafifçe küçülüp yukarı süzülüyor ve soluyor. Üstüne binen bölüm
 * böylece "kapak" değil, "önüne geçen katman" gibi okunuyor.
 *
 * ⚠️ BLUR YOK ve olmasın. Tam ekran `filter: blur()` kaydırma sırasında orta
 *    seviye cihazlarda kare düşürüyor; üstelik terrakota bölümün ÇIKIŞI zaten
 *    blur kullanıyor, ikisi arka arkaya gelince tekrar gibi duruyor.
 *    scale + opacity + y yalnız kompozit katmanda çalışıyor, bedavaya yakın.
 *
 * ⚠️ SÜRÜCÜ scrollY, bölümün kendi ref'i DEĞİL. Sebep: hero `sticky`, yani
 *    yapışıkken getBoundingClientRect'i sabit kalıyor ve useScroll'un
 *    hedef-tabanlı offset'leri (["start start","end start"]) hiçbir zaman 1'e
 *    ulaşmıyor. Ekran yüksekliğine göre ölçmek tek doğru yol.
 *
 * ⚠️ REDUCE-MOTION: scrub yaşar (07-12 kuralı) ama opaklık 0,45'e kadar
 *    düşmez — 0,72'de duruyor. Hero'nun içeriği o yolda hiçbir karede
 *    okunmaz hâle gelmiyor.
 */

export function HeroSahne({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  /* Aynı gerekçe Statement'takiyle bir: ham kaydırma sert takip ediyor.
     reduce-motion'da yay yok — yay, kaydırma bittikten sonra da süren bir
     harekettir. */
  const surucu = useScrubSpring(
    scrollY,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.01 }
      : { stiffness: 110, damping: 28, restDelta: 0.4 },
  );
  /* ⚠️⚠️ YÜKSEKLİK `useSabitEkranY`DEN, `window.innerHeight`ten DEĞİL
     (2026-09-09 hata düzeltmesi). iOS'ta adres çubuğu kaydırırken küçülüp
     büyüyor, her seferinde `resize` fırlıyor ve `innerHeight` değişiyor;
     aşağıdaki `bitis` aralığı ona bağlı olduğu için parmak durduğu hâlde
     ölçek/opaklık kayıyordu. Gerekçenin tamamı `lib/ekranYuksekligi.ts`te.
     ⚠️ Kap boyu AYNI dinleyicide kalmıyor artık; o `resize`ten bağımsız
        değişebiliyor (içerik yüklenmesi), o yüzden kendi ölçümü duruyor. */
  const vh = useSabitEkranY();
  const [kapBoy, setKapBoy] = useState(0);
  const kap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const olc = () => {
      if (kap.current) setKapBoy(kap.current.offsetHeight);
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* 800 yalnız ilk render'ın (vh henüz 0) yedeği; mount'tan sonra gerçek
     ekran yüksekliği geçiyor. scrollY 0'da her iki değerde de sonuç aynı
     olduğu için hidrasyonda fark üretmiyor. */
  const bitis = vh || 800;

  const scale = useTransform(surucu, [0, bitis], [1, 0.86]);
  const y = useTransform(surucu, [0, bitis], [0, -44]);
  const opacity = useTransform(surucu, [0, bitis], [1, reduce ? 0.72 : 0.45]);

  /* ⚠️ DİP ERİMESİ — hero, terrakota panelinin ÜST KENARININ tam üstünde sayfa
     zeminine eriyor. Panelin kenarına gölge/çizgi/gradyan eklemenin YERİNE
     bu var; Statement.tsx'teki nota bak, orada dört deneme de reddedildi.

     Mantık: kenar görünür oluyordu çünkü opak panel, hero'nun PARLAK
     içeriğini kesiyordu. Ölçüldü (1512px, gölgesiz): kaydırma 350'de üst
     rgb(63,64,66) → alt rgb(27,27,30), basamak 55,7. Kesecek parlak piksel
     kalmazsa çizgi de doğmaz. Maske hero'yu kenarın hemen üstünde zaten
     zemin rengine indiriyor, panel de zemin renginde — iki taraf eşit.

     ⚠️ MASKE DIŞ KUTUYA, ölçeklenen kutuya DEĞİL. Dış kutu `sticky top-0`,
        yani kendi koordinatı ekranla hizalı: pikselle verilen durak doğrudan
        ekran y'sine denk geliyor. İçteki kutu scale+translate taşıdığı için
        orada aynı pikseller kayardı.
     ⚠️ SÜRÜCÜ HAM scrollY, yay DEĞİL. Panel yayla değil kaydırmayla birebir
        hareket ediyor; maskeyi yaya bağlarsan geride kalır ve tam da
        kapatmaya çalıştığı çizgi bir anlığına geri gelir.
     ⚠️ Erime bandı kaydırmayla BÜYÜYOR (0 → 140px). Sabit 140px verilirse
        sayfa duruyorken güven logoları yarı solgun duruyor — orada panel
        hero'nun bittiği yerde başladığı için erimeye zaten gerek yok. */
  /* ⚠️ Panel kenarı EKRAN yüksekliğinde değil, bu kabın KENDİ yüksekliğinde.
     Bir ara `bitis` (ekran yüksekliği) kullanıldı ve maske 50px şaştı: erime
     noktası kenarın altında kaldığı için hero kenarda hâlâ ~%64 opaktı ve
     çizgi 40'ta takılıydı. Kabın yüksekliği = Statement'ın sayfa içindeki
     başlangıcı, çünkü Statement bu kabın hemen ardından geliyor. */
  const maske = useTransform(scrollY, (v) => {
    const kenar = Math.max(0, (kapBoy || bitis) - v); // panelin üst kenarı, ekran y'si
    const bant = Math.min(140, Math.max(0, v * 0.5));
    return `linear-gradient(to bottom, #000 ${Math.max(0, kenar - bant)}px, transparent ${kenar}px)`;
  });

  return (
    <motion.div
      ref={kap}
      className="sticky top-0 z-0"
      style={{ maskImage: maske, WebkitMaskImage: maske }}
    >
      <motion.div
        style={reduce ? { opacity } : { opacity, scale, y }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
