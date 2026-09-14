"use client";

import { useEffect, useRef, useState } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";
import { Telefon } from "./Telefon";
import { ADIMLAR } from "./surecAdimlari";

/**
 * ANLAT · O5 — TELEFON + DÖRT ADIM
 *
 * ⚠️⚠️ PARKTA, SAYFADA KULLANILMIYOR (2026-09-13). Kullanıcı telefondaki
 *    kurulum ekranını gösterip "kaldır" dedi; sayfadaki `Surec.tsx` artık
 *    telefonsuz, statik dört adım. Bu dosya o değişiklikten önceki sürümün
 *    BİREBİR yedeği (yalnız fonksiyon adı değişti). Klasör git'te henüz
 *    izlenmiyor, yani başka yedek yok: SİLME.
 *    Geri almak: `Anlat.tsx`te `import { SurecTelefonlu as Surec } from
 *    "./anlat/SurecTelefonlu";` yaz.
 *
 * Masaüstünde: bölüm uzun, içerik sabitlenmiş (sticky). Sayfa kaydıkça adım
 * TEKER TEKER ilerliyor ve telefondaki ekran onunla değişiyor.
 * Mobilde: sabitlenme YOK, telefon üstte adımlar altta, adıma dokununca ekran
 * değişiyor (orijinal tasarım kuralı: "mobilde cihaz ve adımlar doğal okuma
 * sırasıyla alt alta gelsin").
 *
 * ⚠️⚠️ DÖRT ADIM UYDURULMADI, ÜRÜNÜN GERÇEK SİHİRBAZINDAN ALINDI.
 *    Kaynak `panel/01-sihirbaz.js` → `wizardStepContent()`. Adım eklemek ya da
 *    çıkarmak istersen ÖNCE sihirbaza bak; bu liste onun aynası.
 *
 * ⚠️ KAYDIRMA ELE GEÇİRİLMİYOR. Sayfa normal kayıyor; yalnız bölüm sabitlendiği
 *    sürece ilerleme adıma çevriliyor. `scrollTo` ile kullanıcıyı zorlayan bir
 *    kod YOK.
 * ⚠️ REDUCE MOTION'DA DA ÇALIŞIYOR VE BU BİLİNÇLİ. `lib/motion.ts`in kuralı:
 *    otonom döngüler reduce'ta durur, KAYDIRMAYA ORANTILI ilerleme yaşar
 *    (kullanıcı sürüyor, kendi kendine oynamıyor). Buradaki tek geçiş metnin
 *    açılıp kapanması ve o da 240ms.
 * ⚠️ Sabitlenmiş yükseklik `100svh`, `100vh` DEĞİL: iOS'ta adres çubuğu
 *    küçülüp büyürken `vh` zıplıyor ve sabitlenmiş kutu kayıyor.
 */

/* Adım başına ne kadar kaydırma düşeceği. 4 adım × 85svh + bir ekran sabitlenme
   payı. Değeri büyütmek adımları "yavaşlatıyor". */
const ADIM_YUKSEK = 85;

export function SurecTelefonlu() {
  const kap = useRef<HTMLDivElement>(null);
  const [secili, setSecili] = useState(0);
  const [masaustu, setMasaustu] = useState(false);

  /* ⚠️ `masaustu` medya sorgusundan okunuyor, `window.innerWidth`ten değil:
     yeniden boyutlandırmada tek tek olay dinlemek yerine tarayıcı söylüyor.
     İlk render'da false; sunucuda pencere yok, mobil dal güvenli varsayılan. */
  useEffect(() => {
    const s = window.matchMedia("(min-width: 1024px)");
    const uygula = () => setMasaustu(s.matches);
    uygula();
    s.addEventListener("change", uygula);
    return () => s.removeEventListener("change", uygula);
  }, []);

  const { scrollYProgress } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });

  /* ⚠️ İlerleme adıma çevrilirken SON adım için pay bırakılıyor: `p` tam 1'e
     ancak bölümün en dibinde ulaşıyor ve orada içerik zaten ekrandan çıkmak
     üzere. `min(...)` olmadan son adım yalnız bir kare görünüyordu. */
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!masaustu) return;
    const i = Math.min(ADIMLAR.length - 1, Math.floor(p * ADIMLAR.length * 1.06));
    setSecili((eski) => (eski === i ? eski : i));
  });

  return (
    <section aria-labelledby="anlat-surec-baslik" className="band-genis lg:pb-0">
      <div className="wrap">
        <div className="mx-auto max-w-[40rem] text-center">
          <h2
            id="anlat-surec-baslik"
            className="font-display text-bolum leading-[1.15] font-semibold tracking-[-0.025em] text-balance text-t1"
          >
            Kurulumdan ilk ölçüme, dört adım.
          </h2>
          <p className="mx-auto mt-4 max-w-[34rem] text-lead leading-relaxed text-t3">
            Kurulum kasıtlı olarak kısa. Sitenizi bir kez tanıtıyorsunuz, geri
            kalanını Okami çıkarıyor.
          </p>
        </div>
      </div>

      {/* Kaydırma pisti — yalnız masaüstünde uzun. Mobilde `h-auto`. */}
      <div
        ref={kap}
        style={masaustu ? { height: `${ADIMLAR.length * ADIM_YUKSEK + 40}svh` } : undefined}
        className="relative mt-16 lg:mt-0"
      >
        <div className="lg:sticky lg:top-0 lg:flex lg:min-h-[100svh] lg:items-center">
          <div className="wrap">
            <div className="mx-auto grid max-w-[1000px] items-center gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] lg:gap-20">
              <Telefon adimNo={secili + 1} perspektif={masaustu}>
                {ADIMLAR[secili].ekran}
              </Telefon>

              {/* ADIM LİSTESİ. Masaüstünde kaydırma sürüyor ama düğmeler yine
                  de tıklanabilir ve klavyeyle gezilebilir kalıyor: kaydırmaya
                  bağlı bir arayüzün klavye kullanıcısını dışarıda bırakmaması
                  gerekiyor. */}
              <ol className="space-y-1" aria-label="Kurulum adımları">
                {ADIMLAR.map((a, i) => {
                  const acik = i === secili;
                  return (
                    <li key={a.ad} className="border-t border-line-2 first:border-0">
                      <button
                        type="button"
                        aria-current={acik ? "step" : undefined}
                        onClick={() => setSecili(i)}
                        className="group flex w-full cursor-pointer items-start gap-4 py-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi"
                      >
                        <span
                          className={`mt-1 font-mono text-mini tabular-nums transition-colors duration-200 ${acik ? "text-t1" : "text-t4"}`}
                        >
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block font-display text-h4 leading-snug font-semibold tracking-[-0.015em] transition-colors duration-200 ${acik ? "text-t1" : "text-t3 group-hover:text-t2"}`}
                          >
                            {a.ad}
                          </span>
                          {/* ⚠️ `hidden` ile gizlenmiyor: kapalı adımın metni de
                              erişilebilirlik ağacında kalsın. Yükseklik
                              `grid-rows` ile açılıyor, `max-height` tahminiyle
                              değil. */}
                          <span
                            className={`grid transition-[grid-template-rows,opacity] duration-[240ms] ease-[var(--ease-out-quart)] ${acik ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                          >
                            <span className="overflow-hidden">
                              <span className="mt-2 block max-w-[42ch] text-sm leading-relaxed text-t3">
                                {a.not}
                              </span>
                            </span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
