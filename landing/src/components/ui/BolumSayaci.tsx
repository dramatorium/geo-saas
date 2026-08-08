"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";

/* ——— BÖLÜM ASANSÖRÜ ———
   Sayfa 22.000px ve ziyaretçiye nerede olduğunu söyleyen hiçbir şey yoktu.
   Dört bölüm arka arkaya sabitleniyor; o duraklarda kontrol bilerek
   ziyaretçiden alınıyor — ama nerede olduğunu GİZLEMEK ayrı bir şey.

   ⚠️ Önce sağ altta bir "06 / 08" rozetiydi; kullanıcı "solda olsun, alt değil
      sol orta, asansör gibi, herodan itibaren görülsün" dedi. Asansör benzetmesi
      yalnız görünüm değil DAVRANIŞ da getiriyor: kat seçilebilmeli. Bu yüzden
      her durak gerçek bir çapa bağlantısı.

   ⚠️⚠️ DURAKLAR `<a href="#…">` — buton + `scrollTo` DEĞİL. Sebep: yumuşak
      kaydırma motoru (`YumusakKaydirma`) `a[href^="#"]` tıklamalarını yakalayıp
      kendi süzülmesiyle taşıyor ve `scroll-padding-top` payını düşüyor.
      Programatik `scrollTo` kullansaydım motorla kavga ederdi (o da `scroll`
      olayında hedefi senkronlamaya çalışıyor) ve nav'ın altına düşerdi.
      ⚠️ Bu yüzden her bölümün `id`'si OLMAK ZORUNDA — Hero, Statement ve Odak'a
         bu iş için `id` eklendi.

   ⚠️⚠️ EŞLEŞME `data-bolum` İLE, METİNLE DEĞİL. `aria-label`/başlık metniyle
      eşleştirmek denenebilirdi ama bu projede o metinler sık değişiyor (bu
      oturumda birkaçı değişti) ve sayaç sessizce kopardı.
      ⚠️ Listede olmayan ya da sayfadan çıkarılmış bölüm SESSİZCE atlanıyor
         (Audiences ve ScanChat çıkarılmıştı; benzeri tekrar olabilir).

   ⚠️ IntersectionObserver, yeni bir scroll dinleyicisi DEĞİL: sayfada zaten çok
      sayıda kaydırma abonesi var (her pinli bölüm + kaydırma motoru).
      `rootMargin: -50%` ⇒ bölüm ekranın TAM ORTASINI geçince aktif oluyor;
      pinli bölümlerde de doğru, çünkü gözlenen kutu bölümün TÜM kaydırma
      menzili (h-[350svh] gibi), yapışan iç kap değil.

   ⚠️ BAŞLANGIÇ `0`, `-1` DEĞİL: kullanıcı "herodan itibaren görülsün" dedi.
      Hero'nun kutusu sticky sahnenin içinde ve gözlemci ekran ortası kuralıyla
      orada güvenilir tetiklenmiyor; ilk durağı varsayılan yapmak hem basit hem
      doğru — sayfa zaten hero'da açılıyor. */

const DURAKLAR = [
  { anahtar: "hero", id: "hero", ad: "Başlangıç" },
  /* ⚠️ ETİKET "Döngü" İDİ, 08-07'de "Neden" oldu. O bölüm eskiden ürünün
     döngüsünü söylüyordu ("Ölç. Düzelt. Kanıtla."); kullanıcı metni
     değiştirince bölüm artık pazarın durumunu ve vaadi anlatıyor, "Döngü"
     etiketi hiçbir şeye karşılık gelmiyordu.
     ⚠️ `anahtar` ve `id` BİLEREK "dongu" KALDI: `Statement.tsx`teki
        `id`/`data-bolum` ve varsa dış bağlantılar ona bakıyor; etiketi
        değiştirmek için çapayı kırmaya gerek yok. */
  { anahtar: "dongu", id: "dongu", ad: "Neden" },
  { anahtar: "nasil", id: "nasil", ad: "Panel" },
  { anahtar: "fark", id: "fark", ad: "Fark" },
  { anahtar: "kimler", id: "kimler", ad: "Kimler" },
  { anahtar: "baglanti", id: "baglanti", ad: "Bağlantılar" },
  { anahtar: "fiyat", id: "fiyat", ad: "Fiyat" },
  { anahtar: "sss", id: "sss", ad: "SSS" },
  { anahtar: "iletisim", id: "iletisim", ad: "İletişim" },
] as const;

/* Bir CSS renginin göreli parlaklığı (WCAG). Sadece "açık mı koyu mu" kararı
   için — tam doğruluk gerekmiyor, eşik uzakta. */
function parlaklik(renk: string) {
  const s = renk.match(/\d+(\.\d+)?/g);
  if (!s || s.length < 3) return null;
  const [r, g, b] = s.slice(0, 3).map(Number);
  const k = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
}

export function BolumSayaci() {
  const reduce = useReducedMotion();
  const [aktif, setAktif] = useState(0);
  /* ⚠️⚠️ ARKA PLAN AÇIK OLABİLİR: Büyüme bölümünün zemini koyudan KREME
     (#f4f1ea) dönüyor ve asansör orada görünmez oluyordu (kullanıcı bildirdi).
     ⚠️ "Bu bölüm açık" diye SABİT BİR BAYRAK YANLIŞ OLUR: geçiş animasyonlu ve
        bölüm ekran ortasını kestiğinde (yani aktif olduğunda) zemin HENÜZ
        KOYU — renk bölümün kendi ilerlemesinin ~%21'inde dönüyor. Sabit
        bayrakla ilk beşte bir yine görünmez kalırdı.
     Bu yüzden gerçek arka plan ÖRNEKLENİYOR: rayın arkasındaki öğe bulunup
     hesaplanmış zemin rengi okunuyor. Animasyon sırasında da doğru izliyor.
     ⚠️ `useMotionValueEvent` — ham `scroll` dinleyicisi DEĞİL; motion bunları
        rAF'a topluyor ve sayfada zaten çok abone var. Üstüne 120ms kısma
        eklendi: hit-test her karede gereksiz. */
  const [acikZemin, setAcikZemin] = useState(false);
  const { scrollY } = useScroll();

  useEffect(() => {
    olc();
    // ilk ölçüm mount'ta; sonrası kaydırmada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const olcRef = useRef(0);
  function olc() {
    const el = document.querySelector<HTMLElement>("nav[aria-label='Bölümler']");
    if (!el) return;
    const r = el.getBoundingClientRect();
    /* ⚠️ Rayın SAĞINDAN örnekle: tam üstünde kendisi çıkıyor (pointer-events
       yok ama elementFromPoint onu da döndürüyor). */
    const yigin = document.elementsFromPoint(Math.round(r.right + 24), Math.round(r.top + r.height / 2));
    for (const n of yigin) {
      if (el.contains(n)) continue;
      const bg = getComputedStyle(n).backgroundColor;
      if (!bg || bg === "transparent" || bg.startsWith("rgba(0, 0, 0, 0")) continue;
      const l = parlaklik(bg);
      if (l === null) continue;
      setAcikZemin(l > 0.32); // krem 0.85 · en açık koyu yüzey 0.03 — eşik uzak
      return;
    }
  }

  useMotionValueEvent(scrollY, "change", () => {
    const t = performance.now();
    if (t - olcRef.current < 120) return;
    olcRef.current = t;
    olc();
  });

  useEffect(() => {
    const eslesen = DURAKLAR.map((d, i) => {
      const el = document.querySelector<HTMLElement>(`[data-bolum="${d.anahtar}"]`);
      return el ? { el, i } : null;
    }).filter((x): x is { el: HTMLElement; i: number } => x !== null);
    if (!eslesen.length) return;

    const gozlemci = new IntersectionObserver(
      (girisler) => {
        for (const g of girisler) {
          if (!g.isIntersecting) continue;
          const bulunan = eslesen.find((x) => x.el === g.target);
          if (bulunan) setAktif(bulunan.i);
        }
      },
      { rootMargin: "-50% 0px -50% 0px", threshold: 0 },
    );
    eslesen.forEach((x) => gozlemci.observe(x.el));
    return () => gozlemci.disconnect();
  }, []);

  return (
    /* ⚠️ SOL KENAR, DİKEY ORTA. `pointer-events-none` KAPTA, duraklarda
       `pointer-events-auto`: ray boyunca kalan boşluk altındaki içeriğe
       tıklamayı engellemesin, ama duraklar tıklanabilsin.
       ⚠️ `lg:flex` — dar ekranda sol kenar dar ve içerik kenara yakın; orada
          ray metnin üstüne biner. Mobilde bilerek yok. */
    <nav
      aria-label="Bölümler"
      className="pointer-events-none fixed top-1/2 left-[max(0.75rem,calc(var(--gutter)-0.5rem))] z-40 hidden -translate-y-1/2 flex-col gap-1 lg:flex"
    >
      {DURAKLAR.map((d, i) => {
        const bu = i === aktif;
        return (
          <a
            key={d.anahtar}
            href={`#${d.id}`}
            aria-current={bu ? "true" : undefined}
            className="group pointer-events-auto flex items-center gap-2.5 py-1"
          >
            {/* ray çizgisi — aktif olan uzuyor ve aksana dönüyor */}
            <motion.span
              aria-hidden
              animate={{ width: bu ? 22 : 10 }}
              transition={{ duration: reduce ? 0 : 0.25, ease: [0.22, 0.61, 0.36, 1] }}
              className={`h-px shrink-0 rounded-full ${
                bu
                  ? acikZemin
                    ? "bg-ac-fill" // krem üstünde #e8794a zayıf kalıyor
                    : "bg-ac"
                  : acikZemin
                    ? "bg-black/35 group-hover:bg-black/60"
                    : "bg-t4 group-hover:bg-t3"
              }`}
            />
            {/* ⚠️ Ad YALNIZ aktif durakta ve hover'da görünür; dokuzunu birden
                yazmak sol kenarda ikinci bir menü gibi duruyordu. */}
            <span
              className={`font-mono text-[0.6rem] tracking-[0.1em] whitespace-nowrap uppercase transition-opacity duration-200 ${
                bu
                  ? acikZemin
                    ? "text-black/70 opacity-100"
                    : "text-t2 opacity-100"
                  : acikZemin
                    ? "text-black/50 opacity-0 group-hover:opacity-100"
                    : "text-t3 opacity-0 group-hover:opacity-100"
              }`}
            >
              {d.ad}
            </span>
          </a>
        );
      })}
    </nav>
  );
}
