/* ——— REHBERLER ———
   SSS'teki sorular tek tek bir rehbere işaret ediyor (`sss.ts` → `rehber`).
   Bu dosya o rehberlerin İÇERİĞİ; `REHBER_VAR` kümesi de hangilerinin
   yayında olduğunu söylüyor. İkisi ayrı bilerek: slug yazılı olsa bile
   rehber yayında değilse bağlantı ÇIKMIYOR, yani 404 üretmiyoruz.

   ⚠️⚠️ SLUG BİÇİMİ `<kategori>/<ad>` VE KÖK SEVİYE OLAMAZ.
      Bağlantı `SssMerkezi`de `/${slug}` diye kuruluyor, yani slug doğrudan
      URL. Başta yedi rehber kök seviyedeydi (`yapay-zeka-stratejisi` gibi) ve
      bu iki sorun doğuruyordu:
        · her biri için ayrı bir `app/<slug>/` klasörü gerekiyordu;
        · kök seviyede tek bir catch-all route açmak ise ÇOK TEHLİKELİ —
          Next'in sıralaması `dosya sistemi → afterFiles rewrite` olduğu için
          kök catch-all `/dashboard`, `/login`, `/api/*` gibi EXPRESS'E giden
          yolları da yutar ve panel kırılır.
      Bu yüzden hepsi `danismanlik/`, `geo/`, `seo/` öneklerine taşındı ve
      yalnız ÜÇ açık rota var. Yeni rehber eklerken bu üç önekten birini
      kullan; kök seviyeye slug yazma.

   ⚠️ AYNI ARAMA NİYETİ = AYNI REHBER. `sss.ts`teki kuralın karşılığı burada:
      "ChatGPT'de nasıl görünürüm"in beş varyantı TEK rehbere bakıyor ve o
      rehberin içinde H2 bölümleri oluyor. Her soruya ayrı sayfa açmak
      kanibalizasyon üretir.

   ⚠️ İÇERİK SSS CEVAPLARIYLA ÇELİŞMEMELİ. Rehber, SSS'teki kısa cevabın
      uzun hâli; oradaki iddiayı büyütmez. SSS "kendi sitenizde anlatmanız
      yetmeyebiliyor" diyorsa rehber de garanti vermez. */

export type RehberBolum = {
  baslik: string;
  /** Her öğe bir paragraf. Liste istiyorsan `liste` kullan. */
  paragraflar?: string[];
  liste?: string[];
};

export type Rehber = {
  /** `<kategori>/<ad>` — URL'nin kendisi, baştaki `/` olmadan. */
  slug: string;
  kategori: "danismanlik" | "geo" | "seo";
  baslik: string;
  /** Meta açıklaması. 160 karakteri aşma. */
  ozet: string;
  /** Giriş paragrafları — H1'in hemen altında. */
  giris: string[];
  bolumler: RehberBolum[];
  /** Sayfanın sonundaki "şunu da oku" bağlantıları (slug listesi). */
  ilgili?: string[];
  guncelleme: string;
};

export const REHBERLER: Rehber[] = [
  {
    slug: "geo/chatgptte-nasil-gorunulur",
    kategori: "geo",
    baslik: "ChatGPT'de nasıl görünülür?",
    ozet:
      "ChatGPT cevaplarında markanızın anılması için gereken üç koşul: tarayıcı erişimi, dizine girmiş sayfalar ve bağımsız kaynaklarda geçen bir ad.",
    giris: [
      "Bu sayfada, bir markanın ChatGPT yanıtlarında anılması için gerçekten gereken şeyleri sırayla anlatıyoruz. Kesin bir yöntem yok; modelin cevabı nasıl kurduğu üzerinde tam kontrolü olan kimse yok. Ama görünmemenin sebepleri büyük ölçüde bilinen ve kontrol edilebilir sebepler.",
      "Aşağıdakileri tahmin ederek değil, tek tek kontrol ederek ilerleyin.",
    ],
    bolumler: [
      {
        baslik: "1. Tarayıcınız engelli mi?",
        paragraflar: [
          "En sinsi hata bu. Sitenizin robots.txt dosyası OpenAI'nin tarayıcılarını engelliyorsa, sayfalarınız Google'da sorunsuz görünmeye devam eder ama ChatGPT tarafında hiç okunmaz. Engel çoğu zaman bilerek konmuyor: bir eklenti, bir tema ya da eski bir güvenlik ayarı ekliyor.",
          "Kontrol etmesi kolay. Tarayıcınıza sitenizin adresini yazıp sonuna /robots.txt ekleyin ve şu isimleri arayın: GPTBot, OAI-SearchBot, ChatGPT-User. Bunların Disallow satırında geçmemesi gerekiyor.",
        ],
        liste: [
          "GPTBot — modelin eğitim ve tarama trafiği",
          "OAI-SearchBot — ChatGPT içindeki arama",
          "ChatGPT-User — kullanıcı bir bağlantıyı açtığında",
        ],
      },
      {
        baslik: "2. Sayfalarınız dizine girmiş mi?",
        paragraflar: [
          "Yapay zekâ motorları, cevaplarının önemli bir kısmını klasik arama altyapısından besleniyor. Sayfanız Google'da dizine girmemişse, o sayfadaki bilgi bir yanıtın içine girme şansını büyük ölçüde kaybediyor.",
          "Search Console'da URL İnceleme aracıyla önemli sayfalarınızı tek tek kontrol edin. \"Dizine eklendi\" görmüyorsanız, GEO'dan önce çözmeniz gereken şey budur.",
        ],
      },
      {
        baslik: "3. Adınız başka yerlerde geçiyor mu?",
        paragraflar: [
          "Bu, çoğu markanın gözden kaçırdığı kısım. Modeller bir soruya cevap verirken ağırlıklı olarak üçüncü taraf içeriğe dayanıyor: sektör listeleri, haber ve blog içerikleri, forum tartışmaları, harita ve işletme kayıtları, karşılaştırma yazıları.",
          "Yani kendi sitenizde \"biz şunu yapıyoruz\" demeniz tek başına yetmeyebiliyor. Adınızın sizin kontrolünüzde olmayan kaynaklarda geçmesi, bir yanıtta anılma olasılığını doğrudan etkiliyor.",
          "Burada yapılabilecek en somut iş, işletme kayıtlarınızı eksiksiz doldurmak ve sektörünüzde gerçekten okunan yerlerde adınızın geçmesini sağlamak. Bunun kısa yolu yok ve satın alınabilir bir şey de değil.",
        ],
      },
      {
        baslik: "4. İçeriğiniz alıntılanabilir biçimde mi?",
        paragraflar: [
          "Bir model, cevabın içine koyacağı bilgiyi net cümlelerden çıkarır. Sayfanız bir soruyu doğrudan cevaplıyorsa alıntılanma şansı, aynı bilgiyi pazarlama diline gömen bir sayfadan yüksektir.",
          "Pratik karşılığı: sayfanın başında sorunun cevabını verin, sonra ayrıntıya inin. Fiyat, kapsam, süre, konum gibi somut bilgileri metnin içinde açıkça yazın.",
        ],
      },
      {
        baslik: "5. Yapısal veri ekleyin",
        paragraflar: [
          "JSON-LD işaretlemesi, sayfanın ne anlattığını çıkarımla bulma yükünü ortadan kaldırıyor. Belirsizlik azaldıkça alıntılanma olasılığı artıyor.",
          "En azından kuruluş bilgisi (Organization), hizmet ya da ürün tanımı ve varsa konum bilgisi işaretlenmeli. llms.txt dosyası da aynı işi düz metinle yapıyor: sitenin ne olduğunu ve hangi sayfaların önemli olduğunu tek dosyada söylüyor.",
        ],
      },
      {
        baslik: "Ne kadar sürede sonuç görülür?",
        paragraflar: [
          "Dürüst cevap: değişken. Bir engeli kaldırmak (robots.txt) günler içinde etkisini gösterebilir; bağımsız kaynaklarda adınızın geçmeye başlaması aylar sürebilir.",
          "Bu yüzden değişimi ölçmeden \"iyileşti\" demenin bir anlamı yok. Aynı soruları düzenli aralıklarla sorup cevapları karşılaştırmak, tek doğrulanabilir yöntem.",
        ],
      },
    ],
    ilgili: ["geo/yapay-zeka-gorunurlugu", "seo/seo-ve-geo"],
    guncelleme: "2026-08-08",
  },

  {
    slug: "seo/seo-ve-geo",
    kategori: "seo",
    baslik: "SEO ve GEO farkı nedir?",
    ozet:
      "SEO sizi sonuç listesine sokar, GEO cevabın içine. İkisi rakip değil; GEO, SEO'nun üstüne binen bir katman.",
    giris: [
      "Bu iki kısaltma sık karıştırılıyor ve \"GEO, SEO'nun yerini alıyor\" gibi bir izlenim yayılıyor. Doğru değil. Aralarındaki fark, hedefledikleri ekranda.",
    ],
    bolumler: [
      {
        baslik: "Temel fark",
        paragraflar: [
          "SEO, arama sonuç sayfasındaki sıralamayı hedefler. Kullanıcı bir liste görür, tıklar, sitenize gelir. Onuncu sıradaysanız bile bir şansınız vardır; kullanıcı aşağı iner ve sizi bulabilir.",
          "GEO ise cevabın kendisini hedefler. Kullanıcı liste görmez; tek bir üretilmiş cevap okur ve o cevapta birkaç marka anılır. O cevapta yoksanız ikinci sayfa diye bir yer de yoktur.",
        ],
      },
      {
        baslik: "Neden birbirinin yerine geçmiyorlar",
        paragraflar: [
          "Yapay zekâ motorları cevaplarını sıfırdan uydurmuyor; büyük ölçüde taranmış ve dizine girmiş içerikten kuruyorlar. Yani SEO'nun ürettiği altyapı, GEO'nun hammaddesi.",
          "Tersten bakınca da aynı: teknik olarak kusursuz ama hiçbir soruyu net cevaplamayan bir site, arama sonuçlarında görünüp yanıtlarda anılmayabilir.",
        ],
      },
      {
        baslik: "Pratikte ne değişiyor",
        liste: [
          "Ölçüm birimi değişiyor: sıralama yerine anılma ve kaynak gösterilme.",
          "Hedef sorgu değişiyor: anahtar kelime yerine insanların gerçekten sorduğu tam cümle.",
          "Rakip tanımı değişiyor: aynı sonuç sayfasındakiler değil, aynı cevapta anılanlar.",
          "Her motor ayrı davranıyor: ChatGPT sizi önerirken Gemini önermeyebiliyor.",
        ],
      },
      {
        baslik: "AEO nereye giriyor",
        paragraflar: [
          "AEO (Answer Engine Optimization) çoğu zaman GEO ile aynı şeyi anlatmak için kullanılıyor. Aralarında ince bir vurgu farkı var: AEO daha çok doğrudan cevap kutularına, GEO ise üretken motorların kurduğu cevaplara odaklanıyor.",
          "Pratikte yapılan işler büyük ölçüde örtüşüyor. Terim tartışmasına girmeden aynı soruyu sormak yeterli: cevabın içinde miyiz?",
        ],
      },
      {
        baslik: "Hangisine önce başlanmalı",
        paragraflar: [
          "Siteniz dizine girmiyorsa ya da tarayıcılar engelliyse önce o. Bunlar çözülmeden GEO çalışması boşa gider.",
          "Temel sağlamsa ikisi paralel yürür. GEO ayrı bir departman değil; ölçtüğünüz şeye bir boyut eklemek.",
        ],
      },
    ],
    ilgili: ["geo/chatgptte-nasil-gorunulur", "seo/topical-authority"],
    guncelleme: "2026-08-08",
  },

  {
    slug: "seo/topical-authority",
    kategori: "seo",
    baslik: "Topical authority nedir, nasıl kurulur?",
    ozet:
      "Bir konuda derinlik kurmak, tek tek anahtar kelime kovalamaktan neden daha sağlam: konu otoritesinin pratik karşılığı.",
    giris: [
      "Topical authority, bir sitenin belirli bir konuda ne kadar kapsamlı ve tutarlı olduğunu anlatan bir kavram. Resmî bir puan değil; arama motorlarının ve yapay zekâ motorlarının kaynak seçerken davrandığı yönü tarif ediyor.",
    ],
    bolumler: [
      {
        baslik: "Neden tek tek anahtar kelime yetmiyor",
        paragraflar: [
          "Bir konunun tek bir sorusunu cevaplayan sayfa, o soruya özel bir yanıt verir ve orada kalır. Aynı konunun on farklı sorusunu birbirine bağlı biçimde cevaplayan bir site ise o konunun tamamında kaynak hâline gelir.",
          "Fark özellikle yapay zekâ cevaplarında belirginleşiyor: model bir konuda kaynak ararken, o konuyu bir bütün olarak ele alan siteleri daha güvenilir bir bağlam olarak kullanıyor.",
        ],
      },
      {
        baslik: "Nasıl kurulur",
        liste: [
          "Konuyu seçin ve daraltın. \"Dijital pazarlama\" değil, gerçekten hizmet verdiğiniz dar alan.",
          "O konudaki gerçek soruları toplayın — müşteri e-postaları, satış görüşmeleri, destek kayıtları.",
          "Her soruyu ayrı ayrı değil, arama niyetine göre gruplayın. Aynı niyetin beş varyantı tek sayfaya bakar.",
          "Sayfaları birbirine bağlayın. Bağlantısız duran içerik yığını otorite kurmuyor.",
          "Eskiyen sayfaları güncelleyin. Tarihsiz duran içerik zamanla değer kaybediyor.",
        ],
      },
      {
        baslik: "Kanibalizasyon tuzağı",
        paragraflar: [
          "Sayfa sayısını artırmak cazip görünüyor ama aynı arama niyetine hizmet eden birden çok sayfa açmak birbirlerini zayıflatıyor. Motor hangisini göstereceğine karar veremiyor ve ikisi de kaybediyor.",
          "Bu sitede uyguladığımız kural şu: aynı niyet, tek sayfa. Varyantlar o sayfanın içinde başlık olarak yaşıyor.",
        ],
      },
      {
        baslik: "Nasıl ölçülür",
        paragraflar: [
          "Konu otoritesinin doğrudan bir göstergesi yok. Dolaylı olarak takip edilebilecek şeyler var: o konudaki sorularda kaç farklı sayfanızın görünmeye başladığı, yapay zekâ cevaplarında konu adıyla birlikte anılıp anılmadığınız ve aynı konudaki sorularda rakiplerin yerinizi alıp almadığı.",
          "Tek bir sayıya indirgemeye çalışmayın; eğilim, anlık değerden daha bilgilendirici.",
        ],
      },
    ],
    ilgili: ["seo/seo-ve-geo", "seo/semantik-seo"],
    guncelleme: "2026-08-08",
  },

  /* ⚠️⚠️ BLOG'DAKİ KONUK YAZIYLA AYNI KONU — İKİSİ FARKLI İŞ YAPIYOR, BİRLEŞTİRME
     ya da üçüncüsünü açma. `/blog/geo-nedir` (Alper Batuhan Yılmaz) kavramı
     GENİŞ anlatan tarihli bir yazı; burası SSS'ten gelen iki somut soruya
     cevap veren kalıcı başvuru metni — özellikle "ne kadar sürede sonuç"
     sorusu blogda hiç yok. İkisi birbirine bağlı. */
  {
    slug: "geo/geo-nedir",
    kategori: "geo",
    baslik: "GEO nedir ve ne zaman sonuç verir?",
    ozet:
      "GEO'nun tanımı, klasik SEO'dan ayrıldığı nokta ve gerçekçi bir zaman çizelgesi — neyin haftalar, neyin aylar sürdüğü.",
    giris: [
      "GEO (Generative Engine Optimization), bir markanın yapay zekâ tarafından üretilen cevaplarda anılma, kaynak gösterilme ve önerilme ihtimalini artırma çalışmasıdır.",
      "En sık sorulan ikinci soru ise şu: ne zaman sonuç görürüm? Dürüst cevap, tek bir süre olmadığı — çünkü işin farklı parçaları farklı hızda çalışıyor.",
    ],
    bolumler: [
      {
        baslik: "Tek cümlelik tanım",
        paragraflar: [
          "Klasik arama sizi bir listeye sokar; kullanıcı tıklar, sitenize gelir. Üretken motorlarda liste yoktur: kullanıcı tek bir cevap okur. GEO, o cevabın içinde olmayı hedefler.",
          "Bu yüzden ölçü birimi de değişir. Sıralama yerine anılma, tıklama yerine kaynak gösterilme konuşulur.",
        ],
      },
      {
        baslik: "Neyin ne kadar sürdüğü",
        paragraflar: [
          "Aşağıdaki aralıklar bizim çalışma deneyimimizden; garanti değil, beklenti çerçevesi. Sitenizin mevcut durumu bu süreleri iki yöne de kaydırabilir.",
        ],
        liste: [
          "Teknik engellerin kalkması (robots.txt, dizine girme): günler. Etkisi hemen değil, ama olmadan diğer hiçbir şey ölçülemez.",
          "Yapısal sinyallerin yayına alınması (schema, llms.txt): günler. Motorların bunu görmesi taramaya bağlı.",
          "İçeriğin yeniden taranması: haftalar. Motorların çoğu sabit bir takvimle çalışmıyor.",
          "Cevaplarda görünmeye başlama: genelde haftalar, bazen aylar. Rekabetin yoğun olduğu sorularda daha uzun.",
          "Site dışı otorite (üçüncü taraf kaynaklarda anılma): aylar. En yavaş ama en kalıcı parça.",
        ],
      },
      {
        baslik: "Neden tek bir tarih verilemiyor",
        paragraflar: [
          "Yapay zekâ cevapları sabit bir sıralama tablosu gibi davranmıyor. Aynı soru aynı gün iki kez sorulduğunda farklı cevap gelebiliyor; model sürümü değiştiğinde de öyle.",
          "Bu yüzden \u201Cşu tarihte birinci olursunuz\u201D diyen bir teklif, işin nasıl çalıştığını yanlış anlatıyor demektir. Ölçülebilir olan şey eğilim: aynı soru setini düzenli sorup anılma oranının yönünü izlemek.",
        ],
      },
      {
        baslik: "Ne zaman GEO'ya başlamamalı",
        liste: [
          "Siteniz dizine girmiyorsa: önce o. GEO çalışması ölçülemez hâle gelir.",
          "AI tarayıcıları robots.txt ile engelliyse: önce engeli kaldırın.",
          "Sitede cevaplanacak içerik yoksa: motorun alıntılayacağı bir şey olmadan görünürlük kurulamaz.",
        ],
      },
    ],
    ilgili: ["seo/seo-ve-geo", "geo/chatgptte-nasil-gorunulur", "geo/ai-share-of-voice"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "geo/yapay-zeka-gorunurlugu",
    kategori: "geo",
    baslik: "Yapay zekâ görünürlüğü nasıl ölçülür?",
    ozet:
      "ChatGPT, Gemini ve Perplexity'de görünürlüğü ölçmenin yöntemi, tek seferlik kontrolün neden yetmediği ve backlink'in bu işteki yeri.",
    giris: [
      "\u201CGörünüyor muyuz?\u201D sorusunun tek bir ekranda okunabilecek cevabı yok. Klasik aramada sıralama tek ve sabittir; üretken motorlarda cevap her seferinde yeniden üretilir.",
      "Bu yüzden ölçüm, tek bir bakış değil tekrarlanan bir işlem olmak zorunda.",
    ],
    bolumler: [
      {
        baslik: "Ölçümün üç bileşeni",
        liste: [
          "Soru seti: sektörünüzde gerçekten sorulan, satın alma niyeti taşıyan tam cümleler. Anahtar kelime değil, soru.",
          "Motor seti: aynı soruyu birden çok motora sormak. ChatGPT sizi önerirken Gemini hiç anmayabiliyor.",
          "Tekrar: aynı ölçümü düzenli aralıklarla yinelemek. Tek seferlik sonuç gürültüden ayrılamıyor.",
        ],
      },
      {
        baslik: "Neden tek kontrol yetmiyor",
        paragraflar: [
          "Modeller aynı soruya farklı zamanlarda farklı cevap verebiliyor. Bir kez göründüğünüzü görmek \u201Cgörünüyoruz\u201D demek değil; bir kez görünmemek de \u201Cgörünmüyoruz\u201D demek değil.",
          "Anlamlı olan dağılım: on ölçümün kaçında anıldınız. Bu yüzden önce/sonra karşılaştırması ancak aynı soru seti ve aynı motor setiyle yapıldığında geçerli.",
        ],
      },
      {
        baslik: "Motor seti sabit kalmalı",
        paragraflar: [
          "Ölçümler arasında motor setini değiştirirseniz skorlar kıyaslanamaz hâle gelir. Bir motorun kotası bittiği için ölçümden düşmesi bile skoru düşürür — bu gerçek bir gerileme değildir.",
          "Skorda ani bir düşüş gördüğünüzde ilk sorulacak soru şu olmalı: ölçülen motor seti değişti mi?",
        ],
      },
      {
        baslik: "Backlink ve dijital PR bu işte nerede",
        paragraflar: [
          "Doğrudan bir sıralama faktörü gibi düşünmek yanlış olur, ama tamamen alakasız da değil. Üretken motorlar cevaplarını büyük ölçüde üçüncü taraf kaynaklardan kuruyor.",
          "Yani kendi sitenizde \u201Cbiz şunu yapıyoruz\u201D demeniz tek başına yetmeyebiliyor; adınızın sizin kontrolünüzde olmayan yerlerde geçmesi işe yarıyor. Dijital PR'ın buradaki değeri backlink'in kendisinden çok, marka adının güvenilir bağlamlarda anılması.",
        ],
      },
    ],
    ilgili: ["geo/ai-share-of-voice", "geo/chatgptte-nasil-gorunulur", "geo/geo-nedir"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "geo/google-ai-overviews",
    kategori: "geo",
    baslik: "Google AI Overviews'da nasıl görünülür?",
    ozet:
      "AI Overviews'ın klasik aramadan farkı, kaynak seçme biçimi ve Google-Extended izninin neden ayrı bir konu olduğu.",
    giris: [
      "AI Overviews, Google'ın arama sonuçlarının üstüne koyduğu üretilmiş özet. Kullanıcı çoğu zaman hiçbir sonuca tıklamadan cevabını orada alıyor.",
      "Buradaki görünürlük klasik sıralamayla aynı şey değil — ama ondan tamamen bağımsız da değil.",
    ],
    bolumler: [
      {
        baslik: "İlk sırada olmak yetmiyor",
        paragraflar: [
          "AI Overviews kaynaklarını yalnız ilk sıradaki sayfadan seçmiyor; birden çok kaynağı harmanlayıp özet üretiyor. Bu yüzden onuncu sıradaki bir sayfa özette anılabilirken birinci sıradaki anılmayabiliyor.",
          "Tersi de geçerli: aramada hiç görünmeyen bir site özette de görünmüyor. Dizine girmek hâlâ ön koşul.",
        ],
      },
      {
        baslik: "Google-Extended ayrı bir izin",
        paragraflar: [
          "Google'ın üretken yüzeyleri için `Google-Extended` adında ayrı bir tarayıcı izni var. Bunu robots.txt'te engellemek klasik arama sıralamanızı etkilemiyor — ama üretken cevaplarda kaynak olarak kullanılma ihtimalinizi düşürüyor.",
          "Bu ayrım sık atlanıyor çünkü belirti vermiyor: trafik düşmez, sıralama değişmez, panelde uyarı çıkmaz. Yalnız özetlerde yoksunuz.",
        ],
      },
      {
        baslik: "Özete girme ihtimalini artıran şeyler",
        liste: [
          "Soruyu doğrudan cevaplayan kısa bölümler — özet, alıntılanabilir parçalar arıyor.",
          "Net tanımlar: bir kavramı bağlamdan koparıldığında da anlaşılır biçimde açıklamak.",
          "Yapısal işaretleme: sayfanın neyi anlattığını makineye söylemek.",
          "Tazelik: güncellenmeyen içerik, aynı konudaki yeni içeriğe yeniliyor.",
        ],
      },
      {
        baslik: "Ölçmesi neden zor",
        paragraflar: [
          "AI Overviews her sorguda çıkmıyor ve aynı sorguda her kullanıcıya aynı biçimde görünmüyor. Search Console da özet içindeki anılmayı ayrı bir metrik olarak vermiyor.",
          "Pratikte yapılabilecek şey, hedef soruları düzenli olarak elle ya da otomatik sorup özetin içeriğini kaydetmek. Tek seferlik bir kontrol burada da yeterli değil.",
        ],
      },
    ],
    ilgili: ["geo/yapay-zeka-gorunurlugu", "geo/geo-nedir", "seo/seo-ve-geo"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "geo/entity-optimization",
    kategori: "geo",
    baslik: "Schema markup GEO'ya yardımcı olur mu?",
    ozet:
      "Yapısal veri ne yapar, ne yapmaz; hangi şemalar gerçekten işe yarar ve yanlış kurulan şemanın neden hiç şema olmamasından kötü olduğu.",
    giris: [
      "Kısa cevap: yardımcı olur, ama tek başına yeterli değil. Schema markup, sayfanızın ne anlattığını makineye tahmin ettirmek yerine doğrudan söylemenin yolu.",
      "Uzun cevap, hangi şemanın ne işe yaradığını ve nerede yanlış kurulduğunu bilmekle ilgili.",
    ],
    bolumler: [
      {
        baslik: "Yapısal veri ne yapıyor",
        paragraflar: [
          "Bir motor sayfanızı okurken menüler, çerez bantları ve pazarlama metinleri arasından anlamı çıkarmak zorunda. Yapısal veri bu işi kısaltıyor: \u201Cbu bir soru-cevap sayfası\u201D, \u201Cbu bir makale, yazarı şu, tarihi bu\u201D diye açıkça söylüyor.",
          "Etkisi ölçülmesi zor ama yönü belli: makine okunur bağlam, tahmine dayalı çıkarımdan daha güvenilir.",
        ],
      },
      {
        baslik: "Pratikte en çok işe yarayanlar",
        liste: [
          "`Organization` — markayı bir varlık olarak tanımlar. Motorlar \u201Cbu marka kimdir\u201D sorusunu varlık grafiğinden cevaplıyor.",
          "`FAQPage` — soru-cevap yapısını doğrudan alıntılanabilir hâle getirir.",
          "`Article` — tarihli içeriğe yayın ve güncelleme tarihi kazandırır; tarihsiz içerik tazelik sıralamasında geriye düşer.",
          "`BreadcrumbList` — sayfanın site içindeki yerini anlatır.",
          "`sameAs` — markanın doğrulanmış profillerini bağlar; varlık eşleştirmesinin en değerli alanı.",
        ],
      },
      {
        baslik: "Yanlış şema, hiç şemadan kötüdür",
        paragraflar: [
          "Şemadaki bilgi ile sayfada görünen bilgi aynı olmak zorunda. Farklıysa motorlar yapısal veriyi yok sayıyor; bilerek yapıldığı düşünülürse daha ağır sonuçları da olabiliyor.",
          "En sık görülen iki hata: sayfada olmayan bir fiyatı şemaya yazmak ve her sayfaya ana sayfanın canonical'ını basmak. İkisi de ekranda hiçbir belirti vermiyor — yalnız kaynakta yanlış.",
        ],
      },
      {
        baslik: "Şema tek başına yeterli değil",
        paragraflar: [
          "Yapısal veri, olmayan bir içeriği var göstermiyor. Sayfada cevap yoksa şema o cevabı üretmiyor.",
          "Sıralama da vaat etmiyor. Doğru kurulmuş şema, iyi içeriğin anlaşılmasını kolaylaştıran bir katman — içeriğin kendisi değil.",
        ],
      },
    ],
    ilgili: ["geo/llms-txt", "seo/entity-based-seo", "geo/geo-nedir"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "geo/llms-txt",
    kategori: "geo",
    baslik: "llms.txt GEO için gerekli mi?",
    ozet:
      "llms.txt'in ne olduğu, faydasının nerede bittiği, en büyük tuzağı ve yapılacaklar listesinde kaçıncı sırada olduğu.",
    giris: [
      "llms.txt, sitenin köküne konan düz bir metin dosyası. Amacı basit: siteyi okuyan bir dil modeline bu sitenin ne olduğunu ve hangi sayfaların önemli olduğunu doğrudan söylemek.",
      "Gerekli mi? Zorunlu değil. Faydalı mı? Sınırlı ama gerçek — yeter ki sıralamada doğru yere konsun.",
    ],
    bolumler: [
      {
        baslik: "Ne yapıyor",
        paragraflar: [
          "Bir model sitenizi okurken menüler, pazarlama metinleri ve gezinme öğeleri arasından anlamı çıkarmak zorunda kalıyor. llms.txt bu işi kısaltıyor: markanın ne yaptığını, kimlere hizmet ettiğini ve önemli sayfaları tek yerde düz metin olarak veriyor.",
          "Yapısal veriye benziyor ama okunması ve yazması çok daha kolay. İkisi birbirinin alternatifi değil, farklı katmanlar.",
        ],
      },
      {
        baslik: "Ne yapmıyor",
        liste: [
          "Zorunlu bir standart değil. Motorların hepsi okumak zorunda değil ve okuyanların ne kadar ağırlık verdiği bilinmiyor.",
          "Sıralama vaadi taşımıyor. Dosyayı koyduğunuz için bir cevapta anılmaya başlamıyorsunuz.",
          "İçeriğin yerini almıyor. Sitede olmayan bir şeyi llms.txt'e yazmak onu doğru yapmıyor.",
          "Engeli aşmıyor. robots.txt tarayıcıyı engelliyorsa llms.txt zaten okunmuyor.",
        ],
      },
      {
        baslik: "En büyük tuzak: eskimesi",
        paragraflar: [
          "llms.txt bir kez yazılıp unutulan dosyaların başında geliyor. Fiyat değişiyor, sayfa adresleri değişiyor, yeni hizmet ekleniyor; dosya olduğu gibi kalıyor.",
          "Sonuç hiç dosya olmamasından kötü: modele yanlış bilgi veriyorsunuz ve o yanlış bilgi cevaba girebiliyor. Dosyayı sitenizdeki gerçek sayfa listesiyle düzenli karşılaştırın.",
        ],
      },
      {
        baslik: "Sıradaki yeri",
        paragraflar: [
          "Yazması yarım saat süren, bakımı ihmal edilirse zararlı olabilen, faydası ölçülmesi zor ama makul bir dosya.",
          "Yapılacaklar listesinde robots.txt kontrolünden ve sayfaların dizine girmesinden sonra gelir. İkisi tamamsa eklemek mantıklı; değilse önce onlar.",
        ],
      },
    ],
    ilgili: ["geo/entity-optimization", "geo/chatgptte-nasil-gorunulur", "geo/geo-nedir"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "geo/ai-share-of-voice",
    kategori: "geo",
    baslik: "SEO ve GEO hangi metriklerle ölçülür?",
    ozet:
      "İki alanın metrikleri neden aynı olamaz, AI tarafında neyin sayılabildiği ve hangi sayının anlamlı olmadığı.",
    giris: [
      "SEO'nun metrikleri oturmuş: sıralama, gösterim, tıklama, oturum. GEO tarafında böyle bir standart henüz yok ve bu, sayı uydurmanın kolay olduğu bir alan yaratıyor.",
      "Aşağıdakiler bizim ölçtüklerimiz ve neyi ölçmediğimiz.",
    ],
    bolumler: [
      {
        baslik: "SEO tarafında ölçülenler",
        liste: [
          "Sıralama: hedef sorgularda kaçıncı sıradasınız.",
          "Gösterim ve tıklama: Search Console'dan gelen ham sayılar.",
          "Dizine girme: kaç sayfanız gerçekten dizinde.",
          "Teknik sağlık: taranabilirlik, hız, mobil uyum.",
        ],
      },
      {
        baslik: "GEO tarafında ölçülebilenler",
        liste: [
          "Anılma oranı: belirlenmiş soru setinin kaçında markanız cevapta geçiyor.",
          "Kaynak gösterilme: cevabın altında siteniz kaynak olarak veriliyor mu.",
          "Motor bazında dağılım: hangi motorda görünüyorsunuz, hangisinde yoksunuz.",
          "Zaman içindeki eğilim: aynı soru setiyle tekrarlanan ölçümlerin yönü.",
          "Rakip karşılaştırması: aynı cevapta kimler anılıyor.",
        ],
      },
      {
        baslik: "Anlamlı olmayan sayılar",
        paragraflar: [
          "Tek seferlik bir ölçümden çıkarılan yüzde anlamlı değil. Modeller aynı soruya farklı zamanlarda farklı cevap veriyor; tek bakış gürültüden ayrılamıyor.",
          "Motor seti değişmişken yapılan karşılaştırma da anlamlı değil. Bir motor ölçümden düştüğünde skor düşer, ama bu gerçek bir gerileme değildir.",
          "\u201CAI görünürlük skoru\u201D gibi tek bir rakam, nasıl hesaplandığı açıklanmadığında hiçbir şey söylemiyor. Sorulacak soru: hangi sorular, hangi motorlar, kaç tekrar?",
        ],
      },
      {
        baslik: "Önce/sonra karşılaştırmasının şartı",
        paragraflar: [
          "Geçerli bir önce/sonra için üç şeyin sabit kalması gerekir: soru seti, motor seti ve tekrar sayısı. Üçünden biri değişmişse karşılaştırma karşılaştırma değildir.",
          "Bu yüzden \u201Cgörünürlüğünüz arttı\u201D iddiasına, ölçüm koşulları açıklanmadan temkinli yaklaşın — bizimki de dâhil.",
        ],
      },
    ],
    ilgili: ["geo/yapay-zeka-gorunurlugu", "geo/geo-nedir", "seo/seo-ve-geo"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "seo/semantik-seo",
    kategori: "seo",
    baslik: "Semantik SEO nedir, GEO için içerik nasıl yazılır?",
    ozet:
      "Anahtar kelime yerine anlam ve bağlam üzerine kurulu yazım; SEO uyumlu içerikle GEO uyumlu içeriğin gerçek farkı.",
    giris: [
      "Semantik SEO, bir sayfayı tek bir anahtar kelimeye göre değil, o kelimenin ait olduğu anlam ağına göre kurmak demek. Motorlar uzun süredir kelime eşleşmesinden çok kavram ilişkisi okuyor.",
      "Üretken motorlarda bu daha da belirleyici hâle geliyor: cevabı kuran sistem, kelimeyi değil ilişkileri topluyor.",
    ],
    bolumler: [
      {
        baslik: "Kelime eşleşmesinden anlam ağına",
        paragraflar: [
          "Eski yaklaşım bir sayfayı bir sorguya kilitliyordu: hedef kelime başlıkta, ilk paragrafta, birkaç ara başlıkta. Bugün bu tek başına ne sıralama getiriyor ne de alıntı.",
          "Semantik yaklaşım, konunun çevresindeki soruları da kapsıyor: kavramın tanımı, ne işe yaradığı, nerede kullanıldığı, nasıl ölçüldüğü, neyle karıştırıldığı. Motor bu bütünü gördüğünde sayfayı bir konunun kaynağı sayıyor.",
        ],
      },
      {
        baslik: "SEO uyumlu içerik ile GEO uyumlu içeriğin farkı",
        paragraflar: [
          "SEO uyumlu içerik tıklama kazanmayı hedefler: başlık merak uyandırır, cevap sayfanın içine yayılır, kullanıcı sitede kalır.",
          "GEO uyumlu içerik alıntılanmayı hedefler: cevap erken verilir, bölümler bağlamdan koparıldığında da anlamlıdır, sayılar kaynaklıdır. Bir motorun tek bir paragrafı alıp cevabına koyabilmesi gerekir.",
          "İkisi çelişmiyor ama aynı da değil. Merak uyandırmak için cevabı sona saklayan bir yazı, alıntılanma ihtimalini düşürüyor.",
        ],
      },
      {
        baslik: "Pratikte ne yapılır",
        liste: [
          "Tanım-önce cümle: bölümün ilk cümlesi kavramı tanımlasın.",
          "Soru biçiminde ara başlıklar: motorlar soruyla eşleştiriyor.",
          "Kendi kendine yeten paragraflar: bağlamdan koparıldığında da anlaşılsın.",
          "Kaynaklı sayı: rakam verirken nereden geldiğini yaz; veremiyorsan rakamı verme.",
          "Özgün bilgi: kendi ölçümünüz, deneyiminiz, örneğiniz. Genel geçer tavsiye her yerde var.",
          "İlişkili kavramları da kapsa: aynı konunun çevresindeki soruları tek sayfada ya da birbirine bağlı sayfalarda topla.",
        ],
      },
      {
        baslik: "Sık yapılan hata",
        paragraflar: [
          "Semantik SEO'yu \u201Cdaha çok eş anlamlı kelime serpiştirmek\u201D sanmak. Kelime çeşitlendirmek anlam ağı kurmuyor; aynı şeyi farklı kelimelerle tekrar etmek sayfayı derinleştirmiyor.",
          "Ölçüsü şu: yazıyı okuyan biri o konuda başka bir soru sormak zorunda kalıyor mu? Kalıyorsa o soru da sayfada olmalı ya da açık biçimde bir başka sayfaya bağlanmalı.",
        ],
      },
    ],
    ilgili: ["seo/topical-authority", "seo/arama-niyeti", "seo/seo-ve-geo"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "seo/arama-niyeti",
    kategori: "seo",
    baslik: "Search intent (arama niyeti) nedir?",
    ozet:
      "Kullanıcının bir sorguyu yazarken gerçekte ne istediği, dört temel niyet türü ve niyeti yanlış okumanın maliyeti.",
    giris: [
      "Search intent, bir sorgunun arkasındaki gerçek amaç. Aynı kelimeyi yazan iki kişi farklı şey isteyebiliyor ve motor bu farkı okumaya çalışıyor.",
      "Niyeti yanlış okuyan bir sayfa, teknik olarak kusursuz olsa bile o sorguda görünmüyor.",
    ],
    bolumler: [
      {
        baslik: "Dört temel niyet",
        liste: [
          "Bilgi arayan: \u201CGEO nedir\u201D — bir şeyi öğrenmek istiyor, satın almak değil.",
          "Gezinme: \u201COkami giriş\u201D — belli bir yere gitmek istiyor.",
          "Ticari araştırma: \u201Cen iyi GEO ajansı\u201D — karşılaştırıyor, henüz satın almıyor.",
          "İşlem: \u201CGEO danışmanlığı fiyat\u201D — satın almaya hazır.",
        ],
      },
      {
        baslik: "Niyeti yanlış okumanın maliyeti",
        paragraflar: [
          "Bilgi arayan bir sorguya satış sayfasıyla cevap vermek, o sorguda hiç görünmemekle sonuçlanıyor. Motor kullanıcının öğrenmek istediğini biliyor ve satış sayfasını uygun bulmuyor.",
          "Tersi de olur: işlem niyetli bir sorguya uzun bir rehberle cevap vermek, kullanıcıyı fiyatı ararken kaybetmek demek.",
        ],
      },
      {
        baslik: "Niyet üretken motorlarda nasıl değişiyor",
        paragraflar: [
          "Bilgi arayan sorguların büyük kısmı artık cevabı üretken motorda alıp siteye hiç gelmiyor. Bu, o içeriğin değersizleştiği anlamına gelmiyor — ama başarı ölçüsü tıklama olmaktan çıkıyor, anılma oluyor.",
          "Ticari araştırma sorguları ise tam tersine daha kritik hâle geliyor: \u201Cen iyi X\u201D sorusuna verilen üretilmiş cevapta anılmak, bir listede onuncu sırada olmaktan çok daha değerli.",
        ],
      },
      {
        baslik: "Niyeti nasıl doğrularsınız",
        liste: [
          "Sorguyu motora sorun ve gelen cevabın türüne bakın: tanım mı, liste mi, karşılaştırma mı.",
          "Aynı sorguyu klasik aramada da sorun: ilk sonuçlar hangi tür sayfalar?",
          "Kendi sayfanızın o türe uyup uymadığını sorun. Uymuyorsa sayfa değil, hedef sorgu yanlış seçilmiş olabilir.",
        ],
      },
    ],
    ilgili: ["seo/semantik-seo", "seo/topical-authority", "geo/geo-nedir"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "seo/entity-based-seo",
    kategori: "seo",
    baslik: "Entity-Based SEO (varlık temelli SEO) nedir?",
    ozet:
      "Markayı bir kelime değil bir varlık olarak tanıtmak: varlık nedir, motorlar nasıl bağlantı kurar ve bunu güçlendirmek için ne yapılır.",
    giris: [
      "Varlık (entity), motorların dünyayı modellerken kullandığı birim: bir kişi, bir şirket, bir ürün, bir kavram. Kelimeden farkı, farklı yazımların aynı şeye işaret edebilmesi.",
      "Entity-based SEO, markanızın motorların varlık grafiğinde net ve doğru biçimde yer alması üzerine kurulu.",
    ],
    bolumler: [
      {
        baslik: "Kelime ile varlık arasındaki fark",
        paragraflar: [
          "\u201COkami\u201D bir kelime; hangi Okami olduğu belirsiz. Bir varlık olarak tanımlandığında ise kategorisi, hizmet alanı, kurucusu ve ilişkili konuları belli oluyor.",
          "Motorlar \u201Cbu marka kimdir\u201D sorusunu bu grafikten cevaplıyor. Tanım yoksa marka bağlamsız kalıyor ve cevaplarda yanlış temsil edilme ihtimali artıyor.",
        ],
      },
      {
        baslik: "Varlık netliğini kuran şeyler",
        liste: [
          "`Organization` yapısal verisi: ad, adres yerine hizmet bölgesi, logo, iletişim.",
          "`sameAs`: doğrulanmış profillerin bağlanması. Varlık eşleştirmesinin en değerli alanı burası.",
          "Tutarlı adlandırma: markanın her yerde aynı biçimde yazılması.",
          "Kategori netliği: markanın hangi işi yaptığının açıkça söylenmesi.",
          "Üçüncü taraf anılmalar: aynı bilginin başka kaynaklarda da doğrulanması.",
        ],
      },
      {
        baslik: "Sahte profil bağlamak zarar veriyor",
        paragraflar: [
          "`sameAs` alanına doğrulanmamış ya da başkasına ait profiller bağlamak, varlık eşleştirmesini bozuyor. Motor çelişkili bilgiyle karşılaştığında güveni düşürüyor.",
          "Doğru davranış, profil yoksa alanı boş bırakmak. Boş alan bilgi eksikliği; yanlış alan yanlış bilgi.",
        ],
      },
      {
        baslik: "En yavaş ama en kalıcı parça",
        paragraflar: [
          "Varlık otoritesi site içi düzenlemeyle tek başına kurulmuyor. Marka adının güvenilir üçüncü taraf kaynaklarda geçmesi, dizinlerde yer alması ve tutarlı biçimde anılması gerekiyor.",
          "Bu aylar süren bir iş ve kısayolu yok. Ama bir kez kurulduğunda tek bir algoritma değişikliğiyle kaybolmuyor.",
        ],
      },
    ],
    ilgili: ["geo/entity-optimization", "seo/topical-authority", "geo/yapay-zeka-gorunurlugu"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/yapay-zeka-danismanligi",
    kategori: "danismanlik",
    baslik: "Yapay zekâ danışmanlığı nedir, ne kazandırır?",
    ozet:
      "Kapsamın gerçekte ne olduğu, hangi sorulara cevap verdiği ve danışmanlığın yazılım geliştirmeden farkı.",
    giris: [
      "Yapay zekâ danışmanlığı, bir şirketin hangi işlerinde yapay zekâdan fayda göreceğini belirleyip yol haritası çıkarmak demek. Model eğitmek ya da yazılım yazmak zorunlu bir parçası değil.",
      "Kapsam genelde süreç incelemesi, kullanım alanı seçimi ve ölçüm planından oluşur.",
    ],
    bolumler: [
      {
        baslik: "Hangi sorulara cevap verir",
        liste: [
          "Hangi süreçlerimizde yapay zekâ gerçekten zaman ya da para kazandırır?",
          "Nereden başlamalıyız — en düşük riskli ve en hızlı sonuç veren yer neresi?",
          "Hazır bir araç mı yeterli, yoksa kendimize özel bir şey mi gerekiyor?",
          "Başarıyı neyle ölçeceğiz?",
          "Hangi işler yapay zekâya uygun değil?",
        ],
      },
      {
        baslik: "Danışmanlık ile geliştirme aynı şey değil",
        paragraflar: [
          "Danışmanlık kararı netleştirir, geliştirme onu inşa eder. İkisini aynı anda satın almak zorunda değilsiniz — hatta çoğu durumda önce karar, sonra inşa daha ucuza çıkıyor.",
          "Karar aşaması atlandığında en sık görülen sonuç şu: teknik olarak çalışan ama kimsenin kullanmadığı bir araç.",
        ],
      },
      {
        baslik: "Şirkete ne kazandırır",
        paragraflar: [
          "En somut kazanç, yanlış yatırımı önlemek. Bir kullanım alanının işe yaramayacağını üç haftada anlamak, altı ay geliştirdikten sonra anlamaktan çok ucuz.",
          "İkinci kazanç önceliklendirme: çoğu şirkette birden fazla makul fikir var ve hangisinin önce yapılacağı belirsiz. Ölçülebilir bir sıralama, tartışmayı bitiriyor.",
          "Üçüncüsü ölçüm altyapısı: \u201Cişe yaradı mı\u201D sorusunun cevabını en baştan tanımlamak. Bu tanımlanmadan yapılan işler sonradan savunulamıyor.",
        ],
      },
      {
        baslik: "Okami'nin bu addaki paketi neyi kapsıyor",
        paragraflar: [
          "Bizim \u201CYapay Zeka Danışmanlığı\u201D paketimiz işin görünürlük tarafını kapsıyor: markanızın yapay zekâ cevaplarında nasıl temsil edildiğini ölçmek ve bunu iyileştirmek.",
          "Genel kurumsal yapay zekâ dönüşümü (süreç otomasyonu, iç asistanlar) ayrı bir kapsam. Bu ayrımı baştan söylüyoruz ki beklenti yanlış kurulmasın.",
        ],
      },
    ],
    ilgili: ["danismanlik/yapay-zeka-stratejisi", "danismanlik/yapay-zeka-roi", "geo/geo-nedir"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/yapay-zeka-stratejisi",
    kategori: "danismanlik",
    baslik: "Yapay zekâ stratejisi nasıl oluşturulur?",
    ozet:
      "Dönüşüme nereden başlanır, hangi sırayla ilerlenir ve en sık yapılan başlangıç hatası.",
    giris: [
      "Yapay zekâ stratejisi, hangi işleri hangi sırayla ele alacağınızı ve neyi ölçeceğinizi tanımlayan belge. Uzun olması gerekmiyor; net olması gerekiyor.",
      "En sık yapılan hata teknolojiden başlamak: \u201Cbir asistan yapalım\u201D deyip hangi problemi çözdüğünü sonra düşünmek.",
    ],
    bolumler: [
      {
        baslik: "Nereden başlanmalı",
        paragraflar: [
          "Araçtan değil, tekrarlayan işten. Ekipte haftada birkaç saat yiyen, kuralları belli, çıktısı kontrol edilebilir bir iş arayın. İlk proje için en iyi aday budur.",
          "Kuralları belirsiz, hatası pahalı işler (hukuki karar, tıbbi değerlendirme, finansal onay) ilk proje olmamalı — orada yanlış çıktının maliyeti öğrenmenin maliyetinden yüksek.",
        ],
      },
      {
        baslik: "Sıra",
        liste: [
          "Tekrarlayan işleri listele ve harcanan süreyi ölç. Tahmin etme, ölç.",
          "Her biri için \u201Cyanlış çıktının maliyeti nedir\u201D sorusunu cevapla.",
          "Düşük risk + yüksek süre kesişimindeki bir işi seç.",
          "Başarı ölçüsünü ÖNCEDEN yaz: neyi, nasıl, kaç haftada ölçeceksin.",
          "Küçük başla, ölç, sonra genişlet.",
        ],
      },
      {
        baslik: "Stratejide olması gereken üç şey",
        liste: [
          "Kapsam: neyin dâhil, neyin dışarıda olduğu. Dışarıda kalanları yazmak dâhil olanları yazmak kadar önemli.",
          "Ölçüm: hangi sayı, hangi sıklıkla, kim tarafından.",
          "Durdurma kriteri: hangi sonuçta bu işten vazgeçeriz. Bu yazılmazsa hiçbir proje ölmüyor, sadece unutuluyor.",
        ],
      },
      {
        baslik: "Veri hazır değilse",
        paragraflar: [
          "\u201CÖnce veriyi toplayalım, sonra yapay zekâ yaparız\u201D yaklaşımı çoğu şirkette hiç bitmeyen bir bekleyişe dönüşüyor.",
          "Daha pratik yol, elinizdeki veriyle yapılabilecek en küçük işi seçip onu yapmak. Gerçek bir kullanım, hangi verinin eksik olduğunu tahminden çok daha net gösteriyor.",
        ],
      },
    ],
    ilgili: ["danismanlik/yapay-zeka-danismanligi", "danismanlik/yapay-zeka-otomasyonu", "danismanlik/yapay-zeka-roi"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/ai-agentlari",
    kategori: "danismanlik",
    baslik: "AI agent'ları işletmelerde nasıl kullanılır?",
    ozet:
      "Agent ile sohbet botu arasındaki fark, şirkete özel asistanın gerçekten mümkün olup olmadığı ve nerede işe yaramadığı.",
    giris: [
      "Agent, kendisine verilen bir hedefe ulaşmak için adım adım araç kullanabilen bir yapı. Sohbet botundan farkı, sadece cevap üretmeyip iş yapabilmesi: kayıt açmak, veri çekmek, e-posta taslağı hazırlamak gibi.",
      "Şirkete özel asistan geliştirmek mümkün — ama zor kısım sanılan yerde değil.",
    ],
    bolumler: [
      {
        baslik: "Agent ile sohbet botu farkı",
        paragraflar: [
          "Sohbet botu soruya cevap verir ve orada biter. Agent bir hedef alır, hangi adımları atacağına karar verir ve araçları çağırır.",
          "Bu fark, hata maliyetini de değiştiriyor: yanlış cevap veren bot rahatsız eder, yanlış işlem yapan agent zarar verir. Bu yüzden agent'larda \u201Cne yapabilir\u201D kadar \u201Cne yapamaz\u201D da tanımlanmalı.",
        ],
      },
      {
        baslik: "İşletmelerde işe yaradığı yerler",
        liste: [
          "İç bilgiye erişim: şirket dokümanlarına bağlı soru-cevap.",
          "Rutin belge hazırlama: teklif, özet, taslak yanıt.",
          "Veri toplama ve derleme: birden çok kaynaktan bilgi çekip tek yerde toplama.",
          "İzleme ve uyarı: bir durum değiştiğinde haber verme.",
        ],
      },
      {
        baslik: "Zor kısım model değil, bilginin güncelliği",
        paragraflar: [
          "Şirkete özel asistan kurmanın teknik tarafı bugün büyük ölçüde çözülmüş: hazır bir modele şirket dokümanları ve iç kurallar bağlanıyor.",
          "Asıl zorluk bilginin güncel tutulması ve yanlış yanıtların yakalanması. Altı ay güncellenmemiş bir doküman havuzuna bağlı asistan, eski bilgiyi kendinden emin biçimde söylüyor — ve kullanıcı bunu kontrol etmiyor.",
          "Bu yüzden kurulumdan çok bakım planı sorulmalı: dokümanları kim, hangi sıklıkla güncelleyecek?",
        ],
      },
      {
        baslik: "Nerede işe yaramıyor",
        liste: [
          "Kuralları yazılı olmayan işlerde: agent, kimsenin yazmadığı kuralı öğrenemiyor.",
          "Hatanın geri alınamadığı işlemlerde: ödeme, silme, resmî bildirim.",
          "Girdisi çok değişken, çıktısı doğrulanamayan işlerde.",
        ],
      },
    ],
    ilgili: ["danismanlik/llm-entegrasyonu", "danismanlik/yapay-zeka-otomasyonu", "danismanlik/yapay-zeka-stratejisi"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/yapay-zeka-otomasyonu",
    kategori: "danismanlik",
    baslik: "İşletmede yapay zekâ nerelerde kullanılabilir?",
    ozet:
      "Somut kullanım alanları, hangisinin hızlı sonuç verdiği ve otomasyona uygun olmayan işlerin ortak özelliği.",
    giris: [
      "Soru genelde \u201Cnerede kullanabiliriz\u201D diye geliyor ama daha iyi soru şu: hangi işimiz tekrarlıyor, kuralları belli ve çıktısı kontrol edilebilir?",
      "Bu üç şart aynı anda sağlanıyorsa otomasyon adayıdır.",
    ],
    bolumler: [
      {
        baslik: "Hızlı sonuç veren alanlar",
        liste: [
          "Metin üretimi ve düzenleme: teklif taslağı, ürün açıklaması, e-posta yanıtı.",
          "Özetleme: uzun belgelerden karar için gereken kısmı çıkarma.",
          "Sınıflandırma: gelen talepleri konuya göre ayırma.",
          "Bilgi çıkarma: faturadan, sözleşmeden, formdan alan okuma.",
          "İç arama: şirket dokümanlarında doğal dille arama.",
        ],
      },
      {
        baslik: "Yavaş ama değerli alanlar",
        paragraflar: [
          "Müşteri destek akışının tamamını devretmek, tahmin modelleri kurmak ya da karar destek sistemleri kurmak daha uzun süren işler. Bunlar veri kalitesine ve süreç disiplinine bağlı.",
          "İlk projede bunlardan birini seçmek, çoğu zaman ekibin yapay zekâya güvenini erken kaybetmesiyle sonuçlanıyor.",
        ],
      },
      {
        baslik: "Otomasyona uygun olmayan işlerin ortak özelliği",
        liste: [
          "Kuralları yazılı değil, \u201Cdeneyimle biliniyor\u201D.",
          "Her vakası birbirinden farklı, kalıp yok.",
          "Hatanın maliyeti öğrenmenin maliyetinden yüksek.",
          "Çıktıyı doğrulayacak bir ölçüt yok.",
        ],
      },
      {
        baslik: "Başlangıç için pratik ölçü",
        paragraflar: [
          "Bir işi otomatikleştirmeden önce onu bir kez elle, adım adım yazın. Yazamıyorsanız otomatikleştirilemez — çünkü kural yok, alışkanlık var.",
          "Yazabiliyorsanız o metin zaten spesifikasyonunuz oldu.",
        ],
      },
    ],
    ilgili: ["danismanlik/ai-agentlari", "danismanlik/yapay-zeka-stratejisi", "danismanlik/yapay-zeka-roi"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/llm-entegrasyonu",
    kategori: "danismanlik",
    baslik: "ChatGPT şirket süreçlerine entegre edilebilir mi?",
    ozet:
      "Entegrasyonun gerçekte ne anlama geldiği, veri gizliliği tarafında sorulacaklar ve kurulumdan sonra asıl işin ne olduğu.",
    giris: [
      "Kısa cevap: evet. Uzun cevap, \u201Centegrasyon\u201D kelimesinin çok farklı şeyleri anlatabilmesiyle ilgili.",
      "Ekibe hesap açmak da entegrasyon sayılıyor, kendi sistemlerinize API ile bağlamak da. İkisinin maliyeti ve riski aynı değil.",
    ],
    bolumler: [
      {
        baslik: "Üç farklı entegrasyon seviyesi",
        liste: [
          "Ekip kullanımı: kurumsal hesap, paylaşılan yönergeler. En hızlısı, en ucuzu.",
          "Bilgi bağlama: şirket dokümanlarını modele bağlamak, iç soru-cevap kurmak.",
          "Süreç bağlama: kendi yazılımınızdan API ile çağırmak — CRM'e, panele, iş akışına gömmek.",
        ],
      },
      {
        baslik: "Veri gizliliğinde sorulacaklar",
        liste: [
          "Gönderilen veri model eğitiminde kullanılıyor mu? Kurumsal planlarda genelde kullanılmıyor, ama yazılı olarak doğrulayın.",
          "Veri nerede işleniyor ve ne kadar saklanıyor?",
          "KVKK açısından hangi veri kategorisi gönderiliyor — kişisel veri var mı?",
          "Hangi verinin gönderilmeyeceği yazılı mı? Bu liste yoksa kimse uymuyor.",
        ],
      },
      {
        baslik: "Kurulumdan sonra asıl iş",
        paragraflar: [
          "Entegrasyonun teknik kısmı çoğu zaman en kolay kısım. Asıl iş, çıktının kalitesini zaman içinde izlemek ve bağlı dokümanları güncel tutmak.",
          "Bağlı bilgi eskidiğinde sistem sessizce yanlış cevap vermeye başlıyor — hata mesajı yok, sadece yanlış bilgi. Bu yüzden düzenli örnekleme yapılmalı: belirli sorular seçilip cevapların doğruluğu elle kontrol edilmeli.",
        ],
      },
      {
        baslik: "Ne zaman gerek yok",
        paragraflar: [
          "Kullanım hacminiz düşükse ve iş kritik değilse, ekip kullanımı seviyesinde kalmak çoğu zaman yeterli. API entegrasyonu bakım yükü getiriyor ve o yük hacim olmadan karşılığını vermiyor.",
        ],
      },
    ],
    ilgili: ["danismanlik/ai-agentlari", "danismanlik/yapay-zeka-otomasyonu", "danismanlik/yapay-zeka-danismanligi"],
    guncelleme: "2026-08-10",
  },

  {
    slug: "danismanlik/yapay-zeka-roi",
    kategori: "danismanlik",
    baslik: "Yapay zekâ yatırımının geri dönüşü nasıl ölçülür?",
    ozet:
      "Hangi sayılar gerçekten ölçülebilir, hangi \u201Ckazanç\u201D iddiası doğrulanamaz ve ölçümün neden yatırımdan önce kurulması gerektiği.",
    giris: [
      "Yapay zekâ yatırımlarının en zayıf tarafı genelde teknoloji değil, ölçüm. Proje bittikten sonra \u201Cişe yaradı mı\u201D sorusuna cevap verecek veri toplanmamış oluyor.",
      "Ölçüm, yatırımdan önce kurulmak zorunda — sonradan kurulan ölçüm karşılaştırma noktasını kaybediyor.",
    ],
    bolumler: [
      {
        baslik: "Ölçülebilen şeyler",
        liste: [
          "Süre: bir işin önce ve sonra kaç dakika sürdüğü. En sağlam metrik, çünkü doğrudan gözlemlenebiliyor.",
          "Hacim: aynı ekibin aynı sürede kaç iş çıkardığı.",
          "Hata oranı: çıktının kaçının düzeltilmesi gerektiği.",
          "Kapsama: daha önce hiç yapılamayan bir işin yapılabilir hâle gelmesi.",
        ],
      },
      {
        baslik: "Doğrulanamayan iddialar",
        paragraflar: [
          "\u201CVerimlilik %40 arttı\u201D türü rakamlar, öncesi ölçülmemişse hiçbir şey söylemiyor. Karşılaştırma noktası yoksa artış da yok.",
          "\u201CMüşteri memnuniyeti yükseldi\u201D iddiası da aynı sınıfta: memnuniyet zaten dalgalanıyor ve yapay zekâ dışında onlarca etken var. Bunu tek bir değişikliğe bağlamak için kontrollü karşılaştırma gerekiyor.",
        ],
      },
      {
        baslik: "Ölçümü yatırımdan önce kurmak",
        liste: [
          "Hangi işi ölçeceğini seç ve o işin mevcut hâlini iki hafta boyunca kaydet.",
          "Başarı eşiğini önceden yaz: hangi sayıya ulaşırsak devam ederiz.",
          "Mümkünse bir karşılaştırma grubu bırak — ekibin bir kısmı eski yöntemle devam etsin.",
          "Ölçüm sıklığını ve sorumlusunu belirle.",
        ],
      },
      {
        baslik: "Maliyet tarafını unutmayın",
        paragraflar: [
          "Geri dönüş hesabında yalnız lisans ücreti yok: kurulum süresi, eğitim, bakım ve çıktının kontrol edilmesi de maliyet.",
          "Özellikle kontrol maliyeti sık atlanıyor. Çıktısı her seferinde insan tarafından okunması gereken bir sistem, kazandırdığı süreyi geri alabiliyor.",
        ],
      },
    ],
    ilgili: ["danismanlik/yapay-zeka-stratejisi", "danismanlik/yapay-zeka-danismanligi", "geo/ai-share-of-voice"],
    guncelleme: "2026-08-10",
  },
];

export const rehberBul = (slug: string) => REHBERLER.find((r) => r.slug === slug);

/** Bir kategorideki rehberler — rota `generateStaticParams` için. */
export const kategoriRehberleri = (kategori: Rehber["kategori"]) =>
  REHBERLER.filter((r) => r.kategori === kategori);
