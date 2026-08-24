import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { HeroSahne } from "@/components/sections/HeroSahne";
import { TrustBand, PanelSonuc } from "@/components/sections/Sonuc";
import { BolumSayaci } from "@/components/ui/BolumSayaci";
import { Odak } from "@/components/sections/Odak";
import { Buyume } from "@/components/sections/Buyume";
import { Capabilities } from "@/components/sections/Capabilities";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";
import { MobilKabuk } from "@/components/ui/MobilKabuk";

/* SIRA — denetim notu: eskisinde hero-sonuc · snc · pvw · ship arka arkaya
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
   ⚠️ `#nasil` ÇAPASI PanelSonuc'a TAŞINDI — nav, footer ve panel bölümündeki
      "Nasıl çalışır?" bağlantıları oraya gidiyor, üçü de kırılmasın diye.
   ⚠️ Process'le birlikte ÜÇ ÇALIŞMA BİÇİMİ (durum tespiti / sürekli çalışma /
      ajans-white-label) ve "rakamı görüşmede netleştiriyoruz" satırı da gitti.
      Geri istenirse Pricing'in girişine taşınması en doğrusu.

   `Competitors` ("Rakip nerede kazanıyor") KALDIRILDI — kullanıcı o slotta
   "nasıl çalışır" istedi, `Process` oraya alındı. Rakip anlatısı kaybolmadı:
   Audiences'ta madde, Pricing'de "rakip takibi" satırı, LivePanel'de canlı
   "Rakip açığı" metriği + "Rakipler" sekmesi duruyor.
   Yan fayda: Process'in kuyruğundaki "rakamı görüşmede netleştiriyoruz"
   cümlesi artık ₺2.990/₺9.990 yazan tablonun hemen üstünde durmuyor —
   hizmet işi (kapsama göre) ile SaaS paketi (liste fiyatı) birbirine
   karışmıyor. */

export default function Page() {
  return (
    <>
      <Nav />
      <main id="main">
        {/* STICKY CARD FLOW — hero yerinde sabitlenir, söz bölümü ÜSTÜNE kayar.
            Kurulum: ortak bir `relative` kap; hero `sticky top-0 z-0`, üstüne
            gelen bölüm `relative z-10` ve OPAK zeminli (bg-deep) — saydam olursa
            hero'nun üstünden okunur.
            ⚠️ Kap şart: sticky, en yakın kaydırma atasının SONUNA kadar yapışır.
               Kap olmasaydı hero sayfanın tamamı boyunca ekranda kalırdı. */}
        <div className="relative">
          <HeroSahne>
            <Hero />
            <TrustBand />
          </HeroSahne>
          {/* ⚠️ `bg-bg` ŞART, dekorasyon değil: bu sarmalayıcı hero'nun ÜSTÜNE
              kayıyor ve saydam kalırsa hero altından okunuyor (bu dosyanın
              yukarısındaki kural). Statement kendi opak zeminini taşıyordu;
              PanelSonuc taşımıyor, o yüzden zemin SARMALAYICIYA verildi —
              bileşenin kendi biçimine dokunulmadı. Ölçüldü: saydamken
              `rgba(0,0,0,0)` çıkıyordu. */}
          <div className="relative z-10 bg-bg">
            <PanelSonuc />
          </div>
        </div>

        {/* ⚠️ BİNDİRME ZİNCİRİ — sıra ve z bilerek: panel turu (z yok) → Odak (z-20).
            Odak, panel turunun ÇIKIŞ ekranına -mt-[100svh] ile oturuyor.
            z-20 ŞART: CSS boyama sırasında konumlandırılmış+z:auto öğeler,
            konumlandırılmış+z>0 öğelerden ÖNCE boyanıyor; DOM sırası bunu
            yenmiyor. z verilmezse Odak alttaki sahnenin ALTINDA kalır.
            ⚠️ Arada bir zamanlar `Stats` (sayılar bandı) vardı, KULLANICI
               KALDIRTTI. Dört iddiası da sayfada duruyor — 8 motor
               (LivePanel · panel turu · Odak), ~2 dakika (Hero ·
               SSS), 3 kurulum yolu (SSS), keşif dosyaları (Capabilities ·
               Pricing) — ve motor logoları Odak'ın metin altı şeridinde.
               Geri getirmeyi düşünürsen önce bu tekrarları kontrol et. */}
        <Odak />
        {/* ⚠️ `Audiences` KALDIRILDI, YERİNE `Buyume` GELDİ. İkisi AYNI üç
            kitleyi anlatıyordu (Marka ve büyüme ekipleri · SEO ve içerik
            ajansları · Kurucular ve KOBİ'ler) ve `id="kimler"` çapası ikisinde
            birden olurdu — geçersiz HTML, nav bağlantısı kırılır.
            Audiences.tsx dosyası SİLİNMEDİ, yalnız sayfadan çıkarıldı; geri
            istenirse importu ve satırı geri koymak yeterli. */}
        <Buyume />
        {/* ⚠️ `ScanChat` ("Rakipler ölçer. Biz düzeltip doğrularız." + Hızlı
            tarama demosu) KALDIRILDI — kullanıcı isteği. Audiences'taki desen:
            dosya SİLİNMEDİ (ScanChat.tsx duruyor), yalnız sayfadan çıkarıldı;
            geri istenirse importu ve bu satırı geri koymak yeterli. Çapası
            yoktu, hiçbir nav/footer bağlantısı kırılmadı.
            ⚠️ BUNUNLA BİRLİKTE SAYFADAN GİDEN TEK ŞEY: MOTOR BAZINDA ölçüm.
               ScanChat'teki ENGINE_HITS "8 motordan 2'sinde anılıyorsun" diye
               motor motor gösteriyordu. Kalanlar yalnız BİRLEŞİK oran veriyor
               (LivePanel "8 motor birleşik atıf oranı", Sonuc aynısı) ya da
               yalnız logo sıralıyor (Odak). Yani Odak'ın "Sekiz motor, sekiz
               ayrı cevap" satırının sayfadaki karşılığı artık YOK; notu
               Odak.tsx'te de duruyor. Motor bazında bir ölçüm geri
               gerekirse en ucuz yol ScanChat'i geri açmak. */}
        <Capabilities />
        <Pricing />
        <Faq />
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
      {/* ⚠️ `fixed` — akışın dışında, `main` sonrası konumu sadece DOM sırası.
          Bölümleri `data-bolum` ile buluyor, listesi bileşenin içinde. */}
      <BolumSayaci />
      <Footer />
      {/* ⚠️ Footer'dan SONRA: sabit konumlu, DOM sırası yalnız odak sırasını
          etkiliyor ve çubuk sayfanın sonunda gelmeli. */}
      <MobilKabuk />
    </>
  );
}
