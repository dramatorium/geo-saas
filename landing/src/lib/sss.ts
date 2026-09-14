import { REHBERLER } from "./rehberler";

/* ——— SSS / BİLGİ MERKEZİ — VERİ MODELİ ———
   `/sss` sayfasının tek içerik kaynağı. Bileşenin içine gömülü DEĞİL, çünkü
   aynı veri ilerde başka yerlerde de kullanılacak: arama, kategori filtresi,
   rehber sayfalarındaki "ilgili sorular" bloğu, hizmet iniş sayfaları.

   ⚠️⚠️ REHBER BAĞLANTISI YALNIZCA REHBER GERÇEKTEN VARSA GÖSTERİLİR.
      Bir sorunun `rehber` alanı dolu olması bağlantının çıkacağı anlamına
      GELMEZ; `REHBER_VAR` kümesinde de olmak zorunda. Sebebi basit: olmayan
      sayfaya bağlantı 404 üretir ve bu sayfanın tüm işi iç bağlantı ağı kurmak.
      ⚠️ 08-11: `REHBER_VAR` artık `REHBERLER`den TÜRETİLİYOR (aşağıdaki nota
         bak). Rehberi `rehberler.ts`e eklemen yeter, bağlantı kendiliğinden
         belirir — burada ayrıca bir liste tutmuyorsun.

   ⚠️ AYNI ARAMA NİYETİ = AYNI REHBER. Altı ayrı "ChatGPT'de nasıl görünürüm"
      varyantı için altı sayfa açmak kanibalizasyon üretir; hepsi tek rehbere
      bakıyor ve o rehberin içinde H2/H3 bölümleri oluyor. `rehber` alanını
      doldururken bu kuralı boz​ma.

   ⚠️ EM DASH (—) VE EN DASH (–) YASAK — kullanıcının açık kuralı, tüm görünür
      metinler için geçerli. Cevap yazarken virgül, noktalı virgül, iki nokta
      ya da ayrı cümle kullan.

   ⚠️ CEVAPLAR ÜRÜNÜN GERÇEKTEN YAPTIĞINI ANLATIR. Bu depoda daha önce
      karşılığı olmayan iddialar (otomatik yeniden ölçüm, koşulsuz deploy)
      eleniyordu. Yeni cevap yazarken önce `Pricing.tsx` matrisine ve
      `config/plans.js`e bak. */

/* "satin-alma" 2026-09-14'te eklendi; gerekçe SSS_KATEGORILER içinde.
   Geri almak için birlik eski hâline döner: "danismanlik" | "geo" | "seo". */
export type SssKategoriId = "satin-alma" | "danismanlik" | "geo" | "seo";

export type SssKategori = {
  id: SssKategoriId;
  /** H2 olarak basılıyor, ayrıca kategori navigasyonunda ve `#` çapasında. */
  ad: string;
  /** Kategori altındaki tek cümlelik çerçeve. */
  ozet: string;
  /** Bu kategorinin işaret ettiği hizmet sayfası. Yoksa `null`. */
  hizmet: { et: string; href: string } | null;
};

export type SssGirdi = {
  /** Çapa ve React anahtarı. Türkçe karakter içermez, değiştirme: dış
      bağlantılar `#soru-id` biçiminde buraya gelebilir. */
  id: string;
  kategori: SssKategoriId;
  soru: string;
  /** 2 ile 4 arası kısa paragraf. İlk cümle soruya doğrudan cevap verir. */
  cevap: string[];
  /** Arama kutusunda eşleşecek ek kelimeler. Soru ve cevap zaten taranıyor;
      buraya yalnız metinde geçmeyen eşanlamlılar ve İngilizce karşılıklar. */
  anahtar: string[];
  /** Detaylı rehberin slug'ı (baştaki `/` olmadan). Boşsa rehber yok. */
  rehber?: string;
  /** Bağlantının metni. Yazılmazsa genel bir etiket üretilir. */
  rehberEt?: string;
};

/* ⚠️⚠️ REHBER KAYDI — BURASI BAĞLANTILARIN ANAHTARI.
   Yalnızca GERÇEKTEN YAYINDA olan rehberlerin slug'ı burada durur. Boş küme,
   hiçbir rehber bağlantısının render edilmediği anlamına gelir; sayfa yine
   çalışır, sadece "Detaylı rehberi inceleyin" satırları çıkmaz.

   ⚠️⚠️ ARTIK ELLE YAZILMIYOR — `REHBERLER`DEN TÜRETİLİYOR. GERİ ALMA.
      Önceki hâli elle tutulan 3 slug'lık bir listeydi ve iki liste sessizce
      ayrıştı: 08-10'da 15 rehber eklendi, bu küme 3'te dondu. Ölçüldü
      (08-11): `rehberler.ts`te 18 slug, `sss.ts`te 34 `rehber:` referansı,
      ama `/sss` yalnız 12 bağlantı basıyordu — 22 referans bu kapıda
      eleniyordu. Ana sayfadan yapılan bağlantı taraması 33 URL'nin yalnız
      23'üne ulaşıyordu; ulaşılamayan 10 sayfanın 6'sı `/danismanlik`
      dizininin TAMAMIYDI.
   ⚠️ Yukarıdaki eski yorum "aşağıdaki derleme kontrolü yakalıyor" diyordu;
      ÖYLE BİR KONTROL YOKTU (dosyada tek `satisfies`/`never` yok). Türetme
      artık iki listeyi yapısal olarak tek kaynağa bağlıyor.
   ⚠️ Sayfa dosyası olmayan bir slug'ı `REHBERLER`e eklersen 404 bağlantı
      üretirsin — kapı artık onu ayıklamıyor. Rehber eklerken
      `landing/src/app/<kategori>/[dilim]/page.tsx` rotasının o slug'ı
      karşıladığından emin ol.
   ⚠️ Slug KÖK SEVİYE OLAMAZ, `<kategori>/<ad>` olmalı — gerekçe
      `rehberler.ts`in başında (kök catch-all route paneli kırıyor). */
export const REHBER_VAR: ReadonlySet<string> = new Set<string>(
  REHBERLER.map((r) => r.slug),
);

export function rehberVar(slug?: string): slug is string {
  return !!slug && REHBER_VAR.has(slug);
}

export const SSS_KATEGORILER: SssKategori[] = [
  /* SATIN ALMA KATEGORİSİ EN BAŞTA, BİLEREK (2026-09-14).
     Ziyaretçi değerlendirmesinde (sentez 4.5, 4.6 ve 5. bölüm) SSS'in karar
     anındaki soruları cevaplamadığı çıktı: iptal, kart bilgisi, sitem yoksa,
     siteye ne kuruluyor, ilk sonuç ne zaman, hangi yapay zekâlar. Eski üç
     kategori terim tanımı ağırlıklıydı; satın alma soruları listenin
     başında durmalı.
     DİKKAT: çapa #satin-alma YENİ. Mevcut çapalar (#danismanlik, #geo, #seo)
     değişmedi, dışarıdan gelen bağlantılar kırılmıyor.
     DİKKAT: bu kategorideki cevapların HER CÜMLESİ koda bağlı ve kaynaklar
     SSS dizisinde her girdinin üstünde yazılı. Paket, ödeme ya da kurulum
     yolu değişirse önce oradaki kaynağa bak, yoksa cevap sessizce eskir.
     Ek kod gerekmedi: /sss kategori listesini buradan türetiyor
     (app/sss/page.tsx GECERLI kümesi, SssMerkezi.tsx gezinme ve bölümler),
     FAQPage yapısal verisi de SSS dizisinden.
     Geri almak için: bu nesneyi, SssKategoriId içindeki "satin-alma" üyesini
     ve SSS başındaki altı "satin-alma-" girdisini sil; public/llms.txt
     içindeki soru sayısını ve başlık listesini de geri çek (nöbetçi:
     test/kamuya-acik-dosyalar.test.js). */
  {
    id: "satin-alma",
    ad: "Paketler, ödeme ve kurulum",
    ozet: "Ne aldığınız, nasıl ödeyip iptal ettiğiniz ve sitenize ne kurulduğu.",
    hizmet: { et: "Paketleri gör", href: "/#fiyat" },
  },
  {
    id: "danismanlik",
    ad: "Yapay zekâ danışmanlığı",
    ozet: "Yapay zekâyı işinize nereden ve nasıl sokacağınıza dair temel sorular.",
    hizmet: null,
  },
  {
    id: "geo",
    ad: "GEO ve yapay zekâ görünürlüğü",
    ozet: "AI cevaplarında görünmek, ölçmek ve rakiplerle aranızdaki farkı kapatmak.",
    /* ⚠️ Fiyat bölümü ana sayfada bir çapa; ayrı bir hizmet sayfası açılırsa
       burayı ona çevir. Var olmayan sayfaya bağlanma. */
    hizmet: { et: "GEO paketlerini gör", href: "/#fiyat" },
  },
  {
    id: "seo",
    ad: "SEO ve içerik stratejisi",
    ozet: "Klasik aramanın hâlâ neden önemli olduğu ve GEO ile nasıl birleştiği.",
    hizmet: { et: "SEO paketlerini gör", href: "/#fiyat" },
  },
];

/* ⚠️ İÇERİK AŞAĞIDA, `SSS` dizisinde. Ayrı dosyaya bölünmedi: girdiler tek
   dosyada okunabilir kalıyor ve arama/filtre tek yerden besleniyor. 100'ü
   geçerse kategori başına ayrı dosya + tek `index` daha iyi olur.
   ⚠️ SAYIYI BU DOSYAYA YAZMA. Girdi sayısını okuyan yerler (`/sss` sayfası,
      paylaşım kartı) `SSS.length`ten TÜRETİYOR; elle yazılan sayı 08-28'de
      paylaşım kartında 35'te donmuş hâlde bulundu, gerçek 39'du. */
export const SSS: SssGirdi[] = [
  /* PAKETLER, ÖDEME VE KURULUM (2026-09-14)
     ALTI GİRDİNİN HER CÜMLESİ KODA BAĞLI. Kaynak her girdinin üstünde, dosya
     ve satırıyla. Kaynağı olmayan cümle buraya girmez: bu bölüm satın alma
     kararının verildiği yer ve buradaki bir abartı, sayfanın geri kalanındaki
     ölçüm dürüstlüğünü boşa çıkarır.
     BİLEREK YAZILMAYANLAR (bir sonraki el "iyileştirmesin" diye):
       · "2 dakikada sonuç": ölçülen ortanca ~8 dakika
         (services/observability/slo.js:62).
       · "Kalan süre gösterilir": dayanak yoksa panel süre yazmıyor
         (services/citation/taramaDurumu.js:11-15).
       · "Tek tıkla kurulum": eklenti zip olarak yükleniyor, etkinleştiriliyor
         ve üç alan elle giriliyor (wp-plugin/geo-saas-injector/readme.txt:28-32).
       · "Kod yazmıyorsunuz": Cloudflare yolu müşterinin kendi hesabında komut
         çalıştırmasını istiyor (panel/04-injector.js:48-57).
       · Shopify, Wix, Webflow ya da Ticimax desteği: hazır bağlantı yok
         (services/connectors/katalog.js:28-42).
       · Yıllık peşin ödeme: katalogda var ama satılmıyor
         (config/plans.js:621-626, controllers/billingController.js:96).
     DİKKAT: denetimde daraltılan üç cümle var, gerekçeleri ilgili girdinin
     üstünde (iptal cevabının üçüncü, süre cevabının ikinci, yapay zekâ
     listesi cevabının üçüncü paragrafı). Genişletmeden önce oku. */
  /* KAYNAK, taahhüt ve iptal:
     · Taahhüt yok; kredi kartıyla aylık abonelik her dönem başında otomatik
       tahsil: landing/src/app/iade/page.tsx:66-68. Banka kartı abonelik
       formunda kabul edilmiyor: config/plans.js:598-601.
     · Panelden iptal, bizimle görüşme gerekmez: iade/page.tsx:76-77; düğme
       panel/02-hesap.js:594-603.
     · İptal sonraki çekimi durdurur, dönem sonuna kadar paket açık kalır,
       sonra ücretsiz plan: iade/page.tsx:80-81,
       controllers/billingController.js:258. Kısmi iade yok:
       iade/page.tsx:84-85.
     · Pro'da günlük otomatik tarama iptalle haftalığa iniyor, dönem sonunu
       BEKLEMEDEN. İptal yalnız abonelik durumunu CANCELED yapıyor, plan
       ücretli kademede kalıyor (services/payments/paymentService.js:855).
       Terminal abonelikte paket "bayat kaynak" sayılıyor ve tarama sıklığı
       kademenin değerine çekiliyor (services/billing/planLimits.js:115-117,
       :133-134; kademe PRO HAFTALIK config/plans.js:272, Pro paketi GÜNLÜK
       :432). Günlük nöbet yalnız GÜNLÜK görünce kuyruğa alıyor
       (services/scheduler/dailyScanHeartbeat.js:68). Haftalık nöbetin kapısı
       kademenin iki bayrağı (services/scheduler/nobetKapisi.js:250-255;
       PRO'da ikisi de açık, config/plans.js:247 ve :260), yani haftalık
       tarama sürüyor. Davranışı test/daily-scan-heartbeat.test.js:104
       endAt'e bakmadan kilitliyor. Öteki haklar değişmiyor: bayat paket
       yalnız kısıtlıyor ve kısıtlar ödenen paketin kendisi
       (planLimits.js:106-109).
     · Banka kartı: yalnız AYLIK tek çekim satılıyor
       (controllers/billingController.js:96), otomatik yenilenmiyor
       (config/plans.js:604-607), bitişe 7, 3 ve 1 gün kala ve bittiği gün
       e-posta gidiyor (services/billing/yenilemeHatirlatma.js:47; günlük
       nöbette çağrılıyor, services/scheduler/agentHeartbeat.js:510).
     · Paket değişikliği iki yolda da destekten: abonelikte
       services/payments/paymentService.js:159, tek çekimde :307.
     DİKKAT, DENETİMDE DARALTILDI: ilk taslakta "Paket değiştirmek için
     bizimle iletişime geçin" yalnız banka kartı cümlesine yapışıktı, oysa
     dayandığı kapı abonelik yolundaydı. İki kapı da okundu; cümle "İki yolda
     da" diye ikisini birden kapsıyor.
     DOĞRULANMADI: iyzico tarafındaki iptal uzlaştırması. Abonelik bildirimi
     yalnız başarılı ve başarısız ödemeyi işliyor
     (services/payments/paymentService.js:631).
     DİKKAT, İKİNCİ DENETİMDE DARALTILDI (2026-09-14, iptal cümlesi): cevap
     "ödediğiniz dönemin sonuna kadar bütün özellikler açık kalır" diyordu;
     Pro müşterisi dönem içinde günlük taramayı kaybettiği için fazla sözdü.
     Aynı fazla söz panelde duruyor (panel/02-hesap.js:599-600, "hiçbir
     özelliğiniz kapanmaz"), fiyat bölümünde de gevşek biçimi var
     (Pricing.tsx, "ödediğiniz dönemin sonuna kadar kullanırsınız"). İkisi
     politika metni, kullanıcı kararı bekliyor; bu turda değiştirilmedi.
     Kalıcı çözüm bir ürün kararı: CANCELED olup BillingSubscription.endAt'i
     gelecekte kalan abonelikte sıklık sıfırlamasını endAt'e kadar ertelemek.
     O yapılırsa cevaptaki Pro cümlesi kalkar ve
     test/daily-scan-heartbeat.test.js:104 dönem içi ve dönem sonu diye ikiye
     ayrılır (testi gevşetmek değil). */
  {
    id: "satin-alma-taahhut-ve-iptal",
    kategori: "satin-alma",
    soru: "Taahhüt var mı, aboneliği nasıl iptal ederim?",
    cevap: [
      "Taahhüt yok. Kredi kartıyla aylık abonelik her ay kendiliğinden yenilenir; panelden istediğiniz an iptal edersiniz, bizimle görüşmeniz gerekmez.",
      "İptal bir sonraki çekimi durdurur; paketiniz ödediğiniz dönemin sonuna kadar açık kalır, sonra hesabınız ücretsiz plana döner. SEO + AI SEO Paketi Pro'daki günlük otomatik tarama ise iptalle birlikte haftalığa iner. Kalan günler için kısmi iade yapılmaz.",
      "Banka kartıyla bir aylık peşin ödersiniz; bu ödeme kendiliğinden yenilenmez, süre bitmeden e-postayla hatırlatılır. İki yolda da paket değiştirmek için bizimle iletişime geçin.",
    ],
    anahtar: ["iptal", "abonelik iptali", "taahhüt", "iade"],
  },
  /* KAYNAK, ücretsiz ölçümde kart:
     · Kayıt adımlarında ödeme yok: panel/00-cekirdek.js:681 (Site, İşletme,
       Rakipler, Kurulum). Ödeme adımı yalnız paket seçerek gelen kayıtta
       açılıyor ve "Sonra ödeyeceğim" ile atlanıyor: panel/01-sihirbaz.js:242.
     · Kendiliğinden ücretliye geçiş yok: abonelik yalnız iyzico kart formuyla
       başlıyor (services/payments/paymentService.js:135); kart alınmayan
       hesapta çekilecek bir şey yok.
     · Bir site ve ömür boyu bir ölçüm: config/plans.js:212-214. Siteyi
       eklerken koşan ilk tarama bu haktan düşüyor:
       services/queue/processors/onboardingProcessor.js:202-214.
     · Siteyi silmek iki hakkı da geri açmıyor: ölçüm hakkı ömür boyu
       sayılıyor (config/plans.js:214), ücretsiz site hakkı da ömür boyu
       (services/billing/usageService.js:216-218). */
  {
    id: "satin-alma-ucretsiz-olcum-kart",
    kategori: "satin-alma",
    soru: "Ücretsiz ölçüm için kart bilgisi gerekiyor mu?",
    cevap: [
      "Hayır. Ücretsiz kayıtta ödeme adımı yok, kart bilgisi istenmez ve hesabınız kendiliğinden ücretli pakete geçmez.",
      "Ücretsiz planda bir site ve ömür boyu bir ölçüm hakkınız var; sitenizi eklediğinizdeki ilk tarama bu hakkı kullanır. Siteyi silmek hakkı yenilemez.",
    ],
    anahtar: ["kredi kartı", "ücretsiz deneme", "otomatik ücret"],
  },
  /* KAYNAK, web sitesi olmayan işletme:
     · Adres zorunlu: panel/01-sihirbaz.js:276 (required); veritabanında da
       boş olamaz: prisma/schema.prisma:120.
     · Instagram yalnız planlanan bağlantılar listesinde
       (services/connectors/katalog.js:40). İşletme Profili için yetki akışı
       yok: kodda business.manage kapsamı geçmiyor.
     BİLEREK YAZILMADI: "yakında". Planlanan listede durmak bir tarih değil. */
  {
    id: "satin-alma-web-sitem-yok",
    kategori: "satin-alma",
    soru: "Web sitem yoksa kullanabilir miyim?",
    cevap: [
      "Şu an kullanamazsınız: kurulum web sitenizin adresiyle başlıyor ve adres zorunlu.",
      "Yalnız Google İşletme Profili ya da Instagram hesabıyla ölçüm yapılmıyor.",
    ],
    anahtar: ["sitem yok", "web sitesi olmadan", "instagram", "işletme profili"],
  },
  /* KAYNAK, siteye ne kuruluyor ve hangi erişim:
     · Ücretli kapı: config/plans.js:218 (ücretsizde kapalı), :254 ve :288
       (ücretli kademelerde açık); eklenti indirme routes/edge.js:39, çıktı
       sunumu controllers/edgeController.js:66.
     · Eklenti JSON-LD'yi sayfa başına basıyor
       (wp-plugin/geo-saas-injector/geo-saas-injector.php:794-819) ve
       /llms.txt adresini diske dosya yazmadan sunuyor (:865-900).
     · Üç yol ve adları: panel/00-cekirdek.js:576-580 (WordPress, Cloudflare,
       Manuel). Webflow ve Wix yalnız planlı (services/connectors/katalog.js:31,
       :33); Shopify ve Ticimax o listede de yok.
     · Yönetici parolası istenmiyor. İçerik taslağı bağlantısı WordPress
       kullanıcı adı ve uygulama parolasıyla kuruluyor, parola şifreli
       saklanıyor: panel/06-veri.js:2911-2915,
       services/content/wordpressPublisher.js:8-9.
     · Search Console yalnız okuma: services/gsc/oauth.js:16-17. Bağlantı
       kesilince yetki Google'da da iptal ediliyor:
       controllers/gscController.js:185-202.
     · Eklenti kapanınca çıktılar duruyor: sayfa başı basımı ve /llms.txt
       etkinlik kapısında (geo-saas-injector.php:168, :795, :875-877);
       kapatmada sayfa önbelleği temizleniyor (:2683-2692). Eklentiyle
       yayımlanan sayfalar WordPress'te kalıyor; Okami alanları bilerek
       silinmiyor (includes/okami-studio.php:1200-1202).
     · Taslak onaysız gitmiyor: onay services/content/contentDrafts.js:743;
       otomatik gönderim yalnız onaylı taslağı WordPress'e TASLAK olarak
       atıyor (wordpressPublisher.js:283-289); eklentideki yayımla düğmesi
       yalnız onaylı taslakta ve yayın yetkisi olan kullanıcıda çalışıyor
       (geo-saas-injector.php:1856-1870). */
  {
    id: "satin-alma-siteme-ne-kuruluyor",
    kategori: "satin-alma",
    soru: "Siteme ne kuruluyor, hangi erişimi veriyorum?",
    cevap: [
      "Ücretli paketlerde sitenize, işletme bilgilerinizi yapay zekânın okuyacağı biçimde anlatan etiketler (JSON-LD) ve bir tanıtım dosyası (llms.txt) eklenir. WordPress'te eklentiyle, Cloudflare kullanıyorsanız Cloudflare üzerinden bağlanır; ikisi de yoksa hazırlanan çıktıları kendiniz eklersiniz. Shopify, Wix, Webflow ya da Ticimax için hazır bağlantı yok.",
      "WordPress yönetici parolanızı istemiyoruz. İçerik taslaklarını WordPress'e göndermek isterseniz WordPress'in ürettiği ayrı bir uygulama parolası şifreli saklanır. Google Search Console'a yalnız okuma izniyle bağlanırız; bağlantıyı kesince erişim Google tarafında da kapanır.",
      "Eklentiyi kapattığınız an eklenen bilgiler yayından kalkar; eklentiyle yayımladığınız sayfalar ise WordPress'te kalır. İçerik taslakları siz onaylamadan sitenize gitmez.",
    ],
    anahtar: ["eklenti", "wordpress", "cloudflare", "kurulum", "geri alma", "erişim izni", "shopify"],
  },
  /* KAYNAK, ilk sonuç süresi:
     · İlk tarama sihirbazın son adımında başlatılıyor:
       panel/01-sihirbaz.js:336-354.
     · Süre, kuyruğa girişten bitişe: ortanca 486 sn, p95 2.026 sn (~34 dk),
       en uzun 2.584 sn (services/observability/slo.js:62, 2026-08-21
       ölçümü). "Dakikalar içinde" ortancaya, "yarım saati geçebilir" p95'e
       dayanıyor.
     · "Yoğun zamanda" nitelemesi ÖLÇÜM DEĞİL, MEKANİZMA: sağlayıcının hız
       penceresi dolunca tarama bekliyor (services/citation/jetonButcesi.js:39,
       services/citation/engines/index.js:47). Uzun kuyruğun ne kadarının
       sağlayıcı beklemesinden, ne kadarının kuyruk beklemesinden geldiği
       ölçülmedi (slo.js:71, "VERİ YOK").
     · İlerleme panelde: services/citation/taramaDurumu.js:112-134.
     · Etki karşılaştırması: Okami'nin uyguladığı ve yayında olduğu doğrulanan
       değişiklikte, en az 7 gün sonraki ilk TAM taramayla
       (services/boost/boostVerifier.js:30, :333-345). Ücretsizde bu iş yok
       (config/plans.js:220).
     DİKKAT, DENETİMDE DARALTILDI: ilk taslak "Sitenizdeki bir değişikliğin
     etkisi" diyordu, yani müşterinin kendi yaptığı her değişikliği
     kapsıyordu; doğrulama yalnız Okami'nin uyguladığı değişiklikte ve ücretli
     pakette çalışıyor. */
  {
    id: "satin-alma-ilk-sonuc-suresi",
    kategori: "satin-alma",
    soru: "İlk sonucu ne zaman görürüm?",
    cevap: [
      "Kurulumun son adımında ilk taramayı başlatırsınız. Tarama çoğunlukla dakikalar içinde biter, yoğun zamanda yarım saati geçebilir; sürerken ilerlemeyi panelde görürsünüz.",
      "Bu ilk sonuç bugünkü durumun fotoğrafıdır. Ücretli paketlerde Okami'nin sitenize eklediği bir değişikliğin etkisi, değişiklikten en az bir hafta sonraki ilk tam taramayla karşılaştırılır; yapay zekâ cevapları değişken olduğu için yönü garanti edilmez.",
    ],
    anahtar: ["ne kadar sürer", "ilk sonuç", "tarama süresi"],
  },
  /* KAYNAK, hangi yapay zekâlar:
     · Test et: açık liste Gemini, ChatGPT, Google AI Mode (config/plans.js:211).
     · SEO + AI SEO Paketi: tavan 4 (config/plans.js:407). Tavan etkin motor
       listesini kayıt sırasıyla kesiyor
       (services/queue/processors/citationScannerProcessor.js:395-415; sıra
       services/citation/engines/index.js:83): Gemini, ChatGPT, Perplexity,
       Claude.
     · Pro ve Ajans Ortaklığı: hepsi (config/plans.js:243, :277; Pro paketinde
       tavan övergüsü yok, :432).
     · Adlar motorların kendi etiketi (engines klasöründe her dosyanın label
       alanı; Copilot'unki "Microsoft Copilot (Bing)").
     · Kendi hizmetleri üzerinden: engines/gemini.js, openai.js, perplexity.js,
       claude.js, grok.js. Arama verisi servisi (SerpApi) üzerinden:
       aiOverview.js:74, aiMode.js:68, copilot.js:4-12 ve :84.
     · Cevap veremeyen motor taramayı EKSİK yapıyor
       (services/citation/measurement.js:136-140), skor yalnız tam taramadan
       seçiliyor (:159-161), panel düşen motoru adıyla yazıyor
       (controllers/insightsController.js:1100, controllers/tenantController.js:836;
       ad engines/index.js:96).
     DİKKAT, DENETİMDE DÜZELTİLDİ: ilk taslak "onun cevapları skora katılmaz"
     diyordu ve kısmi bir skor yayınlanıyormuş gibi okunuyordu; kodda eksik
     tarama skor olarak hiç yayınlanmıyor.
     DİKKAT: ADLARI kolluyan bir nöbetçi yok (test/motor-sayisi-iddiasi.test.js
     yalnız sayıya bakıyor). Anahtarı olmayan motor sessizce atlanıyor
     (engines/index.js:4-5) ve tavan etkin listeyi kestiği için bir anahtar
     düşerse SEO + AI SEO Paketi'nin dört adı değişir. Kayıt sırası, bir tavan
     ya da ortamdaki anahtarlar değişirse bu cevabı yeniden kontrol et. */
  {
    id: "satin-alma-hangi-yapay-zekalar",
    kategori: "satin-alma",
    soru: "Hangi yapay zekâlarda ölçüyorsunuz?",
    cevap: [
      "Pakete göre değişir. Test et: Gemini, ChatGPT ve Google AI Mode. SEO + AI SEO Paketi: Gemini, ChatGPT, Perplexity ve Claude. SEO + AI SEO Paketi Pro ve Ajans Ortaklığı: bunlara ek olarak Google AI Overviews, Google AI Mode, Microsoft Copilot ve Grok.",
      "ChatGPT, Gemini, Perplexity, Claude ve Grok'a kendi hizmetleri üzerinden soruyoruz. Google AI Overviews, Google AI Mode ve Copilot cevaplarını bir arama verisi servisi üzerinden okuyoruz.",
      "Bir yapay zekâ o taramada cevap veremezse tarama eksik sayılır ve panelde hangisinin cevap vermediği yazar; skor, hepsinin cevap verdiği en son taramadan gelir.",
    ],
    anahtar: ["chatgpt", "gemini", "perplexity", "claude", "copilot", "grok", "hangi motorlar"],
  },
  {
    id: "danismanlik-yapay-zeka-danismanligi-nedir",
    kategori: "danismanlik",
    soru: "Yapay zekâ danışmanlığı nedir?",
    cevap: [
      "Bir şirketin hangi işlerinde yapay zekâdan fayda göreceğini belirleyip yol haritası çıkarma hizmetidir.",
      "Kapsam genelde süreç incelemesi, kullanım alanı seçimi ve ölçüm planıdır; danışmanlık tek başına sonuç üretmez.",
      "Okami'nin bu addaki paketi işin görünürlük tarafını kapsar: AI cevaplarında anılmayı ölçmek ve yapısal sinyalleri yayına almak.",
    ],
    anahtar: ["ai danışmanlığı", "danışmanlık nedir", "yapay zeka danışmanlığı"],
    rehber: "danismanlik/yapay-zeka-danismanligi",
  },
  {
    id: "danismanlik-yapay-zeka-danismanligi-sirketime-ne-kazandi",
    kategori: "danismanlik",
    soru: "Yapay zekâ danışmanlığı şirketime ne kazandırır?",
    cevap: [
      "Tipik kazanç iki başlıkta toplanır: Tekrar eden işlerde zaman ve kararların daha erken alınması.",
      "Büyüklüğü sektöre ve sürecin olgunluğuna göre değişir; öncesi ölçülmeden konuşmak zordur.",
      "Okami'nin üstlendiği kısım bu işin tamamı değil, yapay zekâ görünürlüğü: AI cevaplarında anılma ölçümü ve yapısal sinyal yayını.",
    ],
    anahtar: ["faydası", "ne kazandırır", "yapay zeka danışmanlığı"],
    rehber: "danismanlik/yapay-zeka-danismanligi",
  },
  {
    id: "danismanlik-sirketimiz-icin-yapay-zeka-stratejisi-nasil-",
    kategori: "danismanlik",
    soru: "Şirketimiz için yapay zekâ stratejisi nasıl oluşturulur?",
    cevap: [
      "İş hedefinden başlanır, teknolojiden değil: Hangi maliyet düşecek ya da hangi gelir artacak.",
      "Sonra süreçler taranıp birkaç somut aday seçilir; veri hazırlığı ve yasal taraf kontrol edilir. Küçük bir pilotla ölçmek yaygın yoldur.",
      "Okami böyle bir strateji kurgusu üstlenmiyor; odağı markanın AI cevaplarındaki görünürlüğü.",
    ],
    anahtar: ["strateji nasıl oluşturulur", "yapay zeka stratejisi", "yol haritası"],
    rehber: "danismanlik/yapay-zeka-stratejisi",
  },
  {
    id: "danismanlik-isletmemizde-yapay-zekayi-nerelerde-kullanab",
    kategori: "danismanlik",
    soru: "İşletmemizde yapay zekâyı nerelerde kullanabiliriz?",
    cevap: [
      "Yaygın alanlar müşteri desteği, içerik üretimi, belge özetleme; operasyonda tahmin ve form okuma.",
      "Pazarlama tarafında markanın arama ile sohbet motorlarında nasıl anıldığını izlemek ayrı bir başlık haline geldi.",
      "Okami yalnız bu son maddeyi üstleniyor: Sekiz motorda anılma ölçümü, schema ve llms.txt gibi yapısal sinyallerin yayını.",
    ],
    anahtar: ["işletmede yapay zeka", "kullanım alanları", "nerelerde kullanılır"],
    rehber: "danismanlik/yapay-zeka-otomasyonu",
  },
  {
    id: "danismanlik-yapay-zeka-donusumune-nereden-baslamaliyiz",
    kategori: "danismanlik",
    soru: "Yapay zekâ dönüşümüne nereden başlamalıyız?",
    cevap: [
      "Dar ve sık tekrarlanan tek bir işten başlamak yaygın yoldur; kuralları belli, çıktısı ölçülebilir olan uygundur.",
      "O işin bugünkü süresini ve hata oranını önceden yazın; başlangıç ölçümü yoksa değişim sonradan fark edilmez.",
      "Okami'nin alanı dönüşümün kendisi değil, yapay zekâ görünürlüğü: anılmayı ölçmek ve yapısal sinyalleri yayına almak.",
    ],
    anahtar: ["ilk adım", "nereden başlamalı", "yapay zeka dönüşümü"],
    rehber: "danismanlik/yapay-zeka-stratejisi",
  },
  {
    id: "danismanlik-chatgptyi-sirket-sureclerimize-entegre-edebi",
    kategori: "danismanlik",
    soru: "ChatGPT’yi şirket süreçlerimize entegre edebilir miyiz?",
    cevap: [
      "Edilebilir; sağlayıcıların kurumsal sürümleri ve API erişimi bunun için var.",
      "Yaygın yol, hazır arayüz yerine API üzerinden bağlanmak; hangi verinin dışarı çıktığını ve sözleşmedeki eğitim maddesini önceden netleştirin.",
      "Okami böyle bir kurulum yapmıyor; işi markanızın AI cevaplarında anılmasını ölçmek ve yapısal sinyalleri yayına almak.",
    ],
    anahtar: ["api entegrasyon", "chatgpt entegrasyonu", "şirket süreçleri"],
    rehber: "danismanlik/llm-entegrasyonu",
  },
  {
    id: "danismanlik-sirketimize-ozel-ai-asistani-gelistirmek-mum",
    kategori: "danismanlik",
    soru: "Şirketimize özel AI asistanı geliştirmek mümkün mü?",
    cevap: [
      "Mümkün ve çoğu durumda sıfırdan model eğitmek gerekmez.",
      "Hazır bir modele şirket dokümanları ile iç kurallar bağlanır; zor kısım bilginin güncel tutulması ve yanlış yanıtların yakalanmasıdır.",
      "Okami böyle bir asistan geliştirmiyor; kapsamı markanın yapay zekâ cevaplarında anılmasını ölçmek ve yapısal sinyalleri yayına almak.",
    ],
    anahtar: ["chatbot geliştirme", "özel ai asistanı", "şirkete özel asistan"],
    rehber: "danismanlik/ai-agentlari",
  },
  {
    id: "danismanlik-yapay-zeka-agentlari-isletmelerde-nasil-kull",
    kategori: "danismanlik",
    soru: "Yapay zekâ agent’ları işletmelerde nasıl kullanılır?",
    cevap: [
      "Gelen talebi sınıflandırıp yönlendirme, veri toplayıp rapor hazırlama ve kayıt aktarımı tipik kullanımlar.",
      "Hedefe göre adım adım karar verip araç çağırabilen bu yazılımlarda sınırı dar tutmak ve kritik adımda insan onayı istemek güvenli yoldur.",
      "Okami ajan geliştirmiyor; üstlendiği iş yapay zekâ görünürlüğü, yani anılma ölçümü ve sinyal yayını.",
    ],
    anahtar: ["agent kullanımı", "ai agent", "otonom yapay zeka"],
    rehber: "danismanlik/ai-agentlari",
  },
  {
    id: "danismanlik-yapay-zeka-kullanirken-sirket-verilerimiz-gu",
    kategori: "danismanlik",
    soru: "Yapay zekâ kullanırken şirket verilerimiz güvende olur mu?",
    cevap: [
      "Bu, kimi kullandığınıza ve sözleşme koşullarına bağlı; verinin nerede durduğu ve eğitimde kullanılıp kullanılmadığı yazılı olmalı.",
      "Okami tarafında veriler Almanya, Frankfurt'taki Hostinger altyapısında tutuluyor; model sağlayıcıları yurt dışında olduğu için aktarım da var.",
      "Alıcı listesi ve aktarım amaçları KVKK metninde yazılı.",
    ],
    anahtar: ["kvkk", "veri güvenliği", "veriler nerede saklanıyor"],
  },
  {
    id: "danismanlik-yapay-zeka-yatiriminin-geri-donusunu-nasil-o",
    kategori: "danismanlik",
    soru: "Yapay zekâ yatırımının geri dönüşünü nasıl ölçebiliriz?",
    cevap: [
      "Başlamadan önce bir başlangıç ölçümü alın; kıyaslanacak sayı yoksa geri dönüş hesaplanamaz.",
      "Süreç işlerinde ölçüler nettir: işlem başına süre, hata oranı, kişi başı iş hacmi.",
      "Görünürlük tarafında anılma ve gelen talep izlenir; Okami'nin ölçtüğü taraf burası. Sonuçlar zamana yayıldığı için tek ölçüme bakmayın.",
    ],
    anahtar: ["geri dönüş", "roi", "yatırım ölçümü"],
    rehber: "danismanlik/yapay-zeka-roi",
  },
  {
    id: "geo-geo-nedir",
    kategori: "geo",
    soru: "GEO nedir?",
    cevap: [
      "GEO, markanın yapay zekâ sohbet botlarının cevaplarında görünmesi için yapılan çalışmadır; açılımı Generative Engine Optimization, yani üretken motor optimizasyonu.",
      "Amaç şu: ChatGPT, Gemini ya da Perplexity birine sizin sektörünüzde soru sorduğunda markanızın anılması.",
      "Klasik aramadan farkı, sıralama değil yanıtın içine girmek üzerine kurulu olması.",
    ],
    anahtar: ["generative engine optimization", "geo", "geo nedir", "yapay zeka optimizasyonu"],
    rehber: "geo/geo-nedir",
  },
  {
    id: "geo-geo-ile-seo-arasindaki-fark-nedir",
    kategori: "geo",
    soru: "GEO ile SEO arasındaki fark nedir?",
    cevap: [
      "SEO arama sonuçlarındaki sıralamayı, GEO ise yapay zekânın ürettiği yanıtın içinde anılmayı hedefler.",
      "Aramada kullanıcı bir liste görür ve seçim yapar; sohbet botunda tek bir cevap alır ve orada yalnızca birkaç marka geçer.",
      "Ortak yanları da var: Her ikisinde de içeriğin taranabilir ve anlaşılır olması gerekiyor.",
    ],
    anahtar: ["fark", "geo ile seo", "geo seo farkı", "seo mu geo mu"],
    rehber: "seo/seo-ve-geo",
  },
  {
    id: "geo-seo-yapiyorsam-ayrica-geo-calismasina-ihtiya",
    kategori: "geo",
    soru: "SEO yapıyorsam ayrıca GEO çalışmasına ihtiyacım var mı?",
    cevap: [
      "Genelde evet, çünkü aramada birinci olmak yapay zekâ cevabında anılmayı tek başına getirmiyor; motorlar yanıtı kurarken farklı kaynakları harmanlıyor.",
      "Altyapısı sağlam bir site avantajlı başlar. Eksik kalan kısım çoğunlukla yapısal işaretleme ve marka hakkında net, kaynaklı bilgi oluyor.",
      "En sağlıklısı önce ölçüp sonra karar vermek.",
    ],
    anahtar: ["geo gerekli mi", "seo yapıyorum geo gerekli mi", "seo yeterli mi"],
    rehber: "seo/seo-ve-geo",
  },
  {
    id: "geo-markam-chatgptde-neden-gorunmuyor",
    kategori: "geo",
    soru: "Markam ChatGPT’de neden görünmüyor?",
    cevap: [
      "En sık üç sebep var. Birincisi robots.txt dosyanızın GPTBot gibi tarayıcıları engellemesi, ikincisi sayfalarınızın Google'da dizine eklenmemiş olması, üçüncüsü adınızın bağımsız kaynaklarda hiç geçmemesi.",
      "Modeller yanıtı çoğunlukla üçüncü taraf içerikten kuruyor; kendi sitenizde anlatmanız yetmeyebiliyor.",
      "Tahmin yerine üçünü tek tek kontrol edin.",
    ],
    anahtar: ["chatgpt neden göstermiyor", "chatgptte görünmüyorum", "markam chatgptte yok"],
    rehber: "geo/chatgptte-nasil-gorunulur",
  },
  {
    id: "geo-chatgpt-markalari-neye-gore-oneriyor",
    kategori: "geo",
    soru: "ChatGPT markaları neye göre öneriyor?",
    cevap: [
      "Kesin bir sıralama mantığı açıklanmış değil; sağlayıcılar modelin bir markayı neden seçtiğini paylaşmıyor.",
      "Gözlenen eğilim şu: Bağımsız kaynaklarda sık ve tutarlı geçen, hakkında net bilgi bulunan markalar daha çok anılıyor.",
      "Bunu formül değil, dışarıdan yapılmış bir tahmin olarak almakta fayda var.",
    ],
    anahtar: ["chatgpt marka önerisi", "chatgpt neye göre öneriyor", "yapay zeka marka seçimi"],
    rehber: "geo/chatgptte-nasil-gorunulur",
  },
  {
    id: "geo-yapay-zekada-markamin-daha-fazla-onerilmesin",
    kategori: "geo",
    soru: "Yapay zekâda markamın daha fazla önerilmesini nasıl sağlayabilirim?",
    cevap: [
      "Dört başlık var: yapay zekâ tarayıcılarına erişimi açmak, sayfalara yapısal işaretleme koymak, içeriğe somut sayı ve kaynak eklemek, marka adınızı bağımsız sitelerde geçirmek.",
      "Yapısal işaretleme, sayfanın ne anlattığını makinenin okuyabileceği biçimde yazmak demek.",
      "Sonrasında önce-sonra ölçün ki neyin işe yaradığını görebilesiniz.",
    ],
    anahtar: ["ai görünürlüğü artırma", "chatgpt önersin", "yapay zekada nasıl önerilirim"],
    rehber: "geo/chatgptte-nasil-gorunulur",
  },
  {
    id: "geo-chatgpt-gemini-ve-perplexityde-gorunurlugumu",
    kategori: "geo",
    soru: "ChatGPT, Gemini ve Perplexity’de görünürlüğümü nasıl ölçebilirim?",
    cevap: [
      "Sektörünüzde gerçekten sorulan soruları belirleyip her motora ayrı ayrı sorun; adınız yanıtta geçiyor mu, kaynak olarak gösteriliyor mu kaydedin.",
      "Tek seferlik bakmak yanıltabilir; aynı soruya farklı cevaplar gelebiliyor. Tekrarlı ölçüm ve zaman serisi gerekiyor.",
      /* 2026-09-14 DÜZELTİLDİ. Eskisi (geri almak için): "Okami bu işi sekiz
         motorda otomatik yapıyor, rakip karşılaştırmasıyla birlikte." Hem sayı
         hem "otomatik" pakete bağlıydı.
         KAYNAK: ücretsizde 3 (config/plans.js:195, açık liste :211) ve
         otomatik tarama yok (:215); SEO + AI SEO Paketi 4 (:407); Pro ve Ajans
         8 (:243, :277). Otomatik tekrar haftalık Pazar 03:00, Pro'da günlük
         04:00 (config/env.js:693-706; Pro sıklığı config/plans.js:432). Rakip
         karşılaştırması ücretsizde de var (config/plans.js:216).
         Cümlede "motor" kelimesi yok; sayı nöbetçisi yine de 3, 4 ve 8'i
         geçerli tavan sayıyor (test/motor-sayisi-iddiasi.test.js:85-91).
         DİKKAT: aynı niteliksiz "sekiz" iddiası bu dosyada bir yerde daha
         duruyor ("İşletmemizde yapay zekâyı nerelerde kullanabiliriz?"
         cevabı); bu turun onaylı listesinde değildi, dokunulmadı. */
      "Okami bu ölçümü paketinize göre 3, 4 ya da 8 yapay zekâda, rakip karşılaştırmasıyla birlikte yapıyor; ücretli paketlerde ölçüm otomatik tekrarlanır.",
    ],
    anahtar: ["ai görünürlük takibi", "chatgpt gemini perplexity ölçme", "görünürlük ölçümü"],
    rehber: "geo/yapay-zeka-gorunurlugu",
  },
  {
    id: "geo-rakiplerim-chatgptde-neden-benden-daha-fazla",
    kategori: "geo",
    soru: "Rakiplerim ChatGPT’de neden benden daha fazla görünüyor?",
    cevap: [
      "Genelde sebep sitenizin kalitesi değil, rakibin adının daha çok yerde geçmesi: inceleme siteleri, forumlar, haberler, sektör listeleri.",
      "İkinci sebep eşleşme sorunu olabilir: Onların içeriği sorulan soruyu birebir cevaplarken sizinki tanıtım dilinde kalıyor olabilir.",
      "Hangi soruda kimin alıntılandığına bakarak farkın nerede olduğunu görebilirsiniz.",
    ],
    anahtar: ["neden rakipler görünüyor", "rakibim chatgptte çıkıyor", "rakip analizi"],
    rehber: "geo/chatgptte-nasil-gorunulur",
  },
  {
    id: "geo-google-ai-overviewsda-nasil-gorunurum",
    kategori: "geo",
    soru: "Google AI Overviews’da nasıl görünürüm?",
    cevap: [
      "Ön koşul dizine girmek; Google'ın dizine eklemediği sayfa yapay zekâ özetine de giremiyor. Search Console'daki kapsam hatalarını temizleyerek başlayın.",
      "Sonrasında işe yarayan şey, soruyu doğrudan yanıtlayan kısa bölümler ve yapısal işaretleme.",
      "Özet her sorguda çıkmıyor; içeriği de sık değişiyor. Bu yüzden düzenli takip gerekiyor.",
    ],
    anahtar: ["ai overviews", "google ai overview görünürlük", "google yapay zeka özeti", "sge"],
    rehber: "geo/google-ai-overviews",
  },
  {
    id: "geo-geo-calismalarinin-sonuclari-ne-kadar-surede",
    kategori: "geo",
    soru: "GEO çalışmalarının sonuçları ne kadar sürede görülür?",
    cevap: [
      "İlk ölçüm dakikalar içinde gelir; ama bu mevcut durumun fotoğrafı, henüz bir iyileşme değil.",
      "Yaptığınız yapısal değişikliğin etkisi ise motorlar siteyi yeniden taradıkça ortaya çıkar. Bu süre motora ve siteye göre değişir; kesin tarih verilemez.",
      "Etki genelde bir hafta sonraki önce-sonra karşılaştırmasıyla değerlendirilir; yönü garanti edilemez.",
    ],
    anahtar: ["geo süre", "ne kadar sürede sonuç", "sonuç ne zaman"],
    rehber: "geo/geo-nedir",
  },
  {
    id: "geo-geo-icin-backlink-ve-dijital-pr-onemli-mi",
    kategori: "geo",
    soru: "GEO için backlink ve dijital PR önemli mi?",
    cevap: [
      "Önemli olabilir, ama klasik backlink mantığıyla değil. Cevaplara giren şey genelde adınızın bağımsız kaynaklarda geçmesi; bağlantı şart değil.",
      "Bu yüzden inceleme siteleri, sektör listeleri ve forumlar toplu bağlantı satın almaktan daha değerli görünüyor.",
      "Sektör araştırmaları da motorların ağırlıklı olarak bu tür kaynakları alıntıladığını gösteriyor.",
    ],
    anahtar: ["backlink geo", "dijital pr", "link önemli mi", "off site geo"],
    rehber: "geo/yapay-zeka-gorunurlugu",
  },
  {
    id: "geo-schema-markup-geoya-yardimci-olur-mu",
    kategori: "geo",
    soru: "Schema markup GEO’ya yardımcı olur mu?",
    cevap: [
      "Yardımcı olduğu gözleniyor. Schema, sayfanın ne anlattığını makineye açıkça söyleyen bir işaretleme: Bu bir işletme, şu hizmeti veriyor, şu şehirde.",
      "Tek başına sihirli bir etkisi yok; içerik zayıfsa etiket onu kurtarmıyor. Nedensel katkıyı izole etmek mümkün değil.",
      "Pratikte en sık kullanılan tipler işletme bilgisi, hizmet ve soru-cevap etiketleri.",
    ],
    anahtar: ["json-ld", "schema geo", "schema markup", "yapısal veri"],
    rehber: "geo/entity-optimization",
  },
  {
    id: "geo-llms-txt-geo-icin-gerekli-mi",
    kategori: "geo",
    soru: "llms.txt GEO için gerekli mi?",
    cevap: [
      "Zorunlu değil. llms.txt, sitenizi ve önemli sayfalarınızı sade metinle özetleyen bir dosyadır. Bir öneri olarak ortaya çıktı; motorlarca resmen benimsenmiş bir standart değil.",
      "Maliyeti düşük olduğu için eklemekte sakınca yok. Ama tek başına görünürlük getirmesini beklemeyin.",
      "Önceliğiniz tarayıcı erişimi, içerik kalitesi ve bağımsız kaynaklar olsun.",
    ],
    anahtar: ["llms txt gerekli mi", "llms.txt", "llms.txt nedir"],
    rehber: "geo/llms-txt",
  },
  {
    id: "seo-yapay-zeka-caginda-seo-hala-onemli-mi",
    kategori: "seo",
    soru: "Yapay zekâ çağında SEO hâlâ önemli mi?",
    cevap: [
      "Evet, önemli. Yapay zekâ modelleri cevaplarını web’deki kaynaklardan üretiyor; arama motorlarının güvendiği sayfalar da o havuzun içinde.",
      "Fark şu: Arama tıklama getirir, yapay zekâ ise tıklama olmadan markanızın anılmasını mümkün kılar.",
      "Yani eskisini bırakmak değil, üstüne yeni bir katman eklemek gerekiyor.",
    ],
    anahtar: ["geo mu seo mu", "seo hala önemli mi", "seo öldü mü", "yapay zeka çağında seo"],
    rehber: "seo/seo-ve-geo",
  },
  {
    id: "seo-seo-ile-geo-birlikte-nasil-calisir",
    kategori: "seo",
    soru: "SEO ile GEO birlikte nasıl çalışır?",
    cevap: [
      "Aynı temeli paylaşırlar ama sonuçları farklı yerde görünür. Taranabilir, hızlı ve doğru bilgi veren site hem sıralamayı hem alıntılanmayı besler.",
      "GEO bunun üstüne makine okuması için yapısal sinyal ekler: sayfayı etiketleyen schema kodu ve yol gösteren llms.txt dosyası.",
      "Ölçüm ayrışır; biri sıralamaya, diğeri kaç motorda anıldığınıza bakar.",
    ],
    anahtar: ["birlikte nasıl çalışır", "geo mu seo mu", "geo ve seo farkı", "seo ile geo"],
    rehber: "seo/seo-ve-geo",
  },
  {
    id: "seo-googleda-ust-siralardayim-ama-neden-chatgptd",
    kategori: "seo",
    soru: "Google’da üst sıralardayım ama neden ChatGPT’de görünmüyorum?",
    cevap: [
      "Çünkü ikisi farklı seçim yapıyor. Sıralama bağlantı listeler; model ise cevabı kurarken hangi kaynağa güveneceğini kendi belirler.",
      "Markayı ayrı bir varlık olarak tanımıyorsa, yani adınız güvenilir kaynaklarda ve yapılandırılmış veride net geçmiyorsa atlayabiliyor.",
      "Ayrıca her motor farklı davranıyor. Tek tek ölçmeden nerede eksik kaldığınız görünmez.",
    ],
    anahtar: ["chatgptte görünmüyorum", "google üst sıra", "neden çıkmıyorum", "yapay zeka görünürlük"],
    rehber: "geo/chatgptte-nasil-gorunulur",
  },
  {
    id: "seo-geo-icin-icerik-nasil-yazilmali",
    kategori: "seo",
    soru: "GEO için içerik nasıl yazılmalı?",
    cevap: [
      "Cevabı ilk cümlede verecek biçimde. Modeller uzun girizgâhı değil, doğrudan alıntılanabilir kısa pasajları seçme eğiliminde.",
      "Somut sayı, tarih ve kaynak ekleyin; iddiayı bir araştırmaya ya da kendi verinize bağlayın.",
      "Soru başlıklı bölümler ve net tanımlar da işe yarar. Süslü ama boş cümlenin alıntılanma şansı genelde düşük.",
    ],
    anahtar: ["alıntılanabilir içerik", "geo içerik nasıl", "geo içerik yazımı", "yapay zeka için içerik"],
    rehber: "seo/semantik-seo",
  },
  {
    id: "seo-seo-uyumlu-icerik-ile-geo-uyumlu-icerik-aras",
    kategori: "seo",
    soru: "SEO uyumlu içerik ile GEO uyumlu içerik arasındaki fark nedir?",
    cevap: [
      "Biri tıklanmak, diğeri alıntılanmak için yazılır.",
      "SEO tarafı merak uyandıran başlık ve geniş kapsam ister; GEO ise cevabı en başta veren, kaynaklı ve parçalara bölünebilir metin ister.",
      "İyi haber, ikisi çelişmiyor. Açık yazılmış bir sayfa çoğu zaman her iki tarafta da işe yarıyor.",
    ],
    anahtar: ["alıntılanabilirlik", "geo uyumlu içerik", "içerik farkı", "seo içerik geo içerik fark"],
    rehber: "seo/semantik-seo",
  },
  {
    id: "seo-search-intent-nedir",
    kategori: "seo",
    soru: "Search Intent nedir?",
    cevap: [
      "Search intent, yani arama niyeti, kullanıcının o aramayı yaparken gerçekte ne istediğidir: bilgi mi, karşılaştırma mı, satın alma mı.",
      "Aynı kelimeyi yazan iki kişi farklı şey bekleyebilir; sayfa yanlış niyete cevap verirse dönüşüm zayıf kalır.",
      "GEO tarafında da aynısı geçerli: Modeller soruyu yorumlayıp beklentiye uyan kaynağı öne çıkarıyor.",
    ],
    anahtar: ["arama niyeti", "intent nedir", "kullanıcı niyeti", "search intent"],
    rehber: "seo/arama-niyeti",
  },
  {
    id: "seo-entity-based-seo-nedir",
    kategori: "seo",
    soru: "Entity-Based SEO nedir?",
    cevap: [
      "Entity, arama sistemlerinin tanıdığı ayrı bir varlıktır: marka, kişi, ürün ya da yer. Entity-based SEO da sayfayı kelimeler yerine bu tanımlı nesneler üzerinden kurar.",
      "Pratikte adınızın, konumunuzun ve profillerinizin her yerde tutarlı geçmesi demek.",
      "GEO ile bağı doğrudan: Model markayı net tanımadıkça cevabında anma ihtimali düşüyor.",
    ],
    anahtar: ["entity based seo", "entity nedir", "marka varlığı", "varlık tabanlı seo"],
    rehber: "seo/entity-based-seo",
  },
  {
    id: "seo-semantik-seo-nedir",
    kategori: "seo",
    soru: "Semantik SEO nedir?",
    cevap: [
      "Semantik SEO, tek bir anahtar kelime yerine konunun anlam bütününü kapsamaktır: ilgili sorular, alt başlıklar ve kavramlar arasındaki ilişkiler.",
      "Amaç sisteme kelimeyi değil konuyu anlatmak.",
      "GEO ile ilişkisi şu: Modeller cevabı anlam bağlantıları üzerinden kurduğu için, bunları açıkça yazan sayfayı daha rahat kullanabiliyor.",
    ],
    anahtar: ["anlamsal seo", "konu bütünlüğü", "semantic seo nedir", "semantik seo"],
    rehber: "seo/semantik-seo",
  },
  {
    id: "seo-topical-authority-nedir",
    kategori: "seo",
    soru: "Topical Authority nedir?",
    cevap: [
      "Topical authority, bir konuda derinlemesine ve tutarlı içerik üreterek o alanda referans sayılmaktır.",
      "Tek yazıyla olmaz; birbirine bağlanan sayfa kümesi gerekir. Dağınık konu seçimi bunu zayıflatır.",
      "GEO açısından değeri şu: Bir alanda tekrar tekrar karşılaşılan kaynak, cevap üretilirken daha sık tercih ediliyor.",
    ],
    anahtar: ["içerik kümesi", "konu otoritesi", "otorite nedir", "topical authority"],
    rehber: "seo/topical-authority",
  },
  {
    id: "seo-marka-otoritesi-seo-ve-geoyu-nasil-etkiler",
    kategori: "seo",
    soru: "Marka otoritesi SEO ve GEO’yu nasıl etkiler?",
    cevap: [
      "İkisini de besler. Aramada tıklanma ve güven sinyali artar; yapay zekâ cevaplarında anılma ihtimali yükselir.",
      "Modeller yalnız sizin sitenizi değil dış kaynakları da okur; sektör yayınlarında, dizinlerde ve değerlendirmelerde geçmek fark yaratabilir.",
      "Kendi sayfanızda yazdığınız iddianın dışarıda karşılığı yoksa zayıf kalıyor.",
    ],
    anahtar: ["dış kaynak", "marka bilinirliği", "marka otoritesi", "otorite seo geo"],
    rehber: "seo/topical-authority",
  },
  {
    id: "seo-internal-linking-geo-ve-seoyu-etkiler-mi",
    kategori: "seo",
    soru: "Internal linking GEO ve SEO’yu etkiler mi?",
    cevap: [
      "Evet, ikisini de etkiler. İç bağlantılar sayfaların bulunmasını sağlar ve hangi içeriğin önemli olduğunu gösterir.",
      "Ayrıca konular arası ilişkiyi görünür kılar: Bu sayfa hangi başlığın parçası, anlaşılır olur.",
      "Bu harita, cevap üreten sistemlerin konuyu bütün görmesine yardımcı olur. Bağlantı metni açıklayıcı olsun, “tıklayın” değil.",
    ],
    anahtar: ["internal linking", "iç bağlantı", "iç linkleme", "site içi link"],
    rehber: "seo/topical-authority",
  },
  {
    id: "seo-seo-ve-geo-performansi-hangi-metriklerle-olc",
    kategori: "seo",
    soru: "SEO ve GEO performansı hangi metriklerle ölçülmelidir?",
    cevap: [
      "İki tarafı ayrı ölçmek gerekir. Aramada sıralama, tıklama ve dönüşüm; yapay zekâ tarafında markanın kaç motorda, hangi sorularda anıldığı.",
      "Anılmanın tahmini tonu ve rakiplerle aranızdaki açık da önemli; yalnızca “geçti mi” diye bakmak eksik kalır.",
      "Değişiklikten önce ve sonra ölçün. Çıktılar olasılıklı olduğu için tek seferlik bakış yanıltabilir.",
    ],
    anahtar: ["geo metrikleri", "görünürlük skoru", "performans nasıl ölçülür", "seo ölçüm"],
    rehber: "geo/ai-share-of-voice",
  },
  /* ——— GOOGLE "DİĞER SORULAR"DAN ALINAN GERÇEK SORGULAR (08-11) ———
     ⚠️ Bu dört soru uydurulmadı; kullanıcı Google'ın "Diğer sorular"
        (People Also Ask) bloğundan ekran görüntüsüyle getirdi. Yani gerçek
        arama niyeti. Yenilerini eklerken aynı yolu izle: tahmin edilen değil,
        ÖLÇÜLEN sorgu.
     ⚠️ "En iyi kimdir" sorusuna kendimizi işaret ETMİYORUZ. Sayfanın geri
        kalanı kaynaksız iddia yayımlamama üzerine kurulu ve piyasada
        "Türkiye'nin ilki/en iyisi" diyen en az dört firma var; o şeride
        girmek hem yalan hem ayırt edici değil. Onun yerine okuyucuya nasıl
        seçeceğini anlatıyoruz. */
  {
    id: "geo-geo-ajansi-nedir",
    kategori: "geo",
    soru: "GEO ajansı nedir?",
    cevap: [
      "GEO ajansı, bir markanın yapay zekâ cevaplarında anılması için çalışan hizmet sağlayıcıdır.",
      "İşin kapsamı genelde üç başlıkta toplanır: markanın hangi sorularda görünüp görünmediğini ölçmek, sitedeki yapısal sinyalleri (JSON-LD, llms.txt) düzenlemek ve içeriği alıntılanabilir biçime getirmek.",
      "Seçerken tek soru yeter: yaptığı işin öncesini ve sonrasını ölçüyor mu, yoksa yalnız içerik mi üretiyor. Ölçüm yoksa iyileşmenin olup olmadığı bilinemez.",
    ],
    anahtar: ["geo ajansi", "geo ajansı", "generative engine optimization ajansı", "yapay zeka ajansı"],
    rehber: "geo/geo-nedir",
  },
  {
    id: "geo-geonun-acilimi-nedir",
    kategori: "geo",
    soru: "GEO'nun açılımı nedir?",
    cevap: [
      "GEO, Generative Engine Optimization ifadesinin kısaltmasıdır; Türkçesi üretken motor optimizasyonu.",
      "Buradaki \u201Cgenerative engine\u201D, cevabı bir bağlantı listesi olarak değil metin olarak üreten sistemleri anlatır: ChatGPT, Gemini, Perplexity ve benzerleri.",
      "Coğrafi anlamdaki \u201Cgeo\u201D ile ilgisi yoktur; yerel SEO ile karıştırılmaması gereken ayrı bir alandır.",
    ],
    anahtar: ["geo acilimi", "geo ne demek", "generative engine optimization", "geo kısaltması"],
    rehber: "geo/geo-nedir",
  },
  {
    id: "seo-geo-uzmani-ne-yapar",
    kategori: "seo",
    soru: "SEO ve GEO uzmanı ne yapar?",
    cevap: [
      "İki işi birlikte yürütür: sitenin arama sonuçlarındaki sıralamasını ve yapay zekâ cevaplarındaki görünürlüğünü.",
      "Pratikte gün içinde yaptığı şeyler ayrışır. SEO tarafında teknik hijyen, içerik ve bağlantı; GEO tarafında motorlarda anılma ölçümü, yapısal veri ve içeriğin alıntılanabilirliği.",
      "İki alan aynı temele yaslanır, bu yüzden ayrı ekip gerekmez: iyi yapılandırılmış ve doğru bilgi veren bir site her ikisinde de kazanır.",
    ],
    anahtar: ["seo geo uzmani", "geo uzmanı ne yapar", "seo uzmanı görevleri", "geo specialist"],
    rehber: "seo/seo-ve-geo",
  },
  {
    id: "seo-turkiyenin-en-iyi-seo-uzmani-kimdir",
    kategori: "seo",
    soru: "Türkiye'nin en iyi SEO uzmanı kimdir?",
    cevap: [
      "Bu sorunun tek doğru cevabı yok; SEO sonucu sektöre, rekabete ve sitenin başlangıç durumuna göre değiştiği için \u201Cen iyi\u201D diye ölçülebilir bir sıra oluşmuyor.",
      "Değerlendirirken şuna bakmak daha işe yarar: yaptığı çalışmanın öncesini ve sonrasını sayıyla gösteriyor mu, hangi metriği hangi tarihte ölçtüğünü söylüyor mu, sonuç gelmediğinde bunu da raporluyor mu.",
      "Kendi adımıza net olalım: piyasada \u201CTürkiye'nin ilki\u201D ya da \u201Cen iyisi\u201D diyen birden fazla firma var ve bu ifadeler doğrulanabilir bir şey anlatmıyor. Biz o iddiayı kullanmıyoruz; yalnız ölçtüğümüz sayıları paylaşıyoruz.",
    ],
    anahtar: ["en iyi seo uzmani", "türkiye seo uzmanı", "seo danışmanı seçimi", "iyi seo ajansı"],
    rehber: "seo/seo-ve-geo",
  },
];

/** Kategorisine göre gruplayıp sayfadaki sırayla döndürür. */
export function sssGruplu(): { kategori: SssKategori; girdiler: SssGirdi[] }[] {
  return SSS_KATEGORILER.map((k) => ({
    kategori: k,
    girdiler: SSS.filter((s) => s.kategori === k.id),
  }));
}
