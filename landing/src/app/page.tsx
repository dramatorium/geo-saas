import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { Anlat } from "@/components/sections/Anlat";
import { GeoAnlatim } from "@/components/sections/GeoAnlatim";
import { Buyume } from "@/components/sections/Buyume";
import { AraCagri } from "@/components/sections/AraCagri";
import { BasariHikayeleri } from "@/components/sections/BasariHikayeleri";
import { Guvence } from "@/components/sections/Guvence";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";
import { MobilKabuk } from "@/components/ui/MobilKabuk";

/* ⚠️⚠️ GÜNCEL SIRA (2026-09-13, kullanıcının onayladığı plan):
     Hero · Anlat (giriş, masa sahnesi, panel turu, bento, yöntem, süreç) · Kimler
     (`Buyume`) · AraCagri · panel sahnesi (`Capabilities`) · Guvence ·
     Fiyat · SSS · Cagri (kapanış kartı) · İletişim · Footer
   O gün üç değişiklik oldu; her birinin gerekçesi ve geri alma yolu kendi
   satırının üstündeki notta:
     1. `AraCagri` eklendi: Kimler ile panel sahnesi arasına eylem bandı
     2. `Guvence` eklendi: fiyattan hemen önce uydurmasız güven şeridi
     3. `Cagri` Anlat bloğunun sonundan SSS ile İletişim arasına taşındı
   2026-09-14: Anlat'ın içine, Bento ile Süreç arasına "Nasıl ölçüyoruz"
      bloğu (`Yontem`) girdi. Bu dosyada satırı yok; yeri `Anlat.tsx`, gerekçe
      ve düğmesiz aralık ölçümü `Yontem.tsx` başında.
   ⚠️ Aşağıdaki eski notlar kendi tarihlerindeki sırayı anlatıyor ve tarihçe
      olarak duruyor; bugünkü sıra yukarıdaki satırlar.

   SIRA, denetim notu: eskisinde hero-sonuc · snc · pvw · ship arka arkaya
   geliyordu; ziyaretçi kime hitap edildiğini öğrenmeden 3.225px ürün ekranı
   görüyordu. `Audiences` (kimler) yukarı alındı.

   `Statement` (tam ekran söz, `#dongu`) 2026-08-24'te KALDIRILDI (kullanıcı
   isteği: "şu kısma gerek yok"). Mobilde 2.125px = 2,5 ekran yer kaplıyordu
   ve bunun %69'u sabitlenmiş sahneyi sürmek için ayrılmış BOŞ KAYDIRMAYDI.
   ⚠️⚠️ DÜZ SİLME DEĞİLDİ: hero `sticky top-0` ve `HeroSahne`in çekilme
      hareketi (küçülme + süzülme + solma) tam da ÜSTÜNE BİR ŞEY BİNDİĞİ için
      var. Statement'ı kaldırıp yerine bir şey koymasaydık hero hiçbir şeyin
      altında olmadan soluyordu. Yerine `PanelSonuc` kaydırıldı: kart akışı
      korundu, hero'nun davranışı DEĞİŞMEDİ.
   ⚠️ Bileşen dosyası (`Statement.tsx`) diskte duruyor, buradan referanssız.
      Geri istenirse tek satırla döner.

   `Process` ("Nasıl çalışıyoruz") de KALDIRILDI (kullanıcı isteği). Panelin
   nasıl çalıştığını PanelSonuc'taki kamera turu zaten adım adım anlatıyor;
   ⚠️ `#nasil` ÇAPASI PanelSonuc'a TAŞINDI; nav, footer ve panel bölümündeki
      "Nasıl çalışır?" bağlantıları oraya gidiyor, üçü de kırılmasın diye.
   ⚠️ Process'le birlikte ÜÇ ÇALIŞMA BİÇİMİ (durum tespiti / sürekli çalışma /
      ajans-white-label) ve "rakamı görüşmede netleştiriyoruz" satırı da gitti.
      Geri istenirse Pricing'in girişine taşınması en doğrusu.

   `Competitors` ("Rakip nerede kazanıyor") KALDIRILDI; kullanıcı o slotta
   "nasıl çalışır" istedi, `Process` oraya alındı. Rakip anlatısı kaybolmadı:
   Audiences'ta madde, Pricing'de "rakip takibi" satırı, LivePanel'de canlı
   "Rakip açığı" metriği + "Rakipler" sekmesi duruyor.
   Yan fayda: Process'in kuyruğundaki "rakamı görüşmede netleştiriyoruz"
   cümlesi artık ₺2.990/₺9.990 yazan tablonun hemen üstünde durmuyor;
   hizmet işi (kapsama göre) ile SaaS paketi (liste fiyatı) birbirine
   karışmıyor. */

export default function Page() {
  return (
    <>
      <Nav />
      <main id="main">
        {/* STICKY CARD FLOW: hero yerinde sabitlenir, söz bölümü ÜSTÜNE kayar.
            Kurulum: ortak bir `relative` kap; hero `sticky top-0 z-0`, üstüne
            gelen bölüm `relative z-10` ve OPAK zeminli (bg-deep); saydam olursa
            hero'nun üstünden okunur.
            ⚠️ Kap şart: sticky, en yakın kaydırma atasının SONUNA kadar yapışır.
               Kap olmasaydı hero sayfanın tamamı boyunca ekranda kalırdı. */}
        {/* ⚠️⚠️ 2026-09-11, BİNDİRME KALDIRILDI (kullanıcı: "sticky şey
            olmasın yani heronun üstüne gelmesin"). Hero artık normal akışta
            kayıp gidiyor, panel turu onun ÜSTÜNE binmiyor.

            Kaldırılan üç şey birbirine bağlıydı, üçü birlikte gitti:
              1. `HeroSahne` sarmalayıcısı (`sticky top-0 z-0`); sayfadan
                 çıkarıldı, DOSYA SİLİNMEDİ (`HeroSahne.tsx` duruyor).
              2. Hero'nun ÇEKİLME hareketi (scale 1→0.86, y 0→-44, opacity
                 1→0.45). Bu hareket bindirme yüzünden vardı: üstüne bir
                 katman binen hero "gidiyor" gibi görünsün diye. Bindirme
                 yoksa gerekçesi de yok.
              3. Hero'nun dip MASKESİ. Panelin üst kenarındaki çizgiyi
                 öldürmek içindi ve koordinatını sabitlenmiş kutudan alıyordu;
                 sabitleme gidince matematiği de geçersiz.

            ⚠️ GERİ ALMAK: `<Hero />` yerine `<HeroSahne><Hero /></HeroSahne>`
               yaz, ikisini `<div className="relative">` içine al, panel turu
               sarmalayıcısına `relative z-10` ve `.panel-tur-zemin` sınıfını
               geri ver. O sınıfın gradyanı BİNDİRME İÇİNDİ; bindirmesiz
               kullanma, orada `.panel-tur-gecis` var. */}
        <Hero />
        {/* ⚠️⚠️ PANEL TURU BURADAN TAŞINDI (2026-09-13). Kullanıcı masa sahnesini
            gösterip "bu panel şeyini buranın altına getir" dedi; tur artık
            `Anlat.tsx` içinde MASA SAHNESİNİN ALTINDA (siyah kabıyla birlikte).
            Hero'nun hemen altına artık Anlat'ın siyah GİRİŞ kabı geliyor; aynı
            renk (`--color-gece`), yani hero'nun kesim çizgisi değişmedi.
            ⚠️ Geri almak: `Anlat.tsx`teki `<PanelSonuc />` kabını buraya, `<Hero />`
               ile `<Anlat />` arasına geri koy ve importu ekle. Eski kabın
               `relative z-10` sınıfı bindirme zamanından kalmaydı. */}

        {/* ⚠️⚠️ BİNDİRME ZİNCİRİ BİTTİ (2026-08-28). Odak bir zamanlar panel
            turunun ÇIKIŞ ekranına `lg:-mt-[100svh]` ile oturuyordu; o sınıf
            (ve `lg:h-[462svh]`) sabitlenmiş sahne kapanınca kaldırıldı, bugün
            bölüm normal akışta (`Odak.tsx` → `relative z-20 h-auto`).
            ⚠️ `z-20` YİNE DE ŞART: CSS boyama sırasında konumlandırılmış+z:auto
               öğeler, konumlandırılmış+z>0 öğelerden ÖNCE boyanıyor ve DOM
               sırası bunu yenmiyor. z verilmezse Odak, üstündeki sarmalayıcının
               (`relative z-10`) altında kalır.
            ⚠️ Bindirme geri gelirse `Sonuc.tsx`teki dip maskesi ve
               `bindirmeBasi` sıkıştırması da geri gelmeli; ikisi tam bu
               bindirme için yazılmıştı ve bindirme gidince turun kuyruğunda
               804px boş ekran üretiyorlardı (ölçüldü).
            ⚠️ Arada bir zamanlar `Stats` (sayılar bandı) vardı, KULLANICI
               KALDIRTTI. Dört iddiası da sayfada duruyor (8 motor:
               LivePanel · panel turu · Odak; ~2 dakika: Hero · SSS;
               3 kurulum yolu: SSS; keşif dosyaları: Capabilities ·
               Pricing) ve motor logoları Odak'ın metin altı şeridinde.
               Geri getirmeyi düşünürsen önce bu tekrarları kontrol et. */}
        {/* ⚠️ 2026-09-10: Odak'ın yerini `Anlat` aldı (bugün giriş, masa sahnesi,
            panel turu, bento, yöntem, süreç; rehber galerisi 2026-09-13'te çıkarıldı,
            dosyası parkta; çağrı kartı aynı gün bloktan çıkıp SSS'nin altına
            taşındı, notu orada). Odak.tsx SİLİNMEDİ;
            geri almak için importu ve bu satırı eski hâline çevirmek yeterli.
            ⚠️ Motor logo şeridi Anlat'ın GİRİŞ bölümüne taşındı, kaybolmadı;
            yukarıdaki tekrar notunda geçen "Odak'ın metin altı şeridi" artık
            `anlat/Giris.tsx` içinde. */}
        <Anlat />
        {/* ⚠️⚠️ GEO ANLATIMI (2026-09-19, kullanıcının SEO brief'i). Dört blok:
            geleneksel SEO'nun ötesi · GEO nedir · GEO-SEO farkı + tablo ·
            dört adımlı panel. Gerekçeler ve metinlerin kaynağı bileşende.
            ⚠️ YERİ BİLEREK BURASI: ziyaretçi ürünü (Anlat) gördükten sonra
               KATEGORİYİ öğreniyor, Kimler'e (`Buyume`) geçmeden önce. Brief'in
               sırası da bu.
            ⚠️ Bu blok, kaldırılan `Yontem` ve `Surec` bölümlerinin işini
               görüyor; ikisini geri açarsan dört adım anlatımı TEKRAR eder. */}
        <GeoAnlatim />
        {/* ⚠️ `Audiences` KALDIRILDI, YERİNE `Buyume` GELDİ. İkisi AYNI üç
            kitleyi anlatıyordu (Marka ve büyüme ekipleri · SEO ve içerik
            ajansları · Kurucular ve KOBİ'ler) ve `id="kimler"` çapası ikisinde
            birden olurdu; geçersiz HTML, nav bağlantısı kırılır.
            Audiences.tsx dosyası SİLİNMEDİ, yalnız sayfadan çıkarıldı; geri
            istenirse importu ve satırı geri koymak yeterli. */}
        <Buyume />
        {/* ⚠️⚠️ ARA ÇAĞRI BANDI (2026-09-13, kullanıcının onayladığı plan:
            uzun sahnelerin arasındaki boşluğa düğme). Masaüstünde Kimler
            (460svh) ile panel sahnesi art arda geliyor ve ikisinde de düğme
            yok; ölçüm ve metnin kaynakları `AraCagri.tsx` başında.
            ⚠️ Normal akışta, negatif marj YOK: Kimler'in kaydırma ilerlemesi
               pistin tamamını kullanıyor. Bu bant Kimler'in üstüne bindirilirse
               oradaki ilerlemeyi sıkıştırmak gerekir (`Buyume.tsx` dosya başı).
            ⚠️ Geri almak: bu satırı ve importu sil; dosya kalabilir. */}
        <AraCagri />
        {/* ⚠️ `ScanChat` ("Rakipler ölçer. Biz düzeltip doğrularız." + Hızlı
            tarama demosu) KALDIRILDI, kullanıcı isteği. Audiences'taki desen:
            dosya SİLİNMEDİ (ScanChat.tsx duruyor), yalnız sayfadan çıkarıldı;
            geri istenirse importu ve bu satırı geri koymak yeterli. Çapası
            yoktu, hiçbir nav/footer bağlantısı kırılmadı.
            ⚠️ BUNUNLA BİRLİKTE SAYFADAN GİDEN TEK ŞEY: MOTOR BAZINDA ölçüm.
               ScanChat'teki ENGINE_HITS "8 motordan 2'sinde anılıyorsun" diye
               motor motor gösteriyordu. Kalanlar yalnız BİRLEŞİK oran veriyor
               (LivePanel'in grafik altyazısı, Sonuc aynısı) ya da logo
               sıralıyor (Odak'ın şeridi, sekiz motorun sekizi de orada).
               Odak'ın "Sekiz motor, sekiz ayrı cevap" satırı 08-25 metin
               kısaltmasında ZATEN ÇIKARILDI, yani bugün sayfada doğrulanmamış
               bir motor iddiası yok. Motor bazında bir ölçüm geri gerekirse en
               ucuz yol ScanChat'i geri açmak. */}
        {/* ⚠️⚠️ 2026-09-19: `Capabilities` ("Kullanımı basit panel")
            SAYFADAN ÇIKARILDI (kullanıcı: "hem kaydırırken çok vakit harcıyor
            hem bir şey anlatmıyor"). Panelin ne yaptığını `Sonuc` içindeki
            kamera turu ve `GeoAnlatim`in dört adımı zaten anlatıyor.
            ⚠️ DOSYA SİLİNMEDİ (`Capabilities.tsx` duruyor); geri almak importu
               ve bu satırı geri koymak.
            ⚠️⚠️ ÇAPA KONTROL EDİLDİ: bölümün `id`si nav ya da footer'dan
               çağrılmıyordu (`#nasil` çapası 08-24'te `PanelSonuc`a taşınmıştı),
               yani hiçbir bağlantı kırılmadı. Yeni bir bölüm eklerken aynı
               kontrolü yap. */}
        {/* ⚠️⚠️ GÜVENCE ŞERİDİ (2026-09-13, kullanıcının onayladığı plan:
            fiyattan hemen önce uydurmasız bir güven şeridi). Dört madde, her
            birinin kaynağı `Guvence.tsx`te maddenin hemen üstünde.
            ⚠️ 2026-09-08'de kaldırılan logo bandıyla (`TrustBand`, not
               `Sonuc.tsx` başında) AYNI ŞEY DEĞİL: işletme adı ve logo yok.
            ⚠️ Fiyatın HEMEN ÖNCESİNDE kalmalı: şeridin işi, fiyat tablosuna
               gelmeden önceki soruları (ödemeden deneyebilir miyim, parayı
               kime veriyorum) cevaplamak.
            ⚠️ Geri almak: bu satırı ve importu sil. */}
        {/* ⚠️ 2026-09-19 kullanıcı isteği: başarı hikayeleri ana sayfaya.
            Yeri güven şeridi ile fiyat arasında: şerit "uydurmasız" diyor,
            hikaye onu kaynağıyla gösteriyor, fiyat hemen arkasından geliyor.
            Veri `app/basari-hikayeleri/vakalar.ts`ten okunuyor, kopya yok. */}
        <BasariHikayeleri />
        <Guvence />
        <Pricing />
        <Faq />
        {/* ⚠️⚠️ KAPANIŞ KARTI BURAYA TAŞINDI (2026-09-13, kullanıcının
            onayladığı plan: kapanış kartını SSS'nin sonrasına taşımak). Önceden
            Anlat bloğunun son çocuğuydu; gerekçe ve geri alma yolu `Anlat.tsx`
            başında.
            ⚠️⚠️ İLETİŞİM'DEN ÖNCE, ARKASINDA DEĞİL. İletişimin hemen
               arkasındaki boş div onun `lg:sticky` yapışma yolu (aşağıdaki
               not). Kart İletişim ile o div arasına girerse iletişim kart
               boyunca da yapışık kalır ve kart onun üzerinden geçer (hesap,
               tarayıcıda denenmedi).
            ⚠️ Karta sticky ya da negatif marj VERME: iletişimin yapışması ve
               footer bindirmesi tek değişkenden (`--footer-bindirme`) okunuyor.
            ⚠️ ZEMİN: SSS `bg-deep`, kartın bandı zeminsiz (gövde rengi),
               İletişim `bg-bg`. SSS ile kart arasındaki kenar, önceden SSS ile
               İletişim arasındaki kenarın aynısı; kart ile İletişim aynı renk,
               aralarında kenar yok. */}
        {/* ⚠️ 09-20 (PDF çalışması): kapanış kartı KALDIRILDI. Kullanıcının
            gerekçesi: "zaten üst kısımlarda 40 defa ücretsiz test etme konusu
            geçiyor". Kart "Yapay zekâ sizi görüyor mu?" + "Ücretsiz başla"
            diyordu; aynı çağrı hero'da, ara çağrı bandında ve fiyat
            kartlarında zaten var.
            ⚠️ DOSYA SİLİNMEDİ (`anlat/Cagri.tsx`); geri istenirse bu satır ve
               importu yeterli.
            ⚠️⚠️ `#kapanis` ÇAPASI ARTIK SAYFADA YOK. `MobilKabuk` onu
               "ekranda başka bir ana eylem var mı" kontrolünde arıyor;
               bulamayınca o dal sessizce devre dışı kalıyor, hata vermiyor.
               Kartı geri açarsan çapa da geri gelir. */}
        <Contact />
        {/* ⚠️⚠️ BU BOŞ DİV GEREKLİ, SİLME. #iletisim'in `sticky`si buna
            dayanıyor: footer onun üzerine binerken iletişim ekrana çakılı
            kalsın diye main'in İÇERİĞİ bölümün dibinden 92svh daha uzun
            olmak zorunda.
            ⚠️ ÖNCE `main`'e `padding-bottom` VERİLMİŞTİ VE HİÇ ÇALIŞMADI:
               sticky öğe üst öğenin CONTENT BOX'ı ile sınırlı, padding o
               kutuya dahil değil. Ölçüm: main pb 920px iken iletişim
               yapışmıyordu (dipte top −614px), bindirme 0px. Boşluğun
               dolgu değil GERÇEK İÇERİK olması şart.
            ⚠️ Yüksekliği footer'ın negatif marjıyla aynı değişkenden
               okuyor; footer tam bu alanın üstüne biniyor, sayfa boyu
               değişmiyor. 1024px altında değişken 0px, div hiç yer
               kaplamıyor. */}
        <div aria-hidden className="h-[var(--footer-bindirme)]" />
      </main>
      {/* ⚠️ BÖLÜM SAYACI (sol kenardaki asansör rayı) KALDIRILDI 2026-09-08,
          kullanıcı isteği. Bileşen, `data-bolum` işaretleri ve `BolumSayaci`
          dosyası tamamen silindi; ray geri istenirse yeniden yazılacak.
          ⚠️ Bölümlerin `id`leri DURUYOR: nav çapaları ve `YumusakKaydirma`
             onlara bakıyor, ray onların tek kullanıcısı değildi. */}
      <Footer />
      {/* ⚠️ Footer'dan SONRA: sabit konumlu, DOM sırası yalnız odak sırasını
          etkiliyor ve çubuk sayfanın sonunda gelmeli. */}
      <MobilKabuk />
    </>
  );
}
