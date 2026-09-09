"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useVideoUyandirma } from "@/lib/videoUyandirma";
import { useSabitEkranY } from "@/lib/ekranYuksekligi";

/**
 * HERO FONU — KAYDIRMAYA BAĞLI SÜRÜKLENEN video. OTOMATİK OYNAMAZ.
 *
 * Kullanıcı isteği: "4k video scrolly animation olacak otomatik değil."
 * Video hiç `play()` edilmiyor; `currentTime` doğrudan kaydırmadan sürülüyor.
 * Kaydırmayı durdurursan görüntü durur, geri kaydırırsan geri sarar.
 *
 * Görsel Higgsfield'da üretildi: minyatür diorama karesi (nano_banana_2, 2k),
 * sonra o kareden yavaş kamera hareketi (kling3_0_turbo, 5sn), sonra
 * Topaz (topaz_video) ile 2160p'ye AI upscale.
 * ⚠️ Bu sahne hero'ya bilerek geri getirildi. Daha önce "sahne/obje olmasın"
 *    kararı vardı; kullanıcı Prisma referansıyla iki kez açıkça istedi.
 *
 * ⚠️ TÜM KARELER ANAHTAR KARE (ffmpeg -g 1 -keyint_min 1 -sc_threshold 0).
 *    Normal kodlamada anahtar kareler arası ~2sn olur ve `currentTime`
 *    atandığında tarayıcı en yakın anahtar kareye gider — kaydırırken görüntü
 *    kilitlenip sıçrar. Tüm-kare kodlama bunu çözüyor ama DOSYAYI BÜYÜTÜYOR;
 *    bedeli bilinçli.
 *      3840px · 24fps · crf32 → 5,66MB   (yalnız çok büyük ekranlar)
 *      2560px · 24fps · crf30 → 3,80MB   (tipik Retina dizüstü — VARSAYILAN)
 *      1920px · 24fps · crf28 → 3,05MB   (Retina olmayan)
 *
 * ⚠️ ÜÇ KADEME VAR VE ORTASI TİPİK MAC'E GİDİYOR — 3840'ı herkese verme.
 *    3840, kaydırma akıcılığını ÇÖZME maliyetiyle tavanlıyor: bir seek ~23ms,
 *    yani fon ne kadar kare içerirse içersin ~40 fps'te takılıyor. Ölçüldü
 *    (1512×2 ekran, Input.synthesizeScrollGesture ile yerel kadansta):
 *      1000 px/sn kaydırmada sunulan ayrı kare — 3840: 38/121 · 2560: 69/121
 *    Maliyet birleştirmede DEĞİL çözmede: aynı dosya tam ekranda 23,3ms,
 *    200×112px kutuda 23,2ms, display:none'da 23,2ms. Yani küçültmek,
 *    blur'lamak, opacity düşürmek HİÇBİR ŞEY kazandırmaz.
 *    Peki keskinlikten kaybediyor muyuz? HAYIR — ekrandaki gerçek ölçekte
 *    (object-cover videoyu 3200×1800'e çıkarıyor) ölçüldü, üç ayrı karede:
 *      kare 20 → 3840: 1,782 · 2560: 1,825
 *      kare 55 → 3840: 1,849 · 2560: 1,899
 *      kare 95 → 3840: 1,876 · 2560: 1,920
 *    2560 daha keskin ÖLÇÜYOR, çünkü 3840'ın fazladan pikselleri crf32'de
 *    sıkıştırma yumuşamasına gidiyor. Gözle de ayırt edilemedi.
 *    3840 kademesi yine de DURUYOR: 5K/Studio Display gibi >3400 aygıt
 *    pikselli ekranlarda 2560 gerçekten yumuşar, orada 4K'nın karşılığı var.
 *
 * ⚠️ KARE HIZINI 24'ÜN ALTINA DÜŞÜRME. Bir ara 12, sonra 10fps denendi ve
 *    "dosya yarıya iniyor, göz farkı görmez" diye yazılmıştı — YANLIŞTI,
 *    kullanıcı hemen yakaladı ("kaydırınca takıla takıla gidiyor").
 *    Sebebi ölçüldü: sürükleme aralığı BİR EKRAN BOYU, yani klibin TAMAMI
 *    ~900px'e sığıyor. 10fps'te 50 kare = her 18 pikselde bir görüntü
 *    sıçraması, ve ardışık kareler arası fark 2,66/255 (49 geçişin 49'u
 *    >2,0) — yani sıçramalar küçük değil, kamera gerçekten atlıyor.
 *    24fps'te 121 kare = 900px'te 7,4 px/kare. Ekran yüksekliğine göre:
 *      700px → 5,8 px/kare · 900 → 7,4 · 1100 → 9,1 · 1400 → 11,6
 *    CRF seçimi de ölçüldü (kaynağa SSIM sadakati): crf28 0,9919/8,70MB ·
 *    crf30 0,9908/7,05 · crf32 0,9894/5,66 · crf34 0,9875/4,70. Sadakat
 *    farkı %0,44 iken boyut farkı %46 — crf32 o yüzden seçildi.
 *
 * ⚠️ 4K ARTIK GERÇEK, AMA KAYNAK DEĞİL — TÜRETİLMİŞ. Model 1284×716 verdi;
 *    ilk denemede lanczos ile büyütmüştüm ve kullanıcı "4k değil, keskin
 *    gözükmüyor" dedi — haklıydı, lanczos detay uydurmaz. Şimdiki dosya
 *    Topaz AI upscale'inden geliyor. ÖLÇÜLDÜ (aynı kare, 900×600 kırpma,
 *    komşu-piksel kenar farkı): lanczos 1,87 → Topaz 2,42.
 *    Yeniden üretirsen ölç; kaynağı lanczos'a geri düşürme.
 *
 * ⚠️ CRF'İ YUKARI ÇEKME. crf36'da dosya 2,7MB'a iniyor ama Topaz'ın kazandırdığı
 *    yosun lifi / kaya yüzeyi detayı tam da orada eriyor — yani küçültme bu
 *    işin bütün amacını siliyor. Bedeli ödemeye değer bulundu.
 *
 * ⚠️⚠️ MOBİLDE ARTIK VİDEO VAR (08-09, kullanıcı: "hero hareket etmeli").
 *    Eskiden durağan kare vardı, iki gerekçeyle:
 *      1) BOYUT — çözüldü. En küçük masaüstü kodlaması `sahne.mp4` 3,0 MB ve
 *         mobil sayfanın TOPLAMI 464 KB'dı, yani 6,5 kat. ffmpeg ile 960px
 *         genişlikte `sahne-mobil.mp4` üretildi: **0,34 MB**. Kare aralığı
 *         (`-g 12`) bilerek KISA — kare sürmede seek maliyetini belirleyen şey
 *         çözünürlük değil, en yakın anahtar kareye olan mesafe.
 *      2) iOS SAFARI — ÇÖZÜLMEDİ, RİSK DURUYOR. Safari duraklatılmış videoda
 *         `currentTime` atamasını takılarak işliyor. Burada yalnız Chrome test
 *         edilebiliyor; iOS'ta sürükleme kesik kesik olabilir. Kullanıcıya
 *         söylendi. Şikâyet gelirse en ucuz geri dönüş: `GENIS_ESIK` altında
 *         `"mobil"` yerine yine `"yok"` döndür (tek satır).
 *
 * ⚠️ REDUCE-MOTION'DA DA VİDEO YOK. Kaydırmaya bağlı hareket 07-12 kuralına
 *    göre yaşar, ama burada mesele hareket değil: hiç oynatılmayacak 1,5-2,7MB
 *    indirmenin anlamı yok. Durağan kare aynı görüntüyü veriyor.
 *
 * ⚠️ preload="auto" ŞART. `metadata` ile bırakılırsa ilk kaydırmada video
 *    henüz tamponda olmadığı için kareler gelmiyor, sahne donuk duruyor.
 */

/* Kademe eşikleri. GENIS_ESIK css px, diğer ikisi AYGIT pikseli (css × dpr).
   ⚠️ 3840'ı herkese vermek YANLIŞ — ölçüldü, aşağıdaki nota bak. */
const GENIS_ESIK = 900; // css px — altında MOBİL kodlama (bkz. Katman notu)
const ORTA_ESIK = 2200; // aygıt px — üstünde 2560
const YUKSEK_ESIK = 3400; // aygıt px — üstünde gerçek 3840
const FPS = 24; // kodlanan kare hızı; kare ayıklaması buna dayanıyor
const SEEK_TAVAN = 400; // ms — bir seek bu kadar sürerse takılmış say, kilidi aç

type Katman = null | "yok" | "mobil" | "1920" | "2560" | "4k";

export function HeroFon() {
  const reduce = useReducedMotion();
  const [katman, setKatman] = useState<Katman>(null);
  const video = useRef<HTMLVideoElement>(null);
  /* ⚠️⚠️ SÜRÜKLEME PAYDASI ARTIK `useSabitEkranY`DEN (2026-09-09 hata
     düzeltmesi). Burada `window.innerHeight` doğrudan okunuyordu ve iOS'ta
     adres çubuğu her açılıp kapandığında `resize` + değişmiş yükseklik
     üretiyor; payda değişince AYNI `scrollY` başka bir kare istiyordu, yani
     kullanıcı hiç kaydırmadan fon kendi kendine oynuyordu (kullanıcı bildirdi).
     Gerekçenin tamamı `lib/ekranYuksekligi.ts`te. */
  const ekranY = useRef(800);
  const sabitY = useSabitEkranY();
  useEffect(() => {
    if (sabitY > 0) ekranY.current = sabitY;
  }, [sabitY]);
  const { scrollY } = useScroll();

  /* Sürükleme durumu — hepsi ref, hiçbiri render tetiklemiyor. */
  const sonKare = useRef(-1); // en son İSTENEN kare (gereksiz seek'i eler)
  const hedef = useRef<number | null>(null); // bekleyen seek konumu
  const mesgul = useRef(false); // uçuşta seek var mı
  const basladi = useRef(0); // uçuştaki seek'in başlangıç zamanı

  /* ⚠️⚠️ iOS SAFARI KAPISI — gerekçenin tamamı `lib/videoUyandirma.ts`te.
     Kısaca: oynatılmamış videoda seek edilen kare boyanmıyor ama seek poster'ı
     kaldırıyor, yani kaydırma başlar başlamaz hero fonu boşalıyordu. Video bir
     kez uyandırılmadan `currentTime`e DOKUNULMUYOR. */
  const { durum, hazir } = useVideoUyandirma(
    video,
    !reduce && katman !== null && katman !== "yok",
  );

  useEffect(() => {
    const olc = () => {
      /* ⚠️ Yükseklik BURADA okunmuyor (yukarıdaki nota bak); bu ölçüm yalnız
         genişlik ve piksel oranına bakan KADEME seçimi için. */
      const g = window.innerWidth;
      const dpr = window.devicePixelRatio || 1;
      const aygit = g * dpr;
      setKatman(
        g < GENIS_ESIK
          ? "mobil"
          : aygit >= YUKSEK_ESIK
            ? "4k"
            : aygit >= ORTA_ESIK
              ? "2560"
              : "1920",
      );
    };
    olc();
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  /* Bekleyen hedefi uygula. Aynı anda YALNIZ BİR seek uçuşta olur.
     ⚠️ Bunu "gereksiz karmaşa" diye sadeleştirme. Eskiden her kaydırma tikinde
        koşulsuz `currentTime` atanıyordu; 10fps'te bu tolere edilebiliyordu ama
        24fps'te saniyede çok daha fazla istek doğuyor ve tarayıcı BİTMEMİŞ
        seek'i iptal edip yenisine başlıyor. Sonuç ters: sürükleme daha da
        kesik kesik oluyor. Burada her seek'in bitmesi bekleniyor, bu sırada
        gelen kaydırmalar tek bir "en son hedef"te birikiyor — yani hiçbir
        girdi kaybolmuyor, sadece ara istekler atlanıyor. */
  const uygula = useCallback(() => {
    const v = video.current;
    if (!v || hedef.current === null) return;
    /* Emniyet supabı: `seeked` bazı tarayıcılarda kaynak değişimi/görünmez
       sekme gibi durumlarda hiç gelmiyor. O hâlde kilit kalıcı olur ve sahne
       tamamen donar — takılmadan beter. SEEK_TAVAN sonrası zorla devam et. */
    if (mesgul.current && performance.now() - basladi.current < SEEK_TAVAN) return;
    const t = hedef.current;
    hedef.current = null;
    mesgul.current = true;
    basladi.current = performance.now();
    v.currentTime = t;
  }, []);

  /* Sürükleme: hero bir ekran boyunca çekilirken video baştan sona gidiyor.
     ⚠️ Aralık HeroSahne'deki çekilme aralığıyla AYNI (0 → ekran yüksekliği).
        Birini değiştirirsen diğerini de değiştir, yoksa video hero yerinde
        dururken bitiyor ya da hero gittikten sonra oynamaya devam ediyor. */
  useMotionValueEvent(scrollY, "change", (y) => {
    const v = video.current;
    if (!v || !v.duration || Number.isNaN(v.duration)) return;
    /* ⚠️ UYANMADAN SEEK YOK. Bu satır kalkarsa iOS'ta ilk kaydırmada poster
       gidiyor ve yerine kare gelmiyor; hero fonu tamamen boşalıyor. */
    if (!hazir.current) return;
    const o = Math.min(1, Math.max(0, y / ekranY.current));

    /* Kareye yapıştır. İki kazanç: (1) aynı kareyi tekrar isteyen kaydırma
       tikleri tamamen eleniyor — yavaş kaydırmada isteklerin çoğu bu; (2) hedef
       kare ORTASI olduğu için ondalık yuvarlama komşu kareye kaçamıyor. */
    const kare = Math.round(o * (v.duration * FPS - 1));
    if (kare === sonKare.current) return;
    sonKare.current = kare;
    hedef.current = (kare + 0.5) / FPS;
    uygula();
  });

  /* ⚠️⚠️ GÖRSEL HER ZAMAN ALTTA DURUYOR, VİDEO ONUN ÜSTÜNE BİNİYOR (08-20).
     Eskiden ikisi BİRBİRİNİN YERİNE geçiyordu ve bu bir YARIŞ üretiyordu:
     ilk boyamada `katman === null` olduğu için `<Image priority>` çiziliyor,
     hidrasyon bitince yerini `<video>` alıyordu. Hangisinin kazandığı ağa ve
     CPU'ya bağlıydı:
       · görsel kazanırsa  → LCP ~2,0 sn (yerelde üç turda da ölçüldü)
       · hidrasyon kazanırsa → görsel HİÇ boyanmadan DOM'dan çıkıyor, geriye
         LCP adayı olarak yalnız videonun posteri kalıyor ve o poster AYRI bir
         adresten (`/img/hero-sahne.webp`) hidrasyondan SONRA indirilmeye
         başlıyor → LCP 8,0 sn (PageSpeed mobil ölçümü).
     Aynı sahne iki farklı adresten iki kez iniyordu: `<Image>` optimize edilmiş
     `/_next/image?...w=1200&q=75`i ÖN YÜKLÜYOR, `poster` ise ham dosyayı.
     Artık tek adres var, görsel hiç sökülmüyor ve LCP adayı ilk boyamada
     hazır oluyor.
     ⚠️ `poster` KALDIRILDI, bilerek: alttaki görsel zaten aynı kareyi
        gösteriyor. Bu, `videoUyandirma`da yazılı iOS riskini de yumuşatıyor —
        seek posteri kaldırdığında arkada boş kutu değil sahnenin kendisi var.
     ⚠️ SAYDAMLIK SARMALAYICIDA. İkisine ayrı ayrı `opacity-70` verilirse
        video boyandığı anda iki yarı saydam katman üst üste biniyor ve fon
        koyulaşıyor. Sarmalayıcı %70, çocuklar tam opak: video gelmeden görüntü
        "görsel %70", geldikten sonra "video %70" — yani bugünküyle birebir aynı.
     ⚠️ `fill` KONUMLANDIRILMIŞ ATA İSTİYOR; sarmalayıcı `absolute inset-0`. */
  const videoGoster = !(reduce || katman === null || katman === "yok" || durum === "basarisiz");

  return (
    <div className="absolute inset-0 opacity-70">
      {/* ——— FİLM GRENİ ———
          ⚠️ 2026-08-24, prototipten taşındı. Fotoğraf ve gradyanların üstüne
             çok düşük yoğunlukta bir doku; düz koyu yüzeylerin "dijital"
             görünmesini kırıyor. SVG gürültüsü veri URI'si, dış istek YOK.
          ⚠️ YALNIZ HERO'DA: her bölüme koymak hem gürültü yapıyor hem her
             kaydırmada yeniden rasterleniyor.
          ⚠️ `pointer-events:none` sınıfın içinde: bu katman görselin ÜSTÜNDE
             ve tıklamayı yutmamalı. */}
      <span className="gren" aria-hidden />
      {/* ⚠️⚠️ `fetchPriority="high"` AYRICA VERİLİYOR, `priority` YETMİYOR
          (08-20, Lighthouse `lcp-discovery-insight` başarısız). `priority` bir
          `<link rel=preload as=image>` üretiyor ama o etikete `fetchpriority`
          KOYMUYOR; sonuçta LCP görseli, kafada ONDAN ÖNCE duran DÖRT font
          ön yüklemesiyle aynı öncelikte sıraya giriyor.
          ÖLÇÜLDÜ (Lighthouse LCP dökümü): kaynak indirme süresi 1.552 ms.
          Görselin kendisi 36,5 KB, yani ~1,6 Mbps'te saf aktarımı ~180 ms;
          aradaki fark beklemek. Ön yüklenen fontlar 220 KB ve tam o borudan
          geçiyorlar. `high` görseli o kuyruğun önüne alıyor. */}
      <Image
        src="/img/hero-sahne.webp"
        alt=""
        fill
        sizes="100vw"
        priority
        fetchPriority="high"
        className="object-cover object-center"
      />
      {videoGoster && (
        <video
          ref={video}
          muted
          playsInline
          preload="auto"
          aria-hidden
          onSeeked={() => {
            mesgul.current = false;
            uygula(); // bu sırada biriken hedef varsa gecikmeden yakala
          }}
          className="absolute inset-0 h-full w-full object-cover object-center"
        >
          <source
            src={
              katman === "4k"
                ? "/vid/sahne-4k.mp4"
                : katman === "2560"
                  ? "/vid/sahne-2560.mp4"
                  : katman === "mobil"
                    ? "/vid/sahne-mobil.mp4"
                    : "/vid/sahne.mp4"
            }
            type="video/mp4"
          />
        </video>
      )}
    </div>
  );
}
