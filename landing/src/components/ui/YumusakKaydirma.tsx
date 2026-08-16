"use client";

import { useEffect } from "react";

/* ——— "YAĞ GİBİ" KAYDIRMA ———
   Kullanıcı isteği (08-02: "smooth kaydırma olmadı, yağ gibi kaymalı",
   08-07: "yukarıya smooth şekilde geri çıkılsın"). Motor eski prototipte
   (`public/smooth-scroll.js`) yazılmıştı ama Next landing'e hiç girmemişti;
   buraya taşındı, gerekçeleri korundu ve iki eksiği tamamlandı.

   ⚠️⚠️ SARMALAYICI TRANSFORM DEĞİL, NATIVE SCROLL KORUNUYOR. Yaygın "virtual
      scroll" yaklaşımı gövdeyi bir kaba alıp `transform:translate3d` ile
      kaydırır. O yöntem BU SAYFAYI ÖLDÜRÜR: `position:sticky` transform'lu bir
      atanın içinde çalışmaz — hero sahnesi, Odak, Buyume, Capabilities,
      footer bindirmesi, hepsi sticky. Ayrıca `useScroll` ile sürülen bütün
      kaydırma animasyonları ve video scrub'ları gerçek `scrollY`'ye bakıyor.
      Burada yalnız `wheel` yakalanıp hedef biriktiriliyor ve her karede
      `window.scrollTo` ile hedefe yaklaşılıyor → scrollY GERÇEK kalıyor,
      sticky/IntersectionObserver/çapa/klavye/scrollbar hepsi çalışmaya devam
      ediyor. Bu mimariyi değiştirme.

   ⚠️ KARE HIZINDAN BAĞIMSIZ yumuşatma: `k = 1 - e^(-HIZ*dt)`. Sabit çarpan
      (current += fark*0.1) 60Hz'de doğru, 120Hz ekranda İKİ KAT hızlı
      hissettirir.

   ⚠️⚠️ REDUCE-MOTION'DA HİÇ KURULMUYOR. Kaydırmayı ele geçirmek, vestibüler
      rahatsızlığı olan ziyaretçide tam da reduce-motion'ın koruduğu şeydir.
      Prototipte bu bayrak `false` idi (kullanıcı kendi makinesinde görebilsin
      diye); burası ÜRETİM, o yüzden `true`. Geri çevirme.

   ⚠️ DOKUNMATİKTE KURULMUYOR: iOS/Android'in kendi momentum'u zaten yumuşak,
      taklidi yalnız gecikme üretir.

   ⚠️ CSS `scroll-behavior:smooth` İLE ÇAKIŞIR — iki yumuşatıcı üst üste
      binince hareket sünüyor ve çapalar geç oturuyor. Motor kurulduğu an
      native yumuşatma `auto`ya çekiliyor, kurulum kalkınca geri veriliyor
      (globals.css'teki kural yerinde kalıyor, JS kapalıysa o devrede). */

const HIZ = 7.5; // zaman sabiti ≈ 1/HIZ ≈ 133ms · TEK AYAR DÜĞMESİ
const OTUR = 0.4; // px — bu farkın altında hedefe yapış

export function YumusakKaydirma() {
  useEffect(() => {
    const doc = document.documentElement;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // dokunmatik birincil cihaz → native momentum daha iyi
    if (window.matchMedia("(hover: none) and (pointer: coarse)").matches)
      return;

    const oncekiDavranis = doc.style.scrollBehavior;
    doc.style.scrollBehavior = "auto";

    let hedef = window.scrollY || 0;
    let simdi = hedef;
    let calisiyor = false;
    let son = 0;
    let raf = 0;

    const enFazla = () => Math.max(0, doc.scrollHeight - window.innerHeight);
    const sinirla = (v: number) => Math.min(Math.max(v, 0), enFazla());

    const dongu = (an: number) => {
      if (!son) son = an;
      let dt = (an - son) / 1000;
      son = an;
      if (dt > 0.05) dt = 0.05; // sekme arkaplandan dönerse sıçratma

      simdi += (hedef - simdi) * (1 - Math.exp(-HIZ * dt));
      if (Math.abs(hedef - simdi) < OTUR) {
        simdi = hedef;
        calisiyor = false;
        son = 0;
      }
      window.scrollTo(0, simdi);
      if (calisiyor) raf = requestAnimationFrame(dongu);
    };

    const basla = () => {
      if (calisiyor) return;
      calisiyor = true;
      son = 0;
      raf = requestAnimationFrame(dongu);
    };

    // deltaMode: 0=piksel · 1=satır · 2=sayfa. Normalize edilmezse trackpad ile
    // fare tekerleği arasında uçurum olur.
    const delta = (e: WheelEvent) =>
      e.deltaMode === 1
        ? e.deltaY * 16
        : e.deltaMode === 2
          ? e.deltaY * window.innerHeight
          : e.deltaY;

    const tekerlek = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return; // pinch-zoom
      /* Kendi kaydırma alanı olan bir öğenin içindeysek karışma
         (karşılaştırma tablosu `.scroll-x`, modal, kod bloğu…).
         ⚠️⚠️ JESTİN EKSENİNE BAKILIYOR, sadece dikey taşmaya DEĞİL. Önceki hâl
            yalnız `scrollHeight - clientHeight` denetliyordu; fiyat karşılaştırma
            tablosu gibi SADECE YATAY taşan kaplarda (`.scroll-x`, `min-w-[46rem]`)
            koşul hiç sağlanmıyordu ve aşağıdaki `preventDefault` trackpad'in
            yatay jestini yutuyordu: tablo yatay kaydırılamaz hâle geliyordu
            (motor `deltaY` taşıdığı için sayfa da kıpırdamıyordu).
         ⚠️ Dikey jestte tablo MUAF DEĞİL — orada motor devralıp sayfayı kaydırmalı,
            yoksa tablonun üstünde sayfa sert kayar. O yüzden eksen ayrımı şart. */
      const yatayJest = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      let n = e.target as HTMLElement | null;
      while (n && n !== document.body) {
        const bicem = getComputedStyle(n);
        if (yatayJest) {
          if (n.scrollWidth - n.clientWidth > 2) {
            const ox = bicem.overflowX;
            if (ox === "auto" || ox === "scroll") return;
          }
        } else if (n.scrollHeight - n.clientHeight > 2) {
          const ov = bicem.overflowY;
          if (ov === "auto" || ov === "scroll") return;
        }
        n = n.parentElement;
      }
      e.preventDefault();
      hedef = sinirla(hedef + delta(e));
      basla();
    };

    // Dışarıdan gelen kaydırma (klavye, scrollbar sürükleme, programatik):
    // gerçek konum bizimkinden saptıysa hedefi senkronla, yoksa kavga ederiz.
    const kaydi = () => {
      if (calisiyor) return;
      const y = window.scrollY || 0;
      if (Math.abs(y - simdi) > 2) {
        simdi = y;
        hedef = y;
      }
    };
    const boyut = () => {
      hedef = sinirla(hedef);
    };

    /* ⚠️ ÇAPALARI BİZ TAŞIYORUZ (native smooth kapalı).
       ⚠️ `href="#"` DALI DURUYOR AMA ARTIK KULLANAN YOK (08-14): footer'daki
          "başa dön" gerçek bir `<button>` oldu (adres çubuğunu ve geçmişi
          kirletmesin diye), nav'daki logo da `href="/"` + kendi tıklama
          işleyicisine geçti. Dal emniyet payı olarak kalıyor; yeni bir
          `href="#"` eklenirse sert zıplamasın. Eski
          prototip sürümü `id === '#'` ise ERKEN ÇIKIYORDU, yani başa dön
          butonu bu motorun altında sert zıplardı.
       ⚠️ NAV PAYI DÜŞÜLÜYOR: globals.css'te `scroll-padding-top` var ve native
          çapa atlaması onu uyguluyor; biz elle taşıdığımız için aynı payı
          burada da düşmezsek hedef başlık yapışkan navigasyonun ALTINDA
          kalıyor.

       ⚠️⚠️ MUTLAK ÇAPALAR DA (`/#fiyat`) YAKALANIYOR. Nav ve footer alt
          sayfalara girince oradaki çıplak `#fiyat` bağlantıları ölüydü
          (o sayfada öyle bir bölüm yok) ve hepsi `/#fiyat`a çevrildi. Ama
          o hâliyle ANA SAYFADA da tam sayfa yeniden yükleme yapıyorlardı:
          tarayıcı `/`ye gidip sert zıplıyor, yumuşak kaydırma kayboluyordu.
          Aşağıdaki dal, hedef AYNI SAYFA ise (origin + pathname eşit) native
          gezinmeyi iptal edip aynı yumuşak taşımayı uyguluyor.
       ⚠️ KOŞULLAR DAR TUTULDU, GENİŞLETME: yalnız aynı origin + aynı pathname
          + BOŞ OLMAYAN hash. Hash'siz bağlantılar (ör. `<Link href="/">`)
          bilerek dışarıda — onları yakalamak gerçek gezinmeyi bozar.
          `target="_blank"`, indirme ve değiştirici tuşlu tıklamalar da elenir:
          kullanıcı yeni sekmede açmak isterken preventDefault etmek olmaz. */
    const tik = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const a = (e.target as HTMLElement | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!a) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;

      const ham = a.getAttribute("href");
      if (!ham) return;

      let id: string;
      if (ham.startsWith("#")) {
        if (ham === "#") {
          e.preventDefault();
          hedef = 0;
          basla();
          return;
        }
        id = ham;
      } else {
        let u: URL;
        try {
          u = new URL(ham, window.location.href);
        } catch {
          return;
        }
        if (u.origin !== window.location.origin) return;
        if (u.pathname !== window.location.pathname) return;
        if (u.hash.length < 2) return;
        id = u.hash;
      }

      let el: Element | null = null;
      try {
        el = document.querySelector(id);
      } catch {
        return; // `#` sonrası geçersiz seçici (ör. sayıyla başlayan id)
      }
      if (!el) return;
      e.preventDefault();
      const pay = parseFloat(getComputedStyle(doc).scrollPaddingTop) || 0;
      hedef = sinirla(el.getBoundingClientRect().top + window.scrollY - pay);
      basla();
    };

    window.addEventListener("wheel", tekerlek, { passive: false });
    window.addEventListener("scroll", kaydi, { passive: true });
    window.addEventListener("resize", boyut, { passive: true });
    document.addEventListener("click", tik);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("wheel", tekerlek);
      window.removeEventListener("scroll", kaydi);
      window.removeEventListener("resize", boyut);
      document.removeEventListener("click", tik);
      doc.style.scrollBehavior = oncekiDavranis;
    };
  }, []);

  return null;
}
