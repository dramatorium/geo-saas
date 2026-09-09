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

const UNIVERSAL_SCHEMA_SLOTS = [
  { type: 'Organization', weight: 25, properties: ['name', 'url', 'logo', 'sameAs'] },
  { type: 'WebSite', weight: 25, properties: ['name', 'url', 'publisher'] },
];

/** Sektöre göre beklenen ana varlık ve anlamlı schema.org alternatifleri. */
export const SECTOR_SCHEMA_PROFILES = Object.freeze({
  Organization: {
    acceptedTypes: ['Organization', 'LocalBusiness'],
    properties: ['name', 'url', 'logo', 'sameAs', 'contactPoint'],
  },
  LocalBusiness: {
    acceptedTypes: [
      'LocalBusiness',
      'Restaurant',
      'Florist',
      'Store',
      'LegalService',
      'RealEstateAgent',
      'Dentist',
      'MedicalBusiness',
      'BeautySalon',
      'LodgingBusiness',
      'AutomotiveBusiness',
      'ProfessionalService',
      'Organization',
    ],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification', 'sameAs'],
  },
  /* ⚠️⚠️ SPOR PROFİLLERİ (2026-09-10). Bunlar yokken spor sitesi
     `Organization`a düşüyordu; ölçüldü (canlı audit): tff.org 34,9/F,
     fotomac 36,4/F, mackolik 40,4/D, sporx 69,0/C ve dördünde de
     `expectedSource: fallback`. Yanlış beklenen tip iki şeyi birden bozuyor:
     skoru ve ÖNERİYİ (siteye "Organization ekle" deniyordu, oysa doğrusu
     kulüpte SportsOrganization, yayında NewsMediaOrganization).
     ⚠️ `SportsTeam` ve `SportsOrganization` birbirini kabul ediyor: federasyon
        ile kulüp aynı ailede ve hangisinin yazıldığı işletmenin kendi
        tercihine bağlı; birini yazan diğerinden puan kaybetmemeli. */
  SportsOrganization: {
    acceptedTypes: ['SportsOrganization', 'SportsTeam', 'Organization'],
    properties: ['name', 'url', 'logo', 'sport', 'sameAs', 'memberOf'],
  },
  SportsTeam: {
    acceptedTypes: ['SportsTeam', 'SportsOrganization', 'Organization'],
    properties: ['name', 'url', 'logo', 'sport', 'sameAs', 'coach'],
  },
  /* Fikstür/maç sayfaları: motorlar "maç kaçta" sorusunu buradan cevaplıyor. */
  SportsEvent: {
    acceptedTypes: ['SportsEvent', 'Event'],
    properties: ['name', 'startDate', 'location', 'competitor', 'organizer', 'eventStatus'],
  },
  Service: {
    acceptedTypes: ['Service', 'ProfessionalService', 'LocalBusiness'],
    properties: ['name', 'url', 'provider', 'areaServed', 'serviceType'],
  },
  ProfessionalService: {
    acceptedTypes: ['ProfessionalService', 'Service', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'areaServed', 'provider'],
  },
  Restaurant: {
    acceptedTypes: ['Restaurant', 'FoodEstablishment', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'servesCuisine', 'openingHoursSpecification', 'aggregateRating'],
  },
  Florist: {
    acceptedTypes: ['Florist', 'Store', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification', 'areaServed'],
  },
  Store: {
    acceptedTypes: ['Store', 'LocalBusiness', 'Organization'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification', 'aggregateRating'],
  },
  OnlineStore: {
    acceptedTypes: ['OnlineStore', 'Store', 'Organization'],
    properties: ['name', 'url', 'logo', 'sameAs', 'hasOfferCatalog'],
  },
  LegalService: {
    acceptedTypes: ['LegalService', 'ProfessionalService', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'areaServed'],
  },
  RealEstateAgent: {
    acceptedTypes: ['RealEstateAgent', 'ProfessionalService', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'areaServed'],
  },
  Dentist: {
    acceptedTypes: ['Dentist', 'MedicalBusiness', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification'],
  },
  MedicalBusiness: {
    acceptedTypes: ['MedicalBusiness', 'LocalBusiness', 'Organization'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification'],
  },
  BeautySalon: {
    acceptedTypes: ['BeautySalon', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification'],
  },
  LodgingBusiness: {
    acceptedTypes: ['LodgingBusiness', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'amenityFeature', 'aggregateRating'],
  },
  EducationalOrganization: {
    acceptedTypes: ['EducationalOrganization', 'Organization'],
    properties: ['name', 'url', 'address', 'telephone', 'sameAs'],
  },
  AutomotiveBusiness: {
    acceptedTypes: ['AutomotiveBusiness', 'LocalBusiness'],
    properties: ['name', 'url', 'address', 'telephone', 'openingHoursSpecification'],
  },
  /* ⚠️⚠️ HABER PROFİLİ (2026-09-08 kullanıcı isteği). 16 profilin hepsi
     işletme odaklıydı ve içlerinde haber karşılığı YOKTU: kusursuz
     `NewsArticle` işaretlemesi olan bir haber sitesi bunun için hiç puan
     almıyordu, üstelik `resolveSectorProfile` onu jenerik `Organization`a
     düşürüyordu.
     ⚠️ Beklenen alanlar keyfi değil; bir yapay zekâ yanıtının haberi
        alıntılamaya karar verirken baktığı şeyler: yayıncı kimliği, logo,
        yayın ilkeleri (`publishingPrinciples`) ve künye. */
  NewsMediaOrganization: {
    acceptedTypes: ['NewsMediaOrganization', 'Organization'],
    properties: ['name', 'url', 'logo', 'sameAs', 'publishingPrinciples'],
  },
  /* ⚠️ SAYFA DÜZEYİ AYRI PROFİL. `NewsMediaOrganization` YAYINCIYI anlatıyor,
     bu ise TEK BİR HABERİ. İkisi aynı profilde olsaydı ana sayfası doğru
     işaretlenmiş bir site, haber sayfaları çıplakken de tam puan alırdı. */
  NewsArticle: {
    acceptedTypes: ['NewsArticle', 'ReportageNewsArticle', 'Article', 'BlogPosting'],
    properties: ['headline', 'author', 'datePublished', 'dateModified', 'publisher'],
  },
  /* ⚠️ ÜRÜN SAYFASI PROFİLİ. `OnlineStore`/`Store` MAĞAZAYI anlatıyor; ürün
     sayfasının kendi sinyalleri (fiyat, stok, değerlendirme) hiçbir profilde
     yoktu. `services/seo/urunSayfasi.js` bunları zaten denetliyordu ama ana
     puanlayıcı görmüyordu. */
  Product: {
    acceptedTypes: ['Product', 'ProductGroup'],
    properties: ['name', 'image', 'description', 'offers', 'aggregateRating'],
  },
  SoftwareApplication: {
    acceptedTypes: ['SoftwareApplication', 'WebApplication'],
    properties: ['name', 'url', 'applicationCategory', 'operatingSystem', 'offers', 'aggregateRating'],
  },
});

const SECTOR_TYPE_ALIASES = Object.freeze({
  /* ⚠️ Haber ve ürün eş anlamlıları: sayfada `ReportageNewsArticle` ya da
     `ProductGroup` gibi daha dar bir tür varsa ana profile bağlanıyor. */
  ReportageNewsArticle: 'NewsArticle',
  /* ⚠️ Spor eş anlamlıları: sayfa daha dar bir tür yazmışsa ana profile
     bağlanıyor. `SportsTeam` KENDİ profiline sahip, o yüzden burada yok. */
  SportsClub: 'SportsOrganization',
  ExerciseEvent: 'SportsEvent',
  BlogPosting: 'NewsArticle',
  ProductGroup: 'Product',
  OnlineBusiness: 'OnlineStore',
  FoodEstablishment: 'Restaurant',
  Bakery: 'Restaurant',
  BarOrPub: 'Restaurant',
  CafeOrCoffeeShop: 'Restaurant',
  FastFoodRestaurant: 'Restaurant',
  IceCreamShop: 'Restaurant',
  AccountingService: 'ProfessionalService',
  EmploymentAgency: 'ProfessionalService',
  FinancialService: 'ProfessionalService',
  GeneralContractor: 'ProfessionalService',
  HomeAndConstructionBusiness: 'ProfessionalService',
  HousePainter: 'ProfessionalService',
  HVACBusiness: 'ProfessionalService',
  InsuranceAgency: 'ProfessionalService',
  Electrician: 'ProfessionalService',
  Locksmith: 'ProfessionalService',
  MovingCompany: 'ProfessionalService',
  Plumber: 'ProfessionalService',
  RoofingContractor: 'ProfessionalService',
  TravelAgency: 'ProfessionalService',
  AutoDealer: 'AutomotiveBusiness',
  AutoPartsStore: 'AutomotiveBusiness',
  AutoRental: 'AutomotiveBusiness',
  AutoRepair: 'AutomotiveBusiness',
  GasStation: 'AutomotiveBusiness',
  DiagnosticLab: 'MedicalBusiness',
  Hospital: 'MedicalBusiness',
  Optician: 'MedicalBusiness',
  Pharmacy: 'MedicalBusiness',
  Physician: 'MedicalBusiness',
  VeterinaryCare: 'MedicalBusiness',
  DaySpa: 'BeautySalon',
  HairSalon: 'BeautySalon',
  HealthAndBeautyBusiness: 'BeautySalon',
  NailSalon: 'BeautySalon',
  Hostel: 'LodgingBusiness',
  Hotel: 'LodgingBusiness',
  Motel: 'LodgingBusiness',
  CollegeOrUniversity: 'EducationalOrganization',
  School: 'EducationalOrganization',
  ClothingStore: 'Store',
  ConvenienceStore: 'Store',
  FurnitureStore: 'Store',
  GroceryStore: 'Store',
  HardwareStore: 'Store',
  JewelryStore: 'Store',
  ShoeStore: 'Store',
  WebApplication: 'SoftwareApplication',
});

const LOCAL_BUSINESS_PROFILE_TYPES = new Set([
  'Restaurant',
  'ProfessionalService',
  'AutomotiveBusiness',
  'MedicalBusiness',
  'BeautySalon',
  'LodgingBusiness',
  'Store',
]);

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

/** @graph ve gömülü varlıklar dahil tüm @type taşıyan düğümleri düzleştirir. */
function flattenTypedNodes(value, out = [], seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return out;
  seen.add(value);
  if (readTypes(value).length) out.push(value);
  const children = Array.isArray(value) ? value : Object.values(value);
  children.forEach((child) => flattenTypedNodes(child, out, seen));
  return out;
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

function propertyCompleteness(node, properties) {
  if (!node || !properties.length) return 0;
  const present = properties.filter((key) => {
    const value = node[key];
    return value !== undefined && value !== null && value !== ''
      && (!Array.isArray(value) || value.length > 0);
  }).length;
  return present / properties.length;
}

function scoreNode(node, properties, matchQuality = 1) {
  if (!node) return 0;
  const depthRatio = clamp((measureDepth(node) - 1) / 4, 0, 1);
  const completeness = propertyCompleteness(node, properties);
  return (0.55 + 0.2 * depthRatio + 0.25 * completeness) * matchQuality;
}

function bestExactNode(nodes, type, properties = []) {
  const candidates = nodes.filter((node) => readTypes(node).includes(type));
  if (!candidates.length) return null;
  return candidates.reduce((best, candidate) => (
    scoreNode(candidate, properties) > scoreNode(best, properties) ? candidate : best
  ));
}

function resolveSectorProfile(nodes, expectedSchemaType) {
  const requested = typeof expectedSchemaType === 'string' ? expectedSchemaType.trim() : '';
  if (requested && SECTOR_SCHEMA_PROFILES[requested]) {
    return { expectedType: requested, expectedSource: 'provided', profile: SECTOR_SCHEMA_PROFILES[requested] };
  }

  const detectedTypes = nodes.flatMap(readTypes);
  const genericTypes = new Set(['Organization', 'WebSite', 'Service', 'LocalBusiness']);
  const detected = detectedTypes.find((type) => (
    !genericTypes.has(type) && SECTOR_SCHEMA_PROFILES[type]
  ));
  if (detected) {
    return { expectedType: detected, expectedSource: 'detected', profile: SECTOR_SCHEMA_PROFILES[detected] };
  }
  const aliased = detectedTypes.find((type) => SECTOR_TYPE_ALIASES[type]);
  if (aliased) {
    const expectedType = SECTOR_TYPE_ALIASES[aliased];
    return { expectedType, expectedSource: 'detected', profile: SECTOR_SCHEMA_PROFILES[expectedType] };
  }
  const generic = detectedTypes.find((type) => (
    (type === 'Service' || type === 'LocalBusiness') && SECTOR_SCHEMA_PROFILES[type]
  ));
  if (generic) {
    return { expectedType: generic, expectedSource: 'detected', profile: SECTOR_SCHEMA_PROFILES[generic] };
  }
  return {
    expectedType: 'Organization',
    expectedSource: 'fallback',
    profile: SECTOR_SCHEMA_PROFILES.Organization,
  };
}

function bestSectorNode(nodes, expectedType, profile) {
  const exact = bestExactNode(nodes, expectedType, profile.properties);
  if (exact) {
    return {
      node: exact,
      matchedType: expectedType,
      matchQuality: 1,
    };
  }
  for (const node of nodes) {
    const aliasedType = readTypes(node).find((type) => SECTOR_TYPE_ALIASES[type] === expectedType);
    if (aliasedType) {
      return {
        node,
        matchedType: aliasedType,
        matchQuality: 0.9,
      };
    }
  }
  if (expectedType === 'LocalBusiness') {
    for (const node of nodes) {
      const subtype = readTypes(node).find((type) => (
        LOCAL_BUSINESS_PROFILE_TYPES.has(type)
        || LOCAL_BUSINESS_PROFILE_TYPES.has(SECTOR_TYPE_ALIASES[type])
      ));
      if (subtype) {
        return {
          node,
          matchedType: subtype,
          matchQuality: 0.9,
        };
      }
    }
  }
  for (const acceptedType of profile.acceptedTypes) {
    if (acceptedType === expectedType) continue;
    const node = bestExactNode(nodes, acceptedType, profile.properties);
    if (node) {
      return {
        node,
        matchedType: acceptedType,
        matchQuality: 0.8,
      };
    }
  }
  return { node: null, matchedType: null, matchQuality: 0 };
}

/**
 * KPI 1 — jsonLdSchemaDepth.
 * Organization + WebSite evrensel sinyallerini ve sektöre uygun ana varlığı
 * ayrı puanlar.
 * @param {string} html
 * @param {string} [expectedSchemaType]
 * @returns {{
 *   score:number,
 *   expectedType:string,
 *   expectedSource:string,
 *   acceptedTypes:string[],
 *   detectedTypes:string[],
 *   matchedType:string|null,
 *   matchQuality:number,
 *   missingRecommendedProperties:string[]
 * }}
 */
export function assessJsonLdSchema(html, expectedSchemaType) {
  const blocks = extractJsonLdBlocks(html);
  const nodes = flattenTypedNodes(blocks);
  let accumulated = 0;

  for (const slot of UNIVERSAL_SCHEMA_SLOTS) {
    accumulated += scoreNode(bestExactNode(nodes, slot.type, slot.properties), slot.properties) * slot.weight;
  }

  const sector = resolveSectorProfile(nodes, expectedSchemaType);
  const match = bestSectorNode(nodes, sector.expectedType, sector.profile);
  accumulated += scoreNode(match.node, sector.profile.properties, match.matchQuality) * 50;

  const missingRecommendedProperties = match.node
    ? sector.profile.properties.filter((key) => propertyCompleteness(match.node, [key]) === 0)
    : [...sector.profile.properties];

  return {
    score: round2(clamp(accumulated)),
    expectedType: sector.expectedType,
    expectedSource: sector.expectedSource,
    acceptedTypes: [...sector.profile.acceptedTypes],
    detectedTypes: [...new Set(nodes.flatMap(readTypes))],
    matchedType: match.matchedType,
    matchQuality: match.matchQuality,
    missingRecommendedProperties,
  };
}

export function jsonLdSchemaDepth(html, expectedSchemaType) {
  return assessJsonLdSchema(html, expectedSchemaType).score;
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
 * @param {{ expectedSchemaType?:string }} [options]
 * @returns {{
 *   url: string,
 *   kpis: { jsonLdSchemaDepth:number, llmScannabilityIndex:number, semanticFluffDensity:number },
 *   weights: { jsonLdSchemaDepth:number, llmScannabilityIndex:number, semanticFluffDensity:number },
 *   schemaAssessment: object,
 *   globalScore: number,
 *   grade: string
 * }}
 */
export function calculateGeoScore(url, rawHtml, options = {}) {
  const html = typeof rawHtml === 'string' ? rawHtml : '';
  const schemaAssessment = assessJsonLdSchema(html, options.expectedSchemaType);

  const kpis = {
    jsonLdSchemaDepth: schemaAssessment.score,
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
    schemaAssessment,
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
