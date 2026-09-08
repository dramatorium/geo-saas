"use client";

import { useEffect, useRef, useState } from "react";

/**
 * MOBİL KABUK — kaydırma ilerlemesi + yapışkan alt CTA.
 *
 * Neden var: mobilde hero'daki arama çubuğu ekrandan çıktıktan sonra sayfanın
 * geri kalanında (17 ekran) TEK BİR dönüşüm yolu kalmıyordu. Prototipte
 * ölçüldü ve kullanıcı onayladı; bu bileşen onun üretim karşılığı.
 *
 * ⚠️⚠️ YALNIZ MOBİL. `lg:hidden` değil, `masaustu` kapısı: çubuk masaüstünde
 *    hiç RENDER EDİLMİYOR, çünkü orada nav zaten sürekli görünür ve ikinci bir
 *    sabit çubuk sayfanın altını gereksiz yiyor.
 *
 * ⚠️⚠️ ÜÇ RAKİP AYNI EKRANDA OLAMAZ. Çubuk yalnız ORTADA görünüyor:
 *      · hero'daki arama çubuğu ekrandayken GİZLİ (asıl dönüşüm yolu o)
 *      · sayfa sonundaki İletişim bölümü ekrandayken GİZLİ (o da kapanış
 *        çağrısı; ikisi üst üste binince hangisinin asıl olduğu belirsizleşiyor)
 *      · çerez bandı dururken GİZLİ (ikisi ekranın alt yarısını birden yiyor;
 *        08-11'de bandın hero CTA'sını örtmesi tam bu sınıf bir hataydı)
 *
 * ⚠️ Çerez bandı `public/cerez.js` tarafından RUNTIME'da basılıyor, React
 *    ağacında yok. O yüzden varlığı DOM'dan yoklanıyor ve `MutationObserver`
 *    ile izleniyor; bant kapanınca çubuk kararı yeniden veriliyor.
 */

/* Çerez bandının kök öğesi — `public/cerez.js` içindeki sınıf. */
const BANT_SEC = ".okc";

export function MobilKabuk() {
  const [masaustu, setMasaustu] = useState(false);
  const [gorun, setGorun] = useState(false);
  const [oran, setOran] = useState(0);

  /* durumlar ayrı ayrı tutuluyor, karar tek yerde veriliyor */
  const heroGorunur = useRef(true);
  const kapanisGorunur = useRef(false);
  const bantVar = useRef(false);

  useEffect(() => {
    const s = window.matchMedia("(min-width: 1024px)");
    const uygula = () => setMasaustu(s.matches);
    uygula();
    s.addEventListener("change", uygula);
    return () => s.removeEventListener("change", uygula);
  }, []);

  useEffect(() => {
    if (masaustu) return;

    const karar = () => {
      setGorun(!heroGorunur.current && !kapanisGorunur.current && !bantVar.current);
    };

    /* ——— kaydırma ilerlemesi ———
       ⚠️ `passive: true`: bu dinleyici kaydırmayı ASLA engellemiyor, tarayıcıya
          söylemek jank'i doğrudan düşürüyor. */
    const kaydir = () => {
      const yol = document.documentElement.scrollHeight - window.innerHeight;
      setOran(yol > 0 ? Math.min(1, window.scrollY / yol) : 0);
    };
    kaydir();
    window.addEventListener("scroll", kaydir, { passive: true });

    /* ——— hero ve kapanış izleyicileri ——— */
    const gozculer: IntersectionObserver[] = [];
    const izle = (sec: string, ref: { current: boolean }, esik: number) => {
      const el = document.querySelector(sec);
      if (!el) return;
      const g = new IntersectionObserver(
        ([giris]) => {
          ref.current = giris.isIntersecting;
          karar();
        },
        { threshold: esik },
      );
      g.observe(el);
      gozculer.push(g);
    };
    /* ⚠️ HERO'NUN İŞARETİ ARTIK CTA DÜĞMESİ (2026-09-08). Eskiden
       `#scan-url` girdisinin kabı (form) izleniyordu; hero'daki tarama formu
       kaldırılıp yerine tek bir kayıt düğmesi konunca o seçici HİÇBİR ŞEY
       bulmuyor ve `heroGorunur` sonsuza kadar false kalıyordu, yani mobil
       çubuk hero ekrandayken de açık duruyordu. */
    const form = document.querySelector("#hero-cta");
    if (form) {
      const g = new IntersectionObserver(
        ([giris]) => {
          heroGorunur.current = giris.isIntersecting;
          karar();
        },
        { threshold: 0 },
      );
      g.observe(form);
      gozculer.push(g);
    }
    izle("#iletisim", kapanisGorunur, 0.2);

    /* ——— çerez bandı ———
       ⚠️ React ağacında yok, runtime'da basılıyor; DOM'dan izleniyor. */
    const bandiYokla = () => {
      const yeni = !!document.querySelector(BANT_SEC);
      if (yeni !== bantVar.current) {
        bantVar.current = yeni;
        karar();
      }
    };
    bandiYokla();
    const mo = new MutationObserver(bandiYokla);
    mo.observe(document.body, { childList: true, subtree: false });

    karar();
    return () => {
      window.removeEventListener("scroll", kaydir);
      gozculer.forEach((g) => g.disconnect());
      mo.disconnect();
    };
  }, [masaustu]);

  if (masaustu) return null;

  return (
    <>
      {/* ——— KAYDIRMA İLERLEMESİ ———
          ⚠️ Nav'ın ALTINA yapışıyor (`top: var(--nav-h)`), üstüne değil:
             nav'ın kendi hapı yuvarlak ve çubuğu onun üstüne koyunca kenardan
             taşıyordu. */}
      <div
        aria-hidden
        className="fixed inset-x-0 top-[var(--nav-h,58px)] z-[29] h-[2px]"
      >
        <div
          className="h-full origin-left bg-ac"
          style={{ transform: `scaleX(${oran})` }}
        />
      </div>

      {/* ——— YAPIŞKAN ALT CTA ———
          ⚠️ TAM OPAK ZEMİN, saydam değil. Prototipte `rgba(...,.94)` denendi ve
             altından kayan bölüm başlığı çubuğun İÇİNDEN okunuyordu. Yapışkan
             bir çubuk ya tamamen örter ya hiç örtmez.
          ⚠️ `env(safe-area-inset-bottom)`: iPhone'un alt çubuğunun altında
             kalmasın. */}
      <div
        className="fixed inset-x-0 bottom-0 z-50 flex items-center gap-3 border-t border-line-2 bg-deep px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] transition-transform duration-300 ease-out"
        style={{ transform: gorun ? "translateY(0)" : "translateY(110%)" }}
        /* ⚠️ `inert` değil `aria-hidden`: çubuk gizliyken odak sırasına
           girmemeli ama DOM'dan da çıkmamalı (geçiş animasyonu için). */
        aria-hidden={!gorun}
      >
        <div className="min-w-0 flex-1">
          {/* ⚠️ ETİKET HERO İLE EŞİTLENDİ (2026-09-08). "Ücretsiz tara"
              diyordu ve `/#hero`ya götürüyordu; hero'daki tarama formu
              kaldırılınca o vaat karşılıksız kaldı. Bu dosyanın kardeş kuralı
              (`Nav.tsx`): etiket ne diyorsa oraya gitmeli. */}
          <b className="block text-sm leading-tight font-semibold text-t1">
            Ücretsiz başlayın
          </b>
          <span className="block text-[0.6875rem] text-t4">
            Ödeme gerekmez &middot; 2 dakikada sonuç
          </span>
        </div>
        <a
          href="/#hero"
          tabIndex={gorun ? undefined : -1}
          className="inline-flex min-h-11 shrink-0 items-center rounded-[10px] bg-gradient-to-b from-white to-[#e9e7e2] px-[18px] text-[0.9375rem] font-semibold text-bg shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_1px_2px_rgba(0,0,0,.45)]"
        >
          Başla
        </a>
      </div>
    </>
  );
}
