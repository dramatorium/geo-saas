/* ═══════════ PANEL KAYNAĞI · PARÇA 3/10 · EKRAN KILAVUZLARI ═══════════
   Her ekranın başlığı yanındaki bilgi düğmesi ve tıklayınca açılan,
   o ekrana ÖZEL kullanım kılavuzu.

   NEDEN VAR (09-01, kullanıcı istegi): "kullanım kılavuzu daha detaylı ve
   her şeyi net açıklayan bir şey olmalı; her birinde ayrı bir kılavuz
   olmalı, İNFO işaretine tıklansın."

   UYARI 1: 03 NUMARASI 08-19'DAN BERİ BOŞTU (silinen 03-tenant.js) ve bu
     parça o boşluğu BİLEREK kullanıyor; kalan dosyalar yeniden
     numaralanmadı. Üç liste birden güncellendi: server.js PANEL_PARCALARI,
     scripts/build-js.mjs, klasörün alfabetik sırası. Eşleşmeyi
     test/panel-parca-butunlugu.test.js kolluyor.

   UYARI 2: METİNLER GERÇEK KONTROL ADLARIYLA yazıldı (Yeni Tarama, Rapor
     paylaş, Sürüm oluştur...). Bir kontrolün adı değişirse buradaki adı da
     değişmeli; kılavuzun eski adı anlatması, kılavuz olmamasından kötü.

   UYARI 3: DİL SADE (7'den 70'e, bkz. test/gorunen-dil-sade.test.js).
     Bu metinler görünür metin olarak taranıyor; jargon buraya da giremez.
     İstisna adlar serbest: API Adresi / Tenant ID / Edge Anahtarı
     (eklentinin alan adları), llms.txt, JSON-LD, WordPress, Cloudflare.

   UYARI 4: Bilgi düğmeleri ekran markup'larına ELLE eklenmiyor;
     kilavuzDugmeleriniTak() KILAVUZLAR'da kaydı olan her ekranın
     başlığına düğmeyi kendisi takıyor. Tek huni: yeni ekran eklenince
     buraya bir kayıt yazmak yetiyor, markup'a dokunmak gerekmiyor.

   UYARI 5: bu yoruma TERS TIRNAK koyma (şablon dizgisi erken kapanır). */

var KILAVUZLAR = {
  dagitim: {
    baslik: 'Dağıtım kılavuzu',
    ozet: 'Dışarıya ne çıkacak, ne zaman ve hangi kanaldan. Takvim, gönderi taslakları, kampanyalar ve bağlantılar burada.',
    bolumler: [
      { t: 'Bu ekran hiçbir şey yayınlamaz', m: [
        'Gönderiler <b>taslak</b> olarak durur. Reddit ve Hacker News\'te paylaşımı <b>siz</b> yaparsınız: o toplulukların kuralları otomatik gönderimi yasaklıyor ve ihlal etmek markanızı yakar.',
        'X ve LinkedIn teknik olarak bağlanabilir ama bugün bağlı değil; onlarda da paylaşımı siz yaparsınız.',
        '"Siz paylaştınız" yazan bir gönderi bizim <b>ölçtüğümüz</b> bir şey değil, sizin <b>beyanınız</b>. Gönderiyi biz görmüyoruz, o yüzden adresini istiyoruz.',
      ] },
      { t: 'Takvimdeki durumlar', m: [
        '<b>Zamanlandı.</b> Karar verildi, saati bekliyor.',
        '<b>Gönderildi.</b> Sitenize ilettik.',
        '<b>Sitede doğrulandı.</b> Bağımsız bir kontrol sitenizi okudu ve değişikliği gördü. Bu, "gönderildi"den farklı ve daha güçlü bir ifadedir.',
        '<b>Tarihi verilmemiş.</b> Onaylı ama gününü siz vermediniz. Bunlara tarih uydurmuyoruz; atanmadan takvimde yer almazlar.',
      ] },
      { t: 'Kampanyalar', m: [
        'Kısa video tarafında <b>video dosyası üretilmiyor</b>. Ücretli bir sağlayıcı seçilmedi; ürettiğimiz şey senaryo, hook ve sahnelerden oluşan bir çekim tarifi.',
        'İş birliği tarafı <b>takip modunda</b>: kimseye ulaşmıyoruz, sözleşme yapmıyoruz, ödeme yapmıyoruz. Erişim ve ödeme sizin kanallarınızdan yürür.',
        'Ücretli iş birliğini belirtmek yasal zorunluluk. Nasıl belirteceğinizi yazmadan kampanyayı yürütmeye geçemezsiniz.',
      ] },
      { t: 'Bağlantılar', m: [
        '<b>Hazır</b> olanlar gerçekten çalışıyor. <b>Planlanan</b> olanlar çalışmıyor ve üzerlerine gelince neyin eksik olduğunu yazıyoruz.',
        '"Yakında" demiyoruz çünkü bilgi vermez. "OAuth uygulaması yok" verir.',
      ] },
    ],
  },

  strateji: {
    baslik: 'Strateji Hafızası kılavuzu',
    ozet: 'Markanızın kararları burada durur: kime satıyorsunuz, ne diyorsunuz, hangi kanaldan. Yapay zekâ içerik üretirken bu kararlara bakar.',
    bolumler: [
      { t: 'Neden ayrı bir yer', m: [
        'Profil ekranındaki bilgiler markanızın <b>gerçekleri</b>: telefon, adres, hizmetler. Bunlar yanlışsa üretilen metin yalan söyler.',
        'Buradakiler markanızın <b>kararları</b>. Yanlışsa yalan olmaz, yalnız kötü karar olur. İkisi bu yüzden ayrı tutulur.',
      ] },
      { t: 'Bağlantı haritası', m: [
        'Her nokta bir kayıt, her çizgi iki kayıt arasındaki bağ.',
        '<b>Düz çizgi.</b> Onaylanmış bağ.',
        '<b>Kesik çizgi.</b> Öneri; siz onaylayana kadar öyle kalır.',
        '<b>Halkalı nokta.</b> Kilitli kayıt: otomatik işler onu değiştiremez, yalnız siz değiştirebilirsiniz.',
        '<b>Kırmızı nokta.</b> Hiçbir şeye bağlı olmayan kayıt. Örneğin müşteri yolculuğu yazılmış ama hiçbir içerik konusu ona bağlanmamış.',
        'Aynı bilgi hemen altındaki <b>Kayıtlar</b> listesinde de var; haritayı kullanmak zorunda değilsiniz.',
      ] },
      { t: 'Kaynak neden önemli', m: [
        'Her kaydın nereden geldiği yazılır: sizin girdiğiniz mi, sitenizden mi okundu, yoksa çıkarım mı.',
        '<b>Kaynağı yok</b> uyarısı, o bilginin doğrulanamadığını söyler. Yapay zekânın çıkardığı bir bilgi ile sizin kararınız aynı şey değildir.',
        'Bilmediğiniz bir şeyi doldurmak zorunda değilsiniz. Boş bırakmak, uydurmaktan iyidir.',
      ] },
      { t: 'Bağ kurmak', m: [
        'Otomatik işler bağ <b>önerebilir</b> ama kuramaz. Öneriyi siz onaylarsınız.',
        'Böylece sistem kendi tahminini bir sonraki sefer "kayıtlı bilgi" diye okumaz.',
      ] },
      { t: 'Boşluk uyarıları', m: [
        'Uyarılar haritadan hesaplanır, tahmin edilmez. "3 kayıt hiçbir şeye bağlı değil" derse gerçekten öyledir.',
        'Hiç kayıt yokken ya da hiç bağ kurulmamışken sistem bunu kusur saymaz; henüz yapılmamış bir iş olarak söyler.',
      ] },
    ],
  },
  komuta: {
    baslik: 'Komuta Merkezi kılavuzu',
    ozet: 'Otomatik işlerin tek ekranı: senden onay bekleyenler, son çalışmalar ve ne kadar harcandığı.',
    bolumler: [
      { t: 'Onay bekleyenler', m: [
        'Bir iş sitenize bir şey <b>yazacaksa</b> önce buradan sizin onayınızı ister. Onay vermeden hiçbir şey yayınlanmaz.',
        '<b>Onayla.</b> İşin bir kez çalışmasına izin verir. Aynı onay ikinci kez kullanılamaz; bir sonraki sefer tekrar sorulur.',
        '<b>Reddet.</b> İş yapılmaz ve kaydı kalır.',
        '<b>Geçerlilik bitişi.</b> Onaylar süresizdir sanılmasın diye tarihlidir. O tarih geçerse iş çalışmaz, yeniden sorulur; çünkü aradan geçen sürede sitenizin durumu değişmiş olabilir.',
      ] },
      { t: 'Harcama', m: [
        'Yapay zekâ çağrılarının size maliyeti. Bugün ve bu ay ayrı gösterilir.',
        '<b>"En az" yazıyorsa</b> bazı çağrıların ücreti hesaplanamamıştır: kullanılan model için fiyat listesi girilmemiş demektir. Çağrı sayısı yine de doğrudur.',
        'Ücreti hesaplanamayan çağrı sıfır sayılmaz. Sıfır yazmak "bedavaya çalıştı" demek olurdu.',
      ] },
      { t: 'Son çalışmalar', m: [
        '<b>Tamamlandı.</b> İş baştan sona bitti.',
        '<b>Eksik tamamlandı.</b> İş bitti ama sınırlardan biri aşıldı ya da sonuç eksik. Yeşil saymıyoruz.',
        '<b>Başarısız.</b> İş çalışamadı; yanında sebebi yazar.',
        'Bir işin tamamlanmış olması "işe yaradı" demek değildir. Sonucun ölçümü ayrı yapılır ve ayrı gösterilir.',
      ] },
      { t: 'Otomasyonlar', m: [
        'Hesabınızda tanımlı otomatik işlerin listesi ve her birinin sizden onay isteyip istemediği.',
        'Kendi verinizde çalışan işler onay istemez; sitenize yazan işler her seferinde ister.',
      ] },
    ],
  },
  sohbet: {
    baslik: 'Sohbet kılavuzu',
    ozet: 'Sorunu yazarsın, cevap ölçülmüş veriden gelir. Yapay zekâ burada cevap yazmaz; yalnız sorunun hangi konuya ait olduğunu bulmaya yarar.',
    bolumler: [
      { t: 'Bu bir yapay zekâ sohbeti değil', m: [
        'Ekrandaki her sayı <b>veritabanından</b> okunur. Hiçbir rakam üretilmez, tahmin edilmez, yuvarlanmaz.',
        'Bunu bilerek böyle yaptık. Bir dil modeline "bu ay ne kadar harcadım" dedirtmek, sana <b>doğru görünen ama doğrulanmamış</b> bir rakam vermek olurdu. Bu üründe her sayının bir ölçümü var.',
        'Bugün hiçbir dil modeli çağrısı yapılmıyor. Sorunu anlamak için kelimelere bakılıyor; bu hem ücretsiz hem her seferinde aynı sonucu veriyor.',
      ] },
      { t: 'Cevap alamadığın sorular', m: [
        'Soru bilinen bir konuya oturmuyorsa <b>cevap uydurulmaz</b>. "Bunu ölçmüyorum" der ve neyi ölçtüğünü listeler.',
        'Soru iki konuya birden uyuyorsa da tahmin edilmez: sana hangisi olduğu sorulur. Yanlış konunun rakamına bakarak karar vermen, cevapsız kalmandan kötüdür.',
        'Bazı sorular başka ekranlarda ölçülüyor (görünürlük, rakipler, öncelikli işler). O durumda hangi ekrana bakman gerektiği söylenir; buradan sayı verilmez.',
      ] },
      { t: 'Ölçülemeyenler bölümü', m: [
        'Cevabın altında ayrı bir <b>Ölçülemeyenler</b> listesi çıkabilir. Orada yazan her satır, o cevabın eksik kalan bir parçasıdır.',
        'Örneğin bazı yapay zekâ çağrılarının ücreti hesaplanamamışsa toplam "en az" olarak gösterilir ve kaç çağrının hesaplanamadığı yazılır. Sıfır sayılmaz.',
        'Bir liste en fazla gösterilebilecek satıra dayandıysa bu da orada söylenir; sayıyı olduğundan az sanmayasın diye.',
      ] },
      { t: 'Neyi ölçüyorum listesi', m: [
        'Ekranın altındaki liste, cevaplayabildiğim konuların tamamıdır. Etiketine tıklarsan o konunun örnek sorusunu doğrudan sorar.',
        'Liste sunucudan gelir, ekrana elle yazılmaz. Yani gördüğün her konunun arkasında gerçekten çalışan bir ölçüm vardır.',
        '"Bu konu seçili siteye bağlıdır" yazan konularda önce Genel Bakış ekranından bir site seçmen gerekir.',
      ] },
    ],
  },
  overview: {
    baslik: 'Genel Bakış kılavuzu',
    ozet: 'Bu ekran sitenin yapay zekâdaki durumunun özeti: son ölçümler, skor ve sırada ne olduğu tek yerde.',
    bolumler: [
      { t: 'Üstteki düğmeler', m: [
        '<b>Yeni Tarama.</b> Siteni yapay zekâ motorlarında hemen ölçer. Sonuç birkaç dakikada hazır olur; bitince bu ekrandaki sayılar tazelenir.',
        '<b>Haftalık / Aylık.</b> Sayıların hangi dönemi anlattığını seçer. Haftalık son 7 günü, Aylık son 30 günü gösterir.',
        '<b>Rapor paylaş.</b> Giriş istemeyen tek sayfalık bir rapor bağlantısı üretir; müşterine ya da ekibine gönderebilirsin.',
        '<b>Dışa Aktar.</b> Ekrandaki verileri dosya olarak indirir.',
        '<b>Site seçici (başlığın üstündeki kutu).</b> Birden çok siten varsa hangisine baktığını buradan değiştirirsin.',
      ] },
      { t: 'Üç büyük sayı', m: [
        '<b>Sorulan Soru.</b> Bu dönemde yapay zekâlara kaç test sorusu soruldu.',
        '<b>Aylık Anılma.</b> O soruların kaçında markan cevapta geçti. Yükselmesi gereken sayı budur.',
        '<b>Rakip Farkı.</b> Rakibin anıldığı ama senin görünmediğin soru sayısı. Eksi değer geride olduğunu söyler.',
        'Sayının altındaki yeşil/kırmızı ok, bir önceki döneme göre değişimi gösterir. Tek ölçüm varken ok çıkmaz; iki ölçüm olmadan değişim söylenemez.',
      ] },
      { t: 'Kartlar ne anlatıyor', m: [
        '<b>AI Görünürlük Aktivitesi.</b> Haftalık anılma oranının zaman içindeki çizgisi.',
        '<b>Doğrulanmış Artış.</b> Bir iyileştirme yayınlandıktan 7 gün sonra aynı sorularla tekrar ölçülür; gerçek fark burada görünür. Ölçüm tamamlanmadan sayı gösterilmez.',
        '<b>Pazar Payı.</b> Aynı sorularda sen ve rakiplerin: toplam anılmanın ne kadarı senin. Rakip eklemeden hesaplanmaz.',
        '<b>Görünürlük Skoru.</b> Bu dönemki bileşik puanın (0-100) ve geçen dönemle kıyası.',
        '<b>Öncelikli Aksiyonlar.</b> Skoru en çok yükseltecek işlerin kısa listesi; tamamı Aksiyonlar ekranında.',
        '<b>Yapısal Sinyal.</b> Siteye eklenen tanıtım kodlarının durumu: bağlantı kurulu mu, son iyileştirmenin sonucu ne.',
        '<b>Son İşlemler.</b> Arka planda çalışan işler (tarama, üretim). "Sakin" görünüyorsa bekleyen iş yok demektir.',
      ] },
      { t: 'İpucu', m: [
        'Yeni bir sitede önce <b>Kurulum</b> ekranından bağlantıyı kur, sonra <b>Yeni Tarama</b> ile ilk ölçümü al. İlk ölçüm senin başlangıç noktandır; sonraki her şey onunla kıyaslanır.',
      ] },
    ],
  },
  /* ⚠️ RAPOR KILAVUZU (2026-10-02). Ekran ücretsiz pakette de açık ve
     kilitli bölüm orada da görünüyor; kılavuz bu yüzden kilidin NE OLDUĞUNU
     da anlatıyor. "Kilidi açmak için şunu alın" demiyor: kılavuz bir satış
     yüzeyi değil, ne gördüğünü açıklayan metin. */
  rapor: {
    baslik: 'Site Raporu kılavuzu',
    ozet: 'Sitenin yapay zekâ motorlarına hazırlık durumu: tek skor, bulgu sayıları ve bulgu listesi.',
    bolumler: [
      { t: 'Genel hazırlık skoru', m: [
        'Sitenin yapay zekâ motorlarına ne kadar hazır olduğunu tek sayıda özetler (0-100).',
        'Rakamın altındaki rozet durumu kelimeyle de söyler: iyi durumda, orta ya da zayıf.',
        'Ölçüm yapılamadıysa rakam yerine tire çıkar. Hesaplanamayan bir skor sıfır olarak gösterilmez.',
      ] },
      { t: 'Üç sayım kartı', m: [
        '<b>Kritik sorun.</b> Önce bunlar düzeltilmeli; biri varken diğer iyileştirmelerin karşılığı az olur.',
        '<b>Uyarı.</b> Engel değil ama görünürlüğü sınırlıyor.',
        '<b>Geçen kontrol.</b> Bu alanlar hazır. Listede ayrıca yazılmaz, sayıda görünür.',
      ] },
      { t: 'Bulgular', m: [
        'Her satır bir bulgudur: ne olduğu, hangi alandan geldiği ve kritik mi uyarı mı olduğu yazar.',
        'Sıra kritikten başlar.',
      ] },
      { t: 'Kilitli bölüm', m: [
        'Ücretsiz pakette bulguların sayısını ve türünü görürsün; ilk iki bulgunun ayrıntısı da açıktır.',
        'Kalan bulguların ne olduğu ve nasıl düzeltileceği ücretli pakette açılır. Kaç tanesinin kilitli olduğu yazar; gizlenen şey sayı değil, ayrıntı.',
      ] },
    ],
  },
  visibility: {
    baslik: 'AI Görünürlük kılavuzu',
    ozet: 'Sitenin yapay zekâ motorlarındaki görünürlüğünün ayrıntısı: motor motor, soru soru.',
    bolumler: [
      { t: 'Üstteki düğmeler', m: [
        '<b>Günlük / Haftalık / Aylık.</b> Grafiklerin dönemini seçer.',
        '<b>Dışa Aktar.</b> Bu ekrandaki verileri dosya olarak indirir.',
      ] },
      { t: 'Sekmeler', m: [
        '<b>Motorlar.</b> Sekiz yapay zekâ motorunun her birindeki puanın, logolu kartlarla. Bir motorda ölçüm koşamadıysa sebebi kartta yazar; boş kutu bırakılmaz.',
        '<b>Kaybedilenler.</b> Eskiden anıldığın ama artık anılmadığın sorular. Önce buraya bak: kayıp, kazanımdan hızlı fark edilir.',
        '<b>Görevler.</b> Görünürlüğü artırmak için önerilen işler.',
        '<b>Kaynaklar.</b> Yapay zekâların cevap verirken hangi siteleri kaynak gösterdiği. Senin siten yoksa hangi sitelerin öne çıktığını görürsün.',
        '<b>Kalite.</b> Cevaplarda markan hakkında söylenenlerin doğruluğu ve tonu.',
        '<b>Huni.</b> Sorudan ziyarete giden yol: kaç soruda anıldın, kaçında tıklanabilir kaynak oldun.',
        '<b>Trafik.</b> Yapay zekâ motorlarından sitene gelen gerçek ziyaretler. Site bağlantısı kuruluysa dolar.',
        '<b>Sorgular.</b> Test edilen soruların listesi; soru setini buradan görebilir ve önerileri inceleyebilirsin.',
      ] },
      { t: 'Zaman Çizelgesi', m: [
        'Haftalık marka görünürlüğü ile rakip ortalamasını aynı grafikte gösterir. İlk tam taramadan sonra çizilmeye başlar.',
      ] },
    ],
  },
  seo: {
    baslik: 'SEO kılavuzu',
    ozet: 'Klasik arama tarafı: sitenin teknik sağlığı, Google ile bağlantısı ve sıralaman.',
    bolumler: [
      { t: 'Üstteki düğme', m: [
        '<b>Yeniden tara.</b> Sitenin teknik taramasını şimdi çalıştırır (kırık bağlantı, yönlendirme, başlık ve açıklama kontrolleri). Tarama başarısız olursa sebep kartın altında yazılı kalır.',
      ] },
      { t: 'Teknik & Sıralama sekmesi', m: [
        '<b>Google Search Console.</b> Bağlayınca sayfalarının Google tarafından görülüp görülmediğini anlarız. Google görmüyorsa yapay zekâ da o sayfayı kaynak gösteremez; bu yüzden önemli.',
        '<b>Teknik SEO Sağlığı.</b> Son teknik taramanın bulguları. "Yeniden tara" ile tazelenir.',
        '<b>Rakip SEO Karşılaştırması.</b> Sayfa puanı ve teknik bulgular rakiplerle yan yana. Site ve rakip ekliyse dolar.',
        '<b>Google Sıralaması.</b> Takip edilen anahtar kelimelerde Google’daki yerin.',
      ] },
      { t: 'Otorite & Erişim sekmesi', m: [
        'Sitenin dış dünyayla bağları: kaynak gösterilme, dizinlerdeki varlık ve yapay zekâ botlarının siteye erişimi. Botlar robots.txt ile engelliyse burada görürsün.',
      ] },
    ],
  },
  content: {
    baslik: 'İçerik kılavuzu',
    ozet: 'Yapay zekâların seni kaynak göstermesini sağlayacak içerikler: fırsat bul, taslak üret, onayla, yayınla.',
    bolumler: [
      { t: 'Üstteki düğme', m: [
        '<b>Toplu taslak.</b> Bulunan içerik fırsatları için taslakları tek seferde üretir. Üretim paket kotasına sayılır; kota dolarsa ekran ne zaman yenileneceğini söyler.',
      ] },
      { t: 'Sekmeler', m: [
        '<b>Fırsatlar.</b> Görünürlük açığını kapatacak içerik önerileri. İlk tam taramadan sonra listelenir.',
        '<b>Taslaklar.</b> Üretilen içerikler burada bekler. Her taslağı okuyup onaylarsın; onayladıkların WordPress bağlantısı kuruluysa sitene yayınlanabilir.',
        '<b>İyileştirmeler.</b> Site için üretilen tanıtım kodlarının geçmişi: ne zaman üretildi, yayınlandı mı, sonucu ne. Her kayıt tek tek geri alınabilir.',
      ] },
      { t: 'WordPress bağlantısı', m: [
        'Taslakların otomatik yayınlanması için bu ekrandaki WordPress alanına site adresini, kullanıcı adını ve uygulama parolasını girersin. Parola sunucuda şifreli saklanır, panele geri dönmez.',
      ] },
    ],
  },
  studio: {
    baslik: 'Studio kılavuzu',
    ozet: 'Sayfalarının başlık, açıklama ve tanıtım kodlarını tek tek elden geçirdiğin yer.',
    bolumler: [
      { t: 'Sekmeler', m: [
        '<b>Genel Bakış.</b> Studio çalışmalarının özeti.',
        '<b>Sayfalar.</b> Sitendeki sayfaların listesi. Bir sayfayı seçip başlığını, açıklamasını, sosyal paylaşım ve tanıtım kodu (JSON-LD) alanlarını düzenlersin.',
        '<b>Marka Profili.</b> Markan hakkında yapay zekâya verilecek temel bilgiler.',
        '<b>Bağlantılar.</b> Sayfalar arası bağlantı önerileri.',
      ] },
      { t: 'Sürüm akışı', m: [
        '<b>1. Sürüm oluştur.</b> Seçili sayfa için yeni bir düzenleme hazırlar.',
        '<b>2. Doğrulama.</b> Sistem kodu denetler; geçersiz tanıtım koduyla sürüm onaylanamaz. Bu bir engel değil korumadır: bozuk kod sitene gitmez.',
        '<b>3. Onay.</b> Sen okuyup onaylarsın; onaysız hiçbir şey yayınlanmaz.',
        '<b>4. Yayın.</b> Onaylı sürüm hedefe gönderilir. Önceki sürüm saklanır, gerekirse geri dönülür.',
      ] },
    ],
  },
  competitors: {
    baslik: 'Rakipler kılavuzu',
    ozet: 'Aynı sorularda kiminle yarıştığını ve kimin önde olduğunu gösterir.',
    bolumler: [
      { t: 'Üstteki düğme', m: [
        '<b>Rakip ekle.</b> Takip edilecek rakibi kendin eklersin. Kaç rakip ekleyebileceğin paketine bağlıdır; ücretli paketlerde adayları sistem de önerir.',
      ] },
      { t: 'Kartlar', m: [
        '<b>Rakip Görünürlüğü.</b> Her rakibin aynı sorulardaki puanı, seninkiyle yan yana.',
        '<b>Pazar Payı.</b> Toplam anılmanın ne kadarı senin, ne kadarı rakiplerin.',
        '<b>Seni Geçtiği Sorular.</b> Rakibin anıldığı ama senin görünmediğin sorular. Önceliklendirme buradan başlar: en çok kayıp bu listededir.',
      ] },
    ],
  },
  setup: {
    baslik: 'Kurulum kılavuzu',
    ozet: 'Üretilen tanıtım kodlarının sitene otomatik eklenmesi için bağlantıyı burada kurarsın. Tek seferlik iştir.',
    bolumler: [
      { t: 'Kanal seçimi', m: [
        '<b>WordPress eklentisi.</b> En kolay yol: eklentiyi indir, kur, üç değeri gir. Çoğu müşteri bunu kullanır.',
        '<b>Cloudflare.</b> Siten Cloudflare arkasındaysa hazır dosya ve ayarlarla aynı iş görülür; site altyapın fark etmez.',
        '<b>Kendi sistemin (API).</b> Özel yazılımlar için: kodları kendi sunucundan çekersin, tam kontrol sende.',
      ] },
      { t: 'Bağlantı Bilgileri', m: [
        '<b>API Adresi, Tenant ID, Edge Anahtarı.</b> Eklentinin panelle konuşabilmesi için gereken üç değer. Adları eklentideki alanlarla birebir aynıdır; kopyala, karşılığına yapıştır.',
        '<b>Edge Anahtarı</b> gizli bir değerdir: yalnız oluşturduğun anda görünür. Kaybedersen eskisini iptal edip yenisini oluşturursun.',
      ] },
      { t: 'Doğrulama', m: [
        '<b>Kurulum Kodu.</b> Üç değeri tek blokta kopyalamak için.',
        '<b>Canlı Doğrulama.</b> Bağlantı kurulunca kodların sitende gerçekten göründüğü ve yapay zekâ botlarının ziyaretleri burada listelenir. Yeşil görmeden kurulum bitmiş sayılmaz.',
        'Eklentinin içindeki "Kurulum Doğrulama" paneli de aynı kontrolü senin tarafından yapar: yeşil/sarı/kırmızı.',
      ] },
    ],
  },
  portfolio: {
    baslik: 'Portföy kılavuzu',
    ozet: 'Birden çok siteyi tek ekrandan yönetenler için: hepsinin durumu bir arada.',
    bolumler: [
      { t: 'Üstteki düğmeler', m: [
        '<b>Yeni site.</b> Takibe yeni bir site ekler. Kaç site ekleyebileceğin paketine bağlıdır.',
        '<b>Dışa Aktar.</b> Portföy verisini dosya olarak indirir.',
      ] },
      { t: 'Özet kutuları', m: [
        '<b>Toplam Site</b>, <b>Ortalama Görünürlük</b>, <b>Doğrulanmış Artış</b> ve <b>Açık Uyarı</b>: portföyün dört kritik sayısı.',
      ] },
      { t: 'Site listesi', m: [
        'Her sitenin kartında görünürlük yüzdesi, 30 günlük değişim, uyarı durumu, son tarama tarihi ve yayın durumu var.',
        '<b>Aç.</b> O siteye geçer; bütün ekranlar artık onu gösterir.',
        '<b>Sil.</b> Siteyi ve tüm ölçüm geçmişini kalıcı siler. Geri alınamaz; o yüzden önce sorar.',
        'Uyarısı olan siteler listenin başına alınır: önce onlara bak.',
      ] },
    ],
  },
  actions: {
    baslik: 'Aksiyonlar kılavuzu',
    ozet: 'Skoru yükseltmek için yapılacak işlerin listesi ve ilerlemen.',
    bolumler: [
      { t: 'Nasıl çalışır', m: [
        'Her tarama sonrası sistem, skoru en çok etkileyecek işleri çıkarır ve buraya listeler.',
        'Bir işi bitirince kutusunu işaretle; ilerleme çubuğun ve tamamlanan sayın güncellenir.',
        'İşaretlemek yalnız senin takibin içindir; bir sonraki tarama işin gerçek etkisini zaten ölçer.',
      ] },
      { t: 'Üstteki düğme', m: [
        '<b>Toplu taslak.</b> İçerik gerektiren işler için taslakları tek seferde üretir.',
      ] },
    ],
  },
  billing: {
    baslik: 'Faturalandırma kılavuzu',
    ozet: 'Paketin, kullanım hakların ve ödemelerin.',
    bolumler: [
      { t: 'Plan seç', m: [
        'Paket kartlarından birini seçip onay düğmesiyle devam edersin. Ödeme, iyzico’nun güvenli sayfasında alınır; kart bilgin bu sisteme hiç girmez.',
      ] },
      /* ⚠️ 09-03'te eklendi: kart tipi seçimi paneldeki en kolay atlanan
         ayrım ve para farkı üretiyor. Kılavuzda yoksa kullanıcı banka
         kartını seçip indirimin neden kaybolduğunu anlamıyor. */
      { t: 'Kredi kartı / Banka kartı', m: [
        'Özetin altındaki seçim, ödemenin <b>nasıl</b> yapılacağını belirler; hangi hizmeti aldığını değil.',
        '<b>Kredi kartı</b>: aylık abonelik, her ay kendiliğinden yenilenir. Giriş indirimi varsa bu yolda geçerlidir.',
        '<b>Banka kartı</b>: tek seferlik, 1 aylık. Otomatik yenileme yok, süre bitince yeniden alman gerekir. Banka kartı yinelenen çekim için saklanamadığı için ayrı bir ürün olarak sunulur.',
        'Giriş indirimi aboneliğin ilk aylar kurgusuna bağlıdır, bu yüzden banka kartında uygulanmaz. Seçimi değiştirdiğinde özetteki toplam da anında değişir; ödeyeceğin tutar her zaman ekranda yazan tutardır.',
      ] },
      { t: 'Kullanım & Kota', m: [
        'Bu dönem ne kadar hak kullandığını gösterir: site sayısı, tarama, içerik üretimi. Sayaçlar her ayın 1’inde yenilenir.',
        '"Rezerve" görünen hak, başlamış ama bitmemiş iştir; iş düşerse hak geri verilir.',
      ] },
      { t: 'Fatura Bilgileri', m: [
        'Faturanın kesileceği bilgiler: ad, kimlik/vergi numarası, adres. iyzico faturası bu bilgilerle kesilir.',
        'Hizmet hemen başladığı için cayma hakkı onay kutusu yasal bir zorunluluktur; işaretlemeden ödeme başlamaz.',
      ] },
      { t: 'Ödeme geçmişi', m: [
        'Geçmiş ödemelerin listesi. Sorun gördüğünde destek e-postasına bu listedeki tarihle yaz.',
      ] },
    ],
  },
  iletisim: {
    baslik: 'İletişim kılavuzu',
    ozet: 'Ekibe panelden yaz, yanıt hesabındaki adrese gelsin.',
    bolumler: [
      { t: 'Nasıl çalışır', m: [
        'Konuyu seçip mesajını yazman yeterli. Ad ve e-posta sorulmaz çünkü hesabından okunur; yanıt da o adrese gelir.',
        'Formun üstündeki satır mesajın hangi adresle gideceğini yazar. Farklı bir adresten yazmak istersen doğrudan <b>info@okamihub.com</b> adresine e-posta gönder.',
      ] },
      { t: 'Konu seçimi', m: [
        'Konu, mesajın bizde hangi sıraya gireceğini belirler. Emin değilsen <b>Diğer</b> bırak; mesaj yine ulaşır.',
        'Fatura ve abonelik sorularında tarih yazarsan işi hızlandırır: Faturalandırma ekranındaki ödeme geçmişinden tarihi alabilirsin.',
      ] },
      { t: 'Ne gönderiliyor', m: [
        'Mesajınla birlikte hesabının e-postası, paketin ve kayıtlı sitelerin iletilir. Bunlar olmadan her soruda "kimsiniz, hangi site" turu dönmek gerekiyor.',
        'Mesajın içine parola, kart numarası ya da kimlik numarası <b>yazma</b>; bu bilgilerin hiçbiri destek için gerekli değil.',
      ] },
    ],
  },
  profile: {
    baslik: 'Profil kılavuzu',
    ozet: 'Panelde görünen kimliğin.',
    bolumler: [
      { t: 'Alanlar', m: [
        '<b>Ad, kullanıcı adı, tanıtım.</b> Panelde ve paylaşılan raporlarda görünen bilgiler.',
        '<b>Profil fotoğrafı.</b> Sağ üstteki avatarın.',
        'E-posta adresin doğrulanmamışsa ekran seni uyarır; panel verileri doğrulama tamamlanınca açılır.',
      ] },
    ],
  },
  settings: {
    baslik: 'Ayarlar kılavuzu',
    ozet: 'Güvenlik, bildirimler ve ekip yönetimi.',
    bolumler: [
      { t: 'Güvenlik', m: [
        '<b>E-posta Adresi.</b> Girişte ve bildirimlerde kullanılır; değiştirince yeni adrese doğrulama gider.',
        '<b>Parola değiştir.</b> Mevcut parolanı sorar; bu yüzden başkası oturumunu bulsa bile parolanı değiştiremez.',
        '<b>İki adımlı doğrulama.</b> Girişe telefondaki kod uygulamasından ikinci bir adım ekler. Yedek kodlarını güvenli bir yerde sakla.',
        '<b>Tüm oturumları kapat.</b> Parolanın ele geçtiğinden şüphelenirsen her yerde çıkış yapar; bu cihaz dâhil yeniden giriş gerekir.',
      ] },
      { t: 'Bildirimler', m: [
        /* Eskiden burada "tarama bitti" anahtari da sayiliyordu; oyle bir anahtar
   YOK. Gercek dort tercih: weeklyReport, anomalyAlerts, boostVerified,
   productUpdates (panel/07-admin.js). Olmayan bir ozelligi var gostermek,
   urunun geri kalaninin dogrulugunu da supheli yapar. */
        'Hangi olaylarda e-posta almak istediğini anahtarlarla seçersin: haftalık rapor, uyarılar, iyileştirme doğrulandı ve ürün güncellemeleri.',
      ] },
      { t: 'Ekip', m: [
        'E-posta ile davet gönderirsin; davet edilen kişi bağlantıyla hesabını açar ve ekibine katılır. Davetler süreli ve tek kullanımlıktır.',
      ] },
      { t: 'Yasal ve kaynaklar', m: [
        'Telefonda sözleşmeler, çerez tercihi ve iletişim bağlantıları bu ekranın altındaki kartta durur.',
      ] },
    ],
  },
  admin: {
    baslik: 'Yönetim kılavuzu',
    ozet: 'Yalnız yöneticinin gördüğü operasyon ekranı.',
    bolumler: [
      { t: 'Bölümler', m: [
        '<b>Genel.</b> Bütün hesapların özet sayıları, veri sağlığı ve teknik etki ölçümü.',
        '<b>Hesap ve Kullanıcı.</b> Hesap listesi, paket değişikliği, kullanıcı ve site listeleri.',
        '<b>Operasyon.</b> Site anahtarları ve eklenti dosyaları.',
        '<b>Güvenlik.</b> Operasyon güvenliği kontrolleri.',
      ] },
      { t: 'Dikkat', m: [
        'Paket değişikliği yerel kaydı günceller; iyzico tarafında canlı bir abonelik varsa ekran tahsilatın sürdüğünü ayrıca söyler.',
      ] },
    ],
  },
};

/* Acik kilavuzun kapatilinca odagin donecegi dugme. */
var _kilavuzTetik = null;

function kilavuzKapat() {
  var ort = document.getElementById('klvOrtu');
  if (ort) ort.remove();
  document.body.style.overflow = '';
  if (_kilavuzTetik && _kilavuzTetik.focus) _kilavuzTetik.focus();
  _kilavuzTetik = null;
}

function kilavuzAc(anahtar, tetik) {
  var k = KILAVUZLAR[anahtar];
  if (!k) return;
  kilavuzKapat();
  _kilavuzTetik = tetik || null;
  var bolumler = k.bolumler.map(function (b) {
    return '<h3 class="klv-b">' + b.t + '</h3><ul class="klv-l">'
      + b.m.map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul>';
  }).join('');
  var ort = document.createElement('div');
  ort.id = 'klvOrtu';
  ort.className = 'klv-ortu';
  ort.innerHTML = '<div class="klv-kart" role="dialog" aria-modal="true" aria-label="' + k.baslik + '">'
    + '<div class="klv-bas"><h2>' + k.baslik + '</h2>'
    + '<button type="button" class="klv-kapat" aria-label="Kılavuzu kapat">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
    + '</button></div>'
    + '<p class="klv-ozet">' + k.ozet + '</p>'
    + '<div class="klv-icerik">' + bolumler + '</div></div>';
  document.body.appendChild(ort);
  /* Arka planin kaymasi kilitleniyor: uzun kilavuz kaydirilirken sayfa
     kaymasin. Kapatinca geri aciliyor (kilavuzKapat). */
  document.body.style.overflow = 'hidden';
  ort.addEventListener('click', function (e) { if (e.target === ort) kilavuzKapat(); });
  var kapat = ort.querySelector('.klv-kapat');
  kapat.addEventListener('click', kilavuzKapat);
  kapat.focus();
}

/* Escape: kilavuz ACIKSA yalniz onu kapatir; olay diger kapanislara
   (cekmece, acilir menuler) TASINMAZ, yoksa tek Escape hepsini kapatirdi. */
if (!document.body.dataset.okpKilavuzEsc) {
  document.body.dataset.okpKilavuzEsc = '1';
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('klvOrtu')) return;
    e.stopImmediatePropagation();
    kilavuzKapat();
  }, true);
}

/**
 * KILAVUZLAR'da kaydi olan her ekranin basligina bilgi dugmesini takar.
 * Idempotent: takili ekrana ikinci dugme eklenmez.
 */
function kilavuzDugmeleriniTak(root) {
  var alan = root || document;
  Object.keys(KILAVUZLAR).forEach(function (anahtar) {
    var ekran = alan.querySelector('.screen[data-screen="' + anahtar + '"]');
    if (!ekran) return;
    var h1 = ekran.querySelector('.greet h1');
    if (!h1 || h1.querySelector('.klv-ac')) return;
    var d = document.createElement('button');
    d.type = 'button';
    d.className = 'klv-ac';
    d.setAttribute('aria-label', KILAVUZLAR[anahtar].baslik);
    d.setAttribute('aria-haspopup', 'dialog');
    d.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
      + '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r="0.6" fill="currentColor"/></svg>';
    d.addEventListener('click', function (e) { e.stopPropagation(); kilavuzAc(anahtar, d); });
    h1.appendChild(d);
  });
}
