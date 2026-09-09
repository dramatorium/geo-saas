"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/* ——— KAYDIRMAYLA SÜRÜLEN VİDEOLARI iOS'TA GÖRÜNÜR KILMAK ———

   SORUN (kullanıcı 08-11'de iPhone Safari'de bildirdi): "aşağıya kaydırınca
   hero kayboluyor" ve "kurt videosu mobilde gözükmüyor".

   ⚠️⚠️ SEBEP: iOS Safari, HİÇ OYNATILMAMIŞ bir `<video>` öğesinde `currentTime`
      ataması yapıldığında o kareyi boyamıyor. Sitedeki üç video da (hero fonu,
      Odak'taki kurt, Capabilities) bilerek hiç `play()` edilmiyor; kareler
      doğrudan kaydırmadan sürülüyor. Masaüstü tarayıcılarda bu çalışıyor,
      WebKit'te çalışmıyor.
      Asıl yıkıcı kısım ikinci adım: ilk seek `poster`ı da KALDIRIYOR. Yani
      kullanıcı kaydırmaya başlayana kadar afiş duruyor, ilk seek'te afiş
      gidiyor ve yerine hiçbir şey gelmiyor. "Kaydırınca kayboluyor" tarifi
      birebir bu.

   ⚠️ `preload="auto"` BUNU ÇÖZMÜYOR. iOS Safari `preload`u büyük ölçüde yok
      sayar; veri gerçekten yalnız oynatma başlayınca iniyor. Yani "önce
      tamponla, sonra sür" yaklaşımı orada hiç kurulmuyor.

   ÇÖZÜM İKİ PARÇALI, İKİSİ DE ŞART:
     1) UYANDIRMA — video bir kez `play()` edilip hemen `pause()` ediliyor.
        `muted` + `playsInline` olduğu için iOS bunu kullanıcı hareketi
        istemeden kabul ediyor (iOS 10'dan beri). Bu hem veriyi indiriyor hem
        de karenin boyanacağı yüzeyi kuruyor; sonraki seek'ler görünür oluyor.
     2) UYANMADAN SEEK ETME — `hazir` false iken çağıran taraf `currentTime`e
        DOKUNMAMALI. Uyandırma başarısız olursa (aşağıya bak) tek doğru
        davranış poster'ı bozmadan bırakmak: hareketsiz ama GÖRÜNÜR bir sahne,
        bugünkü boşluktan iyi.

   ⚠️ BAŞARISIZLIK GERÇEK BİR İHTİMAL, `catch`i sadeleştirme: iOS Düşük Güç
      Modu'nda `play()` sessiz videoda bile `NotAllowedError` ile reddediliyor.
      Bu durumda `durum` "basarisiz" oluyor ve çağıran taraf durağan görsele
      düşebiliyor (HeroFon ve Capabilities öyle yapıyor).

   ⚠️⚠️ İLK RED SON SÖZ DEĞİL, TEK DENEMEYE GERİ DÖNME. Ölçüldü (08-11,
      Chromium): pencere gizliyken `innerWidth` 0 ve `play()` reddediliyor.
      Tek denemede pes eden bir sürüm, sekme arka planda açılan HER ziyaretçide
      videoyu kalıcı olarak durağan görsele düşürüyordu; yani düzeltmek istediği
      şeyin daha geniş bir hâlini üretiyordu.
      Şimdi ilk red "basarisiz" SAYILMIYOR: durum "bekliyor"da kalıyor (poster
      görünür olduğu için ekranda doğru şey duruyor) ve ilk kullanıcı hareketi
      ya da sekme görünür olması yeniden deneme tetikliyor. Bu iOS'ta da doğru
      davranış: Düşük Güç Modu'nda `play()` kullanıcı hareketinden SONRA
      izinli, yani kullanıcı sayfaya bir kez dokunduğunda video geliyor.
      "basarisiz" ancak kullanıcı hareketinden sonraki red ile veriliyor.

   ⚠️ KONUM GERİ ALINIYOR: `play()` videoyu bulunduğu yerden oynatmaya başlıyor
      ve `pause()` mikro görevde gelse de birkaç kare geçebiliyor. Uyandırma
      öncesi `currentTime` saklanıp sonra geri yazılıyor, yoksa sahne kaydırma
      konumundan bağımsız olarak birkaç kare ileri kaçmış başlıyor.

   ⚠️ `etkin` BAYRAĞI ŞART, hook'u koşulsuz çağırma: `<source>` basılmadan
      `play()` çağırmak "no supported source" ile reddediliyor ve durum
      gereksiz yere "basarisiz"e düşüyor. Odak ve Capabilities kaynağı
      IntersectionObserver ile geciktiriyor; bayrak o kapıyı takip etmeli. */

export type UyandirmaDurumu = "bekliyor" | "hazir" | "basarisiz";

export function useVideoUyandirma(
  video: RefObject<HTMLVideoElement | null>,
  etkin: boolean,
) {
  const [durum, setDurum] = useState<UyandirmaDurumu>("bekliyor");
  /* ⚠️ AYNI BİLGİ HEM STATE HEM REF, İKİSİ DE GEREKLİ VE BU TEKRAR DEĞİL:
        · state → render kararı (durağan görsele düşmek) buna bakıyor;
        · ref   → `useMotionValueEvent` geri çağrımı kaydırmanın her tikinde
                  çalışıyor ve orada bayat bir closure okumak, uyanmış videoda
                  seek'i sonsuza kadar kapalı bırakır. */
  const hazir = useRef(false);

  useEffect(() => {
    if (!etkin) return;
    const v = video.current;
    if (!v) return;

    let iptal = false;
    let hareketGordu = false; // kullanıcı sayfayla etkileşti mi
    /* ⚠️⚠️ UÇUŞTA TEK UYANDIRMA (2026-09-09 hata düzeltmesi; kullanıcı
       "bazen mobilde hero arka planı kendi kendine oynuyor" dedi).
       `hazir` ancak `await` BİTTİKTEN sonra true oluyor, yani bekleme
       süresince gelen her tetik (dokunma, tekerlek, sekme görünürlüğü)
       kapıdan geçip BİR `play()` daha çağırıyordu. Kaydırırken bunlar arka
       arkaya geliyor: A'nın `pause()`u ile B'nin `play()`i sıralandığında
       video PAUSE'dan sonra yeniden başlıyor ve B'nin sözü gecikirse (iOS'ta
       yeterli veri gelene kadar bekleyebiliyor) video serbestçe oynuyor.
       Belirti tam olarak "kendi kendine oynayan fon" ve ARADA BİR olması da
       yarışın doğası. */
    let ucusta = false;

    /* ⚠️ `once: true` YETMEZ, kendi elimizle sökmemiz gerekiyor: dinleyiciler
       ancak uyandırma BAŞARILI olunca kalkmalı, ilk redde değil. */
    const olaylar = ["pointerdown", "touchstart", "keydown", "wheel"] as const;

    const sok = () => {
      olaylar.forEach((o) => window.removeEventListener(o, tetikle));
      document.removeEventListener("visibilitychange", gorunurluk);
    };

    const uyandir = async () => {
      if (iptal || hazir.current || ucusta) return;
      ucusta = true;
      try {
        v.muted = true; // iOS: sessiz olmayan video hareketsiz oynatılamıyor
        const konum = v.currentTime;
        const soz = v.play();
        if (soz) await soz;
        if (iptal) return;
        v.pause();
        if (konum > 0) v.currentTime = konum;
        hazir.current = true;
        setDurum("hazir");
        sok();
      } catch {
        if (iptal) return;
        hazir.current = false;
        /* Kullanıcı zaten sayfaya dokunduysa red kalıcıdır (Düşük Güç Modu
           gibi); o hâlde çağıran tarafa durağan görsele düş sinyali ver. */
        if (hareketGordu) setDurum("basarisiz");
      } finally {
        /* ⚠️ `finally` ŞART: hata dalında da bırakılmalı, yoksa ilk redden
           sonra kapı kalıcı kapanır ve yeniden deneme mekanizması (dokunma /
           sekme görünürlüğü) hiç çalışmaz. */
        ucusta = false;
      }
    };

    /* ⚠️⚠️ UYANDIKTAN SONRA VİDEO ASLA OYNAMAZ, İKİNCİ HAT. Bu bileşenlerin
       sözleşmesi "kare kaydırmadan sürülür, `play()` edilmez". Uyandırma o
       sözleşmenin tek istisnası ve bittikten sonra hiçbir şey videoyu
       oynatmamalı. Yukarıdaki yarış kapatıldı ama tarayıcının kendi
       başlattığı bir oynatma (medya oturumu, arka plandan dönüş, iOS'un
       kendi sürdürme davranışı) hâlâ mümkün; bu dinleyici onu ANINDA
       durduruyor. Kaldırma: birinci hat delinirse belirti yine geri gelir. */
    const oynamayiDurdur = () => {
      if (hazir.current && !v.paused) v.pause();
    };
    v.addEventListener("play", oynamayiDurdur);
    v.addEventListener("playing", oynamayiDurdur);

    const tetikle = () => {
      hareketGordu = true;
      void uyandir();
    };
    const gorunurluk = () => {
      if (document.visibilityState === "visible") void uyandir();
    };

    olaylar.forEach((o) =>
      window.addEventListener(o, tetikle, { passive: true }),
    );
    document.addEventListener("visibilitychange", gorunurluk);

    void uyandir();
    return () => {
      iptal = true;
      sok();
      v.removeEventListener("play", oynamayiDurdur);
      v.removeEventListener("playing", oynamayiDurdur);
    };
  }, [video, etkin]);

  return { durum, hazir };
}
