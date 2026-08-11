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
