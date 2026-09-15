/**
 * ANLAT · YÖNTEM · "Nasıl ölçüyoruz" (Bento ile Süreç arası)
 *
 * NEDEN VAR (2026-09-14, ziyaretçi değerlendirmesinin 4.2 ve 5.
 *    bulguları). Sayfa pek çok yerde "ölçüyoruz" diyordu ama ölçümün kendisini
 *    hiçbir yerde tanımlamıyordu: sorular nereden geliyor, kim seçiyor, kaç
 *    tane, kaç kez soruluyor, skor nasıl çıkıyor, fiyat kartındaki "1 ölçüm"
 *    ne demek. Dört satır bu soruları cevaplıyor. Hemen üstteki Bento'nun mor
 *    kartı yöntemi tek cümleyle anlatıyor; ayrıntı burada.
 *
 * HER CÜMLENİN KAYNAĞI `MADDELER` dizisinde, satırın hemen üstünde.
 *    Satır numaraları 2026-09-14'te okundu; dosyalar değiştikçe kayabilir.
 *    Kaynak değişirse cümle de değişmeli. Koda bağlanamayan cümle EKLEME.
 *
 * JÜRİ NOTUYLA İLİŞKİSİ (`Anlat.tsx`, O2 notu). 2026-09-13'te "ölçüm
 *    döngüsü şeridi" adayı iki gerekçeyle elenmişti: düğmesiz aralığı
 *    uzatıyordu ve bazı cümleleri koddan fazlasını vaat ediyordu. Bu blok o
 *    şerit değil; iki gerekçe de ölçülerek karşılandı:
 *      · ARALIK, ÖLÇÜLDÜ. Hero'daki "Fiyatları incele" bağlantısının üst
 *        kenarından Süreç düğmesinin üst kenarına. Yöntem `AraCagri.tsx`
 *        notundakiyle aynı: 390'da o notun 4.939px'ini birebir tekrarladı.
 *          1440x900  önce 5.493px (6,10 ekran)  sonra 6.406px (7,12 ekran)
 *          390x844   önce 4.939px (5,85 ekran)  sonra 5.893px (6,98 ekran)
 *        Öteki genişlikler (ekran): 1512x900 6,14 iken 7,16; 1400x900 6,07
 *        iken 7,09; 1024x768 6,21 iken 7,37. Bloğun kendi boyu 1440'ta 887px,
 *        390'da 900px. Süreç düğmesinden ara çağrı bandına aralık DEĞİŞMEDİ
 *        (1440'ta alt kenardan üst kenara 4.416px). Yatay taşma yok (1512,
 *        1440, 1400, 1024, 390). Ölçüm yerel geliştirme sunucusunda,
 *        reduce-motion açık ve çerez bandı gizli alındı.
 *        Eşik 10 ekran (`AraCagri.tsx`). 1440'taki "önce" değeri o nottaki
 *        5.246px'ten büyük: sayfa 2026-09-13'ten beri bu bloktan bağımsız
 *        işlerle uzamıştı.
 *      · ARALIK, YENİDEN ÖLÇÜLDÜ (2026-09-14, düzeltme turu 2; aynı yöntem,
 *        "Skor nasıl çıkar" cevabı iki satır uzadıktan sonra): 1440x900
 *        6.524px (7,25 ekran), 390x844 5.986px (7,09 ekran); 1512x900 7,29,
 *        1400x900 7,22, 1280x800 7,71, 1024x768 7,49 ekran. Bloğun kendi boyu
 *        1440'ta 887px'ten 933px'e, 390'da 900px'ten 923px'e çıktı; aralıktaki
 *        artışın geri kalanı önceki ölçümden sonra gelen başka işlerden, bu
 *        turda ayrıştırılmadı. Eşiğin (10 ekran) altında. Süreç düğmesinden
 *        ara çağrı bandına 1440'ta yine 4.416px. Yatay taşma yok (1512, 1440,
 *        1400, 1280, 1024, 390).
 *      · VAAT: her cümle bir dosya:satıra bağlı; yazılamayanlar aşağıda,
 *        gerekçeleriyle.
 *
 * BİLEREK YAZILMAYANLAR (2026-09-14 ölçüm yöntemi taraması ve denetimi):
 *    · Güven aralığı ya da "± puan": skor bandı hesaplanıp kaydediliyor
 *      (`services/citation/confidence.js`) ama panelde sayı olarak
 *      gösterilmiyor, yalnız sözlükte tanımı var (`panel/02-hesap.js:1080`).
 *    · "İstatistiksel olarak anlamlı iyileşme": öncesi ve sonrası eşiği ±5
 *      puan (`services/boost/boostVerifier.js:31`); anlamlılık yalnız ayrı bir
 *      alan olarak hesaplanıyor (:193-200).
 *    · "Takma adlarınızı da tanırız": taramada ad listesinde yalnız işletme
 *      adı var (`services/queue/processors/citationScannerProcessor.js:573`).
 *    · "Gerçek arama verisinden sorular": sorular yapay zekâyla üretiliyor
 *      (`services/citation/queryGenerator.js:32-51`).
 *    · "Bütün yapay zekâlar Türkçe cevaplar": Türkçe cevap talimatı yalnız
 *      OpenAI motorunda okundu (`services/citation/engines/openai.js:62`).
 *    · Motor sayısı: pakete bağlı (3 / 4 / 8) ve
 *      `test/motor-sayisi-iddiasi.test.js` niteliksiz sayıyı yakalıyor; metin
 *      "paketinizdeki" diyor. "üç kez" o testin desenine girmiyor, desen
 *      "N motor" arıyor.
 *    · "Rakip karşılaştırması da haktan düşer": uç hak düşürüyor
 *      (`routes/tenants.js:154`, `services/billing/usageService.js:45`) ama
 *      panel o ucu hiç çağırmıyor (panel dosyalarında `compare` yalnız
 *      `panel/09-yonlendirme.js:444` yorumunda geçiyor, 2026-09-14 grep);
 *      ziyaretçinin yapabileceği bir eylem değil.
 *    · Rakip ölçümünü güçlendiren her ifade ("rakipler de üç kez", "eşit
 *      hassasiyet", "soruları değiştirince rakip farkı hemen yenilenir"):
 *      rakip tek tekrarla ölçülüyor ve skoru yalnız kurulumda ve zamanlanmış
 *      taramada yenileniyor (denetim notu, `citationScannerProcessor.js:497`
 *      çevresi).
 *
 * DÜĞME YOK, `data-ana-eylem` YOK, bilerek: eylem hemen altındaki Süreç
 *    listesinin sonunda (`anlat/Surec.tsx`). Buraya düğme konursa iki
 *    "Ücretsiz başla" arka arkaya gelir. Mobil alt çubuğun (`MobilKabuk.tsx`)
 *    izlediği öğeler değişmedi.
 *
 * KALIP SÜREÇ LİSTESİNİN AYNISI (`anlat/Surec.tsx`, başlık ve `ol`):
 *    40rem'lik kolon ortada, metin sola yaslı; satır ayracı `border-line-2`,
 *    satır başlığı `text-h4`, gövde `text-sm text-t3`. İki blok alt alta
 *    duruyor; ayrı bir tipografi onları iki ayrı sayfanın parçası gibi
 *    okuturdu.
 *    LİSTE `dl`, `ol` DEĞİL: satırlar sıralı adım değil, soru ve cevap.
 *       Numara sütunu da bu yüzden yok.
 *    Gövde `max-w-[52ch]` ÖLÇÜLDÜ: 1440'ta 364px, cevaplar 4 ile 8 satır;
 *    390'da 342px, 4 ile 8 satır (2026-09-14 düzeltme turu 2; en uzunu
 *    "Skor nasıl çıkar", önce 6 ve 7 idi). Süreç'in adım notları `42ch`.
 *
 * DİKEY DOLGU YOK, bilerek. Üstte Bento'nun, altta Süreç'in `band-genis`
 *    dolgusu var (768px ve üstünde 128px, altında 72px). Bu bölüm de
 *    `band-genis` alsaydı kartlarla bu başlık arası da, bu liste ile Süreç
 *    başlığı arası da iki katına (256px) çıkardı.
 *
 * ZEMİN kabın (`Anlat.tsx`, `.anlat-gece`, #050505) siyahı; bölümün kendi
 *    zemini yok, yeni geçiş gerekmedi. Kontrast WCAG formülüyle hesaplandı
 *    (#050505 üstünde): başlıklar `t1` 19,00:1, gövde `t3` 7,11:1.
 * HAREKET YOK, Süreç de statik. `Reveal` eklenirse reduce-motion yolu
 *    `lib/motion.ts` üstünden gelir, ayrıca koşul yazma.
 * SUNUCU BİLEŞENİ: kanca yok, "use client" gerekmiyor.
 * ÇAPA `#olcum`, `#nasil` DEĞİL: menüdeki "Nasıl çalışır" panel turuna
 *    gidiyor ve orada kalmalı (`Anlat.tsx`, panel turu notu).
 */

type Madde = {
  /** Satır başlığı: ziyaretçinin sorusu. */
  soru: string;
  /** Cevap. Kaynağı hemen üstündeki yorumda. */
  cevap: string;
};

const MADDELER: Madde[] = [
  /* KAYNAK:
     · "İlk soruları yazılım hazırlar", "en fazla 5", "Türkçe", "müşterinin
       öneri ararken soracağı": `services/citation/queryGenerator.js:30`
       (`MAX_QUERIES = 5`) ve istem :32-51 (Türkçe, alıcı niyetli, hizmet
       sağlayıcı önerisi isteyen soru). Kurulumda, rakip taramasından önce
       üretiliyor (`services/queue/processors/onboardingProcessor.js:307`).
     · "iş türünüz, anahtar kelimeleriniz ve şehrinize göre": istem iş türü,
       en fazla 8 anahtar kelime ve konum alıyor (`queryGenerator.js:32-51`,
       :146-148). Konum anahtar kelimelerden bulunuyor
       (`services/analytics/discoveryEngine.js:43-47`) ve sihirbazdaki şehir
       alanı anahtar kelimelerin başına ekleniyor
       (`onboardingProcessor.js:103-111`).
     · "hiçbirinde işletmenizin adı geçmez": istemin 1. kuralı "hiçbir
       marka/firma adı geçmesin" (`queryGenerator.js:39`) ve süzgeç
       işletmenin adını ya da alan adını içeren soruyu eliyor
       (`sanitizeQueries`, :82-83, çağrı :156). Panelden elle yazılan sorular
       da aynı süzgeçten geçiyor (`controllers/queryController.js:117`).
       "marka adı geçmez" YAZILMADI (2026-09-14 denetimi): süzgeç yalnız
          işletmenin KENDİ adını ve alan adını tanıyor; başka bir markanın
          adı için kod süzgeci yok, yalnız istem kuralı var.
       Süzgecin sınırı: tam adı ve alan adının ilk parçasını arıyor
          (:82-83). Ad 3 harften kısaysa ya da soruda adın yalnız bir parçası
          geçiyorsa soru süzgeçten kaçabilir. Cümleyi bundan öte güçlendirme.
     · "en fazla 8 soruya": `controllers/queryController.js:21`
       (`MAX_USER_QUERIES = 8`); düzenleme kartı `panel/06-veri.js:2083-2128`
       (:2121 `enFazla = 8`).
     · "Siz değiştirmedikçe her taramada aynı sorular": liste kiracıya
       kaydediliyor (`queryGenerator.js:214`); tarama dolu listeyi olduğu gibi
       okuyor (`citationScannerProcessor.js:184`) ve üretici dolu listeye
       dokunmuyor (`queryGenerator.js:187`). Listeyi yeniden yazan öteki
       yollar kullanıcının kendi eylemi: elle kaydetme
       (`queryController.js:133`), "Yeniden üret" (:172 `force: true`, uç
       `routes/tenants.js:207`) ve eski sürüme dönme (`restoreQueries`).
       `services/citation/protokol.js:101-104` notu "her tarama"nın listeyi
          yeniden yazdığını söylüyor; bugünkü kodda bu yalnız liste BOŞKEN
          oluyor (2026-09-14'te okundu). Cümle koda göre yazıldı.
       Bilinen kenar: kurulumda soru üretimi hiç sonuç vermezse liste boş
          kalıyor, o tarama kalıp sorularla koşuyor
          (`citationScannerProcessor.js:144-156`, :183-190) ve sonraki tarama
          üretimi yeniden deniyor. Liste bir kez dolunca cümle tam doğru. */
  {
    soru: "Hangi sorular",
    cevap:
      "İlk soruları yazılım hazırlar: iş türünüz, anahtar kelimeleriniz ve şehrinize göre, müşterinin öneri ararken soracağı en fazla 5 Türkçe soru; hiçbirinde işletmenizin adı geçmez. Listeyi panelden değiştirip en fazla 8 soruya çıkarabilirsiniz. Siz değiştirmedikçe her taramada aynı sorular sorulur.",
  },
  /* KAYNAK:
     · "üç kez": `services/queue/processors/citationScannerProcessor.js:44`
       (`VARSAYILAN_TEKRAR = 3`), plan tavanıyla birleşimi :417-421, çağrı
       :583. Üç kademede de `taramaTekrari: 3` (`config/plans.js:237`, :271,
       :295); satılan hiçbir paketin övergüsünde `taramaTekrari` yok
       (2026-09-14 grep; 3'ten 2'ye indirme önerisi uygulanmadı, :144).
     · "paketinizdeki her yapay zekâya": motor listesi paketin tavanıyla
       kısılıyor (Ücretsiz `config/plans.js:211`, SEO + AI SEO Paketi :407
       `motorTavani: 4`, üst paketlerde kademe tavanı). Sayı bilerek
       yazılmadı (dosya başı).
     · "aynı soruya her seferinde aynı cevap gelmiyor": tekrarın gerekçesi
       `citationScannerProcessor.js:727-728` ("AI cevapları
       non-deterministik") ve `services/citation/confidence.js` başı.
     · "Rakiplerinizi aynı sorularla, her soruyu bir kez sorarak": rakip
       taraması işletmenin sorularını okuyor (`citationScannerProcessor.js:265`,
       `resolveQueries(tenant, ...)`) ve `runsPerQuery: 1` ile koşuyor (:267).
       Rakip ölçümü üç kademede de açık (`rakipAiOlcumu: true`,
       `config/plans.js:236`, :268, :294). */
  {
    soru: "Kaç kez",
    cevap:
      "Her soru, paketinizdeki her yapay zekâya üç kez sorulur; aynı soruya her seferinde aynı cevap gelmiyor. Rakiplerinizi aynı sorularla, her soruyu bir kez sorarak ölçeriz.",
  },
  /* KAYNAK:
     · "adı geçiyorsa ya da cevabın gösterdiği kaynaklarda siteniz varsa, o
       cevapta göründünüz sayılır": `services/citation/detect.js:331`
       (kaynaklardan biri sitenizin alan adıyla eşleşiyorsa `cited`), :343
       (ad cevapta kelime sınırıyla geçiyorsa `mentioned`);
       `services/citation/engines/index.js:159`
       (`visible = mentioned || cited`).
     · "Görünürlük skoru, göründüğünüz cevapların bütün cevaplara oranıdır":
       `citationScannerProcessor.js:726` (`score = visible / total`, bütün
       motorlar tek havuzda). "Görünürlük skoru" panelin kendi adı
       (`panel/01-sihirbaz.js:401`).
       Panel sorgu ağırlıklı görünümü skor diye göstermiyor (2026-09-14
          denetimi); "ağırlıklı skor" yazma.
     · "rakip farkı, skorunuz ile rakiplerinizin ortalama skoru arasındaki
       farktır": `controllers/insightsController.js:1067-1072` (taranmış
       rakiplerin ortalaması; ölçülmüş rakip yoksa değer boş, 0 yazılmıyor).
       "Rakip farkı" panelin kendi adı (`panel/02-hesap.js:1077`).
     · "Bir yapay zekâ o taramada cevap veremezse tarama eksik sayılır ve
       yayınlanmaz; panel, hepsinin cevap verdiği en son taramanın skorunu
       gösterir": OKUMA TARAFI. Motorlardan biri tamamlanmazsa kayıt eksik
       sayılıyor (`services/citation/measurement.js:140`,
       `complete: failedEngines.length === 0`); panelin skoru yalnız tam
       kayıtlardan seçiliyor (`measurement.js:154` ve :159-161,
       `controllers/dashboardController.js:71-72`) ve eksik taramada başlık
       "Genel görünürlük skoru yayınlanmadı" diyor
       (`controllers/insightsController.js:1100`). İlk tarama eksikse
       gösterilecek skor yok.
       YAZMA TARAFI: motor yarıda hata verirse sayaçları sıfırlanıyor
       (`engines/index.js:215`), koşuları taramaya dönmüyor (:243) ve kayıt
       tamamlanan motorlarla yazılıyor (`citationScannerProcessor.js:627`
       notu); hiçbir motor bitmezse kayıt hiç yazılmıyor (`measurementFailed`
       dalı).
       DENETİMDE DÜZELTİLDİ (2026-09-14): cümle "O taramada cevap veremeyen
          yapay zekâ skora katılmaz" idi. Yalnız yazma tarafına bakılmıştı;
          eksik taramada kısmi bir skor yayınlanıyormuş gibi okunuyordu.
          Aynı mekanizma `lib/sss.ts` `satin-alma-hangi-yapay-zekalar`
          girdisinde yazılı; biri değişirse öteki de değişmeli. */
  {
    soru: "Skor nasıl çıkar",
    cevap:
      "Cevapta işletmenizin adı geçiyorsa ya da cevabın gösterdiği kaynaklarda siteniz varsa, o cevapta göründünüz sayılır. Görünürlük skoru, göründüğünüz cevapların bütün cevaplara oranıdır; rakip farkı, skorunuz ile rakiplerinizin ortalama skoru arasındaki farktır. Bir yapay zekâ o taramada cevap veremezse tarama eksik sayılır ve yayınlanmaz; panel, hepsinin cevap verdiği en son taramanın skorunu gösterir.",
  },
  /* KAYNAK:
     · "Fiyat kartlarındaki 1 ölçüm": kartlarda "Ömür boyu 1 ölçüm" ve "Ayda
       30 AI görünürlük ölçümü" (`lib/paketler.ts`), matriste "AI görünürlük
       ölçümü ve skoru" satırı (`Pricing.tsx`). Satır numarası bilerek yok:
       iki dosya 2026-09-14'te başka bir grupta düzenleniyordu, dizeyle ara.
     · "sorularınızın paketinizdeki bütün yapay zekâlarda bir kez baştan sona
       taranması": tarama isteği tek hak (`routes/tenants.js:134-138`,
       `usageGuard(MANUAL_SCAN)`); hak kovası `manualScans`
       (`services/billing/usageService.js:183-185`).
     · "Sitenizi eklediğinizdeki ilk tarama ... bu haktan sayılır":
       `services/queue/processors/onboardingProcessor.js:202-207`
       (`ilkTaramaHakkiniAyir`, kova `MANUAL_SCAN`).
     · "soruları yeniden ürettirmek de": `routes/tenants.js:207-211`
       (`/queries/regenerate`, `usageGuard(MANUAL_SCAN)`); panel kartı bunu
       söyleyip onay istiyor (`panel/06-veri.js:2083-2096` notu).
     · "ücretli paketlerdeki haftalık ya da günlük otomatik taramalar
       sayılmaz": zamanlanmış tarama AYRI kova (`usageService.js:186-188`,
       `SCHEDULED_SCAN`; rezervasyon
       `services/scheduler/scheduledCitationScan.js:34`). Ücretsiz pakette
       otomatik tarama yok (`config/plans.js:215` `scheduledScans: false`);
       sıklık kademede haftalık, SEO + AI SEO Paketi Pro'da günlük
       (`config/plans.js:432`; saatler `config/env.js` `AGENT_CRON`,
       `AGENT_DAILY_CRON`).
       "paketinize göre" YAZILMADI (2026-09-14 denetimi): ücretsiz pakette
          de otomatik tarama varmış gibi okunuyordu.
       Rakip karşılaştırması cümleden çıktı (dosya başındaki liste). */
  {
    soru: "1 ölçüm ne demek",
    cevap:
      "Fiyat kartlarındaki 1 ölçüm, sorularınızın paketinizdeki bütün yapay zekâlarda bir kez baştan sona taranmasıdır. Sitenizi eklediğinizdeki ilk tarama ve soruları yeniden ürettirmek de bu haktan sayılır; ücretli paketlerdeki haftalık ya da günlük otomatik taramalar sayılmaz.",
  },
];

export function Yontem() {
  return (
    <section id="olcum" aria-labelledby="olcum-baslik">
      <div className="wrap">
        <div className="mx-auto max-w-[40rem] md:mx-0 md:max-w-none">
          <h2
            id="olcum-baslik"
            className="font-display text-bolum leading-[1.15] font-semibold tracking-[-0.025em] text-balance text-t1"
          >
            Nasıl ölçüyoruz
          </h2>
        </div>

        {/* Satır kalıbı Süreç bölümüyle ortak; gerekçe dosya başında.
            768px VE ÜSTÜNDE 2x2 (2026-09-14, kullanıcı kararı; iki bölümün
               yatay önizlemesini görüp onayladı). Başlık `.wrap`in sol
               kenarında, dört madde iki sütunda iki satır, her maddenin üstünde
               ayraç (ilkinde de, `md:first:border-t`). Mobil tek sütun; bu
               bloğa eklenen sınıfların hepsi md ya da xl önekli.
               Sütun aralığı (`md:gap-x-8 xl:gap-x-10`) `anlat/Surec.tsx`
                  `ol`u ve globals.css `.surec-serit` çizgisiyle senkron.
               Maddelerin alt dolgusu 768 ve üstünde yok (`md:pb-0`); satırlar
                  arası `md:gap-y-10`, son satırın payı `dl`de (`md:pb-5`,
                  gerekçe dosya başında "Dikey dolgu yok" notunda).
               Bir önceki tur (aynı gün) her maddeyi satır içinde iki sütuna
                  bölmüştü: başlık solda 11rem, cevap sağda, kolon 40rem ortada.
               Geri almak için (satır içi iki sütun): başlık kabından ve `dl`den
                  md ve xl önekli sınıfları, satırdan `md:pb-0 md:first:border-t`,
                  cevaptan `md:max-w-[62ch]` sil; satıra `md:grid
                  md:grid-cols-[11rem_minmax(0,1fr)] md:gap-x-8`, cevaba `md:mt-1`
                  ver. Tek kolona dönmek için bunları da verme, cevaba
                  `max-w-[52ch]` ver. */}
        <dl className="mx-auto mt-10 max-w-[40rem] md:mx-0 md:mt-16 md:grid md:max-w-none md:grid-cols-2 md:items-start md:gap-x-8 md:gap-y-10 md:pb-5 xl:gap-x-10">
          {MADDELER.map((m) => (
            <div
              key={m.soru}
              className="border-t border-line-2 py-5 first:border-0 md:pb-0 md:first:border-t"
            >
              <dt className="font-display text-h4 leading-snug font-semibold tracking-[-0.015em] text-t1">
                {m.soru}
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-t3 md:max-w-[62ch]">{m.cevap}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
