"use client";

import { type CSSProperties } from "react";
import { HeroFon } from "@/components/sections/HeroFon";
import { motion } from "motion/react";
import { useReducedMotion } from "motion/react";
import { ArrowRight } from "@/components/ui/Icons";
import { snap } from "@/lib/motion";

/* Denetim bulguları ve karşılıkları:
   · mobilde hero 1435px yüksekti, son içerik 572px'te bitiyordu → 861px ölü alan.
     Sabit yükseklik KALKTI; boşluk artık içerikten geliyor.
   · arama alanında outline:none vardı ve yerine bir şey konmamıştı → odak görünmezdi.
     Şimdi kabın kendisi odak halkasını taşıyor (:focus-within).
   · "görünür" italik serif: markanın imza kelimesi, LCP başlığın içinde. Tek kullanımlık
     dördüncü aile olmasına rağmen KORUNDU — Bricolage'dan farkı, burada anlam taşıyor. */

/* Satır kırılmaları BİLEREK sabit. Kelime akışına bırakılırsa italik "görünür"
   birinci satırın kuyruğuna düşüyor ve vurgu kelimesi satır sonunda kayboluyor.

   ⚠️⚠️ BAŞLIK ÜÇ KEZ DEĞİŞTİ, TARİHÇEYİ OKU:
      1) "Her yerde / görünür ol, / ölçerek." (özgün hâli)
      2) "Okami ile / yapay zekâda / görünür ol." (08-07)
      3) "Yapay zekâ / aramalarını / domine edin." (kullanıcının cümlesi)
      4) "Yapay zekâda / dominant olun." (kullanıcının ikinci önerisi)
         — çünkü RAKİP TARAMASI "görünür ol"u çürüttü.
      5) "Yapay zekâda / lider olun." (YÜRÜRLÜKTEKİ, 08-15 kullanıcı kararı:
         "dominant yerine lider olsun")
      ⚠️ 3 ile 4 ARASINDAKİ FARK önemsiz değil: 3'te nesne var ("aramaları"),
         yani ne domine edileceği söyleniyor ve fiil aktif. 4 daha kısa ve
         daha kurumsal ama nesnesiz, yani vaat bir tık soyut. Geri dönmek
         istersen LINES'ı 3 satıra çevirmen yeter, vuruş tablosu satır
         sayısını kendi okuyor.
      ⚠️ 5'in 4'ten farkı yalnız TON: "dominant" bir yabancı sıfat ve iddiayı
         saldırgan kuruyor, "lider" aynı vaadi Türkçe ve kurumsal söylüyor.
         Uzunluk da düştü (8 -> 5 karakter), satır dengesi aşağıda güncellendi.

   ⚠️⚠️ TARAMA SONUCU, TAHMİN DEĞİL (31 global + 17 TR hero'su birebir alındı):
      · "görünür/görünürlük" TR'de 10/17, globalde 13/31 hero'da geçiyor.
        Kategorinin dolgu kelimesi, ayırt edici değil. GERİ GETİRME.
      · Motor adlarını yan yana dizmek (ChatGPT + Gemini + Perplexity) 15/31.
        Bu yüzden alt cümlede motor listesi YOK, bilerek.
      · "Türkiye'nin ilk" iddiası üç ayrı firmada (Botfusions, Sheltron,
        Türk SEM). Sinyal değeri sıfır, bu şeride girme.
      · Bir rakip alt başlığında "Görünme Garantisi" veriyor; LLM çıktısı
        olasılıksal olduğu için ölçülemez bir vaat. Buraya asla garanti yazma.
      ⚠️ "Domine et" GLOBALDE doymuş bir kalıp (Own/dominate/control 5/31:
         Goodie, Rankscale, Evertune, NoGood, Bluefish) AMA 17 TR sitesinin
         HİÇBİRİNDE yok. Hedef pazar Türkiye olduğu için kabul edildi;
         İngilizce bir sayfa açılırsa bu başlık orada ayırt edici DEĞİL.

   ⚠️⚠️ ANAHTAR KELİMELER DAĞITILDI, H1'E YIĞILMADI:
        ön başlık → "Geleneksel SEO'nun önüne geçin" (kullanıcının cümlesi)
        H1        → iddia cümlesi, anahtar kelime zorlaması yok
        alt cümle → "Okami" + "yapay zekâ danışmanlığı" + "GEO" tam ifadeleri
      Kural: arama motorunun okuduğu yere doymuş kelime, insanın okuduğu yere
      ayırt edici cümle. "Okami" H1'den çıkınca alt cümlenin BAŞINA alındı,
      marka şartı orada karşılanıyor.
      Üçünü birden H1'e koymak "kısa ve vurucu" şartını öldürüyordu; arama
      motorları ön başlık + H1 + alt cümleyi zaten tek blok olarak okuyor.
      Anahtar kelimeleri H1'e taşımak istersen alt cümleden ÇIKAR, iki yerde
      birden tekrarlama.

   ⚠️⚠️ İTALİK SERİF ARTIK YOK (08-15). Vurgu kelimesi krem sürümden beri italik
      serifti ("görünür" -> "dominant" -> "lider") ve markanın imza kelimesi diye
      korunmuştu. Kullanıcı 08-15'te kaldırttı: "lider kelimesini 'olun' kelimesi
      gibi yap, aynı font". Başlık artık tek font, tek stil.
      Sonucu: `.font-accent` ve EB Garamond'un site genelinde başka kullananı
      yok. Kural ve font kaydı silinmedi, geri dönüş tek satır (gerekçe
      globals.css'teki kuralın başında). */
/* ⚠️ İKİ SATIR, üç değil: "Yapay zekâda lider olun." 24 karakter, üçe
   bölününce son satır tek kelimeye ("olun.") düşüyor ve yığın dengesiz
   duruyor. İkiye bölünce 12 + 11 karakter, dengeli.
   ⚠️ Rakamlar 08-15'te güncellendi ("dominant" -> "lider"); ikinci satır 14'ten
      11 karaktere indi, ilk satır artık bir tık uzun ama fark tek karakter,
      yığın hâlâ dengeli duruyor. */
type Parca = { t?: string; cls?: string; ikon?: boolean };

const LINES: Parca[][] = [
  /* ⚠️⚠️ 2026-08-28 (kullanıcı, PC tasarım geri bildirimi sayfa 1):
     "Yazı alt alta yazmasın ve yazıdaki simgeyi kaldır, 'yapay zekada
     görünür olun' olarak değiştirilebilir."
     · İKİ SATIR → TEK SATIR: dizi artık tek eleman.
     · GEMİNİ SİMGESİ KALDIRILDI (`{ ikon: true }`). `GeminiIkon` bileşeni
       ve `.gemini-parilti` sınıfı DOSYADA DURUYOR ama burada çağrılmıyor;
       geri istenirse tek satırla döner.
     ⚠️ "lider" → "görünür": iddia değişti. "Lider olun" bir SONUÇ vaadi,
        "görünür olun" ürünün gerçekten yaptığı iş. Sayfanın geri kalanı
        (ölçüm + görünürlük skoru) ikincisini anlatıyor.
     ⚠️ Kelime aralığındaki kırılmaz boşluk tuzağı HÂLÂ GEÇERLİ — aşağıdaki
        `\u00A0` notuna bak, tek satıra düşmek onu ortadan kaldırmıyor. */
  [{ t: "Yapay zekâda görünür olun." }],
];

/* ——— GEMINI İKONU (başlığın içinde) ———
   ⚠️⚠️ GRADYAN KİMLİĞİ BENZERSİZ OLMAK ZORUNDA. `EngineLogos.tsx`teki motor
      şeridinde AYNI ikon `okami-gem` kimliğiyle duruyor; aynı belgede iki
      SVG gradyanı aynı id'yi taşırsa tarayıcı ikincisini yok sayar ve iki
      ikon da BİRİNCİ tanımı kullanır. Buradaki id ayrı: `okami-gem-hero`.
   ⚠️ `aria-hidden`: ikon başlığın İÇİNDE. Gizlenmezse ekran okuyucu H1'i
      "Yapay zekâda Gemini lider olun." diye okur, yani başlığın metni
      değişir. Görsel bir vurgu, okunacak bir kelime değil.
   ⚠️⚠️ `tabIndex` VERME — 08-10'da kaldırıldı. Burada `tabIndex={0}` vardı
      ("parıltı klavyeyle de tetiklensin" diye) ama `aria-hidden` ile birlikte
      bu bir WCAG 4.1.2 ihlali (axe kuralı `aria-hidden-focus`, "serious"):
      erişilebilirlik ağacından gizlenmiş bir öğe odaklanabilir olunca klavye
      kullanıcısı H1'in ORTASINDA, hiçbir şey duyurmayan isimsiz bir durağa
      takılıyor. Dekoratif bir süs için sekme durağı yanlış araç; parıltıyı
      klavyeye açmak isteniyorsa öğenin görünür bir adı olmalı ve `aria-hidden`
      kalkmalı — ama o zaman da ekran okuyucu başlığı "Yapay zekâda Gemini
      lider olun" diye okur (yukarıdaki nota bak). İkisi bir arada olmaz.
   ⚠️ Ölçü `em` cinsinden: başlık `clamp` ile büyüyüp küçülüyor, ikon da
      onunla birlikte ölçekleniyor. Sabit px verirsen mobilde devleşir. */
function GeminiIkon() {
  return (
    <span
      className="gemini-parilti inline-block rounded-full align-[-0.06em] p-[0.06em]"
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-[0.62em]">
        <defs>
          <linearGradient
            id="okami-gem-hero"
            x1="2"
            y1="2"
            x2="22"
            y2="22"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#4285f4" />
            <stop offset=".5" stopColor="#9b72cb" />
            <stop offset="1" stopColor="#d96570" />
          </linearGradient>
        </defs>
        <path
          d="M12 24A14.304 14.304 0 0 0 0 12 14.304 14.304 0 0 0 12 0a14.305 14.305 0 0 0 12 12 14.305 14.305 0 0 0-12 12"
          fill="url(#okami-gem-hero)"
        />
      </svg>
    </span>
  );
}

export function Hero() {
  const reduce = useReducedMotion();

  /* ⚠️⚠️ HERO GİRİŞİ ARTIK JS DEĞİL, CSS (`.hero-gir`, globals.css).
     Gerekçe ve ölçüm oradaki yorumda; özeti: bu blok Framer Motion'la
     yazılıyken başlık ve arama çubuğu mobilde 6 SANİYE boyunca
     `opacity:0` altında görünmüyordu.
     ⚠️ `motion` burada TAMAMEN silinmedi: gönder düğmesinin
        `whileHover`/`whileTap`ı KALIYOR, o bir ETKİLEŞİM animasyonu ve
        zaten JS gerektiriyor; ilk boyamayı engellemiyor. */
  const gir = (y: number, gecikme = 0): CSSProperties =>
    ({ "--gir-y": `${y}px`, "--gir-gec": `${gecikme}s` }) as CSSProperties;

  /* H1'de kelime kelime kademe: Framer'daki `staggerChildren: 0.07`nin
     karşılığı. İndeks SATIRLAR BOYUNCA sürüyor, her satırda sıfırlanmıyor. */
  const KADEME = 0.07;

  /* ⚠️⚠️⚠️ BU BÖLÜME `overflow-x-clip`/`overflow-hidden` EKLEME — DENENDİ VE
     ARKA PLANI BOZDU (08-10, kullanıcı "arkaplan bozuldu" diye bildirdi).
     Sebep aşağıda satır ~176'da yazılı: fon `left-1/2 w-screen -translate-x-1/2`
     ile `wrap`ın dışına taşarak TAM GENİŞLİK oluyor. Bölüme kırpma koyarsan fon
     `wrap` genişliğine hapsoluyor ve iki yanda siyah bant kalıyor.
     Yatay taşma sorunu (375px'te sayfa 24px yana kayıyordu) parıltının KENDİ
     negatif inset'i daraltılarak çözüldü — gerekçesi orada. */
  return (
    <section
      id="hero"
      /* ⚠️⚠️ MOBİL DOLGULAR KISILDI (08-11), MASAÜSTÜ AYNI. Kullanıcı logo
         şeridi için "onları yukarı çeksen" dedi. ÖLÇÜLDÜ (375x812): hero
         66-762 (696px) ve TrustBand hemen 762'de başlıyordu; ekran 812px
         olduğu için ilk ekranda yalnız metnin bir kısmı görünüyor, logolar
         (824+) tamamen dışarıda kalıyordu.
         Mobilde pt 64->48, pb 48->8 ile 56px kazanıldı; şerit yukarı geldi.
         ⚠️ `md:` değerlerine DOKUNULMADI: masaüstünde hero zaten ekrandan
            kısa, orada sorun yoktu ve dolguyu kısmak kompozisyonu bozardı.
         ⚠️ pb'yi 8px'in altına indirme: hero içeriği ile logo şeridi
            birbirine yapışır, iki blok tek yığın gibi okunur. */
      /* ⚠️⚠️ MASAÜSTÜ ÜST DOLGU İKİ ADIMDA BÜYÜDÜ, ARA DEĞERİ GERİ GETİRME:
         · 112px -> 160px (2026-09-08, "bunları biraz aşağıya al")
         · 160px -> `30svh` (2026-09-09, "bunları alta çek")
         · `30svh` -> `42svh` (aynı gün, "daha da aşağıya çek")
         · `42svh` -> `36svh` (aynı gün, "biraz yukarıya al")
         · `36svh` -> `33svh` (aynı gün, "biraz daha yukarı"); 30 "fazla
           yukarı", 42 "fazla aşağı" çıktığı için aranan yer ikisinin ortası.
         ⚠️ İÇ ARALIKLARA DOKUNULMADI ve dokunma: ölçüldü, blok zaten sıkı
            (üst yazı->başlık 20px, başlık->alt metin 28px, alt metin->düğme
            24px, düğme->"Fiyatları incele" 16px). "Aşağıda çok boşluk var"
            hissi bu aralıklardan değil, bloğun ekrandaki YERİNDEN geliyordu.
         SABİT PİKSEL BIRAKILMADI: aynı hata bu oturumda panel boşluğunda
         yaşandı (240px kondu, "olmadı" denildi) ve sebebi ölçü BİRİMİYDİ.
         ⚠️⚠️ TAVANI BELİRLEYEN ŞEY KISA EKRANDA İÇERİĞİN DİBİ, bölümün dibi
            DEĞİL. Bölümün alt dolgusu taşsa bir şey olmuyor (arkasında yine
            koyu zemin var, kesilen bir şey yok); kesilmemesi gereken şey
            "Fiyatları incele" satırı. Ölçüm: içerik yığını nav'ın altından
            itibaren ~317px. Yani `pt <= ekran - 58 - 317`; 720'de 345px,
            yani ~48svh. `42svh` o tavanın altında kalıyor ve pay bırakıyor.
         Ölçüm (1440x900, son değer `33svh`): dolgu 297px, üst yazı 355,
         başlık 394, ana düğme dibi 612, "Fiyatları incele" dibi 672.
         1280x720'de içerik dibi 607, ekranın içinde.
         ⚠️ MOBİL DEĞERLERE (`pt-12 pb-2`) DOKUNULMADI: aşağıdaki notta yazılı
            ölçümle 375x812 için ayarlanmışlardı, orada zaten yer yok.
         ⚠️ Güven şeridi 2026-09-08'de KALDIRILDI; bu dolgunun onu katlama
            riskiyle ilgili eski notu artık geçersiz olduğu için silindi. */
      className="relative wrap pt-12 pb-2 md:pt-[33svh] md:pb-20"
    >
      {/* ——— ATMOSFER ———
          ⚠️ OBJE DEĞİL, TOPOGRAFYA. Hero'da bir ara tam ekran sahne + 3B obje
             vardı; kullanıcı "daha profesyonel" diye kaldırttı, sonra teleskop
             ve yıldızlar da gitti. Buraya bir daha obje/mascot/manzara koyma.
             GECE NEFESİ seçildi (kullanıcı kararı) ve HAREKETLİ: fon artık
             4K sonsuz döngü. Ayrıntı HeroFon.tsx'te — döngünün nasıl kusursuz
             yapıldığı, 4K'nın büyütme olduğu ve reduce-motion'da neden hiç
             oynamadığı orada yazılı.
             ⚠️ Toplam SEKİZ yön denendi. Elenenler ve sebepleri:
                topografya (anlamlıydı ama kullanıcı beğenmedi) · ışık parlaması
                (fazla jenerik) · mineral doku (ışık başlıkla yarışıyordu) ·
                ay ışığı sisi + manzara (kullanıcının kaldırttığı "sahne"ye
                dönüyordu) · sinyal izleri (radyal patlama başlığı eziyordu) ·
                izler/ızgara (kağıt gibi çıktı) · toz zerreleri (simsi) ·
                gece nefesi (güzeldi, ay kadar markaya ait değildi — dosya
                public/img/hero-nefes.webp olarak duruyor, denemek kolay).
          ⚠️ TAM GENİŞLİK için `w-screen` + ortalama gerekiyor: bu bölüm `wrap`
             sınıfında, yani 1140px'e kelepçeli. Absolute çocuk onu miras alır.
          ⚠️ Başlığın olduğu üst yarı bilerek karanlık. Fonu değiştirirsen üst
             yarının koyu kaldığını ÖLÇ; beyaz başlık oraya oturuyor. */}
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden"
        style={{
          /* ⚠️ MASKE İKİ UÇTA DA ŞART, tek uçta değil.
             · ALT: görselin en yoğun yeri alt kenarı; maskesiz bırakılınca
               bölümün bittiği yerde sert bir çizgi oluşuyordu (güven
               logolarının hemen üstünde net görülüyordu).
             · ÜST: eğriler navın hemen altında birden başlıyordu, orada da
               ince bir yatay sınır çıkıyordu.
             Şimdi ilk %14 açılıyor, son %30 sönüyor; ikisi de sayfaya eriyor. */
          maskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 70%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 70%, transparent 100%)",
        }}
        aria-hidden
      >
        <HeroFon />

        {/* ⚠️ IZGARA KATMANI KALDIRILDI (2026-09-08 kullanıcı: "herodaki
            grid'i de kaldır"). İki tekrarlayan gradyandan oluşan, radyal
            maskeli ince bir ağdı; görsel değil CSS olduğu için ağ maliyeti
            zaten sıfırdı, kaldırılan şey yalnız doku.
            ⚠️ METİN PERDESİ AŞAĞIDA DURUYOR ve karıştırılmamalı: o süs değil
               KONTRAST GARANTİSİ (ölçüm gerekçesi kendi yorumunda). Izgarayla
               birlikte onu da silmek, fonun parlak yerlerinde alt metni
               okunamaz hâle getirirdi. */}
      </div>

      {/* ——— METİN PERDESİ ———
          ⚠️⚠️ SÜS DEĞİL, KONTRAST GARANTİSİ. ÖLÇÜLDÜ (1400px, metin gizlenip
             yalnız arka plan örneklenerek): fonun parlak yerlerinde alt
             cümlenin arkası 0,1595 luminansa çıkıyor ve `text-t2` ile kontrast
             3,26:1'e düşüyor. WCAG AA normal metin eşiği 4,5:1. En kötü
             noktada 1,59:1, yani metin fiilen kayboluyor.
          ⚠️ RENGİ AÇMAK ÇÖZMÜYOR: `text-t1`e çıkınca parlak noktada 4,67:1
             oluyor ama mutlak en kötü nokta hâlâ 2,28:1. Sorun metnin rengi
             değil, ARKASININ değişken olması. Bu yüzden yapısal çözüm: fonun
             ne yaptığından bağımsız olarak metnin arkasını sabitle.
          ⚠️ RADYAL ve KENARLARDA SIFIR: dikdörtgen bir kutu ya da düz bir
             gradyan "üstüne siyah şerit koyulmuş" gibi okunuyor. Merkezden
             sönen radyal, kenarları görünmeden yalnız metnin arkasını
             koyulaştırıyor. Sertleştirirsen fotoğrafın üstünde bir leke
             belirir; ölçmeden oynatma.
          ⚠️ Perde `-z-10`: fon katmanıyla aynı düzlemde ama DOM'da ondan
             sonra geldiği için üstünde, metnin ise altında kalıyor. */}
      <div /* ⚠️⚠️ `max-w-4xl` (896px) → `max-w-5xl` (1024px), 2026-08-28.
              GEREKÇE ÖLÇÜM: kullanıcı "yazı alt alta yazmasın" dedi; zorunlu
              satır sonu kaldırıldı ama başlık YİNE sarıyordu. 1440px'te
              ölçüldü — punto 76px'te (clamp tavanı) tek satır 905px istiyor,
              kap 896px veriyordu. DOKUZ PİKSEL eksikti.
              ⚠️ Alt metin (`max-w-[36rem]`) ve arama formu (`max-w-xl`) KENDİ
                 genişliklerini taşıyor, yani bu değişiklik YALNIZ başlığı
                 etkiliyor; ölçüm satırı yerleşimi bozmuyor.
              ⚠️ 1280px'te punto zaten 69,12px'e iniyor ve 896'ya tam sığıyordu;
                 kusur yalnız clamp tavanına ulaşan geniş ekranlarda vardı. */
              className="relative mx-auto max-w-5xl text-center">
        {/* ⚠️ PERDE METİN KABININ İÇİNDE, BÖLÜMÜN DEĞİL. Önce bölüm çocuğu
            olarak `top-0 h-[62%]` ile konmuştu ve İŞE YARAMADI: kutu y=58..446
            arasına düşüyordu, alt cümle ise y=407..462'de, yani gradyanın
            sönmüş kuyruğuna denk geliyordu. Ölçüm perde öncesiyle BİREBİR aynı
            çıktı. Kabın içinde negatif inset ile durunca kopyayı ne kadar
            uzarsa uzasın kapsıyor.
            ⚠️ Bu kap `relative` ama `z-index:auto`, yani yığın bağlamı
               oluşturmuyor; perdenin `-z-10`'u fon katmanıyla aynı düzlemde
               yarışıyor ve DOM'da sonra geldiği için onun üstünde, metnin
               altında kalıyor. Kaba `z-*` eklersen bu denge bozulur. */}
        {/* ⚠️⚠️ YATAY İNSET RESPONSIVE, ve bu ölçülmüş bir kusurun karşılığı:
            sabit `-inset-x-12` (48px) bu kabın dışına taşıyor ve kabın yanında
            48px boş yer OLMAYAN her ekranda sayfayı yana kaydırıyor. 375px'te
            ölçülmüştü: sayfa gerçekten 24px kayıyordu.
            ⚠️ `html{overflow-x:clip}` bunu ENGELLEMİYOR (kök hesaplanan değer
               `clip` olmasına rağmen kayıyordu).
            ⚠️ ÇÖZÜM BÖLÜME KIRPMA KOYMAK DEĞİL, denendi ve arka planı bozdu:
               fon `w-screen` ile bölümün dışına taşarak tam genişlik oluyor,
               kırpma onu `wrap` genişliğine hapsedip iki yanda siyah bant
               bırakıyor (kullanıcı bildirdi; 2026-08-28'de tekrar ölçüldü,
               1600px'te bant aynen çıkıyor). Taşma burada, kaynağında kesildi.
            ⚠️⚠️ EŞİK KABIN GENİŞLİĞİNE BAĞLI, SABİT DEĞİL. Eskiden `lg:`
               (1024px) idi ve kap `max-w-4xl` (896px) iken doğruydu. 08-27'de
               kap tek satırlık H1 için `max-w-5xl` (1024px) yapıldı ve eşik
               güncellenmedi; 1024-1119px arasında taşma GERİ GELDİ (ölçüldü,
               canlı: 1024px'te 16px, 1100px'te 10px, 1119px'te 1px).
               Yeni eşik hesapla: kap `min(1024px, ekran - 2*32px)`, yanında
               48px kalması için ekran >= 1024 + 2*48 = 1120px olmalı.
               ⚠️ KABIN GENİŞLİĞİNİ BİR DAHA DEĞİŞTİRİRSEN BU SAYIYI DA
                  DEĞİŞTİR. Nöbetçi: `test/landing-yatay-tasma.test.js`.
            ⚠️ Eşiğin altında 24px kalıyor: küçük ekranda tam ekran kenarına
               denk geliyor, yani sızıntı korunuyor ama taşırmıyor. */}
        <div
          className="pointer-events-none absolute -inset-x-6 min-[1120px]:-inset-x-12 -inset-y-10 -z-10"
          style={{
            background:
              "radial-gradient(62% 58% at 50% 46%, rgba(9,9,11,.78) 0%, rgba(9,9,11,.56) 48%, rgba(9,9,11,0) 82%)",
          }}
          aria-hidden
        />

        {/* ⚠️ ÖN BAŞLIK 08-07'de EKLENDİ (kullanıcının birebir cümlesi).
            `.lab` sınıfı mono + versal + seyrek aralık veriyor, sayfadaki
            diğer bölüm etiketleriyle aynı ses. RENK BİLEREK `text-t3`, aksan
            DEĞİL: hero'da zaten turuncu bir CTA var, ön başlığı da aksana
            boyamak gözü H1'den önce oraya çekiyor. */}
        {/* ⚠️⚠️ NEGATİF ÜST MARJ + AŞAĞIDA EŞİT TELAFİ. Bu kalıp iki turda
            kuruldu ve ikisinde de istek AYNI biçimdeydi: "şunu yukarı al",
            "aşağısı yerinde kalsın".
              · 09-09 (1) "sadece bunu daha yukarıya çek" -> ön başlık 28px.
              · 09-09 (2) "başlığı ve ön başlığı ÇOK yukarıya alın" -> İKİSİ
                BİRDEN `21svh` daha. Telafi H1'in altına yazıldı, çünkü yukarı
                giden şey artık ÇİFT.
              · 09-09 (3) "birazcık aşağıya al" -> `21svh` -> `18svh`
                (900px ekranda 189 -> 162px kaldırma, yani 27px aşağı).
              · 09-09 (4) "sadece başlığı alta getir, alt metni yukarı getir"
                -> H1'e `mt-[108px]` ve `mb-[70px]`; başlık 60px aşağı,
                alt metin 60px yukarı, ön başlık YERİNDE.
                ⚠️ `mt` neden 108, 60 DEĞİL: ön başlığın `mb-12`si (48px) ile
                   ÇAKIŞIYOR, görünen boşluk `max(48, mt)`. 60 yazınca başlık
                   yalnız 12px indi (ölçüldü: 232 -> 244). 48 + 60 = 108.
            ⚠️⚠️ ARTIK ÜÇ DEĞER BİRBİRİNE BAĞLI, ikisi değil:
               ön başlığın negatifi (`-18svh-28px`) bloğu yukarı çekiyor,
               H1'in `mt`si başlığı aşağı indiriyor, H1'in `mb`si alt metnin
               yerini belirliyor. Birini oynatırken diğerlerinin ne yaptığını
               ÖLÇ; gözle "yeterli görünüyor" deme.
            ⚠️ `mb` alt metnin kendi `mt-7`si (28px) ile ÇAKIŞIYOR (margin
               collapse): görünen boşluk `max(mb, 28px)`. 28'in altına inersen
               boşluk küçülmez, sabit 28'de kalır.
            ⚠️⚠️ KALDIRMA MİKTARI `svh`, SABİT PİKSEL DEĞİL, VE BU ÖLÇÜMLE
               BULUNDU: önce 160px sabit denendi. 900'de sorunsuzdu ama
               1024x620'de ön başlık ile navın arası 17px'e düştü; 500px
               yüksekliğinde hesap ön başlığı navın ALTINA sokuyordu (üst 35,
               nav dibi 58). Oran kullanınca kaldırma kısa ekranda kendiliğinden
               küçülüyor: 620'de nav boşluğu 47px, 500'de 32px.
            ⚠️⚠️ MARJLAR ÇAKIŞIYOR (margin collapse) ve ilk deneme TAM DA
               BURADAN yanlış çıktı: telafi olarak H1'e `160px` yazıldı ama alt
               metnin kendi `mt-7`si (28px) ile çakışıp `max(160,28)=160`
               veriyordu, yani aşağısı 28px yukarı kaydı (ölçüldü: alt metin
               488 -> 460). Doğrusu telafinin kaldırma + 28px olması.
            ⚠️⚠️ TELAFİYİ SİLME. `-mt` tek başına, alt metni/düğmeleri de 160px
               yukarı çeker; oysa onların yeri üç turda ayrı ayrı ayarlandı.
               Kutuların TOPLAM kapladığı yer değişmediği sürece aşağısı
               milimetre oynamıyor.
            ⚠️ Bölümün üst dolgusuna (`md:pt-[33svh]`) DOKUNULMADI: oradan
               kısmak bloğun TAMAMINI yukarı alırdı.
            ⚠️⚠️ HEPSİ `md:` ÖNEKLİ VE BU BİR HATA DÜZELTMESİ (2026-09-09,
               iPhone 17 simülatöründe yakalandı). Önekler yokken kurallar
               MOBİLE DE uygulanıyordu ve orada bölümün üst dolgusu yalnız
               `pt-12` (48px): kaldırma ~180px olduğu için ön başlık ekranın
               DIŞINA çıkıyordu (ölçüldü, 390x844: üst -66, nav dibi 66) ve
               başlığın tepesi navın altına giriyordu (h1 üstü 61).
               Kaldırma masaüstündeki `33svh` dolguya karşılık yazıldı;
               mobilde karşılığı yok, o yüzden orada eski `mb-5` düzeni. */}
        <p className="lab mb-5 md:mt-[calc(-18svh-28px)] md:mb-12 hero-gir" style={gir(10)}>
          Geleneksel SEO&rsquo;nun önüne geçin
        </p>

        {/* ⚠️⚠️ HERO BAŞLIĞI KÜRESEL `--text-h1`İ EZİYOR (2026-09-08 kullanıcı:
            "bu kısmı küçült, yazıları butonu falan"). Belirtecin KENDİSİ
            değiştirilmedi, çünkü `Buyume.tsx` de `text-h1` kullanıyor ve o
            bölüm bu istekten bağımsız; küresel belirteci kısmak istenmeyen
            bir yerde de küçültürdü.
            ⚠️ `clamp` korundu: sabit punto vermek dar ekranda taşma, geniş
               ekranda cılız başlık üretirdi. Yalnız üç ucu da bir kademe
               aşağı alındı (2.5/5.4vw/4.75rem -> 2.15/4.4vw/3.85rem).
            ⚠️ Satır yüksekliği de biraz açıldı: punto küçülünce 1.04 fazla
               sıkı duruyor. */}
        <h1 className="md:mt-[108px] md:mb-[70px] text-balance text-[clamp(2.15rem,4.4vw,3.85rem)] leading-[1.07]">
          {LINES.map((line, li) => (
            <span key={li} className="block">
              {line.map((w, wi) => (
                <span
                  key={wi}
                  className={`inline-block hero-gir ${w.cls ?? ""}`}
                  style={gir(
                    24,
                    (LINES.slice(0, li).reduce((t, l) => t + l.length, 0) + wi) *
                      KADEME,
                  )}
                >
                  {w.ikon ? <GeminiIkon /> : w.t}
                  {/* ⚠️⚠️ ARALIK SPAN'İ BOŞ OLAMAZ — İÇİNDE GERÇEK BOŞLUK OLMALI.
                      Eskiden `<span className="inline-block w-[0.26em]" />` idi:
                      ekranda boşluk görünüyordu ama METİNDE YOKTU. Canlıda
                      ölçüldü, H1'in metni şuydu:
                        textContent → "Yapay zekâdadominantolun."
                      (ölçüm 08-10 tarihli, o gün başlıkta "dominant" vardı;
                       08-15'te "lider" oldu ama tuzak kelimeden bağımsız,
                       boşluk span'i yine boşaltılırsa aynı şey olur)
                      Yani Google, ekran okuyucular ve LLM tarayıcıları başlığı
                      "dominantolun." diye okuyordu. Yapay zekâ görünürlüğü satan
                      bir sitede sayfanın en güçlü sinyali bu — kozmetik değil.
                      ⚠️ Boşluğu span'in DIŞINA (`{" "}` olarak) koyma: iki
                         `inline-block` arasındaki metin boşluğu da yer kaplar,
                         aralık ikiye katlanır. Genişlik `w-[0.26em]` ile sabit
                         kaldığı için içerideki karakter görünümü değiştirmiyor.
                      ⚠️⚠️ DÜZ BOŞLUK DEĞİL, KIRILMAZ BOŞLUK (\u00A0) — düz
                         boşluk denendi ve YETMEDİ: `textContent` düzeldi ama
                         `innerText` hâlâ "dominantolun." veriyordu. Sebep CSS
                         boşluk sıkıştırması — span `inline-block` olduğu için
                         kendi biçimlendirme bağlamı, içindeki tek boşluk hem
                         baştaki hem sondaki boşluk sayılıp siliniyor.
                         `\u00A0` sıkıştırılmıyor. Erişilebilirlik ağacı ve
                         tarayıcıların metin çıkarımı `innerText`e yakın
                         çalıştığı için ölçmen gereken O.
                      ⚠️ Genişlik `w-[0.26em]` ile SABİT; nbsp daha geniş olsa
                         da kutu büyümüyor, görünüm birebir aynı kalıyor
                         (ölçüldü: satır enleri 896px, değişmedi). */}
                  {wi < line.length - 1 && (
                    <span className="inline-block w-[0.26em]">{"\u00A0"}</span>
                  )}
                </span>
              ))}
            </span>
          ))}
        </h1>

        <p
          className="mx-auto mt-7 max-w-[34rem] text-[1rem] leading-relaxed text-balance text-t2 hero-gir"
          style={gir(12, 0.28)}
        >
          {/* ⚠️ CÜMLE KULLANICININ, TALEP TARAFINDAN BAKIYOR: ürünün ne yaptığını
              değil, alıcının kime ulaşacağını söylüyor. Bu çerçeve ürün-odaklı
              hâlinden güçlü, bozma.

              ⚠️⚠️ "BİNLERCE" YAZIYOR, "MİLYONLARCA" DEĞİL. İlk taslak
                 "milyonlarca tüketici" idi ve iki sorunu vardı:
                 (a) Profound'un hero alt cümlesinin ("Reach millions of
                     consumers who are using AI to discover new products and
                     brands") neredeyse birebir çevirisiydi;
                 (b) hemen altındaki güven şeridi "Lokal markalar Okami'ye
                     güveniyor" diyor ve doğrulanmış tek vaka yerel bir boya
                     firması. Milyon vaadi o vakayla çelişiyordu.
                 Ölçeği büyütme.

              ⚠️ ÜÇ ANAHTAR KELİME BURADA: "Okami", "yapay zekâ danışmanlığı",
                 "GEO". H1'de yoklar, bilerek (gerekçe LINES notunda).
                 Kullanıcının cümlesinde GEO düşmüştü, geri eklendi.

              ⚠️ "ÜCRETSİZ ÖLÇ" KULLANICI İSTEĞİYLE KALDIRILDI. Onu tarama
                 kutusunu kursun diye koymuştum; kutunun kendi düğmesi zaten
                 "Ücretsiz tara" diyor ve hemen altındaki iki rozet "Ödeme
                 gerekmez / 2 dakikada sonuç alın" aynı işi görüyor, yani
                 kayıp sanıldığı kadar büyük değil. Geri koyarsan cümle bir
                 satır uzuyor.

              ⚠️ CÜMLE 155 → 122 KARAKTERE İNDİ (kullanıcı "yazıyı kısalt" dedi).
                 Kesilen üç yer: "optimizasyon" (aşağıdaki tekrar notu),
                 "hizmeti ile" → "hizmetiyle", ve kuyruk: "yapay zekâyı
                 kullanarak yeni ürün ve marka keşfeden" → "yapay zekâya
                 sorarak marka keşfeden". Anlam aynı, masaüstünde 3 satırdan
                 2'ye, mobilde 4'ten 3'e indi. Uzatırsan satır sayısını ölç:
                 alt cümlenin işi tarama kutusuna kadar götürmek, uzadıkça
                 kutu aşağı iniyor.

              ⚠️ "GEO OPTİMİZASYON" TEKRARI KESİLDİ: GEO zaten
                 "Generative Engine Optimization", yani açılımında optimizasyon
                 var. Anlamca "optimizasyon optimizasyonu" oluyor. Kullanıcı
                 iki kez bilerek böyle yazdı; gerekçe arama eşleşmesi olabilir
                 (insanlar "geo optimizasyon" diye de arıyor). Taramada 17 TR
                 sitesinin hiçbiri bu ikiliyi kullanmıyor: "GEO Hizmeti",
                 "GEO Danışmanlığı" ya da "üretken arama motoru optimizasyonu
                 (GEO)" diyorlar. Sadeleştirmek istersen "GEO hizmeti" yeter.

              ⚠️ MOTOR ADI LİSTESİ YOK (ChatGPT + Gemini + Perplexity üçlüsü
                 31 global hero'nun 15'inde var, jenerikleşmiş). */}
          {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 1): eski metin "GEO hizmetiyle …
              binlerce tüketiciye ulaşın" idi. Yenisi hizmeti KENDİ ADIYLA
              söylüyor ve parantez içinde Türkçesini veriyor; "GEO" tek başına
              ziyaretçiye bir şey anlatmıyordu. */}
          <strong className="font-semibold text-t1">Okami</strong>&rsquo;nin sunduğu{" "}
          <strong className="font-semibold text-t1">AI SEO</strong> (yapay zekâ görünürlüğü)
          hizmeti ile yapay zekâdan müşteri kazanın.
        </p>

        {/* ⚠️⚠️ TARAMA FORMU KALDIRILDI, YERİNE TEK DÜĞME (2026-09-08
            kullanıcı kararı: "burası yerine artık sadece buton olsun ve hesap
            oluşturmaya gitsin ama buton mavi renkte").
            ⚠️ HEDEF DEĞİŞMEDİ: form da zaten `/register`e gidiyordu
               (`onSubmit` -> `window.location.href`). Kaybolan tek şey adresin
               ÖN DOLDURULMASI (`?url=`); kayıt ekranı alanı kendisi soruyor.
            ⚠️ `#scan-url` ARTIK YOK. `MobilKabuk` hero'yu o girdinin formundan
               tanıyordu; aynı turda bu düğmeye bağlandı, yoksa mobil çubuk
               hero görünürken de açık kalırdı.
            ⚠️ MAVİ, sayfanın tek sıcak aksanı (#e8794a) DEĞİL. Kullanıcı
               açıkça mavi istedi; renk navbarın arkasındaki soğuk katmanla
               (#d9dfee) aynı aileden seçildi, böylece sayfaya yabancı
               düşmüyor. Aksan turuncu kendi yerlerinde duruyor.
            ⚠️ TAM HAP (`rounded-full`), köşe yarıçapı DEĞİL (kullanıcı: "daha
               oval" + referans görsel). Yükseklik ve yatay dolgu da birlikte
               büyüdü (13 -> 14, px-8 -> px-10): tam yuvarlatmada dar bir kutu
               hap değil kapsül görünüyor, oran bozuluyor.
            ⚠️ GÖLGE YOK (kullanıcı: "butonun arkasında 2. katman olmasın").
               Altında mavi bir parıltı vardı ve düğmenin arkasında ikinci bir
               yüzey gibi okunuyordu; referanstaki hap da düz. Düğme rengiyle
               ayrışıyor, gölgeye ihtiyacı yok.
               ⚠️ Navbarın arkasındaki katman AYRI bir şey ve duruyor; burada
                  kaldırılan yalnız bu düğmenin kendi gölgesi. */}
        <motion.a
          id="hero-cta"
          href="/register"
          whileHover={reduce ? undefined : { scale: 1.02 }}
          whileTap={reduce ? undefined : { scale: 0.97 }}
          transition={snap}
          style={gir(14, 0.36)}
          className="hero-gir mx-auto mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-mavi px-8 text-[0.975rem] font-semibold text-white transition-colors duration-200 hover:bg-mavi-parlak focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi"
        >
          Ücretsiz başla
          <ArrowRight className="size-[18px]" />
        </motion.a>


        {/* ⚠️ "Ödeme gerekmez · 2 dakikada sonuç alın" rozetleri kaldırıldı
            (2026-09-08 kullanıcı isteği). İddialar YANLIŞ olduğu için değil,
            hero sadeleştiği için gitti; ikisi de doğru ve mobil alt çubukta
            (`MobilKabuk`) hâlâ yazıyor. */}

        {/* ——— FİYATA KISA YOL ———
            ⚠️⚠️ BU BİR BUTON DEĞİL VE OLMAMALI. Kullanıcı hero'ya fiyat BUTONU
               konmasını reddetti ("heroda çirkin durur, navbarda iyi"); sonra
               ölçüm yapıldı ve itiraz eden taraf haklı çıktı, o yüzden buraya
               en sessiz biçimiyle girdi: düz metin bağlantı, aksan rengi yok,
               `Ücretsiz tara` ile aynı ağırlıkta DEĞİL. Buradaki hiyerarşi
               bilinçli — birincil eylem tarama, bu ikincil bir kaçış yolu.
               Butona çevirirsen hero'da iki eşit CTA olur ve kullanıcının
               reddettiği hâle dönersin.

            ⚠️⚠️ NEDEN GEREKTİ — ÖLÇÜM, TAHMİN DEĞİL:
               · fiyat bölümü masaüstünde 23., mobilde 16. ekranda başlıyor
               · masaüstü sayfanın %88'i sabitlenen bölüm (21.796/24.694px),
                 yani kaydırma çubuğu neredeyse ilerlemiyor ve sayfa
                 "bitmiyormuş" gibi okunuyor
               · MOBİL NAVBAR'DA FİYAT BAĞLANTISI YOK: 390px'te üst çubukta
                 yalnız marka + "Ücretsiz başla" + hamburger var, "Fiyatlandırma"
                 hamburgerin arkasında. Masaüstünde bağlantı hiç ekrandan
                 çıkmıyor, orada bu sorun YOK.
               İlk kez giren biri fiyat diye bir bölüm olduğunu göremiyordu.

            ⚠️ ÇAPA `/#fiyat`, ÇIPLAK `#fiyat` DEĞİL — Nav.tsx'teki aynı kural.
               Hero bugün yalnız ana sayfada ama kural tek: mutlak çapa alt
               sayfaya taşınırsa da yaşar, çıplak çapa sessizce ölür.
               `YumusakKaydirma` aynı pathname'deki mutlak çapaları da yakalıyor,
               yani yumuşak kayma korunuyor.

            ⚠️ `text-t2`, `text-t3` DEĞİL: hero fonu değişken parlaklıkta ve
               t3 buradaki en kötü noktada AA eşiğinin altına düşüyor. Rozet
               satırı da t2; ikisi aynı sesle okunuyor. Rengi kısmak istersen
               ÖLÇ, göz kararıyla düşürme.

            ⚠️ `min-h-11` (44px) dokunmatik hedef kuralı için — mobilde bu
               bağlantının asıl işi var, küçültme. */}
        {/* ⚠️⚠️ "SON GÜNCELLEMELER" BAĞLANTISI YAYINDAN KALDIRILDI (2026-09-07,
            kullanıcı kararı). 08-10'da hero'ya bu bağlantı eklenmişti; sayfa
            (`/degisiklikler`) DURUYOR ve panelden yazılmaya devam ediyor,
            kaldırılan şey ziyaretçiye gösterilen giriş.
            ⚠️ Footer'daki "Güncellemeler" girişi ve sitemap kaydı da aynı
               turda kaldırıldı: biri kalsaydı sayfa yine tanıtılıyor olurdu
               ve karar yarım uygulanmış olurdu.
            ⚠️ Tek bağlantı kaldığı için `flex-col` sarmalayıcı da gereksizdi;
               kalan bağlantı kendi hizasını koruyor. */}
        <div className="mt-4 flex flex-col items-center gap-1">
          <a
            href="/#fiyat"
            className="group inline-flex min-h-11 items-center gap-1.5 text-sm text-t2 transition-colors duration-200 hover:text-t1"
          >
            Fiyatları incele
            <ArrowRight className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
          </a>
        </div>
      </div>
    </section>
  );
}
