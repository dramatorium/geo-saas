/* ——— VAKA VERİSİ ———
   ⚠️⚠️ BURAYA YALNIZCA DOĞRULANMIŞ SAYI GİRER. Her metriğin `kaynak` alanı
      ZORUNLU: hangi araçtan, hangi tarih aralığından geldiği yazılmadan sayı
      yayımlanmaz. "Uydurma sonuç üretmiyoruz" diyen bir ürünün vaka
      sayfasında kaynaksız rakam, ürünün kendi iddiasını yalanlar.

   ⚠️ ŞEKİL DEĞİŞTİ — ilk sürümde `oncesi`/`sonrasi` alanları vardı çünkü
      vakanın "AI alıntılanma oranı before/after" tipinde olacağı varsayılmıştı.
      Gerçek ilk vaka SIFIRDAN KURULUM: öncesi diye bir ölçüm yok, işletmenin
      dijitalde hiç varlığı yoktu. Yapı içeriğe uyduruldu.
      ⚠️ İkinci vaka before/after tipindeyse `oncesi` alanını GERİ EKLE ama
         `kaynak` zorunluluğunu bozma — ve iki ölçüm AYNI motor setiyle
         alınmış olmalı (17 Haziran dersi: motor seti değişince "düşüş"
         sahte çıkıyor).

   ⚠️ KANIT GÖRSELLERİ EKLENDİ (`landing/public/img/vaka/`, altı adet).
      Kural: sayı tek başına iddia, ekran görüntüsüyle birlikte kanıt — yeni
      vaka eklerken metrik yazıp kanıt görselini atlama. */

export type Metrik = {
  deger: string;
  etiket: string;
  /** Hangi araç + hangi aralık. Boş bırakılamaz. */
  kaynak: string;
};

export type Kanit = { src: string; alt: string; aciklama: string };

export type Vaka = {
  dilim: string;
  musteri: string;
  sektor: string;
  /** "Şubat 2026 — devam ediyor" gibi. */
  donem: string;
  baslik: string;
  /** Sayfada GÖRÜNEN giriş paragrafı ve liste kartı özeti. Uzunluk serbest. */
  ozet: string;
  /* ——— YALNIZ META ALANLARI ———
     ⚠️⚠️ `ozet` ÜÇ YERDE KULLANILIYOR: meta açıklaması, vaka sayfasının
        görünen girişi ve liste kartı. Meta için kısaltmak GÖRÜNEN metni de
        kısaltıyordu — o yüzden ayrı alanlar açıldı. Aşağıdakiler ziyaretçiye
        hiç görünmüyor, yalnız arama sonucunda ve sekme başlığında çıkıyor.
     ⚠️ `metaOzet` 160, `musteriKisa`+başlık toplamı 60 karakteri AŞMAMALI;
        aşarsa arama sonucunda kesiliyor. Vaka eklerken ölç. */
  /** Arama sonucu açıklaması. ≤160 krk. */
  metaOzet: string;
  /** Başlıkta geçen kısa müşteri adı (tam ticari unvan başlığı taşırıyor). */
  musteriKisa: string;
  site: string;
  /** Müşteri logosu — güven şeridiyle AYNI dosya, ayrı bir varlık üretme. */
  logo?: { src: string; en: number; boy: number };
  hizmetler: string[];
  metrikler: Metrik[];
  bolumler: { baslik: string; metin: string }[];
  kanit: Kanit[];
};

export const VAKALAR: Vaka[] = [
  {
    dilim: "lagant-yapi",
    musteri: "Lagant Boya Yapı Dekorasyon",
    musteriKisa: "Lagant Yapı",
    metaOzet:
      "Rize'de boya ve dekorasyon hizmeti veren Lagant Yapı sıfır reklam bütçesiyle yerel pazarda nasıl lider oldu? Site, Google Haritalar, SEO ve GEO çalışması.",
    sektor: "Boya & Dekorasyon",
    donem: "Şubat 2026'dan bu yana",
    baslik: "Sıfır reklam bütçesi ile bölgesel liderlik",
    ozet:
      "Rize'de boyacılık ve dekorasyon hizmeti veren Lagant Yapı için WordPress altyapılı, hızlı ve mobil uyumlu bir web sitesi ve Google Haritalar işletmesi kurduk. SEO ve yapay zekâ görünürlüğü (GEO) çalışmalarımızla dijitalde Lagant Yapı'yı hiçbir reklam bütçesi harcamadan yerel pazarda lider konuma getirdik.",
    site: "lagantyapi.com",
    /* ⚠️ Güven şeridindeki (`Proof.tsx`) dosyanın AYNISI — ikinci bir kopya
       üretme, ikisi ayrışır. Boyutlar da oradan. */
    logo: { src: "/img/logos/lagant.webp", en: 720, boy: 271 },
    hizmetler: [
      "WordPress web sitesi",
      "Google Haritalar",
      "Lokal SEO",
      "Yapay zekâ görünürlüğü (GEO)",
    ],
    metrikler: [
      { deger: "154", etiket: "Organik tıklama", kaynak: "Search Console · son 6 ay" },
      { deger: "4.350", etiket: "Arama gösterimi", kaynak: "Search Console · son 6 ay" },
      {
        deger: "118",
        etiket: "İşletme profili etkileşimi",
        kaynak: "Google İşletme Profili · Şub–Tem 2026",
      },
      { deger: "3,2", etiket: "Ortalama Google sırası", kaynak: "Search Console · tüm sorgular" },
    ],
    bolumler: [
      {
        baslik: "Başlangıç noktası: dijitalde hiç yoktular",
        metin:
          "Lagant Boya Yapı Dekorasyon, Rize'de boya, duvar kâğıdı ve tadilat hizmeti veren yeni bir işletmeydi. İşin kalitesi yerindeydi; ancak internette hiçbir varlıkları yoktu. Bir müşteri telefonunu eline alıp \"Rize boyacı\" diye aradığında işletme hiçbir sonuçta çıkmıyordu. Bu, tamamen tavsiyeye bağlı bir iş modeli demekti: telefon çalmadığı gün iş yok.",
      },
      {
        baslik: "Ne yaptık",
        metin:
          "Önce işletmeyi haritada görünür kıldık: Google Haritalar işletme kaydını açıp doğruladık; kategori, hizmet alanı, çalışma saatleri ve görselleriyle eksiksiz yapılandırdık. Ardından WordPress altyapısında, mobilde hızlı açılan ve arama motorlarının rahat okuyabildiği bir web sitesi kurduk. İçeriği insanların gerçekten arattığı ifadelere (\"Rize boyacı\", \"duvar kâğıdı ustası\", \"tadilat\") göre kurguladık; teknik SEO altyapısını, yapılandırılmış veri işaretlemesini ve yerel arama sinyallerini baştan doğru kurduk. Buna paralel olarak GEO (yapay zekâ görünürlüğü) çalışması yürüttük: içeriği ChatGPT ve Gemini gibi üretken arama motorlarının anlayıp alıntılayabileceği biçimde yapılandırdık.",
      },
      {
        baslik: "Sonuç: aranan marka oldular",
        metin:
          "Şubat 2026'da sıfırdan başlayan profil, altı ay içinde 118 işletme profili etkileşimine ulaştı. Web sitesi aynı dönemde 4.350 arama gösterimi ve 154 organik tıklama aldı; ortalama sıralama 3,2'ye yerleşti; yani işletme, hedef aramalarda çoğunlukla ilk sayfanın üst kısmında çıkıyor. En güçlü sonuç ise ana hedef kelimede geldi: \"rize boyacı\" sorgusunda 480 gösterim ve 38 tıklama. Bunlar reklam harcamasıyla değil, organik görünürlükle elde edilen rakamlar.",
      },
      {
        baslik: "Yapay zekâ da onları öneriyor",
        metin:
          "Bugün insanların bir kısmı artık Google'a değil, doğrudan yapay zekâya soruyor. GEO çalışmamızın sonucu tam da burada görünür hâle geliyor: \"Bana Rize'de boyacı önerir misin?\" sorusuna hem ChatGPT hem Google Gemini, Lagant Yapı'yı önerilen işletmeler arasında gösteriyor. Üstelik hizmet açıklaması ve iletişim bilgisiyle birlikte. Klasik SEO'nun ulaşamadığı bu yeni kanalda görünür olmak, rakiplerin çoğunun henüz farkında bile olmadığı bir avantaj.",
      },
    ],
    /* ⚠️⚠️ SIRA ANLATIYI TAKİP EDİYOR, dosya adını değil: önce klasik kanallar
       (işletme profili → arama → Search Console), sonra AI kanalları
       (ChatGPT → Gemini → üçüncü asistan). Vakanın argümanı bu sırayla
       kuruluyor — "önce Google'da bulunur oldu, sonra AI da önermeye başladı".
       Karıştırırsan anlatı dağılıyor.
       ⚠️ Açıklamalar "ekran görüntüsü" demiyor, NE KANITLADIĞINI söylüyor ve
          metindeki hangi rakama denk geldiğini gösteriyor. Görselin işi
          süslemek değil, sayıyı doğrulamak.
       ⚠️ Kaynak 2400px; `next/image` yeniden boyutlandırıyor, elle küçültme.
          Ama YENİDEN ÇEKERSEN dosya adını da değiştir: `_next/image` çıktıyı
          (src, genişlik, kalite) anahtarıyla önbelleğe alıyor, aynı yola yeni
          dosya koymak onu geçersiz kılmıyor.
       ⚠️ YAYINA ALMADAN ÖNCE BAK: Search Console görüntüsünde hesap avatarı,
          işletme profili görüntüsünün altında Google'ın "₺8.000 reklam
          kredisi" tanıtımı var — ikincisi kanıtın parçası değil, kırpılabilir.
          Görsellerdeki telefon numarası işletmenin herkese açık bilgisi. */
    kanit: [
      {
        src: "/img/vaka/lagant-01-google-isletme-profili.webp",
        alt: "Google İşletme Profili performansı: 118 etkileşim, Şubat–Temmuz 2026",
        aciklama:
          "İşletme profili Şubat 2026'da sıfırdan başladı ve altı ayda 118 etkileşime ulaştı. Sayfadaki 118 rakamının kaynağı bu ekran.",
      },
      {
        src: "/img/vaka/lagant-02-google-arama.webp",
        alt: "\"rize boyacı\" aramasında Lagant Yapı sonucu",
        aciklama:
          "\"rize boyacı\" aramasında işletme hem harita paketinin ilk sırasında hem organik sonuçlarda çıkıyor; ikisi de reklamsız.",
      },
      {
        src: "/img/vaka/lagant-03-search-console.webp",
        alt: "Search Console performansı: 154 tıklama, 4,35 B gösterim, 3,2 ortalama konum",
        aciklama:
          "Diğer üç rakamın kaynağı: son 6 ayda 154 tıklama, 4,35 B gösterim, %3,5 TO, 3,2 ortalama konum. Alttaki sorgu tablosunda \"rize boyacı\" 38 tıklama / 480 gösterim.",
      },
      {
        src: "/img/vaka/lagant-04-chatgpt.webp",
        alt: "ChatGPT yanıtında Lagant Yapı önerisi",
        aciklama:
          "\"Bana Rize'de boyacı önerir misin?\" sorusuna ChatGPT işletmeyi öneriyor: haritada ve listede.",
      },
      {
        src: "/img/vaka/lagant-05-gemini.webp",
        alt: "Google Gemini yanıtında Lagant Yapı önerisi",
        aciklama: "Gemini aynı soruda işletmeyi hizmet açıklaması ve iletişim bilgisiyle listeliyor.",
      },
      {
        src: "/img/vaka/lagant-06-ai-asistani.webp",
        alt: "Üçüncü bir AI asistanının yanıtında Lagant Yapı önerisi",
        aciklama:
          "Aynı sonuç üçüncü bir asistanda da görünüyor; tek motora bağlı bir tesadüf değil.",
      },
    ],
  },
];

export const vakaBul = (dilim: string) => VAKALAR.find((v) => v.dilim === dilim);
