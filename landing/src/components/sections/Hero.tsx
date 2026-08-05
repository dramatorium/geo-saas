"use client";

import { useState, type FormEvent } from "react";
import { HeroFon } from "@/components/sections/HeroFon";
import { motion } from "motion/react";
import { useReducedMotion } from "motion/react";
import { Search, ArrowRight, Check } from "@/components/ui/Icons";
import { spring, snap } from "@/lib/motion";

/* Denetim bulguları ve karşılıkları:
   · mobilde hero 1435px yüksekti, son içerik 572px'te bitiyordu → 861px ölü alan.
     Sabit yükseklik KALKTI; boşluk artık içerikten geliyor.
   · arama alanında outline:none vardı ve yerine bir şey konmamıştı → odak görünmezdi.
     Şimdi kabın kendisi odak halkasını taşıyor (:focus-within).
   · "görünür" italik serif: markanın imza kelimesi, LCP başlığın içinde. Tek kullanımlık
     dördüncü aile olmasına rağmen KORUNDU — Bricolage'dan farkı, burada anlam taşıyor. */

/* Satır kırılmaları BİLEREK sabit — "Her yerde / görünür ol, / ölçerek."
   Kelime akışına bırakılırsa italik "görünür" birinci satırın kuyruğuna düşüyor
   ve vurgu kelimesi satır sonunda kayboluyor. */
const LINES: { t: string; cls?: string }[][] = [
  [{ t: "Her yerde" }],
  [{ t: "görünür", cls: "font-accent" }, { t: "ol," }],
  [{ t: "ölçerek." }],
];

export function Hero() {
  const reduce = useReducedMotion();
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = url.trim();
    if (!v) {
      setErr("Taramak için bir web sitesi adresi ya da marka adı girin.");
      return;
    }
    setErr(null);
    // Tarama akışı Express tarafındaki /register üzerinden başlıyor (mevcut davranış).
    window.location.href = `/register?url=${encodeURIComponent(v)}`;
  }

  const wordVariants = reduce
    ? { hidden: { opacity: 1, y: 0 }, show: { opacity: 1, y: 0 } }
    : { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: spring } };

  return (
    <section className="relative wrap pt-16 pb-12 md:pt-28 md:pb-20">
      {/* ——— ATMOSFER ———
          ⚠️ OBJE DEĞİL, TOPOGRAFYA. Hero'da bir ara tam ekran sahne + 3B obje
             vardı; kullanıcı "daha profesyonel" diye kaldırttı, sonra teleskop
             ve yıldızlar da gitti. Buraya bir daha obje/mascot/manzara koyma.
             GECE NEFESİ seçildi (kullanıcı kararı) ve HAREKETLİ: fon artık
             4K sonsuz döngü. Ayrıntı HeroFon.tsx'te — döngünün nasıl kusursuz
             yapıldığı, 4K'nın büyütme olduğu ve reduce-motion'da neden hiç
             oynamadığı orada yazılı.
             ⚠️ Toplam SEKİZ yön denendi. Elenenler ve sebepleri:
                topografya (anlamlıydı ama kullanıcı beğenmedi) · ışık parlaması
                (fazla jenerik) · mineral doku (ışık başlıkla yarışıyordu) ·
                ay ışığı sisi + manzara (kullanıcının kaldırttığı "sahne"ye
                dönüyordu) · sinyal izleri (radyal patlama başlığı eziyordu) ·
                izler/ızgara (kağıt gibi çıktı) · toz zerreleri (simsi) ·
                gece nefesi (güzeldi, ay kadar markaya ait değildi — dosya
                public/img/hero-nefes.webp olarak duruyor, denemek kolay).
          ⚠️ TAM GENİŞLİK için `w-screen` + ortalama gerekiyor: bu bölüm `wrap`
             sınıfında, yani 1140px'e kelepçeli. Absolute çocuk onu miras alır.
          ⚠️ Başlığın olduğu üst yarı bilerek karanlık. Fonu değiştirirsen üst
             yarının koyu kaldığını ÖLÇ; beyaz başlık oraya oturuyor. */}
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden"
        style={{
          /* ⚠️ MASKE İKİ UÇTA DA ŞART, tek uçta değil.
             · ALT: görselin en yoğun yeri alt kenarı; maskesiz bırakılınca
               bölümün bittiği yerde sert bir çizgi oluşuyordu (güven
               logolarının hemen üstünde net görülüyordu).
             · ÜST: eğriler navın hemen altında birden başlıyordu, orada da
               ince bir yatay sınır çıkıyordu.
             Şimdi ilk %14 açılıyor, son %30 sönüyor; ikisi de sayfaya eriyor. */
          maskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 70%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 70%, transparent 100%)",
        }}
        aria-hidden
      >
        <HeroFon />

        {/* ——— IZGARA ———
            ⚠️ GÖRSEL DEĞİL, CSS. İki tekrarlayan gradyan; ağ kaç piksel olursa
               olsun tek bayt indirilmiyor ve her ekranda keskin kalıyor.
            ⚠️ MASKE ŞART: ızgara kenarlara kadar giderse sahnenin sınırında
               kesilip "kutu" gibi duruyor. Radyal maske merkezde tam, kenarda
               sıfır — ağ hiçbir yerde kesilmiyor, eriyor.
            ⚠️ Çizgi alfası %4,5'te tutuldu. Yükseltirsen beyaz başlığın
               arkasında dokusal gürültü oluşuyor; ölçmeden artırma. */}
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.045) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
            maskImage: "radial-gradient(115% 75% at 50% 38%, #000 12%, transparent 76%)",
            WebkitMaskImage: "radial-gradient(115% 75% at 50% 38%, #000 12%, transparent 76%)",
          }}
          aria-hidden
        />
      </div>

      <div className="relative mx-auto max-w-4xl text-center">
        <motion.h1
          initial="hidden"
          animate="show"
          transition={reduce ? undefined : { staggerChildren: 0.07 }}
          className="text-balance"
        >
          {LINES.map((line, li) => (
            <span key={li} className="block">
              {line.map((w, wi) => (
                <motion.span
                  key={wi}
                  variants={wordVariants}
                  className={`inline-block ${w.cls ?? ""}`}
                >
                  {w.t}
                  {wi < line.length - 1 && <span className="inline-block w-[0.26em]" />}
                </motion.span>
              ))}
            </span>
          ))}
        </motion.h1>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduce ? undefined : { ...spring, delay: 0.28 }}
          className="mx-auto mt-10 max-w-[36rem] text-lead leading-relaxed text-balance text-t2"
        >
          AI cevaplarında markan anılıyor mu? Ücretsiz ölç, eksik yapısal sinyalleri gör.
        </motion.p>

        <motion.form
          onSubmit={onSubmit}
          noValidate
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduce ? undefined : { ...spring, delay: 0.36 }}
          className="mx-auto mt-8 flex w-full max-w-xl flex-col gap-2 rounded-[14px] border border-line bg-panel p-2 sm:flex-row sm:items-center has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ac"
        >
          {/* ikon + alan TEK SATIR — mobilde flex-col olunca büyüteç kendi satırına
              düşüp başıboş bir simge gibi duruyordu. */}
          <div className="flex flex-1 items-center gap-1 pl-4 sm:pl-5">
            <span className="pointer-events-none shrink-0 text-t3" aria-hidden>
              <Search />
            </span>
            <label htmlFor="scan-url" className="sr-only">
              Web sitenizin adresi
            </label>
            <input
              id="scan-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              type="text"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="Web sitesi veya marka adı girin"
              aria-describedby={err ? "scan-err" : undefined}
              className="no-ring min-h-12 w-full bg-transparent px-3 text-body text-t1 placeholder:text-t3 sm:px-2"
            />
          </div>
          <motion.button
            type="submit"
            whileHover={reduce ? undefined : { scale: 1.02 }}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            transition={snap}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-[6px] bg-white bg-gradient-to-b from-white to-[#e6e4df] px-6 font-semibold text-bg shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.4)] transition-[background] duration-200 hover:to-white"
          >
            Ücretsiz tara
            <ArrowRight className="size-[18px]" />
          </motion.button>
        </motion.form>

        {err && (
          <p id="scan-err" role="alert" className="mt-3 text-sm font-medium text-neg">
            {err}
          </p>
        )}

        <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-sm text-t2">
          {["Kredi kartı gerekmez", "2 dakikada sonuç alın"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Check className="size-4 text-ac" />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
