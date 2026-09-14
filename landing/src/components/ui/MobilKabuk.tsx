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
 * ⚠️⚠️ RAKİP ÇAĞRILAR AYNI EKRANDA OLAMAZ. Çubuk yalnız ekranda başka bir ana
 *    eylem yokken görünüyor. GİZLENDİĞİ durumlar:
 *      · hero'nun ana düğmesi (`#hero-cta`) ekrandayken (asıl dönüşüm yolu o)
 *      · sayfa içi ana eylem düğmeleri ekrandayken: `data-ana-eylem` taşıyan
 *        öğeler; bugün Süreç listesinin altındaki ve ara çağrı bandındaki
 *        "Ücretsiz başla" (ikisi de 2026-09-13'te geldi)
 *      · kapanış kartı (`#kapanis`, `anlat/Cagri.tsx`) ekrandayken
 *      · sayfa sonundaki İletişim bölümü ekrandayken (o da kapanış çağrısı;
 *        ikisi üst üste binince hangisinin asıl olduğu belirsizleşiyor)
 *      · çerez bandı dururken (ikisi ekranın alt yarısını birden yiyor;
 *        08-11'de bandın hero CTA'sını örtmesi tam bu sınıf bir hataydı)
 *    ⚠️ 2026-09-13 GENİŞLETMESİ (denetim bulgusu). Kural "üç rakip" diye
 *       yazılmıştı: hero, İletişim, çerez bandı. Aynı gün kapanış kartı SSS'nin
 *       altına taşındı ve iki yeni ana düğme eklendi; hiçbiri izlenmediği için
 *       390x844'te üçünün düğmesi ekranın ortasındayken çubuk da AÇIKTI
 *       (ölçüldü, düzeltmeden önce: süreç düğmesi y 432-480, ara çağrı
 *       417-465, kart 433-481). Kuralın kendi gerekçesi (iki ana eylem aynı
 *       ekranda) ihlal edildiği için kural kullanıcıya ayrıca sorulmadan AYNI
 *       gerekçeyle genişletildi. Geri almak: `data-ana-eylem` gözcüsünü ve
 *       `#kapanis` satırını sil, iki düğmeden işareti kaldır.
 *       DÜZELTMEDEN SONRA ÖLÇÜLDÜ (390x844, Chromium, çerez bandı silinerek):
 *       üç düğme ekranın ortasındayken çubuk gizli; kart ile İletişim arası
 *       40px adımla tarandı, çubuğun açıldığı kare yok; Süreç düğmesi ekranın
 *       üstünden çıkınca çubuk geri geliyor, fiyat bölümünde açık (ekran
 *       görüntülerinde de görüldü).
 *    ⚠️ BEDELİ ÖLÇÜLDÜ (aynı gün, aynı ekran): sayfa 100px adımla tarandı
 *       (13.218px, 124 konum). Eski kuralla çubuk konumların %82'sinde açık
 *       kalırdı (geometriyle simülasyon); bugün %62'sinde açık (gerçek;
 *       simülasyon %60,5, iki konumluk fark gözcü gecikmesi). Yeni gizlemenin
 *       18 konumu iki işaretli düğme, 9 konumu kart.
 *       ⚠️ Kart bölümün TAMAMIYLA izlendiği için SSS başlığı ortadayken de
 *          çubuk gizli: bölümün boş üst dolgusu ekranın 26px içine girmişti.
 *          Yalnız iç kartı izlemek bu payı 72px (mobil `band-genis` üst
 *          dolgusu) kısaltır; kartın altı ile `#iletisim` kutusu arasında da
 *          yalnız 72px alt dolgu kalır, ekrandan çok kısa, yani çubuk arada
 *          yine açılmaz (hesap, tarayıcıda denenmedi).
 *    ⚠️ Fiyat kartlarının düğmeleri izlenmiyor: kural yazıldığında da
 *       sayfadaydılar ve listeye alınmamışlardı. Eklemek istersen önce sor;
 *       mobilde fiyat bölümü uzun ve çubuk o boyunca gizli kalır.
 *    ⚠️ YENİ BİR DÜĞMEYE İŞARET KOYARKEN ölç: işaretli her öğe ekrandayken
 *       çubuk çekiliyor, çok işaret çubuğu fiilen öldürür. Bugünkü açık pay
 *       yukarıda (%62); yeni işaretten sonra aynı taramayı tekrarla.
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

  /* durumlar ayrı ayrı tutuluyor, karar tek yerde veriliyor.
     ⚠️ HER GÖZCÜNÜN KENDİ REF'İ VAR: iki gözcü tek ref'i paylaşırsa sonra
        tetiklenen öncekinin değerini ezer ve çubuk yanlış anda açılır.
     ⚠️ `iletisimGorunur` 2026-09-13'e kadar `kapanisGorunur` adındaydı; o gün
        sayfaya ayrı bir kapanış kartı gelince adlar karışmasın diye değişti. */
  const heroGorunur = useRef(true);
  const iletisimGorunur = useRef(false);
  const kartGorunur = useRef(false);
  const anaEylemGorunur = useRef(false);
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
      setGorun(
        !heroGorunur.current &&
          !iletisimGorunur.current &&
          !kartGorunur.current &&
          !anaEylemGorunur.current &&
          !bantVar.current,
      );
    };

    /* HERO, ANA EYLEM, KAPANIŞ KARTI VE İLETİŞİM İZLEYİCİLERİ */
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
    izle("#iletisim", iletisimGorunur, 0.2);
    /* ⚠️ KAPANIŞ KARTI (2026-09-13). Kart SSS ile İletişim arasında, yani
       İletişim'in hemen üstündeki kapanış çağrısı; İletişim ile aynı
       gerekçeyle ama AYRI ref ile izleniyor (yukarıdaki not). Düğme değil
       bölümün tamamı izleniyor: kart ile İletişim art arda geliyor ve ikisinin
       arasında çubuk bir an açılıp kapanmasın. */
    izle("#kapanis", kartGorunur, 0);

    /* ⚠️ SAYFA İÇİ ANA EYLEM DÜĞMELERİ (2026-09-13). `data-ana-eylem` taşıyan
       bütün öğeler TEK gözcüyle izleniyor ve ekrandakiler bir kümede
       tutuluyor; çubuk ancak küme boşalınca açılabiliyor. Her öğe aynı ref'e
       ayrı ayrı yazsaydı, biri ekrandan çıkarken öteki hâlâ ekrandayken çubuk
       açılırdı.
       ⚠️ Eşik 0, hero düğmesiyle aynı: düğmenin bir pikseli bile ekrandaysa
          (çubuğun arkasında kalsa da) çubuk çekiliyor ve düğme açığa çıkıyor. */
    const eylemler = document.querySelectorAll("[data-ana-eylem]");
    if (eylemler.length) {
      const ekrandakiler = new Set<Element>();
      const g = new IntersectionObserver(
        (girisler) => {
          for (const giris of girisler) {
            if (giris.isIntersecting) ekrandakiler.add(giris.target);
            else ekrandakiler.delete(giris.target);
          }
          anaEylemGorunur.current = ekrandakiler.size > 0;
          karar();
        },
        { threshold: 0 },
      );
      eylemler.forEach((el) => g.observe(el));
      gozculer.push(g);
    }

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
      gozculer.forEach((g) => g.disconnect());
      mo.disconnect();
    };
  }, [masaustu]);

  if (masaustu) return null;

  return (
    <>
      {/* ⚠️ KAYDIRMA İLERLEME ÇUBUĞU KALDIRILDI (2026-09-09 kullanıcı isteği).
          Nav'ın altına yapışan 2px'lik bir şeritti. Geri istenirse eski
          kuralını da hatırla: çubuk nav'ın ÜSTÜNE konmuyordu, çünkü nav'ın
          hapı yuvarlak ve şerit kenardan taşıyordu.
          ⚠️ `oran` hesabı ve ona bağlı kaydırma dinleyicisi de gitti; geri
             eklerken ikisini birlikte düşün. */}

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
              (`Nav.tsx`): etiket ne diyorsa oraya gitmeli.
              NOT (2026-09-14): kural artık HEDEFTE de karşılanıyor. Etiket
              "Ücretsiz başla" diyordu ama düğme `/#hero`ya gidiyordu; kayda
              ulaşmak ikinci bir dokunuş istiyordu (ziyaretçi değerlendirmesi,
              sentez 4.10). Düğme hero'nun ana düğmesiyle aynı yere gidiyor:
              `/register` (Hero.tsx, `#hero-cta`). */}
          <b className="block text-sm leading-tight font-semibold text-t1">
            Ücretsiz başla
          </b>
          {/* ALT SATIR DEĞİŞTİ (2026-09-14). Eskisi "Ödeme gerekmez · 2 dakikada
              sonuç" idi. "2 dakikada" ölçümle çelişiyordu: tarama uçtan uca
              p95 2.026 sn, yaklaşık 34 dk (services/observability/slo.js:62);
              üstelik masaüstünde hiçbir yerde geçmiyordu.
              Yeni satırın dayanakları:
                · "İlk ölçüm ücretsiz": ücretsiz kademe ömür boyu 1 ölçüm
                  (landing/src/lib/paketler.ts:99; config/plans.js:213-214,
                  manualScans 1 + LIFETIME), kartın düğmesi /register
                  (paketler.ts:62).
                · "kart istenmez": kayıt sihirbazında Ödeme adımı YALNIZ paket
                  seçilince var, ücretsiz kayıtta yok
                  (panel/00-cekirdek.js:1076-1083).
              Geri almak için eski satırı yaz, ama "2 dakikada" iddiasını geri
              getirme. */}
          <span className="block text-[0.6875rem] text-t4">
            İlk ölçüm ücretsiz &middot; kart istenmez
          </span>
        </div>
        {/* ⚠️ MAVİ HAP (2026-09-13, onaylı plan: "tek ana düğme rengi").
            Beyazdan kırık beyaza gradyanlı, 10px köşeli bir düğmeydi; sayfadaki
            tek 10px köşe oydu (ölçüldü: 74,2x44px, 390px). Renk ve şekil
            Hero'daki ana düğmeyle aynı; boy, dolgu ve punto değişmedi.
            Kontrast (hesap): beyaz etiket mavide 4,70:1, hap `bg-deep`
            çubukta 3,91:1 ayrışıyor.
            ⚠️ Hedef (`/#hero`) ve etiket bu turda DEĞİŞMEDİ, yalnız görünüş.
            NOT (2026-09-14): hedef `/#hero` idi, `/register` oldu (yukarıdaki
            etiket notu). Görünüş değişmedi. Geri almak için href="/#hero". */}
        <a
          href="/register"
          tabIndex={gorun ? undefined : -1}
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-mavi px-[18px] text-[0.9375rem] font-semibold text-white transition-colors duration-200 hover:bg-mavi-parlak"
        >
          Başla
        </a>
      </div>

      {/* SAYFA SONU PAYI (2026-09-14, ziyaretçi değerlendirmesi, sentez 4.10).
          Sabit çubuk sayfanın en altında footer'daki "Sayfanın başına dön"
          düğmesinin (Footer.tsx:438, akışta, sabit değil) üstüne biniyordu.
          09-14 ölçümü, 390x844 Chromium, güvenli alan 0: düğme y 736-780,
          çubuk 779'da başlıyor (1px örtüşme); iPhone'da güvenli alan çubuğu
          uzattığı için örtüşme büyüyor. Bu boşluk akışta ve page.tsx'te
          Footer'dan SONRA render oluyor, yani sayfanın en altına çubuğun boyu
          kadar pay ekliyor: pt-2.5 + min-h-11 + pb-2.5 + 1px kenarlık = 65px;
          4.25rem = 68px, üstüne aynı güvenli alan.
          `lg:hidden` ŞART: bileşen sunucuda masaustu=false ile render
          ediliyor, sınıfsız boşluk masaüstünde ilk boyamada da basılırdı.
          Zemin footer'ın iç yüzeyiyle aynı (#242427, Footer.tsx:160):
          zeminsiz bırakılınca sayfa zemini (#1b1b1e) footer'ın altında ayrı
          bir şerit olarak görünür. Footer'ın rengi değişirse burayı da değiştir.
          Geri almak için bu div'i sil. */}
      <div aria-hidden className="h-[calc(4.25rem+env(safe-area-inset-bottom))] bg-[#242427] lg:hidden" />
    </>
  );
}
