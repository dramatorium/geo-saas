"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  animate,
  AnimatePresence,
  cubicBezier,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { LivePanel } from "@/components/sections/LivePanel";

/* ⚠️ GÜVEN ŞERİDİ (`TrustBand`: "Lokal markalar Okami'ye güveniyor." +
   Lagant ve Karanfil logoları) 2026-09-08'de KALDIRILDI, kullanıcı kararı:
   markalar hero'nun altında görünmesin, yerine nav'a "Başarı hikayeleri"
   bağlantısı kondu. Aynı iki logo o sayfada (basari-hikayeleri/vakalar.ts)
   YAŞAMAYA DEVAM EDİYOR; görsel dosyalarını silme.
   ⚠️ Geri istenirse git geçmişinden al, yeniden yazma: bileşen ölçülmüş üç
      kural taşıyordu (alt boşluk neden `pb-20`, logolar neden `RevealItem`
      dışında, `sizes` neden 160px). */

/**
 * PANEL TURU — panelin üstünde gezen KAMERA.
 *
 * ⚠️⚠️⚠️ TUR ZİYARETÇİNİN ELİNDE, KAYDIRMANIN DEĞİL (2026-09-13 kullanıcı:
 *    "burası aşağıya kaydırınca değişmesin biz değiştirelim"). Bu dosyadaki
 *    "sabitlenen sahne", "pist", "kaydırma" geçen eski notlar o tarihten
 *    önceki davranışı anlatıyor; kamera matematiği ve duraklar aynen geçerli,
 *    yalnız ilerlemenin kaynağı değişti. Ayrıntı `p` tanımının üstünde.
 *    Kaydırmalı sürümün birebir kopyası bu turda scratchpad'e alındı ama
 *    orası kalıcı değil; geri dönülecekse bu notla kodu yeniden kur.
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

/* Durak değişiminde kameranın uçuş süresi (saniye). Uzak bir durağa atlarken
   süre mesafeyle uzuyor, tavanı var: beş durak ötesine 2 saniyeden uzun uçuş
   tıklamaya cevap vermiyor gibi okunur. */
const GECIS_TABAN = 0.9;
const GECIS_ADIM = 0.35;
const GECIS_TAVAN = 1.9;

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
      /* NOT (2026-09-14): TEK İFADE DEĞİŞTİ, cümlenin yapısı kullanıcının.
         "yapay zekâ arama sıralamalarınızı" idi; ürün sıra ölçmüyor, skor
         cevaplarda görünme oranı (görünür çalıştırma / toplam,
         services/queue/processors/citationScannerProcessor.js:726) ve SSS de
         başarının sıralamayla değil anılmayla ölçüldüğünü söylüyor
         (Faq.tsx:76). Ziyaretçi değerlendirmesi, sentez 4.7.
         Geri almak için "arama sıralamalarınızı". */
      "Dağılmış verilere veda edin. Hızlı analizden öncelikli görevlere kadar yapay zekâ cevaplarındaki görünürlüğünüzü tek bir kontrol panelinden yönetin.",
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
      /* NOT (2026-09-14): TEK İFADE DEĞİŞTİ. "gerçek zamanlı ölçüp" idi;
         tarama gerçek zamanlı değil, paketin sıklığıyla koşuyor:
           · haftalık: config/plans.js:272 (PRO kademesi), :296 (AGENCY),
             :407 (4 motorlu paket)
           · günlük: config/plans.js:432 (SEO + AI SEO Paketi Pro)
           · nöbet saatleri: config/env.js:693 (AGENT_CRON), :703 (AGENT_DAILY_CRON)
         Ücretsiz kademede otomatik tarama YOK, ömür boyu tek ölçüm
         (config/plans.js:214-215). Planda "düzenli olarak" önerilmişti,
         ücretsiz kademe için doğru olmadığından denetimde elendi.
         İKİNCİ DENETİMDE "paketinize göre" DE ELENDİ (2026-09-14): henüz
         paket seçmemiş ziyaretçi onu kendi paketi için okuyor, yani ücretsiz
         pakette de otomatik tarama varmış gibi. Yöntem bölümünün "1 ölçüm ne
         demek" maddesi aynı gerekçeyle "paketinize göre" yazmıyor
         (Yontem.tsx, o maddenin kaynak notu); iki yerde tek ölçüt var.
         Şimdiki ifade "ücretli paketlerde". Ziyaretçi değerlendirmesi, sentez
         4.7. Geri almak için "gerçek zamanlı ölçüp", ama iddia yanlıştı. */
      "Dümdüz sayılar bir anlam ifade etmez. Biz sitenizin performansını ücretli paketlerde haftalık ya da günlük ölçüp daha kolay anlaşılır şekilde önünüze sunuyoruz.",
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
            metin özellik saymayı bıraktı, özellik kaybolmadı.
         NOT (2026-09-14): bu not artık yarı doğru. "Yıllık" sekmesi maketten
            (LivePanel SERILER) de kaldırıldı, gerçek panelde karşılığı yok
            (panel/05-genel-bakis.js:640 yalnız Günlük/Haftalık/Aylık). İmleç
            etkileşimi duruyor. */
      /* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (sayfa 3).
         ⚠️⚠️ SAYI 6 DEĞİL 8. Kullanıcı "bizde 6 ai motoru yok mu?" diye sordu
            ve cümlesini 6 üzerinden yazdı; ÖLÇÜLDÜ, motor kaydında 8 var
            (Gemini · ChatGPT · Perplexity · Claude · Google AI Overviews ·
            Google AI Mode · Copilot · Grok). 6 yazmak ürünü OLDUĞUNDAN AZ
            gösterir ve `motor-sayisi-iddiasi` nöbetçisi kırmızı verir — o
            nöbetçi zaten tam bu hata için (panel bir zamanlar "6 motor"
            diyordu) yazılmıştı. */
      /* NOT (2026-09-14): 8 ARTIK TAVAN OLARAK YAZILIYOR. Cümle "8 yapay zekâ
         motoruyla" diyordu ve niteliksizdi; motor sayısı pakete bağlı:
         ücretsiz kademe 3 (config/plans.js:195, :211), 4 motorlu paket 4
         (:407), PRO ve AGENCY kademeleri 8 (:243, :277). "8'e kadar" üçünü de
         doğru anlatıyor; motor-sayisi-iddiasi nöbetçisi 8'i geçerli sayıyor.
         "durum raporu" da "görünüm" oldu: panelde ayrı bir günlük rapor yok,
         Günlük/Haftalık/Aylık bir pencere seçici (panel/05-genel-bakis.js:640,
         1/7/30 gün :2525) ve pakete kapılı değil. "planınıza göre" bu yüzden
         seçicinin önünden kalkıp motor sayısının önüne geçti. Ziyaretçi
         değerlendirmesi, sentez 4.7. Geri almak için eski cümle: "8 yapay
         zekâ motoruyla sadece genel gidişatı değil, planınıza göre günlük,
         haftalık ve aylık durum raporunu da sunuyoruz. Her motordaki
         performansınızı tek tek görüyorsunuz." */
      "Paketinize göre 8 yapay zekâ motoruna kadar ölçüyoruz; sadece genel gidişatı değil, günlük, haftalık ve aylık görünümü de sunuyoruz. Her motordaki performansınızı tek tek görüyorsunuz.",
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
      /* NOT (2026-09-14): "hedef" -> "rakip ortalaması". Maketteki "Sektör
         hedefi %45" satırının arkasında ölçüm yok; gerçek panelde o satır
         gizli (panel/05-genel-bakis.js:450-455) ve ziyaretçi %45'in nereden
         geldiğini sordu (sentez 4.2, 4.7). Rakip ortalaması ise ölçülüyor:
         fark = skor eksi rakip ortalaması (controllers/insightsController.js:1070,
         :1411) ve panel onu zaman çizelgesinde gösteriyor
         (panel/05-genel-bakis.js:660). Maketin skor kartı da aynı gün
         "Rakip ortalaması" oldu (LivePanel.tsx, RAKIP_ORTALAMASI). Durak
         etiketi "Tek sayı, üç referans" doğru kalıyor.
         Geri almak için "hedef", ama arkasında ölçüm yok. */
      "Panelimizle geçen dönem, şu anki dönem ve rakip ortalaması olmak üzere üç ayrı bazda performansınızı kolayca görüntüleyebilirsiniz.",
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

  /* ⚠️⚠️ İLERLEME KAYDIRMADAN DEĞİL, DURAKTAN (2026-09-13).
     Eskiden sahne 300vh/340vh'lik bir pistte sabitleniyor, kaydırma
     ilerlemesi ağır bir yaydan (stiffness 52) geçip kamerayı sürüyordu;
     pistin sonunda sahne bir çıkış sönümüyle kayboluyordu. Üçü de gitti:
       · pist yok, sahne tek ekranlık normal bir blok (sticky değil)
       · `p` artık bir MotionValue ve `durak` değişince `animate` ile hedefe
         uçuyor
       · çıkış sönümü yok: sahne sayfayla birlikte kayıp gidiyor, "boş ekranda
         asılı ray" sorunu (eski not, ölçülmüştü) artık oluşamıyor
     ⚠️ YUMUŞATMA `p`NİN ÜSTÜNDE, DURAK ARASINDA DEĞİL. Kaydırmalı sürümde
        SINEMA her iki durak arasına ayrı uygulanıyordu; tıklamayla uzak bir
        durağa atlarken bu, kameranın aradaki her durakta yavaşlayıp
        hızlanması demekti. Artık durak arası doğrusal, eğri tüm uçuşa bir kez
        uygulanıyor: tek adımda eskisiyle aynı, çok adımda kesintisiz.
     ⚠️ Uzak durağa atlarken kamera aradakilerin üstünden geçiyor. Bilinçli:
        "slayt" sıçraması yerine panelin içinde yol alan kamera (dosya başı).
     ⚠️ reduce-motion'da uçuş yok, kamera anında yerine geçiyor. */
  const p = useMotionValue(0);
  useEffect(() => {
    const n = RAY.length - 1;
    const hedef = n > 0 ? durak / n : 0;
    if (reduce) {
      p.set(hedef);
      return;
    }
    const mesafe = Math.abs(hedef - p.get()) * n;
    const kontrol = animate(p, hedef, {
      duration: Math.min(GECIS_TAVAN, GECIS_TABAN + GECIS_ADIM * Math.max(0, mesafe - 1)),
      ease: SINEMA,
    });
    return () => kontrol.stop();
  }, [durak, reduce, p, RAY.length]);

  const ara = (al: (d: Durak) => number) =>
    useTransform(p, (v) => {
      const n = RAY.length - 1;
      const t = Math.min(n - 1e-6, Math.max(0, v * n));
      const i = Math.floor(t);
      const f = t - i;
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

  /* ——— KONTROLLER ———
     Oklar, çizgi düğmeleri, klavye (sol/sağ ok) ve dokunmatik yatay kaydırma
     aynı `git`e gidiyor. Uçlarda sarmıyor: son durakta "sonraki" kapalı,
     başa dönmek için ilk çizgiye basılıyor. */
  const git = (i: number) => setDurak(Math.max(0, Math.min(RAY.length - 1, i)));
  const geri = () => git(durak - 1);
  const ileri = () => git(durak + 1);
  const tus = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      ileri();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      geri();
    }
  };
  /* ⚠️ Yalnız DOKUNMATİK işaretçi. Farede sürükleme metin seçimi ve grafik
     ipucuyla karışırdı; masaüstünde zaten oklar ve çizgiler var.
     ⚠️ Eşik: 50px ve yatay hareket dikeyin 1,5 katı. Daha düşük eşik, sayfayı
        aşağı kaydırırken hafif yana kayan başparmağı durak değişimi sanır. */
  const dokunBas = useRef<{ x: number; y: number } | null>(null);
  const dokunBasla = (e: PointerEvent<HTMLDivElement>) => {
    dokunBas.current = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY } : null;
  };
  const dokunBitir = (e: PointerEvent<HTMLDivElement>) => {
    const b = dokunBas.current;
    dokunBas.current = null;
    if (!b) return;
    const dx = e.clientX - b.x;
    const dy = e.clientY - b.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) ileri();
    else geri();
  };

  const d = RAY[durak] ?? RAY[0];

  /* ⚠️ ÜST DOLGU `band`in 96px'ini EZİYOR (2026-09-09 kullanıcı: hero ile
     panel arasında "büyük" boşluk istedi). Güven şeridi kaldırılınca (aynı
     gün) hero ile bu bölüm arasındaki tek ayraç `band`in 96px'i kalmıştı ve
     panel hero'nun hemen dibinden çıkıyordu.
     ⚠️⚠️ ÜÇ ADIMDA BURAYA GELİNDİ, ARA DEĞERLERİ GERİ GETİRME:
        · `pt-40 md:pt-60` (sabit 240px) -> kullanıcı "olmadı". Sorun miktar
          değil BİRİMDİ: 240px, 900 piksellik ekranın dörtte biri.
        · `pt-[35svh] md:pt-[70svh]` (900px'te 630px) -> hâlâ yetmedi;
          kullanıcı hero ile panelin üst kenarı arasında daha fazla boşluk
          istedi.
        · ARA SÜRÜM: masaüstünde TAM BİR EKRAN (`100svh`), mobilde yarım.
          Amaç boşluğu bir "geçiş" olmaktan çıkarıp duraklamaya çevirmekti.
        · BUGÜNKÜ (2026-09-12, iki adımda): kullanıcı önce "şuradaki devasa
          boşluk olmamalı" dedi, `100svh` kalkıp `.band`in kendi boşluğuna
          (96px) indi; sonra "biraz daha kısalt" deyince 40/56px'e çekildi.
          sonra iki kez daha "biraz daha" dedi.
          ÖLÇÜLDÜ: 1440x900'de hero ile panelin üstü arasındaki açıklık
          900 -> 96 -> 56 -> 28 -> 0px (mobilde 422 -> 0).
        ⚠️⚠️ ÜST DOLGU SIFIR VE BU KULLANICININ AÇIK TERCİHİ (üç kez "biraz
           daha" dedi). O gün panel bölümü hero'nun keskin kesim çizgisinin
           hemen altında başlıyordu. Bilinçli, "boşluk yanlış" diye geri açma.
        ⚠️⚠️ KONUM DEĞİŞTİ (2026-09-13): tur artık `Anlat.tsx` içinde MASA
           SAHNESİNİN ALTINDA. Dolgu yine sıfır; masa sahnesinin yazısı ile bu
           bölümün üstü arasında 1440x900'de 64px, 390x844'te 36px kalıyor
           (ölçüldü), üstüne yapışkan sahnenin kendi dikey ortalaması biniyor.
           Mobilde bu ortalama yüzünden yazı ile minyatür panel arasında uzun
           bir siyah aralık görünüyor; dolguyla değil sahne düzeniyle çözülür. 
        ⚠️ Bölümün İÇİNDEKİ payı buradan yönetme: kamera turunun kendi üst
           boşluğu aşağıdaki sabitlenmiş kapta.
        ⚠️ Bu yönde ÜÇ KEZ büyütülüp bir kez geri alındı. Tekrar büyütmeden
           önce sor; "duraklama" fikri kullanıcı tarafından reddedildi.
     ⚠️ Kamera pisti 2026-09-13'te kalktı: tur artık kaydırmayla değil
        kontrollerle ilerliyor ve bölüm tek ekranlık bir blok. */
  return (
    <section className="band pt-0 pb-0" id="nasil" aria-label="Panelden örnek görünüm">
      {/* ——— KAMERA TURU (ziyaretçi sürüyor) ———
          ⚠️ Eskiden burada 300vh/340vh'lık bir kaydırma pisti ve içinde
             sabitlenen (sticky) sahne vardı. Tur kontrollere geçince pistin
             işi kalmadı; sahne tek ekranlık normal bir blok.
          ⚠️ `touch-pan-y`: dikey kaydırma tarayıcıda kalsın, yatay dokunmatik
             hareket durak değiştirsin. */}
      <div className="relative">
        <div
          onPointerDown={dokunBasla}
          onPointerUp={dokunBitir}
          onPointerCancel={() => {
            dokunBas.current = null;
          }}
          className="relative flex h-[100svh] touch-pan-y flex-col justify-center overflow-hidden"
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
                  {/* "ÖRNEK GÖRÜNÜM" İŞARETİ (2026-09-14, ziyaretçi değerlendirmesi,
                      sentez 4.7). Turdaki sayılar örnek (LivePanel.tsx dosya
                      başı: prototipten; SERILER notu: temsilî), ama bento
                      kartlarının aksine hiçbir yerde "örnek" yazmıyordu ve
                      ziyaretçi rakamları gerçek müşteri verisi sandı. İfade
                      bento etiketiyle aynı (anlat/Bento.tsx, OrnekEtiketi).
                      Panelin İÇİNE konmadı: LivePanel'de responsive önek yok
                      ve mobilde zoom yaklaşık 0,26 ile yazı 2,6px'e iner
                      (LivePanel.tsx, önek yasağı notu). Bölümün aria-label'ı
                      ve ekran okuyucu özeti de "örnek görünüm" diyor.
                      Geri almak için span'i sil. */}
                  <p className="lab text-ac">{d.lab}<span className="text-t3"> &middot; Örnek görünüm</span></p>
                  <p className="mt-3 text-lead leading-relaxed text-t1">{d.metin}</p>
                </motion.div>
              </AnimatePresence>

              {/* ⚠️⚠️ DURAK KONTROLLERİ (2026-09-13): tur buradan ilerliyor.
                  Çizgilerin her biri bir düğme; iki yanda ok; odak bu grupta
                  iken klavyede sol/sağ ok da çalışıyor.
                  ⚠️ DOKUNMA ALANI GÖRÜNENDEN BÜYÜK (2026-09-13). Önce ölçüldü
                     (1512 ve 390px): oklar 36x36, çizgi düğmeleri 14x24 (etkin
                     30x24); ikisi de 44px'in altındaydı. GÖRÜNEN HİÇBİR ŞEY
                     DEĞİŞMEDİ, alan görünmez `::after` ile büyüdü (Button.tsx
                     `sm` ölçüsündeki kalıp):
                     · oklar: halka 36px, alan 44x44. İnset 5px, 4px DEĞİL:
                       mutlak konumlu `::after` DOLGU kutusundan hesaplanıyor
                       ve okta 1px kenarlık var (36 - 2 = 34, her yöne 5px ile
                       44). İlk yazımda `-inset-1` vardı ve alan 42x42
                       ölçüldü (2026-09-13 denetimi; not yine de "44" diyordu).
                     · çizgiler: dikeyde 44px. Yatayda her düğmeye 3px iç pay
                       verildi ve kaptaki 6px boşluk kalktı: çubuklar arası
                       görünen mesafe yine 6px, düğmeler aralıksız yan yana
                       (etkin olmayan 20x44, etkin 36x44). Kabın -3px yan payı
                       grubun görünen genişliğini sabit tutuyor.
                  ⚠️ `h-11` ya da `size-11` KULLANILMADI, bilerek: satır 36px'ten
                     44px'e çıkar ve mobilde altyazıyı 8px yukarı iterdi; bu
                     turda yerleşimin kıpırdamaması istendi.
                  ⚠️ ÇİZGİ DÜĞMELERİNİN ODAK HALKASI OFSETSİZ (2026-09-13).
                     Buradaki odak sınıfları o güne kadar globals.css'teki
                     katmansız genel kurala yenildiği için hiç uygulanmıyordu;
                     kural katmana alınınca 2px ofset devreye girecekti. Halka
                     2px kalın, yani dış kenarı düğmenin 4px dışına çıkardı;
                     komşu çubuk kendi kutusunun 3px içinden başlıyor ve halka
                     ona 1px binerdi (hesap). Ofset 0 ile dış kenar 2px'te,
                     komşu çubukla arada 1px kalıyor. Oklarda 2px ofset
                     duruyor, yanlarında bitişik hedef yok. */}
              <div
                role="group"
                aria-label="Panel turu durakları"
                onKeyDown={tus}
                className="flex shrink-0 items-center gap-2.5 pb-1"
              >
                <button
                  type="button"
                  onClick={geri}
                  disabled={durak === 0}
                  aria-label="Önceki durak"
                  className="relative grid size-9 cursor-pointer place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 after:absolute after:-inset-[5px] after:content-[''] hover:border-line-3 hover:text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac disabled:cursor-default disabled:opacity-35"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
                <div className="-mx-[3px] flex items-center">
                  {RAY.map((x, i) => (
                    <button
                      key={x.lab}
                      type="button"
                      onClick={() => git(i)}
                      aria-label={`${i + 1}. durak: ${x.lab}`}
                      aria-current={i === durak ? "step" : undefined}
                      className="relative grid h-6 cursor-pointer place-items-center rounded-sm px-[3px] after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ac"
                    >
                      <span
                        className="block h-[3px] rounded-full transition-all duration-500"
                        style={{
                          width: i === durak ? 30 : 14,
                          /* ⚠️ RAY DÖRT KEZ RENK DEĞİŞTİRDİ, SON HÂLİ TERRAKOTA:
                           aksan -> mavi -> beyaz -> aksan (hepsi 2026-09-08/09,
                           kullanıcı isteğiyle). Yani turuncu burada BİLEREK
                           duruyor; sayfanın geri kalanı maviye/beyaza geçerken
                           atlanmış sanma.
                           ⚠️ Üç durum aynı aileden: aktif okunur aksan,
                              geçilmiş koyu dolgu, sıradaki neredeyse zemin.
                              Buraya hex yazma, jetonlar üstünden gitsin. */
                          background:
                            i === durak
                              ? "var(--color-ac)"
                              : i < durak
                                ? "var(--color-ac-fill)"
                                : "var(--color-line-3)",
                        }}
                      />
                    </button>
                  ))}
                </div>
                <span className="font-mono text-xs text-t3 tabular-nums">
                  {String(durak + 1).padStart(2, "0")} / {String(RAY.length).padStart(2, "0")}
                </span>
                <button
                  type="button"
                  onClick={ileri}
                  disabled={durak === RAY.length - 1}
                  aria-label="Sonraki durak"
                  className="relative grid size-9 cursor-pointer place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 after:absolute after:-inset-[5px] after:content-[''] hover:border-line-3 hover:text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac disabled:cursor-default disabled:opacity-35"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {d.lab}: {d.metin}
          </p>
        </div>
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
