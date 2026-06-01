/**
 * Services Layer — GEO Scoring Engine (deterministic)
 *
 * Computes three independent KPIs from a URL + raw HTML string and folds them
 * into a single weighted global GEO score. The algorithm is 100% deterministic:
 * given identical input it always returns identical output. No randomness, no
 * timestamps, no external state.
 *
 *  KPI 1 — jsonLdSchemaDepth     : structural markup depth (0-100)
 *  KPI 2 — llmScannabilityIndex  : heading hierarchy + block + list scoring (0-100)
 *  KPI 3 — semanticFluffDensity  : marketing-hype density penalty (0-100, higher = cleaner)
 */

/** Schema types we reward when present, with relative structural weight. */
const TARGET_SCHEMAS = [
  { type: 'Organization', weight: 34 },
  { type: 'WebSite', weight: 33 },
  { type: 'SoftwareApplication', weight: 33 },
];

/** Generic marketing hype tokens that signal low factual density. */
const FLUFF_KEYWORDS = [
  'synergy',
  'next-gen',
  'next generation',
  'disruptive',
  'cutting-edge',
  'world-class',
  'best-in-class',
  'revolutionary',
  'game-changer',
  'game changer',
  'seamless',
  'paradigm',
  'leverage',
  'holistic',
  'innovative',
  'unparalleled',
  'turnkey',
  'bleeding-edge',
];

/** Clamp helper to keep every sub-score within [0, 100]. */
function clamp(value, min = 0, max = 100) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Round to two decimals deterministically. */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Extract all JSON-LD payloads embedded in <script type="application/ld+json">.
 * Returns an array of parsed objects; malformed blocks are skipped.
 * @param {string} html
 * @returns {object[]}
 */
function extractJsonLdBlocks(html) {
  const blocks = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match = regex.exec(html);
  while (match !== null) {
    const raw = match[1].trim();
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((item) => blocks.push(item));
      } else {
        blocks.push(parsed);
      }
    } catch {
      // Malformed JSON-LD contributes nothing to depth.
    }
    match = regex.exec(html);
  }
  return blocks;
}

/**
 * Recursively measure the nesting depth of a parsed object/array.
 * @param {*} node
 * @returns {number}
 */
function measureDepth(node) {
  if (node === null || typeof node !== 'object') {
    return 0;
  }
  let deepest = 0;
  const values = Array.isArray(node) ? node : Object.values(node);
  for (let i = 0; i < values.length; i += 1) {
    const childDepth = measureDepth(values[i]);
    if (childDepth > deepest) {
      deepest = childDepth;
    }
  }
  return deepest + 1;
}

/**
 * Read the @type field of a JSON-LD node (string or array form).
 * @param {object} node
 * @returns {string[]}
 */
function readTypes(node) {
  const t = node && node['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((x) => typeof x === 'string');
  return [];
}

/**
 * KPI 1 — jsonLdSchemaDepth.
 * Iterates the target schema array, locating each in the document and scoring
 * presence + nesting depth. Returns a 0-100 score.
 * @param {string} html
 * @returns {number}
 */
export function jsonLdSchemaDepth(html) {
  const blocks = extractJsonLdBlocks(html);
  let accumulated = 0;

  for (let i = 0; i < TARGET_SCHEMAS.length; i += 1) {
    const target = TARGET_SCHEMAS[i];
    let presenceScore = 0;

    for (let b = 0; b < blocks.length; b += 1) {
      const types = readTypes(blocks[b]);
      if (types.includes(target.type)) {
        // Presence earns 60% of the slot; depth earns up to the remaining 40%.
        const depth = measureDepth(blocks[b]); // 1 = flat, grows with nesting
        const depthRatio = clamp((depth - 1) / 4, 0, 1); // depth 5+ saturates
        presenceScore = 0.6 + 0.4 * depthRatio;
        break;
      }
    }

    accumulated += presenceScore * target.weight;
  }

  return round2(clamp(accumulated));
}

/**
 * Strip tags to approximate visible text content.
 * @param {string} html
 * @returns {string}
 */
function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Count occurrences of a tag name (opening tags). */
function countTags(html, tag) {
  const regex = new RegExp(`<${tag}(\\s|>)`, 'gi');
  const matches = html.match(regex);
  return matches ? matches.length : 0;
}

/**
 * KPI 2 — llmScannabilityIndex.
 * Scores heading hierarchy (h2/h3), paragraph block length, and the frequency
 * of bulleted list fragments — the structural traits that make a page easy for
 * an LLM to scan and extract. Returns 0-100.
 * @param {string} html
 * @returns {number}
 */
export function llmScannabilityIndex(html) {
  const h1 = countTags(html, 'h1');
  const h2 = countTags(html, 'h2');
  const h3 = countTags(html, 'h3');
  const li = countTags(html, 'li');

  // --- Sub-score A: heading hierarchy (0-40) ---------------------------------
  // Ideal: exactly one h1, several h2s, supporting h3s nested beneath.
  let headingScore = 0;
  headingScore += h1 === 1 ? 12 : clamp(12 - Math.abs(h1 - 1) * 6, 0, 12);
  headingScore += clamp(h2 * 4, 0, 16); // up to 4 h2s rewarded
  headingScore += clamp(h3 * 2, 0, 12); // up to 6 h3s rewarded
  headingScore = clamp(headingScore, 0, 40);

  // --- Sub-score B: paragraph block length (0-35) ----------------------------
  // Reward concise, scannable paragraphs (~40-120 words); penalize walls of text.
  const paragraphs = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pMatch = pRegex.exec(html);
  while (pMatch !== null) {
    const text = stripTags(pMatch[1]);
    if (text.length > 0) {
      paragraphs.push(text.split(/\s+/).length);
    }
    pMatch = pRegex.exec(html);
  }

  let blockScore;
  if (paragraphs.length === 0) {
    blockScore = 8; // some content may live outside <p>; small baseline
  } else {
    let goodBlocks = 0;
    for (let i = 0; i < paragraphs.length; i += 1) {
      const words = paragraphs[i];
      if (words >= 15 && words <= 120) {
        goodBlocks += 1;
      }
    }
    const ratio = goodBlocks / paragraphs.length;
    blockScore = clamp(ratio * 35, 0, 35);
  }

  // --- Sub-score C: bulleted fragment frequency (0-25) -----------------------
  // Lists are highly extractable. Reward their presence with diminishing returns.
  const listScore = clamp(Math.sqrt(li) * 8, 0, 25);

  return round2(clamp(headingScore + blockScore + listScore));
}

/**
 * KPI 3 — semanticFluffDensity.
 * Maps factual/objective density against generic marketing hype. The returned
 * score is a *cleanliness* rating: higher means less fluff. Heavy hype usage
 * drives the score down.
 * @param {string} html
 * @returns {number}
 */
export function semanticFluffDensity(html) {
  const text = stripTags(html).toLowerCase();
  const words = text.length > 0 ? text.split(/\s+/) : [];
  const totalWords = words.length;

  if (totalWords === 0) {
    return 0;
  }

  let fluffHits = 0;
  for (let i = 0; i < FLUFF_KEYWORDS.length; i += 1) {
    const keyword = FLUFF_KEYWORDS[i];
    // Count non-overlapping occurrences of each keyword/phrase.
    let from = 0;
    let idx = text.indexOf(keyword, from);
    while (idx !== -1) {
      fluffHits += 1;
      from = idx + keyword.length;
      idx = text.indexOf(keyword, from);
    }
  }

  // Fluff density per 100 words; each unit of density costs cleanliness points.
  const densityPer100 = (fluffHits / totalWords) * 100;
  const cleanliness = 100 - densityPer100 * 18;

  return round2(clamp(cleanliness));
}

/**
 * Compute the full deterministic GEO report for a page.
 * @param {string} url
 * @param {string} rawHtml
 * @returns {{
 *   url: string,
 *   kpis: { jsonLdSchemaDepth:number, llmScannabilityIndex:number, semanticFluffDensity:number },
 *   weights: { jsonLdSchemaDepth:number, llmScannabilityIndex:number, semanticFluffDensity:number },
 *   globalScore: number,
 *   grade: string
 * }}
 */
export function calculateGeoScore(url, rawHtml) {
  const html = typeof rawHtml === 'string' ? rawHtml : '';

  const kpis = {
    jsonLdSchemaDepth: jsonLdSchemaDepth(html),
    llmScannabilityIndex: llmScannabilityIndex(html),
    semanticFluffDensity: semanticFluffDensity(html),
  };

  // Weighted average. Structured data and scannability matter most for GEO.
  const weights = {
    jsonLdSchemaDepth: 0.4,
    llmScannabilityIndex: 0.4,
    semanticFluffDensity: 0.2,
  };

  const globalScore = round2(
    clamp(
      kpis.jsonLdSchemaDepth * weights.jsonLdSchemaDepth +
        kpis.llmScannabilityIndex * weights.llmScannabilityIndex +
        kpis.semanticFluffDensity * weights.semanticFluffDensity
    )
  );

  return {
    url: typeof url === 'string' ? url : '',
    kpis,
    weights,
    globalScore,
    grade: gradeFromScore(globalScore),
  };
}

/** Translate a numeric global score into a letter grade. */
function gradeFromScore(score) {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

export default calculateGeoScore;
