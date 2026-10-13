/**
 * Holdout / kontrol grubu — diff-in-diff nedensellik (MOAT).
 *
 * "Doğrulanmış GEO"yu korelasyondan NEDENSELLİĞE taşır. Boost'lanan sorgular (treatment)
 * ile boost'lanmayan ama izlenen sorgular (control) arasındaki önce/sonra artış farkı:
 *   diff-in-diff = treatment artışı − control artışı.
 * treatment >> control → artış boost'tan KAYNAKLANIYOR (genel trend değil) → nedensel sonuç.
 * ikisi de eşit arttıysa → DÜRÜSTÇE "genel trend, boost'a izole edilemez".
 *
 * Boost MEKANİZMASINA dokunmaz; mevcut metrik + boost geçmişi üstünde ANALİZ katmanı.
 * computeHoldout SAF (per-query oran haritası alır); buildHoldoutAnalysis prisma alır.
 */

import prisma from '../db/prisma.js';
import { perQueryVisibility } from './boostVerifier.js';
import { completeMetrics } from '../citation/measurement.js';

const MARGIN_PCT = 5; // gürültüden ayır (yüzde puanı)

/** Hüküm verebilmek için her iki tarafta gereken en az sorgu sayısı. */
export const EN_AZ_KONTROL = 2;

/* ⚠️⚠️ "KULLANILAMIYOR" ARTIK ÇIPLAK BİR KOD DEĞİL (10-14). Bu analiz
   `no_control_group` / `no_boosted_queries` gibi kodlar döndürüyordu ve panel
   bunu HİÇ okumuyordu, yani müşteri için sessiz bir çıkmazdı: ürünün en güçlü
   parçası (artış bizden mi, genel trendden mi) hiç görünmüyordu. Artık her
   kullanılamama hâli NE EKSİK + NE YAPILMALI ile birlikte dönüyor. */
const SEBEP_METNI = Object.freeze({
  no_tenant: { baslik: 'Site bulunamadı.', ne_yapmali: null },
  no_boosted_queries: {
    baslik: 'Henüz yayınlanmış bir iyileştirme yok.',
    ne_yapmali: 'İlk iyileştirmeyi yayınlayın; artışın kaynağını ancak ondan sonra ayırt edebiliriz.',
  },
  no_control_group: {
    baslik: 'Karşılaştırma grubu kalmamış.',
    ne_yapmali: `İzlenen sorguların tamamı iyileştirildiği için artışın bizden mi yoksa genel trendden mi geldiğini ayıramıyoruz. En az ${EN_AZ_KONTROL} sorguyu iyileştirme dışında bırakın ya da yeni sorgu ekleyin.`,
  },
  /* ⚠️ ANAHTAR `need_two_scans` ÇÜNKÜ KOD ONU DÖNDÜRÜYOR. İlk yazımda
     `not_enough_metrics` yazmıştım; metin haritası sessizce ıskalar ve
     müşteriye genel "karşılaştırma yapılamadı" cümlesi giderdi. */
  need_two_scans: {
    baslik: 'Önce ve sonra ölçümü yetersiz.',
    ne_yapmali: 'En az iki tam tarama gerekiyor; haftalık tarama açıkken bu kendiliğinden oluşur.',
  },
});

/** Kullanılamama hâlini müşterinin okuyabileceği hâle çevirir. */
function kullanilamaz(reason, ek = {}) {
  const m = SEBEP_METNI[reason] || { baslik: 'Karşılaştırma yapılamadı.', ne_yapmali: null };
  return { available: false, reason, baslik: m.baslik, neYapmali: m.ne_yapmali, ...ek };
}

function normalizeQuery(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

/** Bir sorgu kümesinin önce→sonra ortalama görünürlük değişimi (hem önce hem sonra ölçülenler). */
function avgDelta(baselineByQuery, afterByQuery, queries) {
  let sum = 0;
  let n = 0;
  for (const q of queries) {
    const b = baselineByQuery[q];
    const a = afterByQuery[q];
    if (!a || !b || !b.total || !a.total) continue;
    sum += (a.rate - b.rate);
    n += 1;
  }
  return { avg: n ? sum / n : 0, n };
}

/**
 * @param {Object} baselineByQuery  perQueryVisibility (önce) — normalize sorgu anahtarlı
 * @param {Object} afterByQuery     perQueryVisibility (sonra)
 * @param {string[]} treatmentQueries  boost'lanan (normalize)
 * @param {string[]} controlQueries    kontrol (normalize)
 * @returns {{treatmentDeltaPct,controlDeltaPct,diffInDiff,treatmentN,controlN,verdict}}
 */
export function computeHoldout(baselineByQuery, afterByQuery, treatmentQueries, controlQueries, { marginPct = MARGIN_PCT } = {}) {
  const t = avgDelta(baselineByQuery, afterByQuery, treatmentQueries);
  const c = avgDelta(baselineByQuery, afterByQuery, controlQueries);
  const treatmentDeltaPct = Math.round(t.avg * 100);
  const controlDeltaPct = Math.round(c.avg * 100);
  const diffInDiff = treatmentDeltaPct - controlDeltaPct;
  let verdict;
  if (t.n < 2 || c.n < 2) verdict = 'insufficient';
  else if (treatmentDeltaPct > marginPct && diffInDiff > marginPct) verdict = 'causal';
  else if (treatmentDeltaPct > marginPct) verdict = 'trend';
  else verdict = 'flat';
  return { treatmentDeltaPct, controlDeltaPct, diffInDiff, treatmentN: t.n, controlN: c.n, verdict };
}

/* ⚠️⚠️ HÜKÜM METNİ BURADA, PANELDE DEĞİL. Dört hâlin anlamı ölçümün kendi
   tanımından geliyor; panelde yeniden yazılsaydı iki yüzey zamanla ayrışır ve
   "düz" sonucu bir yerde "henüz etki yok", başka yerde "işe yaramadı" diye
   okunurdu. Panel yalnız basıyor.
   ⚠️ `causal` bile GARANTİ DEĞİL: kontrol sorguları da site geneline yayınlanan
      varlıklardan etkileniyor (llms.txt / JSON-LD site çapında). Yani
      diff-in-diff gerçek etkinin ALT SINIRI; metinler bunu iddia edecek kadar
      ileri gitmiyor. */
export const HUKUM_METNI = Object.freeze({
  causal: {
    baslik: 'Artış iyileştirmeden geliyor',
    aciklama: 'İyileştirilen sorgular, dokunulmayan sorgulardan belirgin biçimde daha fazla arttı. Bu fark genel trendle açıklanamıyor.',
  },
  trend: {
    baslik: 'Artış var, ayrıştırılamıyor',
    aciklama: 'İyileştirilen sorgular arttı ama dokunulmayanlar da benzer arttı. Artışı iyileştirmeye bağlayamıyoruz; genel trend olabilir.',
  },
  flat: {
    baslik: 'Ölçülebilir artış yok',
    aciklama: 'İyileştirilen sorgularda gürültü sınırının üstünde bir artış görünmüyor.',
  },
  insufficient: {
    baslik: 'Hüküm için yeterli ölçüm yok',
    aciklama: 'Her iki grupta da hem önce hem sonra ölçülmüş en az iki sorgu gerekiyor.',
  },
});

/**
 * Tenant düzeyinde holdout: boost'lanan sorgu birleşimi (treatment) vs izlenen kalan
 * (control); en erken ve en güncel TAM metrikten önce/sonra. Anlamsızsa available:false.
 * @returns {Promise<{available,reason?,...}>}
 */
export async function buildHoldoutAnalysis(tenantId, { prismaClient = prisma, marginPct = MARGIN_PCT } = {}) {
  const tenant = await prismaClient.tenant.findUnique({ where: { id: tenantId }, select: { id: true, trackedQueries: true } });
  if (!tenant) return kullanilamaz('no_tenant');

  const boosts = await prismaClient.boostRun.findMany({
    where: { tenantId, status: { in: ['DEPLOYED', 'VERIFIED'] } },
    select: { targetQueries: true },
    take: 50,
  });
  const treatmentSet = new Set();
  for (const b of boosts) {
    for (const q of Array.isArray(b.targetQueries) ? b.targetQueries : []) treatmentSet.add(normalizeQuery(q));
  }
  treatmentSet.delete('');
  if (!treatmentSet.size) return kullanilamaz('no_boosted_queries');

  const allQueries = (Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : []).map(normalizeQuery).filter(Boolean);
  const treatmentQueries = allQueries.filter((q) => treatmentSet.has(q));
  const controlQueries = allQueries.filter((q) => !treatmentSet.has(q));
  if (controlQueries.length < EN_AZ_KONTROL) {
    /* Sayılar da dönüyor: panel "10 sorgunun 10'u iyileştirilmiş" diyebilsin.
       Çıplak bir kod müşteriye ne eksik olduğunu söylemiyordu. */
    return kullanilamaz('no_control_group', {
      izlenenToplam: allQueries.length,
      iyilestirilen: treatmentQueries.length,
      kontrolSayisi: controlQueries.length,
      gerekenKontrol: EN_AZ_KONTROL,
    });
  }

  const metrics = await prismaClient.citationMetric.findMany({
    where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 90,
    select: { score: true, selfMentions: true, scannedAt: true },
  });
  const completes = completeMetrics(metrics); // en güncel → en eski
  if (completes.length < 2) return kullanilamaz('need_two_scans', { tamTaramaSayisi: completes.length });
  const latest = completes[0];
  const baseline = completes[completes.length - 1];

  const baselineByQuery = perQueryVisibility(baseline, allQueries);
  const afterByQuery = perQueryVisibility(latest, allQueries);
  const holdout = computeHoldout(baselineByQuery, afterByQuery, treatmentQueries, controlQueries, { marginPct });

  return {
    available: true,
    ...holdout,
    ...(HUKUM_METNI[holdout.verdict] || {}),
    treatmentCount: treatmentQueries.length,
    controlCount: controlQueries.length,
    baselineAt: baseline.scannedAt || null,
    latestAt: latest.scannedAt || null,
  };
}

export default { computeHoldout, buildHoldoutAnalysis, HUKUM_METNI, EN_AZ_KONTROL };
