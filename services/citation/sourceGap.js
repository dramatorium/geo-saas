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
const SOCIAL_DOMAINS = new Set([
  'facebook.com', 'instagram.com', 'linkedin.com', 'tiktok.com',
  'twitter.com', 'x.com', 'youtube.com',
]);
const REVIEW_SIGNAL = /(?:değerlendirme|inceleme|review|trustpilot|tripadvisor|yorum)/i;
const DIRECTORY_SIGNAL = /(?:dizin|directory|firma|işletme|isletme|liste|listing|rehber|yellowpages)/i;
const OPAQUE_SOURCE_DOMAINS = new Set([
  'vertexaisearch.cloud.google.com',
]);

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

export function sourceType(source, competitor = null) {
  if (competitor) return 'competitor';
  const signal = `${source?.domain || ''} ${source?.uri || ''} ${source?.title || ''}`;
  if ([...OPAQUE_SOURCE_DOMAINS].some((domain) => domainMatches(source?.domain, domain))) return 'opaque';
  if ([...SOCIAL_DOMAINS].some((domain) => domainMatches(source?.domain, domain))) return 'social';
  if (REVIEW_SIGNAL.test(signal)) return 'review';
  if (DIRECTORY_SIGNAL.test(signal)) return 'directory';
  return 'authority';
}

/** Tarama kaydında kaynakların gerçekten ne ölçüde geldiğini özetler. */
export function buildSourceCoverage(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  const domains = new Set();
  let runsWithSources = 0;
  for (const run of list) {
    const sources = sanitizeSources(run?.sources);
    if (sources.length) runsWithSources += 1;
    for (const source of sources) domains.add(source.domain);
  }
  return {
    totalRuns: list.length,
    runsWithSources,
    sourceRate: list.length ? Math.round((runsWithSources / list.length) * 10_000) / 10_000 : 0,
    uniqueDomains: domains.size,
  };
}

/**
 * @returns {{gaps:Array, opportunities:Array, sourceDomains:Array, summary:object}}
 */
export function buildSourceGapAnalysis({ metric, tenant, competitors = [] } = {}) {
  const tenantDomain = sourceDomain(tenant?.url);
  const gapMap = new Map();
  const domainStats = new Map();
  const runs = Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [];

  for (const run of runs) {
    const sources = sanitizeSources(run?.sources);
    if (!sources.length) continue;

    const external = sources.filter((source) => !domainMatches(source.domain, tenantDomain));
    const isGapRun = !(run?.visible || run?.mentioned || run?.cited);
    for (const source of external) {
      const competitor = competitorForSource(source, competitors);
      const classifiedType = sourceType(source, competitor);
      const current = domainStats.get(source.domain) || {
        domain: source.domain,
        count: 0,
        gapCount: 0,
        visibleCount: 0,
        queries: new Set(),
        gapQueries: new Set(),
        engines: new Set(),
        sampleUrl: source.uri,
        sampleTitle: source.title,
        competitorName: competitor?.name || null,
        type: classifiedType,
      };
      current.count += 1;
      if (isGapRun) current.gapCount += 1;
      else current.visibleCount += 1;
      if (run.query) current.queries.add(run.query);
      if (isGapRun && run.query) current.gapQueries.add(run.query);
      if (run.engine) current.engines.add(run.engine);
      if (!current.competitorName && competitor?.name) current.competitorName = competitor.name;
      if (competitor) current.type = 'competitor';
      else if (current.type === 'authority' && classifiedType !== 'authority') current.type = classifiedType;
      domainStats.set(source.domain, current);
    }

    if (!isGapRun || !external.length) continue;
    const gapSources = external.slice(0, 5).map((source) => {
      const competitor = competitorForSource(source, competitors);
      return {
        ...source,
        type: sourceType(source, competitor),
        competitorName: competitor?.name || null,
      };
    });
    const query = cleanText(run.query, 180);
    const engine = cleanText(run.engine, 60);
    const engineLabel = cleanText(run.engineLabel || run.engine, 100);
    const key = `${engine}::${query.toLocaleLowerCase('tr')}`;
    const current = gapMap.get(key) || { query, engine, engineLabel, evidenceRuns: 0, sources: [], sourceCounts: new Map() };
    current.evidenceRuns += 1;
    const byDomain = new Map(current.sources.map((source) => [source.domain, source]));
    for (const source of gapSources) {
      current.sourceCounts.set(source.domain, (current.sourceCounts.get(source.domain) || 0) + 1);
      if (!byDomain.has(source.domain)) {
        current.sources.push(source);
        byDomain.set(source.domain, source);
      }
    }
    current.sources = current.sources
      .sort((a, b) => (current.sourceCounts.get(b.domain) || 0) - (current.sourceCounts.get(a.domain) || 0))
      .slice(0, 8);
    gapMap.set(key, current);
  }

  const gaps = [...gapMap.values()].map((gap) => {
    const sources = gap.sources.map((source) => ({
      ...source,
      count: gap.sourceCounts.get(source.domain) || 0,
    }));
    return {
      query: gap.query,
      engine: gap.engine,
      engineLabel: gap.engineLabel,
      evidenceRuns: gap.evidenceRuns,
      sources,
      message: `${gap.engineLabel}, "${gap.query}" sorgusunda ${sources.map((source) => source.competitorName || source.domain).join(', ')} kaynaklarını gösteriyor; sizi göstermiyor.`,
    };
  });
  const sourceDomains = [...domainStats.values()]
    .map((item) => ({
      ...item,
      queries: [...item.queries].slice(0, 8),
      gapQueries: [...item.gapQueries].slice(0, 8),
      engines: [...item.engines].slice(0, 8),
    }))
    .sort((a, b) => b.gapCount - a.gapCount || b.count - a.count || b.queries.length - a.queries.length)
    .slice(0, 20);
  const opportunityTypes = new Set(['authority', 'directory', 'review', 'social']);
  const gapDomains = sourceDomains.filter((item) => item.gapCount > 0);

  return {
    gaps: gaps.slice(0, 20),
    opportunities: sourceDomains
      .filter((item) => item.gapCount > 0 && opportunityTypes.has(item.type))
      .slice(0, 10),
    sourceDomains,
    summary: {
      gapRuns: gaps.reduce((sum, gap) => sum + gap.evidenceRuns, 0),
      gapQueries: gaps.length,
      externalDomains: gapDomains.length,
      competitorDomains: gapDomains.filter((item) => item.type === 'competitor').length,
      authorityDomains: gapDomains.filter((item) => opportunityTypes.has(item.type)).length,
      sourceCoverage: metric?.selfMentions?.sourceCoverage || buildSourceCoverage(runs),
    },
  };
}

export default {
  sourceDomain,
  normalizeSource,
  sanitizeSources,
  sourceType,
  buildSourceCoverage,
  buildSourceGapAnalysis,
};
