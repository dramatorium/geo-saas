"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { Button } from "@/components/ui/Button";
import { Menu, Close } from "@/components/ui/Icons";
import { snap, ease } from "@/lib/motion";

/* Denetim bulgusu: 390px'te üst menünün TAMAMI gizliydi (linkler display:none,
   hamburger yok) — mevcut müşteri panele girmek için sayfanın en dibindeki
   footer'a inmek zorundaydı. Burada mobil menü var ve "Giriş yap" içinde. */

/* ⚠️ SSS BAĞLANTISININ TARİHÇESİ (üç kez değişti, tekrar oynatmadan oku):
     1) `/sss.html` — o dosya KÖKTEKİ eski statik sitede duruyor, Next'in
        `public/`inde yok; landing'de 404 veriyordu.
     2) `/#sss` — ana sayfadaki dört soruluk SSS bölümü.
     3) `/sss` (BUGÜN) — Next'teki bilgi merkezi sayfası, 35 soru + arama +
        kategori. Ana sayfadaki bölüm DURUYOR, orası tanıtım.
   ⚠️ `/sss.html` artık `next.config.ts`te kalıcı yönlendirmeyle `/sss`e
      bağlı, yani eski adres de kırılmadı.
   ⚠️ Footer'daki SSS bağlantısı da aynı yere bakıyor; birini değiştirirsen
      diğerine de bak.
   ⚠️ Mutlak yollu bağlantılar `href^="#"` denetimine GİRMİYOR — kırık çapa
      taraması bunu kaçırmıştı. Dış/mutlak bağlantıları ayrıca kontrol et. */

/* ⚠️⚠️ ÇAPALAR `/#x`, ÇIPLAK `#x` DEĞİL — nav artık alt sayfalarda da var
   (blog, değişiklikler, vakalar) ve orada `#fiyat` diye bir bölüm yok;
   çıplak çapa hiçbir yere gitmez, bağlantı sessizce ölür. Footer'daki aynı
   dört hedef de `/#` biçiminde; birini değiştirirsen diğerine bak.
   ⚠️ Ana sayfada bunlar YİNE yumuşak kayıyor — `YumusakKaydirma` aynı
      pathname'e bakan mutlak çapaları da yakalıyor. */
const LINKS = [
  { label: "Nasıl çalışır", href: "/#nasil" },
  /* ⚠️ 2026-09-08'de EKLENDİ (kullanıcı isteği). Yeri "Nasıl çalışır"dan
     HEMEN SONRA: sıra ürünü anlat, kimde işe yaradığını göster, sonra fiyat.
     ⚠️ Etiket sayfanın kendi adıyla AYNI ("Başarı hikayeleri"); nav'da başka
        bir ad kullanmak tıklayanı farklı bir yere gittiği hissine sokuyor.
     ⚠️⚠️ BU BAĞLANTI ÇUBUĞU TAŞIRDI ve kırılma noktası bu yüzden `md` (768)
        yerine `lg` (1024) oldu. ÖLÇÜM: sekiz bağlantıyla hap 767px ve 768px
        ekranda iki yanda SIFIR boşluk kalıyordu (üstelik arkadaki ikinci
        katmanın `-2px` payı yatay kaydırma bile üretiyordu); dokuzuncuyla
        ~890px. Şimdi 1024'ün altında hamburger açılıyor, bağlantı çekmecede.
        Yeni bağlantı eklemeden önce genişliği YİNE ÖLÇ. */
  { label: "Başarı hikayeleri", href: "/basari-hikayeleri" },
  { label: "Fiyatlandırma", href: "/#fiyat" },
  /* ⚠️ 08-08: `/#sss` (ana sayfadaki bölüm) DEĞİL, `/sss` (bilgi merkezi).
     Ana sayfadaki dört soruluk bölüm duruyor ama nav'ın işi tam listeye
     götürmek. Footer'daki SSS de aynı yere bakıyor. */
  { label: "SSS", href: "/sss" },
  /* ⚠️ 08-10'da EKLENDİ (kullanıcı isteği). Yeri SSS'ten SONRA, İletişim'den
     ÖNCE: ikisi de içerik yüzeyi, yan yana dursunlar; İletişim en sonda
     kalmalı çünkü dönüşüm adımı.
     ⚠️ Bağlantı eklerken hapın taşmadığını ÖLÇ — kap `w-fit`, sessizce
        büyüyor ve dar masaüstünde (1024-1280px) kenara dayanabiliyor. */
  { label: "Blog", href: "/blog" },
  /* ⚠️ İletişim SAYFA İÇİ `#iletisim`e gidiyor, ayrı sayfaya DEĞİL: teklif
     usulü işin (Ajans kartı, "Teklif al") inişi orası ve ayrı sayfaya
     taşınırsa en yüksek niyet anına bir sayfa yüklemesi girer.
     ⚠️ 2026-09-13 düzeltmesi: bu not "fiyat kartlarındaki dört CTA'nın hepsi
        oraya iniyor, ücretli kademelerde self-servis checkout YOK" diyordu;
        2026-08-28'den beri doğru değil. Kartlar kayda gidiyor (`/register`,
        ücretli paketler `?paket=` ile, ödeme adımı sihirbazda); yalnız Ajans
        kartı `#iletisim`e iniyor (`lib/paketler.ts` `cta.href`, Pricing.tsx
        dosya başı). */
  { label: "İletişim", href: "/#iletisim" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  const { scrollY } = useScroll();
  /* ⚠️⚠️ LOGONUN `href`İ ARTIK HER SAYFADA `/` (08-14 düzeltmesi).
     Ana sayfada `href="#"` idi ve ölçümde tek ölü bağlantı olarak çıktı:
     adres çubuğuna `#` bırakıyor, geçmişe boş bir kayıt atıyor ve
     `YumusakKaydirma` kurulmadığı hâllerde (reduce-motion, dokunmatik) sert
     zıplıyordu.
     ⚠️ Yumuşak dönüş KAYBOLMADI: ana sayfadayken tıklama `basaDon` ile
        yakalanıp `preventDefault` ediliyor ve sayfa tepeye kaydırılıyor;
        yani tam sayfa yeniden yükleme de olmuyor.
     ⚠️ Gerçek bir `href` durmak zorunda: orta tık/yeni sekme, sağ tık ve
        ekran okuyucu için "#" bir hedef değil. */
  const anaSayfada = usePathname() === "/";
  const reduce = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);

  /* ⚠️⚠️ NAV ARTIK GİZLENMİYOR (2026-09-12 kullanıcı: "navbar kaybolmasın").
     2026-09-09'da "aşağı kaydırınca gizlen, yukarı çıkınca geri gel"
     davranışı eklenmişti (yön algılama, iOS momentumu için ölü bölge, mobil
     çekmece ve klavye odağı istisnaları). Hepsi kaldırıldı; çubuk her zaman
     ekranda.
     ⚠️ `lifted` KALDI ve ayrı bir iş yapıyor: sayfa birkaç piksel kayınca
        çubuğun zemini bir tık opaklaşıyor, altındaki içerik üstüne geldiğinde
        metin okunur kalsın diye. Bunu gizlenmeyle karıştırma.
     ⚠️ Geri istersen tamamı SİLİNDİ, git geçmişinden al (2026-09-09 commit'i
        `aa66551`): `gizli` state'i, `sonY` ref'i, `GIZLENME_ESIGI`/`ADIM`
        sabitleri, `basliktaOdakVar()` yardımcısı ve `header`in `transform`
        stili. Klavye odağı ve açık çekmece istisnaları erişilebilirlik
        şartıydı, onlarsız geri getirme. */
  useMotionValueEvent(scrollY, "change", (y) => {
    setLifted(y > 12);
  });

  /* Ana sayfada logoya tıklama: gezinme yerine tepeye kaydır.
     ⚠️ `reduce` true ise anlık atlama; kaydırmayı ele geçirmek tam da
        reduce-motion'ın koruduğu şey. */
  const basaDon = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!anaSayfada) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  /* ——— TAM EKRAN MENÜNÜN DÖRT ŞARTI ———
     Panel `fixed inset-0` ile sayfanın üstünü tamamen kapatıyor; bu dördü
     olmadan görsel olarak modal ama davranış olarak DEĞİL, yani arkadaki
     sayfa hâlâ kaydırılıyor ve klavye kullanıcısı panelin dışına Tab'lıyor.

     ⚠️ Bunu `AnimatePresence`in içine taşıma: panel DOM'dan çıkarken de
        temizlik çalışmalı, yoksa menü kapandıktan sonra sayfa kilitli kalır.
     ⚠️ Kaydırma kilidi `overflow:hidden` ile — `position:fixed` tekniği
        kaydırma konumunu sıfırlayıp menü kapanınca sayfayı başa atıyor,
        27 ekranlık bir sayfada bu felaket.

     ⚠️⚠️ KİLİT `documentElement`E KONUYOR, `body`YE DEĞİL — DENENDİ VE
        BODY ÇALIŞMADI. Ölçüldü: menü açıkken `scrollTo(0,1200)` sayfayı
        1200px kaydırıyordu. Sebep CSS yayılma kuralı: `body`nin overflow'u
        görüntü alanına yalnız `html`inki `visible` ise yayılıyor; burada
        `html{overflow-x:clip}` (yatay taşmayı kırpmak için, `globals.css`)
        ve `clip` ≠ `visible`, yani yayılma hiç olmuyordu. Bu satırı
        `body`ye geri taşırsan kilit sessizce ölür.
     ⚠️ Satır içi stil silinerek geri alınıyor (boş dizeye set), sabit bir
        değere set edilerek DEĞİL: `overflow-x:clip` stil sayfasından
        geliyor ve sabit değer onu kalıcı olarak ezerdi. */
  useEffect(() => {
    if (!open) return;

    const kok = document.documentElement;
    const oncekiTasma = kok.style.overflow;
    kok.style.overflow = "hidden";
    /* Odağı panele al; ekran okuyucu "Menü" diyaloğunu duyursun. */
    panelRef.current?.focus();

    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      /* ——— ODAK TUZAĞI ——— */
      const p = panelRef.current;
      if (!p) return;
      const odaklanabilir = p.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])',
      );
      if (!odaklanabilir.length) return;
      const ilk = odaklanabilir[0];
      const son = odaklanabilir[odaklanabilir.length - 1];
      if (e.shiftKey && document.activeElement === ilk) {
        e.preventDefault();
        son.focus();
      } else if (!e.shiftKey && document.activeElement === son) {
        e.preventDefault();
        ilk.focus();
      }
    };

    document.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("keydown", tus);
      kok.style.overflow = oncekiTasma;
      /* Odak menüyü AÇAN düğmeye dönmeli; yoksa klavye kullanıcısı sayfanın
         başına düşüyor ve nerede kaldığını kaybediyor. */
      hamburgerRef.current?.focus();
    };
  }, [open]);

  return (
    <header
      /* ⚠️ `pt-1.5` YÜZEN HAPIN PAYI (2026-09-20 geri alma). Tam genişlik
         barda bar ekranın tepesine yapışıyordu ve pay kaldırılmıştı; hap
         yeniden yüzdüğü için üstünde nefes gerekiyor. */
      className="sticky top-0 z-50 pt-1.5 will-change-transform"
    >
      {/* ⚠️⚠️ YÜZEN HAP: SAĞDA VE SOLDA BOŞLUK VAR (2026-09-20 kullanıcı:
          "navbarı eski haline getir, tasarımı sağdan ve soldan boşlukları olan
          hali"). Bu ÜÇÜNCÜ dönüş; yön bu iki tasarım arasında gidip geliyor:
            · (eski) yüzen hap
            · 2026-09-12: "çok uzat sağda ve solda boşluk olmasın" -> tam
              genişlik bar, köşe yarıçapı ve çevre kenarı kalktı, yerine alt
              kıl çizgi, header payı silindi
            · 2026-09-20: yüzen hap geri
          ⚠️⚠️ BİRİNİ "YANLIŞ" DİYE GERİ ALMA. İkisi de kullanıcının kendi
             kararı, yalnız tarihleri farklı. Bir sonraki tur tam genişliği
             isterse: `rounded-[22px] border` yerine `border-b`, sarmalayıcı
             kabı ve `pt-1.5`i kaldır.
          ⚠️ GERİ ALINAN YALNIZ BİÇİM. Renk (`#f7f7f5` %76-84 + blur),
             incelik (`py-[5px]`, 13px metin) ve TEK KATMAN kararı AYNEN
             DURUYOR; üçü de ayrı isteklerdi ve bu turda konu edilmedi.
          ⚠️⚠️ KOYU DENENDİ, GERİ ALINDI (2026-09-13). Kullanıcı "navbarı koyu
             renk yap" dedi, koyu palet uygulandı (zemin `#1b1b1e` %74-86, ay
             rozeti, varsayılan beyaz düğmeler; bağlantı kontrastı ~9:1 ölçüldü),
             aynı gün "geri al navbarı" dedi. Açık bar kullanıcının son kararı;
             koyuya yeniden dönmeden önce sor.
          ⚠️⚠️ AÇIK BAR AMA SAF BEYAZ DEĞİL (2026-09-12 kullanıcı: "navbar göz
             yormayacak beyaz olsun"). Üç şey birlikte yumuşatıyor:
               · zemin `#f7f7f5` (sayfanın kendi kırık beyazı), `#fff` değil
               · saydamlık %76-84 + güçlü blur: ARKADAKİ İÇERİK ÇOK HAFİF
                 OKUNUYOR (2026-09-12 kullanıcı: "navbarın arkasında bir şey
                 varsa hafif görünür olsun çok hafif"). Blur `2xl`, yani
                 arkadaki şey tanınmıyor, yalnız rengi ve hareketi seziliyor.
                 ⚠️ Daha da saydamlaştırırsan mürekkep kontrastını ÖLÇ: koyu
                    metin açık barda duruyor ve bar koyu bir sahnenin üstüne
                    gelince efektif zemin koyulaşıyor.
               · mürekkep `text-bg/80`: saf siyah metin açık zeminde sertti
             Saf beyaza çekersen üçünü de gözden geçir; koyu sayfada tam
             opak beyaz bir şerit gözü yoruyor, sebep bu.
          ⚠️ RENGİ BELİRLEYEN YER `animate.backgroundColor`, className DEĞİL
             (satır içi stil Tailwind'i ezer). İkisi birden değişmeli.
          ⚠️ Açık barda ROZET koyu daire + krem kurt; ay rozetinin krem
             dairesi beyazda kayboluyor. Mobil çekmece KOYU kaldı, orada ay
             rozeti ve açık mürekkep geçerli. */}
      {/* ⚠️ TEK KATMAN (2026-09-12 kullanıcı: "navbar 2 katman olmasın").
          Hapın arkasında kendi yuvarlak kenarı olan ikinci bir yüzey vardı
          ("arkaya konmuş ikinci kart"); 09-08'de eklenip birkaç turda
          inceltilmişti. Katman da onu konumlandırmak için var olan `relative`
          sarmalayıcı da kaldırıldı, genişlik sınıfları hapın kendisine geri
          döndü. Geri istersen: hapı `relative` bir kaba al, kabın içine
          `absolute inset-x-[-2px] top-0 bottom-[-4px] rounded-[24px]` bir div
          koy ve hapa `w-full` ver. */}
      {/* ⚠️ SARMALAYICI KAP: hapın genişliğini ve yanlardaki boşluğu bu veriyor.
          Dar ekranda `--gutter` kadar iki yandan içeri giriyor, `md` ve üstünde
          içeriği kadar (`w-fit`) daralıyor. Kaldırırsan hap yeniden ekranın
          tamamını kaplar. */}
      <div className="mx-auto w-[calc(100%-var(--gutter)*2)] md:w-fit">
      <motion.div
        /* ⚠️⚠️ RENGİ BELİRLEYEN YER BURASI, `className` DEĞİL. Framer Motion
           `animate.backgroundColor`u SATIR İÇİ stile yazıyor ve satır içi stil
           Tailwind sınıfını her zaman ezer. İlk denemede yalnız sınıf beyaza
           çevrilmişti; çubuk koyu kaldı, üstelik mürekkep koyuya döndüğü için
           marka yazısı kayboldu (tarayıcıda görüldü). Renk değiştirirken İKİSİ
           birden değişmeli. */
        /* ⚠️⚠️ HALE (2026-09-07 kullanıcı isteği, referans görsel verdi: koyu
           zeminde beyaz hapın arkasında soğuk tonlu yumuşak ışık).
           İki katman birden, çünkü tek gölge iki işi birden yapamıyor:
             1) SOĞUK HALE — hapı koyu sayfadan ayıran ve "ışık almış" gösteren
                dış parıltı. Kaydırınca güçleniyor: çubuk içeriğin üstüne
                bindiğinde ayrışması daha çok gerekiyor.
             2) KOYU OTURTMA — kısa ve sıkı; parıltı tek başına hapı zeminden
                KOPARIYOR, altına düşen koyu gölge onu sayfaya bağlıyor.
           ⚠️ TON SOĞUK AMA DOYGUN DEĞİL. Sayfanın aksanı sıcak (#e8794a) ve
              tek sıcak nokta olması bilerek korunuyor; doygun bir mavi ikinci
              bir aksan kurardı. Buradaki mavi neredeyse gri, yalnız beyazın
              soğuk tarafını gösteriyor.
           ⚠️ `box-shadow` sınıfla değil ANIMASYONLA veriliyor: arka plan zaten
              `animate` üzerinden geliyor ve ikisi ayrı yerden yönetilseydi
              kaydırma durumunda biri güncellenip diğeri kalırdı. */
        animate={{
          backgroundColor: lifted
            ? "rgba(247,247,245,0.84)"
            : "rgba(247,247,245,0.76)",
          /* ⚠️⚠️ `box-shadow` HİÇ YOK, bilerek (kullanıcı: "ışığı kaldır sadece
             o ikinci katmanı uzat"). Önce bulanık bir hale denendi ve üç turda
             büyütüldü; yanlış yoldu, çünkü referanstaki şey dağılan bir ışık
             değil KENDİ KENARI OLAN ikinci bir yüzey. Sonra kısa bir koyu
             gölge bırakılmıştı, o da kaldırıldı: derinliği artık yalnız
             aşağıdaki katman veriyor ve iki mekanizma birbirini kirletmiyor.
             ⚠️ Gölge geri eklemek istersen önce şunu sor: katman zaten
                ayrışmayı sağlıyor mu? Sağlıyorsa gölge yalnız gürültü. */
        }}
        transition={ease}
        /* ⚠️⚠️ BEYAZ ÇUBUK (2026-09-07 kullanıcı kararı: "navbar beyaz").
           Sayfa koyu tek temada; çubuk beyaza dönünce ÜSTÜNDEKİ HER ŞEYİN
           mürekkebi de dönmek zorunda, yoksa beyaz üstünde beyaz metin kalır.
           Aynı turda dönenler: marka yazısı, menü bağlantıları, "Giriş yap",
           hamburger ve CTA düğmesi. Kenar da beyazda görünen bir tona
           çevrildi (`border-line-2` %8 BEYAZ saydamdı, beyaz zeminde
           kayboluyordu).
           ⚠️ MOBİL ÇEKMECE KOYU KALDI, bilerek: o tam ekran bir yüzey
              (`bg-bg`), çubuğun devamı değil. İçindeki marka yazısı ve
              düğmeler bu yüzden `text-t1` kalıyor.
           ⚠️ Saydamlık korundu (`/92` + blur): çubuk kaydıkça altındaki koyu
              içerik hafifçe okunuyor ve bar sayfadan kopmuyor.
           ⚠️⚠️ ODAK HALKASI BU ÇUBUKTA KOYU (2026-09-13). Sınıf dizesinin
              sonundaki keyfi özellik sınıfı `--odak-rengi` değişkenini gövde
              koyusuna (`--color-bg`) çeviriyor; globals.css'teki genel
              `:focus-visible` kuralı rengini bu değişkenden okuyor. Sebep hesap
              (WCAG formülü; çubuğun efektif zemini koyu sayfa üstünde %76'da
              #c2c2c1, %84'te #d4d4d3, krem bölüm üstünde #f6f6f2): terrakota
              halka 1,62 ile 2,67:1, mavi 2,64 ile 4,35:1, ikisi de odak
              göstergesi için gereken 3:1'in altına düşüyor; koyu (#1b1b1e)
              9,64 ile 15,86:1.
              ⚠️ Değişken yalnız bu kabın torunlarına iniyor. Mobil çekmece
                 bu kabın DIŞINDA ve koyu, orada varsayılan halka kalıyor.
              ⚠️ `Button` kendi mavi halka sınıfını taşıdığı için değişkeni
                 görmez; çubuktaki iki düğme `focus-visible:!outline-bg` ile
                 ayrıca koyulaştırıldı.
              ⚠️⚠️ BU YORUMA SINIFIN KÖŞELİ PARANTEZLİ YAZIMINI KOPYALAMA, örnek
                 değerle bile. Tailwind yorumları da aday sınıf diye tarıyor.
                 Bu notun ilk hâli o yazımı üç noktalı bir değerle örnek
                 vermişti ve derlenen CSS'e hiçbir öğenin taşımadığı, değeri
                 geçersiz bir kural girmişti (2026-09-13, yerel sunucunun CSS
                 çıktısında görüldü). Zararsızdı ama çöptü; sınıfın tam adını
                 yalnız aşağıdaki `className` dizesi taşısın. */
        className="w-full rounded-[22px] border border-black/10 bg-[#f7f7f5]/76 backdrop-blur-2xl [--odak-rengi:var(--color-bg)]"
      >
        {/* ⚠️ İNCE ÇUBUK (2026-09-12 kullanıcı: "incelt burayı apple gibi navbar
            olsun"). Hap 52px'ten 40px'e indi. Apple'ın çubuğu ~44px ve 12px
            metin; burada metin 13px kaldı çünkü Türkçe etiketler daha uzun ve
            12px'te "Başarı hikayeleri" okunaksızlaşıyor.
            ⚠️ ÜÇÜ BİRLİKTE İNCELDİ, birini geri büyütürsen hap yine şişer:
               kabın dikey dolgusu, bağlantıların dikey dolgusu, CTA'nın boyu. */}
        <div className="flex items-center gap-3.5 py-[5px] pr-[max(12px,calc(var(--gutter)-8px))] pl-[var(--gutter)]">
          {/* Kelime markası METİN — SVG'nin içindeki koyu yazı gecede kayboluyordu.
            ⚠️⚠️ ROZET BU ÇUBUKTA TERS (2026-09-07). Ay rozeti KREM DAİRE + koyu
               kurt ve koyu zemin için çizilmişti; çubuk beyaza dönünce krem
               daire beyazın içinde eriyip kayboldu (kullanıcı ekran görüntüsü).
               Bu yüzden yalnız NAV'da koyu daire + krem kurt kullanılıyor:
               beyazda okunuyor ve aynı çubuktaki koyu CTA hapıyla aynı dili
               konuşuyor. (2026-09-13 notu: masaüstü CTA artık mavi; koyu hap
               yalnız mobildeki "Giriş yap"ta kaldı.)
            ⚠️ AY ROZETİ SİLİNMEDİ. Koyu yüzeylerde (mobil çekmece, LivePanel,
               ScanChat, JSON-LD `logo`) aynen duruyor; orada doğru olan o.
            ⚠️ YENİ DOSYA ADI, aynı yola YAZMA: `_next/image` önbelleği aynı
               yolu geçersiz kılmıyor ve eski görsel servis edilmeye devam
               ederdi (bu depoda ölçülmüş bir tuzak). */}
          <a
            href="/"
            onClick={basaDon}
            className="flex items-center gap-2 rounded-md"
            aria-label="Okami ana sayfa"
          >
            <Image
              src="/img/logo-okami-mark-koyu.svg"
              alt=""
              width={134}
              height={134}
              priority
              className="size-[26px]"
            />
            {/* Marka kelimesi Outfit + bold (08-15 kullanıcı kararı).
                Gerekçe ve maliyet notu layout.tsx içindeki Outfit kaydında. */}
            <span className="font-marka text-[13.5px] font-bold tracking-[-0.025em] text-bg">
              Okami
            </span>
          </a>

          <nav
            className="ml-2 hidden items-center gap-1 lg:flex"
            aria-label="Ana menü"
          >
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="rounded-lg px-[10px] py-1.5 text-[13px] leading-[1.35] text-bg/80 transition-colors duration-200 hover:bg-black/[0.06] hover:text-bg"
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {/* ——— MOBİLDE FİYAT YOLU ———
                ⚠️⚠️ NEDEN VAR: `md` altında tam menü gizli ve "Fiyatlandırma"
                   yalnız hamburger panelinin İÇİNDE kalıyordu. Dışarıdan bir
                   ilk-ziyaret testi bunu yakaladı ("paket fiyatları sistemi
                   olduğunu anlamaz her siteye giren") ve ölçüm doğruladı:
                   390px'te üst çubukta marka + CTA + hamburgerden başka bir
                   şey yoktu, fiyat bölümü ise 16. ekranda başlıyor.
                   Masaüstünde bu sorun YOK — orada `LINKS` sürekli görünür.

                ⚠️⚠️ 360px ALTINDA BİLEREK GİZLİ. Ölçüldü: 320px'te çubuğun iç
                   genişliği 250px ve marka + CTA + hamburger onu zaten
                   dolduruyor; bu bağlantıyı oraya sokmak taşırıyordu. Alt
                   sınırı düşürmeden önce 320px'i ÖLÇ.

                ⚠️ Etiket "Fiyatlar", navdaki "Fiyatlandırma" değil — dar
                   çubukta 4 karakter fark yer kazandırıyor. Hedef aynı.

                ⚠️ Çapa `/#fiyat`: alt sayfalarda da yaşasın diye mutlak
                   (aynı kural `LINKS` başındaki notta).

                ⚠️ DOKUNMA ALANI 44px, GÖRÜNEN BOYUT AYNI (2026-09-13). Ölçüldü
                   (390px): bağlantı 58,6x29,5px idi. Yükseklik verilseydi
                   ince bar kalınlaşırdı; `Button` `sm` ölçüsündeki görünmez
                   `::after` kalıbı kullanıldı, alan dikeyde 44px. */}
            <a
              href="/#fiyat"
              className="relative hidden rounded-lg px-2 py-1.5 text-[13px] leading-[1.35] text-bg/80 transition-colors duration-200 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] hover:bg-black/[0.06] hover:text-bg min-[360px]:inline-flex lg:hidden"
            >
              Fiyatlar
            </a>
            <a
              href="/login"
              className="hidden rounded-lg px-[10px] py-1.5 text-[13px] leading-[1.35] text-bg/80 transition-colors duration-200 hover:text-bg lg:inline-flex"
            >
              Giriş yap
            </a>
            {/* ⚠️ HEDEF ÜÇ KEZ DEĞİŞTİ, TARİHÇEYİ OKU:
                1) `#iletisim` + "Görüşme al" — buton satış formuna gidiyordu.
                2) `#scan-url` + "Ücretsiz dene" — etiket ücretsiz self-servis
                   vaat ettiği için hedef hero'daki tarama alanına alındı;
                   iletişim formu açmak yanlıştı.
                3) `/register` + "Hesap oluştur" (kullanıcı önce
                   "ücretsiz dene hesap açmaya gitsin", sonra "hesap oluştur
                   olarak değiştir yazıyı" dedi). Hesap açma akışı ücretsiz
                   kademenin GERÇEK yolu (FREE planı katalogda var,
                   `/register` çalışıyor); etiket artık ne yaptığını
                   söylüyor, hedefle tam örtüşüyor.
                4) `/register` + "Ücretsiz başla" (BUGÜN, 2026-09-08 kullanıcı
                   kararı). Hedef aynı; değişen çerçeveleme: "hesap oluştur"
                   bir FORM işi anlatıyordu, "ücretsiz başla" ne kazanıldığını
                   söylüyor. Hero'daki mavi hap ve mobil çubuk da aynı turda
                   eşitlendi.
              ⚠️ Hero'daki tarama alanı (`#scan-url`) artık nav'dan
                 çağrılmıyor; oraya tek giriş hero'nun kendi formu. Kaldırmadan
                 önce bunu düşün.
              ⚠️ Aşağıdaki mobil menü kopyası da AYNI olmak zorunda; birini
                 değiştirirsen diğerine bak.
              ⚠️ NAV ARTIK AYRIŞIYOR — bilinçli, ama farkında ol: nav
                 "Ücretsiz başla", footer ve fiyat kartı hâlâ "Ücretsiz dene".
                 ÜÇÜ DE AYNI YERE (`/register`) gidiyor, yani hedef tutarlı;
                 ayrışan yalnız çerçeveleme (eylem vs teklif). Bir ara üçü de
                 "Ücretsiz dene" idi ve o zaman kural "birini değiştirirsen
                 üçünü birden değiştir" idi; bugün kullanıcı nav'ı ayırmayı
                 istedi. Diğer ikisini de eylem diline çevirmek istersen
                 Footer.tsx ve Pricing.tsx'e bak.
              ⚠️ Pricing'deki ÜCRETLİ CTA'lar ayrı iş: "Hemen başla" ve
                 paket seçili kayda gidiyor (`/register?paket=...`,
                 lib/paketler.ts), Ajans kartı "Teklif al" ile `#iletisim`e.
                 Onları bununla eşitleme. (2026-09-13 düzeltmesi: burada
                 hepsinin `#iletisim`e gittiği yazıyordu, kod öyle değildi.) */}
            {/* ⚠️⚠️ BURADA `hidden sm:inline-flex` VARDI VE HİÇ ÇALIŞMIYORDU —
                ÖLÇÜLDÜ: 390px'te buton 135px genişlikte, yani görünür. Sebep
                `Button.tsx`teki `base` dizisinin `inline-flex` ile başlaması:
                Tailwind iki display yardımcısını da üretiyor ve kazananı
                class attribute'undaki SIRA değil, çıktı CSS'indeki sıra
                belirliyor — orada `inline-flex` sonra geliyor. Yani bir
                `Button`a öneksiz `hidden` vermek onu GİZLEMEZ.
                ⚠️ Önekli varyantlar (`lg:hidden`) bundan etkilenmiyor, onlar
                   cascade'de sonra geldiği için çalışıyor — hamburger bunu
                   doğruluyor. Gizlemek gerçekten gerekiyorsa saracak bir kap
                   kullan.
                Ölü sınıflar kaldırıldı; görünüm birebir aynı kaldı. */}
            {/* ⚠️⚠️ ETİKET DAR EKRANDA KISALIYOR — KULLANICI KARARI (08-09).
                640px altında "Başla", üstünde "Hesap oluştur". Sebep yer:
                dar çubukta "Fiyatlar" bağlantısına yer açmak gerekiyordu ve
                ölçüm 390px'te yalnız 21px boş alan gösterdi. Yan fayda:
                320px'te "Hesap oluştur" İKİ SATIRA kırılıp hapı şişiriyordu,
                o da düzeldi.
                ⚠️ İki span, tek buton: `hidden`/`sm:inline` düz span'de
                   çalışıyor çünkü span'in başka display yardımcısı yok —
                   yukarıdaki `Button` tuzağı burada geçerli DEĞİL.
                ⚠️ HAMBURGER PANELİNDEKİ KOPYA TAM ETİKETİ KORUYOR ("Hesap
                   oluştur"): orada satır tam genişlikte, yer sorunu yok ve
                   menüyü açan kullanıcı bağlamı okumaya hazır. İkisinin
                   AYRIŞMASI bilinçli; panelde kısaltma. */}
            {/* ⚠️⚠️ MOBİLDE ARTIK "GİRİŞ YAP" (kullanıcı kararı 08-12). Eskiden
                tek düğme vardı ve iki etiket taşıyordu ("Başla" / "Hesap
                oluştur"), ikisi de `/register`e gidiyordu.
                ⚠️ HEDEF DE DEĞİŞTİ (`/login`), etiketle birlikte. Bu dosyanın
                   kuralı yukarıda yazılı: etiket ne diyorsa oraya gitmeli.
                   "Giriş yap" yazıp kayıt sayfasına götürmek o kuralı bozardı.
                ⚠️ MOBİLDE KAYIT YOLU ÜST ÇUBUKTAN KALKTI. Yeni ziyaretçi için
                   tek yol artık hamburger panelindeki "Ücretsiz başla"; yani
                   kayıt bir dokunuş geride. Bilinçli bir dönüşüm kararı, geri
                   almak istersen mobil düğmeyi `/register` + "Başla"ya çevir.
                ⚠️ MASAÜSTÜ DEĞİŞMEDİ: orada zaten ayrı bir "Giriş yap" metin
                   bağlantısı var (yukarıda), düğme "Ücretsiz başla" kalıyor.
                   İkisini birleştirirsen masaüstünde iki tane "Giriş yap"
                   yan yana düşer.
                ⚠️⚠️ SARMALAYICI KAP ŞART, `Button`a doğrudan `hidden` VERME:
                   sebebi hemen yukarıdaki notta — `Button.tsx`in `base` dizisi
                   `inline-flex` ile başlıyor ve öneksiz `hidden` cascade'de
                   yeniliyor. Görünürlük bu yüzden kaplarda. */}
            <span className="inline-flex sm:hidden">
              {/* ⚠️⚠️ KOYU HAP, MAVİ DEĞİL, BİLEREK (2026-09-13). `Button`ın
                  birincil varyantı artık mavi ("tek ana düğme rengi") ve mavi
                  sayfanın ana eylemine, yani "Ücretsiz başla"ya ayrıldı. "Giriş
                  yap" mevcut kullanıcının hesap eylemi; mavi olsa mobil çubukta
                  ana eylemle aynı ağırlıkta okunurdu. Koyu hap açık barda
                  belirgin: hesapla 9,64:1 (bar %76, koyu sayfanın üstünde).
                  ⚠️ İLK GEREKÇE BAŞKAYDI: birincil varyant o gün BEYAZDI ve
                     beyaza dönen çubukta beyaz üstünde beyaz kalıyordu (iPhone
                     17 simülatöründe görüldü). `!` ezmeleri hâlâ şart: `Button`
                     sınıfları düz birleştiriyor, `twMerge` yok.
                  ⚠️ Masaüstündeki ölçü ezmeleri (`!px-4` vb.) burada YOK: dar
                     çubukta "Fiyatlar" ve hamburger ile yan yana duruyor,
                     fazladan genişlik taşırıyor. */}
              <Button
                href="/login"
                arrow
                size="sm"
                className="!bg-bg !bg-none !text-t1 !shadow-none hover:!bg-elev focus-visible:!outline-bg"
              >
                Giriş yap
              </Button>
            </span>
            <span className="hidden sm:inline-flex">
              {/* ⚠️⚠️ MAVİ HAP, 2026-09-13'TEN BERİ (kullanıcının onayladığı plan:
                  "tek ana düğme rengi"). Bu düğme sayfanın ana eylemi ve artık
                  Hero'daki ana düğmeyle aynı rengi taşıyor. `Button`ın varsayılan
                  birincil varyantı mavi olduğu için RENK EZMESİ KALKTI; yalnız
                  ölçü ezmesi duruyor.
                  ⚠️ KONTRAST (hesap): beyaz etiket mavide 4,70:1, AA geçiyor.
                     Hapın kendisi açık bara karşı zayıf ayrışıyor: %76 bar koyu
                     sayfanın üstünde ~#c2c2c1 eder ve mavi ona karşı 2,64:1
                     (kaydırınca %84 bar, 3,17:1); eski koyu hap 9,64:1 idi.
                     Düğmeyi tanıtan beyaz etiket olduğu için karar uygulandı.
                     Barın rengine dokunmadan önce yukarıdaki "KOYU DENENDİ,
                     GERİ ALINDI" notunu oku.
                  ⚠️ GERİ ALMAK İÇİN (koyu hap): sınıfın başına
                     `!bg-bg !bg-none !text-t1 !shadow-none hover:!bg-elev`
                     ekle. O günkü gerekçe: birincil varyant BEYAZDI ve beyaz
                     çubukta görünmüyordu.
                  ⚠️ Mobil "Giriş yap" koyu kaldı, gerekçesi hemen yukarıda.
                  ⚠️ ODAK HALKASI KOYU (`focus-visible:!outline-bg`, 2026-09-13):
                     `Button`ın mavi halkası bu açık çubukta 2,64:1 kalıyordu;
                     hesap ve gerekçe çubuğun kabındaki notta. `!` şart: iki
                     renk yardımcısı aynı öğede yarışıyor ve `twMerge` yok. */}
              <Button
                href="/register"
                arrow
                size="sm"
                /* ⚠️ ÖLÇÜ `size` DEĞİŞTİRİLEREK DEĞİL, SINIF EZMESİYLE. `size="md"`
                   `min-h-11` getiriyor ve çubuğun kendi yüksekliğini bir anda
                   sıçratıyordu; burada yalnız dolgu ve punto eziliyor, hap
                   oranı korunuyor.
                   · 2026-09-08 "navbardaki butonu biraz büyüt": dolgu 20/9px,
                     punto 14px.
                   · 2026-09-12 "incelt burayı apple gibi navbar olsun": dolgu
                     16/6px, punto 13px (bugünkü değerler).
                   Ölçü nöbetçisi: test/landing-nav-cta-olcusu.test.js.
                   ⚠️ `size="sm"`in görünmez 44px dokunma hedefi (`after:`)
                      KORUNUYOR: `size` değişmediği için o kural yerinde. */
                className="!px-4 !py-[6px] !text-[0.8125rem] focus-visible:!outline-bg"
              >
                Ücretsiz başla
              </Button>
            </span>

            {/* ⚠️ İKON ARTIK HEP `Menu`: panel açıkken bu düğme zaten tam ekran
                panelin ALTINDA kalıyor (panel `z-[60]`, başlık `z-50`), yani
                "kapat" ikonunu kimse görmüyordu. Kapatma panelin kendi × 'i.
                ⚠️ DOKUNMA ALANI 44x44, GÖRÜNEN 36x36 (2026-09-13). `size-11`
                   barı 8px kalınlaştırırdı (2026-09-12 ince bar kararı);
                   onun yerine görünmez `::after` büyüyor.
                   ⚠️⚠️ İNSET 5px, 4px DEĞİL: mutlak konumlu `::after` kenarlık
                      kutusundan değil DOLGU kutusundan hesaplanıyor ve
                      düğmede 1px kenarlık var: 36 - 2 = 34, her yöne 5px ile
                      44. İlk yazımda `-inset-1` (4px) vardı ve alan 42x42
                      ölçüldü (2026-09-13 denetimi); not da test de yanlış
                      ölçüyü "44" diye kaydetmişti. Kenarlık kalınlığı
                      değişirse inset'i yeniden hesapla.
                   Alan kenarlık kutusunun 4px dışına taşıyor; solda "Giriş
                   yap" ile 8px, sağda bar payı en az 12px var, komşu hedefe
                   binmiyor. */}
            <motion.button
              ref={hamburgerRef}
              type="button"
              whileTap={reduce ? undefined : { scale: 0.94 }}
              transition={snap}
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="mobil-menu"
              aria-label="Menüyü aç"
              className="relative grid size-9 cursor-pointer place-items-center rounded-lg border border-black/12 text-bg after:absolute after:-inset-[5px] after:content-[''] lg:hidden"
            >
              <Menu />
            </motion.button>
          </div>
        </div>
      </motion.div>
      </div>

      {/* ——— MOBİL MENÜ: TAM EKRAN ———
          ⚠️⚠️ ESKİDEN NAVBAR ALTINDA AÇILAN KÜÇÜK HAPTI (08-09'da değişti,
             kullanıcı isteği + Retool referansı). Hapın sorunu şuydu: menü
             sayfanın üstüne düşen 250px'lik bir kutuydu, arkasındaki içerik
             okunmaya devam ediyordu ve bağlantılar küçük kalıyordu. Tam ekran
             panel bağlamı tamamen değiştiriyor — "menüdeyim" hissi net.
          ⚠️ GERİ DÖNME. Küçük hap düzenine dönersen aşağıdaki dört şeyi de
             kaybedersin: kaydırma kilidi, Escape, odak tuzağı, odağın
             hamburger'a geri dönmesi.

          ⚠️ `z-[60]`: yapışkan başlık `z-50`. Panel onun ÜSTÜNDE olmalı,
             yoksa kapatma düğmesi çubuğun altında kalıyor.
          ⚠️ `h-[100dvh]`, `100vh` DEĞİL: mobil tarayıcılarda adres çubuğu
             gizlenip açıldıkça `vh` sabit kalıyor ve alttaki CTA şeridi
             ekranın dışına taşıyor. `dvh` görünür alanı takip ediyor.
          ⚠️ Bağlantılar `LINKS`ten geliyor — üst çubukla tek kaynak. */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="mobil-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menü"
            ref={panelRef}
            /* ⚠️ `tabIndex={-1}` ŞART: yukarıdaki effect `panelRef.current?.focus()`
               çağırıyor ama odaklanamayan bir `div`de `focus()` SESSİZCE hiçbir şey
               yapmaz — odak hamburger düğmesinde kalır ve ekran okuyucu "Menü"
               diyaloğunu duyurmaz. Aşağıdaki odak tuzağı da `document.activeElement`
               panelin dışındayken ilk Tab'ı yanlış yerden başlatır. Kaldırma. */
            tabIndex={-1}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={ease}
            className="fixed inset-0 z-[60] flex h-[100dvh] flex-col bg-bg lg:hidden"
          >
            {/* Üst şerit: marka solda, kapat sağda — üst çubuğun aynası. */}
            <div className="flex items-center justify-between px-[var(--gutter)] pt-4">
              <span className="flex items-center gap-2">
                <Image
                  src="/img/logo-okami-mark-moon.svg"
                  alt=""
                  width={134}
                  height={134}
                  className="size-[26px]"
                />
                {/* Marka kelimesi Outfit + bold (08-15 kullanıcı kararı).
                    Gerekçe ve maliyet notu layout.tsx içindeki Outfit kaydında. */}
                <span className="font-marka text-[13.5px] font-bold tracking-[-0.025em] text-t1">
                  Okami
                </span>
              </span>
              <motion.button
                type="button"
                whileTap={reduce ? undefined : { scale: 0.94 }}
                transition={snap}
                onClick={() => setOpen(false)}
                aria-label="Menüyü kapat"
                className="grid size-11 cursor-pointer place-items-center rounded-xl border border-line text-t1"
              >
                <Close />
              </motion.button>
            </div>

            {/* ⚠️ `overflow-y-auto` + `min-h-0`: kısa ekranda (yatay çevrilmiş
                telefon) bağlantılar CTA şeridinin altına kaçmasın, kendi
                içinde kaysın. `min-h-0` olmadan flex çocuğu küçülmüyor. */}
            <nav
              aria-label="Mobil menü"
              className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-[var(--gutter)] pt-8 pb-6"
            >
              {[...LINKS, { label: "Giriş yap", href: "/login" }].map((l, i) => (
                <motion.a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduce ? undefined : { ...ease, delay: 0.04 + i * 0.045 }}
                  className="text-h3 font-head flex min-h-14 items-center tracking-[-0.02em] text-t1"
                >
                  {l.label}
                </motion.a>
              ))}
            </nav>

            {/* ——— ALT CTA ŞERİDİ ———
                ⚠️ Panelin DİBİNE sabit: Retool referansındaki gibi, birincil
                   eylem başparmağın durduğu yerde.
                ⚠️ `pb-[max(...)]`: çentikli telefonlarda ana sayfa çubuğu
                   butonun üstüne biniyordu; `safe-area-inset-bottom` payı
                   olmadan buton fiilen tıklanamıyor.
                ⚠️ Etiket "Ücretsiz başla", masaüstü çubuktakiyle AYNI. (2026-09-13
                   düzeltmesi: burada "Hesap oluştur" yazıyordu; etiket
                   değişmiş, not geride kalmıştı.) Satır tam genişlikte,
                   kısaltma gerekmiyor.
                ⚠️ RENK: varsayılan birincil, yani 2026-09-13'ten beri MAVİ hap
                   ("tek ana düğme rengi"). Çekmece koyu (`bg-bg`), beyaz
                   etiket mavide 4,70:1. */}
            <div className="border-line-2 border-t px-[var(--gutter)] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button
                href="/register"
                arrow
                className="w-full"
                onClick={() => setOpen(false)}
              >
                Ücretsiz başla
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
