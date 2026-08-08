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
];

export const rehberBul = (slug: string) => REHBERLER.find((r) => r.slug === slug);

/** Bir kategorideki rehberler — rota `generateStaticParams` için. */
export const kategoriRehberleri = (kategori: Rehber["kategori"]) =>
  REHBERLER.filter((r) => r.kategori === kategori);
