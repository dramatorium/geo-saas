"use client";

import { useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
} from "motion/react";
import { Button } from "@/components/ui/Button";
import { Menu, Close } from "@/components/ui/Icons";
import { snap, ease } from "@/lib/motion";

/* Denetim bulgusu: 390px'te üst menünün TAMAMI gizliydi (linkler display:none,
   hamburger yok) — mevcut müşteri panele girmek için sayfanın en dibindeki
   footer'a inmek zorundaydı. Burada mobil menü var ve "Giriş yap" içinde. */

/* ⚠️ SSS BAĞLANTISININ TARİHÇESİ (üç kez değişti, tekrar oynatmadan oku):
     1) `/sss.html` — o dosya KÖKTEKİ eski statik sitede duruyor, Next'in
        `public/`inde yok; landing'de 404 veriyordu.
     2) `/#sss` — ana sayfadaki dört soruluk SSS bölümü.
     3) `/sss` (BUGÜN) — Next'teki bilgi merkezi sayfası, 35 soru + arama +
        kategori. Ana sayfadaki bölüm DURUYOR, orası tanıtım.
   ⚠️ `/sss.html` artık `next.config.ts`te kalıcı yönlendirmeyle `/sss`e
      bağlı, yani eski adres de kırılmadı.
   ⚠️ Footer'daki SSS bağlantısı da aynı yere bakıyor; birini değiştirirsen
      diğerine de bak.
   ⚠️ Mutlak yollu bağlantılar `href^="#"` denetimine GİRMİYOR — kırık çapa
      taraması bunu kaçırmıştı. Dış/mutlak bağlantıları ayrıca kontrol et. */

/* ⚠️⚠️ ÇAPALAR `/#x`, ÇIPLAK `#x` DEĞİL — nav artık alt sayfalarda da var
   (blog, değişiklikler, vakalar) ve orada `#fiyat` diye bir bölüm yok;
   çıplak çapa hiçbir yere gitmez, bağlantı sessizce ölür. Footer'daki aynı
   dört hedef de `/#` biçiminde; birini değiştirirsen diğerine bak.
   ⚠️ Ana sayfada bunlar YİNE yumuşak kayıyor — `YumusakKaydirma` aynı
      pathname'e bakan mutlak çapaları da yakalıyor. */
const LINKS = [
  { label: "Nasıl çalışır", href: "/#nasil" },
  { label: "Fiyatlandırma", href: "/#fiyat" },
  /* ⚠️ 08-08: `/#sss` (ana sayfadaki bölüm) DEĞİL, `/sss` (bilgi merkezi).
     Ana sayfadaki dört soruluk bölüm duruyor ama nav'ın işi tam listeye
     götürmek. Footer'daki SSS de aynı yere bakıyor. */
  { label: "SSS", href: "/sss" },
  /* ⚠️ İletişim SAYFA İÇİ `#iletisim`e gidiyor, ayrı sayfaya DEĞİL. Bölüm
     sayfadaki tek gelir yolu: fiyat kartlarındaki dört CTA'nın (üç "Görüşme
     al" + "Teklif al") hepsi oraya iniyor ve ücretli kademelerde self-servis
     checkout YOK. Ayrı sayfaya taşınırsa en yüksek niyet anına bir sayfa
     yüklemesi girer. */
  { label: "İletişim", href: "/#iletisim" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  const { scrollY } = useScroll();
  /* ⚠️ Kelime markasının hedefi sayfaya göre değişiyor. Ana sayfada `#` —
     `YumusakKaydirma` bunu yakalayıp yağ gibi tepeye çıkarıyor. Alt sayfada
     `#` YANLIŞ olurdu: blog'un tepesine kaydırır, ana sayfaya götürmez.
     ⚠️ Sabit `/` de olmazdı: ana sayfada logoya basınca tam sayfa yeniden
        yükleme yapar, yumuşak dönüş kaybolur. */
  const anaSayfada = usePathname() === "/";

  useMotionValueEvent(scrollY, "change", (y) => setLifted(y > 12));

  return (
    <header className="sticky top-0 z-50 pt-1.5">
      {/* ORTALANMIŞ YÜZEN HAP — eski landing'in kalıbı (ölçüldü: 621px, radius 22,
          üstten 6px, dolgu 6px 6px 6px 14px). Tam genişlik bar denenmişti; kullanıcı
          "böyle uzun olmasın" dedi. Genişlik içeriğe göre (w-fit), dar ekranda
          gutter kadar pay bırakıp kısalıyor. */}
      <motion.div
        animate={{
          backgroundColor: lifted
            ? "rgba(23,23,26,0.97)"
            : "rgba(23,23,26,0.9)",
        }}
        transition={ease}
        className="mx-auto w-[calc(100%-var(--gutter)*2)] rounded-[22px] md:w-fit border border-line-2 bg-raise/90 backdrop-blur-xl"
      >
        <div className="flex items-center gap-4 py-[7px] pr-2 pl-3.5">
          {/* Kelime markası METİN — SVG'nin içindeki koyu yazı gecede kayboluyordu.
            İşaret ay rozeti (krem daire + koyu kurt), sahnedeki ayla aynı öğe. */}
          <a
            href={anaSayfada ? "#" : "/"}
            className="flex items-center gap-2 rounded-md"
            aria-label="Okami ana sayfa"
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

          <nav
            className="ml-2 hidden items-center gap-1 md:flex"
            aria-label="Ana menü"
          >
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
            {/* ——— MOBİLDE FİYAT YOLU ———
                ⚠️⚠️ NEDEN VAR: `md` altında tam menü gizli ve "Fiyatlandırma"
                   yalnız hamburger panelinin İÇİNDE kalıyordu. Dışarıdan bir
                   ilk-ziyaret testi bunu yakaladı ("paket fiyatları sistemi
                   olduğunu anlamaz her siteye giren") ve ölçüm doğruladı:
                   390px'te üst çubukta marka + CTA + hamburgerden başka bir
                   şey yoktu, fiyat bölümü ise 16. ekranda başlıyor.
                   Masaüstünde bu sorun YOK — orada `LINKS` sürekli görünür.

                ⚠️⚠️ 360px ALTINDA BİLEREK GİZLİ. Ölçüldü: 320px'te çubuğun iç
                   genişliği 250px ve marka + CTA + hamburger onu zaten
                   dolduruyor; bu bağlantıyı oraya sokmak taşırıyordu. Alt
                   sınırı düşürmeden önce 320px'i ÖLÇ.

                ⚠️ Etiket "Fiyatlar", navdaki "Fiyatlandırma" değil — dar
                   çubukta 4 karakter fark yer kazandırıyor. Hedef aynı.

                ⚠️ Çapa `/#fiyat`: alt sayfalarda da yaşasın diye mutlak
                   (aynı kural `LINKS` başındaki notta). */}
            <a
              href="/#fiyat"
              className="hidden rounded-lg px-2.5 py-2 text-sm leading-5 text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1 min-[360px]:inline-flex md:hidden"
            >
              Fiyatlar
            </a>
            <a
              href="/login"
              className="hidden rounded-lg px-[11px] py-2 text-sm leading-5 text-t2 transition-colors duration-200 hover:text-t1 md:inline-flex"
            >
              Giriş yap
            </a>
            {/* ⚠️ HEDEF ÜÇ KEZ DEĞİŞTİ, TARİHÇEYİ OKU:
                1) `#iletisim` + "Görüşme al" — buton satış formuna gidiyordu.
                2) `#scan-url` + "Ücretsiz dene" — etiket ücretsiz self-servis
                   vaat ettiği için hedef hero'daki tarama alanına alındı;
                   iletişim formu açmak yanlıştı.
                3) `/register` + "Hesap oluştur" (BUGÜN — kullanıcı önce
                   "ücretsiz dene hesap açmaya gitsin", sonra "hesap oluştur
                   olarak değiştir yazıyı" dedi). Hesap açma akışı ücretsiz
                   kademenin GERÇEK yolu (FREE planı katalogda var,
                   `/register` çalışıyor); etiket artık ne yaptığını
                   söylüyor, hedefle tam örtüşüyor.
              ⚠️ Hero'daki tarama alanı (`#scan-url`) artık nav'dan
                 çağrılmıyor; oraya tek giriş hero'nun kendi formu. Kaldırmadan
                 önce bunu düşün.
              ⚠️ Aşağıdaki mobil menü kopyası da AYNI olmak zorunda; birini
                 değiştirirsen diğerine bak.
              ⚠️ NAV ARTIK AYRIŞIYOR — bilinçli, ama farkında ol: nav
                 "Hesap oluştur", footer ve fiyat kartı hâlâ "Ücretsiz dene".
                 ÜÇÜ DE AYNI YERE (`/register`) gidiyor, yani hedef tutarlı;
                 ayrışan yalnız çerçeveleme (eylem vs teklif). Bir ara üçü de
                 "Ücretsiz dene" idi ve o zaman kural "birini değiştirirsen
                 üçünü birden değiştir" idi; bugün kullanıcı nav'ı ayırmayı
                 istedi. Diğer ikisini de eylem diline çevirmek istersen
                 Footer.tsx ve Pricing.tsx'e bak.
              ⚠️ Pricing'deki ÜCRETLİ CTA'lar ayrı iş: "Hemen başla" ve
                 `#iletisim`e gidiyor (hizmet paketi, gerçekten görüşme).
                 Onları bununla eşitleme. */}
            {/* ⚠️⚠️ BURADA `hidden sm:inline-flex` VARDI VE HİÇ ÇALIŞMIYORDU —
                ÖLÇÜLDÜ: 390px'te buton 135px genişlikte, yani görünür. Sebep
                `Button.tsx`teki `base` dizisinin `inline-flex` ile başlaması:
                Tailwind iki display yardımcısını da üretiyor ve kazananı
                class attribute'undaki SIRA değil, çıktı CSS'indeki sıra
                belirliyor — orada `inline-flex` sonra geliyor. Yani bir
                `Button`a öneksiz `hidden` vermek onu GİZLEMEZ.
                ⚠️ Önekli varyantlar (`md:hidden`) bundan etkilenmiyor, onlar
                   cascade'de sonra geldiği için çalışıyor — hamburger buna
                   kanıt. Gizlemek gerçekten gerekiyorsa saracak bir kap kullan.
                Ölü sınıflar kaldırıldı; görünüm birebir aynı kaldı. */}
            {/* ⚠️⚠️ ETİKET DAR EKRANDA KISALIYOR — KULLANICI KARARI (08-09).
                640px altında "Başla", üstünde "Hesap oluştur". Sebep yer:
                dar çubukta "Fiyatlar" bağlantısına yer açmak gerekiyordu ve
                ölçüm 390px'te yalnız 21px boş alan gösterdi. Yan fayda:
                320px'te "Hesap oluştur" İKİ SATIRA kırılıp hapı şişiriyordu,
                o da düzeldi.
                ⚠️ İki span, tek buton: `hidden`/`sm:inline` düz span'de
                   çalışıyor çünkü span'in başka display yardımcısı yok —
                   yukarıdaki `Button` tuzağı burada geçerli DEĞİL.
                ⚠️ HAMBURGER PANELİNDEKİ KOPYA TAM ETİKETİ KORUYOR ("Hesap
                   oluştur"): orada satır tam genişlikte, yer sorunu yok ve
                   menüyü açan kullanıcı bağlamı okumaya hazır. İkisinin
                   AYRIŞMASI bilinçli; panelde kısaltma. */}
            <Button href="/register" arrow size="sm">
              <span className="sm:hidden">Başla</span>
              <span className="hidden sm:inline">Hesap oluştur</span>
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
              <Button
                href="/register"
                arrow
                className="mt-2 w-full"
                onClick={() => setOpen(false)}
              >
                Hesap oluştur
              </Button>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
