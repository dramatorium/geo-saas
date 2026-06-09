/**
 * GSC index özetini "neden alıntılanmadın" teşhis sinyaline çevirir (saf).
 *
 * Mantık: AI motorları (ve Google AI Overviews) bir sayfayı ancak Google onu
 * indexleyebiliyorsa güvenilir biçimde alıntılar. Index dışı / robots ile
 * engelli sayfa => GEO için kör nokta. Bu sinyal panelde ve koçlukta gösterilir.
 */

/**
 * @param {object|null} summary  client.buildIndexSummary çıktısı ({checked, indexed, problems})
 * @param {{connected?:boolean}} [opts]
 * @returns {{state:string, severity:string, title:string, detail:string, problems?:Array}}
 */
export function gscSignal(summary, { connected = true } = {}) {
  if (!connected) {
    return {
      state: 'not_connected',
      severity: 'info',
      title: 'Search Console bağlı değil',
      detail: 'Google Search Console’u bağlayınca sayfalarının Google’da indexlenip indexlenmediğini görürüz — index dışı sayfa AI tarafından da alıntılanamaz.',
    };
  }
  if (!summary || !Number(summary.checked)) {
    return {
      state: 'pending',
      severity: 'info',
      title: 'Index verisi henüz yok',
      detail: 'Search Console bağlı; ilk senkronla sayfa index durumu gelecek.',
    };
  }

  const checked = Number(summary.checked) || 0;
  const indexed = Number(summary.indexed) || 0;
  const problems = Array.isArray(summary.problems) ? summary.problems : [];

  if (indexed >= checked) {
    return {
      state: 'ok',
      severity: 'good',
      title: 'Sayfaların Google’da indexli',
      detail: `${indexed}/${checked} denetlenen sayfa indexli. AI motorlarının erişimi için temel koşul sağlanıyor.`,
    };
  }

  const robotsBlocked = problems.some((p) => p?.robotsTxtState === 'DISALLOWED');
  const allOut = indexed === 0;
  return {
    state: 'problem',
    severity: allOut ? 'critical' : 'warning',
    title: allOut ? 'Sayfaların Google’da indexli DEĞİL' : 'Bazı sayfaların indexli değil',
    detail:
      `${indexed}/${checked} sayfa indexli. ` +
      (robotsBlocked ? 'robots.txt en az bir sayfayı engelliyor. ' : '') +
      'Index dışı sayfa, AI motorları ve Google AI Overviews tarafından büyük olasılıkla erişilemez/alıntılanamaz — önce index sorununu çöz.',
    problems,
  };
}

export default { gscSignal };
