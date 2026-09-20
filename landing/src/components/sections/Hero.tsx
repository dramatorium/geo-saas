"use client";

import { type CSSProperties, type FormEvent, useEffect, useState } from "react";
import { HeroFon } from "@/components/sections/HeroFon";
import { motion } from "motion/react";
import { useReducedMotion } from "motion/react";
import { ArrowRight, Search } from "@/components/ui/Icons";
import { snap } from "@/lib/motion";

/* Denetim bulguları ve karşılıkları:
   · mobilde hero 1435px yüksekti, son içerik 572px'te bitiyordu → 861px ölü alan.
     Sabit yükseklik KALKTI; boşluk artık içerikten geliyor.
   · arama alanında outline:none vardı ve yerine bir şey konmamıştı → odak görünmezdi.
     Şimdi kabın kendisi odak halkasını taşıyor (:focus-within).
   · "görünür" italik serif: markanın imza kelimesi, LCP başlığın içinde. Tek kullanımlık
     dördüncü aile olmasına rağmen KORUNDU; Bricolage'dan farkı, burada anlam taşıyor. */

/* Satır kırılmaları BİLEREK sabit. Kelime akışına bırakılırsa italik "görünür"
   birinci satırın kuyruğuna düşüyor ve vurgu kelimesi satır sonunda kayboluyor.

   ⚠️⚠️ BAŞLIK ÜÇ KEZ DEĞİŞTİ, TARİHÇEYİ OKU:
      1) "Her yerde / görünür ol, / ölçerek." (özgün hâli)
      2) "Okami ile / yapay zekâda / görünür ol." (08-07)
      3) "Yapay zekâ / aramalarını / domine edin." (kullanıcının cümlesi)
      4) "Yapay zekâda / dominant olun." (kullanıcının ikinci önerisi)
         Sebep: RAKİP TARAMASI "görünür ol"u çürüttü.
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
        alt cümle → "Okami" + "AI SEO" + "yapay zekâ görünürlüğü" (08-28
                    metni; öncesinde "yapay zekâ danışmanlığı" + "GEO" idi)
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
     ⚠️ Kelime aralığındaki kırılmaz boşluk tuzağı HÂLÂ GEÇERLİ; aşağıdaki
        `\u00A0` notuna bak, tek satıra düşmek onu ortadan kaldırmıyor. */
  /* ⚠️⚠️ 2026-09-19, KULLANICININ SEO BRIEF'İ: başlık artık birincil anahtar
     kelimeyi TAŞIYOR ("yapay zeka görünürlüğü") ve üç fiili sayıyor.
     Önceki metin "Yapay zekâda görünür olun." idi (25 karakter, tek satır).
     ⚠️ "zeka" BURADA ŞAPKASIZ, gövde metninde "zekâ": ikisi bilerek ayrı.
        H1 ve meta alanları aranan biçimle eşleşmek için var, gövde markanın
        yazım tercihini sürdürüyor. Birini diğerine benzetme.
     ⚠️ İKİ SATIR: 55 karakter tek satıra sığmıyor. Bölme 25 + 29, dengeli.
        Üçe bölersen son satır tek kelimeye düşer ve yığın bozulur.
     ⚠️⚠️ ESKİ NOTLARIN ÖLÇÜMLERİ BU METİNLE GEÇERSİZ: aşağıdaki punto, satır
        yüksekliği ve düğme konumu ölçümleri 25 karakterlik başlığa aitti.
        Yeni başlık iki satır ve daha uzun; masaüstü ile mobil satır sayısını
        ve ana düğmenin y konumunu YENİDEN ÖLÇ (bu tur tarayıcıda ölçülemedi).
     ⚠️ Kelime aralığındaki kırılmaz boşluk tuzağı HÂLÂ GEÇERLİ; aşağıdaki
        `\u00A0` notuna bak. */
  /* ⚠️⚠️ 2026-09-20: PDF ÇALIŞMASI (kullanıcı çelişkide PDF'i seçti).
     Tarihçe, üç metin:
       · "Yapay zekâda görünür olun." (08-28 -> 09-19)
       · "Yapay zeka görünürlüğünüzü ölçün, analiz edin ve artırın" (09-19,
         SEO brief'i)
       · bugünkü: "AI SEO ile yapay zekâda görünür olun."
     ⚠️ "AI SEO" BAŞTA, bilerek: PDF başlığın anahtar kelimeyle başlamasını
        istiyor ve cümle de o kurulumla yazılmış.
     ⚠️ İKİ SATIR: 37 karakter tek satıra sığmıyor. Satırlar arası `sr-only`
        ayırıcı ŞART (aşağıdaki nota bak), yoksa textContent kelimeleri
        birbirine yapıştırıyor. */
  [{ t: "AI SEO ile yapay" }],
  [{ t: "zekâda görünür olun." }],
];

/* === GEMINI İKONU (başlığın içinde) ===
   ⚠️⚠️ GRADYAN KİMLİĞİ BENZERSİZ OLMAK ZORUNDA. `EngineLogos.tsx`teki motor
      şeridinde AYNI ikon `okami-gem` kimliğiyle duruyor; aynı belgede iki
      SVG gradyanı aynı id'yi taşırsa tarayıcı ikincisini yok sayar ve iki
      ikon da BİRİNCİ tanımı kullanır. Buradaki id ayrı: `okami-gem-hero`.
   ⚠️ `aria-hidden`: ikon başlığın İÇİNDE. Gizlenmezse ekran okuyucu H1'i
      "Yapay zekâda Gemini lider olun." diye okur, yani başlığın metni
      değişir. Görsel bir vurgu, okunacak bir kelime değil.
   ⚠️⚠️ `tabIndex` VERME, 08-10'da kaldırıldı. Burada `tabIndex={0}` vardı
      ("parıltı klavyeyle de tetiklensin" diye) ama `aria-hidden` ile birlikte
      bu bir WCAG 4.1.2 ihlali (axe kuralı `aria-hidden-focus`, "serious"):
      erişilebilirlik ağacından gizlenmiş bir öğe odaklanabilir olunca klavye
      kullanıcısı H1'in ORTASINDA, hiçbir şey duyurmayan isimsiz bir durağa
      takılıyor. Dekoratif bir süs için sekme durağı yanlış araç; parıltıyı
      klavyeye açmak isteniyorsa öğenin görünür bir adı olmalı ve `aria-hidden`
      kalkmalı; ama o zaman da ekran okuyucu başlığı "Yapay zekâda Gemini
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
  /* ⚠️⚠️ `reduce` İLK RENDER'DA HER ZAMAN false, GERÇEK DEĞER EFFECT'TE
     (2026-09-13 denetim bulgusu; `Pricing.tsx` ve `LivePanel.tsx`teki
     tuzağın aynısı). `useReducedMotion()` sunucuda false, reduce açık
     istemcide ilk render'da true dönüyor. Ana düğmenin `whileTap`i buna
     bağlıydı ve Motion `whileTap` tanımlı öğeye kendiliğinden
     `tabindex="0"` yazıyor: sunucu HTML'i `tabindex="0"` taşırken istemci
     taşımıyordu. Ölçüldü (Playwright, `reducedMotion: 'reduce'`, 1440x900
     ve 390x844): konsolda "A tree hydrated but some attributes of the
     server rendered HTML didn't match", fark satırı `tabindex`. React 19
     öznitelik uyuşmazlığını YAMAMIYOR.
     Doğrusu: iki tarafta da false ile başla, reduce'u effect'te ata (effect
     yalnız istemcide koşar). Bedeli yalnız reduce açık ziyaretçide bir ek
     render; o render'da `whileTap` kalkınca Motion `tabindex`i de siliyor.
     ⚠️ `MotionConfig reducedMotion="user"` BİLEREK SEÇİLMEDİ: Motion 12'de
        o kip ölçeği kapatmıyor, geçişi `type: false` yapıp ANINDA atlatıyor
        (`positionalKeys` dönüşümleri de kapsıyor). Bugünkü davranış
        (reduce'ta hiç ölçek yok) değişirdi.
     ⚠️ Aynı uyuşmazlık denetimde `Nav.tsx` (/login ve /register düğmeleri,
        menü düğmesi) ile `Button`da da görüldü; bu tur kapsamı dışında,
        ayrı iş. */
  const reduceTercih = useReducedMotion();
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    setReduce(Boolean(reduceTercih));
  }, [reduceTercih]);

  /* ——— TARAMA FORMU DURUMU (2026-09-19, form geri geldi) ———
     ⚠️ Adres DOĞRULANMIYOR, yalnız boş olup olmadığına bakılıyor. Bilerek:
        "marka adı da girebilirsiniz" diyoruz, yani girdi her zaman URL değil.
        Buraya `new URL()` denemesi koyarsan marka adı yazan ziyaretçiyi
        hataya düşürürsün.
     ⚠️ Hedef Express tarafındaki `/register`; adres `?url=` ile ön
        dolduruluyor ve kayıt ekranı onu okuyor. Bu davranış 09-08 öncesinde
        de aynıydı, değişmedi. */
  const [siteAdresi, setSiteAdresi] = useState("");
  const [taramaHatasi, setTaramaHatasi] = useState<string | null>(null);

  function taramaGonder(e: FormEvent) {
    e.preventDefault();
    const deger = siteAdresi.trim();
    if (!deger) {
      setTaramaHatasi("Taramak için bir web sitesi adresi ya da marka adı girin.");
      return;
    }
    setTaramaHatasi(null);
    window.location.href = `/register?url=${encodeURIComponent(deger)}`;
  }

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

  /* ⚠️⚠️⚠️ BU BÖLÜME `overflow-x-clip`/`overflow-hidden` EKLEME: DENENDİ VE
     ARKA PLANI BOZDU (08-10, kullanıcı "arkaplan bozuldu" diye bildirdi).
     Sebep aşağıda satır ~176'da yazılı: fon `left-1/2 w-screen -translate-x-1/2`
     ile `wrap`ın dışına taşarak TAM GENİŞLİK oluyor. Bölüme kırpma koyarsan fon
     `wrap` genişliğine hapsoluyor ve iki yanda siyah bant kalıyor.
     Yatay taşma sorunu (375px'te sayfa 24px yana kayıyordu) parıltının KENDİ
     negatif inset'i daraltılarak çözüldü; gerekçesi orada. */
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
      /* ⚠️⚠️ MASAÜSTÜ ÜST DOLGUNUN TARİHÇESİ, ARA DEĞERİ GERİ GETİRME:
         · 112px -> 160px (2026-09-08, "bunları biraz aşağıya al")
         · 160px -> `30svh` (2026-09-09, "bunları alta çek")
         · `30svh` -> `42svh` (aynı gün, "daha da aşağıya çek")
         · `42svh` -> `36svh` (aynı gün, "biraz yukarıya al")
         · `36svh` -> `33svh` (aynı gün, "biraz daha yukarı"); 30 "fazla
           yukarı", 42 "fazla aşağı" çıktığı için aranan yer ikisinin ortası.
         · `33svh` -> `26svh` (2026-09-12, "heroyu kısalt")
         ⚠️⚠️ BLOĞUN YERİNİ DOLGU TEK BAŞINA BELİRLEMİYOR: ön başlığın negatif
            üst marjı (`md:-mt-[16svh]`) bloğu geri yukarı çekiyor, görünen yer
            ikisinin farkı. 2026-09-13'ten beri nav + `10svh` (1440x900'de nav
            -> ön başlık 90px). Dolguyu oynatırsan marjı da hesaba kat.
         ⚠️⚠️ İÇ ARALIKLAR 2026-09-13'TE DEĞİŞTİ (kullanıcı "B, sıkı blok"
            önizlemesini onayladı). Burada eskiden "iç aralıklara dokunma"
            yazıyordu; o kural 09-09 öncesi değerler (20 / 28 / 24 / 16) için
            yazılmıştı ve 09-09 (4) turunda zaten eskimişti. Bugünkü değerler
            önizlemeyle birebir ölçüldü (kutu kenarları arası):
              masaüstü: ön başlık -> başlık 24, başlık -> alt metin 18,
                        alt metin -> düğme 32, düğme -> "Fiyatları incele" 8
              mobil (değişmedi): 20 / 28 / 24 / 16
            Bağlantının 44px'lik dokunma kutusu yazıyı ortaladığı için düğme
            ile bağlantı YAZISI arasında görünen boşluk ~21px.
            Mantık iki kademe: metin grubu sıkı (24 / 18), eylem grubu ondan
            ayrık (32) ve kendi içinde bitişik (8). Eski masaüstü değerleri ve
            geri alma yolu ön başlık notunda.
         SABİT PİKSEL BIRAKILMADI: aynı hata bu oturumda panel boşluğunda
         yaşandı (240px kondu, "olmadı" denildi) ve sebebi ölçü BİRİMİYDİ.
         ⚠️⚠️ TAVANI BELİRLEYEN ŞEY KISA EKRANDA İÇERİĞİN DİBİ, bölümün dibi
            DEĞİL. Bölümün alt dolgusu taşsa bir şey olmuyor (arkasında yine
            koyu zemin var, kesilen bir şey yok); kesilmemesi gereken şey
            "Fiyatları incele" satırı. 09-13 ölçümü: yığın ön başlığın
            tepesinden bağlantı kutusunun dibine 311px (1440x900), 293px
            (1024x620); 1024x620'de içerik dibi 396, ekranın içinde.
         Eski ölçüm (1440x900, `33svh`, ön başlık marjı eklenmeden önce):
         dolgu 297px, üst yazı 355, başlık 394, ana düğme dibi 612,
         "Fiyatları incele" dibi 672; 1280x720'de içerik dibi 607.
         ⚠️ MOBİL DEĞERLERE (`pt-12 pb-2`) DOKUNULMADI: aşağıdaki notta yazılı
            ölçümle 375x812 için ayarlanmışlardı, orada zaten yer yok.
         ⚠️ Güven şeridi 2026-09-08'de KALDIRILDI; bu dolgunun onu katlama
            riskiyle ilgili eski notu artık geçersiz olduğu için silindi. */
      /* ⚠️ `md:min-h-[100svh]` (2026-09-11): bölüm yüksekliği içerik + dolgu
         kadardı ve ilk ekranı DOLDURMUYORDU; altında siyah bir şerit kalıyor,
         sahne katlama noktasına varmadan bitiyordu. Kullanıcı arka planın
         "en sona kadar" gitmesini istedi.
         ⚠️ O TURDA içeriğin yeri DEĞİŞMEDİ: konumu o gün `md:pt-[33svh]`
            belirliyordu, `min-h` yalnız altta kalan boşluğu sahneye
            bırakıyordu. ⚠️ Bugünkü yeri bu cümle ANLATMIYOR: dolgu
            09-12'den beri `26svh` ve 09-13'ten beri yeri dolgu ile ön
            başlığın `md:-mt-[16svh]`i birlikte belirliyor (nav + `10svh`);
            ayrıntı üst dolgu tarihçesinde ve ön başlık notunda.
         ⚠️ YALNIZ `md:` ÜSTÜ. Mobil dolgular (pt-12 / pb-2) ayrı ölçülmüştü:
            375x812'de hero 66-762 ve logo şeridi hemen altında başlıyor;
            mobilde tam ekran yüksekliği vermek o dengeyi bozar.
         ⚠️⚠️ MASAÜSTÜ ARTIK TAM EKRAN DEĞİL (2026-09-12 kullanıcı: "heroyu
            kısalt"). `100svh` -> `78svh`, üst dolgu `33svh` -> `26svh`, alt
            dolgu 80 -> 64px. 1440x900'de bölüm 900'den 745px'e indi.
            ⚠️ `min-h` İÇERİKTEN KÜÇÜK OLABİLİR ve bu sorun değil: bölüm
               içerik + dolgu kadar uzuyor, `min-h` yalnız taban. Ekran
               yükseldikçe (1080p) fark büyüyor, asıl kazanç orada.
            ⚠️ Bölümü daha da kısaltırsan içerik ile dipteki keskin kesim
               birbirine yaklaşır; kesim çizgisi metnin hemen altına düşerse
               kompozisyon sıkışır.
         ⚠️ `svh`, `vh` DEĞİL: iOS'ta adres çubuğu küçülüp büyürken `vh`
            zıplıyor ve bölüm boyu her kaydırmada değişiyor. */
      /* ⚠️⚠️ MASAÜSTÜ YİNE TAM EKRAN (2026-09-13 kullanıcı: "hero arkaplanı en
         sonda bitsin"). `78svh` -> `100svh`: sahne ilk ekranın dibine kadar
         gidiyor, altında siyah şerit kalmıyor. Yalnız YÜKSEKLİK geri döndü;
         09-12 "heroyu kısalt" turundaki içerik konumu (`md:pt-[26svh]`) ve
         alt dolgu (`md:pb-16`) AYNEN KALDI.
         ⚠️ AYNI GÜN SONRA İÇERİK BLOĞU YER DEĞİŞTİRDİ (B turu, "sıkı blok"):
            dolgu yine `26svh`, değişen ön başlığın negatif marjı ve iç
            aralıklar. "İçerik konumu aynen kaldı" cümlesi yalnız bu yükseklik
            turu için doğru; bugünkü yer ve eski değerler ön başlık notunda.
         ⚠️⚠️ KESİM ÇİZGİSİ TAM EKRANIN DİBİNDE (aynı gün kullanıcı: "herodaki
            çizgi sonra bitmesin"). Nav yapışkan ve AKIŞTA; bölüm nav'ın
            altından başladığı için düz `100svh`te sahne ekranın dibinden nav
            boyu kadar (41 / 47px) aşağıda bitiyordu. Yükseklikten nav boyu
            düşülüyor: lg ve üstü 41px, 768-1023 arası 47px (orada nav mobil
            düzende, menü düğmesi çubuğu 6px uzatıyor). ÖLÇÜLDÜ: 768, 900,
            1023, 1024, 1280, 1440, 1920 genişliklerde hero dibi = ekran dibi.
            ⚠️ Nav'ın boyu değişirse bu iki sayı da değişmeli; yoksa çizgi
               yine ekranın altına kayar ya da üstünde siyah şerit açılır.
         ⚠️ Mobil DEĞİŞMEDİ (pt-12 pb-2, min-h yok).
         ⚠️ Tarihçe: 09-11 `100svh` ("en sona kadar") -> 09-12 `78svh`
            ("kısalt") -> 09-13 `100svh` eksi nav boyu. Geri almak için `md:min-h-[78svh]`. */
      className="relative wrap pt-12 pb-2 md:min-h-[calc(100svh-47px)] md:pt-[26svh] md:pb-16 lg:min-h-[calc(100svh-41px)]"
    >
      {/* === ATMOSFER ===
          ⚠️ OBJE DEĞİL, TOPOGRAFYA. Hero'da bir ara tam ekran sahne + 3B obje
             vardı; kullanıcı "daha profesyonel" diye kaldırttı, sonra teleskop
             ve yıldızlar da gitti. Buraya bir daha obje/mascot/manzara koyma.
             GECE NEFESİ seçildi (kullanıcı kararı) ve HAREKETLİ: fon artık
             4K sonsuz döngü. Ayrıntı HeroFon.tsx'te: döngünün nasıl kusursuz
             yapıldığı, 4K'nın büyütme olduğu ve reduce-motion'da neden hiç
             oynamadığı orada yazılı.
             ⚠️ Toplam SEKİZ yön denendi. Elenenler ve sebepleri:
                topografya (anlamlıydı ama kullanıcı beğenmedi) · ışık parlaması
                (fazla jenerik) · mineral doku (ışık başlıkla yarışıyordu) ·
                ay ışığı sisi + manzara (kullanıcının kaldırttığı "sahne"ye
                dönüyordu) · sinyal izleri (radyal patlama başlığı eziyordu) ·
                izler/ızgara (kağıt gibi çıktı) · toz zerreleri (simsi) ·
                gece nefesi (güzeldi, ay kadar markaya ait değildi; dosya
                public/img/hero-nefes.webp olarak duruyor, denemek kolay).
          ⚠️ TAM GENİŞLİK için `w-screen` + ortalama gerekiyor: bu bölüm `wrap`
             sınıfında, yani 1140px'e kelepçeli. Absolute çocuk onu miras alır.
          ⚠️ Başlığın olduğu üst yarı bilerek karanlık. Fonu değiştirirsen üst
             yarının koyu kaldığını ÖLÇ; beyaz başlık oraya oturuyor. */}
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden"
        style={{
          /* ⚠️ MASKE YALNIZ ÜST UÇTA (2026-09-11 kullanıcı kararı).
             · ÜST: eğriler navın hemen altında birden başlıyordu, orada ince
               bir yatay sınır çıkıyordu. İlk %14 açılıyor, o kalıyor.
             · ALT: SÖNÜM YOK. Sahne hero'nun dibine kadar TAM GÜÇTE gidiyor
               ve altındaki siyah bölümle arasında KESKİN bir çizgi oluşuyor.
               Kullanıcı bunu bilerek istedi: "en alta kadar devam etsin siyah
               olan yere, orada keskin bir şekilde çizgi olsun".

             ⚠️⚠️ ALT SÖNÜMÜ GERİ EKLEME. Aynı gün içinde iki tur denendi ve
             ikisi de GERİ ALINDI:
               · düz rampa %70 -> kenar sert görünüyordu
               · %45 + smoothstep -> kenar tamamen yumuşadı (ölçüm: en büyük
                 tek-satır sıçraması 20'den 2'ye indi) ama bu sefer sahnenin
                 dibi uzun gri bir kuyruğa dönüştü ve kullanıcı onu istemedi.
             Yani buradaki "sert kenar" bir kusur DEĞİL, kasıtlı bir kesim.
             ⚠️ Kesimin karşı tarafı `globals.css` içindeki `.panel-tur-gecis`:
                orada da gradyan YOK, düz siyah. İkisi birlikte çalışıyor;
                birine yumuşatma eklersen diğeri de değişmeli. */
          maskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 14%, #000 100%)",
        }}
        aria-hidden
      >
        <HeroFon />

        {/* ⚠️⚠️ DİP SÖNÜMÜ KALDIRILDI, KENAR YİNE KESKİN (2026-09-13 kullanıcı:
            kenarı gösterip "şu smoothluk olmasın keskin olsun").
            Sahne hero'nun dibine kadar tam güçte gidiyor ve altındaki siyah
            bölümle (`--color-gece`) arasında düz bir çizgi var; yukarıdaki
            maskenin "ALT: SÖNÜM YOK" kararıyla aynı.
            ⚠️ Tarihçe, bu kenar beş kez değişti:
              · maskeye düz rampa %70        -> kenar yine sert görünüyordu
              · maskeye %45 + smoothstep     -> sahnenin dibi uzun gri kuyruk
              · üste 200px opak smoothstep   -> kullanıcı keskin istedi
              · 09-12 48px opak sönüm        -> "hafif smooth"
              · 09-13 sönüm yok              -> "keskin olsun" (şu an)
            ⚠️⚠️ 2026-09-19: KARAR YİNE DÖNDÜ, SÖNÜM GERİ GELDİ. Kullanıcı
               "hero section ile altındaki kısmın geçişi çok keskin" dedi.
               Aşağıdaki satır 09-12'deki 32/48px sönümün AYNISI; o hâli
               kullanıcı görmüş ve "hafif smooth" demişti, yani bilinen bir
               durak. Altıncı değişiklik bu.
               ⚠️ DAHA UZUN BİR RAMPA DENEME (tarihçedeki ilk iki satır):
                  %45-70'lik maskeler sahnenin dibinde uzun gri bir kuyruk
                  bırakıyor. Hâlâ keskin bulunursa doğru hamle yüksekliği
                  kademeli artırmak (48 -> 64 -> 80), maskeye dokunmak değil.
               ⚠️ `.hero-dip-sonum` gradyanı 48px'te tam opaklığa varıyor
                  (globals.css); `h-` değerini 48'in ÜSTÜNE çıkarırsan gradyan
                  erken bitip altında düz bir blok kalır, CSS'i de güncelle. */}
        <div
          aria-hidden
          className="hero-dip-sonum pointer-events-none absolute inset-x-0 bottom-0 h-[32px] md:h-[48px]"
        />

        {/* ⚠️ IZGARA KATMANI KALDIRILDI (2026-09-08 kullanıcı: "herodaki
            grid'i de kaldır"). İki tekrarlayan gradyandan oluşan, radyal
            maskeli ince bir ağdı; görsel değil CSS olduğu için ağ maliyeti
            zaten sıfırdı, kaldırılan şey yalnız doku.
            ⚠️ METİN PERDESİ AŞAĞIDA DURUYOR ve karıştırılmamalı: o süs değil
               KONTRAST GARANTİSİ (ölçüm gerekçesi kendi yorumunda). Izgarayla
               birlikte onu da silmek, fonun parlak yerlerinde alt metni
               okunamaz hâle getirirdi. */}
      </div>

      {/* === METİN PERDESİ ===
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
             sonra geldiği için üstünde, metnin ise altında kalıyor.
          ⚠️⚠️ MASAÜSTÜ PERDESİ 2026-09-13'TE DEĞİŞTİ (B turu, kullanıcı onayı).
             Gradyan satır içi `style`dan globals.css `.hero-perde` kuralına
             taşındı: masaüstü değeri medya sorgusu istiyor, satır içi stil
             medya sorgusu taşıyamıyor.
             · alt uç -40 -> -72px (`md:-bottom-18`), merkez %46 -> %52, orta
               durak .56@%48 -> .58@%52, sönümün bittiği yer %82 -> %80
             · neden: "Fiyatları incele" eski perdenin sönen kuyruğunda, fonun
               parlak yerindeydi. Ölçüm (p85 kontrast, kare 0/120/300): eskisi
               1440'ta 6,74 / 5,67 / 5,17 (en kötü piksel 1,84), 1024x620'de
               4,05 / 4,10 / 4,21. B'nin tamamıyla (yer, perde, gölge) 1440'ta
               11,92 / 11,96 / 11,88, 1024x620'de 11,58 / 11,35 / 10,85.
             · ⚠️⚠️ KENARDA ALFA SIFIR, HESAPLA: kutunun alt kenarı merkezden
               %48 / %60 = 0,80, yan kenarlar %50 / %62 = 0,81, üst kenar
               %52 / %60 = 0,87 uzakta; sönüm 0,80'de bittiği için dört kenarda
               da iz yok (ölçüldü: kenar satırlarında parlaklık sıçraması yok).
               Önizlemenin ilk turunda sönüm .86'da bitiyordu ve kenarda
               .14-.24 alfa kalıp dikdörtgen bir çizgi çiziyordu. Merkezi,
               yarıçapı ya da alt ucu tek başına oynatırsan bu oran bozulur.
             ⚠️ MOBİL PERDE DEĞİŞMEDİ: `.hero-perde` taban kuralı eski satır içi
                değerin birebir aynısı ve `md:-bottom-18` mobilde işlemiyor.
             ⚠️ Medya sorgusu `48rem`, yani Tailwind `md:` ile AYNI birim.
                İlk yazımda `768px` idi; tarayıcının varsayılan puntosu 16px
                değilken gradyan ile `md:-bottom-18` ayrı eşiklerde geçiyordu
                (ölçüm globals.css notunda). Eşiği değiştirirsen ikisini
                birlikte değiştir.
             ⚠️ Geri almak için `md:-bottom-18` sınıfını ve globals.css'teki
                medya sorgusunu sil; taban kural eski değeri zaten taşıyor. */}
      <div /* ⚠️⚠️ `max-w-4xl` (896px) → `max-w-5xl` (1024px), 2026-08-28.
              GEREKÇE ÖLÇÜM: kullanıcı "yazı alt alta yazmasın" dedi; zorunlu
              satır sonu kaldırıldı ama başlık YİNE sarıyordu. 1440px'te
              ölçüldü: punto 76px'te (clamp tavanı) tek satır 905px istiyor,
              kap 896px veriyordu. DOKUZ PİKSEL eksikti.
              ⚠️ Alt metin (bugün `max-w-[34rem]`, 430px altında
                 `max-w-[19rem]`) ve eylem grubu KENDİ genişliklerini
                 taşıyor, yani bu değişiklik YALNIZ başlığı etkiliyor; ölçüm
                 satırı yerleşimi bozmuyor. (Not yazıldığında alt metin `36rem`
                 idi ve altında `max-w-xl` bir arama formu vardı.)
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
          className="pointer-events-none absolute -inset-x-6 min-[1120px]:-inset-x-12 -inset-y-10 -z-10 hero-perde md:-bottom-18"
          aria-hidden
        />

        {/* ⚠️ ÖN BAŞLIK 08-07'de EKLENDİ (kullanıcının birebir cümlesi).
            `.lab` sınıfı mono + versal + seyrek aralık veriyor, sayfadaki
            diğer bölüm etiketleriyle aynı ses. RENK BİLEREK `text-t3`, aksan
            DEĞİL: hero'da zaten turuncu bir CTA var, ön başlığı da aksana
            boyamak gözü H1'den önce oraya çekiyor. */}
        {/* ⚠️⚠️ B TURU: SIKI BLOK, GÖK BANDINDA (2026-09-13 kullanıcı kararı;
            iki önizleme gösterildi, "B seçeneği (sıkı blok)" onaylandı).
            Masaüstü düzeni:
              · ön başlık `md:-mt-[16svh]`: bölümün `26svh` dolgusunun 16'sını
                geri alıyor, blok nav + `10svh`te başlıyor. Ölçüldü, nav -> ön
                başlık: 1440x900'de 90px, 1280x720'de 72, 1024x620'de 62.
              · ön başlık -> başlık 24 (`md:mb-6`), başlık -> alt metin 18
                (alt metnin `md:mt-[18px]`i). H1'in KENDİ MARJI YOK.
            ⚠️ NEDEN BU YER: sahnenin karanlık gök bölgesi merkez sütunda hero
               yüksekliğinin ~%45'inde bitiyor (önizlemede ölçüldü, 1440x900'de
               sayfa y 425). Blok oraya oturunca 1440'ta "Fiyatları incele"
               kayadan ayrılıyor, kısa ekranlarda kayanın en parlak bandının
               üstüne çıkıyor.
            ⚠️⚠️ 09-09 KALIBI BİLEREK BIRAKILDI: "yukarı çek, aşağısı yerinde
               kalsın" (negatif marj + H1'e eşit telafi). B bloğu BÜTÜN OLARAK
               taşıyor ve telafi yok; ön başlığın marjını oynatırsan alt metin
               ve düğmeler de aynı miktar kayar. Bu artık istenen davranış.
            ⚠️ Önizlemede kullanıcıya gösterilen ve bu kararla geri alınan eski
               kararlar: 09-09 (1)-(3) "ön başlık yukarıda kalsın" (1440'ta ön
               başlık y 85 -> 131) ve 09-09 (4) "başlık aşağıda kalsın" (H1 y
               212 -> 174).
            ⚠️ GERİ ALMAK İÇİN (09-09 (4) sonrası değerler): ön başlık
               `md:mt-[calc(-18svh-28px)] md:mb-12`; H1'e `md:mt-[108px]
               md:mb-[70px]`; alt metinden `md:mt-[18px]` sil (`mt-7` kalır);
               düğmeden `md:mt-8`, bağlantı sarmalayıcıdan `md:mt-2` sil. O
               düzende masaüstü aralıkları 108 / 70 / 24 / 16 idi.
            Tarihçe (09-09, dördü de ölçüldü):
              · (1) "sadece bunu daha yukarıya çek" -> ön başlık 28px.
              · (2) "başlığı ve ön başlığı ÇOK yukarıya alın" -> İKİSİ BİRDEN
                `21svh` daha; telafi H1'in altına yazıldı.
              · (3) "birazcık aşağıya al" -> `21svh` -> `18svh`.
              · (4) "sadece başlığı alta getir, alt metni yukarı getir" -> H1'e
                `mt-[108px]` ve `mb-[70px]`.
            ⚠️⚠️ MARJLAR ÇAKIŞIYOR (margin collapse), HÂLÂ GEÇERLİ: iki kardeş
               arasındaki boşluk `max(üsttekinin mb'si, alttakinin mt'si)`,
               toplamı DEĞİL. 09-09'da iki kez tam buradan yanlış çıktı: H1'e
               `mt-[60px]` yazılınca ön başlığın 48px'lik `mb`siyle çakışıp
               başlık yalnız 12px indi (232 -> 244); telafi `160px` yazılınca
               alt metnin `mt-7`siyle çakışıp aşağısı 28px kaydı (488 -> 460).
               Bugün H1'e 24'ten büyük üst ya da 18'den büyük alt marj yazarsan
               boşluğu o belirler; küçüğünü yazarsan hiçbir şey değişmez.
            ⚠️ Negatif marj kabın üst kenarından da geçiyor (kapta dolgu ve
               kenarlık yok): kap ve içindeki metin perdesi ön başlıkla birlikte
               yukarı çıkıyor. Kaba dolgu verirsen perde yerinde kalır.
            ⚠️⚠️ KALDIRMA `svh`, SABİT PİKSEL DEĞİL: 09-09'da önce 160px sabit
               denendi; 1024x620'de ön başlık ile nav'ın arası 17px'e düştü,
               500px yükseklikte ön başlık nav'ın ALTINA giriyordu. Dolgu da
               kaldırma da `svh` olduğu için net fark `10svh`, her yükseklikte
               pozitif.
            ⚠️⚠️ HEPSİ `md:` ÖNEKLİ VE BU BİR HATA DÜZELTMESİ (2026-09-09,
               iPhone 17 simülatöründe yakalandı). Önekler yokken kurallar
               MOBİLE DE uygulanıyordu ve orada bölümün üst dolgusu yalnız
               `pt-12` (48px): kaldırma ~180px olduğu için ön başlık ekranın
               DIŞINA çıkıyordu (ölçüldü, 390x844: üst -66, nav dibi 66) ve
               başlığın tepesi navın altına giriyordu (h1 üstü 61). Kaldırma
               masaüstü dolgusunun karşılığı; mobilde karşılığı yok, orada eski
               düzen (`mb-5`, alt metin `mt-7`: 20 / 28). */}
        {/* ⚠️ 09-19: ön başlık ürünün KATEGORİSİNİ söylüyor (kullanıcının SEO
            brief'i). Eskisi "Geleneksel SEO'nun önüne geçin" idi; o cümle
            artık aşağıdaki "Geleneksel SEO'nun ötesine geçin" bölümünün
            ön başlığı olarak yaşıyor, yani kaybolmadı, yerini buldu. */}
        {/* ⚠️ 09-20 (PDF çalışması): "yazılımı" -> "platformu". 09-19'da
            "Yapay zeka görünürlüğü yazılımı" idi. */}
        <p className="lab mb-5 md:-mt-[16svh] md:mb-6 hero-gir" style={gir(10)}>
          Yapay zekâ görünürlük platformu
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
        <h1 className="text-balance text-[clamp(2.15rem,4.4vw,3.85rem)] leading-[1.07]">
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
                  {/* ⚠️⚠️ ARALIK SPAN'İ BOŞ OLAMAZ, İÇİNDE GERÇEK BOŞLUK OLMALI.
                      Eskiden `<span className="inline-block w-[0.26em]" />` idi:
                      ekranda boşluk görünüyordu ama METİNDE YOKTU. Canlıda
                      ölçüldü, H1'in metni şuydu:
                        textContent → "Yapay zekâdadominantolun."
                      (ölçüm 08-10 tarihli, o gün başlıkta "dominant" vardı;
                       08-15'te "lider" oldu ama tuzak kelimeden bağımsız,
                       boşluk span'i yine boşaltılırsa aynı şey olur)
                      Yani Google, ekran okuyucular ve LLM tarayıcıları başlığı
                      "dominantolun." diye okuyordu. Yapay zekâ görünürlüğü satan
                      bir sitede sayfanın en güçlü sinyali bu; kozmetik değil.
                      ⚠️ Boşluğu span'in DIŞINA (`{" "}` olarak) koyma: iki
                         `inline-block` arasındaki metin boşluğu da yer kaplar,
                         aralık ikiye katlanır. Genişlik `w-[0.26em]` ile sabit
                         kaldığı için içerideki karakter görünümü değiştirmiyor.
                      ⚠️⚠️ DÜZ BOŞLUK DEĞİL, KIRILMAZ BOŞLUK (\u00A0); düz
                         boşluk denendi ve YETMEDİ: `textContent` düzeldi ama
                         `innerText` hâlâ "dominantolun." veriyordu. Sebep CSS
                         boşluk sıkıştırması: span `inline-block` olduğu için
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
              {/* SATIRLAR ARASI AYIRICI (2026-09-19 canlı doğrulamada yakalandı).
                  Başlık 09-19'da tek satırdan İKİ SATIRA çıkarıldı ve satır
                  span'leri arasında hiçbir metin düğümü yoktu:
                    textContent -> "Yapay zeka görünürlüğünüzüölçün, analiz..."
                  Bu, aşağıdaki kelime-arası nbsp notunun ta kendisi, yalnız bir
                  kademe yukarıda: o not KELİME arasını, bu SATIR arasını
                  koruyor. Satır span'leri `block` olduğu için innerText araya
                  satır sonu koyuyor, ama textContent koymuyor ve metin çıkaran
                  araçların çoğu textContent okuyor. Yapay zekâ görünürlüğü
                  satan bir sayfada en güçlü sinyal bu başlık.
                  Ayırıcı `sr-only`: mutlak konumlu ve kırpılmış, yani satır
                  kutusunun genişliğine HİÇ katkısı yok ve `text-balance`
                  hesabını bozmuyor. Düz `{" "}` koyma: blok span'in sonundaki
                  boşluk CSS'te sıkıştırılıyor ve sorun geri dönüyor. */}
              {li < LINES.length - 1 && <span className="sr-only"> </span>}
            </span>
          ))}
        </h1>

        <p
          className="mx-auto mt-7 max-w-[34rem] text-[1rem] leading-relaxed text-balance text-t2 hero-gir max-[26.875rem]:max-w-[19rem] md:mt-[18px]"
          style={gir(12, 0.28)}
        >
          {/* ⚠️ CÜMLE KULLANICININ, TALEP TARAFINDAN BAKIYOR: ürünün ne yaptığını
              değil, alıcının ne kazanacağını söylüyor. Bu çerçeve ürün-odaklı
              hâlinden güçlü, bozma.

              ⚠️⚠️ ÖLÇEK VAADİ YOK, BİLEREK. 08-28 öncesi metin "binlerce
                 tüketiciye ulaşın" diyordu; ilk taslak "milyonlarca tüketici"
                 idi ve iki sorunu vardı:
                 (a) Profound'un hero alt cümlesinin ("Reach millions of
                     consumers who are using AI to discover new products and
                     brands") neredeyse birebir çevirisiydi;
                 (b) o gün altındaki güven şeridi "Lokal markalar Okami'ye
                     güveniyor" diyordu ve doğrulanmış tek vaka yerel bir boya
                     firması. Milyon vaadi o vakayla çelişiyordu.
                 Ölçek geri gelirse büyütme.

              ⚠️ ANAHTAR KELİMELER BURADA: "Okami", "AI SEO" ve Türkçesi "yapay
                 zekâ görünürlüğü" (08-28 metni; öncesinde "yapay zekâ
                 danışmanlığı" ve "GEO" idi). H1'de yoklar, bilerek (gerekçe
                 LINES notunda).

              ⚠️ "ÜCRETSİZ ÖLÇ" KULLANICI İSTEĞİYLE KALDIRILDI. O gün altında
                 "Ücretsiz tara" düğmeli bir tarama kutusu ve "Ödeme gerekmez /
                 2 dakikada sonuç alın" rozetleri aynı işi görüyordu; ikisi de
                 09-08'de kalktı, ücretsiz vaadini bugün ana düğme ("Ücretsiz
                 başla") taşıyor. Geri koyarsan cümle bir satır uzuyor.

              ⚠️ CÜMLE 155 -> 122 KARAKTERE İNDİ (08-28 öncesi metin, kullanıcı
                 "yazıyı kısalt" dedi). Kesilen üç yer: "optimizasyon" (aşağıdaki
                 tekrar notu), "hizmeti ile" -> "hizmetiyle" ve kuyruk. O gün
                 masaüstünde 3 satırdan 2'ye, mobilde 4'ten 3'e indi. Bugünkü
                 metin 430px ve üstünde 2, altında 3 satır; uzatırsan satır
                 sayısını ölç, uzadıkça ana düğme aşağı iniyor ve aşağıdaki
                 09-13 notundaki 430px eşiği de geçersizleşir.
                 ⚠️ 08-28 metninde "hizmeti ile" AYRI ve öyle kalıyor (aşağıdaki
                    09-13 notu).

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
          {/* ⚠️⚠️ 2026-09-13 B TURU: METİN BİREBİR AYNI, DEĞİŞEN YALNIZ BİÇİM.
              · İKİ KIRILMAZ SPAN. "(yapay zekâ görünürlüğü)" mobilde satır
                sonunda bölünüyordu ("... AI SEO (yapay" / "zekâ görünürlüğü)
                ...", 390, 375 ve 360px'te ölçüldü). "hizmeti ile" bir önizleme
                turunda daha dar kapta "hizmeti" / "ile" diye bölündü; bugünkü
                genişliklerde bölünmüyor, span onu koruyor.
              · DAR EKRANDA GENİŞLİK `34rem` -> `19rem`, span'lerle BİRLİKTE.
                Satırlar "Okami'nin sunduğu AI SEO" / "(yapay zekâ görünürlüğü)
                hizmeti ile" / "yapay zekâdan müşteri kazanın." Geniş kapta
                (390px'te 342px) Chrome'un `text-balance`ı ikinci satırı tek
                parantezde bırakıp üçüncüyü uzatıyordu.
              · ⚠️⚠️ `19rem` YALNIZ 430px ALTINDA (`max-[26.875rem]:`), 767'YE
                KADAR DEĞİL (2026-09-13 denetim bulgusu, aynı gün düzeltildi).
                İlk uygulama önizlemenin `max-width: 767.98px` kuralını aynen
                taşıyordu; onaylanan görüntüler ise yalnız 390px ve
                masaüstüydü, 430-767 aralığı kullanıcıya hiç gösterilmemişti.
                O aralıkta cümle B öncesi 2 satırdı (parantez ilk satıra
                sığıyor); dar sütun onu 3 satıra çıkarıp ana düğmeyi 26px
                aşağı itti (430 ve 440'ta düğme y 311,8 -> 337,8; 480-767'de
                275 -> 301; denetimde iPhone 17 Pro Max simülatöründe de 3
                satır). Önizlemenin kendi notu "satır sayısı ve dikey
                aralıklar temel ile aynı" diyordu; eşik inince bu yeniden
                doğru oldu. Bugün (Chrome, 320-767 arası 17 genişlik):
                  320-429px  3 satır, düğme y 337,8. B öncesi 393-428'de de 3
                             satırdı ve düğme aynı yerdeydi; değişen yalnız
                             "(yapay" kırılmasının kalkması.
                  430-767px  2 satır, düğme y 311,8 (430-440) ve 275 (480-767);
                             B öncesiyle aynı.
              · ⚠️⚠️ EŞİK METNİN ENİNE BAĞLI VE PAYI İNCE. Parantezli ilk satır
                510 ağırlıkta Chrome'da 381,1px, Safari'de 381,5px (iOS 26.5
                simülatörü, tam genişlikte iframe: 429'da 3, 430 ve 440'ta 2
                satır); 430px'te kutu 382px, yani pay 0,9 ve 0,5px. Metni,
                puntoyu, harf aralığını ya da vurgu ağırlığını değiştirirsen
                eşiği yeniden ölç: pay eksiye düşerse 430'da parantez alta
                iner ve `text-balance` yukarıdaki "tek parantez" düzenini
                üretir, eşiği o kadar yukarı al. Android Chrome ölçülmedi.
              · ⚠️ EŞİK `rem`, px DEĞİL (26.875rem, varsayılan punto 16px iken
                430px). Metin `1rem`, yani tarayıcının varsayılan puntosuyla
                büyüyor; eşik de onunla büyümeli. Ölçüldü (CDP ile varsayılan
                punto 20px): 480, 520 ve 536px'te eşik açık, onaylı 3 satır;
                540 ve 560px'te 2 satır. Aynı 480 ve 520px'te `34rem`
                zorlanınca (px eşiğin davranışı) "tek parantez" düzeni çıktı.
              · ⚠️⚠️ BOŞLUKLAR SPAN'LERİN DIŞINDA, `{" "}` ile. JSX, satır
                sonundaki boşluğu siliyor; `{" "}` unutulursa "SEO(yapay"
                bitişik çıkar ve metin değişir. Ölçüldü: hero `innerText`i
                değişiklik öncesiyle birebir aynı.
              · ⚠️ "hizmeti ile" -> "hizmetiyle" ÖNERİLDİ, kullanıcı ONAYLAMADI
                (2026-09-13). Kelimeyi düzeltme; bölünmeyi span çözüyor.
              · PARANTEZ YALNIZ MASAÜSTÜNDE `text-t3`. Mobilde t3 bir önizleme
                turunda 3,98'e düştü (AA 4,5 altı), orada t2 kalıyor.
                Masaüstünde p85 6,53 ile 6,63 arası (en kötü piksel 6,00).
              · VURGULAR `font-medium` (510), `font-semibold` (590) DEĞİL: 590
                başlığın ağırlığı, alt cümlede bir kademe hafifi yetiyor
                (tasarım turunun jüri önerisi).
              Geri almak için: iki span'i düz metne çevir (boşluklar kalsın),
              vurguları `font-semibold` yap, alt metinden
              `max-[26.875rem]:max-w-[19rem]` ile `md:mt-[18px]`i sil (bu
              sonuncusu ön başlık notundaki geri almanın parçası; taban
              `max-w-[34rem]` zaten B öncesi değer). */}
          {/* ⚠️⚠️ 2026-09-19: METİN KULLANICININ BRIEF'İNDEN BİREBİR.
              Eski cümle: "Okami'nin sunduğu AI SEO (yapay zekâ görünürlüğü)
              hizmeti ile yapay zekâdan müşteri kazanın." (122 karakter)
              Yenisi 157 karakter ve motor adlarını sayıyor.
              ⚠️ MOTOR ADI LİSTESİ ARTIK VAR, bilerek: eski not "31 global
                 hero'nun 15'inde var, jenerikleşmiş" diye çıkarmıştı;
                 kullanıcı 09-19'da geri istedi. Karar onun.
              ⚠️⚠️ YUKARIDAKİ 430px EŞİK ÖLÇÜMLERİ BU METİNLE GEÇERSİZ.
                 Metin 35 karakter uzadı, yani satır sayısı ve ana düğmenin
                 y konumu değişti. `max-[26.875rem]:max-w-[19rem]` eşiği eski
                 cümlenin enine göre seçilmişti; yeniden ölçülmeden doğru
                 sayılmamalı. Bu tur tarayıcıda ölçüm yapılamadı.
              ⚠️ "8 yapay zekâ motoru" sayısı `config`teki etkin motor sayısıyla
                 ayrışmamalı; motor eklenir/çıkarılırsa bu cümleyi de güncelle. */}
          {/* ⚠️⚠️ 09-20 (PDF çalışması): 08-28 cümlesine DÖNÜLDÜ, parantez içi
              "(yapay zekâ görünürlüğü)" yerine "(GEO)" yazıldı (PDF'in
              doğrudan işaretlediği değişiklik). 09-19'un motor adı sayan uzun
              cümlesi geri alındı; meta açıklaması da aynı sese döndü.
              ⚠️ Kırılmaz span korundu: "hizmeti ile" dar kapta bölünüyordu. */}
          <strong className="font-medium text-t1">Okami</strong>&rsquo;nin sunduğu{" "}
          <strong className="font-medium text-t1">AI SEO</strong>{" "}
          <span className="whitespace-nowrap md:text-t3">(GEO)</span>{" "}
          <span className="whitespace-nowrap">hizmeti ile</span> yapay zekâdan müşteri kazanın.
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
                  kaldırılan yalnız bu düğmenin kendi gölgesi.
            ⚠️ ÜST BOŞLUK MASAÜSTÜNDE 32px (`md:mt-8`, 2026-09-13 B turu; önce
               `mt-6`, 24px, mobilde hâlâ öyle). Eylem grubu metin grubundan
               ayrık, kendi içinde bitişik; gerekçe ve geri alma ön başlık
               notunda. */}
        {/* ——— TARAMA FORMU (2026-09-19: GERİ GELDİ) ———
            ⚠️⚠️ BU BİR GERİ ALMA. 2026-09-08'de form kaldırılıp yerine tek bir
               mavi kayıt düğmesi konmuştu (commit `2c59899`); kullanıcı 09-19'da
               formu geri istedi ve "en önemlisi" dedi. Yukarıdaki 09-08
               notunun gerekçeleri artık TARİHÇE.
            ⚠️ İKİ KARAR BİRLEŞTİRİLDİ: form geri geldi ama gönder düğmesi
               09-08'in MAVİ HAP biçimini koruyor. Eski formun düğmesi beyaz
               gradyanlıydı; onu da geri getirmek mavi kararını sessizce iptal
               ederdi. Mavi kullanıcının açık tercihiydi, dokunulmadı.
            ⚠️⚠️ AYRI BİR "Ücretsiz başla" DÜĞMESİ EKLEME. Formun kendisi
               birincil eylem; ikisi alt alta durursa hero'da iki rakip çağrı
               olur ve 09-08'in sadeleştirme kazancı geri gider.
            ⚠️⚠️ `id="hero-cta"` FORMUN ÜSTÜNDE KALMAK ZORUNDA. `MobilKabuk`
               bu seçiciyi `IntersectionObserver` ile izliyor ve hero'nun ana
               eylemi ekrandayken alt çubuğu gizliyor. Kaldırırsan `heroGorunur`
               sonsuza kadar false kalır ve mobil çubuk hero ekrandayken de
               açık durur (tam olarak 09-08'de yaşanan hata, notu MobilKabuk'ta).
               ⚠️ Eski `#scan-url` seçicisine DÖNME: girdi yeniden var ama
                  MobilKabuk artık formun kendisini izliyor, iki seçici tutmak
                  aynı hatayı geri getirir.
            ⚠️ HEDEF `/register?url=...`: adres ön dolduruluyor. 09-08'de
               kaybolan tek işlevsel şey buydu, geri geldi.
            ⚠️ Odak halkası KABIN üstünde (`has-[input:focus-visible]`), girdinin
               değil: girdi saydam ve kenarlıksız, kendi halkası kutunun içinde
               kaybolurdu. */}
        <form
          id="hero-cta"
          onSubmit={taramaGonder}
          noValidate
          style={gir(14, 0.36)}
          className="hero-gir mx-auto mt-6 flex w-full max-w-xl flex-col gap-2 rounded-[14px] border border-line bg-panel p-2 sm:flex-row sm:items-center md:mt-8 has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-mavi"
        >
          {/* İkon + alan TEK SATIR: mobilde `flex-col` olunca büyüteç kendi
              satırına düşüp başıboş bir simge gibi duruyordu (09-08 öncesi
              formun ölçülmüş tuzağı, aynen korundu). */}
          <div className="flex flex-1 items-center gap-1 pl-4 sm:pl-5">
            <span className="pointer-events-none shrink-0 text-t3" aria-hidden>
              <Search />
            </span>
            <label htmlFor="hero-site" className="sr-only">
              Web sitenizin adresi
            </label>
            <input
              id="hero-site"
              value={siteAdresi}
              onChange={(e) => setSiteAdresi(e.target.value)}
              type="text"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="Web sitesi veya marka adı girin"
              aria-describedby={taramaHatasi ? "hero-site-hata" : undefined}
              className="no-ring min-h-12 w-full bg-transparent px-3 text-body text-t1 placeholder:text-t3 sm:px-2"
            />
          </div>
          <motion.button
            type="submit"
            whileHover={reduce ? undefined : { scale: 1.02 }}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            transition={snap}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-mavi px-8 text-[0.975rem] font-semibold text-white transition-colors duration-200 hover:bg-mavi-parlak focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi"
          >
            Ücretsiz başla
            <ArrowRight className="size-[18px]" />
          </motion.button>
        </form>

        {taramaHatasi && (
          <p id="hero-site-hata" role="alert" className="mt-3 text-sm font-medium text-neg">
            {taramaHatasi}
          </p>
        )}


        {/* ⚠️ "Ödeme gerekmez · 2 dakikada sonuç alın" rozetleri kaldırıldı
            (2026-09-08 kullanıcı isteği). Gerekçe o gün sadeleşmeydi ve bu not
            "ikisi de doğru, mobil alt çubukta hâlâ yazıyor" diyordu.
            NOT (2026-09-14): o cümle iki yönden eskidi. (1) "2 dakikada"
            iddiası DOĞRU DEĞİLDİ: tarama uçtan uca p95 2.026 sn, yaklaşık
            34 dk (services/observability/slo.js:62). (2) Mobil alt çubukta
            artık yazmıyor; çubuğun alt satırı "İlk ölçüm ücretsiz · kart
            istenmez" oldu (MobilKabuk.tsx, dayanaklar orada). Rozetleri hero'ya
            geri getirme (kullanıcı kararı); "2 dakikada" iddiasını hiçbir yere
            geri getirme. */}

        {/* === FİYATA KISA YOL ===
            ⚠️⚠️ BU BİR BUTON DEĞİL VE OLMAMALI. Kullanıcı hero'ya fiyat BUTONU
               konmasını reddetti ("heroda çirkin durur, navbarda iyi"); sonra
               ölçüm yapıldı ve itiraz eden taraf haklı çıktı, o yüzden buraya
               en sessiz biçimiyle girdi: düz metin bağlantı, aksan rengi yok,
               ana düğmeyle ("Ücretsiz başla") aynı ağırlıkta DEĞİL. Hiyerarşi
               bilinçli: birincil eylem kayıt, bu ikincil bir kaçış yolu.
               Butona çevirirsen hero'da iki eşit CTA olur ve kullanıcının
               reddettiği hâle dönersin.
               (Not ilk yazıldığında birincil eylem "Ücretsiz tara" düğmeli
               tarama formuydu; 09-08'de tek kayıt düğmesine döndü, hiyerarşi
               aynı kaldı.)

            ⚠️⚠️ NEDEN GEREKTİ (ÖLÇÜM, TAHMİN DEĞİL; bağlantının eklendiği
               günkü sayfa):
               · fiyat bölümü masaüstünde 23., mobilde 16. ekranda başlıyordu
               · masaüstü sayfanın %88'i sabitlenen bölümdü (21.796/24.694px),
                 yani kaydırma çubuğu neredeyse ilerlemiyor ve sayfa
                 "bitmiyormuş" gibi okunuyordu
               · MOBİL NAVBAR'DA FİYAT BAĞLANTISI YOKTU: 390px'te üst çubukta
                 yalnız marka + CTA + hamburger vardı, "Fiyatlandırma"
                 hamburgerin arkasındaydı. Masaüstünde bağlantı hiç ekrandan
                 çıkmıyor, orada bu sorun YOK.
               İlk kez giren biri fiyat diye bir bölüm olduğunu göremiyordu.
               ⚠️ Sonra mobil çubuğa "Fiyatlar" bağlantısı eklendi (Nav.tsx,
                  "MOBİLDE FİYAT YOLU" notu) ama 360px altında gizli; orada ilk
                  ekrandaki tek fiyat yolu hâlâ bu bağlantı.

            ⚠️ ÇAPA `/#fiyat`, ÇIPLAK `#fiyat` DEĞİL; Nav.tsx'teki aynı kural.
               Hero bugün yalnız ana sayfada ama kural tek: mutlak çapa alt
               sayfaya taşınırsa da yaşar, çıplak çapa sessizce ölür.
               `YumusakKaydirma` aynı pathname'deki mutlak çapaları da yakalıyor,
               yani yumuşak kayma korunuyor.

            ⚠️ `text-t2`, `text-t3` DEĞİL: hero fonu değişken parlaklıkta ve
               t3 buradaki en kötü noktada AA eşiğinin altına düşüyor. Rengi
               kısmak istersen ÖLÇ, göz kararıyla düşürme.

            ⚠️⚠️ 2026-09-13 B TURU: KOYU YAZI GÖLGESİ, OKTA GÖLGE, ÜZERİNE
               GELİNCE ALT ÇİZGİ (önizlemeyle birebir, kullanıcı onayladı).
               · gölge `0 1px 2px` + `0 0 12px`, rengi perdeyle aynı (9,9,11):
                 bağlantı eskiden kayanın parlak yerine düşüyordu (1440'ta
                 kaydırınca en kötü piksel 1,84). Ok aynı gölgeyi `drop-shadow`
                 ile alıyor; yalnız yazıya verilirse yazı koyu halelenir, ok
                 çıplak kalır. Ölçüm (p85, kare 0/120/300) 1440'ta 11,92 /
                 11,96 / 11,88; gölgesiz de 11,79'un altına inmiyor. Yani
                 kazancın çoğu yer ve perdeden geliyor, gölge en kötü pikseli
                 topluyor (gölgeyle 8,51, gölgesiz 8,15).
               · alt çizgi yalnız üzerine gelince, 1px, yazıdan 5px aşağıda;
                 üzerine gelme durumu artık yalnız renge (t2 -> t1) dayanmıyor.
                 Tailwind v4'te `hover:` yalnız fareli cihazda işliyor
                 (`@media (hover: hover)`), dokununca çizgi takılı kalmıyor.
               · masaüstünde düğmeye 8px (`md:mt-2`; önce `mt-4`, 16px, mobilde
                 hâlâ öyle): bağlantı ana düğmeyle aynı eylem grubunda okunsun.
               Geri almak için bağlantıdan `underline-offset-[5px]`,
               `decoration-1`, `hover:underline` ve `[text-shadow:...]`; oktan
               `[filter:...]`; sarmalayıcıdan `md:mt-2` sil.

            ⚠️ `min-h-11` (44px) dokunmatik hedef kuralı için; mobilde bu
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
        <div className="mt-4 md:mt-2 flex flex-col items-center gap-1">
          <a
            href="/#fiyat"
            className="group inline-flex min-h-11 items-center gap-1.5 text-sm text-t2 underline-offset-[5px] decoration-1 transition-colors duration-200 hover:text-t1 hover:underline [text-shadow:0_1px_2px_rgba(9,9,11,.9),0_0_12px_rgba(9,9,11,.85)]"
          >
            Fiyatları incele
            <ArrowRight className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 [filter:drop-shadow(0_1px_2px_rgba(9,9,11,.9))]" />
          </a>
        </div>
      </div>
    </section>
  );
}
