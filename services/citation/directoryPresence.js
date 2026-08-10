/**
 * 3. taraf otorite-dizin varlık denetimi — rakip-boşluğu kapatma (#1).
 *
 * 2026: AI motorları markaları en çok BAĞIMSIZ otorite dizinlerinden doğrular/
 * alıntılar (Wikipedia, Trustpilot, G2, Crunchbase, LinkedIn, Şikayetvar…).
 * Rakipler bunu "Digital Footprint / profil yerleştirme" diye satıyor. A1 off-site
 * oyun kitabı NEREDE GÖRÜNDÜĞÜNE (tarama sonucu) dayanır; bu katman PROAKTİF bir
 * checklist üretir: "AI'ın sık alıntıladığı dizinlerde profilin VAR MI?".
 *
 * DÜRÜSTLÜK: yokluk DOĞRULANAMAZ → 'missing' = "tespit edilemedi, kontrol et/oluştur"
 * (kesin "yoksun" DEMEZ). Tespit yalnız markanın KENDİ sameAs beyanından + AI'ın
 * gerçekten alıntıladığı domainlerden (citedDomains) türetilir — uydurma yok.
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

function normDomain(value) {
  let s = String(value || '').trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '');
  s = s.split('/')[0].split('?')[0].split('#')[0];
  return s;
}

function domainMatches(domain, base) {
  const d = normDomain(domain);
  return Boolean(d && (d === base || d.endsWith(`.${base}`)));
}

// AI motorlarının sık alıntıladığı/doğruladığı otorite dizinleri. importance 5 en yüksek.
// sectors: 'all' (her sektör) VEYA tenant sinyalinde (sector+keywords) geçen etiketler.
// TR pazarı + global karışık; yalnız GERÇEK, bilinen dizinler (uydurma yok).
const REGISTRY = [
  { key: 'wikipedia', label: 'Wikipedia / Wikidata', domains: ['wikipedia.org', 'wikidata.org'], importance: 5, sectors: ['all'],
    why: 'En güçlü otorite çıpası; hem canlı kaynak hem model eğitim verisi.',
    action: 'Bağımsız köklü kaynaklara dayalı bir Wikipedia maddesi + Wikidata kaydı hedefle.' },
  { key: 'linkedin', label: 'LinkedIn (şirket sayfası)', domains: ['linkedin.com'], importance: 4, sectors: ['all'],
    why: 'AI kurumsal kimliği/çalışan/otorite sinyallerini buradan doğrular.', action: 'Tam doldurulmuş LinkedIn şirket sayfası oluştur/güncelle.' },
  { key: 'trustpilot', label: 'Trustpilot', domains: ['trustpilot.com'], importance: 4, sectors: ['all'],
    why: 'Bağımsız değerlendirme; satın-alma niyetli sorgularda ağırlık taşır.', action: 'Trustpilot profili aç + gerçek müşteri yorumlarını topla.' },
  { key: 'sikayetvar', label: 'Şikayetvar', domains: ['sikayetvar.com'], importance: 4, sectors: ['all', 'tr'],
    why: 'TR pazarında güçlü güven/itibar sinyali; AI TR markaları için sık başvurur.', action: 'Şikayetvar marka profilini sahiplen + yanıt oranını yükselt.' },
  { key: 'crunchbase', label: 'Crunchbase', domains: ['crunchbase.com'], importance: 3, sectors: ['all', 'saas', 'teknoloji', 'startup', 'yazılım', 'fintech'],
    why: 'Şirket/kuruluş yapısal verisi; AI kurumsal profilleri buradan çeker.', action: 'Crunchbase şirket profili oluştur (kuruluş, ekip, finansman).' },
  { key: 'g2', label: 'G2', domains: ['g2.com'], importance: 4, sectors: ['saas', 'yazılım', 'software', 'teknoloji', 'b2b'],
    why: 'B2B/SaaS yazılım kararı sorgularında AI’ın baskın alıntı kaynağı.', action: 'G2 ürün profili + müşteri değerlendirmeleri topla.' },
  { key: 'capterra', label: 'Capterra', domains: ['capterra.com'], importance: 3, sectors: ['saas', 'yazılım', 'software', 'b2b'],
    why: 'Yazılım karşılaştırma sorgularında sık alıntılanır.', action: 'Capterra ürün listesi oluştur.' },
  { key: 'clutch', label: 'Clutch', domains: ['clutch.co'], importance: 4, sectors: ['ajans', 'agency', 'danışmanlık', 'danismanlik', 'hizmet', 'b2b', 'pazarlama'],
    why: 'Ajans/hizmet sağlayıcı sorgularında AI’ın baskın kaynağı.', action: 'Clutch profili + doğrulanmış müşteri görüşmeleri ekle.' },
  { key: 'tripadvisor', label: 'Tripadvisor', domains: ['tripadvisor.com', 'tripadvisor.com.tr'], importance: 4, sectors: ['turizm', 'otel', 'restoran', 'seyahat', 'travel', 'konaklama'],
    why: 'Turizm/konaklama sorgularında baskın inceleme kaynağı.', action: 'Tripadvisor işletme profilini sahiplen + yorum topla.' },
  { key: 'doktortakvimi', label: 'Doktortakvimi', domains: ['doktortakvimi.com'], importance: 3, sectors: ['sağlık', 'saglik', 'klinik', 'doktor', 'diş', 'dis', 'estetik'],
    why: 'TR sağlık sorgularında güçlü dizin/randevu otoritesi.', action: 'Doktortakvimi profili oluştur/güncelle.' },
];

const UNIVERSAL_TAGS = new Set(['all']);

function isRelevant(entry, signal) {
  if (entry.sectors.some((t) => UNIVERSAL_TAGS.has(t))) return true;
  return entry.sectors.some((tag) => signal.includes(tag));
}

/**
 * @param {object} args
 * @param {string[]} [args.sameAsLinks]  markanın beyan ettiği profil URL'leri
 * @param {string[]} [args.citedDomains] AI taramalarında markayla anılan domainler (opsiyonel zenginleştirme)
 * @param {string}   [args.sector]
 * @param {string[]} [args.keywords]
 * @returns {{directories, recommendations, summary, source}}
 */
export function buildDirectoryPresence({ sameAsLinks = [], citedDomains = [], sector = '', keywords = [] } = {}) {
  const signal = [sector, ...(Array.isArray(keywords) ? keywords : [])].join(' ').toLowerCase();
  const ownDomains = (Array.isArray(sameAsLinks) ? sameAsLinks : []).map(normDomain).filter(Boolean);
  const cited = new Set((Array.isArray(citedDomains) ? citedDomains : []).map(normDomain).filter(Boolean));

  const relevant = REGISTRY.filter((e) => isRelevant(e, signal));
  const directories = relevant.map((e) => {
    const declared = ownDomains.some((d) => e.domains.some((base) => domainMatches(d, base)));
    const isCited = [...cited].some((d) => e.domains.some((base) => domainMatches(d, base)));
    // 'cited' (AI seni orada anıyor) > 'detected' (profili beyan etmişsin) > 'missing'.
    const status = isCited ? 'cited' : declared ? 'detected' : 'missing';
    return {
      key: e.key, label: e.label, importance: e.importance, status,
      why: e.why,
      // DÜRÜSTLÜK: 'missing' kesin yokluk DEĞİL → "kontrol et/oluştur".
      action: status === 'missing' ? `Profil var mı kontrol et; yoksa oluştur — ${e.action}` : null,
    };
  }).sort((a, b) => {
    const rank = { missing: 0, detected: 1, cited: 2 };
    return rank[a.status] - rank[b.status] || b.importance - a.importance;
  });

  const missing = directories.filter((d) => d.status === 'missing');
  const recommendations = missing
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 6)
    .map((d) => ({ key: d.key, label: d.label, importance: d.importance, why: d.why, action: d.action }));

  const summary = {
    total: directories.length,
    citedCount: directories.filter((d) => d.status === 'cited').length,
    detectedCount: directories.filter((d) => d.status === 'detected').length,
    missingCount: missing.length,
    missingHighValue: missing.filter((d) => d.importance >= 4).map((d) => d.label),
    coveragePct: directories.length
      ? Math.round((directories.filter((d) => d.status !== 'missing').length / directories.length) * 100)
      : 0,
  };

  return { directories, recommendations, summary, source: 'directory-presence-2026' };
}

export default { buildDirectoryPresence };
