"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Menu, Close } from "@/components/ui/Icons";
import { snap, ease } from "@/lib/motion";

/* Denetim bulgusu: 390px'te üst menünün TAMAMI gizliydi (linkler display:none,
   hamburger yok) — mevcut müşteri panele girmek için sayfanın en dibindeki
   footer'a inmek zorundaydı. Burada mobil menü var ve "Giriş yap" içinde. */

/* ⚠️ SSS `#sss`e gidiyor, `/sss.html`e DEĞİL. Eskiden öyleydi ve bu landing'de
   404 veriyordu: o dosya KÖKTEKİ eski statik sitede (`public/sss.html`),
   Next uygulamasının `public/`inde yok. Landing'in kendi SSS bölümü zaten
   `id="sss"` ile duruyor.
   ⚠️ Footer'daki SSS bağlantısı da aynı yere bakıyor; birini değiştirirsen
      diğerine de bak.
   ⚠️ Mutlak yollu bağlantılar `href^="#"` denetimine GİRMİYOR — kırık çapa
      taraması bunu kaçırmıştı. Dış/mutlak bağlantıları ayrıca kontrol et. */
const LINKS = [
  { label: "Nasıl çalışır", href: "#nasil" },
  { label: "Fiyatlandırma", href: "#fiyat" },
  { label: "SSS", href: "#sss" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (y) => setLifted(y > 12));

  return (
    <header className="sticky top-0 z-50 pt-1.5">
      {/* ORTALANMIŞ YÜZEN HAP — eski landing'in kalıbı (ölçüldü: 621px, radius 22,
          üstten 6px, dolgu 6px 6px 6px 14px). Tam genişlik bar denenmişti; kullanıcı
          "böyle uzun olmasın" dedi. Genişlik içeriğe göre (w-fit), dar ekranda
          gutter kadar pay bırakıp kısalıyor. */}
      <motion.div
        animate={{ backgroundColor: lifted ? "rgba(23,23,26,0.97)" : "rgba(23,23,26,0.9)" }}
        transition={ease}
        className="mx-auto w-[calc(100%-var(--gutter)*2)] rounded-[22px] md:w-fit border border-line-2 bg-raise/90 backdrop-blur-xl"
      >
        <div className="flex items-center gap-4 py-[7px] pr-2 pl-3.5">
        {/* Kelime markası METİN — SVG'nin içindeki koyu yazı gecede kayboluyordu.
            İşaret ay rozeti (krem daire + koyu kurt), sahnedeki ayla aynı öğe. */}
        <a
          href="#"
          className="flex items-center gap-2 rounded-md"
          aria-label="Okami — ana sayfa"
        >
          <Image
            src="/img/logo-okami-mark-moon.svg"
            alt=""
            width={134}
            height={134}
            priority
            className="size-[30px]"
          />
          <span className="font-head text-[15px] font-semibold tracking-[-0.025em] text-t1">
            Okami
          </span>
        </a>

        <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Ana menü">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-lg px-[11px] py-2 text-sm leading-5 text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <a
            href="/login"
            className="hidden rounded-lg px-[11px] py-2 text-sm leading-5 text-t2 transition-colors duration-200 hover:text-t1 md:inline-flex"
          >
            Giriş yap
          </a>
          {/* ⚠️ "Görüşme al" İDİ ve `#iletisim`e gidiyordu — kullanıcı "ücretsiz
              başla olsun" dedi. Etiketle birlikte HEDEF de değişti: "başla"
              diyen bir buton satış formuna değil, hero'daki ücretsiz tarama
              alanına (`#scan-url`) gitmeli. Yalnız etiketi değiştirseydik
              buton ücretsiz self-servis vaat edip iletişim formu açıyordu.
              ⚠️ Aşağıdaki mobil menü kopyası da AYNI olmak zorunda; birini
                 değiştirirsen diğerine bak.
              ⚠️ Pricing'deki "Görüşme al" DURUYOR ve doğru: orası hizmet
                 paketi, gerçekten görüşmeye gidiyor. */}
          <Button href="#scan-url" arrow size="sm" className="hidden sm:inline-flex">
            Ücretsiz başla
          </Button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={snap}
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobil-menu"
            aria-label={open ? "Menüyü kapat" : "Menüyü aç"}
            className="grid size-11 cursor-pointer place-items-center rounded-xl border border-line text-t1 md:hidden"
          >
            {open ? <Close /> : <Menu />}
          </motion.button>
        </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobil-menu"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={ease}
            className="mx-auto mt-1.5 w-[calc(100%-var(--gutter)*2)] overflow-hidden rounded-[22px] border border-line-2 bg-raise/95 backdrop-blur-xl md:hidden"
          >
            <nav className="flex flex-col gap-1 p-3" aria-label="Mobil menü">
              {[...LINKS, { label: "Giriş yap", href: "/login" }].map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="rounded-xl px-3 py-3.5 text-lead text-t1 transition-colors duration-200 hover:bg-raise"
                >
                  {l.label}
                </a>
              ))}
              {/* ⚠️ Masaüstü butonunun kopyası — etiket ve hedef aynı kalmalı. */}
              <Button href="#scan-url" arrow className="mt-2 w-full" onClick={() => setOpen(false)}>
                Ücretsiz başla
              </Button>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
