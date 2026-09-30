/* ═══════════════════════════════════════════════════════════════════════
   ANA SAYFA SSS VERISI — `FAQPage` yapisal verisinin kaynagi.

   ⚠️⚠️ BU LISTE `YeniLanding.tsx` ICINDEKI ISARETLEMEYLE AYNI OLMAK
      ZORUNDA. Yapisal veri sayfada GORUNEN icerigi anlatmak zorunda;
      ayrisirsa Google'a sayfada olmayan bir soru bildirmis oluruz ve bu
      yapisal veri ihlali. Nobetci: `test/ana-sayfa-sss.test.js` ikisini
      karsilastiriyor, ayrisirsa kirmiziya doner.

   ⚠️ `/sss` SAYFASI AYRI VE DAHA GENIS (45 soru, kendi `FAQPage`i var).
      Ikisinin ortak sorusu OLCULDU: 14'ten yalnizca 2 tanesi. Yani ayni
      SSS'i iki URL'de yayinlamis olmuyoruz. Ana sayfaya soru eklerken bu
      orani yeniden olc; ortusme buyurse birini birakmak gerekir.
   ═══════════════════════════════════════════════════════════════════════ */

export type SssGirdi = { soru: string; cevap: string };

export const ANA_SAYFA_SSS: readonly SssGirdi[] = [
  { soru: "GEO nedir?", cevap: "GEO, Generative Engine Optimization'ın kısaltması; Türkçesi kabaca üretken arama motoru optimizasyonu. İşi şu: birisi ChatGPT'ye, Gemini'ye ya da Perplexity'ye bir soru sorduğunda gelen cevabın içinde sizin markanızın da geçmesini sağlamak. SEO sizi sonuç listesine sokar, GEO cevabın içine sokar." },
  { soru: "SEO hala önemli mi?", cevap: "Evet, ve bunu size GEO satan biri söylüyor. İnsanların çoğu hala Google'da arıyor; üstelik yapay zeka da cevaplarını büyük ölçüde arama sonuçlarından besliyor. SEO'nuz zayıfsa GEO'nuz da zayıf olur. İkisi rakip değil, üst üste biniyor." },
  { soru: "GEO neden önemli?", cevap: "Çünkü yapay zeka size ikinci sayfa vermiyor. Google'da onuncu sıradaysanız birileri yine de aşağı inip sizi bulabilir; bir AI cevabında geçmiyorsanız kullanıcı sizi hiç görmüyor ve görmediğini de bilmiyor. Üstelik her motor farklı cevap veriyor: birinde anılıyor olmanız hepsinde anıldığınız anlamına gelmiyor." },
  { soru: "GEO ile SEO arasındaki fark nedir?", cevap: "Ölçüleri farklı. SEO bir listede yukarı çıkmaya çalışır, başarısı sıralamayla ölçülür. GEO ise cevabın içinde kaynak gösterilmeye çalışır, başarısı kaç motorda ve hangi sorularda anıldığınızla ölçülür. Yöntemleri de kısmen ayrışıyor: SEO'da içerik ve bağlantı ağırlıklıdır, GEO'da makinenin okuyabileceği yapısal işaretler (schema, llms.txt gibi) belirleyici olur." },
  { soru: "AI SEO ile GEO aynı şey mi?", cevap: "Pratikte aynı işi anlatıyorlar, ikisi de yapay zeka görünürlüğünüzü artırmayı hedefliyor. GEO sektörün akademik tarafından çıkan ad (Generative Engine Optimization), AI SEO ise SEO tarafından gelenlerin aynı işe verdiği ad. Biz ikisini de kullanıyoruz çünkü müşterilerimizin yarısı birini, yarısı diğerini arıyor." },
  { soru: "Hangi yapay zeka motorlarında ölçüm yapıyorsunuz?", cevap: "Sekiz motor: ChatGPT, Gemini, Perplexity, Claude, Grok, Copilot, Google AI Overviews ve Google AI Mode. Her motor aynı soruya farklı cevap verdiği için ölçüm motor motor tutuluyor; birleşik bir ortalamanın arkasına saklanmıyor. Paketinize göre açık olan motor kümesi değişir, panelde hangilerinin tarandığı yazar." },
  { soru: "Hangi sorular soruluyor?", cevap: "İlk soruları yazılım hazırlar: iş türünüz, anahtar kelimeleriniz ve şehrinize göre, müşterinin öneri ararken soracağı en fazla 5 Türkçe soru; hiçbirinde işletmenizin adı geçmez. Listeyi panelden değiştirip en fazla 8 soruya çıkarabilirsiniz. Siz değiştirmedikçe her taramada aynı sorular sorulur." },
  { soru: "Her soru kaç kez soruluyor?", cevap: "Her soru, paketinizdeki her yapay zekaya üç kez sorulur; aynı soruya her seferinde aynı cevap gelmiyor. Rakiplerinizi aynı sorularla, her soruyu bir kez sorarak ölçeriz." },
  { soru: "Görünürlük skoru nasıl hesaplanıyor?", cevap: "Cevapta işletmenizin adı geçiyorsa ya da cevabın gösterdiği kaynaklarda siteniz varsa, o cevapta göründünüz sayılır. Görünürlük skoru, göründüğünüz cevapların bütün cevaplara oranıdır; rakip farkı, skorunuz ile rakiplerinizin ortalama skoru arasındaki farktır. Bir yapay zeka o taramada cevap veremezse (örneğin sağlayıcı kotası dolduysa) ölçüm yine gösterilir, ama panelde \"eksik\" etiketiyle ve hangi motorun cevap veremediği yazılarak. Karşılaştırma ve trend grafiği ise yalnız bütün motorların cevap verdiği taramalardan hesaplanır: eksik bir ölçümü seriye katmak sahte bir düşüş üretirdi." },
  { soru: "1 ölçüm ne demek?", cevap: "Fiyat kartlarındaki 1 ölçüm, sorularınızın paketinizdeki bütün yapay zekalarda bir kez baştan sona taranmasıdır. Sitenizi eklediğinizdeki ilk tarama ve soruları yeniden ürettirmek de bu haktan sayılır; ücretli paketlerdeki haftalık ya da günlük otomatik taramalar sayılmaz." },
  { soru: "Rakiplerimle karşılaştırma yapabiliyor muyum?", cevap: "Evet. Aynı sorgular rakipleriniz için de ölçülüyor, böylece hangi sorularda onların öne çıktığını ve aradaki görünürlük farkını görüyorsunuz. Bu, yapay zeka görünürlüğünde en hızlı yol gösteren veri: kendi skorunuz tek başına iyi mi kötü mü belli olmuyor, rakibin skoruyla yan yana gelince belli oluyor." },
  { soru: "Sitemde değişiklik yapmam gerekiyor mu?", cevap: "Ölçüm için hayır, sitenize hiç dokunmadan yapay zeka görünürlüğünüzü ölçebiliriz. Görünürlüğü artırmak için ise evet: eksik yapısal sinyalleri (schema, llms.txt gibi) sitenize eklemek gerekiyor. Bunu WordPress eklentisiyle ya da tek satırlık bir bağlantı koduyla biz yapıyoruz; siteyi baştan kurmanız gerekmiyor." },
  { soru: "Sonuçları ne kadar sürede görürüm?", cevap: "Ölçümü hemen görürsünüz: sitenizi ekledikten sonraki ilk tarama mevcut durumunuzu çıkarır. Görünürlüğün artması ise motorların sitenizi yeniden okumasına bağlı ve bu süre motordan motora değişiyor. Kimseye \"şu kadar günde şu kadar artar\" demiyoruz; onun yerine yaptığımız değişikliğin öncesini ve sonrasını ölçüp önünüze koyuyoruz." },
  { soru: "Ölçümü bir kez yaptırmak yeterli mi?", cevap: "Yeterli değil, çünkü ölçtüğünüz şey sabit durmuyor. Motorlar modellerini güncelliyor, rakipleriniz kendi içeriklerini değiştiriyor ve aynı soruya birkaç hafta sonra farklı cevap gelebiliyor. Tek seferlik ölçüm size o günün fotoğrafını verir; ücretli paketlerdeki otomatik taramalar değişimi takip eder." },
];
