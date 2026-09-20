"use client";

import { useEffect, useRef, useState } from "react";

/* ——— OKUMA İLERLEMESİ + İÇİNDEKİLER (2026-09-19) ———
   Kullanıcı isteği: "blog sayfasına % kısmı ve içindekiler bölümü ekle
   (okamiagency.com) gibi".

   ⚠️⚠️ İKİSİ TEK BİLEŞENDE ÇÜNKÜ AYNI VERİYE BAKIYORLAR: hangi bölümdeyiz
      sorusunun cevabı hem çubuğu hem de içindekilerdeki etkin satırı sürüyor.
      Ayrı iki bileşen iki ayrı kaydırma dinleyicisi kurardı.

   ⚠️⚠️ ÖLÇÜM YAZININ KENDİSİNDEN, SAYFADAN DEĞİL. Yüzde `<article>` öğesinin
      üstünden ve boyundan hesaplanıyor; `document.body.scrollHeight`
      kullanılsaydı footer, ilgili rehberler ve alt boşluk da paya girer ve
      yazı bitmeden çubuk %100'e varmazdı. Bu, okamiagency benzeri çubukların
      en sık hatası.

   ⚠️ `scroll` dinleyicisi `passive`: pasif olmayan dinleyici Chrome'da
      kaydırmayı ana iş parçacığına bağlıyor ve mobilde takılma üretiyor.
      Hesap `requestAnimationFrame` ile bir kareye sıkıştırılıyor; her scroll
      olayında layout okumak (offsetTop/scrollHeight) düzen sarsıntısı yapar.

   ⚠️ `prefers-reduced-motion` BURADA KONU DEĞİL: çubuk bir animasyon değil,
      konum göstergesi. Yine de genişlik geçişi çok kısa tutuldu, yoksa hızlı
      kaydırmada çubuk kaydırmanın arkasından geliyor gibi görünüyor.

   ⚠️ ÇUBUK `z-[60]`: yapışkan başlık `z-50` (Nav.tsx). Altında kalırsa
      görünmüyor. Mobil menü paneli de `z-[60]` ama o `fixed inset-0` ile
      ekranı tamamen kaplıyor, yani çakışma görsel bir soruna dönüşmüyor. */

export type IcindekilerBasligi = { id: string; baslik: string };

export function YaziIcindekiler({ basliklar }: { basliklar: IcindekilerBasligi[] }) {
  const [yuzde, setYuzde] = useState(0);
  const [etkin, setEtkin] = useState<string | null>(null);
  const kareRef = useRef<number | null>(null);

  useEffect(() => {
    const yazi = document.querySelector("article");
    if (!yazi) return;

    function hesapla() {
      kareRef.current = null;
      const y = yazi as HTMLElement;
      const ust = y.offsetTop;
      const boy = y.offsetHeight;
      const gorunum = window.innerHeight;
      /* Okunan mesafe: yazının üstünden itibaren kaydırılan miktar.
         Payda `boy - gorunum`: yazının son ekranı görünür olduğunda %100
         olmalı, yoksa çubuk hiçbir zaman dolmaz. En az 1 ile korunuyor,
         kısa yazılarda payda sıfır ya da eksi çıkıyor. */
      const okunan = window.scrollY - ust + gorunum * 0.25;
      const toplam = Math.max(1, boy - gorunum * 0.5);
      const oran = Math.round(Math.min(100, Math.max(0, (okunan / toplam) * 100)));
      setYuzde(oran);

      /* Etkin başlık: görünümün üst üçte birini geçmiş SON bölüm. Görünürlük
         kesişimi (IntersectionObserver) yerine konum karşılaştırması, çünkü
         bölümler ekrandan uzun olabiliyor ve o durumda kesişim hiç tetiklemiyor. */
      let secili: string | null = null;
      for (const b of basliklar) {
        const el = document.getElementById(b.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= gorunum * 0.33) secili = b.id;
      }
      setEtkin(secili);
    }

    function tetikle() {
      if (kareRef.current !== null) return;
      kareRef.current = window.requestAnimationFrame(hesapla);
    }

    hesapla();
    window.addEventListener("scroll", tetikle, { passive: true });
    window.addEventListener("resize", tetikle);
    return () => {
      window.removeEventListener("scroll", tetikle);
      window.removeEventListener("resize", tetikle);
      if (kareRef.current !== null) window.cancelAnimationFrame(kareRef.current);
    };
  }, [basliklar]);

  return (
    <>
      {/* ——— İLERLEME ÇUBUĞU ———
          ⚠️ `role="progressbar"` ve `aria-valuenow`: ekran okuyucu için bu bir
             ilerleme göstergesi. Süs sanıp `aria-hidden` yapma; okuma konumu
             gerçek bir bilgi. */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] bg-transparent"
        role="progressbar"
        aria-label="Yazının okunan bölümü"
        aria-valuenow={yuzde}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full bg-mavi transition-[width] duration-100 ease-out"
          style={{ width: `${yuzde}%` }}
        />
      </div>

      {basliklar.length >= 2 && (
        <nav
          aria-labelledby="icindekiler-baslik"
          className="measure-wide mt-8 rounded-[var(--radius-card)] border border-line bg-raise p-5"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="icindekiler-baslik" className="font-display text-h4 font-semibold text-t1">
              İçindekiler
            </h2>
            {/* Yüzde yalnız burada YAZIYLA da duruyor: çubuk renk körü bir
                okuyucu için tek başına yetersiz kalabilir. */}
            <span className="text-[0.8rem] tabular-nums text-t3" aria-hidden>
              %{yuzde} okundu
            </span>
          </div>

          <ol className="mt-4 flex flex-col gap-1">
            {basliklar.map((b, i) => (
              <li key={b.id}>
                <a
                  href={`#${b.id}`}
                  aria-current={etkin === b.id ? "true" : undefined}
                  /* ⚠️ `min-h-11` (44px): dokunma hedefi eşiği. İlk yazımda
                     `min-h-9` (36px) idi ve içindekiler mobilde parmakla
                     kullanılan bir liste. */
                  className={`flex min-h-11 items-start gap-3 text-sm leading-snug transition-colors duration-200 ${
                    etkin === b.id ? "text-t1 font-medium" : "text-t2 hover:text-t1"
                  }`}
                >
                  <span aria-hidden className="mt-[0.15em] tabular-nums text-t3">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{b.baslik}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </>
  );
}
