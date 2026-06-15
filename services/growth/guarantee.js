/**
 * Sonuç-bazlı / para-iade garantisi durumu — rakip-boşluğu kapatma (#2, GTM).
 *
 * Rakipler (Sheltron vb.) "iyileşme yoksa para iade" diyor ama nedenselliği ÖLÇMÜYOR
 * → garantileri blöf. Biz holdout + Wilson-anlamlı önce/sonra ölçtüğümüz için garantiyi
 * KANITLA destekleyebiliriz. Bu saf fonksiyon, zaten hesaplanan `proof` (summarizeBoostProof)
 * verisinden garanti durumunu türetir — satış kozunu ürün-içi, dürüst bir göstergeye çevirir.
 *
 * DÜRÜSTLÜK: artış yoksa "iade kapsamında" der (gizlemez); yeterli ölçüm yoksa "bekleniyor".
 * SAF: ağsız, DB'siz.
 */

// Garantinin "karşılandı" sayılması için minimum anlamlı artış (puan).
const MIN_DELTA = 5;

/**
 * @param {object|null} proof  summarizeBoostProof çıktısı: { beforePct, afterPct, deltaPct,
 *   significant: true|false|undefined, measuredQueries, days, sampleRuns }
 * @returns {{status, headline, detail, eligibleForRefund}}
 *   status: 'met' | 'on_track' | 'not_met' | 'no_data'
 */
export function assessGuarantee(proof) {
  if (!proof || typeof proof.deltaPct !== 'number') {
    return {
      status: 'no_data',
      headline: 'Sonuç garantisi: ölçüm bekleniyor',
      detail: 'Garanti durumu için önce/sonra AI görünürlük ölçümü gerekir (boost + yeniden tarama).',
      eligibleForRefund: false,
    };
  }
  const delta = proof.deltaPct;
  const significant = proof.significant === true;
  const queries = Number(proof.measuredQueries) || 0;

  if (significant && delta >= MIN_DELTA) {
    return {
      status: 'met',
      headline: `✓ Sonuç garantisi karşılandı: +${delta} puan AI görünürlük`,
      detail: `${queries ? `${queries} hedef sorguda ` : ''}istatistiksel anlamlı artış ölçüldü (Wilson/holdout) — kanıtlı sonuç.`,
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
