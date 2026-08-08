"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

/* ——— KURT KLİBİ — ortak oynatıcı ———
   Footer'daki "işaret eden kurt" ve 404'teki "üzgün kurt" aynı boru hattından
   çıkıyor; oynatma ve maskeleme mantığı TEK yerde dursun diye burada.

   ⚠️⚠️ KLİPLERİN ZEMİNİ SAYFA RENGİNE GÖRE AYRI AYRI KALİBRE EDİLDİ, birini
      diğerinin yerine koyma:
        footer  → panel #232327 üstünde (girdi 33,32,35)
        404     → sayfa #1b1b1e üstünde (girdi 25,26,29)
      Sebep: kaynak siyah üstüne render edilmiş, zemini kesip hedef renge
      oturtuyoruz; ama tarayıcı tv→full aralık genişletmesi yaptığı için
      dosyaya yazdığın renk ekrandakiyle aynı çıkmıyor ve sapma seviyeye göre
      DEĞİŞİYOR (panel seviyesinde +4/+3/+5, 404 seviyesinde +2/+1/+1 ölçüldü).
      Klibi başka bir zeminde kullanacaksan yeniden kalibre et.

   ⚠️⚠️ KENAR MASKESİ SÜS DEĞİL: kalibrasyondan sonra bile 1-2 adım fark
      kalıyor ve düz koyu yüzeyde bu bant gibi okunuyor. Maske farkı kenarda
      sıfıra indiriyor.
   ⚠️⚠️ RAMPA DOĞRUSAL DEĞİL, SMOOTHSTEP — ve bu bir süs değil, DÜZELTME.
      Önce tek doğrusal gradyan vardı (`transparent → #000 %7`) ve kullanıcı
      "hafif bir çizgi var" dedi. Sebep Mach bandı: doğrusal rampanın iki
      ucunda türev birden kırılıyor, göz o kırılmayı çizgi olarak okuyor —
      renk farkı 1 adım olsa bile. Smoothstep'in uçlarında türev SIFIR, bu
      yüzden kırılma yok. 8 durakla örneklendi.
   ⚠️⚠️ TÜY GENİŞLİĞİ EKSEN BAŞINA AYRI, ve klipten klibe değişiyor —
      figürün kadraj içindeki payı ÖLÇÜLDÜ:
        404 (üzgün)  → yatay %22,0 · dikey %9,0
        footer (işaret) → yatay %10,6 · dikey %9,2
      Tek sabit değer ikisine de yanlış: 404'te gereksiz dar kalıyor (çizgi
      görünüyor), footer'da geniş verirsen kolu yiyor. Payın biraz altında
      kal. Klibi değiştirirsen payı yeniden ölç.

   ⚠️⚠️ `autoPlay` YOK + `preload="none"`: oynatmayı effect başlatıyor, yalnız
      hareket serbestse VE öğe görünürse (`offsetParent !== null`). Önce
      autoPlay'liydi ve iki kaçak ölçüldü — reduce-motion'da video yine
      iniyordu (`useReducedMotion()` sunucuda hep false, sunucu videoyu basıyor)
      ve `hidden` ile gizlenmiş kap içinde de iniyordu. Şimdi ikisinde de sıfır
      istek. Reduce-motion'da kullanıcı poster karesini görüyor.

   ⚠️ `WebkitMaskComposite` EKLEME: `maskComposite`i eziyor (hesaplanan değer
      `source-in, source-in` oluyor) ve iki gradyan kesişmiyor. Standart
      `mask-composite: intersect` Chrome/Safari/Firefox'ta yeterli.

   ⚠️ webm ÖNCE, mp4 SONRA — VP9 belirgin şekilde küçük. İkisi de alfasız;
      bu ffmpeg derlemesi libvpx'e alfa yazmıyor (denendi) ve alfalı animasyonlu
      WebP 2 MB geliyordu. Video + maske hem hafif hem dikişsiz. */

/** smoothstep örneklemi — uçlarda türev sıfır, ortada düz geçiş. */
const EGRI = Array.from({ length: 8 }, (_, i) => {
  const t = i / 7;
  return { t, a: t * t * (3 - 2 * t) };
});

/** Bir eksende tüylenmiş gradyan: 0→tüy açılır, ortada opak, sonda ayna. */
function rampa(yon: "to right" | "to bottom", tuy: number) {
  const bas = EGRI.map(({ t, a }) => `rgba(0,0,0,${a.toFixed(3)}) ${(t * tuy).toFixed(2)}%`);
  const son = [...EGRI]
    .reverse()
    .map(({ t, a }) => `rgba(0,0,0,${a.toFixed(3)}) ${(100 - t * tuy).toFixed(2)}%`);
  return `linear-gradient(${yon}, ${[...bas, ...son].join(", ")})`;
}

function maskeStil(tuyX: number, tuyY: number) {
  const m = `${rampa("to right", tuyX)}, ${rampa("to bottom", tuyY)}`;
  return { maskImage: m, WebkitMaskImage: m, maskComposite: "intersect" } as const;
}

export function KurtKlip({
  webm,
  mp4,
  afis,
  en,
  boy,
  tuyX,
  tuyY = 8,
  className = "",
}: {
  webm: string;
  mp4: string;
  afis: string;
  /** Kaynak klibin piksel genişliği (poster ve yer tutucu oranı için). */
  en: number;
  boy: number;
  /** Yatay tüy genişliği (%). Klibin figür payından KÜÇÜK olmalı. */
  tuyX: number;
  /** Dikey tüy genişliği (%). İki klipte de pay ~%9, varsayılan 8. */
  tuyY?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v || reduce) return;
    // `offsetParent === null` → öğe display:none. İndirme de oynatma da olmasın.
    if (v.offsetParent === null) return;
    v.load();
    const s = v.play();
    if (s) s.catch(() => {});
  }, [reduce]);

  return (
    <video
      ref={ref}
      aria-hidden
      loop
      muted
      playsInline
      preload="none"
      poster={afis}
      width={en}
      height={boy}
      className={`select-none ${className}`}
      style={maskeStil(tuyX, tuyY)}
    >
      <source src={webm} type="video/webm" />
      <source src={mp4} type="video/mp4" />
    </video>
  );
}
