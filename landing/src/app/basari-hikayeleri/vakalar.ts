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

   ⚠️ SONUÇ GÖRSELLERİ EKLENDİ (`landing/public/img/vaka/`, altı adet).
      Kural: sayı tek başına iddia, ekran görüntüsüyle birlikte sonuç — yeni
      vaka eklerken metrik yazıp sonuç görselini atlama. */

export type Metrik = {
  deger: string;
  etiket: string;
  /** Hangi araç + hangi aralık. Boş bırakılamaz. */
  kaynak: string;
};

export type Sonuc = { src: string; alt: string; aciklama: string };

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
  sonuc: Sonuc[];
};

export const VAKALAR: Vaka[] = [
  {
    dilim: "lagant-yapi",
    musteri: "Lagant Boya Yapı Dekorasyon",
    musteriKisa: "Lagant Yapı",
    /* "LİDER" İDDİASI KALDIRILDI (2026-09-14, ziyaretçi değerlendirmesinin
       4.3 bulgusu). Meta "nasıl lider oldu", başlık "bölgesel liderlik", özet
       "yerel pazarda lider konuma getirdik" diyordu. Liderlik rakiplerle
       kıyaslanmış bir ölçü ister; bu vakanın rakamlarının hepsi işletmenin
       KENDİ Google verisi (aşağıdaki `kaynak` alanları: Search Console ve
       Google İşletme Profili), rakip kıyası yok. Üç alan artık yalnız ölçülen
       şeyi söylüyor, parça parça kaynağı:
         · "6 ayda 4.350 gösterim ve 154 tıklama": `metrikler[0]` ve
           `metrikler[1]`, kaynak "Search Console · son 6 ay"
         · "reklamsız": Search Console reklam tıklamasını saymıyor, yalnız
           organik sonuç; görsel 2'nin açıklaması da harita paketi ile
           organik sonucun ikisinin de reklamsız olduğunu söylüyor
           (`sonuc[1].aciklama`); reklam bütçesi harcanmadığı bilgisi bizim
           beyanımız (`bolumler[2]` son cümle)
         · "sıfırdan": "dijitalde hiç yoktular" bölümü (`bolumler[0]`) ve
           `donem` "Şubat 2026'dan bu yana"
       UZUNLUK ÖLÇÜLDÜ (2026-09-14): `metaOzet` 140 karakter (tavan 160);
          başlık ile " · Lagant Yapı" birlikte 57 karakter (tavan 60, tip
          notu yukarıda).
       "Lider", "pazar lideri", "bir numara" gibi bir kelime GERİ GELMESİN.
          Gelecekse önce rakiplerle aynı araçla ölçülmüş bir sıra bu dosyaya
          `kaynak` alanıyla girmeli.
       Geri almak için eski değerler:
         metaOzet: "Rize'de boya ve dekorasyon hizmeti veren Lagant Yapı sıfır
           reklam bütçesiyle yerel pazarda nasıl lider oldu? Site, Google
           Haritalar, SEO ve GEO çalışması."
         baslik: "Sıfır reklam bütçesi ile bölgesel liderlik"
         ozet, ikinci cümle: "SEO ve yapay zekâ görünürlüğü (GEO)
           çalışmalarımızla dijitalde Lagant Yapı'yı hiçbir reklam bütçesi
           harcamadan yerel pazarda lider konuma getirdik." */
    metaOzet:
      "Rize'de boya ve dekorasyon işletmesi Lagant Yapı, reklamsız 6 ayda Google'da 154 tıklama aldı. Site, Google Haritalar, SEO ve GEO çalışması.",
    sektor: "Boya & Dekorasyon",
    donem: "Şubat 2026'dan bu yana",
    baslik: "Reklamsız, sıfırdan Google'da görünür olmak",
    ozet:
      "Rize'de boyacılık ve dekorasyon hizmeti veren Lagant Yapı için WordPress altyapılı, hızlı ve mobil uyumlu bir web sitesi ve Google Haritalar işletmesi kurduk. SEO ve yapay zekâ görünürlüğü (GEO) çalışmalarıyla, hiçbir reklam bütçesi harcamadan site 6 ayda Google aramalarında 4.350 gösterim ve 154 tıklama aldı.",
    site: "lagantyapi.com",
    /* ⚠️ Güven şeridindeki (`Sonuc.tsx`) dosyanın AYNISI — ikinci bir kopya
       üretme, ikisi ayrışır. Boyutlar da oradan. */
    logo: { src: "/img/logos/lagant.webp", en: 720, boy: 271 },
    hizmetler: [
      "WordPress web sitesi",
      "Google Haritalar",
      "Lokal SEO",
      "Yapay zekâ görünürlüğü (GEO)",
    ],
    /* İLK İKİ ETİKET "GOOGLE" DİYOR (2026-09-14). Liste kartı
       (`basari-hikayeleri/page.tsx:77-83`) metriklerin yalnız ilk ikisini ve
       KAYNAK SATIRI OLMADAN basıyor. "Organik tıklama" orada tek başına
       okununca rakamın bizim yapay zekâ ölçümümüz mü, Google verisi mi olduğu
       anlaşılmıyordu; etiket artık kaynağın adını kendisi taşıyor.
       `etiket` aynı zamanda React `key`i (`[dilim]/page.tsx:116`, liste
          `page.tsx:78`): iki metriğe aynı etiketi verme.
       Geri almak için: "Organik tıklama", "Arama gösterimi". */
    metrikler: [
      { deger: "154", etiket: "Google'dan organik tıklama", kaynak: "Search Console · son 6 ay" },
      { deger: "4.350", etiket: "Google arama gösterimi", kaynak: "Search Console · son 6 ay" },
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
      /* 2026-09-14: başlık "Sonuç: aranan marka oldular" idi ve gövdede
         "3,2'ye yerleşti"nin arkasında "; yani işletme, hedef aramalarda
         çoğunlukla ilk sayfanın üst kısmında çıkıyor" yan cümlesi vardı.
         İkisi de ölçüden geniş:
           · "aranan marka": markanın ADIYLA kaç kez arandığı ölçülmedi;
             elimizdeki Google'daki gösterim ve tıklama
           · 3,2 TÜM SORGULARIN ortalama konumu (`metrikler[3].kaynak`
             "Search Console · tüm sorgular"). Ortalama bir dağılımı söylemez;
             "hedef aramaların çoğu ilk sayfanın üstünde" ancak sorgu bazında
             konumla yazılabilir
         Geri almak için başlığı ve yan cümleyi yukarıdaki hâline çevir. */
      {
        baslik: "Sonuç: Google'da bulunur oldular",
        metin:
          "Şubat 2026'da sıfırdan başlayan profil, altı ay içinde 118 işletme profili etkileşimine ulaştı. Web sitesi aynı dönemde 4.350 arama gösterimi ve 154 organik tıklama aldı; ortalama sıralama 3,2'ye yerleşti. En güçlü sonuç ise ana hedef kelimede geldi: \"rize boyacı\" sorgusunda 480 gösterim ve 38 tıklama. Bunlar reklam harcamasıyla değil, organik görünürlükle elde edilen rakamlar.",
      },
      /* 2026-09-14: son cümle "Klasik SEO'nun ulaşamadığı bu yeni kanalda
         görünür olmak, rakiplerin çoğunun henüz farkında bile olmadığı bir
         avantaj." idi; rakiplerin ne bildiği ölçülmedi. Yerine gelen cümle
         ekran görüntülerinin SINIRINI söylüyor: cevap zamanla değişir, tek
         bir görüntü düzenli ölçümün yerini tutmaz.
         "AŞAĞIDAKİ", "Bu" DEĞİL: bölüm metinleri ekran görüntüsü
            destesinden ÖNCE basılıyor (`[dilim]/page.tsx:134-139` metinler,
            :150-157 deste); "Bu ekran görüntüleri" diye gösterilecek yakın
            bir görsel yok.
         "Aynı soru": ChatGPT ve Gemini görüntülerinde soru "bana rizede
            boyacı önerir misin?", üçüncü asistanda "Rize'de boyacı önerir
            misin?" (`public/img/vaka/lagant-04`, `-05`, `-06`; 2026-09-14'te
            görüntülerin kendisine bakıldı). Aynı soru, yazımı farklı.
         DENETİMDE DARALTILDI (2026-09-14): cümle "Aşağıdaki ekran görüntüleri
            tek bir sorunun belirli bir andaki cevapları" idi ve destenin
            tamamını kapsıyordu. Destenin ilk üç görüntüsü (İşletme Profili,
            Google araması, Search Console; aşağıdaki `sonuc` dizisi) bir
            sorunun cevabı değil. Cümle artık yapay zekâ görüntülerini ADIYLA
            anıyor, sıraya bağlı değil. Desteye yeni bir yapay zekâ görüntüsü
            eklenirse bu listeyi de güncelle. */
      {
        baslik: "Yapay zekâ da onları öneriyor",
        metin:
          "Bugün insanların bir kısmı artık Google'a değil, doğrudan yapay zekâya soruyor. GEO çalışmamızın sonucu tam da burada görünür hâle geliyor: \"Bana Rize'de boyacı önerir misin?\" sorusuna hem ChatGPT hem Google Gemini, Lagant Yapı'yı önerilen işletmeler arasında gösteriyor. Üstelik hizmet açıklaması ve iletişim bilgisiyle birlikte. Aşağıdaki ekran görüntülerinden ChatGPT, Gemini ve üçüncü bir asistana ait olanlar, aynı sorunun belirli bir andaki cevaplarıdır; yapay zekâ cevapları değiştiği için bunu düzenli ölçmek gerekiyor.",
      },
    ],
    /* ⚠️⚠️ SIRA ANLATIYI TAKİP EDİYOR, dosya adını değil: önce klasik kanallar
       (işletme profili → arama → Search Console), sonra AI kanalları
       (ChatGPT → Gemini → üçüncü asistan). Vakanın argümanı bu sırayla
       kuruluyor — "önce Google'da bulunur oldu, sonra AI da önermeye başladı".
       Karıştırırsan anlatı dağılıyor.
       ⚠️ Açıklamalar "ekran görüntüsü" demiyor, NE DOĞRULADIĞINI söylüyor ve
          metindeki hangi rakama denk geldiğini gösteriyor. Görselin işi
          süslemek değil, sayıyı doğrulamak.
       ⚠️ Kaynak 2400px; `next/image` yeniden boyutlandırıyor, elle küçültme.
          Ama YENİDEN ÇEKERSEN dosya adını da değiştir: `_next/image` çıktıyı
          (src, genişlik, kalite) anahtarıyla önbelleğe alıyor, aynı yola yeni
          dosya koymak onu geçersiz kılmıyor.
       ⚠️ YAYINA ALMADAN ÖNCE BAK: Search Console görüntüsünde hesap avatarı,
          işletme profili görüntüsünün altında Google'ın "₺8.000 reklam
          kredisi" tanıtımı var — ikincisi sonucun parçası değil, kırpılabilir.
          Görsellerdeki telefon numarası işletmenin herkese açık bilgisi.
       GÖRSELİN İÇİNE BASILI BAŞLIKLAR (2026-09-14'te bakıldı): 04 ve 05'te
          "AI cevabında markaya atıf" yazıyor. "Atıf" görünür metinde yasak
          kelime (sözlükte karşılığı "anılma"), ama yazı pikselde olduğu için
          `test/gorunen-dil-sade.test.js` onu göremiyor. Görseller yeniden
          üretilirse başlık da sadeleşmeli ve dosya adı değişmeli (yukarıdaki
          önbellek notu). */
    sonuc: [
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
      /* 2026-09-14: açıklama "Aynı sonuç üçüncü bir asistanda da
         görünüyor; tek motora bağlı bir tesadüf değil." idi. Üç ekran
         görüntüsü tesadüf olmadığını göstermez: her biri tek bir anın cevabı,
         tekrar yok. Yeni cümle yalnız görüntüde olanı söylüyor. "Aynı soruda"
         yazılabiliyor çünkü görüntüdeki soru ("Rize'de boyacı önerir
         misin?") ChatGPT ve Gemini'deki soruyla aynı, yazımı farklı. */
      {
        src: "/img/vaka/lagant-06-ai-asistani.webp",
        alt: "Üçüncü bir AI asistanının yanıtında Lagant Yapı önerisi",
        aciklama: "Aynı soruda üçüncü bir asistan da işletmeyi gösteriyor.",
      },
    ],
  },
];

export const vakaBul = (dilim: string) => VAKALAR.find((v) => v.dilim === dilim);
