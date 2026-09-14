"use client";

import { motion } from "motion/react";
import { usePress } from "@/lib/motion";
import { ArrowRight } from "./Icons";

/* Denetim: tek sayfada 4 farklı yarıçap (999/16/14/12) ve İKİ farklı birincil renk
   (terrakota "Ücretsiz tara" ile mor-siyah "Pro'ya geç") vardı; ziyaretçi ana eylemi
   şekilden ayırt edemiyordu. Burada üç varyant var, hepsi hap, tek birincil renk.
   ⚠️ Bu cümle bir süre kodla çelişti (köşe 6px'ti); 2026-09-13'ten beri yine
      doğru, gerekçesi hemen aşağıda. */

type Variant = "primary" | "secondary" | "ghost";

/* ⚠️⚠️ TEK ANA DÜĞME RENGİ MAVİ, ŞEKİL HAP (2026-09-13, kullanıcının onayladığı
   iskelet birleştirme planı: "tek ana düğme rengi"). O gün sayfada üç ayrı
   birincil dil vardı: Hero ile çağrı bandında mavi hap, bu bileşende beyazdan
   kırık beyaza gradyanlı 6px köşeli düğme, popüler paket kartında terrakota
   dolgu. Ziyaretçi ana eylemi renkten okuyamıyordu.
   · birincil: mavi dolgu, beyaz metin, üzerine gelince `--color-mavi-parlak`
     (adı tarihsel, 2026-09-13'ten beri ana maviden KOYU; globals.css notu).
     Değerler Hero'daki ana düğmeyle (`#hero-cta`) aynı.
   · ikincil: dolgusuz, içe çizilmiş ince beyaz halka, açık metin. Birincilin
     yanında ikinci bir ana eylem gibi okunmasın diye dolgu YOK.
   · hayalet: değişmedi.
   · terrakota (`ac`) ARTIK DÜĞME DOLGUSU DEĞİL, yalnız vurgu (etiket, çizgi,
     rozet). Popüler paketin terrakota düğmesi aynı turda maviye döndü.
   ⚠️ KONTRAST (WCAG formülüyle hesaplandı): beyaz metin #2f6ceb üstünde
      4,70:1, normal metin eşiği 4,5 geçiliyor. Üzerine gelince #2a62d8
      üstünde 5,47:1. Hover tonu bu turun ilk hâlinde #3b78f0 idi ve 4,09:1
      veriyordu (hover anında AA altı, 2026-09-13 denetim bulgusu); jeton
      koyulaştırıldı. Hover tonu Hero ile ortak jeton; değiştirilecekse
      jetonda değiştir ve iki oranı birlikte yeniden hesapla.
   ⚠️ İkincil halka %20 beyaz, paket kartı zemininde (#2b2b30) 1,90:1; üzerine
      gelince %35 ile 3,07:1. Düğmeyi tanıtan halka değil etiket: açık metin
      aynı zeminde 13,13:1.
   ⚠️ GERİ ALMAK İÇİN (eski beyaz düğme): köşe 6px; dolgu beyazdan #e6e4df
      tonuna dikey gradyan; koyu metin; üstte 1px iç ışık, altta 1px koyu
      oturtma gölgesi; hover'da gradyan düz beyaza çıkıyordu. Sınıf dizesinin
      tamamı bu dosyanın 2026-09-13 öncesi git geçmişinde. Geri alırsan
      Nav.tsx'teki mobil "Giriş yap" ezmesinde `!bg-none` kalsın, yoksa
      gradyan koyu zeminin üstüne biner.
      6px'in tarihçesi: Nav CTA'sı bir ara 15px'ti (iç içe yarıçap kuralı),
      kullanıcı "daha dikdörtgenimsi" dedi, 8/6/4 yan yana üretilip 6px
      seçilmişti (Linear referansı).
   ⚠️⚠️ ODAK HALKASI: mavi, 2px, ofset 2px, köşe hap; Hero ile aynı sınıflar.
      Bu sınıflar 2026-09-13'e kadar ETKİSİZDİ: globals.css'teki genel
      `:focus-visible` kuralı hiçbir `@layer` içinde değildi ve katmansız CSS
      Tailwind yardımcılarını yener. Ölçüldü (1512px, Tab ile odak, nav
      düğmesi): halka terrakota, ofset 3px, köşe 4px; hap klavyeyle
      odaklanınca köşeli dikdörtgene dönüyordu. Aynı gün kural `@layer base`
      içine alındı (denetim bulgusu; gerekçe globals.css'teki ODAK HALKASI
      notunda, nöbetçi test/landing-odak-halkasi.test.js).
      ⚠️ DÜZELTMEDEN SONRA ÖLÇÜLDÜ (2026-09-13, 1440x900, Tab ile klavye
         kipi, her odakta 360ms beklendi): Süreç, ara çağrı, iki fiyat kartı,
         kapanış kartı, Hero ve "Gönder" düğmeleri mavi halka, 2px ofset, köşe
         odakta da hap. Nav çubuğundaki düğme koyu halka alıyor
         (`focus-visible:!outline-bg`, gerekçe Nav.tsx'te). Ara çağrı ve nav
         düğmesinin odak görüntüsünde halka hap biçiminde görüldü.
      ⚠️ Düzeltme o kuralın kendi yerindeydi: burada `!` ile ezmek sorunu
         yalnız bu bileşende saklardı, elle yazılmış Hero, kart ve "Gönder"
         köşeli kalırdı.
      ⚠️ ÖLÇERKEN 200ms'DEN UZUN BEKLE: `transition-colors` taşıyan elle
         yazılmış düğmelerde halka rengi de geçişe giriyor (60ms'de ara ton
         ölçülmüştü). Bu bileşenin geçiş listesinde outline yok. */
const base =
  "group inline-flex items-center justify-center gap-1.5 rounded-full font-semibold leading-tight " +
  "cursor-pointer transition-[background-color,box-shadow,color] duration-200 select-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi";

/* `sm` YALNIZ nav içindir. Eski landing 39px idi; kullanıcı "küçült" deyince
   ~32pxe indi. Bar 53pxte kalsın diye hapın dikey dolgusu 6 → 11px çıkarıldı.

   ⚠️⚠️ 08-11 DÜZELTMESİ: ESKİ NOT YANLIŞTI. Burada "min-h-11 (44px) bilerek
      YOK, çünkü nav CTA'sı mobilde hamburger paneline düşüyor" yazıyordu.
      ÖLÇÜLDÜ (375×812): buton üst çubukta GÖRÜNÜR durumda, 84×30px;
      hamburger panelindeki kopyaya EK olarak duruyor (`Nav.tsx` mobilde
      etiketi "Başla"ya kısaltıyor, gizlemiyor). Yani muafiyetin dayandığı
      varsayım yanlıştı ve sayfanın en önemli dönüşüm hedefi mobilde 30px
      yükseklikle kalıyordu.
   ⚠️ ÇÖZÜM GÖRSEL BOYUTU DEĞİŞTİRMİYOR: `min-height` verilseydi 44+14=58px
      olur ve 53px'lik bar taşardı. Onun yerine görünmez bir `::after`
      katmanı butonu dikeyde 44px'lik bir dokunma alanına yayıyor (WCAG 2.5.5
      için kabul edilen teknik). Genişlik zaten 84px, yatayda genişletme
      gereksiz. Bar yüksekliği ve tipografi AYNI kaldı.
   ⚠️ 2026-09-13 notu: mobil üst çubuktaki düğme artık "Giriş yap" (etiket
      08-12'de değişti); kalıp aynı. Ölçüldü (390px): 102,8x30px ve düğmenin
      20px üstündeki nokta hâlâ düğmeye düşüyor, yani alan 44px. */
const sizes = {
  sm:
    "px-3.5 py-[6px] text-[0.8rem] leading-[1.45] " +
    "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 " +
    "after:-translate-y-1/2 after:content-['']",
  md: "px-5 py-3 text-[0.95rem] min-h-11",
  lg: "px-6 py-3.5 text-base min-h-12",
} as const;

/* Varyantların gerekçesi yukarıdaki TEK ANA DÜĞME notunda. `shadow-none`
   birincilde bilerek: Hero'daki ana düğme de gölgesiz, eski beyaz düğmenin
   iç ışığı ve oturtma gölgesi mavi hapa taşınmadı. */
const variants: Record<Variant, string> = {
  primary: "bg-mavi text-white shadow-none hover:bg-mavi-parlak",
  secondary:
    "bg-transparent text-t1 shadow-none ring-1 ring-white/20 ring-inset " +
    "hover:bg-white/[0.06] hover:ring-white/35",
  ghost: "bg-transparent text-t1 px-1.5 py-1 min-h-0 font-semibold shadow-none",
};

type Props = {
  children: React.ReactNode;
  href?: string;
  variant?: Variant;
  size?: keyof typeof sizes;
  arrow?: boolean;
  className?: string;
  type?: "button" | "submit";
  onClick?: () => void;
  "aria-label"?: string;
};

export function Button({
  children,
  href,
  variant = "primary",
  size = "md",
  arrow,
  className = "",
  type = "button",
  onClick,
  ...rest
}: Props) {
  const press = usePress();
  const cls = `${base} ${variant === "ghost" ? "" : sizes[size]} ${variants[variant]} ${className}`;
  const inner = (
    <>
      {children}
      {arrow && (
        <ArrowRight className="size-[18px] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
      )}
    </>
  );

  if (href) {
    return (
      <motion.a href={href} className={cls} {...press} {...rest}>
        {inner}
      </motion.a>
    );
  }
  return (
    <motion.button type={type} onClick={onClick} className={cls} {...press} {...rest}>
      {inner}
    </motion.button>
  );
}
