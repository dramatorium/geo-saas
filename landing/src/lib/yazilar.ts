import type { RehberBolum } from "@/lib/rehberler";

/* ——— BLOG YAZILARI ———
   ⚠️⚠️ BU SAYFA BİR TAAHHÜT (`blog/page.tsx`teki nottan): blog sürekli emek
      istiyor ve üç ay güncellenmeyen bir blog, hiç olmayandan kötü görünüyor
      — özellikle sattığın şey "taze ve yapılandırılmış içerik AI'da görünür
      kılar" olduğunda. Yazı eklemeyi bırakacaksan bağlantıyı kaldırmak daha
      dürüst.

   ⚠️ BÖLÜM YAPISI REHBERLERLE ORTAK (`RehberBolum`). Bilerek: iki içerik türü
      de aynı kabuktan basılıyor, ayrı bir biçim seti tutmak gereksiz. Blog
      yazısı ile rehber arasındaki fark KONUM: rehber kalıcı ve güncellenen
      bir başvuru metni, yazı ise tarihli bir gözlem.

   ⚠️ BURADA GENEL GEÇER SEO TAVSİYESİ YAYIMLAMA. Sayfanın kendi vaadi
      "ölçüme dayanan, tekrarlanabilir şeyler". Kaynağı olmayan sayı yazma;
      bir iddia ölçülmediyse ölçülmediğini söyle. */

export type Yazi = {
  dilim: string;
  baslik: string;
  /** Liste kartındaki ve meta açıklamasındaki özet. 160 karakteri aşma. */
  ozet: string;
  /** ISO 8601. Liste bu alana göre sıralanıyor (yeni → eski). */
  tarih: string;
  giris: string[];
  bolumler: RehberBolum[];
  /** İlgili rehber slug'ları — iç bağlantı ağının bir ucu. */
  rehberler?: string[];
  /* ——— DIŞ YAZAR ———
     ⚠️ Konuk yazının altına ADI BASILMALI. Başkasının metnini imzasız
        yayımlamak hem haksızlık hem de `Article` şemasındaki `author`
        alanını yalanlar (orada kurum adı yazıyor). Alan boşsa yazı
        Okami'nin kendi yazısı sayılıyor. */
  yazar?: string;
  /* Metnin nasıl hazırlandığına dair not — yazının başında görünür.
     ⚠️ Yapay zekâ desteğiyle hazırlanmış bir metni bunu söylemeden
        yayımlamak, sitenin "doğrulanmamış hiçbir şeyi sonuç diye
        göstermeyiz" duruşuyla çelişir. */
  yontemNotu?: string;
};

export const YAZILAR: Yazi[] = [
  /* ——— KONUK YAZI (Alper Batuhan Yılmaz) ———
     Kaynak: "ChatGPT'de Markam Nasıl Görünür? (BLOG), Seri 1, Sürüm v1.0,
     13.8.2026" başlıklı belge. Yapı ve cümleler korundu; yalnız şu açık
     hatalar düzeltildi:
       · "sayfasınıda" -> "sayfasında"
       · Belgede numaralı başlıklar bölüm içeriğiyle kaymıştı (4. başlığın
         altında iki ayrı konu vardı: içerik kalitesi ve kaynak/öneri ayrımı);
         konular kendi başlıklarına ayrıldı, metin değişmedi.
     Anlamı değiştiren başka düzenleme YAPILMADI.

     UYARI, KONU ÖRTÜŞMESİ: sitede aynı konuda zaten bir rehber var,
     `geo/chatgptte-nasil-gorunulur`. Bu yazı onun yerine geçmiyor, ikisi
     farklı işler: rehber kalıcı bir başvuru metni, bu ise tarihli bir yazı ve
     soruyu kullanıcının kendi markası üzerinden kuruyor ("markam nerede?").
     Kanibalizasyonu azaltan tek şey iç bağlantı, o yüzden `rehberler` alanı
     dolu; rakip değil giriş kapısı olsun diye. Aynı konuda ÜÇÜNCÜ bir sayfa
     açma. */
  {
    dilim: "chatgptte-markam-nasil-gorunur",
    baslik: "ChatGPT'de markam nasıl görünür?",
    ozet:
      "\"Adım ChatGPT'de çıktı mı?\" yanlış soru. Doğru soru: müşterim sektörümü sorduğunda markam o cevabın neresinde?",
    yazar: "Alper Batuhan Yılmaz",
    tarih: "2026-08-13",
    yontemNotu:
      "Bu yazı hazırlanırken resmî kurumlar, sektör raporları ve güncel web kaynaklarının yanı sıra üretken yapay zekâ araçlarından araştırma desteği alınmıştır. Yapay zekâ tarafından oluşturulan içerikler doğrulanmış, gerekli görülen bölümler düzenlenmiş ve stratejik yorumlar eklenmiştir. Varsayım içeren değerlendirmeler yazı içerisinde açıkça belirtilmiştir.",
    giris: [
      "Yapay zekâ destekli arama araçlarının yaygınlaşmasıyla birlikte insanların bilgi arama alışkanlıkları da değişiyor. Kullanıcılar artık yalnızca Google gibi geleneksel arama motorlarında arama yapmak yerine, ChatGPT gibi yapay zekâ araçlarına doğrudan soru sorabiliyor.",
      "Bir kullanıcı Google'da \"İstanbul'daki en iyi web tasarım ajansları\" aramasını yapabilir. Aynı kullanıcı ChatGPT'ye ise \"İstanbul'da küçük işletmem için güvenilir bir web tasarım ajansı önerir misin?\" diye sorabilir.",
      "İkinci durumda kullanıcıya yalnızca bir arama sonuçları listesi sunulmaz. ChatGPT, soruya bağlı olarak web'de arama yapabilir, farklı kaynakları değerlendirebilir ve bunlardan yararlanarak bir cevap oluşturabilir. Arama kullanan cevaplarda kaynaklara ve ilgili web sayfalarına bağlantılar da gösterilebilir. Peki bir marka bu cevapların içinde nasıl görünür?",
    ],
    bolumler: [
      {
        baslik: "Önce bir ayrım: ChatGPT'de görünmek ne demektir?",
        paragraflar: [
          "\"ChatGPT'de görünmek\" tek bir anlama gelmez. Bir marka, yapay zekâ tarafından oluşturulan bir cevapta farklı şekillerde ortaya çıkabilir.",
        ],
        liste: [
          "Markadan doğrudan bahsedebilir.",
          "Markayı belirli bir kategorideki seçeneklerden biri olarak gösterebilir.",
          "Markanın web sitesine bağlantı verebilir.",
          "Markanın içeriklerini kaynak olarak kullanabilir.",
          "Kullanıcının bulunduğu konuma veya sorgusuna göre markayı önerebilir.",
        ],
      },
      {
        baslik: "\"Adım çıktı mı?\" yeterli bir soru değil",
        paragraflar: [
          "Özellikle ChatGPT Search kullanıldığında, cevap oluşturulurken web kaynaklarından yararlanılabilir ve kullanıcıya kaynaklar gösterilebilir. Bu nedenle yalnızca \"markamın adı ChatGPT'de çıktı mı?\" sorusuna bakmak, AI görünürlüğünü anlamak için yeterli değildir.",
          "Daha önemli soru şudur: markam, kullanıcıların benim sektörümle ilgili sorularına verilen cevaplarda doğru bağlamda ortaya çıkıyor mu?",
        ],
      },
      {
        baslik: "ChatGPT bir markayı nasıl buluyor?",
        paragraflar: [
          "Burada ChatGPT'nin normal sohbet cevapları ile web araması yapan cevaplarını birbirinden ayırmak gerekir. ChatGPT, web araması kullanılmadığında soruları büyük ölçüde modelin eğitiminden ve konuşma bağlamından hareketle cevaplayabilir. Web araması kullanıldığında ise güncel internet kaynaklarına erişebilir.",
          "ChatGPT Search, gerektiğinde kullanıcının sorusunu web üzerinde araştırmak için bir veya daha fazla arama sorgusuna dönüştürebilir. OpenAI'nin açıkladığı üzere, bu süreçte arama sağlayıcıları da kullanılabilir.",
          "Bu şu anlama gelir: bir markanın internet üzerinde nasıl temsil edildiği, AI arama sonuçlarında görünürlüğü açısından önem taşıyabilir. Örneğin bir şirketin kendi web sitesinde kendisini \"Türkiye'nin en iyi şirketi\" olarak tanımlaması tek başına bu iddianın yapay zekâ tarafından doğru kabul edileceği anlamına gelmez.",
          "Başka güvenilir kaynaklarda şirket hakkında ne söylendiği, hangi konularla ilişkilendirildiği ve mevcut bilgilerin ne kadar tutarlı olduğu da önem kazanabilir.",
        ],
      },
      {
        baslik: "Marka bilgisi nerelerden geliyor?",
        paragraflar: [
          "Bir yapay zekâ sistemi bir marka hakkında bilgi aradığında, karşısına çıkan bilgiler farklı kaynaklardan gelebilir.",
        ],
        liste: [
          "Şirketin resmî web sitesi",
          "Haber siteleri",
          "Sektörel yayınlar",
          "İnceleme platformları",
          "İşletme dizinleri",
          "Profesyonel profiller",
          "Uzman makaleleri",
          "Diğer güvenilir web siteleri",
        ],
      },
      {
        baslik: "Tutarlılık neden önemli?",
        paragraflar: [
          "AI görünürlüğü yalnızca web sitenizde birkaç anahtar kelime kullanmaktan ibaret değildir. Markanın internetteki dijital kimliği mümkün olduğunca tutarlı, anlaşılır ve doğrulanabilir olmalıdır.",
          "Örneğin bir şirket kendisini bir yerde \"e-ticaret yazılımı\", başka bir yerde \"dijital pazarlama ajansı\", başka bir yerde ise \"web tasarım şirketi\" olarak tanıtıyorsa, farklı kaynaklardaki bu bilgiler kullanıcı açısından da yapay zekâ açısından da daha karmaşık bir tablo oluşturabilir.",
        ],
      },
      {
        baslik: "ChatGPT'de çıkmak için belirli bir yöntem var mı?",
        paragraflar: [
          "Hayır. En önemli noktalardan biri bu. OpenAI, ChatGPT Search'teki sıralamanın güvenilir ve ilgili bilgileri bulmaya yönelik çeşitli faktörlere dayandığını ve üst sıralarda yer almayı garanti eden bir yöntem olmadığını açıkça belirtiyor.",
          "Dolayısıyla \"şu 10 ayarı yapın ve ChatGPT sizi ilk sırada göstersin\" gibi kesin vaatlere şüpheyle yaklaşmak gerekir.",
          "AI arama sistemleri geleneksel arama motorlarından farklı çalışabildiği için, bir markanın belirli bir sorguda gösterilmesi garanti edilemez. Aynı marka farklı kullanıcıların farklı sorularında farklı şekilde görünebilir.",
          "Teknik erişilebilirlik yine de bir ön koşul. OpenAI'nin yardım dokümanına göre web sitelerinin ChatGPT Search'e dahil olabilmesi için OAI-SearchBot tarafından taranmasına izin verilmesi ve sitenin barındırma altyapısının OpenAI'nin yayımladığı IP adreslerinden gelen trafiğe izin vermesi önemlidir. Ancak bunun da üst sıralarda görünme garantisi vermediği özellikle belirtiliyor.",
        ],
      },
      {
        baslik: "İçerik neden önemli?",
        paragraflar: [
          "Bir markanın internet üzerinde yeterli ve kaliteli bilgiye sahip olması, insanların markayı anlamasını kolaylaştırdığı gibi AI destekli arama sistemlerinin de markayla ilgili bilgi bulmasını kolaylaştırabilir.",
          "Örneğin bir yazılım şirketinin web sitesinde yalnızca \"en iyi CRM çözümünü sunuyoruz\" yazması yerine şu konuları açıkça anlatması daha anlamlı bir bilgi kaynağı oluşturur.",
        ],
        liste: [
          "Ürünün ne yaptığı",
          "Kimler için tasarlandığı",
          "Hangi sorunları çözdüğü",
          "Hangi özelliklere sahip olduğu",
          "Hangi sektörlerde kullanıldığı",
          "Nasıl çalıştığı",
          "Rakiplerinden hangi açılardan ayrıldığı",
        ],
      },
      {
        baslik: "Amaç \"AI için yazı yazmak\" değil",
        paragraflar: [
          "Buradaki amaç yapay zekâya yaranmak değildir. Asıl amaç, insanların ve bilgi sistemlerinin markayı doğru anlamasını sağlayacak kaliteli ve açık bilgiler oluşturmaktır.",
        ],
      },
      {
        baslik: "Kaynak gösterilmek ile önerilmek aynı şey değildir",
        paragraflar: [
          "Bu ayrım özellikle önemlidir. ChatGPT bir markanın web sitesini kaynak olarak gösterebilir. Ancak bu, markanın kullanıcıya önerildiği anlamına gelmez.",
          "Örneğin kullanıcı \"X şirketinin fiyatları nedir?\" diye sorarsa, şirketin kendi web sitesi kaynak olarak gösterilebilir. Fakat kullanıcı \"bu hizmet için hangi şirketleri önerirsin?\" diye sorduğunda, ChatGPT farklı şirketleri karşılaştırabilir ve başka markaları öne çıkarabilir.",
          "Dolayısıyla AI görünürlüğünü ölçerken yalnızca citation, yani kaynak gösterilme oranına bakmak yeterli değildir. Markanın hangi sorgularda göründüğü, bahsedildiği, önerildiği, rakipleriyle birlikte değerlendirildiği ve kaynak olarak kullanıldığı ayrı ayrı incelenebilir.",
        ],
      },
      {
        baslik: "Yerel işletmeler için durum biraz farklı olabilir",
        paragraflar: [
          "ChatGPT, kullanıcı konumunu kullanarak daha alakalı yerel sonuçlar sunabilir. OpenAI, konum bilgilerinin özellikle yerel öneriler gibi sonuçları iyileştirmek için kullanılabileceğini belirtiyor.",
          "Bu nedenle örneğin \"yakınımdaki iyi İtalyan restoranları\" ile \"Türkiye'nin en iyi İtalyan restoranları hangileri?\" aynı şekilde ele alınmayabilir.",
          "Yerel işletmeler açısından işletme bilgilerinin internette tutarlı olması, konum bilgilerinin doğru olması ve ilgili platformlarda doğru şekilde temsil edilmesi bu nedenle ayrıca önem taşıyabilir.",
        ],
      },
      {
        baslik: "Markamı ChatGPT'de nasıl test edebilirim?",
        paragraflar: [
          "Bunu yapmak için öncelikle doğrudan marka adınızı sormak yerine, potansiyel müşterilerinizin gerçekten sorabileceği soruları belirlemek daha anlamlıdır.",
          "Örneğin bir spor salonunuz varsa yalnızca \"X Spor Salonu nedir?\" diye sormak yerine şu tür sorgular kullanılabilir: \"İstanbul'da iyi spor salonları hangileri?\", \"İstanbul'da kişisel antrenör hizmeti veren spor salonları hangileri?\", \"Kadıköy'de yeni başlayanlar için uygun spor salonları hangileri?\"",
          "Daha sonra markanızın bu cevaplarda ne sıklıkla ortaya çıktığı ve nasıl tanımlandığı incelenebilir. Aynı testi farklı zamanlarda ve farklı sorgu biçimleriyle yapmak da daha anlamlı bir tablo oluşturabilir. Çünkü tek bir ChatGPT cevabı, bir markanın genel AI görünürlüğünü temsil etmek zorunda değildir.",
        ],
      },
      {
        baslik: "Görünürlüğü artırmak için neler yapılabilir?",
        paragraflar: [
          "Tek bir \"GEO hilesi\" bulunmadığından, yaklaşım daha geniş düşünülmelidir. İlk olarak web sitenizin teknik olarak erişilebilir olduğundan emin olun. Sonrasında markanızın ne yaptığı, hangi ürün veya hizmetleri sunduğu ve hangi konularla ilişkili olduğu konusunda açık ve kaliteli içerikler oluşturun. Marka bilgilerinin farklı platformlarda mümkün olduğunca tutarlı olmasına dikkat edin. Sektörünüzle ilgili güvenilir kaynaklarda yer alan marka bilgilerinizi ve dijital itibarınızı takip edin.",
          "Ardından gerçek kullanıcı sorgularını temel alarak AI görünürlüğünüzü düzenli şekilde test edin. Bu süreç, geleneksel SEO'daki tek bir sıralama pozisyonunu takip etmekten daha karmaşık olabilir. Çünkü AI cevapları sorgunun bağlamına, kullanılan kaynaklara ve arama deneyimine göre değişebilir.",
          "Biz Okami'de bunların hepsini ve daha fazlasını sizin için yapıyoruz.",
        ],
      },
      {
        baslik: "Sonuç",
        paragraflar: [
          "ChatGPT'de görünür olmak, yalnızca bir web sitesinin arama sonuçlarında bulunmasından ibaret değildir.",
          "Yapay zekâ destekli arama deneyimlerinde önemli olan, kullanıcı bir soru sorduğunda markanın doğru bağlamda bulunabilmesi, anlaşılabilmesi ve güvenilir bir seçenek olarak değerlendirilebilmesidir. Bunun garantili bir formülü yoktur.",
          "Ancak teknik olarak erişilebilir bir web sitesi, açık ve kaliteli içerik, tutarlı marka bilgileri, güvenilir kaynaklar ve düzenli AI görünürlük ölçümü bu sürecin önemli parçaları olabilir.",
          "Kısacası soru artık yalnızca \"Google'da markam bulunuyor mu?\" değil. Şu soru da giderek daha fazla önem kazanıyor: \"Bir müşteri yapay zekâya benim sektörüm hakkında soru sorduğunda, markam bu konuşmanın neresinde?\"",
          "ChatGPT Search'ün çalışma şekli ve site erişilebilirliğiyle ilgili güncel bilgiler için OpenAI'nin resmî ChatGPT search sayfasında inceleyebilirsiniz.",
        ],
      },
    ],
    rehberler: ["geo/chatgptte-nasil-gorunulur", "seo/seo-ve-geo"],
  },

  /* ——— KONUK YAZI (Alper Batuhan Yılmaz) ———
     ⚠️ METİN BAŞKASINA AİT. Kaynağı "GEO ve SEO Arasındaki Fark Nedir? (BLOG),
        Seri 1, Sürüm v1.0, 10.8.2026" başlıklı belge. Yapı ve cümleler
        korundu; yalnız aşağıdaki AÇIK HATALAR düzeltildi:
          · 9. ve 10. bölüm BİREBİR AYNIYDI (kopyalama hatası); teki alındı
          · "hemde" → "hem de", "olsada" → "olsa da"
          · "İyi bir website & performansı için" → cümle düzeltildi
          · İki sütunlu SEO/GEO tablosu tek listede EŞLEŞTİRİLDİ (tablo
            yapısı `RehberBolum`da yok; sütunları alt alta basmak
            karşılaştırmayı okunmaz hâle getiriyordu)
        Anlamı değiştiren başka düzenleme YAPILMADI.

     ⚠️⚠️ BU, AYNI KONUDAKİ ÜÇÜNCÜ SAYFA — BİLE İSTEYE (kullanıcı kararı,
        08-11). Altındaki `geo-nedir` yorumunda "aynı konuda üçüncüsünü açma"
        yazıyordu; kural yanlış değil, kullanıcı riski görerek aştı. Sayfalar
        şöyle ayrışıyor:
          · `/seo/seo-ve-geo`  → SSS'ten gelen KISA başvuru cevabı (kalıcı)
          · `/blog/geo-nedir`  → GEO kavramının kendisi (tarihli yazı)
          · burası            → iki disiplinin KARŞILAŞTIRMASI (tarihli yazı)
        Kanibalizasyonu azaltan tek şey iç bağlantı: `rehberler` alanı bu
        yazıyı rehbere bağlıyor, yani rakip değil giriş kapısı. DÖRDÜNCÜSÜNÜ
        açma; bu konu artık kapalı. */
  {
    dilim: "geo-ve-seo-farki",
    baslik: "GEO ve SEO arasındaki fark nedir?",
    ozet:
      "SEO sizi arama sonuçlarında görünür kılar, GEO yapay zekâ cevaplarının içinde. İkisi rakip değil; birbirini destekleyen iki alan.",
    tarih: "2026-08-10",
    yazar: "Alper Batuhan Yılmaz",
    yontemNotu:
      "Bu yazı hazırlanırken resmî kurumlar, sektör raporları ve güncel web kaynaklarının yanı sıra üretken yapay zekâ araçlarından araştırma desteği alınmıştır. Yapay zekâ tarafından oluşturulan içerikler doğrulanmış, gerekli görülen bölümler düzenlenmiş ve stratejik yorumlar eklenmiştir. Varsayım içeren değerlendirmeler yazı içerisinde açıkça belirtilmiştir.",
    giris: [
      "İnternet üzerindeki arama davranışları değişiyor. Uzun yıllardır bir kullanıcı bir ürün, hizmet veya bilgi aradığında ilk durağı genellikle Google oldu. İşletmeler de buna karşılık web sitelerini arama motorlarında daha görünür hâle getirmek için SEO (Search Engine Optimization) çalışmaları yürüttü.",
      "Ancak artık kullanıcılar yalnızca arama sonuçlarına bakmıyor. ChatGPT, Gemini, Perplexity ve benzeri yapay zekâ sistemlerine doğrudan sorular soruyor ve karşılığında onlarca bağlantı yerine, sorusuna hazırlanmış bir cevap alıyor. İşte buna GEO (Generative Engine Optimization) deniyor.",
      "GEO, markaların yapay zekâ destekli arama ve cevap motorları tarafından daha iyi anlaşılmasını, değerlendirilmesini ve uygun durumlarda kullanıcıya önerilmesini hedefleyen optimizasyon yaklaşımıdır.",
    ],
    bolumler: [
      {
        baslik: "SEO nedir?",
        paragraflar: [
          "SEO, bir web sitesinin Google, Bing ve diğer geleneksel arama motorlarındaki organik görünürlüğünü artırmaya yönelik çalışmalardır. Temel amacı, belirli arama sorgularında web sitesinin daha üst sıralarda yer almasını sağlamaktır.",
          "Örneğin bir kullanıcı “İstanbul'daki en iyi dijital pazarlama ajansları” diye arama yaptığında, SEO çalışması yapan bir şirket bu sorguda web sitesinin daha görünür olmasını hedefler.",
          "SEO kapsamında teknik site optimizasyonu, içerik üretimi, anahtar kelime araştırması, backlink çalışmaları, site performansı ve kullanıcı deneyimi gibi birçok farklı unsur bulunabilir.",
          "Kısacası SEO'nun temel sorusu şudur: “Arama motorlarında nasıl daha görünür olurum?”",
        ],
      },
      {
        baslik: "GEO nedir?",
        paragraflar: [
          "GEO ise bu yaklaşımı yapay zekâ destekli cevap motorlarına taşır.",
          "Bir kullanıcı artık Google'da yalnızca “En iyi CRM yazılımları” aramak yerine ChatGPT'ye “10 kişilik bir teknoloji şirketi için hangi CRM yazılımını önerirsin?” diye sorabilir.",
          "Burada kullanıcıya klasik bir arama sonuçları sayfası sunulmaz. Yapay zekâ, soruyu yorumlar, farklı kaynaklardan bilgi toplar ve kullanıcıya belirli seçenekler sunabilir.",
          "Dolayısıyla GEO'nun amacı yalnızca bir web sayfasının sıralamasını yükseltmek değildir. Amaç, markanın yapay zekâ sistemleri tarafından anlaşılabilir, güvenilir ve ilgili bir seçenek olarak algılanmasını desteklemektir.",
          "GEO'nun temel sorusu ise şudur: “Yapay zekâ kullanıcıya cevap verirken markamı neden dikkate alsın?”",
        ],
      },
      {
        baslik: "SEO ve GEO arasındaki en önemli fark nedir?",
        paragraflar: [
          "SEO'da temel çıktı çoğunlukla bir arama sıralamasıdır. GEO'da ise hedeflenen çıktı bir yapay zekâ cevabındaki görünürlük, bahsedilme veya önerilme olabilir.",
          "SEO açısından yol şöyle işler: Kullanıcı → Google → Arama sonuçları → Web siteniz.",
          "GEO açısından ise: Kullanıcı → Yapay zekâ → Kaynakların değerlendirilmesi → Yapay zekâ cevabı → Markanızın bahsedilmesi veya önerilmesi.",
          "Bu iki süreç tamamen birbirinden bağımsız değildir. Aksine, güçlü bir dijital varlık her ikisinden de faydalanabilir.",
        ],
      },
      {
        baslik: "SEO mu, GEO mu?",
        paragraflar: [
          "Birçok kişinin asıl hata yaptığı kısım aslında burası. Asıl soru “SEO mu, GEO mu?” değildir. Çünkü işletmeler için en güçlü yaklaşım çoğu durumda SEO ve GEO'nun birlikte ele alınmasıdır.",
          "SEO hâlâ son derece önemlidir. Arama motorlarından gelen organik trafik, marka görünürlüğü ve web sitesi otoritesi açısından güçlü bir SEO altyapısı önemli bir avantaj sağlar.",
          "GEO ise kullanıcıların bilgiye ulaşma biçiminin değişmesiyle birlikte yeni bir görünürlük alanı oluşturur.",
          "Bugün bir kullanıcı Google'da markanızı bulabilir. Yarın aynı kullanıcı ChatGPT'ye “Bu hizmet için güvenilir bir şirket önerir misin?” diye sorabilir.",
          "İki durumda da kullanıcı sizi arıyor olabilir, ancak sizi aradığı yöntem farklıdır. İşte bu yüzden hem SEO hem de GEO oldukça önemlidir ve birbirlerini desteklerler.",
          "GEO her ne kadar yeni nesil bir yöntem olsa da, kötü SEO'yu örten bir yöntem değildir.",
        ],
      },
      {
        baslik: "SEO ve GEO arasındaki temel farklar neler?",
        paragraflar: [
          "Aşağıdaki karşılaştırma iki disiplin arasındaki farkı özetler. İyi bir web sitesi performansı için bu ikisini birbirine karıştırmamak son derece önemlidir.",
        ],
        liste: [
          "Odak: SEO geleneksel arama motorlarına odaklanır; GEO yapay zekâ destekli cevap motorlarına.",
          "Hedef: SEO'da arama sıralaması önemlidir; GEO'da yapay zekâ cevabındaki görünürlük.",
          "Dil: SEO'da anahtar kelimeler önemli bir rol oynar; GEO'da konu, bağlam, varlıklar ve marka ilişkileri önem kazanır.",
          "Kullanıcı tarafı: SEO'da kullanıcı bir sonuç listesini inceler; GEO'da doğrudan oluşturulmuş bir cevap alabilir.",
          "Ölçüt: SEO'da web sitesi trafiği önemli ölçütlerden biridir; GEO'da yapay zekâ görünürlüğü ve marka bahsedilmeleri ölçüt olabilir.",
          "Görünürlük alanı: SEO'da SERP görünürlüğü hedeflenir; GEO'da yapay zekâ cevaplarında görünürlük.",
          "Otorite: SEO'da backlinkler ve site otoritesi önemlidir; GEO'da güvenilir kaynaklar ve çevrimiçi marka otoritesi.",
        ],
      },
      {
        baslik: "GEO, SEO'nun yerini alıyor mu?",
        paragraflar: [
          "Hayır. GEO'nun ortaya çıkması SEO'nun ortadan kalktığı anlamına gelmez.",
          "Tam tersine, kaliteli içerik, teknik olarak sağlam bir web sitesi, güvenilir kaynaklar ve güçlü bir marka itibarı hem SEO hem de GEO açısından değer yaratabilir.",
          "Ancak yalnızca Google sıralamalarına odaklanan bir strateji, kullanıcıların yapay zekâ üzerinden bilgi aramaya başladığı bir dünyada eksik kalabilir.",
          "Bir markanın dijital görünürlüğünü artık yalnızca “Google'da kaçıncı sıradayız?” sorusuyla değerlendirmek yeterli olmayabilir. Bunun yanında “Yapay zekâ sistemleri markamız hakkında ne biliyor?”, “Markamız hangi soruların cevaplarında ortaya çıkıyor?” ve “Rakiplerimiz önerilirken biz neden önerilmiyoruz?” gibi sorular da önem kazanıyor.",
        ],
      },
      {
        baslik: "GEO neden önemli hâle geliyor?",
        paragraflar: [
          "Arama deneyimi giderek daha fazla konuşma tabanlı ve kişiselleştirilmiş hâle geliyor. Kullanıcılar artık yalnızca anahtar kelimeler yazmak yerine ihtiyaçlarını doğal bir şekilde anlatabiliyor.",
          "Örneğin “İstanbul'da küçük işletmem için uygun fiyatlı ve güvenilir bir web tasarım ajansı arıyorum” gibi bir sorgu, geleneksel bir aramadan çok daha fazla bağlam içeriyor. Yapay zekâ sistemleri bu bağlamı kullanarak kullanıcıya uygun seçenekler sunmaya çalışıyor.",
          "Bu nedenle geleceğin dijital görünürlüğü yalnızca arama sonuçlarında yer almakla sınırlı olmayabilir. Markaların aynı zamanda yapay zekâların oluşturduğu cevapların içinde de görünür olması gerekebilir.",
        ],
      },
      {
        baslik: "GEO ve SEO birlikte nasıl çalışabilir?",
        paragraflar: [
          "En güçlü yaklaşım, SEO ve GEO'yu iki rakip strateji olarak görmek yerine aynı dijital altyapının iki farklı kullanım alanı olarak değerlendirmektir. Örneğin:",
        ],
        liste: [
          "SEO web sitenizin bulunabilirliğini artırabilir.",
          "Kaliteli içerik markanızın uzmanlığını gösterebilir.",
          "Güvenilir kaynaklar marka otoritesini destekleyebilir.",
          "Yapısal veri ve teknik optimizasyon web sitenizin içeriğinin daha iyi anlaşılmasına yardımcı olabilir.",
          "GEO çalışmaları ise tüm bu dijital varlığın yapay zekâ destekli cevap ortamlarında nasıl temsil edildiğine odaklanabilir.",
        ],
      },
      {
        baslik: "Sonuç",
        paragraflar: [
          "SEO, internetin arama motorları döneminde markaların görünürlüğünü şekillendirdi. GEO ise yapay zekâ destekli arama ve cevap deneyimlerinin yükselişiyle birlikte ortaya çıkan yeni bir optimizasyon alanıdır.",
          "SEO'nun temel hedefi arama sonuçlarında görünür olmaktır. GEO'nun hedefi ise yapay zekâ tarafından oluşturulan cevaplarda markanın doğru bağlamda görünür, güvenilir ve ilgili bir seçenek olmasını desteklemektir.",
          "Bu nedenle işletmeler için mesele artık yalnızca “Google'da kaçıncı sıradayız?” değil. Aynı zamanda “Kullanıcı yapay zekâya sorduğunda markamız karşısına çıkıyor mu?” sorusudur.",
          "Sonuç olarak hedef yalnızca Google'da bulunmak değil, kullanıcıların bilgi aradığı farklı ortamlarda doğru şekilde görünür olmaktır.",
          "Arama davranışları değişirken dijital görünürlük de değişiyor. SEO hâlâ oyunun önemli bir parçası. Ancak oyunun tahtasına artık GEO da eklendi.",
        ],
      },
    ],
    rehberler: ["seo/seo-ve-geo", "geo/geo-nedir", "geo/chatgptte-nasil-gorunulur"],
  },

  /* ——— KONUK YAZI (Alper Batuhan Yılmaz) ———
     ⚠️ METİN BAŞKASINA AİT. Kaynağı "GEO NEDİR? (BLOG) — Seri 1, Sürüm v1.0,
        9.8.2026" başlıklı belge. Yapı ve cümleler korundu; yalnız aşağıdaki
        DÖRT AÇIK HATA düzeltildi (kaynakta öyleydi, kasıtlı değil):
          · "Sadece anahtar kelime eklemek değildir" maddesi İKİ KEZ vardı
          · "…daha konuşkan bir yapıya Bu, markalar için…" — fiil eksikti
          · "…soruları da Kapsamak" — cümle ortasında büyük harf
          · "Google AI bakışı" → "Google AI Overviews" (ürün adı)
        Anlamı değiştiren başka düzenleme YAPILMADI. Metni güncellemek
        gerekirse önce yazarına sor.

     ⚠️⚠️ İÇERİK ÖRTÜŞMESİ BİLİNÇLİ BİR RİSK (kullanıcı kararı). Bu yazının
        1-3. bölümleri SSS'teki "GEO nedir?", "GEO ile SEO arasındaki fark
        nedir?" sorularıyla ve `/seo/seo-ve-geo` rehberiyle aynı konuyu
        anlatıyor — yani kendi sayfalarımızla aynı sorgu için yarışabilir.
        Risk `rehberler` alanıyla azaltıldı: yazı rehberlere bağlanıyor, böylece
        rakip değil giriş kapısı olarak konumlanıyor.
        ↑ 08-11 GÜNCELLEME: kullanıcı üçüncü sayfayı (`geo-ve-seo-farki`) yine de
        açtırdı; ayrım gerekçesi bu dosyanın en üstündeki yorumda. */
  {
    dilim: "geo-nedir",
    baslik: "GEO nedir?",
    ozet:
      "Generative Engine Optimization'ın ne olduğu, SEO'dan farkı, yapay zekânın bir markayı nasıl bulduğu ve GEO'nun ne OLMADIĞI.",
    tarih: "2026-08-09",
    yazar: "Alper Batuhan Yılmaz",
    yontemNotu:
      "Bu yazı hazırlanırken resmî kurumlar, sektör raporları ve güncel web kaynaklarının yanı sıra üretken yapay zekâ araçlarından araştırma desteği alınmıştır. Yapay zekâ tarafından oluşturulan içerikler doğrulanmış, gerekli görülen bölümler düzenlenmiştir.",
    giris: [
      "GEO (Generative Engine Optimization), markanızın ve içeriklerinizin ChatGPT, Gemini, Google AI Overviews, Perplexity, Claude, Grok ve Copilot gibi yapay zekâ destekli arama deneyimlerinde bulunma, anılma, kaynak gösterilme veya önerilme ihtimalini artırmaya odaklanan optimizasyon yaklaşımıdır.",
      "Kısacası eski soru şuydu: \u201CGoogle'da kaçıncı sıradayız?\u201D Yeni sorulardan biri ise: \u201CBir kullanıcı yapay zekâya bizi sorarsa, bizi bulabiliyor mu?\u201D",
    ],
    bolumler: [
      {
        baslik: "Bu fark neden önemli?",
        paragraflar: [
          "Fark küçük görünse de aslında arama davranışının değiştiği yere işaret ediyor. Kullanıcı artık on tane sonucu tek tek açmak yerine tek bir soruyla karşısına özetlenmiş bir cevap getirebiliyor.",
          "Yani mesele artık sadece \u201Carama motoru optimizasyonu\u201D değil. Bir anlamda cevap motoru optimizasyonu da ortaya çıkıyor.",
        ],
      },
      {
        baslik: "SEO ile GEO arasındaki fark ne?",
        paragraflar: [
          "SEO ve GEO birlikte çalışırlar. SEO arama sonuçlarındaki sıralamaya, sayfa ve sorgu eşleşmesine, tıklama kazanmaya odaklanır; anahtar kelime ve teknik altyapı üzerine kuruludur.",
          "GEO ise yapay zekâ cevaplarında görünürlüğe bakar: konu, bağlam ve kaynak olma önceliklidir. Tıklama değil, anılmak ve güvenilir kaynak sayılmak önemlidir. Anahtar kelimenin yanına varlık, bağlam ve kaynak sinyalleri eklenir.",
          "Ama önemli bir ayrıntı var: iyi GEO, kötü SEO'nun üstünü örten sihirli bir katman değildir. Teknik olarak erişilemeyen, güven vermeyen veya zayıf içeriklerle yapay zekâ görünürlüğü kurmaya çalışmak pek sağlam bir strateji değil. Daha mantıklı yaklaşım, SEO altyapısını sağlam tutup bunun üzerine AI visibility ve LLM optimization katmanı eklemek olacaktır.",
        ],
      },
      {
        baslik: "Yapay zekâ bir markayı nasıl buluyor?",
        paragraflar: [
          "Bu, keşif ve cevap üretme sürecinde kullanılabilecek kaliteli, anlaşılır ve ilişkilendirilebilir web sinyalleri oluşturmakla ilgili. Basitleştirirsek süreç adım adım şöyle düşünülebilir:",
        ],
        liste: [
          "Kullanıcı soru sorar, örneğin: \u201Cİzmir, Karaburun'daki en iyi restoran hangisidir?\u201D",
          "Sistem konuyu anlamaya çalışır — sadece kelimeyi değil, niyeti ve bağlamı da değerlendirir.",
          "Web'den veya mevcut kaynaklardan bilgi toplanabilir; ChatGPT Search gibi sistemler güncel web içeriğini kullanabilir.",
          "Kaynaklar karşılaştırılır ve cevap özetlenir.",
          "Bazı markalar cevapta anılabilir, kaynak gösterilebilir veya önerilebilir.",
        ],
      },
      {
        baslik: "GEO için içerik nasıl yazılmalı?",
        paragraflar: [
          "Burada klasik yazı mantığı biraz değişiyor. Sadece arama motoruna kelime doldurmak yerine, hem bir insanın hem de bir yapay zekâ sisteminin konuyu kolayca anlayabileceği içerikler üretmek gerekiyor.",
        ],
        liste: [
          "Net tanımlar: sorulara gerçekten cevap veren bölümler.",
          "Doğrudan cevaplar: gereksiz dolambaç yerine konunun özünü erken söylemek.",
          "Bağlam: bir kavramın ne olduğu kadar, ne işe yaradığı ve nerede kullanıldığı.",
          "Özgün bilgi: kendi verileriniz, deneyimleriniz, örnekleriniz veya gözlemleriniz.",
          "Konusal derinlik: tek bir anahtar kelime yerine konunun çevresindeki soruları da kapsamak.",
          "Kaynaklanabilir ifadeler: başka bir içerikte referans gösterilebilecek kadar net bilgi.",
        ],
      },
      {
        baslik: "GEO çalışmasında neler yapılabilir?",
        paragraflar: [
          "Tek bir \u201CGEO hilesi\u201D yok. Daha çok birbirini tamamlayan bir çalışma alanı var.",
        ],
        liste: [
          "Yapay zekâ görünürlük denetimi: markanın ChatGPT, Google'ın AI arama deneyimleri ve diğer sistemlerde nasıl göründüğünü test etmek.",
          "Prompt haritası: hedef müşterilerin sorabileceği gerçek soruları ve satın alma niyetlerini çıkarmak.",
          "Marka netliği: markanın ne olduğu, hangi kategoride yer aldığı ve hangi konularla ilişkilendirildiğini netleştirmek.",
          "İçerik: mevcut sayfaları daha anlaşılır, kaynaklanabilir ve konu açısından daha güçlü hâle getirmek.",
          "Konu otoritesi: tek tek yazılar yerine bir konu etrafında birbirini destekleyen içerik ağı kurmak.",
          "Site dışı sinyaller: markanın güvenilir üçüncü taraf kaynaklarda nasıl temsil edildiğini incelemek.",
          "Ölçüm: AI cevaplarında görünme, anılma, kaynak gösterilme ve yönlendirme gibi sinyalleri takip etmek.",
        ],
      },
      {
        baslik: "Kritik nokta: ölçüm",
        paragraflar: [
          "\u201CGEO yaptık, tamamdır\u201D demek yerine belirli sorular seçilip düzenli olarak test edilmeli. Çünkü yapay zekâ cevapları sabit bir Google sıralama tablosu gibi davranmıyor.",
        ],
      },
      {
        baslik: "GEO ne değildir?",
        liste: [
          "Yapay zekâyı kandırma yöntemi değildir.",
          "Kalıcı bir stratejiyi tek bir prompt hilesine bağlamak değildir.",
          "Sadece anahtar kelime eklemek değildir; AI görünürlüğü, kelimenin tekrarından daha geniş bir konu.",
          "SEO'nun tamamen yerine geçen bir şey değildir. İki alanın ciddi biçimde kesiştiği yerler var.",
          "Garantili önerilme sistemi değildir. Hiçbir ciddi çalışma her sorguda markanın seçileceğini garanti edemez.",
          "Sadece içerik üretmek değildir. Teknik erişilebilirlik, marka netliği, kaynaklar ve ölçüm de işin parçası.",
        ],
      },
      {
        baslik: "Peki neden şimdi önemli?",
        paragraflar: [
          "Çünkü arama deneyimi yavaş yavaş \u201C10 mavi link\u201D mantığından daha konuşkan bir yapıya kayıyor. Bu, markalar için yeni bir görünürlük alanı açıyor.",
          "Kullanıcı sizin sitenize hiç tıklamadan önce markanız hakkında bir yapay zekâ cevabı görebilir. O cevabın içinde olmak, cevabın kaynağı olmak veya en azından doğru şekilde temsil edilmek yeni bir pazarlama problemi hâline geliyor.",
        ],
      },
    ],
    rehberler: ["seo/seo-ve-geo", "geo/chatgptte-nasil-gorunulur", "seo/topical-authority"],
  },

  {
    dilim: "ai-tarayicilarini-engelliyor-olabilirsiniz",
    baslik: "Farkında olmadan AI tarayıcılarını engelliyor olabilirsiniz",
    ozet:
      "GEO'daki en sinsi hata: site Google'da görünmeye devam ederken yapay zekâ cevaplarından tamamen siliniyor. Nasıl kontrol edilir?",
    yazar: "Alper Batuhan Yılmaz",
    tarih: "2026-08-08",
    giris: [
      "Bir markanın yapay zekâ cevaplarında hiç görünmemesinin en sık sebeplerinden biri, kimsenin bilerek almadığı bir karar: robots.txt dosyasının yapay zekâ tarayıcılarını engellemesi.",
      "Bu hatanın sinsi tarafı belirti vermemesi. Google sıralamanız aynı kalır, trafiğiniz düşmez, panelde hiçbir uyarı çıkmaz. Yalnızca ChatGPT, Perplexity ya da Gemini bir soruya cevap verirken siz o cevabın içinde olmazsınız.",
    ],
    bolumler: [
      {
        baslik: "Nasıl oluyor da farkında olunmuyor?",
        paragraflar: [
          "robots.txt çoğu sitede elle yazılmıyor. Bir eklenti, tema ya da güvenlik katmanı ekliyor ve zamanla kimse dosyaya bakmıyor. Bazı güvenlik eklentileri \"bot trafiğini azalt\" başlığı altında yapay zekâ tarayıcılarını toplu hâlde engelliyor.",
          "Bir dönem bunu bilerek yapan da çok oldu: içeriğin model eğitiminde kullanılmasını istemeyen yayıncılar engelledi. O karar meşru, ama sonucu şu: aynı engel, sizi cevaplarda anılmaktan da çıkarıyor. İkisi ayrı şeyler değil.",
        ],
      },
      {
        baslik: "Hangi tarayıcı adlarına bakmalı?",
        paragraflar: [
          "Sitenizin adresinin sonuna /robots.txt ekleyip dosyayı açın ve aşağıdaki adları arayın. Bunlardan biri Disallow satırında geçiyorsa, o motorun tarafında görünmüyorsunuz demektir.",
        ],
        liste: [
          "GPTBot, OAI-SearchBot, ChatGPT-User — OpenAI",
          "ClaudeBot, Claude-User, Claude-SearchBot, anthropic-ai — Anthropic",
          "PerplexityBot, Perplexity-User — Perplexity",
          "Google-Extended — Google'ın üretken yüzeyleri (klasik aramadan ayrı)",
          "Applebot-Extended, Bingbot, Amazonbot, CCBot, cohere-ai, YouBot",
        ],
      },
      {
        baslik: "Google-Extended özel bir durum",
        paragraflar: [
          "Google-Extended'ı engellemek, Google aramadaki sıralamanızı etkilemiyor. Bu ayrım kafa karıştırıcı olduğu için sık atlanıyor: klasik arama Googlebot ile tarıyor, üretken yüzeyler için ayrı bir izin var.",
          "Yani Google-Extended engelliyken arama sonuçlarında hiçbir şey değişmez ama üretken cevaplarda kaynak olarak kullanılma ihtimaliniz düşer. Belirtisiz kaybın tipik örneği.",
        ],
      },
      {
        baslik: "Engeli kaldırmak yeterli mi?",
        paragraflar: [
          "Hayır, sadece ön koşul. Engel kalktıktan sonra sayfalarınızın taranması ve dizine girmesi gerekiyor; ondan sonra da içeriğin bir soruya net cevap veriyor olması.",
          "Ama sıralama şu: engel varken diğer hiçbir çalışmanın etkisi ölçülemez. Önce onu kaldırın, sonra ölçmeye başlayın.",
        ],
      },
      {
        baslik: "Kaldırdıktan sonra ne olacağını nasıl bilirsiniz?",
        paragraflar: [
          "Tek yolu ölçmek. Aynı soruları düzenli aralıklarla farklı motorlara sorup cevapları karşılaştırmak, değişimi doğrulamanın tek yolu. Tek seferlik bir kontrol \"düzeldi\" demeye yetmiyor; modeller aynı soruya farklı zamanlarda farklı cevap verebiliyor.",
          "Bu yüzden önce/sonra ölçümü olmadan yapılan \"görünürlüğünüz arttı\" iddiasına temkinli yaklaşın — bizimki de dâhil.",
        ],
      },
    ],
    rehberler: ["geo/chatgptte-nasil-gorunulur"],
  },

  {
    dilim: "llms-txt-nedir-ne-ise-yarar",
    baslik: "llms.txt nedir, ne işe yarar, ne işe yaramaz",
    ozet:
      "Sitenizin ne olduğunu düz metinle anlatan bir dosya. Faydası gerçek ama sınırlı; abartılan ve atlanan yanlarıyla.",
    yazar: "Alper Batuhan Yılmaz",
    tarih: "2026-08-06",
    giris: [
      "llms.txt, sitenin köküne konan düz bir metin dosyası. Amacı basit: siteyi okuyan bir dil modeline, bu sitenin ne olduğunu ve hangi sayfaların önemli olduğunu doğrudan söylemek.",
      "Son bir yılda çok konuşuldu ve iki uçta da abartıldı. Ne bir sihirli anahtar ne de tamamen gereksiz. Aşağıda ikisinin arasındaki gerçek yeri.",
    ],
    bolumler: [
      {
        baslik: "llms.txt ne yapıyor?",
        paragraflar: [
          "Bir model sitenizi okurken menüler, çerez bantları, pazarlama metinleri ve gezinme öğeleri arasından anlamı çıkarmak zorunda kalıyor. llms.txt bu işi kısaltıyor: markanın ne yaptığını, kimlere hizmet ettiğini, hangi sayfaların ne anlattığını ve iletişim bilgisini tek yerde düz metin olarak veriyor.",
          "Yapısal veriye (JSON-LD) benziyor ama okunması daha kolay ve yazması çok daha basit. İkisi birbirinin alternatifi değil; farklı katmanlar.",
        ],
      },
      {
        baslik: "llms.txt ne yapmıyor?",
        liste: [
          "Zorunlu bir standart değil. Motorların hepsi okumak zorunda değil ve okuyanların ne kadar ağırlık verdiği bilinmiyor.",
          "Sıralama vaadi taşımıyor. Dosyayı koyduğunuz için bir cevapta anılmaya başlamıyorsunuz.",
          "İçeriğin yerini almıyor. Sitede olmayan bir şeyi llms.txt'e yazmak onu doğru yapmıyor.",
          "Engeli aşmıyor. robots.txt tarayıcıyı engelliyorsa llms.txt zaten okunmuyor.",
        ],
      },
      {
        baslik: "llms.txt nasıl yazılır?",
        paragraflar: [
          "İyi bir llms.txt kısa ve dürüsttür. Markanın bir paragrafla ne yaptığı, hizmet ya da ürün kapsamı, sık sorulan birkaç sorunun net cevabı ve önemli sayfaların bağlantı listesi yeterli.",
          "En sık yapılan hata, dosyayı pazarlama metniyle doldurmak. Model o dilden bilgi çıkaramıyor; \"sektörün lideri\" cümlesi bir cevaba girmiyor, \"Rize'de boya ve dekorasyon hizmeti veriyor\" giriyor.",
        ],
      },
      {
        baslik: "En büyük tuzak: eskimesi",
        paragraflar: [
          "llms.txt bir kez yazılıp unutulan dosyaların başında geliyor. Fiyat değişiyor, sayfa adresleri değişiyor, yeni hizmet ekleniyor; dosya olduğu gibi kalıyor.",
          "Sonuç, hiç dosya olmamasından kötü: modele yanlış bilgi veriyorsunuz ve o yanlış bilgi cevaba girebiliyor. Dosyayı sitenizdeki gerçek sayfa listesiyle düzenli olarak karşılaştırın.",
        ],
      },
      {
        baslik: "Kısa hüküm",
        paragraflar: [
          "Yazması yarım saat süren, bakımı ihmal edilirse zararlı olabilen, faydası ölçülmesi zor ama makul bir dosya. Yapılacaklar listesinde robots.txt kontrolünden ve sayfaların dizine girmesinden sonra gelir; ikisi tamamsa eklemek mantıklı.",
        ],
      },
    ],
    rehberler: ["geo/chatgptte-nasil-gorunulur", "seo/seo-ve-geo"],
  },
];

export const yaziBul = (dilim: string) => YAZILAR.find((y) => y.dilim === dilim);

/** Yeni → eski sıralı liste. */
export const yazilarSirali = () =>
  [...YAZILAR].sort((a, b) => b.tarih.localeCompare(a.tarih));
