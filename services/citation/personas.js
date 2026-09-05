/**
 * Persona simülasyonu (G2) — alıcı-zihniyeti sorgu kapsaması.
 *
 * Her alıcı farklı zihniyetle arar: fiyat-odaklı "uygun fiyatlı X", kalite-odaklı
 * "en iyi X", acil "7/24 X"... Funnel (Keşif/Değerlendirme/Karar) AŞAMAYI ölçer;
 * persona NİYET-TONUNU ölçer (dik eksen). Bu modül markanın izlediği sorguların
 * hangi personaları kapsadığını çıkarır → izlenmeyen persona = göremediğin açık.
 *
 * DÜRÜST: kapsama, tenant'ın GERÇEK tracked sorgularına göre; öneri = eklenecek
 * persona sorgusu. SAF: ağsız, DB'siz → kolay test.
 */

function norm(value) {
  return String(value || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
}

/**
 * ALICI PERSONALARI — TEK TAKSONOMİ.
 *
 * ⚠️⚠️ DIŞA AÇIK, ÇÜNKÜ TEK KAYNAK OLMALI. Sentetik kitle simülasyonu
 *    (`services/audience/ikiz.js`) aynı listeyi kullanıyor. İkinci bir persona
 *    listesi açmak, "fiyat-odaklı alıcı" kavramının iki ayrı yerde tanımlanması
 *    ve zamanla ayrışması demek olurdu; o gün sorgu kapsaması ile simülasyon
 *    birbirini tutmayan iki tablo gösterirdi.
 */
export const PERSONAS = [
  { key: 'price', label: 'Fiyat-odaklı', desc: 'en uygun/hesaplı arayan', mods: ['uygun fiyat', 'ucuz', 'hesaplı', 'fiyat', 'ekonomik'], q: (c) => `uygun fiyatlı ${c}` },
  { key: 'quality', label: 'Kalite-odaklı', desc: 'en iyi/profesyonel arayan', mods: ['en iyi', 'kaliteli', 'profesyonel', 'lüks'], q: (c) => `en iyi ${c}` },
  { key: 'urgency', label: 'Aciliyet-odaklı', desc: 'acil/hemen/7-24 arayan', mods: ['acil', 'hemen', 'aynı gün', '7/24', 'nöbetçi', 'hızlı'], q: (c) => `acil ${c}` },
  { key: 'trust', label: 'Güven-odaklı', desc: 'güvenilir/yorumlu/referanslı arayan', mods: ['güvenilir', 'yorum', 'referans', 'tavsiye', 'sertifikalı'], q: (c) => `güvenilir ${c} tavsiye` },
  { key: 'local', label: 'Yerel / yakınlık', desc: 'yakınımda/en yakın arayan', mods: ['yakın', 'yakınımda', 'en yakın', 'nerede', 'bölge'], q: (c, city) => (city ? `${city} ${c}` : `yakınımda ${c}`) },
];

/** Sektör için her persona'nın örnek sorgusu (SAF). */
export function buildPersonaQueries(sector, { city = '' } = {}) {
  const c = norm(sector) || 'hizmet';
  const cityN = norm(city);
  return PERSONAS.map((p) => ({
    key: p.key,
    label: p.label,
    desc: p.desc,
    query: p.q(c, cityN).replace(/\s+/g, ' ').trim(),
  }));
}

/**
 * Tenant'ın izlediği sorgular hangi personaları kapsıyor?
 * @param {string} sector
 * @param {string[]} trackedQueries
 * @returns {{personas, total, coveredCount, missing, note}}
 */
export function buildPersonaCoverage(sector, trackedQueries = [], { city = '' } = {}) {
  const tracked = (Array.isArray(trackedQueries) ? trackedQueries : []).map(norm).filter(Boolean);
  const c = norm(sector) || 'hizmet';
  const cityN = norm(city);
  const personas = PERSONAS.map((p) => {
    const covered = tracked.some((tq) => p.mods.some((m) => tq.includes(norm(m))));
    return {
      key: p.key,
      label: p.label,
      desc: p.desc,
      covered,
      suggestedQuery: p.q(c, cityN).replace(/\s+/g, ' ').trim(),
    };
  });
  const coveredCount = personas.filter((p) => p.covered).length;
  return {
    personas,
    total: personas.length,
    coveredCount,
    missing: personas.filter((p) => !p.covered).map((p) => ({ key: p.key, label: p.label, suggestedQuery: p.suggestedQuery })),
    note: 'Funnel AŞAMAYI, persona NİYET-TONUNU ölçer. İzlemediğin persona = göremediğin görünürlük açığı; önerilen sorguları tracked listene ekle.',
  };
}

export default { PERSONAS, buildPersonaQueries, buildPersonaCoverage };
