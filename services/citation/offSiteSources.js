/**
 * Off-site (saha-dışı) GEO zekâsı — A1.
 *
 * 2026 araştırması: AI motorları en çok BAĞIMSIZ 3. taraf kaynakları alıntılıyor
 * (Reddit #2 kaynak, Wikipedia, YouTube, haber/medya). Marka kendi sitesinde ne
 * yaparsa yapsın, bu kaynaklarda görünmüyorsa AI yanıtlarına giremiyor.
 *
 * Bu katman, `sourceGap.buildSourceGapAnalysis` zaten topladığı kaynak domainlerini
 * (rakibin/otoritenin alıntılandığı ama markanın görünmediği) off-site oyun kitabı
 * türlerine sınıflar ve önceliklendirilmiş, somut bir AKSİYON PLANI üretir.
 *
 * DÜRÜSTLÜK: yalnız gerçek tarama verisinden türer (uydurma kaynak/öneri yok);
 * türü güvenle bilinmeyen domain 'other' kalır (yanlış etiketlemekten iyidir).
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

import { sourceDomain } from './sourceGap.js';

function matchesDomain(domain, base) {
  const d = String(domain || '').toLowerCase().replace(/^www\./, '');
  return Boolean(d && (d === base || d.endsWith(`.${base}`)));
}
function matchesAny(domain, bases) {
  return bases.some((base) => matchesDomain(domain, base));
}

const REDDIT = ['reddit.com'];
const WIKI = ['wikipedia.org', 'wikidata.org', 'wikimedia.org', 'wikivoyage.org'];
const YOUTUBE = ['youtube.com', 'youtu.be'];
const QA = ['quora.com', 'stackexchange.com', 'stackoverflow.com', 'superuser.com',
  'serverfault.com', 'askubuntu.com', 'eksisozluk.com'];
const SOCIAL = ['facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'twitter.com',
  'tiktok.com', 'threads.net', 'pinterest.com'];
// Yüksek-güvenli haber/yayın (global + TR pazarı). Kapsam dışı haber 'other' kalır.
const NEWS = ['nytimes.com', 'bbc.com', 'bbc.co.uk', 'theguardian.com', 'reuters.com',
  'bloomberg.com', 'forbes.com', 'techcrunch.com', 'cnn.com', 'medium.com', 'substack.com',
  'hurriyet.com.tr', 'milliyet.com.tr', 'sabah.com.tr', 'sozcu.com.tr', 'haberturk.com',
  'ntv.com.tr', 'cnnturk.com', 'webrazzi.com', 'donanimhaber.com', 'shiftdelete.net', 'chip.com.tr'];
const REVIEW = ['trustpilot.com', 'tripadvisor.com', 'yelp.com', 'g2.com', 'capterra.com',
  'trustradius.com', 'sikayetvar.com'];
const REVIEW_SIGNAL = /(?:değerlendirme|inceleme|review|trustpilot|tripadvisor|yorum|şikayet)/i;
const DIRECTORY_SIGNAL = /(?:dizin|directory|firma|işletme|isletme|liste|listing|rehber|yellowpages)/i;

/**
 * Bir domaini off-site oyun kitabı türüne sınıflar.
 * @returns {'reddit'|'wikipedia'|'youtube'|'qa'|'social'|'news'|'review'|'directory'|'other'}
 */
export function classifyOffSiteSource(domain, title = '') {
  const d = String(domain || '').toLowerCase().replace(/^www\./, '');
  if (!d) return 'other';
  if (matchesAny(d, REDDIT)) return 'reddit';
  if (matchesAny(d, WIKI)) return 'wikipedia';
  if (matchesAny(d, YOUTUBE)) return 'youtube';
  if (matchesAny(d, QA)) return 'qa';
  if (matchesAny(d, NEWS)) return 'news';
  if (matchesAny(d, REVIEW)) return 'review';
  if (matchesAny(d, SOCIAL)) return 'social';
  const signal = `${d} ${title || ''}`;
  if (REVIEW_SIGNAL.test(signal)) return 'review';
  if (DIRECTORY_SIGNAL.test(signal)) return 'directory';
  return 'other';
}

// Oyun kitabı: tür → etiket + öncelik (5 en yüksek) + neden + somut aksiyon (TR).
// Öncelikler 2026 alıntı-payı bulgularına göre (Reddit/Wikipedia/haber en yüksek).
const PLAYBOOK = {
  reddit: {
    label: 'Reddit',
    priority: 5,
    why: 'AI aramada en çok alıntılanan 2. kaynak; gerçek kullanıcı tartışmasını temsil eder.',
    action: 'Markanı/kategorini konuşan ilgili subreddit’lerde DÜRÜST katıl, soru-cevaplara değer kat (spam değil).',
  },
  wikipedia: {
    label: 'Wikipedia / Wikidata',
    priority: 5,
    why: 'Hem canlı kaynak hem model eğitim verisi; en güçlü otorite çıpası.',
    action: 'Kategori/marka için köklü bağımsız kaynaklara dayalı bir Wikipedia maddesi + Wikidata kaydı hedefle.',
  },
  news: {
    label: 'Haber / Medya',
    priority: 4,
    why: 'Bağımsız editoryal doğrulama; ChatGPT/Perplexity haber kaynaklarını belirgin tercih eder.',
    action: 'Dijital PR: sektör haberlerinde yer al, basın bülteni + gazeteci ilişkisi kur.',
  },
  qa: {
    label: 'Soru-Cevap (Quora/StackExchange/Ekşi)',
    priority: 3,
    why: 'Doğrudan soru-cevap formatı AI’ın yanıtlarda sevdiği yapı.',
    action: 'Uzman olarak ilgili sorulara kaliteli, kaynaklı cevaplar yaz.',
  },
  youtube: {
    label: 'YouTube',
    priority: 3,
    why: 'Video alıntılarının baskın kaynağı (transkript + açıklama üzerinden).',
    action: 'Sık sorulan sorulara video çek; doğru transkript + ayrıntılı açıklama ekle.',
  },
  review: {
    label: 'İnceleme / Değerlendirme',
    priority: 3,
    why: 'Bağımsız sosyal sinyal; satın-alma niyetli sorgularda ağırlık taşır.',
    action: 'Trustpilot/Google/sektör inceleme sitelerinde gerçek yorum tabanını büyüt.',
  },
  directory: {
    label: 'Dizin / Rehber',
    priority: 2,
    why: 'Yapısal işletme verisi; yerel AEO için temel.',
    action: 'Sektör dizinlerinde tutarlı NAP (ad-adres-telefon) ile yer al.',
  },
  social: {
    label: 'Sosyal medya',
    priority: 2,
    why: 'Marka varlığı + güncellik sinyali.',
    action: 'LinkedIn/X gibi platformlarda kategori içeriğiyle aktif ol.',
  },
};
const LABEL = { competitor: 'Rakip sitesi', own: 'Kendi siteniz', other: 'Diğer' };

function labelFor(type) {
  return PLAYBOOK[type]?.label || LABEL[type] || type;
}

/**
 * @param {object} args
 * @param {Array} args.sourceDomains  buildSourceGapAnalysis().sourceDomains (dış domain istatistikleri)
 * @param {Array} args.runs           metric.selfMentions.runs (ownCited tespiti için)
 * @param {string} args.tenantDomain  markanın kendi domaini
 * @returns {{ownCited, byType, recommendations, summary, source}}
 */
export function buildOffSiteStrategy({ sourceDomains = [], runs = [], tenantDomain = '' } = {}) {
  const td = String(tenantDomain || '').toLowerCase().replace(/^www\./, '');
  // Markanın KENDİ sayfası bir kaynak olarak alıntılandı mı? (güçlü pozitif sinyal)
  let ownCited = false;
  if (td) {
    for (const run of Array.isArray(runs) ? runs : []) {
      const sources = Array.isArray(run?.sources) ? run.sources : [];
      if (sources.some((s) => matchesDomain(sourceDomain(s?.uri || s?.url || s?.domain || ''), td))) {
        ownCited = true;
        break;
      }
    }
  }

  const typeMap = new Map();
  for (const item of Array.isArray(sourceDomains) ? sourceDomains : []) {
    const type = item?.type === 'competitor'
      ? 'competitor'
      : classifyOffSiteSource(item?.domain, item?.sampleTitle);
    const cur = typeMap.get(type) || {
      type, citations: 0, gapCitations: 0,
      domains: new Set(), queries: new Set(), competitorNames: new Set(), samples: [],
    };
    cur.citations += Number(item?.count) || 0;
    cur.gapCitations += Number(item?.gapCount) || 0;
    if (item?.domain) cur.domains.add(item.domain);
    for (const q of (item?.gapQueries?.length ? item.gapQueries : (item?.queries || []))) cur.queries.add(q);
    if (item?.competitorName) cur.competitorNames.add(item.competitorName);
    if (cur.samples.length < 4 && item?.domain) {
      cur.samples.push({ domain: item.domain, url: item.sampleUrl || null, gapCount: Number(item?.gapCount) || 0 });
    }
    typeMap.set(type, cur);
  }

  const byType = [...typeMap.values()].map((t) => ({
    type: t.type,
    label: labelFor(t.type),
    citations: t.citations,
    gapCitations: t.gapCitations,
    domainCount: t.domains.size,
    queries: [...t.queries].slice(0, 6),
    competitorNames: [...t.competitorNames].slice(0, 5),
    samples: t.samples,
  })).sort((a, b) => b.gapCitations - a.gapCitations || b.citations - a.citations);

  const recommendations = byType
    .filter((t) => PLAYBOOK[t.type] && t.gapCitations > 0)
    .map((t) => ({
      type: t.type,
      label: PLAYBOOK[t.type].label,
      priority: PLAYBOOK[t.type].priority,
      why: PLAYBOOK[t.type].why,
      action: PLAYBOOK[t.type].action,
      gapCitations: t.gapCitations,
      exampleDomains: [...new Set(t.samples.map((s) => s.domain))].slice(0, 3),
      exampleQueries: t.queries.slice(0, 3),
      competitorPresent: t.competitorNames.length > 0,
    }))
    .sort((a, b) => b.priority - a.priority || b.gapCitations - a.gapCitations)
    .slice(0, 8);

  const has = (type) => byType.some((t) => t.type === type && t.citations > 0);
  const summary = {
    ownCited,
    totalExternalCitations: byType.reduce((s, t) => s + t.citations, 0),
    totalGapCitations: byType.reduce((s, t) => s + t.gapCitations, 0),
    distinctSourceTypes: byType.length,
    topGapType: recommendations[0]?.type || null,
    redditCited: has('reddit'),
    wikipediaCited: has('wikipedia'),
    newsCited: has('news'),
    youtubeCited: has('youtube'),
  };

  return { ownCited, byType, recommendations, summary, source: 'ai-citation-sources-2026' };
}

export default { classifyOffSiteSource, buildOffSiteStrategy };
