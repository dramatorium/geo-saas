/* ——— YASAL KÜNYE — TEK KAYNAK ———
   Veri sorumlusu / hizmet sağlayıcı kimlik bilgileri. KVKK metni, Kullanım
   Şartları ve footer künyesi BURADAN okur.

   ⚠️⚠️ DEĞERLERİ SAYFALARA ELLE YAZMA. Aynı hata sitede zaten bir kez yapıldı:
      iletişim bilgisi hem `Footer.tsx`te hem `Contact.tsx`te ayrı ayrı duruyor
      ve "birini değiştirirsen diğerine bak" notu düşülmek zorunda kalındı.
      Adres/VKN dört yüzeye birden girecek; ayrışırsa yasal metin yanlış olur.

   ⚠️⚠️ BU BİR EV ADRESİ. Kullanıcı şahıs şirketi ve kayıtlı adresi kendi evi
      (08-07'de açıkça soruldu, "il/ilçe yasal olarak sıkıntı olur mu? olursa
      tam ev adresi olsun" dedi ve tam adresi verdi). Sonuçları:
        · Adres YALNIZCA yasal sayfalarda (KVKK + Şartlar) ve footer künyesinde
          görünmeli. Zorunluluk oradan doğuyor (6563 s. E-Ticaret K. md.3).
        · **JSON-LD'ye, `llms.txt`e, `sitemap`e, OG etiketlerine KOYMA.** Yasal
          yükümlülük görünür metinle karşılanıyor; yapılandırılmış veriye
          koymak adresi AI cevaplarına ve harita/işletme yüzeylerine taşır,
          hiçbir ek fayda sağlamaz. Bu ürün AI tarayıcılarına okutmak üzerine
          kurulu — bu sayfa KESİN taranacak, farkında ol.
        · Sanal ofise geçilirse tek değişecek yer BURASI. Onun için `adres`
          tek bir string, sayfalara parçalanmış hâlde değil.

   ⚠️ ŞAHIS ŞİRKETİ — TÜZEL KİŞİ DEĞİL. Yani:
        · "Ltd. Şti." / "A.Ş." YAZMA, MERSİS numarası YOK.
        · İSİM TESCİLİ HENÜZ YAPILMADI (kullanıcı 08-07'de belirtti): "Okami"
          tescilsiz bir marka adı. Siteye ® ya da ™ KOYMA, "tescilli marka"
          deme. (Tarandı: bugün sitede böyle bir iddia hiçbir yerde yok.)
        · Gerçek kişi işletmesinde yasal kimlik SAHİBİN ADI SOYADIDIR; marka
          adı tek başına veri sorumlusu kimliğini karşılamıyor.

   ⚠️ FOOTER'DA TAM ADRES YOK, BİLEREK: künye şeridinde ad + VKN duruyor, tam
      adres yasal sayfalarda. 6563 md.3 "kolayca ulaşılabilir" diyor; footer'dan
      tek tıkla açılan yasal sayfa bunu karşılıyor. Tam adresi her sayfanın
      dibine basmak ev adresini 10+ sayfaya birden yayardı, ek fayda yok.

   ⚠️ VKN 10 HANE = gerçek vergi kimlik numarası, yayımlanabilir (faturada
      zaten geçiyor). 11 HANE OLSAYDI O TCKN OLURDU VE ASLA YAYIMLANMAZDI —
      ileride bu alan güncellenirse hane sayısını kontrol et. */

export const KUNYE = {
  /** Görünen marka adı. Tescilsiz — ® / ™ kullanma. */
  marka: "Okami",

  /** Şahıs şirketinde YASAL KİMLİK BUDUR — marka adı değil. KVKK md.10 kimlik
      bildirimini "Okami" tek başına karşılamıyor; vergi levhasında da bu ad
      yazar. Kaldırma. */
  ad: "Kadirhan Aydın",

  vkn: "1130913574",

  /** Kayıtlı iş adresi (= ev adresi, yukarıdaki uyarıyı oku). */
  adres: "İslampaşa Mah. Kıyı Sk. Ekmeller Sitesi No: 8 D: 6, Merkez/Rize",

  /** Adresin yalnızca il/ilçesi — footer ve iletişim bölümü bunu kullanır,
      tam adresi DEĞİL. Bugün o iki yerde elle yazılı ("Rize/Merkez, Türkiye");
      künyeye bağlanırken oraya da bu geçmeli. */
  sehir: "Rize/Merkez, Türkiye",

  eposta: "info@okamihub.com",
  telefon: "+90 531 318 20 05",
} as const;
