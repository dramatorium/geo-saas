/**
 * KREDİ KATALOĞU — bir işin kaç krediye mal olduğunun TEK KAYNAĞI.
 *
 * ⚠️⚠️ NEDEN KREDİ (2026-10-02 kullanıcı kararı). Önce üç ayrı aylık kova
 *    vardı: `manualScans`, `contentDrafts`, `boostRuns`. Üç kova üç ayrı
 *    sayaç, üç ayrı "neden durdu" cümlesi ve müşterinin panelde üç yerden
 *    okuduğu üç ayrı hak demekti. Daha kötüsü: kovalar GERÇEK MALİYETİ
 *    yansıtmıyordu. Bir manuel tarama ile bir teknik SEO taraması aynı kovadan
 *    1 düşüyordu, oysa birincisi 120 sağlayıcı çağrısı, ikincisi hiç LLM
 *    çağrısı yapmıyor.
 *
 * ⚠️⚠️ FİYATLAR ÖLÇÜLDÜ, SEÇİLMEDİ. Her satırın altındaki sayı `config/plans.js`
 *    içindeki maliyet ölçümlerinden geliyor (o notlar enstrümante koşumlarla
 *    çıkarılmıştı, tahminle değil). Bir fiyatı değiştirmeden önce o ölçümü
 *    tekrar yap; "biraz pahalı olsun" diye sayı büyütmek, müşteriye sattığımız
 *    şeyle harcadığımız şeyi ayrıştırır.
 *
 * ⚠️⚠️ ÖLÇEK: 1 KREDİ ≈ 12 SAĞLAYICI ÇAĞRISI. Taban buradan geliyor: 8 motorlu
 *    tam ölçüm (8 × 5 sorgu × 3 tekrar = 120 çağrı) 10 kredi olsun istendi,
 *    diğer her şey o ölçeğe oturtuldu. Ölçeği değiştirirsen PAKET KREDİLERİNİ
 *    de (`config/plans.js` → `aylikKredi`) aynı oranda değiştir, yoksa mevcut
 *    müşteri sessizce hak kaybeder.
 *
 * ⚠️ BİR İŞİN FİYATI SABİT, DEĞİŞKEN DEĞİL. "Motor sayısına göre hesapla" denendi
 *    ve ELENDİ: artık her pakette 8 motor var (2026-10-02 kararı), yani değişken
 *    tek girdisini kaybetti; üstelik değişken fiyat panelde "bu iş kaça mal
 *    olacak" sorusunu önceden cevaplanamaz yapardı.
 */

/* ⚠️⚠️ BU DOSYA HİÇBİR ŞEY IMPORT ETMİYOR ve etmemeli. İlk hâli
 *    `USAGE_OPERATIONS`u `services/billing/usageService.js`ten alıyordu;
 *    o dosya da fiyatları buradan okuyor, yani DÖNGÜ kuruluyordu
 *    (`config/plans.js` ile `contentDrafts` arasında aynı döngü bir kez
 *    yaşandı, `TASLAK_URETIM_BASINA_TAVAN` o yüzden katalogda duruyor).
 *    Anahtarlar düz dize yazılıyor; `test/kredi-katalogu.test.js` bunların
 *    `USAGE_OPERATIONS` ile BİREBİR aynı olduğunu kolluyor, yani ayrışma
 *    sessiz kalmıyor. */
const ISLER = Object.freeze({
  ONBOARDING: 'ONBOARDING',
  MANUAL_SCAN: 'MANUAL_SCAN',
  COMPARISON: 'COMPARISON',
  SCHEDULED_SCAN: 'SCHEDULED_SCAN',
  CONTENT_DRAFT: 'CONTENT_DRAFT',
  BOOST_RUN: 'BOOST_RUN',
});

/** İş türü → kredi fiyatı. */
export const KREDI_FIYATLARI = Object.freeze({
  /* ⚠️⚠️ KURULUM KREDİ YAKMIYOR (0) VE BU BİLİNÇLİ. İlk hâlinde 10 yazıyordu
     ve ÖLÇÜLDÜ: ücretsiz kademenin 15 kredisi kurulumu (10) ve hemen ardından
     koşan ilk ölçümü (10) birlikte karşılayamıyordu, yani ücretsiz kullanıcı
     kaydolduğu gün kurulumu tamamlayamıyordu.
     ⚠️ ÇİFT SAYIM OLURDU: `ONBOARDING` bir SİTE SLOTU rezervasyonu, bir iş
        değil. Kurulumun gerçek maliyeti hemen sonrasında ayrı ayrı rezerve
        edilen işlerden geliyor: ilk ölçüm (`MANUAL_SCAN`, 10) ve ilk varlık
        üretimi (`BOOST_RUN`, kurulumda kotadan muaf). Slota da fiyat yazmak
        aynı işi iki kez faturalamak olurdu.
     ⚠️ SLOT YİNE DE SINIRLI: kaç site kurabileceğin `PLAN_LIMITS.sites`
        kotasından geliyor (ücretsizde ömür boyu 1). Kredi 0 demek "bedava
        sınırsız site" demek DEĞİL.
     ⚠️ 0 GEÇERLİ BİR FİYAT, tanımsız değil: `krediFiyati` 0'ı kabul ediyor,
        katalogda OLMAYAN iş türünü reddediyor (fail-closed). İkisini
        karıştırma. */
  [ISLER.ONBOARDING]: 0,

  /* Elle başlatılan AI görünürlük ölçümü.
     ÖLÇÜM: 8 motor × 5 sorgu × 3 tekrar = 120 sağlayıcı çağrısı
     (`config/plans.js` → `RAKIP_HEPSI` notundaki çarpım). */
  [ISLER.MANUAL_SCAN]: 10,

  /* Rakip karşılaştırması. Rakip BAŞINA 5 sorgu × 8 motor = 40 çağrı, yani
     tam ölçümün üçte biri.
     ⚠️ Bu fiyat BİR rakip için. Üç rakip karşılaştıran iş üç kez rezerve
        ediyor; tek seferde 12 düşmek, iki rakibi düşen işte fazla keserdi. */
  [ISLER.COMPARISON]: 4,

  /* Haftalık/günlük nöbetin kendiliğinden açtığı ölçüm. Elle ölçümle AYNI iş,
     aynı fiyat.
     ⚠️ UCUZLATMA: "otomatik olduğu için indirimli olsun" denirse müşteri elle
        ölçümden kaçıp nöbeti sıklaştırmaya çalışır ve maliyet aynı kalır. */
  [ISLER.SCHEDULED_SCAN]: 10,

  /* İçerik taslağı ÜRETİMİ (birim: üretim çağrısı, taslak değil).
     ÖLÇÜM: 1 site metni çıkarımı + 1 LLM üretim çağrısı; bir çağrı en fazla
     `TASLAK_URETIM_BASINA_TAVAN` (3) taslak yazıyor. */
  [ISLER.CONTENT_DRAFT]: 5,

  /* Yapısal sinyal üretim koşusu (JSON-LD + llms.txt + meta birlikte).
     ÖLÇÜM: koşu başına 1-2 LLM çağrısı + 9 sayfa çekimi. */
  [ISLER.BOOST_RUN]: 3,
});

/**
 * Kredi kataloğunda olmayan iş türü ücretsiz DEĞİL, HATALI sayılır.
 *
 * ⚠️⚠️ FAIL-CLOSED, BİLEREK. `|| 0` yazmak yeni bir iş türünün sessizce bedava
 *    koşması demekti ve bu depoda tam olarak o sınıf (kapısız uç) dört kez
 *    çıktı. Fiyatsız bir iş rezervasyon alamıyor; hata loglanıyor ve ilk
 *    istekte fark ediliyor.
 */
export function krediFiyati(operation) {
  const fiyat = KREDI_FIYATLARI[operation];
  /* ⚠️ 0 GEÇERLİ (kurulum slotu), TANIMSIZ DEĞİL. `fiyat > 0` koşulu ilk
     hâlinde vardı ve 0 fiyatlı bir işi "katalogda yok" sayıp reddediyordu. */
  return Number.isInteger(fiyat) && fiyat >= 0 ? fiyat : null;
}

/** Panelde "bu iş kaça mal olur" cümlesi için okunur ad. */
export const KREDI_ISLEM_ADLARI = Object.freeze({
  [ISLER.ONBOARDING]: 'site kurulumu',
  [ISLER.MANUAL_SCAN]: 'görünürlük ölçümü',
  [ISLER.COMPARISON]: 'rakip karşılaştırması',
  [ISLER.SCHEDULED_SCAN]: 'otomatik ölçüm',
  [ISLER.CONTENT_DRAFT]: 'içerik taslağı üretimi',
  [ISLER.BOOST_RUN]: 'site iyileştirme çalışması',
});

export function krediIslemAdi(operation) {
  return KREDI_ISLEM_ADLARI[operation] || 'işlem';
}

export default { KREDI_FIYATLARI, krediFiyati, KREDI_ISLEM_ADLARI, krediIslemAdi };
