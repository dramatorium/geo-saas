"use client";

import { Golge } from "@/components/ui/Golge";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import { ENGINES } from "@/components/ui/EngineLogos";
import { REHBERLER } from "@/lib/rehberler";
import { useScrubSpring } from "@/lib/motion";
import { useVideoUyandirma } from "@/lib/videoUyandirma";

/**
 * ODAK — kayan metin + ekranın ortasında SABİT netlik bandı + kurt + motor şeridi.
 *
 * Kullanıcı tarifi: "yazı aşağıya kaydırınca diğer yazılar geliyor bu arada ama
 * üst ve alt blurlu oluyor ortası bulursuz" — yani kelimeler tek tek AYDINLANMIYOR;
 * metin bloğu kayıyor ve ekranın ortasındaki banda giren satır netleşiyor.
 *
 * ⚠️ NASIL KURULDU (iki kopya, tek maske):
 *      · alt katman: aynı metin, SABİT yarıçaplı blur, aria-hidden
 *      · üst katman: aynı metin keskin, ekranın ORTASINA maskeli
 *    İkisi birlikte kayıyor, maske ekrana sabit. Hangi satır bandın içindeyse o
 *    keskin görünüyor.
 * ⚠️ backdrop-filter DENEME. Ata elemanda opacity<1, filter ya da mask-image
 *    varsa sessizce ölüyor; bu sayfanın çekilme deseni (HeroSahne) tam
 *    olarak o üçünü kullanıyor. Sabit yarıçaplı kopya + hareketli maske tek
 *    ata-korumalı yol.
 * ⚠️ Blur DEĞERİ animasyonlanmıyor, sabit. HeroSahne'de blur bilerek reddedildi
 *    ama oradaki blur her karede DEĞİŞİYORDU; burada katman bir kez rasterlenip
 *    yalnız ötelenıyor, maliyeti compositor'da.
 *
 * ⚠️ SÖNÜK METNİN OPAKLIĞI 0,5'İN ALTINA İNMESİN. Ölçüldü (#1b1b1e üstünde,
 *    --color-t1): 0,45 → 4,24:1 · 0,47 → 4,48:1 · 0,50 → 4,91:1. WCAG AA eşiği
 *    (4,5:1) 0,48'de geçiliyor. Referanstaki "neredeyse görünmez" alt satırlar
 *    bu zeminde okunmaz metin demek olurdu.
 *
 * ⚠️ KURT: kaydırmaya bağlı, OTOMATİK OYNAMAZ — hero fonuyla aynı desen.
 *    Hareket dizisi (kullanıcı tarifi): başını METNE çevirir → parmağıyla
 *    metni gösterir → başını kameraya döndürüp bize bakar → kafa sallar.
 *    ⚠️ GÖVDE DÖNMÜYOR, yalnız baş ve bir kol. İlk klipte gövde de dönüyordu
 *       ve sonunda kurt profilden görünüyordu; prompt'ta "chest and body
 *       squarely facing the camera" ile sabitlendi.
 *    ⚠️ Kamera kilitli, yakınlaştırma yok (kullanıcı şartı) — ÖLÇÜLDÜ: öznenin
 *       yüksekliği klip boyunca 216–220px (sapma %1,8). Merkez x'in 108→88
 *       kayması kamera değil, uzanan koldur; kutu genişliğiyle karıştırma.
 *    ⚠️ Kurt SAĞDA, metin SOLDA. "Metni göstersin" demek, karakterin KENDİ
 *       sağına (ekranda SOLA) dönmesi demek. Yeniden üretirsen yönü karıştırma;
 *       ters çevirirsen kurt boşluğu gösterir.
 * ⚠️ mix-blend-lighten ŞART. Klip SAF SİYAH zeminli; sayfa zemini #1b1b1e.
 *    Düz konsa siyah bir dikdörtgen olarak ayrışırdı. `lighten` her kanalda
 *    max(zemin, kaynak) aldığı için siyah zemin sayfa rengine düşüyor, kurt
 *    (daha açık) görünüyor — kutunun kenarı tamamen kayboluyor.
 */

/* ⚠️ METİN ÜÇ AJANIN YAZDIĞI ÜÇ ADAYDAN SEÇİLDİ, dürüstlük filtresinden geçti.
   Elenen iddialar ve GEREKÇELERİ (aynı hataya düşme):
     · "Onları sitende biz yayına alıyoruz" — Pricing MATRIX'te "Yapısal sinyal
       deploy" satırının Ücretsiz sütunu "—"; koşulsuz yazmak fiyat tablosuyla
       çelişiyordu.
     · "Motorlar siteni yeniden tarayınca aynı soruları tekrar soruyoruz" —
       otomatik yeniden ölçüm ima ediyor; Ücretsiz'de "1 manuel tarama".
     · "Bir motor yanıt vermediğinde eksik kaldığını söyleriz" — sayfada
       karşılığı YOK, doğrulanmamış ürün davranışı.
     · "Bu işte iddia çok, ölçüm az" — ölçülmemiş pazar iddiası.
   Kalan metin TEK BİR ürün vaadi vermiyor, yalnız problemi kuruyor. Buraya
   vaat EKLEME.
   ⚠️ "SEKİZ MOTOR, SEKİZ AYRI CEVAP" SATIRI ARTIK YOK (2026-08-25 kısaltması).
      Bir zamanlar bu bölümün tek SOMUT iddiasıydı ve karşılığı ScanChat'teki
      ENGINE_HITS'ti ("8 motordan 2'sinde anılıyorsun", motor motor); ScanChat
      kullanıcı isteğiyle sayfadan çıkınca iddia doğrulanmamış kaldı, sonra
      metin kısaltmasıyla cümle de gitti. Bugün metin motor SAYISI iddia
      etmiyor; sayı yalnız aşağıdaki logo şeridinde, o da `ALL_ENGINES` ile
      nöbetçiye bağlı.
      ⚠️ Motor bazında bir ÖLÇÜM geri gerekirse en ucuz yol ScanChat'i geri
         açmak; cümleyi metne geri koymak tek başına yine doğrulanmamış bir
         iddia olur. */
/* ⚠️ `p: true` = PARAGRAF BAŞI (2026-08-24, yalnız mobil için okunuyor).
   Neden veriye yazıldı: bir tur `v: true`dan (VURGU) türetilmeye çalışıldı ve
   yanlış çıktı — iki ardışık vurgulu satır cümlenin ORTASINDAN bölünüyordu
   ("her yerde görünür" / "olduğunuz anlamına gelmiyor"). Vurgu ile paragraf
   ayrı şeyler; paragraf editoryal bir karar, veriden türetilemez.
   ⚠️ Masaüstünü ETKİLEMİYOR: sabitlenmiş sahnede satırlar zaten tek tek
      akıyor, `p` orada hiç okunmuyor. */
const CUMLELER: { t: string; v?: boolean; p?: boolean; imza?: boolean }[][] = [
  /* ⚠️ `p: true` = PARAGRAF BAŞI (yalnız mobil dalı okuyor).
     ⚠️ `v: true` = VURGU (tam opaklık); `p` ile KARIŞTIRMA. Bir tur paragraf
        `v`den türetilmeye çalışıldı ve cümleleri ortasından böldü.
     ⚠️ `imza: true` = mobilde ölçek sıçraması. SAYFADA BİR TANE.

     ⚠️⚠️ 2026-08-25: METİN KISALTILDI (kullanıcı: "bunu özet hale getir
        kısalt"). 42 satır → 18, 1.706 → ~830 karakter.
        Ne çıkarıldı: aynı fikrin ikinci ve üçüncü tekrarları.
          · "Onuncu sıradaysanız bile hâlâ bir şansınız vardır" + "kullanıcı
            biraz daha aşağı iner, farklı sonuçlara bakar" + "ve sizi
            bulabilir" → TEK satır
          · "Biraz daha kaydırınca karşınıza çıkacağınız bir alan yok" —
            "İkinci sayfa yok" ile aynı şeyi söylüyordu
          · "siz de bunu ölçmüyorsanız … bilmiyorsunuz" — ürünün işi zaten bu,
            sayfanın geri kalanı söylüyor
          · "Perplexity sizi kaynak gösterebilir, başka bir yapay zekâ hiç
            bahsetmeyebilir" — ChatGPT/Gemini örneği yeterli
          · AEO tanımı ve "SEO arama motorlarında görünür olmanıza yardımcı
            olur" — GEO tanımı kalıyor, tanım listesi değil
          · "Artık soru sadece şu değil: Google'da kaçıncı sıradayız?" —
            karşıt soru zaten "Asıl soru"da ima ediliyor
        Ne KORUNDU: argümanın her adımı (liste vs tek cevap → görünmezlik →
        platform farkı → SEO yetmez → GEO → kapanış).
     ⚠️ SATIR SONLARI SABİTLENMİŞ SAHNE İÇİN: her öğe masaüstünde tek satır.
        Yeni satır yazarken 46rem'lik kapta tek satıra sığdığını kontrol et,
        yoksa sarıp `satirBoy` ortalamasını bozuyor. */
  [{ t: "Google\u2019da görünmek başka, ", p: true }, { t: "yapay zekânın cevabında yer almak başka", v: true }, { t: "." }],
  [{ t: "Google bir liste verir; onuncu sıradaysanız bile", p: true }],
  [{ t: "kullanıcı aşağı iner ve sizi bulabilir." }],
  [{ t: "Yapay zekâda durum farklı: ", p: true }, { t: "tek bir cevap verir", v: true }, { t: "," }],
  [{ t: "o cevapta yalnız birkaç marka öne çıkar." }],
  [{ t: "Markanız orada değilse, geride değilsiniz.", p: true }],
  [{ t: "Görünmüyorsunuz", v: true, p: true, imza: true }, { t: "." }],
  [{ t: "İkinci sayfa yok", v: true, p: true }, { t: ". Kullanıcı sizi" }],
  [{ t: "görmediğini bile bilmiyor." }],
  [{ t: "Üstelik her platformun cevabı aynı değil.", p: true }],
  [{ t: "ChatGPT sizi önerebilir, Gemini önermeyebilir." }],
  [{ t: "Yani bir yerde görünür olmak, " }, { t: "her yerde", v: true }],
  [{ t: "görünür olduğunuz anlamına gelmiyor", v: true }, { t: "." }],
  [{ t: "Bu yüzden bugün sadece SEO yeterli değil", v: true, p: true }, { t: "." }],
  [{ t: "GEO, markanızı yapay zekâ cevaplarında görünür ve" }],
  [{ t: "referans verilebilir hâle getirir." }],
  [{ t: "Asıl soru: ", p: true }, { t: "yapay zekâ bizi görüyor mu?", v: true }],
  [{ t: "Cevabı: " }, { t: "\u201cOkami ile evet.\u201d", v: true }],
];

/* ⚠️ `CUMLELER`den paragraf grupları (yalnız mobil dalı okuyor). Modül
   düzeyinde bir kez hesaplanıyor; veri sabit, her render'da kurmanın
   anlamı yok. */
type Satirlar = (typeof CUMLELER)[number];
const PARAGRAFLAR: Satirlar[][] = CUMLELER.reduce<Satirlar[][]>((gruplar, satir) => {
  if (satir[0]?.p === true || gruplar.length === 0) gruplar.push([satir]);
  else gruplar[gruplar.length - 1].push(satir);
  return gruplar;
}, []);

/* Netlik bandı — ekranın ortasında. Yüzdeler bilerek geniş: dar bir bant
   satırları tek tek "yakıp söndürüyor", geniş bant okuma ritmini bozmuyor. */
const BANT =
  "linear-gradient(to bottom, transparent 18%, #000 36%, #000 64%, transparent 82%)";

/* ⚠️ BULANIK KOPYA BANDIN TERSİYLE MASKELENİYOR — GLOW'UN ÇÖZÜMÜ BU.
   Önce bulanık katman bandın ALTINDA da tam güçteydi; keskin metinle üst üste
   gelince her harfin çevresinde hale oluşuyordu ve kullanıcı bunu "yazı glow
   oluyor" diye bildirdi. Artık iki katman BİRBİRİNİ DIŞLIYOR: bandın içinde
   yalnız keskin kopya, dışında yalnız bulanık kopya görünüyor.
   ⚠️ Yüzdeler BANT ile birebir aynı olmak zorunda. Kaydırırsan geçiş bölgesinde
      ya çift görüntü (glow geri gelir) ya da boşluk oluşur. */
const SONUM =
  "linear-gradient(to bottom, #000 18%, transparent 36%, transparent 64%, #000 82%)";

/* ⚠️ SATIR ÖLÇEĞİ — kullanıcı: "metnin üstü küçük ortası normal altı küçük".
   Her satır ekran merkezine olan uzaklığına göre küçülüyor: bandın içinde 1,0,
   uzaklaştıkça 0,74. Bir satır alttan girerken küçük, bandın içinde tam boy,
   üstten çıkarken yine küçük.
   ⚠️ BU İKİSİ MODÜL DÜZEYİNDE OLMAK ZORUNDA, Odak()'ın İÇİNDE DEĞİL. İçeride
      tanımlanırsa her render'da YENİ BİR BİLEŞEN TİPİ doğuyor; React eskisini
      unmount edip yenisini mount ediyor, yani hook'lu satırlar her karede
      sıfırlanıyor. Bileşeni içeride tanımlamak burada sessiz bir hata.
   ⚠️ transformOrigin sol kenar: ortadan ölçeklenirse satırlar sağa sola oynuyor
      ve sol hizalı blok titriyor gibi duruyor. */
function Satir({
  y,
  vh,
  ust,
  boy,
  masaustu,
  paragrafBasi,
  children,
}: {
  y: MotionValue<number>;
  vh: number;
  ust: number;
  boy: number;
  masaustu: boolean;
  paragrafBasi: boolean;
  children: React.ReactNode;
}) {
  const uzaklik = useTransform(y, (v) => Math.abs(v + ust + boy / 2 - vh / 2));
  const scale = useTransform(uzaklik, [0, vh * 0.44], [1, 0.74], { clamp: true });

  /* ⚠️⚠️ MOBİLDE ÖLÇEKLEME YOK. Bu satır-satır büyütme, sabitlenmiş sahnede
     "ekranın ortasındaki satır net" etkisinin parçası. Mobilde sahne
     sabitlenmiyor (aşağıdaki `masaustu` notu), o yüzden ölçek de anlamsız:
     kaydırmayan bir bloğun satırları rastgele boyutta görünürdü.
     ⚠️ Hook'lar KOŞULSUZ çağrılıyor, yalnız SONUÇ kullanılmıyor; koşullu
        hook React'te yasak. */
  if (!masaustu) {
    /* ⚠️ MOBİLDE PARAGRAF RİTMİ. `CUMLELER` sabitlenmiş sahne için SATIR
       SATIR yazılmış; her satırı ayrı `<p>` basınca mobilde duvar gibi
       okunuyordu (ölçüldü: 43 ardışık satır, aralarında boşluk yok).
       Paragrafı veriden çıkarıyoruz: `v: true` taşıyan satırlar konu
       cümlesi, yani yeni paragrafın başı. İlk satır hariç önüne boşluk
       giriyor. Veriyi yeniden yazmaya gerek kalmıyor. */
    return <p className={`text-t1${paragrafBasi ? " mt-5 first:mt-0" : ""}`}>{children}</p>;
  }

  return (
    /* ⚠️ will-change-transform ŞART, süs değil. Her satırın `scale`i her karede
       değişiyor ve o olmadan tarayıcı satırları HER KARE yeniden rasterliyor.
       ÖLÇÜLDÜ (1512x900 dpr2, 2,05sn kaydırma): raster 292-352ms — sayfanın
       temel bölümlerinin 20 katı. will-change ile raster 8ms, GPU 397 → 53ms. */
    <motion.p
      style={{ scale, transformOrigin: "left center" }}
      className="text-t1 will-change-transform"
    >
      {children}
    </motion.p>
  );
}

function Metin({
  y,
  masaustu,
  vh,
  satirBoy,
  blokRef,
  satirlarRef,
}: {
  y: MotionValue<number>;
  masaustu: boolean;
  vh: number;
  satirBoy: number;
  blokRef?: React.Ref<HTMLDivElement>;
  satirlarRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={blokRef}
      /* ⚠️ 08-08: punto bir kademe küçüldü (kullanıcı: "yazıları biraz daha
         küçük yapsana hızlı geçmek için"). Ölçüm — 1400px'te 28,7px → 25,2px,
         390px'te 18,4px → 16,4px.
         ⚠️ 08-11: kullanıcı "bu yazıyı küçült" dedi, İKİNCİ kademe indirildi:
            `clamp(1.02rem,1.8vw,1.58rem)` → `clamp(0.95rem,1.6vw,1.4rem)`.
            Ölçüm — 1440px'te 25,3px → 22,4px (%11), 390px'te 16,3px → 15,2px (%7).
         ⚠️⚠️ 08-11 (2): kullanıcı "daha da küçült" dedi, ÜÇÜNCÜ kademe:
            `clamp(0.9rem,1.42vw,1.25rem)`. Ölçüm — 1440px'te 22,4px → 20,0px,
            375px'te 15,2px → 14,4px. Başlangıçtan bu yana masaüstünde toplam
            28,7px → 20,0px (%30 düşüş).
            ⚠️ ALT SINIR 0,9rem = 14,4px VE DAHA AŞAĞI İNME. Burası dekoratif
               değil OKUNAN bir anlatı bölümü; 14px altı mobilde gövde
               metninin belirgin altına düşer. Kullanıcı yine "küçült" derse
               doğru hamle punto değil: ya satır sayısını azalt (metnin
               tekrar eden orta bölümü) ya da kap yüksekliğini kısalt.
         ⚠️⚠️ PUNTOYU KÜÇÜLTMEK TEK BAŞINA BÖLÜMÜ HIZLANDIRMAZ. Metnin yolu
            ÖLÇÜLEN metin yüksekliğinden hesaplanıyor ama kabın yüksekliği
            (`h-[...svh]`) sabit; yani yazı küçülünce aynı kaydırma boyunca
            daha yavaş akar. Hız için kap yüksekliği de kısaltıldı — ikisi
            birlikte değişmeli, birini oynatırsan diğerine bak. */
            /* ⚠️ MOBİLDE PUNTO GÖVDE BOYUNA ÇIKTI. Aşağıdaki 0,9rem alt sınırı
         SABİTLENMİŞ SAHNE için yazılmıştı: orada satırlar ekranın ortasında
         büyüyor, küçük taban punto o yüzden kabul edilebilirdi. Mobilde
         sahne yok, satır normal gövde metni; 14,4px ürünün kendi gövde
         ölçüsünün (16px) altında kalıyordu. `lg:` değerlerine DOKUNULMADI. */
      className="font-display text-[1.0625rem] leading-[1.62] font-semibold tracking-[-0.015em] lg:text-[clamp(0.9rem,1.42vw,1.25rem)] lg:leading-[1.5]"
    >
      <div ref={satirlarRef}>
        {masaustu
          ? CUMLELER.map((satir, i) => (
              <Satir
                key={i}
                y={y}
                vh={vh}
                ust={i * satirBoy}
                boy={satirBoy}
                masaustu
                paragrafBasi={false}
              >
                {satir.map((par, j) => (
                  <span key={j} className={par.v ? "" : "opacity-55"}>
                    {par.t}
                  </span>
                ))}
              </Satir>
            ))
          : /* ⚠️⚠️ MOBİLDE SATIRLAR PARAGRAFA AKITILIYOR.
               `CUMLELER` sabitlenmiş sahne için SATIR SATIR yazılmış: her
               öğe ekranda tek satır olsun diye bölünmüş. Mobilde bunları
               tek tek `<p>` basmak metni "ChatGPT sizi önerebilir," /
               "Gemini önermeyebilir." gibi kesik kesik gösteriyordu, yani
               düzyazı değil liste gibi okunuyordu.
               Burada `p: true` sınırlarına göre gruplanıp HER GRUP TEK
               PARAGRAF olarak basılıyor; satırlar doğal sarıyor.
               ⚠️ Satır arasına boşluk ELLE ekleniyor: kaynak metinlerin
                  sonunda boşluk yok, birleştirince kelimeler bitişiyordu.
               ⚠️ Masaüstü dalı DEĞİŞMEDİ; oradaki tek-satır-tek-`<p>` yapısı
                  `Satir`in ölçek hesabının temeli. */
            PARAGRAFLAR.map((grup, gi) => (
              /* ⚠️ İMZA ANI (2026-08-24, prototipten): "Görünmüyorsunuz."
                 paragrafı ölçek sıçraması yapıyor. Sayfanın ARGÜMANI bu
                 bölümde ve o cümle argümanın çivisi; başka hiçbir yerde bu
                 boy YOK, ikinci kez kullanılırsa ikisi de sıradanlaşır.
                 ⚠️ Boy `10vw` ile SINIRLI, gözle değil ÖLÇÜMLE: prototipte
                    13vw denendi ve 320/390/428px'te kelime kaba sığmayıp
                    KESİLİYORDU (Türkçede tek kelime 16 harf olabiliyor ve
                    bölünmüyor). Üstelik `overflow-x: clip` taşmayı gizliyor,
                    yani denetim temiz görünüp tasarım bozuk kalıyordu. */
              <p
                key={gi}
                className={
                  grup[0]?.[0]?.imza
                    ? "mt-6 font-display text-[clamp(1.85rem,10vw,3rem)] leading-none font-semibold tracking-[-0.042em] text-t1"
                    : "text-t1 mt-5 first:mt-0"
                }
              >
                {grup.map((satir, i) =>
                  satir.map((par, j) => (
                    <span key={`${i}-${j}`} className={par.v ? "" : "opacity-55"}>
                      {par.t}
                      {j === satir.length - 1 && i < grup.length - 1 ? " " : ""}
                    </span>
                  )),
                )}
              </p>
            ))}
      </div>

      {/* ——— MOTOR ŞERİDİ ———
          ⚠️ EKRANIN DİBİNE SABİT DEĞİL, METNİN İÇİNDE. Önce `absolute bottom-0`
             idi; kullanıcı "bunları şu yazının tam altına al" dedi. Metnin
             parçası olunca hem bölümün argümanının görsel karşılığı oluyor,
             hem netlik bandından o da geçiyor.
          ⚠️ RENKSİZ: `grayscale` + düşük opaklık (kullanıcı isteği).
          ⚠️ 640px ALTINDA YALNIZ İKON. Ölçüldü: 6 logo + ad tek satırda 533,9px
             istiyor, 390px ekranda 342px var. Liste 8'e çıkınca ölçüm yeniden
             yapıldı: kap `flex-wrap`, yani ad gösterilse sarardı; kural yine de
             KORUNDU çünkü sararsa şerit üç satıra çıkıp metnin altında bir blok
             oluyor.
          ⚠️⚠️ ADLAR `sr-only sm:not-sr-only` İLE GİZLENİYOR, `hidden` İLE DEĞİL.
             `hidden` = `display:none`, yani dar ekranda motor adları ERİŞİLEBİLİRLİK
             AĞACINDAN DA düşüyordu: ekran okuyucu kullanıcısı şeritten hiçbir şey
             duymuyordu. `sr-only` görsel olarak aynı şeyi yapıyor ama adı okutuyor.
          ⚠️ `kisa` TAŞIYAN İKİ SATIR (Google AI Overviews / AI Mode) DAR EKRANDA
             DA YAZI GÖSTERİYOR: ikisi aynı Google işaretini paylaşıyor ve işaret
             tek başına hangisi olduğunu söylemiyor. Gerekçesi EngineLogos.tsx'te. */}
      <ul className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 sm:gap-x-9">
        {ENGINES.map((e) => (
          /* ⚠️⚠️ HOVER EFEKTİ (2026-09-19 kullanıcı isteği): şerit duruyorken
             renksiz ve soluk (o karar 08-28'de verildi, bozulmadı); imleç bir
             motorun ÜSTÜNE gelince O motor kendi markasının rengine dönüyor ve
             tam opaklığa çıkıyor.
             ⚠️ `grayscale-0` VE `opacity-100` BİRLİKTE gerekiyor: ikisi ayrı
                filtre, yalnız birini geri almak yarı soluk renkli bir logo
                bırakıyor.
             ⚠️ ETKİ TEK ÖĞEDE, şeridin tamamında DEĞİL (`group-hover` değil
                `hover:`): sekiz logonun birden renklenmesi 08-28'deki "renksiz
                şerit" kararını fiilen iptal ederdi.
             ⚠️ `transition-*` ile süre verildi; ani renk sıçraması dikkat
                çekmek yerine hata gibi okunuyor.
             ⚠️ DOKUNMATİKTE HOVER YOK ve bu sorun değil: efekt süs, bilgi
                taşımıyor. Bilgi taşısaydı dokunmatik için ayrı yol gerekirdi. */
          <li
            key={e.name}
            className="inline-flex items-center gap-2 text-sm font-normal text-t3 opacity-45 grayscale transition-[opacity,filter,color] duration-300 ease-out hover:text-t1 hover:opacity-100 hover:grayscale-0"
          >
            <span className="grid size-[20px] shrink-0 place-items-center">{e.icon}</span>
            {/* ⚠️ Kısa etiket `aria-hidden`: tam ad hemen altındaki `sr-only`
                kalemde zaten okunuyor, ikisi birden okunsa "AI Mode Google AI
                Mode" diye çift anons olurdu. */}
            {e.kisa ? (
              <span aria-hidden className="sm:hidden">
                {e.kisa}
              </span>
            ) : null}
            <span className="sr-only sm:not-sr-only">{e.name}</span>
          </li>
        ))}
      </ul>

      {/* ——— DEVAMINI OKU ———
          ⚠️ 2026-08-28 (kullanıcı, sayfa 6): "hatta en alta Blogların
             linkinide ekleyebilirsin."
          ⚠️ Slug'lar `lib/rehberler.ts`ten ELLE seçildi, otomatik değil:
             18 rehberin yalnız üçü bu bölümün konusunu (GEO nedir · SEO'dan
             farkı · nasıl ölçülür) sürdürüyor. Hepsini listelemek "kısa
             tutmaya çalış" isteğiyle çelişirdi.
          ⚠️ Başlıkları da elle yazmadım: `REHBERLER`den okunuyor, yoksa
             rehberin adı değişince burası sessizce eskir. Slug bulunamazsa
             bağlantı hiç basılmıyor (aşağıdaki `filter`). */}
      <ul className="mt-10 flex flex-col gap-1 border-t border-line pt-6">
        {["geo/geo-nedir", "seo/seo-ve-geo", "geo/yapay-zeka-gorunurlugu"]
          .map((slug) => REHBERLER.find((r) => r.slug === slug))
          .filter((r): r is NonNullable<typeof r> => Boolean(r))
          .map((r) => (
            <li key={r.slug}>
              <a
                href={`/${r.slug}`}
                className="group inline-flex min-h-11 items-center gap-2 text-sm text-t2"
              >
                {r.baslik}
                <span
                  aria-hidden
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  &rarr;
                </span>
              </a>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function Odak() {
  const kap = useRef<HTMLElement>(null);

  /* ——— KURT KLİBİNİ GÖRÜNÜRLÜĞE BAĞLA (08-09) ———
     ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR: `kurt.mp4` 0,7 MB ve bu bölüm sayfanın çok
        aşağısında, ama video ANA SAYFA AÇILIR AÇILMAZ iniyordu (masaüstü ilk
        yük listesinde ölçüldü). Mobile de açınca aynı erken indirme oraya da
        taşınacaktı.
     ⚠️ `preload="none"` ÇÖZÜM DEĞİL: kare sürme akıcı olsun diye `auto`
        ŞART (aşağıdaki nota bak). Bu yüzden geciken şey `<source>`un
        KENDİSİ — kaynak basılmadan tarayıcının indirecek bir şeyi yok.
     ⚠️ `rootMargin` bir ekran: kullanıcı bölüme varmadan tamponlansın,
        yoksa ilk kareler gelmiyor ve sahne donuk açılıyor. */
  const [kurtYakin, setKurtYakin] = useState(false);
  useEffect(() => {
    const el = kap.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setKurtYakin(true);
      return;
    }
    const g = new IntersectionObserver(
      (girdiler) => {
        if (girdiler.some((x) => x.isIntersecting)) {
          setKurtYakin(true);
          g.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    g.observe(el);
    return () => g.disconnect();
  }, []);
  const metinRef = useRef<HTMLDivElement>(null);
  const satirlarRef = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduce = useReducedMotion();

  const [vh, setVh] = useState(0);
  const [metinBoy, setMetinBoy] = useState(0);
  const [satirBoy, setSatirBoy] = useState(40);
  const [genis, setGenis] = useState(0);

  /* ⚠️⚠️ MOBİLDE SABİTLENMİŞ SAHNE YOK (2026-08-24).
     ÖLÇÜLDÜ (iPhone 13): bu bölüm 3.785px = 4,5 EKRAN yer kaplıyordu ve
     bunun %82'si (3.121px) hiçbir şey göstermiyordu — sahne 664px'te sabit
     duruyor, kalan yükseklik yalnız satır-satır ölçekleme animasyonunu
     sürmek için ayrılmış kaydırma mesafesiydi. Parmakla dört ekran kaydırıp
     üç cümle okumak mobilde en pahalı bölüm buydu.
     Mobilde bölüm artık NORMAL AKIŞTA okunur bir blok; masaüstünde
     sabitlenmiş sahne AYNEN duruyor.
     ⚠️ `genis` SSR'da 0, yani ilk render MOBİL. Bu bilerek: Google mobil
        DOM'u indeksliyor ve o DOM'da metin TEK KEZ geçiyor (aşağıya bak).
     ⚠️ YAN FAYDA: bulanık dekoratif kopya mobilde hiç basılmıyor. Eskiden
        bölümün tüm metni sunucu HTML'inde İKİ KEZ geliyordu (bulanık katman
        + keskin katman); `aria-hidden` erişilebilirlik ağacını koruyor ama
        tarayıcı metin çıkarımı onu dinlemiyor, yani her cümle iki kez
        çıkarılıyordu. */
  /* ⚠️⚠️ 2026-08-28: SABİTLENMİŞ SAHNE HER YERDE KAPATILDI (kullanıcı, PC
     tasarım geri bildirimi sayfa 6): "GEO ve SEO'nun ne olduğunu açıklayan
     kısa bölüm, animasyona gerek yok ya da çok minimal şeyler. … Bölümü kısa
     tutmaya çalış."
     ⚠️ `masaustu` ARTIK HEP FALSE. Değişkeni silmedim çünkü sahne kodunun
        TAMAMI (kamera, maske, satır-satır ölçek, `y` sürücüsü, kurt) ona
        bağlı; silmek yüzlerce satırı da silmek olurdu ve kullanıcı "çok
        minimal şeyler" diyerek kapıyı aralık bıraktı. Bir gün geri
        isterse tek satır: `genis >= 1024`.
     ⚠️ Bölüm artık HER GENİŞLİKTE normal akışta okunuyor: 462svh'lik pist ve
        satır-satır ölçekleme yok.
     ⚠️ SEO içeriği DEĞİŞMEDİ; metin aynı, yalnız nasıl gösterildiği değişti. */
  const masaustu = false as boolean;
  const [pist, setPist] = useState(0);

  useEffect(() => {
    const olc = () => {
      setVh(window.innerHeight);
      setGenis(window.innerWidth);
      if (kap.current) setPist(kap.current.offsetHeight - window.innerHeight);
      if (metinRef.current) setMetinBoy(metinRef.current.offsetHeight);
      if (satirlarRef.current)
        setSatirBoy(satirlarRef.current.offsetHeight / CUMLELER.length);
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* Sabitlenmenin tamamı: kap 920svh, sahne 100svh → pist 820svh. */
  const { scrollYProgress: ham } = useScroll({
    target: kap,
    offset: ["start start", "end end"],
  });
  /* ⚠️ SAHNE, PİSTİN SONUNDAN YARIM EKRAN ÖNCE BİTİYOR — SOLUK İÇİN, bindirme
     için DEĞİL. Kurt kafasını salladıktan sonra sahne yarım ekran boyunca
     olduğu gibi duruyor, sonra bölüm normal şekilde yukarı kayıp gidiyor.
     Sıfırlarsan son kare tam ekrandan çıkarken düşüyor, "bitmeden gitti" gibi
     okunuyor.
     ⚠️ ESKİDEN BU ORAN BAŞKA BİR İŞ YAPIYORDU: Büyüme `-mt-[100svh]` ile
        buranın üstüne biniyordu ve sahnenin, kenar ekrana girmeden bitmesi
        gerekiyordu (oran `(pist - vh) / pist`). BİNDİRME KALDIRILDI —
        kullanıcı: "diğer kısım bu kısmın üzerine binmesin". Büyüme artık
        sıradan bir bölüm gibi ARKADAN GELİYOR; iki taraf da #1b1b1e olduğu
        için ek yeri görünmüyor.
     ⚠️ Kap 400svh → 350svh: sıkıştırma hafiflediği için pist kısaldı ama
        içeriğin süresi AYNI kaldı. Ölçü — eski: 2700 × 0,667 = 1800px,
        yeni: 2250 × 0,8 = 1800px. Kap'a dokunursan bu çarpımı koru, yoksa
        metnin okuma temposu değişir.
     ⚠️ Sonuc.tsx'teki `bindirmeBasi` DURUYOR ve DOĞRU: Odak hâlâ onun
        üstüne biniyor. Oradaki deseni buradan kopyalayıp silme. */
  const bitis = pist > 0 && vh > 0 ? Math.max(0.5, (pist - vh * 0.5) / pist) : 0.8;
  const ilerleme = useTransform(ham, (v) => Math.min(1, v / bitis));

  const p = useScrubSpring(
    ilerleme,
    reduce
      ? { stiffness: 4000, damping: 200, restDelta: 0.0001 }
      : { stiffness: 130, damping: 30, restDelta: 0.0003 },
  );

  /* Metin bloğu: ilk satır bandın ALTINDAN girer, son satır bandın ÜSTÜNDEN
     çıkar. Ölçülen yüksekliğe göre hesaplanıyor — sabit yüzde verilirse uzun
     ekranda metin bitmeden pist bitiyor. */
  /* ⚠️ YOL, METİN EKRANDAN KISA OLSA DA YETMEK ZORUNDA. İlk sürümde
     `son = -(metinBoy - vh*0.58)` yazılmıştı: yazı küçültülünce blok (≈440px)
     ekranın %58'inden (≈522px) kısa kaldı, `son` POZİTİFE döndü ve metin 296px
     yol alıp duruyordu — satırların çoğu banda hiç girmiyordu.
     Doğrusu uçları bandın dışında tanımlamak: blok bandın ALTINDAN girer
     (üstü %70'te), bandın ÜSTÜNDEN çıkar (altı %30'da). Yol = vh*0,40 + metinBoy,
     yani metin ne kadar kısa olursa olsun her satır banttan geçiyor. */
  const bas = vh ? vh * 0.7 : 630;
  const son = vh ? vh * 0.3 - metinBoy : -600;
  const y = useTransform(p, [0, 1], [bas, son]);

  /* Kurt: kaydırma bakış yönünü sürüyor. Hero fonundaki seek yönetiminin
     aynısı — kare bazlı ayıklama + aynı anda tek uçuşta seek. */
  const FPS = 24;
  const sonKare = useRef(-1);
  const hedef = useRef<number | null>(null);
  const mesgul = useRef(false);
  const basladi = useRef(0);
  const uygula = () => {
    const v = video.current;
    if (!v || hedef.current === null) return;
    if (mesgul.current && performance.now() - basladi.current < 400) return;
    const t = hedef.current;
    hedef.current = null;
    mesgul.current = true;
    basladi.current = performance.now();
    v.currentTime = t;
  };
  /* ⚠️ Kurt HAM değil SIKIŞTIRILMIŞ ilerlemeyi izliyor — bölüm ekrandan
     çıkmaya başlamadan animasyonun bitmesini sağlayan şey tam olarak bu. */
  /* ⚠️ YÜKLENDİĞİNDE İLK KAREYİ SÜR. Sayfa bu bölümün ortasında yenilenince
     video 0. karede DONUYORDU: `ilerleme` değişmediği için tek bir seek bile
     doğmuyor, kurt en baştaki pozunda kalıyordu (ölçüldü — 3px kaydırınca
     birden 5,02'ye atlıyordu). Meta veri gelir gelmez mevcut ilerlemeye
     karşılık gelen kareye bir kez atlıyoruz. */
  /* ⚠️⚠️ iOS SAFARI KAPISI — gerekçenin tamamı `lib/videoUyandirma.ts`te.
     Kullanıcı 08-11'de "kurt videosu mobilde gözükmüyor" diye bildirdi: WebKit
     oynatılmamış videoda seek edilen kareyi boyamıyor, ama seek `poster`ı
     kaldırdığı için afiş de gidiyor ve geriye boşluk kalıyor. Video bir kez
     uyandırılmadan `currentTime`e DOKUNULMUYOR; uyandırma reddedilirse afiş
     yerinde kalıyor (hareketsiz kurt, boş kutudan iyi). */
  /* ⚠️⚠️ `masaustu` BU KOŞULDA ŞART — GERİLEME DÜZELTMESİ (2026-08-25).
     Mobil dal eklendiğinde `masaustu` İLK RENDER'DA false, yani ilk ağaçta
     `<video>` HİÇ YOK. Kancanın etkisi `[video, etkin]`e bağlı ve gövdesi
     `if (!v) return` ile çıkıyor: `etkin` zaten true olmuşsa video sonradan
     mount olduğunda bağımlılıklar DEĞİŞMEDİĞİ için etki bir daha koşmuyor ve
     WebKit uyandırması hiç yapılmıyor.
     ÖLÇÜLDÜ (WebKit 1440x900, `#baglanti`): eski sürümde `currentTime`
     1,77 → 3,48 ilerliyordu, mobil dal eklendikten sonra 0,02'de TAKILI
     kalıyordu — Safari'de sahne boş bir kutu olarak görünüyordu.
     `masaustu` koşula girince `etkin` false→true geçişi video mount olduktan
     SONRA oluyor, etki yeniden koşuyor.
     ⚠️ Chromium bu kusuru GÖSTERMİYOR (orada kare sürme uyandırmaya bağlı
        değil). Bu dosyada video davranışını WebKit'te ölç. */
  const { durum, hazir } = useVideoUyandirma(video, masaustu && !reduce && kurtYakin);

  const ilkKareyiSur = useCallback(() => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    if (!hazir.current) return;
    const v = ilerleme.get();
    const kare = Math.round(Math.min(1, Math.max(0, v)) * (el.duration * FPS - 1));
    sonKare.current = kare;
    el.currentTime = (kare + 0.5) / FPS;
  }, [hazir, ilerleme]);

  /* ⚠️ UYANMA ASENKRON, BU EFEKT ŞART. `onLoadedMetadata` uyanmadan önce
     gelirse `ilkKareyiSur` kapıdan dönüyor ve kurt 0. karede kalıyor. Uyanma
     tamamlandığında bir kez daha sürülmezse, kullanıcı yeniden kaydırana kadar
     poz yanlış kalır.
     ⚠️ BAĞIMLILIK `durum`, `hazir.current` DEĞİL: ref değişimi render
        tetiklemiyor, yani `hazir.current` yazılsa efekt hiç yeniden çalışmaz.
        Aynı bilginin state kopyası tam da bunun için var. */
  useEffect(() => {
    if (durum !== "hazir") return;
    ilkKareyiSur();
  }, [ilkKareyiSur, durum]);

  useMotionValueEvent(ilerleme, "change", (v) => {
    const el = video.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    if (!hazir.current) return;
    const kare = Math.round(Math.min(1, Math.max(0, v)) * (el.duration * FPS - 1));
    if (kare === sonKare.current) return;
    sonKare.current = kare;
    hedef.current = (kare + 0.5) / FPS;
    uygula();
  });

  /* ⚠️⚠️ DİP ERİMESİ KALDIRILDI — KURDU KESEN ŞEY OYDU, GERİ EKLEME.
     Bindiren panelin kenarını yumuşatmak için konmuştu ve şöyle yazılmıştı:
         kenar = vh × (1 − ham)
     Bu YANLIŞ. Bindiren bölümün kenarı ekranın neresinde olur? Bölüm bu kabın
     DİBİNDEN bir ekran önce başlıyor, yani kenar = `pist × (1 − ham)` —
     Sonuc.tsx'te doğrusu zaten böyle yazılı. `vh` yazılınca maske,
     gerçek kenardan pist/vh = 3 KAT HIZLI tırmanıyordu.
     ÖLÇÜLDÜ (1512×900): sayfa tepesindeyken bile maske 760px'te kesiyordu;
     ilerleme %58'de kesim 380px'e çıkıyor, kurdun gövdesi yok oluyor, altta
     boş ekran kalıyordu. Panel o sırada 1134px'te, yani HENÜZ EKRANDA DEĞİL.
     Kullanıcı bunu "şöyle bölünüyor" diye iki ekran görüntüsüyle bildirdi ve
     "panel değil bu kısım" diye doğru teşhisi koydu.
     Bindirme kaldırıldığı için yumuşatılacak kenar da kalmadı: bu bölüm artık
     kendi başına yukarı kayıp gidiyor, maskesiz. Bir gün bindirmeyi geri
     getirirsen maskeyi `pist` ile yaz, `vh` ile DEĞİL. */

  /* ⚠️⚠️ KURT ARTIK MOBİLDE DE VAR (08-09, kullanıcı isteği). Eskiden
     `masaustu = genis >= 1024` kapısı vardı. Kalan tek koşul `reduce`:
     kaydırmaya bağlı kare sürme reduce-motion'da kapalı ve o zaman 0,7 MB
     indirmenin anlamı yok (aynı gerekçe `HeroFon`da da yazılı).
     ⚠️ KUTU BOYU MOBİLDE KÜÇÜK: masaüstündeki `h-[88%]` mobilde 743px'e denk
        geliyor ve klibin en-boyuyla (828/1108) 555px genişliyor — 390px'lik
        ekranda metnin üstünü tamamen örtüyordu. Mobilde `h-[32%]`: kurdun
        tepesi ekranın %68'inde başlıyor, yani netlik bandının keskin bölgesi
        (%36-64) BİTTİKTEN sonra. Bu yüzdeyi değiştirirsen bandı da kontrol et. */

  const kurtKaynak = genis * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1) >= 2200
    ? "/vid/kurt-2x.mp4"
    : "/vid/kurt.mp4";

  return (
    <section
      ref={kap}
      /* ⚠️⚠️ YÜKSEKLİK 350svh → 900svh (mobilde 250 → 800). METİN 11 SATIRDAN
         42 SATIRA ÇIKTI (08-08, kullanıcı tam metni verdi; AEO satırıyla 42) ve
         bu kap SABİT yükseklikte: pist buradan geliyor, satır sayısından değil.
         Dokunmasaydım 42 satır aynı 1800px'lik pistten geçecek, yani metin
         yaklaşık ÜÇ KAT HIZLI akacaktı ve okunmayacaktı.
         ⚠️ Oran korundu: eski 11 satır / 350svh ≈ yeni 42 satır / 920svh.
            Satır ekler/çıkarırsan bu oranı yeniden kur, yoksa okuma temposu
            bozulur. Üstteki `bitis` notundaki çarpım da aynı sebeple duruyor.
         ⚠️ BEDELİ: bölüm artık ~9 ekran boyu. Kaydırma yolu uzun; metni
            kısaltmak istersen ilk kesilecek yer tekrar eden orta bölüm
            (platform farkı üç satırda anlatılıyor). */
      /* ⚠️⚠️ 08-08: 820/920svh → 620/700svh (kullanıcı "hızlı geçsin" dedi).
         ÖLÇÜLDÜ: bu bölüm tek başına sayfanın toplam kaydırmasının %31'ini
         yiyordu (1400px'te 8280px / 26674px). Yeni oran ~%25.
         ⚠️ Punto ile BİRLİKTE düşürüldü: metnin yolu ölçülen metin
            yüksekliğinden geliyor, kap ise sabit. Yalnız kabı kısaltsaydın
            metin aynı mesafeyi daha az kaydırmada alır ve okunamayacak kadar
            hızlanırdı; yalnız puntoyu küçültseydin hiç hızlanmazdı.
         ⚠️ Daha fazla kısaltma: `bitis` hesabı `(pist - vh*0.5) / pist` ve
            `Math.max(0.5, …)` ile korunuyor, ama pist ekran boyuna yaklaşınca
            sahnenin son yarım ekranlık duruşu kayboluyor ("bitmeden gitti"
            hissi). 600svh altına inmeden önce o notu oku.
         ⚠️ 08-11: punto ikinci kez küçülünce (bkz. yukarıdaki not) kap da
            birlikte indirildi — 620/700 → 600/640svh.
         ⚠️⚠️ 08-11 (2): üçüncü punto kademesiyle birlikte kap 600/640 → TEK
            DEĞER 570svh oldu. Tesadüf değil, orantı: mobilde punto %5 düştü
            (600 × 0,95 ≈ 570), masaüstünde %11 düştü (640 × 0,89 ≈ 570); iki
            breakpoint aynı sayıda buluştu, o yüzden `lg:` kademesi kaldırıldı.
            Punto masaüstünde daha çok düştüğü için kap da orada daha çok indi.
         ⚠️⚠️ 2026-08-25: 570svh → 462svh. METİN KISALTILDIĞI İÇİN ŞART,
            estetik değil. Sahnenin hızı = yol / pist ve yol ölçülen metin
            yüksekliğinden geliyor:
              önce : metinBoy 1.155px · yol 1.515px · pist 4.230px · hız 0,358
              sonra: metinBoy   805px · yol 1.165px · pist 4.230px · hız 0,275
            Yani pisti bırakmak metni AYNI KAYDIRMADA DAHA YAVAŞ akıtıyordu —
            kısaltmanın amacının tersi. 0,358'i korumak için gereken pist
            1.165/0,358 = 3.254px → kap 4.154px → 462svh.
            ⚠️ `bitis` YENİDEN HESAPLANDI (aşağıdaki notun emri): 0,862.
               0,5 tabanına uzak, sahnenin son yarım ekranlık duruşu duruyor.
               Formül `vh`den bağımsız: pist = 3,62·vh, bitis = 3,12/3,62.
            ⚠️ Metni bir daha değiştirirsen bu üçünü BİRLİKTE yeniden ölç:
               metinBoy, hız, bitis.
         ⚠️ 600svh ALT SINIRI AŞILDI, HESAPLA DOĞRULANDI: bu notun uyardığı
            şey `bitis = Math.max(0.5, (pist - vh*0.5) / pist)` ifadesinin
            0,5 tabanına dayanması. 570svh'de pist masaüstünde 4230px
            (vh 900), mobilde 3816px (vh 812) ve iki durumda da bitis = 0,894;
            tabana uzak, sahnenin son yarım ekranlık duruşu duruyor. Daha
            aşağı inersen bu çarpımı YENİDEN hesapla, gözle karar verme. */
      /* ⚠️ `lg:h-[462svh]` ve `lg:-mt-[100svh]` KALDIRILDI (2026-08-28).
         Sabitlenmiş sahne kapandığı için pist de bindirme de anlamsız;
         bırakılsaydı bölüm masaüstünde 4,6 EKRAN yer kaplamaya devam
         ederdi (ölçüldü). */
      className="relative z-20 h-auto"
      id="fark"
      aria-label="Arama ile AI cevabı arasındaki fark"
    >
      {/* ⚠️ `bg-bg` OPAK KALMALI. ESKİ GEREKÇE ARTIK GEÇERSİZ (bu bölüm
          PanelSonuc'un çıkış ekranının üstüne `-mt-[100svh]` ile BİNMİYOR;
          bindirme 2026-08-28'de kaldırıldı, yukarıdaki nota bak). Zemin yine
          de opak kalmalı: hemen aşağıdaki kurt klibi `mix-blend-lighten` ile
          çiziliyor ve karıştığı şey TAM OLARAK bu kabın zemini.
          ⚠️ `position: sticky` kendi yığın bağlamını kuruyor; kurdun
             `mix-blend-lighten`i tam da bu kabın zeminiyle karışıyor. Buradaki
             `bg-bg`yi bir üst kaba taşırsan kurdun siyah kutusu geri gelir. */}
      <div className="relative flex flex-col overflow-hidden bg-bg py-16">
        {/* ——— KURT ———
            ⚠️ aria-hidden: dekoratif. Metin bağımsız okunuyor. */}
        {/* ⚠️ SARMALAYICI EKLENDİ (eskiden `<video>` doğrudan konumlanıyordu):
            gölge yüzdeyle konumlanıyor ve videonun KUTUSUNA göre hesaplanmalı.
            Kutu geometrisi birebir korundu — `right-[-3%] bottom-0 h-[88%]` +
            klibin en-boy oranı (828/1108), yani video eskisiyle aynı yerde.
            ⚠️ Sarmalayıcı yığın bağlamı KURMAMALI: `position:absolute` +
               `z-index:auto` kurmuyor. Buraya `opacity`, `transform` ya da
               `filter` eklersen `mix-blend-lighten` sayfa zeminiyle karışmayı
               bırakır ve kurdun siyah kutusu geri gelir.
            ⚠️ GÖLGE VİDEODAN ÖNCE basılıyor: `lighten` her kanalda max aldığı
               için kurdun siyah zemini gölgeyi ezmiyor, gölge görünüyor;
               figürün kendisi gölgeden açık olduğu için o da bozulmuyor.
               Gölgeyi videonun İÇİNE gömmek imkânsız — max() koyuyu yutar. */}
        {/* ⚠️⚠️ KURT MOBİLDE YOK (2026-08-25, kullanıcı: "kurt mobilde olmasın").
            ⚠️ BU, 08-09 KARARININ GERİ ALINMASI. O gün kurt kullanıcı isteğiyle
               mobile AÇILMIŞTI ve mobil kutu boyu (`h-[13rem]`) tam bunun için
               ayarlanmıştı. Karar yine kullanıcının.
            ⚠️ `masaustu` koşulu `reduce`tan ÖNCE: kısa devre sayesinde mobilde
               `kurtKaynak`/`<source>` hiç basılmıyor, yani 0,7 MB'lık klip
               indirilmiyor. Yalnız CSS ile gizleseydim (`lg:block`) dosya yine
               inerdi.
            ⚠️ Masaüstü dalı AYNEN duruyor: `mix-blend-lighten`, gölge, seek
               yönetimi, `Golge` konumu — hiçbirine dokunulmadı. */}
        {masaustu && !reduce && (
          <div className="pointer-events-none relative order-2 mt-6 mr-[-3%] ml-auto h-[13rem] w-auto aspect-[828/1108]">
            {/* taban y %89,6 · ayak x %32,6-66,9 (klipten ölçüldü) */}
            <Golge x={51.3} y={89.6} w={55} guc={0.55} />
          <video
            ref={video}
            muted
            playsInline
            preload="auto"
            poster="/img/kurt-afis.webp"
            aria-hidden
            /* ⚠️ onSeeked OLMAZSA VİDEO SANİYEDE 2,5 KARE OYNAR. `mesgul` kilidi
               yalnız burada açılıyor; unutulduğunda tek çıkış 400ms'lik emniyet
               supabı kalıyor. ÖLÇÜLDÜ (1800px pist, 500px/sn): 121 karenin
               yalnız 8'i sunuluyordu, her biri ~50 ekran karesi ekranda
               kalıyordu ve tüm kaydırmada 9 seek doğuyordu. Kullanıcı bunu
               "video kasıyor" diye bildirdi. HeroFon.tsx'te bu satır var;
               seek yönetimini kopyalarken bunu da kopyala. */
            onLoadedMetadata={ilkKareyiSur}
            onSeeked={() => {
              mesgul.current = false;
              uygula();
            }}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain mix-blend-lighten"
          >
            {kurtYakin && <source src={kurtKaynak} type="video/mp4" />}
          </video>
          </div>
        )}

        {/* ⚠️ MASKELER EKRAN YÜKSEKLİĞİNDE bir kaba uygulanıyor (absolute inset-0),
            metnin kendi kutusuna DEĞİL. Metin kutusuna uygulanınca bant metinle
            birlikte kayıyor ve "ekranın ortasında sabit netlik" diye bir şey
            kalmıyor — istenen tam tersi. */}
        <div className="wrap relative order-1">
          <div className="relative">
            {/* bulanık taban — dekoratif kopya */}
            {/* ⚠️ Bulanık taban YALNIZ MASAÜSTÜNDE. Mobilde sahne
                sabitlenmediği için netlik bandı diye bir şey yok; katman
                yalnız metnin ikinci bir kopyasını DOM'a basardı. */}
            {masaustu && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden blur-[5px]"
                style={{ maskImage: SONUM, WebkitMaskImage: SONUM }}
              >
                <motion.div style={{ y }} className="absolute inset-x-0 top-0 max-w-[46rem]">
                  <Metin y={y} masaustu vh={vh || 900} satirBoy={satirBoy} />
                </motion.div>
              </div>
            )}
            {/* keskin katman — GERÇEK metin, ekranın ortasındaki banda maskeli */}
            {/* ⚠️ MASKE VE `y` KAYDIRMASI MASAÜSTÜNE ÖZEL. Mobilde ikisi de
                yok: metin normal akışta, olduğu yerde duruyor. Maskeyi
                mobilde bırakmak metnin çoğunu görünmez yapardı (bant
                ekranın ortasında sabit, blok ise kaymıyor). */}
            <div
              className=""
              style={masaustu ? { maskImage: BANT, WebkitMaskImage: BANT } : undefined}
            >
              <motion.div
                style={masaustu ? { y } : undefined}
                className="max-w-[46rem]"
              >
                <Metin
                  y={y}
                  masaustu={masaustu}
                  vh={vh || 900}
                  satirBoy={satirBoy}
                  blokRef={metinRef}
                  satirlarRef={satirlarRef}
                />
              </motion.div>
            </div>
          </div>
        </div>

        {/* ——— EKRAN OKUYUCU ÖZETİ ———
            ⚠️⚠️ ÖZET, GÖRÜNEN METNİN SÖZCÜKLERİYLE YAZILIR. Eski hâli iki
               yerden birden eskimişti: (1) "Sekiz motor, sekiz ayrı cevap"
               cümlesi 2026-08-25'te metinden ÇIKARILMIŞTI, yani ekran okuyucu
               kullanıcısı sayfada olmayan bir iddiayı duyuyordu; (2) "Markan …
               görünmüyorsun" derken görünen metin "siz" diliyle yazılmış
               ("Markanız orada değilse", "Görünmüyorsunuz").
            ⚠️ NEDEN SİLİNMEDİ: `CUMLELER` gerçek DOM metni ve erişilebilirlik
               ağacında zaten var, ama masaüstünde 18 ayrı `<p>` olarak, her
               biri tek satır. Kısa bir özet o parçalı okumadan önce bölümün
               ne dediğini veriyor.
            ⚠️ NÖBETÇİ: `test/landing-sr-only-tazeligi.test.js` bu cümlenin
               HER uzun sözcüğünün `CUMLELER` içinde geçtiğini kolluyor. Yeni
               bir iddia (örneğin motor sayısı) eklersen test KIRMIZI verir;
               doğrusu iddiayı önce görünen metne koymak. */}
        <p className="sr-only">
          Google bir liste verir; yapay zekâ tek bir cevap verir. Markanız o cevapta
          değilse görünmüyorsunuz.
        </p>
      </div>
    </section>
  );
}
