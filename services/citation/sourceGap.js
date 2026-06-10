/**
 * AI kaynak boşluğu analizi.
 *
 * Motorların döndürdüğü kaynakları güvenli/küçük bir biçimde saklar ve son
 * taramada marka görünmezken hangi rakip/otorite domainlerinin kaynak seçildiğini
 * sorgu + motor bazında açıklar.
 */

const MAX_SOURCES_PER_RUN = 8;
const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'gclsrc', 'mc_cid', 'mc_eid', 'ref', 'referrer',
  'utm_campaign', 'utm_content', 'utm_medium', 'utm_source', 'utm_term',
]);
const SENSITIVE_PARAM = /(?:access|api|auth|code|credential|key|secret|sig|token)/i;

function cleanText(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function sourceDomain(value) {
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
      .hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function domainMatches(candidate, expected) {
  return Boolean(candidate && expected && (candidate === expected || candidate.endsWith(`.${expected}`)));
}

/** Kaynak URL'sinden kimlik bilgisi/hash/takip parametrelerini atar. */
export function normalizeSource(source) {
  try {
    const url = new URL(String(source?.uri || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.username = '';
    url.password = '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || SENSITIVE_PARAM.test(key)) url.searchParams.delete(key);
    }
    const domain = sourceDomain(url.toString());
    if (!domain) return null;
    return {
      uri: url.toString().slice(0, 1000),
      title: cleanText(source?.title, 180),
      domain,
    };
  } catch {
    return null;
  }
}

export function sanitizeSources(sources, max = MAX_SOURCES_PER_RUN) {
  const out = [];
  const seen = new Set();
  for (const source of Array.isArray(sources) ? sources : []) {
    const normalized = normalizeSource(source);
    if (!normalized || seen.has(normalized.uri)) continue;
    seen.add(normalized.uri);
    out.push(normalized);
    if (out.length >= max) break;
  }
  return out;
}

function competitorForSource(source, competitors) {
  return competitors.find((competitor) => {
    const domain = sourceDomain(competitor?.url);
    if (domainMatches(source.domain, domain)) return true;
    const title = source.title.toLocaleLowerCase('tr');
    const name = cleanText(competitor?.name, 120).toLocaleLowerCase('tr');
    return name.length >= 3 && title.includes(name);
  }) || null;
}

/**
 * @returns {{gaps:Array, opportunities:Array, sourceDomains:Array, summary:object}}
 */
export function buildSourceGapAnalysis({ metric, tenant, competitors = [] } = {}) {
  const tenantDomain = sourceDomain(tenant?.url);
  const gapMap = new Map();
  const domainStats = new Map();

  for (const run of Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : []) {
    const sources = sanitizeSources(run?.sources);
    if (!sources.length) continue;

    const external = sources.filter((source) => !domainMatches(source.domain, tenantDomain));
    for (const source of external) {
      const competitor = competitorForSource(source, competitors);
      const current = domainStats.get(source.domain) || {
        domain: source.domain,
        count: 0,
        queries: new Set(),
        engines: new Set(),
        sampleUrl: source.uri,
        sampleTitle: source.title,
        competitorName: competitor?.name || null,
      };
      current.count += 1;
      if (run.query) current.queries.add(run.query);
      if (run.engine) current.engines.add(run.engine);
      if (!current.competitorName && competitor?.name) current.competitorName = competitor.name;
      domainStats.set(source.domain, current);
    }

    if (run?.visible || run?.mentioned || run?.cited || !external.length) continue;
    const gapSources = external.slice(0, 5).map((source) => {
      const competitor = competitorForSource(source, competitors);
      return {
        ...source,
        type: competitor ? 'competitor' : 'authority',
        competitorName: competitor?.name || null,
      };
    });
    const query = cleanText(run.query, 180);
    const engine = cleanText(run.engine, 60);
    const engineLabel = cleanText(run.engineLabel || run.engine, 100);
    const key = `${engine}::${query.toLocaleLowerCase('tr')}`;
    const current = gapMap.get(key) || { query, engine, engineLabel, sources: [] };
    const seen = new Set(current.sources.map((source) => source.uri));
    for (const source of gapSources) {
      if (!seen.has(source.uri)) current.sources.push(source);
      seen.add(source.uri);
    }
    current.sources = current.sources.slice(0, 8);
    gapMap.set(key, current);
  }

  const gaps = [...gapMap.values()].map((gap) => ({
    ...gap,
    message: `${gap.engineLabel}, "${gap.query}" sorgusunda ${gap.sources.map((source) => source.competitorName || source.domain).join(', ')} kaynaklarını gösteriyor; sizi göstermiyor.`,
  }));
  const sourceDomains = [...domainStats.values()]
    .map((item) => ({
      ...item,
      queries: [...item.queries].slice(0, 8),
      engines: [...item.engines].slice(0, 8),
      type: item.competitorName ? 'competitor' : 'authority',
    }))
    .sort((a, b) => b.count - a.count || b.queries.length - a.queries.length)
    .slice(0, 20);

  return {
    gaps: gaps.slice(0, 20),
    opportunities: sourceDomains.filter((item) => item.type === 'authority').slice(0, 10),
    sourceDomains,
    summary: {
      gapRuns: gaps.length,
      externalDomains: sourceDomains.length,
      competitorDomains: sourceDomains.filter((item) => item.type === 'competitor').length,
      authorityDomains: sourceDomains.filter((item) => item.type === 'authority').length,
    },
  };
}

export default { sourceDomain, normalizeSource, sanitizeSources, buildSourceGapAnalysis };
