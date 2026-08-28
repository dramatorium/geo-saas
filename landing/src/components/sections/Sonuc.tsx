"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  cubicBezier,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useScrubSpring } from "@/lib/motion";
import { Reveal, RevealItem } from "@/components/ui/Reveal";
import { LivePanel } from "@/components/sections/LivePanel";

/* İzni teyit edilmiş İKİ gerçek logo. Uydurma marka eklenmiyor —
   "Lokal markalar" ifadesi de bilerek: iki logoyla "dünyanın önde gelenleri" yalan olurdu. */

const LOGOS = [
  { src: "/img/logos/lagant.webp", alt: "Lagant Boya Yapı Dekorasyon", w: 720, h: 271, h1: 40 },
  { src: "/img/logos/karanfil.webp", alt: "by Karanfil Çiçekçilik", w: 874, h: 163, h1: 25 },
];

export function TrustBand() {
  return (
    /* ⚠️⚠️ ALT BOŞLUK `pb-4` DEĞİL, KISMAYI DENEME. Kullanıcı 08-11'de
       "lokal markalar kısmı gözükmüyor, kaydırınca terrakota kısmı geliyor"
       diye bildirdi. ÖLÇÜLDÜ (375x812): hero 66-762, TrustBand 762-864,
       Statement (`#dongu`) tam 864'te başlıyor; yani logoların ALTI ile bir
       sonraki sahnenin ÜSTÜ arasında SIFIR boşluk vardı. Statement sticky
       olduğu için kaydırma 864'ü geçtiği anda sahne ekranı kaplıyor ve
       logolar görülmeden yukarı kayıyordu.
       Alt boşluk o şeridi Statement'ten ayırıyor: logolar ekranda kalıyor.
       ⚠️ Bir sonraki bölümün başlangıcını oynatırsan bu değeri yeniden ÖLÇ;
          gözle "yeterli görünüyor" deme, iki kutunun absolute konumuna bak. */
    <Reveal className="wrap flex flex-col items-center gap-5 pb-20 md:pb-16">
      <RevealItem as="p">
        {/* .ht-cap eskiden rgba(36,26,18,.52) → 3,43:1, AA altıydı. Artık --color-sub (5,99:1). */}
        <span className="text-sm font-medium text-t2">Lokal markalar Okami&rsquo;ye güveniyor.</span>
      </RevealItem>
      {/* ⚠️⚠️ LOGOLAR `RevealItem` İÇİNDE DEĞİL, BİLEREK. Kullanıcı 08-11'de
          "lokal markalar kısmı gözükmüyor" dedi ve sebep buydu: kapsayıcı
          `Reveal` "show"a geçip METİN açılıyordu (opaklık 1), ama logo kalemi
          "hidden" durumunda DONUYORDU. ÖLÇÜLDÜ: iki saniye sonra bile
          opaklık 0,0105 ve transform hâlâ translateY(15,86px), yani stagger
          bu çocuğa hiç ulaşmıyordu. Şerit ekranın en altında olduğu için
          `viewportOnce` eşiği (amount 0,2 + alt kenardan %8 kısma) sınırda
          kalıyor ve kalem tetiklenmiyor.
          Logolar sayfanın güven katmanı; görünmemeleri animasyon kazancından
          çok daha pahalı. Bu yüzden animasyondan çıkarıldı, metin `RevealItem`
          içinde kaldı.
          ⚠️ Geri sarmak istersen önce eşiği düzelt ve İKİ SANİYE SONRA
             opaklığı ÖLÇ; ilk karede bakmak yanıltıyor. */}
      {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 1): "Kaydırmalı yap, 2 tane marka
          olsa bile kaydırılabilir olması daha fazla marka hissi verebilir."
          ⚠️ `justify-center` KALDI ama `sm:` üstünde: iki logo dar ekranda
             rayın soluna yaslanıyor (kaydırılabilir olduğu böyle okunuyor),
             geniş ekranda ortalanıyor.
          ⚠️ `flex-wrap` GİTTİ: sarma ile yatay kaydırma aynı anda olmaz —
             sararsa hiç kaymaz. `shrink-0` da o yüzden şart.
          ⚠️ Marka sayısı artınca burada değişecek bir şey YOK; ray kendiliğinden
             uzuyor. Bu düzenlemenin amacı da tam olarak buydu. */}
      <div className="w-full">
        <ul className="scroll-x -mx-[var(--gutter)] flex snap-x snap-mandatory items-center gap-x-12 gap-y-6 overscroll-x-contain px-[var(--gutter)] sm:justify-center">
          {LOGOS.map((l) => (
            <li key={l.src} className="shrink-0 snap-center">
              {/* ⚠️⚠️ `sizes` ŞART VE 08-20'DE EKSİKTİ. `width` burada ORAN için
                  veriliyor (720x271), çizim boyutu değil: logo `style.height`
                  ile 25-40 piksele iniyor, yani ekranda ~106-134 px genişlikte.
                  `sizes` verilmeyince Next `100vw` varsayıyor ve MOBİLDE
                  `w=1920` kandidatını seçiyordu.
                  ⚠️ KAZANÇ BAYT DEĞİL, DOĞRULUK. Ölçüldü: optimize edilmiş
                     çıktı zaten küçük (w=1920 → 777 bayt, w=384 → 412 bayt),
                     yani buradan kazanılan ~400 bayt. Lighthouse'un raporladığı
                     "26 KB" KAYNAK dosyanın boyutu, indirilenin değil; o sayıya
                     bakıp "40 KB boşa iniyor" demek yanlış olurdu.
                     Düzeltmenin gerçek gerekçesi: 134 piksel çizilen bir logo
                     için 1920 piksellik bir render istemek ve onu çözmek
                     gereksiz iş.
                  ⚠️ 160px, en geniş logonun (134 px) üstünde küçük bir pay:
                     tarayıcı DPR ile çarpıp uygun kandidatı kendisi seçiyor. */}
              <Image
                src={l.src}
                alt={l.alt}
                width={l.w}
                height={l.h}
                sizes="160px"
                className="w-auto opacity-45 brightness-0 invert transition-opacity duration-200 hover:opacity-70"
                style={{ height: l.h1 }}
              />
            </li>
          ))}
        </ul>
      </div>
    </Reveal>
  );
}

/**
 * PANEL TURU — sabitlenen sahnede panelin üstünde gezen KAMERA.
 *
 * Kullanıcı: "bazı bölgelere yakınlaşsın, sayıya, grafiğe, sonra diğer kısma
 * geçsin, her şey 3B hissettirsin." Yani tek jestlik bir doğrulma değil,
 * panelin içinde yol alan bir kamera.
 *
 * ⚠️ PANEL EKRAN GÖRÜNTÜSÜ DEĞİL, GERÇEK DOM — ve bu tesadüf değil, bu
 *    bölümün tüm mantığı buna dayanıyor:
 *      · 2,4× yakınlaşınca metin bulanıklaşmıyor, vektör olarak yeniden
 *        çiziliyor. .webp koysaydık yakınlaşma bulanık bir kırpma olurdu.
 *      · 3B dönüşümün altında grafiğin imleç/dokunma etkileşimi ÇALIŞMAYA
 *        DEVAM EDİYOR (ölçüldü: dönüşüm altındayken ipucu "Nis · %45" veriyor).
 *    Buraya statik görsel koyma.
 *
 * ⚠️ KAMERA MATEMATİĞİ (KAMERA dizisindeki cx, cy, s) — SIRA ÖNEMLİ:
 *      Motion `transform`u `translate(...) scale(...)` sırasıyla üretiyor,
 *      yani ÖNCE ölçekleniyor sonra ötelenıyor. transformOrigin "0 0" ile:
 *        normalize u noktası → u·s + t
 *      Bölgeyi kabın ortasına getirmek için:
 *        tx = 0,5 − cx·s   ·   ty = 0,5 − cy·s
 *      Kenardan boşluk görünmesin diye kelepçe:
 *        tx, ty ∈ [1−s , 0]
 *    ⚠️ İLK SÜRÜMDE `0,5/s − cx` YAZILMIŞTI. O, `scale(s) translate(t)`
 *       sırasının formülü — Motion'ın sırası bunun TERSİ. Sonuç: bölgeler
 *       merkeze gelmiyor, skor halkası ve aksiyon kartı kadrajın sağ
 *       kenarında yarı kesik kalıyordu. Sırayı değiştirirsen formülü de
 *       değiştir.
 *    ⚠️ Kelepçe ŞART. Competitors bölümünde bir ara unutulmuştu ve panelin
 *       arkasındaki zemin kadrajda görünüyordu.
 *
 * ⚠️ perspective KAPTA durmalı; animate edilen öğenin kendisine verilirse
 *    rotate düz bir ölçekleme gibi görünür, derinlik oluşmaz.
 * ⚠️ reduce-motion: scrub yaşıyor (07-12) ama yay anlık ve açılar yumuşak.
 * ⚠️⚠️ MOBİLDE DE TUR VAR (08-09, kullanıcı isteği) AMA AYRI RAYLA. Eskiden
 *    mobilde panel düz duruyordu; gerekçe "390px'te 2,4× yakınlaşma panelin
 *    yarısını kadraj dışına atıyor" idi ve bu DOĞRU — bu yüzden mobil rayda
 *    yakınlaşma YOK, dikey pan var. Ayrıntı `MOBIL_KAMERA` notunda.
 */

const YAY_KAMERA = { stiffness: 52, damping: 24, mass: 1.15, restDelta: 0.0003 } as const;
const YAY_ANLIK = { stiffness: 4000, damping: 200, restDelta: 0.00001 } as const;

type Durak = {
  s: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lab: string;
  metin: string;
};

/* ⚠️ cx/cy/s TAHMİN DEĞİL, ÖLÇÜLDÜ. Panelin kendi DOM'undan (1299×612)
   her bölgenin normalize merkezi ve boyu alındı:
     KPI şeridi   cx .298 cy .293  w .520 h .248
     Aktivite     cx .289 cy .698  w .549 h .583
     Skor halkası cx .761 cy .287  w .387 h .298
     Aksiyonlar   cx .772 cy .628  w .403 h .405
   Ölçek formülü: s = 0,85 / max(w, h) — bölge kadrajın %85'ini doldursun.
   İlk sürümde değerler elle tahmin edilmişti; skor halkası kadrajın sağ
   kenarında yarı kesik kalıyor, grafiğin üstü kırpılıyordu. Bölge ekleyip
   çıkarırken AYNI ölçümü yap, göz kararı verme. */
const KAMERA: Durak[] = [
  {
    s: 1,
    cx: 0.5,
    cy: 0.5,
    rx: 13,
    ry: -9,
    /* ⚠️ ETİKET "Genel Bakış" İDİ, 08-07'de "Tek panel her iş" oldu (kullanıcı
       isteği). Eskisi panelin sekme adını tekrar ediyordu: aynı karede
       LivePanel'in sahte arayüzünde de "Genel Bakış" yazan bir sekme var, yani
       etiket ekranda iki kez okunuyordu ve hiçbir şey söylemiyordu.
       ⚠️ `.lab` sınıfı metni CSS ile versal yapıyor; kaynakta cümle düzeninde
          kalsın, buraya BÜYÜK HARFLE yazma (diğer duraklar da öyle). */
    lab: "Tek panel her iş",
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi metrik
       sayıyordu ("Taranan prompt, aylık atıf, rakip açığı, görünürlük skoru ve
       öncelikli aksiyonlar, hepsi tek ekranda."); yenisi acıyla açıp faydayla
       kapıyor. Metrik listesi kaybolmadı, zaten ekranda görünüyor.
       ⚠️ "yapay zekâ" şapkalı yazıldı: hero ve alt cümle de öyle, aynı karede
          iki yazım hata gibi duruyor. */
    metin:
      "Dağılmış verilere veda edin. Hızlı analizden öncelikli görevlere kadar yapay zekâ arama sıralamalarınızı tek bir kontrol panelinden yönetin.",
  },
  {
    s: 1.75,
    cx: 0.298,
    cy: 0.293,
    rx: 6,
    ry: -7,
    lab: "Üç sayı",
    /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi mekanizmayı
       anlatıyordu ("her sayının altında son dönemin eğrisi ve bir önceki
       döneme göre farkı var"); yenisi aynı şeyi okuma biçimi üzerinden
       söylüyor: anlık fotoğraf değil, trendi olan hikâye.
       ⚠️ "yapay zekâ" şapkalı: sayfanın geri kalanıyla aynı yazım. */
    metin:
      /* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (PC tasarım geri bildirimi
         sayfa 2). Eskisi "dilsiz rakamları unutun … hikâye gibi okuyun" idi:
         edebîydi ama ne yaptığımızı söylemiyordu. */
      "Dümdüz sayılar bir anlam ifade etmez. Biz sitenizin performansını gerçek zamanlı ölçüp daha kolay anlaşılır şekilde önünüze sunuyoruz.",
  },
  {
    s: 1.55,
    cx: 0.289,
    cy: 0.698,
    rx: -5,
    ry: 6,
    lab: "Zaman içinde",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi arayüzü
         tarif ediyordu ("imleci gezdirince her nokta kendi ayını ve değerini
         veriyor"); yenisi ne işe yaradığını söylüyor.
         ⚠️ "yıllık" ve imleç etkileşimi metinden düştü ama panelde DURUYOR;
            metin özellik saymayı bıraktı, özellik kaybolmadı. */
      /* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (sayfa 3).
         ⚠️⚠️ SAYI 6 DEĞİL 8. Kullanıcı "bizde 6 ai motoru yok mu?" diye sordu
            ve cümlesini 6 üzerinden yazdı; ÖLÇÜLDÜ, motor kaydında 8 var
            (Gemini · ChatGPT · Perplexity · Claude · Google AI Overviews ·
            Google AI Mode · Copilot · Grok). 6 yazmak ürünü OLDUĞUNDAN AZ
            gösterir ve `motor-sayisi-iddiasi` nöbetçisi kırmızı verir — o
            nöbetçi zaten tam bu hata için (panel bir zamanlar "6 motor"
            diyordu) yazılmıştı. */
      "8 yapay zekâ motoruyla sadece genel gidişatı değil, planınıza göre günlük, haftalık ve aylık durum raporunu da sunuyoruz. Her motordaki performansınızı tek tek görüyorsunuz.",
  },
  {
    s: 2.2,
    cx: 0.761,
    cy: 0.287,
    rx: 5,
    ry: 8,
    lab: "Tek sayı, üç referans",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Eskisi panelin
         nasıl gösterdiğini anlatıyordu; yenisi okuyucuya nasıl okuyacağını
         söylüyor ve üç ekseni açıkça adlandırıyor.
         ⚠️ İki noktadan sonra KÜÇÜK HARF: devamı bağımsız bir cümle değil,
            sıralama. TDK kuralı bu yönde; kullanıcının taslağında "Geçen"
            büyüktü, düzeltildi. */
      /* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (sayfa 4). */
      "Panelimizle geçen dönem, şu anki dönem ve hedef olmak üzere üç ayrı bazda performansınızı kolayca görüntüleyebilirsiniz.",
  },
  {
    s: 2.05,
    cx: 0.772,
    cy: 0.628,
    rx: -4,
    ry: 7,
    lab: "Sırada ne var",
    metin:
      /* ⚠️ METİN 08-08'de KULLANICI TARAFINDAN DEĞİŞTİRİLDİ. Beş durağın
         sonuncusu; eskisi ekrandaki alanı tarif ediyordu, yenisi seçim
         yorgunluğuyla açıp önceliklendirmeyle kapıyor. Turdaki beş metin artık
         aynı dilde: acı, sonra fayda. */
      /* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (sayfa 5). "Efor" ve "etki"
         gibi terimler de metinden çıktı; kullanıcı "türkçe ve geleneksel
         şeyler kullan" dedi. */
      "Performansınızı incelemekle kalmıyor, ne yapmanız gerektiğini de kafanızı karıştırmayacak şekilde anlatıyoruz.",
  },
];

/* ——— MOBİL KAMERA RAYI (08-09'da eklendi) ———
   ⚠️⚠️ MASAÜSTÜ RAYI MOBİLDE KULLANILAMAZ, ÖLÇÜLDÜ. `LivePanel:404`
      `lg:grid-cols-[1.55fr_1fr]` taşıyor, yani 1024px altında TEK KOLON:
        masaüstü panel 1298×605 (en/boy 2,14) — sağda skor + aksiyon
        mobil    panel  342×938 (en/boy 0,36) — ikisi de ALTA iniyor
      Masaüstü durakları `cx≈0,77` ile sağı gösteriyor; mobilde orada bir şey
      YOK. Aşağıdaki `cy` değerleri 390px'te canlıdan ölçüldü.

   ⚠️⚠️ MOBİLDE YAKINLAŞMA YOK (`s: 1`), PAN VAR — ve bu bir eksiklik değil,
      geometrinin sonucu. Mobil kartlar TAM GENİŞLİK; `s>1` her durakta kartın
      sağını solunu kırpıyor. Bunun yerine kare (pencere) kısaltıldı ve uzun
      panelin üstünde aşağı kayıyor: her durakta bir kart tam görünüyor,
      metin de mobil boyutunda kalıyor (küçültülmüş masaüstü kompozisyonunda
      etiketler 6-8px'e düşüyordu — okunmuyordu, o yol bu yüzden elendi).

   ⚠️ 3B eğim KORUNDU (`rx`/`ry`) ama masaüstünden küçük: dar kadrajda büyük
      açı paneli trapeze çeviriyor. */
/* cy değerleri 390px'te canlıdan ölçüldü (panel 342×938):
     KPI şeridi 0,158 · grafik 0,396 · skor 0,639 · aksiyon 0,860
   ⚠️ Etiket ve metin masaüstü durağından KOPYALANIYOR — iki ray aynı anlatıyı
      anlatmalı. Metni yalnız `KAMERA`da değiştir, buraya elle yazma. */
const MOBIL_CY = [0.5, 0.158, 0.396, 0.639, 0.86];
const MOBIL_RX = [8, 4, -3, 3, -3];
const MOBIL_KAMERA: Durak[] = KAMERA.map((d, i) => ({
  ...d,
  s: 1,
  cx: 0.5,
  cy: MOBIL_CY[i],
  rx: MOBIL_RX[i],
  ry: 0,
}));

/* tx/ty — bkz. yukarıdaki KAMERA MATEMATİĞİ notu
   ⚠️⚠️ `oran` = KARENİN panele göre boyu (masaüstünde 1). Masaüstünde kare
      panelin kendi kutusu — `scale` yerleşimi etkilemediği için dış kutunun
      boyu panelin ölçeklenmemiş boyuna eşit. MOBİLDE kare bilerek KISA
      (pencere), yani oran < 1 ve iki yer birden değişiyor:
        · ortalama:  oran/2 − cy·s   (kareye göre ortala, panele göre değil)
        · kelepçe :  [oran − s , 0]  (panelin dışı kadraja girmesin)
      `oran = 1` verilince ikisi de eski formüle indirgeniyor — masaüstü
      davranışı BİREBİR aynı kalıyor. */
function kelepce(v: number, s: number, oran = 1) {
  return Math.min(0, Math.max(oran - s, v));
}

/* Segment içi yumuşatma: kamera duraktan ayrılırken hızlanıp yaklaşırken
   yavaşlıyor. Doğrusal bırakılırsa hareket "motorlu kızak" gibi oluyor. */
const SINEMA = cubicBezier(0.65, 0, 0.35, 1);

export function PanelSonuc() {
  const kap = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [durak, setDurak] = useState(0);

  /* ——— MOBİL TUR (08-09) ———
     ⚠️⚠️ SUNUCUDA HEP `false`, YANİ İLK ÇİZİM MASAÜSTÜ RAYIYLA OLUYOR ve
        hidrasyondan sonra mobile geçiyor. Sorun değil: tur kaydırmayla
        sürülüyor, sayfa tepesindeyken ikisi de ilk durakta duruyor. `window`u
        render sırasında okursan hidrasyon uyuşmazlığı alırsın.
     ⚠️ Eşik 1024 — `LivePanel`in `lg:grid-cols` kırılımıyla AYNI olmak
        zorunda. Orayı değiştirirsen burayı da değiştir, yoksa tek kolona
        düşmüş panele masaüstü rayı uygulanır. */
  const [mobil, setMobil] = useState(false);
  useEffect(() => {
    const s = window.matchMedia("(max-width: 1023.98px)");
    const uygula = () => setMobil(s.matches);
    uygula();
    s.addEventListener("change", uygula);
    return () => s.removeEventListener("change", uygula);
  }, []);

  /* ⚠️ `oran` = kare boyu / panel boyu. Masaüstünde 1 (kare panelin kendi
     kutusu). Mobilde kare kısa bir pencere, oran ölçülerek bulunuyor —
     sabit yazılamaz çünkü panelin boyu içeriğe ve yazı tipine göre değişiyor. */
  const kare = useRef<HTMLDivElement>(null);
  const [oran, setOran] = useState(1);
  /* ⚠️⚠️ MİNYATÜR ÖLÇEĞİ JS'TE HESAPLANIYOR — CSS-ONLY YOLU YOK, DENENDİ:
     `zoom: calc(...)` tarayıcıda GEÇERSİZ (ölçüldü: `CSS.supports` false,
     hesaplanan değer 1'e düşüyor ve panel ölçeksiz kalıyor), `scale(calc(...))`
     de olmuyor çünkü `(100vw − 48px) / 1262` bir UZUNLUK üretiyor, `scale()`
     ise birimsiz sayı istiyor; CSS'te uzunluk/uzunluk bölmesi yok.
     `zoom` SABİT sayıyla çalışıyor, o yüzden oranı burada ölçüp veriyoruz.
     ⚠️ `transform: scale` yerine `zoom` tercih edildi: scale yerleşimi
        etkilemediği için dış kutu 583px yer kaplamaya devam eder ve altyazının
        üstüne biner; zoom düzeni de ölçekler, yükseklik kendiliğinden doğru. */
  const MINYATUR_PANEL_EN = 1262;
  const [minyatur, setMinyatur] = useState(0);
  /* ⚠️ `useTransform` girdileri MotionValue olmalı — düz state ile birleşince
     oran değişince transform yeniden hesaplanmıyor (kare ölçüldükten sonra
     panel yerinde donuyor). */
  const oranMV = useMotionValue(1);
  useEffect(() => {
    oranMV.set(oran);
  }, [oran, oranMV]);
  useEffect(() => {
    if (!mobil) {
      setOran(1);
      return;
    }
    const olc = () => {
      const k = kare.current;
      const panel = k?.firstElementChild as HTMLElement | null;
      if (!k || !panel) return;
      /* Minyatür oranı: kare ne kadar genişse, 1262px'lik panel o kadar
         küçülüyor. */
      if (k.clientWidth > 0) setMinyatur(k.clientWidth / MINYATUR_PANEL_EN);
      /* ⚠️ `oran` MİNYATÜRDE 1 KALMALI. Bu değer kamera kelepçesine giriyor
         (`kelepce(v, s, oran)`) ve "kare panelden kısa" durumunu anlatıyordu —
         eski mobil PENCERE tasarımının parçasıydı. Minyatürde kare artık
         panelin (küçültülmüş) kendi kutusu, yani oran 1: masaüstüyle aynı
         geometri. 1'den küçük verirsen kamera panelin dışını kadraja sokar. */
      setOran(1);
    };
    olc();
    const g = new ResizeObserver(olc);
    if (kare.current) g.observe(kare.current);
    window.addEventListener("resize", olc);
    return () => {
      g.disconnect();
      window.removeEventListener("resize", olc);
    };
  }, [mobil]);

  /* ⚠️⚠️ MOBİLDE DE MASAÜSTÜ RAYI (`KAMERA`) — `MOBIL_KAMERA` ARTIK KULLANILMIYOR.
     `MOBIL_KAMERA`nın varlık sebebi şuydu: mobilde panel TEK KOLONA düşüyor
     (342×938), masaüstü duraklarının `cx≈0,77` değerleri sağı gösteriyor ve
     orada bir şey olmuyordu. Minyatüre geçince bu sebep ORTADAN KALKTI —
     panel mobilde de masaüstü kompozisyonunda (1262×583, iki sütun), yani
     masaüstü durakları birebir geçerli.
     ⚠️ Dizi silinmedi: minyatür geri alınırsa gereken ray o. Silmeden önce
        `LivePanel`in mobilde hâlâ masaüstü düzeninde olduğunu doğrula. */
  const RAY = KAMERA;

  const { scrollYProgress: ham } = useScroll({ target: kap, offset: ["start start", "end end"] });

  /* ⚠️ ÇIKIŞ İZLEYİCİSİ. Sabitlenen sahne, kabının dibine geldikten sonra bir
     ekran boyunca yukarı süzülerek çıkar. O sırada panel önce kadrajdan çıkıyor,
     geriye sahnenin ALT ŞERİDİ kalıyordu — yani boş bir ekranda asılı duran bir
     ilerleme rayı. Ölçüldü: scrollY 6.600'de ekranın üst ~290px'i bomboş, içinde
     yalnız "05 / 05" rayı. Kullanıcının gördüğü "siyah boşluk" buydu.
     Çözüm süreyi kısaltmak değil (çıkış her sticky sahnede bir ekrandır),
     sahneyi çıkarken SÖNDÜRMEK: ekranda "dolu ama boş" bir kare kalmıyor. */
  const { scrollYProgress: cikisHam } = useScroll({
    target: kap,
    offset: ["end end", "end start"],
  });
  /* ⚠️ ÇIKIŞ SÖNÜMÜ HAM İLERLEMEDEN, yaydan DEĞİL. Kamera yayı bilerek ağır
     (stiffness 52); sönümü de ona bağlayınca hızlı kaydırmada sahne geride
     kalıyor ve çoktan geçilmiş bir bölümün ilerleme rayı ekranda asılı
     görünüyordu. Sönüm gecikmemeli: sahne gittiyse gitmiş olmalı. */
  /* ⚠️⚠️ SÖNÜM 0'DA DEĞİL 0,3'TE BAŞLIYOR (2026-08-28, ÖLÇÜLDÜ). Kamera
     sıkıştırması kaldırılınca kamera beşinci durağa tam kabın dibinde varır
     oldu ve sönüm de orada başlıyordu: turun VARDIĞI kare, yani bütün turun
     kurduğu son kare, en kısa görünen kare oluyordu.
     ÖLÇÜLDÜ (yerel derleme, 1440x900, 60px adımlarla örnekleme):
       durak 1-4 -> her biri ~480px tam opaklıkta
       durak 5   -> 120px
     ⚠️ ÇÖZÜM KAMERAYI YENİDEN SIKIŞTIRMAK DEĞİL. Sıkıştırma turu hızlandırıyor
        ve sinematik tempo iki kez açıkça istendi; eski kod tempoyu korumak için
        kabı 340vh'den 440vh'ye çıkarmak zorunda kalmıştı. Sönümü geciktirmek
        aynı sonucu kabı büyütmeden veriyor: tur ne hızlanıyor ne uzuyor.
     ⚠️ SÖNÜM YİNE GECİKMEMELİ, yalnız BAŞLAMASI geç: aralık 0,3-0,7, yani
        çıkışın ilk üçte biri beşinci durağa ayrıldı, sönümün kendisi hâlâ
        çıkış bitmeden tamamlanıyor. Bu satırın üstündeki not geçerli: sahne
        gittiyse gitmiş olmalı, ekranda "dolu ama boş" bir kare kalmamalı.
     ⚠️⚠️ BU SAYI KABIN BOYUNA BAĞLI DEĞİL, İLK YAZIMDA ÖYLE SANDIM.
        `cikisHam` `offset: ["end end", "end start"]` kullanıyor ve o pencere
        tanım gereği TAM BİR GÖRÜNTÜ ALANI kadar kaydırma; kabın 300vh mi 340vh
        mi 440vh mi olduğu pencereyi değiştirmiyor. Yani mobil ile masaüstü
        arasında sönüm davranışı zaten aynı ve kabı değiştiren burayı ölçmek
        zorunda değil. Yanlış bir bağımlılık yazmak, sonraki kişiyi olmayan bir
        kısıta uydurur.
     ⚠️⚠️ NÖBETÇİSİ YOK ve olduğunu YAZMIYORUZ. İlk yazımda "nöbetçi ikisini
        birlikte kolluyor" dedim; öyle bir nöbetçi yoktu ve denetim `[0.3, 0.7]`
        değerini `[0, 0.4]`e geri alıp 18 landing testinin hepsinin yeşil
        kaldığını ölçtü. Bu depoda "olmayan nöbetçiye atıf" sınıfı ÜÇÜNCÜ kez
        çıktı; olmayan bir güvence, hiç güvence olmamasından kötü çünkü sonraki
        kişi ona güvenip ölçmeden değiştirir.
        Değeri değiştirirsen TARAYICIDA ÖLÇ: 1440x900'de `#nasil` boyunca
        kaydırıp beşinci durağın kaç piksel tam opaklıkta durduğuna bak.
        Ölçüm (08-28, canlı): düzeltmeden önce 120px, sonra 420px; diğer dört
        durak her biri ~480px. */
  const sahneOpak = useTransform(cikisHam, [0.3, 0.7], [1, 0]);

  /* ⚠️⚠️ DİP MASKESİ VE KAMERA SIKIŞTIRMASI KALDIRILDI (2026-08-28).
     İkisi de TEK BİR VARSAYIMA dayanıyordu: `#fark` (Odak) bu sahnenin çıkış
     ekranının üstüne `lg:-mt-[100svh]` ile biniyor. O bindirme aynı gün
     kaldırıldı (`Odak.tsx`, artık `relative z-20 h-auto`), yani ne takip
     edilecek bir kenar kaldı ne de yer açılacak bir bindirme.
     BIRAKILSAYDI NE OLUYORDU (1440x900, canlı ölçüm):
       ham 0,70 → maske 874px/1014px · boş   0px
       ham 0,85 → maske 415px/555px  · boş 345px
       ham 1,00 → maske   0px/96px   · boş 804px  (sahne opaklığı hâlâ 1)
     Yani sahne, altından hiçbir şey gelmeden siliniyordu: turun son ~800
     pikselinde ekran tamamen boşalıyordu.
     ⚠️ AYNI KUSUR MOBİLDE 08-25'te KAPANMIŞTI (`bindirmeBasi = 1` +
        `sahneMaske = "none"`; orada ölçülen sayı 796px). Masaüstü dalı açıkta
        kalmıştı. Bu düzeltme iki dalı TEK KOD yapıyor, yani bir daha
        ayrışamazlar.
     ⚠️ TUR KISALMADI, KISALTMA DA. Sıkıştırma kalkınca kamera pistin TAMAMINI
        kullanıyor; tempoyu korumak için kabın boyu `lg:440vh → lg:340vh`
        indirildi (gerekçe kabın kendi notunda). Kamera yine ~2.160px sürüyor
        (1440x900): 0,706 × 3.060 ≈ 1,0 × 2.160. Giden şey yalnız kuyruktaki
        ölü kaydırma.
     ⚠️ `pist`/`vh` ölçümü de silindi: tek okuyanları bu iki hesaptı. Maske ya
        da sıkıştırma yeniden gerekirse ÖNCE `Odak`ın bindirmesinin geri gelip
        gelmediğine bak; ölçüyü gözle değil `offsetHeight - innerHeight` ile
        kur (eski hâli git geçmişinde).

     ⚠️ Yay bilerek AĞIR (stiffness 52). Turun tamamı tek bir kamera hareketi;
        sert bir yay onu "hızlı düzeltme" gibi gösteriyor. Ağır yay film hissi
        veriyor. reduce-motion'da anlık. */
  const p = useScrubSpring(ham, reduce ? YAY_ANLIK : YAY_KAMERA);

  /* ⚠️ KAMERA SÜREKLİ, DURAKLARA ZIPLAMIYOR.
     İlk sürüm `useState(durak)` + `animate={{...}}` idi: kamera beş poz
     arasında sıçrıyordu, aralarda hiç hareket yoktu ve sahne "slayt" gibi
     okunuyordu. Şimdi ilerleme duraklar arasında SÜRÜKLENİYOR — kamera her
     an hareket hâlinde. Duraklar yalnız yörüngenin kontrol noktaları.
     Altyazı hâlâ ayrık (metin interpolasyona gelmez), ama geçişi aynı faza
     bağlı. */
  const ara = (al: (d: Durak) => number) =>
    useTransform(p, (v) => {
      const n = RAY.length - 1;
      const t = Math.min(n - 1e-6, Math.max(0, v * n));
      const i = Math.floor(t);
      const f = SINEMA(t - i);
      return al(RAY[i]) + (al(RAY[i + 1] ?? RAY[i]) - al(RAY[i])) * f;
    });

  const sMV = ara((d) => d.s);
  const cxMV = ara((d) => d.cx);
  const cyMV = ara((d) => d.cy);
  const rotateX = ara((d) => (reduce ? 0 : d.rx));
  const rotateY = ara((d) => (reduce ? 0 : d.ry));

  /* ⚠️ X ekseninde oran HEP 1: kare panelle aynı GENİŞLİKTE (mobilde de).
     Kısalan yalnız boy. İkisini birden `oran`a bağlarsan mobilde panel yatayda
     da kayar ve kenarından zemin görünür. */
  const x = useTransform([sMV, cxMV], ([sv, cv]: number[]) =>
    `${kelepce(0.5 - cv * sv, sv) * 100}%`,
  );
  const y = useTransform([sMV, cyMV, oranMV], ([sv, cv, ov]: number[]) =>
    `${kelepce(ov / 2 - cv * sv, sv, ov) * 100}%`,
  );

  useMotionValueEvent(p, "change", (v) => {
    const n = RAY.length - 1;
    setDurak(Math.min(n, Math.max(0, Math.round(v * n))));
  });

  const d = RAY[durak] ?? RAY[0];

  return (
    <section className="band pb-0" id="nasil" data-bolum="nasil" aria-label="Panelden görünüm">
      {/* ——— MASAÜSTÜ: kamera turu ——— */}
      {/* ⚠️ PİST MOBİLDE KISA (300vh vs 340vh): mobil rayda yakınlaşma yok,
          yalnız pan var, aynı pisti vermek turu ağır çekim yapıyordu.
          ⚠️⚠️ MASAÜSTÜ 440vh → 340vh (2026-08-28). 440, kamera turunu
             `bindirmeBasi` ile sıkıştırmanın BEDELİYDİ: tur pistin yalnız
             %70,6'sını kullanıyordu ve kalan %29,4 (900px) ölü kaydırmaydı.
             Sıkıştırma kalktığı için o bedel de kalktı; kamera artık pistin
             tamamını sürüyor ve MESAFE DEĞİŞMEDİ:
               önce: 0,706 × (3.960 − 900) = 2.160px
               sonra: 1,000 × (3.060 − 900) = 2.160px
             Yani tur ne hızlandı ne yavaşladı, yalnız kuyruğu kesildi.
          ⚠️ Bu değeri oynatırsan kamera hızını da oynatmış olursun; gözle
             değil bu çarpımla karar ver. */}
      <div ref={kap} className="relative h-[300vh] lg:h-[340vh]">
        <motion.div
          style={{ opacity: sahneOpak }}
          className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden"
        >
          {/* ⚠️ LETTERBOX KALDIRILDI, GERİ EKLEME.
              Sahnenin üstüne/altına 5,5vh'lik `bg-black` bant koyuyordu.
              Sayfanın zemini saf siyah DEĞİL; bant sayfadan ayrışıp iki koyu
              şerit olarak okunuyordu ve kullanıcı bunu üç kez "siyah boşluk"
              diye bildirdi. Tam sayfa taramasında saf siyah (#000) boyayan tek
              öğe buydu (mutlak 5.251-5.299 ve 6.131-6.179).
              Sinema hissi bantla değil; köşe karartması, 3B kamera ve
              sabitlenen sahne zaten onu veriyor. */}
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                "radial-gradient(55% 45% at 50% 46%, rgba(191,77,36,.22) 0%, transparent 72%)",
            }}
            aria-hidden
          />

          {/* ⚠️ pb-[11rem] ALTYAZI İÇİN AYRILMIŞ PAY. Altyazı artık akışta değil,
              sahnenin altına sabitlenmiş; bu dolgu olmadan panel serbest kalıp
              aşağı büyüyor ve altyazının ÜSTÜNE biniyor (ölçüldü: aralarındaki
              mesafe −6px ile −14px, yani çakışma). Altyazı bloğunun yüksekliğini
              veya bottom değerini oynatırsan burayı da oynat. */}
          <div className="relative z-10 mx-auto w-full max-w-[1320px] px-[var(--gutter)] pb-[13.5rem] lg:pb-[11rem]">
            <div className="[perspective:1600px]">
              <motion.div
                style={{ rotateX, rotateY }}
                ref={kare}
                /* ⚠️ MASAÜSTÜNDE kare panelin kendi kutusu; kamera turu onun
                   üstünde geziniyor. MOBİLDE artık pencere/kırpma YOK — panel
                   bir bütün olarak küçültülüyor (aşağıdaki nota bak). */
                className="relative overflow-hidden rounded-[var(--radius-big)] will-change-transform"
              >
              {/* ⚠️⚠️ KAMERA KATMANI ARTIK HER İKİ MODDA — mobilde de yakınlaşma
                  var (kullanıcı: "panel kısmında masaüstündeki gibi yakınlaştırma
                  şeyi yok"). Minyatüre geçerken tur yanlışlıkla kapatılmıştı.
                  Artık iki katman üst üste biniyor:
                    · dıştaki bu katman = KAMERA (durağa göre scale + pan)
                    · içteki `zoom` = MİNYATÜR (1262px paneli ekrana sığdırır)
                  Kamera `s:1`de panel minyatür hâlinde tam görünür, `s:1.75`te
                  KPI şeridine yakınlaşır. Panel masaüstü kompozisyonunda
                  olduğu için masaüstü rayının cx/cy değerleri burada da geçerli. */}
                <motion.div
                  style={{ scale: sMV, x, y, transformOrigin: "0 0" }}
                  className="will-change-transform"
                >
                {mobil ? (
                  /* ⚠️⚠️ MOBİL = MİNYATÜR (kullanıcı kararı 08-11: "masaüstündeki
                     panel görünümünün küçük bir varyasyonunu mobilde kullanalım").
                     Panel masaüstü kompozisyonunda (1262px, iki sütun) render
                     edilip `zoom` ile ekrana sığdırılıyor.
                     ⚠️ `zoom` KULLANILDI, `transform: scale` DEĞİL: scale
                        yerleşimi etkilemediği için dış kutu 583px yer kaplamaya
                        devam eder ve altyazının üstüne biner; `zoom` düzeni de
                        ölçekler, yükseklik kendiliğinden doğru olur.
                     ⚠️⚠️ BİLİNEN BEDEL — GERİ ALMAK İSTERSEN BURASI: bu yol
                        08-09'da bir kez denenip ELENMİŞTİ, gerekçesi dosyanın
                        üstündeki mobil-kamera notunda yazılı ("küçültülmüş
                        masaüstü kompozisyonunda etiketler 6-8px'e düşüyordu —
                        okunmuyordu"). Ölçüm: 1262px panel ~327px'e sığınca oran
                        0,26 ve 10px etiketler ~2,6px'e iniyor. Kullanıcı bunu
                        bilerek seçti; okunurluk yerine "ürünün bütünü" tercih
                        edildi. Geri dönülürse `MOBIL_KAMERA` rayı ve
                        `max-h-[46svh]` penceresi hâlâ yerinde duruyor. */
                  <div
                    className="w-[1262px]"
                    style={{ zoom: minyatur || undefined }}
                  >
                    {/* ⚠️ `hemenOynat` ŞART: `zoom` görünürlük tespitini bozuyor,
                        onsuz panelin içi boş kalıyor (gerekçe LivePanel'de). */}
                    <LivePanel hemenOynat />
                  </div>
                ) : (
                  <LivePanel />
                )}
                </motion.div>
              </motion.div>
            </div>

          </div>

          {/* ⚠️ ALTYAZI SAHNENİN ALTINA SABİT, panelin akışında DEĞİL.
              Önce panelin hemen altındaydı (mt-8) ve üstüne bir de yukarı
              çeken paralaks vardı: ölçüldü, panelle arası tur boyunca 54px'ten
              12px'e düşüyordu — yani altyazı panele yapışıyordu — altta ise
              81-123px boş kalıyordu.
              Şimdi altyazı sabit bir yerde duruyor (letterbox bandının hemen
              üstünde), panel kalan alanda ortalanıyor. Sinema altyazısı gibi:
              yeri değişmez, içeriği değişir.
              ⚠️ Panelin pb-[11rem] payıyla birlikte çalışıyor; birini
                 oynatırsan diğerini de oynat, yoksa çakışırlar. */}
          <div className="absolute inset-x-0 bottom-[3.5rem] z-30">
            <div className="mx-auto flex w-full max-w-[1320px] flex-col items-start gap-4 px-[var(--gutter)] lg:flex-row lg:items-end lg:justify-between lg:gap-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={d.lab}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: reduce ? 0.2 : 0.4, ease: [0.19, 1, 0.22, 1] }}
                  className="max-w-[44rem]"
                >
                  <p className="lab text-ac">{d.lab}</p>
                  <p className="mt-3 text-lead leading-relaxed text-t1">{d.metin}</p>
                </motion.div>
              </AnimatePresence>

              {/* durak rayı + sayaç */}
              <div className="flex shrink-0 items-center gap-3 pb-1">
                <div className="flex items-center gap-1.5">
                  {RAY.map((x, i) => (
                    <span
                      key={x.lab}
                      className="h-[3px] rounded-full transition-all duration-500"
                      style={{
                        width: i === durak ? 30 : 14,
                        background:
                          i === durak
                            ? "var(--color-ac)"
                            : i < durak
                              ? "var(--color-ac-fill)"
                              : "var(--color-line-3)",
                      }}
                    />
                  ))}
                </div>
                <span className="font-mono text-xs text-t3 tabular-nums">
                  {String(durak + 1).padStart(2, "0")} / {String(RAY.length).padStart(2, "0")}
                </span>
              </div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {d.lab}: {d.metin}
          </p>
        </motion.div>
      </div>

      {/* ⚠️ BURADA MOBİL İÇİN AYRI BİR DÜZ `<LivePanel />` VARDI, 08-09'da
          KALDIRILDI: tur artık mobilde de çalışıyor (yukarıdaki kap `lg`
          önekini bıraktı). İkisini birden bırakırsan panel sayfada İKİ KEZ
          render ediliyor — sahte arayüz iki kez sayılıyor ve `Counter`
          animasyonları iki yerde birden koşuyor. */}

      {/* ⚠️ BU BÖLÜMDEN İKİ BLOK KALDIRILDI, geri eklemeden önce oku:
          · "Tek sayı, üç referans" — kamera turunun dördüncü durağı birebir
            aynı cümleyi söylüyor.
          · MOTOR ŞERİDİ ("8 AI motorunda alıntılanmanı ölçüyoruz" + motor logoları
            + "Fiyatlandırmayı gör") — hemen altına gelen Sayılar bandı aynı
            şeyi söylüyor. Logolar kaybolmasın diye Odak'ın metin altı şeridine
                taşındı (bir ara Stats'taydı, o bölüm kaldırıldı). */}
    </section>
  );
}
