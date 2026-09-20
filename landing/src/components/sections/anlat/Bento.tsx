import Image from "next/image";

/* ⚠️⚠️ KART GÖRSELLERİ ARTIK GERÇEK PANEL EKRAN GÖRÜNTÜSÜ (2026-09-12 kullanıcı
   kararı: "panelden fotoğraf çek"). Önceki sürümde bu parçalar elle yeniden
   çizilmiş DOM'du; panelin biçimi değiştiğinde landing sessizce yalan
   söylüyordu. Şimdi kaynak panelin kendisi.
   ⚠️ SAYILAR ÖRNEK VE ÖYLE KALMALI. Ekran görüntüleri yerel panelde alındı,
      API cevapları örnek değerlerle yamandı (veritabanına YAZILMADI); üretim
      betiği scratchpad'de `eleman.mjs`. Her kartta görünür bir "Örnek"
      işareti var, bunu kaldırma: bunlar gerçek bir müşterinin ölçümü değil.
   ⚠️ Panel biçimi değişirse bu üç görsel ESKİR. Yeniden çekerken dosya adını
      da değiştir (`_next/image` önbelleği aynı yolu geçersiz kılmıyor).
   NOT (2026-09-14): ÜÇ GÖRSEL YENİDEN ÇEKİLDİ, adlar `-2` oldu (ziyaretçi
      değerlendirmesi, sentez 4.7). Eski görsellerde gerçek bir işletmenin alan
      adı ve kullanıcı baş harfleri, "1 / 2 motor ölçüldü" ve turdaki maketle
      çelişen sayılar (12 / 5 / −37; turda 24 / 7 / −12) vardı, aksiyon
      başlıklarında da o işletmenin sektörü geçiyordu.
      Yeni çekim: yerel panel, API cevapları tarayıcıda yamandı, GET dışı
      istekler kesildi (veritabanına YAZILMADI). Betik scratchpad'de
      `eksikler/kucuk-duzeltmeler/bento-cek.mjs`. Değerler turun maketiyle
      aynı: 24 / 7 / −12 ve rozetler ▲6 / ▲2 / ▼3 (LivePanel.tsx KPI), skor %38
      (LivePanel.tsx SKOR), 8 / 8 motor ölçülmüş; site "siteniz.com" (panelin
      kendi yer tutucusu, panel/01-sihirbaz.js:276), kullanıcı "Örnek Kullanıcı"
      (ÖK), sektör parke (LivePanel.tsx ACTIONS, "laminat parke"). Aksiyon
      başlıkları 09-12 çekimindeki gerçek panel çıktısı; yalnız sektör adı
      değişti. Koyu temada çekildi, eski görsellerle aynı.
      DİKKAT: aksiyon kartında panelin kendi "Etki / Efor" etiketleri duruyor,
      landing maketi "Kazanç / Zahmet" diyor; panelin dili ayrı bir tur işi.
      ESKİ GÖRSELLER YAYINDAN ÇIKARILDI (2026-09-14 denetimi): panel-telefon,
      panel-aksiyon, panel-olcumler ve panel-skor gerçek bir işletmenin alan
      adını, baş harflerini, sektörünü ve çelişen sayıları taşıyordu.
      public/img/anlat klasörü git'te izlenmediği için commit'le birlikte
      www.okamihub.com/img/anlat/ altında herkese açılacaklardı; public/
      dışına taşındılar. BU ADLARA GERİ DÖNME, geri alma yolu bilerek yok.
      DÜZELTME TURU 2 (2026-09-14, ikinci denetim), iki görsel -3 oldu:
        · panel-aksiyon-3.webp (760x850): -2'nin başlık şeridi ("Öncelikli
          Aksiyonlar", "Skoru en çok yükseltecek işler", "Tümü") kırpıldı.
          Amber kartın metni aynı gün "Aksiyonlar" kelimesini ve ölçülmemiş
          "en çok" vaadini bırakmıştı, görsel ikisini metnin hemen altında
          geri getiriyordu. Yalnız madde listesi kaldı. Kaynak 3x çekim
          (1494x1920); kırpma satırı ilk maddenin sol payı kadar yukarıda,
          alt başlığın 29 piksel altında. Amber sahne formülü yeni orana göre
          yeniden hesaplandı (amber kartın notu).
        · panel-telefon-3.webp (720x1560): aktivite kartının rozeti "%38 ▲7%"
          idi; turun maketinde aynı %38 için hiçbir rozet 7 değil. Panelin
          rozeti yamadaki BÜTÜN haftaların ilk ve son farkı
          (panel/06-veri.js:469). Yamaya maketin Haftalık serisi birebir
          verildi (LivePanel.tsx SERILER, 16 Haz 29 ile 8 Eyl 38 arası 13
          nokta), rozet DOM'dan "9%" okundu: maketin Haftalık sekmesiyle aynı
          sayı. Birim farkı duruyor (panel "9%", maket "9 puan"); panelin dili
          ayrı iş. Betik scratchpad'de eksikler/duzeltme-tur2/telefon-cek.mjs,
          öteki yamalar -2 çekimiyle aynı; GET dışı istek kesildi, sızıntı
          taraması boş.
        · panel-olcumler-2.webp değişmedi.
      Geri almak için src'leri -2 adlarına, aksiyon boyutunu 760x977'ye ve
      amber formüldeki %78,29'u %90'a döndür. */
import { TelefonKabuk } from "./Telefon";
/* ⚠️ bentoEkranlari.tsx artık BENTO tarafından kullanılmıyor: üç görsel de gerçek
   panel ekran görüntüsü. Dosya silinmedi; elle çizilmiş ekranlara dönmek
   gerekirse yol orada duruyor. */

/**
 * ANLAT · O4 · BENTO
 *
 * Üstte iki sütunu kaplayan mor kart (lg+ yatay: metin solda, sahne sağda),
 * altta dikey mavi ve amber (metin üstte, sahne altta).
 *
 * ⚠️⚠️ ÜÇ KARTIN GÖRSEL ÖĞESİ ÜÇ AYRI ŞEY (2026-09-12 kullanıcı kararı:
 *    "sadece telefon olmamalı"). Mor kartta TELEFON (ürünün gerçek cevap
 *    ekranı), mavi kartta serbest duran KARŞILAŞTIRMA PANELİ, amber kartta
 *    ADIM YIĞINI. Üç kartın üçünde de telefon varken kartlar tek şablonun
 *    rengi değişmiş hali gibi okunuyordu. Yeni bir kart eklersen öğesini de
 *    değiştir.
 *
 * ⚠️⚠️ KARAKTER MAT KURT, TÜYLÜ OLAN DEĞİL (2026-09-12 kullanıcı kararı).
 *    `kurt-mat-*.webp` dosyaları markanın kendi 3B modelinin render'ı:
 *    `public/vid/kurt-2x.mp4` karelerinden kesildi (kaynak siyah zemine
 *    render edilmiş, zemin kenardan taşma yöntemiyle ayıklandı; parlaklıkla
 *    kesmek işe yaramıyor çünkü tişört de siyah). Üretim betiği ve gerekçesi
 *    scratchpad'de `kes.mjs` / `uret.mjs`.
 *    ⚠️ Kaynak siyah zemin için aydınlatılmış, o yüzden dosyalara pozlama
 *       kaldırma uygulandı (parlaklık 1,28). Ham kare renkli kartın üstünde
 *       siyah leke gibi okunuyordu, 230px gerçek boyutta ölçüldü.
 *    ⚠️ Higgsfield ile üretilmiş parlak tüylü kurtlar (kurt-dinleyen,
 *       kurt-kararli, kurt-yol-gosteren, kurt-telefonlu, kurt-sunan,
 *       kurt-isaret-eden) bento'da KULLANILMIYOR; kullanıcı beğenmedi.
 *
 * TEK SAHNE KURALI (üç kartta da aynı, kart başına yalnız öğe değişiyor):
 *   · görsel öğe kartın en büyük parçası ve YALNIZ alttan kesik; yandan asla
 *   · karakter öğenin SAĞINDA ve ÖNÜNDE, öğenin sağ kenarına genişliğinin
 *     %26'sı kadar biniyor (kolaj hissini kıran şey bu)
 *   · karakter kart kenarında DİZ hizasında kesiliyor: kutunun alt %15'i
 *     kartın `overflow-hidden`ının altında kalıyor. Dosyalar TAM BOY
 *     (ayak dahil), kesim CSS'te yapılıyor.
 *
 * ⚠️⚠️ AMBER KARTIN METNİ KOYU, BEYAZ DEĞİL. #e9a008 üstünde beyaz 2,21:1,
 *    koyu #0a0a0b 8,95:1. Referans burada beyaz kullanıyor ve okunmuyor.
 *
 * ⚠️⚠️ KONTRAST. Gövde 2026-09-13'e kadar `text-white/90` idi ve jetonun
 *    kendisi (#8652ef, #2f6ceb) üstünde 4,12:1 veriyordu, AA ALTI. Aynı gün
 *    iki gövde paragrafı `text-white` oldu (kullanıcının onayladığı cila
 *    planı): jeton durağında 4,70:1, orta durakta 5,84 (mor) ve 6,07 (mavi);
 *    WCAG formülüyle hesaplandı, tablo globals.css'teki bento notunda.
 *    ⚠️ 2026-09-13'TEN BERİ YÜZEY DÜZ RENK (kullanıcı "kartlardaki hafif
 *       ışıkları kaldır"): radyal gradyan ve renkli dış hale kalktı, kartlar
 *       orta durak renginde (mor-orta #7343df, mavi-kart-orta #245ad1, amber
 *       #e9a008). Beyaz gövde artık kartın HER yerinde 5,84:1 (mor) ve
 *       6,07:1 (mavi); eski "paragraf kartın %40'ını geçmesin" kuralı en açık
 *       durak yüzündendi ve düz yüzeyde gerekmiyor. Ayrıntı YUZEY_* notunda.
 *    Yüzeyi üstten AÇMA (gradyanlı sürümde bir tur beyaz %10 eklendi, 4,38'e
 *    düştü).
 *    Geri almak için iki gövde paragrafına `text-white/90`.
 *    ⚠️ "Örnek görünüm" etiketi DEĞİŞMEDİ: `text-white/80` metin `bg-white/12`
 *       hapın içinde. Eski hesap (~3,0:1, 10px metin için AA altı) jeton
 *       durağının üstündeydi; düz orta renkte zemin daha koyu, oran bir tık
 *       yükselir ama yeniden ölçülmedi. Ayrı karar bekliyor.
 *
 * ⚠️ KART İÇİ ARAYÜZ PARÇALARI GERÇEK DOM, görsel DEĞİL. Her öğede görünür bir
 *    "Örnek" işareti var; bunlar bir müşterinin gerçek ölçümü değil.
 */

/* ⚠️ TAM BOY, ALFA KANALLI (426x900 / 574x900 / 580x900). Ölçek YÜKSEKLİĞE
   göre eşitlendi: işaret eden pozlarda uzanan kol kadrajı genişletiyor,
   genişlikle eşitlersen karakterin boyu karttan karta değişiyor. */
/* ⚠️⚠️ ÜÇ KARTTA ÜÇ AYRI DURUŞ, kullanıcının açık şartı ("sürekli aynı pozu
   vermemeli"). Pozlar KARTIN İŞİNE bağlı:
     mor   → öne eğilmiş, kolu uzanmış, başı telefona dönük (inceliyor)
     mavi  → kollar bağlı, ağırlık tek bacakta, başı yana dönük (kıyaslıyor)
     amber → işaret parmağı yukarıda (ilk adım)
   ⚠️ BU ÜÇÜ VİDEO KARESİ DEĞİL, ÜRETİLDİ. Kaynak klipte yalnız iki poz var
      (duran, işaret eden) ve üç kart yan yana durunca tekrar hemen okunuyordu.
      Yeni pozlar `gpt_image_2`ye mat kurdun referans sayfası ve DÜZ GRİ zemin
      tarif edilerek ürettirildi, sonra arka plan kaldırıcıdan geçirildi.
      Aynı yol galerinin ilk kurtlu görselleri için de kullanılmıştı. Galeri
      2026-09-13'te sayfadan çıkarıldı, dosyası parkta.
   ⚠️ Video kareli eski kesimler (`kurt-mat-*.webp`) SİLİNMEDİ; çağrı bandı
      hâlâ onlardan birini kullanıyor. */
const KARAKTER_MOR = { src: "/img/anlat/kurt-merakli.webp", oran: "aspect-[469/900]" };
const KARAKTER_MAVI = { src: "/img/anlat/kurt-kollubagli.webp", oran: "aspect-[324/900]" };
const KARAKTER_AMBER = { src: "/img/anlat/kurt-parmak.webp", oran: "aspect-[512/900]" };
type Karakter = typeof KARAKTER_MOR;

/* KART KABUĞU. ⚠️ RING YOK, SİYAH GÖLGE YOK: referans kartta iç çizgi yok,
   siyah gölge #050505 zeminde 1,02:1 ile görünmüyordu.
   ⚠️ `flex flex-col`: dikey kartlarda metinden sonra `flex-1` boşluk var; grid
      iki kartı eşit boya gerdiğinde fazla yükseklik oraya gidiyor ve öğenin
      kesimi yine kartın ALT kenarında kalıyor. */
/* ⚠️ 09-20 (PDF çalışması: "hover effect ekle"). Kart imleç altında hafifçe
   yükseliyor; renk DEĞİŞMİYOR, çünkü üç kartın rengi bu bölümün kimliği ve
   09-13'te kartlardan ışık/gölge bilerek kaldırılmıştı. Hareket o kararı
   bozmadan geri bildirim veriyor.
   ⚠️ `transform` + `transition`, gölge DEĞİL: gölge geri gelirse 09-13'te
      kaldırılan "dış hale" tartışması yeniden açılır.
   ⚠️ `motion-reduce:transform-none`: reduce açıkken hareket yok. */
const KART_KABUK =
  "relative isolate flex flex-col overflow-hidden rounded-big transition-transform duration-300 ease-out hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0";

/* YÜZEY: DÜZ RENK, IŞIK YOK.
   ⚠️⚠️ İKİ IŞIK KALDIRILDI (2026-09-13 kullanıcı: kartları gösterip "şu
      kartlardaki hafif ışıkları kaldır"):
        1. İÇ LEKE: tek radyal gradyan, görsel öğenin arkasında en açık durak
           jetonun kendisi, %30 orta, %100 koyu (80% x 80%; mor lg'de
           `at_70%_18%`, diğerleri `at_36%_70-75%`).
        2. DIŞ HALE: kartın kendi renginde gölge, siyah zemine taşıyordu
           (mor/mavi `shadow-[0_24px_80px_-20px_rgba(...,0.40)]`, amber 0.30).
   ⚠️ Düz renk ORTA DURAK: mor ve mavide gradyanın alanının çoğu orta ile koyu
      arasındaydı, jetonun kendisi (en açık durak) düz dolguda kartı bir tık
      parlatırdı. Amber'de orta durak jetonun kendisi (`--color-amber`).
      Kontrast (globals.css notu): beyaz gövde mor-orta 5,84:1, mavi-orta
      6,07:1; amber-ink/75 amber üstünde 5,72:1. Yani en açık duraktaki
      4,70:1'den daha iyi.
   ⚠️ Geri almak için iki sınıfı birlikte geri koy: radyal `bg-[...]` ve renkli
      `shadow-[...]`. Değerler yukarıda. */
const YUZEY_MOR = "bg-mor-orta";
const YUZEY_MAVI = "bg-mavi-kart-orta";
const YUZEY_AMBER = "bg-amber";

/* TİPOGRAFİ, merdivenden; yeni clamp yok. ⚠️ ch ÖLÇÜLDÜ: Archivo 510'da
   1ch = 0,574em, gövde fontunda 0,73em. `44ch` 374 değil 548 px eder ve öğenin
   altına girer; 31ch = 386 px. */
const BASLIK = "mt-0 max-w-[20ch] font-display leading-[1.2] font-medium tracking-[-0.02em] text-balance";
const GOVDE = "mt-5 max-w-[31ch] text-lead leading-[1.5] text-pretty";

/* KARAKTER KUTUSU: sahnenin yüksekliğine bağlı, karta değil.
   ⚠️ `bottom-[-15%]` ve `h-[…%]` BİRLİKTE türetildi: kutunun alt %15'i kart
      kenarının altında kalıyor, kesim diz hizasına düşüyor (dosyada ayak
      %100'de, diz ~%85). Birini oynarsan kesim baldıra ya da ayak bileğine
      kayar. */
/* PANEL GÖRSELİ: gerçek panelden alınmış kart. Kendi köşesi ve gölgesi var ki
   renkli kartın üstünde yüzen bir yüzey gibi dursun.
   ⚠️ `unoptimized` YOK: görseller zaten kart genişliğine göre ölçeklendi.
   ⚠️ Dekoratif; anlamı kartın başlığı ve gövde metni taşıyor. */
function PanelGorsel({ src, en, boy, alt }: { src: string; en: number; boy: number; alt: string }) {
  return (
    <div className="relative overflow-hidden rounded-[18px] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.75)] ring-1 ring-white/10">
      <Image src={src} alt={alt} width={en} height={boy} aria-hidden={alt === ""} className="h-auto w-full" />
    </div>
  );
}

/* ⚠️⚠️ DÜRÜSTLÜK İŞARETİ, SÜS DEĞİL. Kart görselleri gerçek panelden alınıyor
   ama içindeki sayılar ÖRNEK: yerel panelde API cevapları örnek değerlerle
   yamanarak çekildi. Bu etiket olmadan landing, bir müşterinin gerçek ölçümünü
   gösteriyormuş gibi okunuyor. Kaldırma.
   ⚠️ KARTIN KÖŞESİNDE, ekran görüntüsünün üstünde DEĞİL. Bir tur görselin sağ
      üstüne konuldu ve üç kartta da panelin kendi öğesini örttü (telefonun
      avatarı, aksiyon listesinin "Tümü" bağlantısı); mavi kartta da karakterin
      altında kaldı. Kartın köşesinde hiçbir şeyi örtmüyor ve üçünde aynı yerde.
   ⚠️ `koyu` = metni koyu olan kart (amber). Orada beyaz hap okunmuyor. */
/* ⚠️⚠️ 2026-09-20: ÜÇ ÇAĞRISI DA KALDIRILDI (PDF çalışması: "Örnek Görünüm
   yazılarını kaldırabilirsin"). Bileşen DURUYOR ama artık hiçbir yerden
   çağrılmıyor; geri istenirse üç kartın başına `<OrnekEtiketi />` (amber
   kartta `koyu`) koymak yeterli.
   ⚠️ Kartların içindeki ekranlar yine TEMSİLİ. Etiket kalktığı için
      ziyaretçiyi yanıltacak bir sayı EKLEME; bugünküler zaten gerçek bir
      hesabın verisi değil ve öyle sunulmuyor. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function OrnekEtiketi({ koyu = false }: { koyu?: boolean }) {
  return (
    <span
      /* ⚠️ MOBİLDE AKIŞTA, MASAÜSTÜNDE KÖŞEDE. Mutlak konumda bırakılınca
         390 px'te başlığın ikinci satırına biniyordu (ölçüldü). */
      className={`mb-4 self-start rounded-full px-2.5 py-1 font-mono text-[0.625rem] font-medium tracking-[0.1em] uppercase lg:absolute lg:top-8 lg:right-8 lg:z-20 lg:mb-0 ${
        koyu ? "bg-black/12 text-amber-ink/70" : "border border-white/15 bg-white/12 text-white/80"
      }`}
    >
      Örnek görünüm
    </span>
  );
}

function Karakter({ karakter, className }: { karakter: Karakter; className: string }) {
  return (
    <div className={`absolute z-10 ${karakter.oran} ${className}`}>
      <Image
        src={karakter.src}
        alt=""
        aria-hidden
        fill
        sizes="(min-width: 1280px) 280px, (min-width: 1024px) 230px, 190px"
        /* Kısa düşme gölgesi: bindiği şeritte öğeden ayrılsın. Temas gölgesi
           YOK, ayak görünmüyor. */
        className="object-contain object-top drop-shadow-[0_10px_22px_rgba(0,0,0,0.30)]"
      />
    </div>
  );
}

export function Bento() {
  return (
    <section className="band-genis pt-20 lg:pt-28" aria-labelledby="anlat-bento-baslik">
      <div className="wrap">
        <h2 id="anlat-bento-baslik" className="sr-only">
          Okami ile ne öğreniyorsunuz
        </h2>

        {/* ⚠️ max-w-[1080px] YOK: kartlar .wrap'ın 1140'ını dolduruyor (sayfanın
            omurgası). 768'den itibaren iki sütun; mor iki sütunu kaplıyor. */}
        <div className="grid gap-4 md:grid-cols-2">
          {/* MOR · geniş · TELEFON
              <1024: dikey (metin üstte, sahne altta). lg+: metin ve sahne
              MUTLAK, kart boyu min-h'den.
              ⚠️ md'de yatay YAPMA: 704 px kartta metin 275 px'e sıkışıyordu. */}
          <article className={`${KART_KABUK} ${YUZEY_MOR} p-6 md:col-span-2 lg:min-h-[520px] xl:min-h-[620px]`}>
            <div className="lg:absolute lg:top-[45%] lg:left-14">
              <h3 className={`${BASLIK} text-kart text-white lg:text-bolum-2`}>
                {/* ⚠️ 09-20 (PDF çalışması): "Yapay zekâ markanız hakkında ne
                    söylüyor?" -> aşağıdaki. Soru artık ürünün ölçtüğü şeyi
                    doğrudan soruyor: anılma değil ÖNERİLME. */}
                Yapay zekâ markanızı potansiyel müşterilerinize öneriyor mu?
              </h3>
              {/* METİN DEĞİŞTİ (2026-09-14, ziyaretçi değerlendirmesi, sentez 4.2).
                  Eskisi: "Sorularınızı motorlara tek tek soruyoruz ve cevapta
                  hangi markanın geçtiğini kaydediyoruz. Tahmin değil, cevabın
                  kendisi." İki iddiası da karşılıksızdı: cevap metni
                  saklanmıyor (citationScannerProcessor.js:127-142, şemada
                  cevap alanı yok) ve işletme taramasında cevaptaki öteki
                  markalar sayılmıyor (aynı dosya :574, rakip listesini
                  dolduran çağrı yok).
                  Yeni cümle tam olarak kaydedilen iki şeyi söylüyor:
                    · işletmenin adı cevap metninde geçiyor mu
                      (services/citation/detect.js:343)
                    · sitenin alan adı cevabın KAYNAKLARINDA geçiyor mu
                      (services/citation/detect.js:331)
                  Denetim notu: "cevapta sitenizin geçip geçmediğini" yazılmadı,
                  site cevap metninde değil kaynak listesinde aranıyor.
                  Geri almak için eski cümleyi yaz, ama iki iddiası da yanlıştı.
                  DENETİM (2026-09-14): ilk yazımda "soruyor" idi; öznesizdi ve
                  kişi eki ikinci yüklemle ("kaydediyoruz") uyuşmuyordu,
                  başlık yüzünden özne yapay zekâ gibi okunuyordu. */}
              <p className={`${GOVDE} text-white`}>
                Sorularınızı yapay zekâlara tek tek soruyoruz; cevapta işletmenizin
                adı geçiyor mu, siteniz kaynak olarak gösteriliyor mu, kaydediyoruz.
              </p>
            </div>
            <div className="flex-1" />

            {/* SAHNE. Telefon grubu `aspect-[9/19.5]`, alt %23'ü kart kenarının
                altında. Karakter kutusu grubun İÇİNDE (`left-[74%]`), yani
                bindirme her genişlikte telefon genişliğinin %26'sı.
                ⚠️ Grubun sağ uzaklığı karakterden türetiliyor: karakter kutusu
                   telefonun sağından `kutuGenişliği − 0,26 × W` kadar taşıyor,
                   kart kenarına 40 px kalsın diye o pay ekleniyor.
                   W 256 → 40 + 117 = 157 · W 330 → 40 + 151 = 191. */}
            <div className="relative isolate mt-8 -mb-6 h-[340px] max-[390px]:h-[300px] md:mx-auto md:w-[320px] lg:absolute lg:inset-y-0 lg:right-0 lg:m-0 lg:h-auto lg:w-[56%]">
              <div className="absolute bottom-0 left-0 aspect-[9/19.5] w-[200px] translate-y-[23%] max-[390px]:w-[176px] lg:left-auto lg:right-[169px] lg:w-[256px] xl:right-[207px] xl:w-[330px]">
                <TelefonKabuk durumCubugu className="relative z-0 w-full max-w-none">
                  {/* ⚠️ Telefonun içi GERÇEK PANEL EKRAN GÖRÜNTÜSÜ. Panel 560 px'te
                      kendi dar düzenini kuruyor, yani bu cihazda gördüğün şey
                      panelin gerçek mobil hali. `object-top`: alttan kesilsin,
                      üstteki başlık ve sayılar tam görünsün. */}
                  <Image
                    src="/img/anlat/panel-telefon-3.webp"
                    alt=""
                    aria-hidden
                    fill
                    sizes="(min-width: 1280px) 330px, 256px"
                    className="object-cover object-top"
                  />
                </TelefonKabuk>
                {/* ⚠️ SAĞ UZAKLIK KARAKTERİN GENİŞLİĞİNDEN TÜRETİLİYOR (yukarıdaki
                    grup kutusunda): right = 40 (kart kenar payı) + karakterKutuGenişliği
                    − 0,26 × W, karakterKutuGenişliği = h(%) × 2,1667 × W × dosyaOranı.
                    Öne eğilmiş poz (649/900) eski duruştan çok geniş; eski
                    sabitlerle kolu kartın sağ kenarından 84 px taşıyordu (ölçüldü).
                    W 256, h %68 → 377 × 0,521 = 196 → right 169
                    W 330, h %68 → 486 × 0,521 = 253 → right 207
                    ⚠️ bottom = 23 (telefonun gizli payı) − 0,15 × h = 13,4 */}
                <Karakter
                  karakter={KARAKTER_MOR}
                  /* ⚠️ TEK ÖLÇÜ YETİYOR: elleri arkada poz DAR (469/900), kutu
                     390 px kartta 153 px kalıyor ve sağdan 17 px pay var. Daha
                     geniş bir poza geçersen mobil için ayrı değer gerekir.
                     bottom = 23 (telefonun gizli payı) − 0,15 × 68 = 12,8 */
                  className="bottom-[12.8%] left-[74%] h-[68%]"
                />
              </div>
            </div>
          </article>

          {/* MAVİ · dikey · KARŞILAŞTIRMA PANELİ
              Panel sahnenin sol %70'inde, alt kenarı kartın dışına taşıyor
              (liste devam ediyor izlenimi). Karakter panelin sağ kenarına
              genişliğinin ~%26'sı kadar biniyor: 70% − 18% = 52%.
              ⚠️ Mobilde karakter bir kademe küçük ve biraz daha soldan
                 (48%): 342 px kartın iç alanı 294 px ve lg ölçüleriyle
                 karakterin kuyruğu sağdan taşıyordu (ölçüldü). */}
          <article className={`${KART_KABUK} ${YUZEY_MAVI} p-6 lg:p-10`}>
            <h3 className={`${BASLIK} text-kart text-white`}>Rakiplerinizin öne çıktığı yerleri görün.</h3>
            {/* METİN DEĞİŞTİ (2026-09-14, sentez 4.2 ve ölçüm raporu). Eskisi:
                "Aynı soruda kim anılıyor, siz nerede kalıyorsunuz. İkisini yan
                yana koyuyoruz." İşletme taramasında cevaptaki rakip adları
                sayılmıyor (citationScannerProcessor.js:574); rakip verisi
                rakibin kendi toplam oranı. Ölçülen şey şu: rakip, işletmeyle
                AYNI soru kümesiyle taranıyor (citationScannerProcessor.js:265,
                resolveQueries) ve fark skor eksi rakip ortalaması
                (controllers/insightsController.js:1070).
                Geri almak için eski cümleyi yaz, ama "aynı soruda kim anılıyor"
                ölçülmüyor. */}
            <p className={`${GOVDE} text-white`}>
              Rakiplerinizi sizinle aynı sorularla ölçüp skorlarınızı yan yana
              koyuyoruz.
            </p>
            <div className="flex-1" />
            <div className="relative isolate mt-8 -mb-6 h-[250px] lg:-mb-10 lg:h-[280px] xl:h-[300px]">
              <div className="absolute bottom-[-6%] left-0 z-0 w-[70%]">
                <PanelGorsel src="/img/anlat/panel-olcumler-2.webp" en={760} boy={432} alt="" />
              </div>
              <Karakter
                karakter={KARAKTER_MAVI}
                /* ⚠️ Kolları bağlı poz DAR (324/900): aynı yükseklikte öteki
                   kartlardan küçük görünüyor. Bir kademe uzun veriliyor. */
                className="bottom-[-16%] left-[46%] h-[102%] lg:left-[50%] lg:h-[120%]"
              />
            </div>
          </article>

          {/* AMBER · dikey · KOYU METİN · ADIM YIĞINI
              Yığın satırları sağdan daralıyor; karakterin parmağı en üstteki
              (en geniş) satırı gösteriyor. */}
          <article className={`${KART_KABUK} ${YUZEY_AMBER} p-6 lg:p-10`}>
            <h3 className={`${BASLIK} text-kart text-amber-ink`}>Önce hangi adımı atacağınızı bilin.</h3>
            {/* METİN DEĞİŞTİ (2026-09-14, sentez 4.2 ve dil kuralı). Eskisi:
                "Aksiyonlar ölçüme göre sıralanıyor. En çok farkı yaratacak olan
                üstte duruyor." İki sorun: "Aksiyonlar" yabancı kelime; "en çok
                farkı yaratacak" etkiyi ölçülmüş bir sonuç gibi söylüyordu.
                Sıra bir öncelik kararı, ölçülmüş fark değil:
                  · işler ölçüm gerekçelerinden türüyor, model kurallı listenin
                    dışına çıkamıyor (services/insights/actionWriter.js:130-145)
                  · her işin öncelik ve efor alanı var (actionWriter.js:257, :286)
                  · panel listeyi bu ikisinden türeyen kademeye göre sıralıyor
                    (panel/06-veri.js:512 ve :1358)
                Geri almak için eski cümleyi yaz, ama "en çok farkı yaratacak"
                iddiasını geri getirme. */}
            <p className={`${GOVDE} text-amber-ink/75`}>
              Yapılacak işler ölçüm sonucunuzdan çıkıyor ve önceliğe
              göre sıralanıyor. Önce yapılması gereken üstte duruyor.
            </p>
            <div className="flex-1" />
            {/* GÖVDE METNİ GÖRSELİN ARKASINDA KALIYORDU, ESKİDEN BERİ (2026-09-14
                ölçümü, yerel sunucu; paragrafın altı ile görselin üstü arası):
                1024px -2, 1280 / 1440 / 1512px -60. Eski cümleyle de aynıydı; o
                gün alınan "önce" ekran görüntüsünde amber kartın gövde metni hiç
                görünmüyor. Yeni metin 4 satır olunca ilk iki satırı görünür, son
                ikisi görselin altında kalıyordu.
                Sebep: aksiyon görseli sahneden uzun (kart içi genişliğin %70'i,
                760x977 oranı) ve alttan -%14 kaydığı için sahnenin ÜSTÜNDEN
                taşıyor; bu kart iki kartın uzunu olunca aradaki flex-1 boşluğu
                sıfır kalıyor ve taşan kısım paragrafın üstüne biniyor.
                ÇÖZÜM: lg ve üstünde sahnenin üst payı taşmadan türetiliyor, arada
                24px kalsın diye:
                  pay = %78,29 x kart içi genişlik - 1,14 x sahne boyu + 1,5rem, en az 2rem
                  (%78,29 = %70 x 850/760; 1,14 = sahne boyu + %14 alt kayması;
                  sahne lg'de 280px, xl'de 300px). Dikey margin yüzdesi kartın
                  GENİŞLİĞİNDEN hesaplanıyor, formül bu yüzden yüzdeyle yazıldı.
                  Çarpan 2026-09-14'e kadar %90 idi (%70 x 977/760); görselin
                  başlık şeridi kırpılınca (-3, 760x850) yeniden hesaplandı.
                Görsel ile karakter aynı sahnede, ikisi birlikte iniyor: aralarındaki
                kompozisyon değişmiyor. Bedeli: lg ve üstünde kart uzuyor (grid
                gereği mavi kart da, onun fazlası metin ile görsel arasına gidiyor).
                DİKKAT: aksiyon görselinin oranı değişirse %78,29'u da değiştir.
                ÖLÇÜLDÜ (2026-09-14, -3 görselle; paragrafın altı ile görselin
                üstü arası): 1280, 1400, 1440, 1512px 24px. 1024px'te taban
                (2rem) devrede, ara 44px ve metin ile karakterin başı arası
                54px. Taban bilerek korundu: sıfırlansaydı ara 24px olurdu ama
                karakterin başı metne yaklaşık 34px yaklaşırdı (hesap,
                ölçülmedi). 390px'te sahnenin üst payı sabit (mt-8), ara 87px;
                kırpmadan önce aynı yerde görselin başlık şeridi duruyordu.
                Karakterin parmağı üç genişlikte de ilk maddeyi gösteriyor
                (ekran görüntüsüyle bakıldı).
                Geri almak için iki mt-[max(...)] sınıfını sil. */}
            <div className="relative isolate mt-8 -mb-6 h-[250px] lg:-mb-10 lg:mt-[max(2rem,calc(78.29%_-_319.2px_+_1.5rem))] lg:h-[280px] xl:mt-[max(2rem,calc(78.29%_-_342px_+_1.5rem))] xl:h-[300px]">
              <div className="absolute bottom-[-14%] left-0 z-0 w-[70%]">
                <PanelGorsel src="/img/anlat/panel-aksiyon-3.webp" en={760} boy={850} alt="" />
              </div>
              <Karakter
                karakter={KARAKTER_AMBER}
                className="bottom-[-16%] left-[48%] h-[92%] lg:left-[52%] lg:h-[108%]"
              />
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
