/**
 * Sonuç-bazlı / para-iade garantisi durumu — rakip-boşluğu kapatma (#2, GTM).
 *
 * Rakipler (Sheltron vb.) "iyileşme yoksa para iade" diyor ama nedenselliği ÖLÇMÜYOR
 * → garantileri blöf. Biz holdout + Wilson-anlamlı önce/sonra ölçtüğümüz için garantiyi
 * ÖLÇÜMLE destekleyebiliriz. Bu saf fonksiyon, zaten hesaplanan `boostResult` (summarizeBoostResult)
 * verisinden garanti durumunu türetir — satış kozunu ürün-içi, dürüst bir göstergeye çevirir.
 *
 * DÜRÜSTLÜK: artış yoksa "iade kapsamında" der (gizlemez); yeterli ölçüm yoksa "bekleniyor".
 * SAF: ağsız, DB'siz.
 */

// Garantinin "karşılandı" sayılması için minimum anlamlı artış (puan).
const MIN_DELTA = 5;

/**
 * @param {object|null} boostResult  summarizeBoostResult çıktısı: { beforePct, afterPct, deltaPct,
 *   significant: true|false|undefined, measuredQueries, days, sampleRuns }
 * @returns {{status, headline, detail, eligibleForRefund}}
 *   status: 'met' | 'on_track' | 'not_met' | 'no_data'
 */
export function assessGuarantee(boostResult) {
  if (!boostResult || typeof boostResult.deltaPct !== 'number') {
    return {
      status: 'no_data',
      headline: 'Sonuç garantisi: ölçüm bekleniyor',
      detail: 'Garanti durumu için önce/sonra AI görünürlük ölçümü gerekir (boost + yeniden tarama).',
      eligibleForRefund: false,
    };
  }
  /* ⚠️⚠️ KOMPOZİSYON DEĞİŞTİYSE GARANTİ İDDİA EDİLMEZ (08-17 hata düzeltmesi).
     Katmanlı savunma: `verifyBoostDeployment` artık motor seti değişmişken
     VERIFIED vermiyor, ama DÜZELTMEDEN ÖNCE oluşmuş VERIFIED kayıtlar
     veritabanında duruyor olabilir ve bu fonksiyon onlar için de çalışır.
     Para-iade garantisinin "karşılandı" demesi, ölçümün gerçekten yapıldığı
     anlamına gelmeli; ölçemediğimiz bir durumda "karşılandı" demek, iade hakkı
     doğmuş müşteriyi hakkından etmek olur. */
  /* ⚠️⚠️ `coverageUnknown` DA BURAYA BAĞLI (2026-08-28). `engineSetChanged`
     "kapsam DEĞİŞTİ" demek; `coverageUnknown` ise "kapsamı ÖLÇEMEDİM" demek
     (taban taramasının motor kırılımı yok, `compareCommonEngines` boş dönüyor).
     Kapı yalnız birincisine bakıyordu ve ikincisi SESSİZCE geçiyordu.
     ⚠️ Bu dosyanın kendi ölçütü ikisini de kapsıyor: "ölçemediğimiz bir durumda
        'karşılandı' demek, iade hakkı doğmuş müşteriyi hakkından etmek olur."
        Aynı belirsizlik iki yönde de AYNI cevabı gerektiriyor.
     ⚠️ `verifyBoostDeployment` artık kapsamı ölçemediğinde VERIFIED VERMİYOR,
        yani yeni kayıtlarda kaynak kapalı. Bu satır DÜZELTMEDEN ÖNCE oluşmuş
        VERIFIED kayıtlar için; onlar veritabanında duruyor ve bu fonksiyon
        onlar için de çalışıyor. Katmanlı savunmanın ikinci katmanı. */
  if (boostResult.engineSetChanged || boostResult.coverageUnknown) {
    const olcemedi = !boostResult.engineSetChanged;
    return {
      status: 'no_data',
      headline: olcemedi
        ? 'Sonuç garantisi: ölçüm kapsamı doğrulanamadı'
        : 'Sonuç garantisi: ölçüm kapsamı değişti',
      detail: olcemedi
        ? 'Taban ölçümünün motor kırılımı elimizde yok, yani iki sayının aynı şeyi ölçtüğünü '
          + 'doğrulayamıyoruz. Garanti durumu, motor seti sabitken yapılacak yeni bir ölçümle netleşir.'
        : 'Ölçümün başındaki ve sonundaki motor seti farklı; iki sayı aynı şeyi ölçmüyor. '
          + 'Garanti durumu, motor seti sabitken yapılacak yeni bir ölçümle netleşir.',
      eligibleForRefund: false,
      needsRemeasure: true,
    };
  }

  const delta = boostResult.deltaPct;
  const significant = boostResult.significant === true;
  const queries = Number(boostResult.measuredQueries) || 0;

  if (significant && delta >= MIN_DELTA) {
    return {
      status: 'met',
      headline: `✓ Sonuç garantisi karşılandı: +${delta} puan AI görünürlük`,
      detail: `${queries ? `${queries} hedef sorguda ` : ''}istatistiksel anlamlı artış ölçüldü (Wilson/holdout) — doğrulanmış sonuç.`,
      eligibleForRefund: false,
    };
  }
  if (delta > 0) {
    return {
      status: 'on_track',
      headline: `Eğilim olumlu (+${delta} puan) — kesinleşiyor`,
      detail: 'Artış var ama örneklem istatistiksel kesinlik için henüz küçük; ölçüm sürdükçe garanti netleşir.',
      eligibleForRefund: false,
    };
  }
  // delta <= 0 → dürüstçe iade kapsamı.
  return {
    status: 'not_met',
    headline: 'Henüz iyileşme yok — para-iade kapsamında',
    detail: 'Ölçülen önce/sonra AI görünürlüğünde artış saptanmadı; sonuç-bazlı garanti gereği iade hakkın var.',
    eligibleForRefund: true,
  };
}

export default { assessGuarantee };
