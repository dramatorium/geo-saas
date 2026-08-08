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
};

export const YAZILAR: Yazi[] = [
  {
    dilim: "ai-tarayicilarini-engelliyor-olabilirsiniz",
    baslik: "Farkında olmadan AI tarayıcılarını engelliyor olabilirsiniz",
    ozet:
      "GEO'daki en sinsi hata: site Google'da görünmeye devam ederken yapay zekâ cevaplarından tamamen siliniyor. Nasıl kontrol edilir?",
    tarih: "2026-08-08",
    giris: [
      "Bir markanın yapay zekâ cevaplarında hiç görünmemesinin en sık sebeplerinden biri, kimsenin bilerek almadığı bir karar: robots.txt dosyasının yapay zekâ tarayıcılarını engellemesi.",
      "Bu hatanın sinsi tarafı belirti vermemesi. Google sıralamanız aynı kalır, trafiğiniz düşmez, panelde hiçbir uyarı çıkmaz. Yalnızca ChatGPT, Perplexity ya da Gemini bir soruya cevap verirken siz o cevabın içinde olmazsınız.",
    ],
    bolumler: [
      {
        baslik: "Nasıl oluyor da farkında olunmuyor",
        paragraflar: [
          "robots.txt çoğu sitede elle yazılmıyor. Bir eklenti, tema ya da güvenlik katmanı ekliyor ve zamanla kimse dosyaya bakmıyor. Bazı güvenlik eklentileri \"bot trafiğini azalt\" başlığı altında yapay zekâ tarayıcılarını toplu hâlde engelliyor.",
          "Bir dönem bunu bilerek yapan da çok oldu: içeriğin model eğitiminde kullanılmasını istemeyen yayıncılar engelledi. O karar meşru, ama sonucu şu: aynı engel, sizi cevaplarda anılmaktan da çıkarıyor. İkisi ayrı şeyler değil.",
        ],
      },
      {
        baslik: "Hangi tarayıcı adlarına bakmalı",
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
        baslik: "Engeli kaldırmak yeterli mi",
        paragraflar: [
          "Hayır, sadece ön koşul. Engel kalktıktan sonra sayfalarınızın taranması ve dizine girmesi gerekiyor; ondan sonra da içeriğin bir soruya net cevap veriyor olması.",
          "Ama sıralama şu: engel varken diğer hiçbir çalışmanın etkisi ölçülemez. Önce onu kaldırın, sonra ölçmeye başlayın.",
        ],
      },
      {
        baslik: "Kaldırdıktan sonra ne olacağını nasıl bilirsiniz",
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
    tarih: "2026-08-06",
    giris: [
      "llms.txt, sitenin köküne konan düz bir metin dosyası. Amacı basit: siteyi okuyan bir dil modeline, bu sitenin ne olduğunu ve hangi sayfaların önemli olduğunu doğrudan söylemek.",
      "Son bir yılda çok konuşuldu ve iki uçta da abartıldı. Ne bir sihirli anahtar ne de tamamen gereksiz. Aşağıda ikisinin arasındaki gerçek yeri.",
    ],
    bolumler: [
      {
        baslik: "Ne yapıyor",
        paragraflar: [
          "Bir model sitenizi okurken menüler, çerez bantları, pazarlama metinleri ve gezinme öğeleri arasından anlamı çıkarmak zorunda kalıyor. llms.txt bu işi kısaltıyor: markanın ne yaptığını, kimlere hizmet ettiğini, hangi sayfaların ne anlattığını ve iletişim bilgisini tek yerde düz metin olarak veriyor.",
          "Yapısal veriye (JSON-LD) benziyor ama okunması daha kolay ve yazması çok daha basit. İkisi birbirinin alternatifi değil; farklı katmanlar.",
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
        baslik: "Nasıl yazılır",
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
