/**
 * JSON-LD şema türleri: doğrulama + öneri + önizleme.
 *
 * ⚠️⚠️ GEÇERSİZ ŞEMA ONAYLANAMAZ. Bozuk yapılandırılmış veri iki yönlü zarar
 *    verir: arama motoru sayfayı görmezden gelir (yani müşteri hiçbir şey
 *    kazanmaz) ve bazı durumlarda elle işaretlenmiş bir ihlal olarak sayılır.
 *    Bu yüzden doğrulama bir uyarı değil, onayı ENGELLEYEN bir kapı.
 *
 * ⚠️ ZORUNLU ALAN LİSTELERİ SCHEMA.ORG"UN KENDİ AÇIK STANDARDINDAN ve arama
 *    motorlarının kamuya açık yapılandırılmış veri rehberlerinden alınmış
 *    genel gerekliliklerdir. Burada hiçbir üçüncü taraf ürünün kural seti ya da
 *    puanlama mantığı YOK; alan adları schema.org sözlüğünün kendisi.
 *
 * ⚠️ "İZİN VERİLEN TÜR" LİSTESİ DAR, bilerek. Desteklemediğimiz bir türü
 *    yarım yamalak doğrulayıp geçirmek, hiç doğrulamamaktan kötü: kullanıcı
 *    "Okami kontrol etti" sanır.
 */

/** İlk sürümde desteklenen türler (ürün kararı). */
export const SUPPORTED_TYPES = Object.freeze([
  'Article',
  'WebPage',
  'FAQPage',
  'HowTo',
  'Product',
  'LocalBusiness',
]);

/**
 * Tür başına ZORUNLU alanlar (schema.org + kamuya açık yapılandırılmış veri
 * rehberlerinin ortak paydası).
 */
export const REQUIRED_FIELDS = Object.freeze({
  Article: ['headline'],
  WebPage: ['name'],
  FAQPage: ['mainEntity'],
  HowTo: ['name', 'step'],
  Product: ['name'],
  LocalBusiness: ['name', 'address'],
});

/** Tür başına ÖNERİLEN alanlar (eksikliği uyarı üretir, onayı engellemez). */
export const RECOMMENDED_FIELDS = Object.freeze({
  Article: ['author', 'datePublished', 'image'],
  WebPage: ['description'],
  FAQPage: [],
  HowTo: ['totalTime', 'supply'],
  Product: ['image', 'description', 'offers'],
  LocalBusiness: ['telephone', 'openingHours', 'url'],
});

const MAX_NODES = 50;
const MAX_DEPTH = 12;

function asArray(value) {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** `@type` değeri tek dize ya da dizi olabilir; hepsini düzleştirir. */
export function typesOf(node) {
  return asArray(node?.['@type']).filter((t) => typeof t === 'string');
}

/** Bir JSON-LD gövdesindeki tüm düğümler (@graph desteği). */
export function collectNodes(schemaJson) {
  const roots = asArray(schemaJson);
  const nodes = [];
  for (const root of roots) {
    if (!root || typeof root !== 'object') continue;
    const graph = Array.isArray(root['@graph']) ? root['@graph'] : null;
    if (graph) nodes.push(...graph.filter((n) => n && typeof n === 'object'));
    else nodes.push(root);
  }
  return nodes;
}

/** Derinlik/boyut koruması: özyineli ya da devasa yapılar reddedilir. */
function depthOf(value, depth = 0) {
  if (depth > MAX_DEPTH) return depth;
  if (Array.isArray(value)) {
    return value.reduce((max, item) => Math.max(max, depthOf(item, depth + 1)), depth);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).reduce((max, item) => Math.max(max, depthOf(item, depth + 1)), depth);
  }
  return depth;
}

/**
 * Bir JSON-LD gövdesini doğrular.
 *
 * @returns {{ valid:boolean, issues:Array<{code,severity,path,message}>, types:string[] }}
 *   `severity: 'error'` onayı ENGELLER; `'warning'` engellemez.
 */
export function validateSchemaPayload(input) {
  const issues = [];

  let parsed = input;
  if (typeof input === 'string') {
    try { parsed = JSON.parse(input); } catch {
      return {
        valid: false,
        types: [],
        issues: [{ code: 'SCHEMA_NOT_JSON', severity: 'error', path: '$', message: 'Schema geçerli JSON değil.' }],
      };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      types: [],
      issues: [{ code: 'SCHEMA_NOT_OBJECT', severity: 'error', path: '$', message: 'Schema bir nesne ya da dizi olmalı.' }],
    };
  }

  if (depthOf(parsed) > MAX_DEPTH) {
    issues.push({ code: 'SCHEMA_TOO_DEEP', severity: 'error', path: '$', message: `Schema en fazla ${MAX_DEPTH} seviye derin olabilir.` });
  }

  const nodes = collectNodes(parsed);
  if (!nodes.length) {
    issues.push({ code: 'SCHEMA_EMPTY', severity: 'error', path: '$', message: 'Schema içinde hiç düğüm yok.' });
    return { valid: false, types: [], issues };
  }
  if (nodes.length > MAX_NODES) {
    issues.push({ code: 'SCHEMA_TOO_MANY_NODES', severity: 'error', path: '$', message: `Schema en fazla ${MAX_NODES} düğüm içerebilir.` });
  }

  // @context: JSON-LD"nin kendi zorunluluğu. Kök düğümlerin en az birinde olmalı.
  const roots = asArray(parsed);
  const hasContext = roots.some((root) => typeof root?.['@context'] === 'string' || typeof root?.['@context'] === 'object');
  if (!hasContext) {
    issues.push({
      code: 'SCHEMA_CONTEXT_MISSING',
      severity: 'error',
      path: '$.@context',
      message: '@context eksik. https://schema.org olmalı.',
    });
  }

  const allTypes = [];
  nodes.forEach((node, index) => {
    const path = `$[${index}]`;
    const types = typesOf(node);
    allTypes.push(...types);

    if (!types.length) {
      issues.push({ code: 'SCHEMA_TYPE_MISSING', severity: 'error', path: `${path}.@type`, message: 'Düğümde @type yok.' });
      return;
    }

    // Desteklenen bir tür var mı? Yoksa doğrulayamayız ve bunu SÖYLERİZ.
    const known = types.filter((t) => SUPPORTED_TYPES.includes(t));
    if (!known.length) {
      issues.push({
        code: 'SCHEMA_TYPE_UNSUPPORTED',
        severity: 'warning',
        path: `${path}.@type`,
        message: `"${types.join(', ')}" türü bu sürümde doğrulanmıyor. Desteklenenler: ${SUPPORTED_TYPES.join(', ')}.`,
      });
      return;
    }

    for (const type of known) {
      for (const field of REQUIRED_FIELDS[type] || []) {
        const value = node[field];
        const empty = value === null || value === undefined || value === ''
          || (Array.isArray(value) && value.length === 0);
        if (empty) {
          issues.push({
            code: 'SCHEMA_REQUIRED_FIELD_MISSING',
            severity: 'error',
            path: `${path}.${field}`,
            message: `${type} için "${field}" alanı zorunlu.`,
          });
        }
      }
      for (const field of RECOMMENDED_FIELDS[type] || []) {
        if (node[field] === undefined) {
          issues.push({
            code: 'SCHEMA_RECOMMENDED_FIELD_MISSING',
            severity: 'warning',
            path: `${path}.${field}`,
            message: `${type} için "${field}" alanı önerilir.`,
          });
        }
      }
    }

    // FAQPage: mainEntity gerçekten soru/cevap taşımalı.
    if (known.includes('FAQPage')) {
      const entities = asArray(node.mainEntity);
      const gecerli = entities.filter((q) => {
        const answer = q?.acceptedAnswer;
        return q && typeof q === 'object' && q.name && answer && (answer.text || asArray(answer)[0]?.text);
      });
      if (entities.length && !gecerli.length) {
        issues.push({
          code: 'SCHEMA_FAQ_INVALID',
          severity: 'error',
          path: `${path}.mainEntity`,
          message: 'FAQPage içindeki sorularda name ve acceptedAnswer.text bulunmalı.',
        });
      }
    }
  });

  const blocking = issues.filter((i) => i.severity === 'error');
  return { valid: blocking.length === 0, issues, types: [...new Set(allTypes)] };
}

/**
 * Sayfa türüne göre schema ÖNERİSİ.
 *
 * ⚠️ Öneri bir TAHMİNDİR ve öyle sunulur (`confidence`). Kesin bir karar gibi
 *    gösterip yanlış türü otomatik uygulamak, sayfayı olduğundan başka bir şey
 *    gibi işaretlemek olurdu.
 */
export function suggestSchemaType({ canonicalUrl = '', title = '', signals = {} } = {}) {
  const url = String(canonicalUrl).toLocaleLowerCase('tr');
  const text = String(title).toLocaleLowerCase('tr');
  const both = `${url} ${text}`;

  const rules = [
    { type: 'FAQPage', confidence: 0.8, test: () => /sss|sikca-sorulan|sık.?ça|faq|sorular/.test(both) },
    { type: 'Product', confidence: 0.75, test: () => /urun|product|magaza|shop|satin-al|fiyat/.test(both) },
    { type: 'HowTo', confidence: 0.7, test: () => /nasil|how-to|rehber|adim-adim|kilavuz/.test(both) },
    { type: 'LocalBusiness', confidence: 0.7, test: () => /iletisim|contact|hakkimizda|subelerimiz|adres/.test(both) },
    { type: 'Article', confidence: 0.6, test: () => /blog|makale|yazi|haber|article|\/\d{4}\//.test(both) || (signals.wordCount || 0) > 600 },
  ];

  for (const rule of rules) {
    if (rule.test()) return { type: rule.type, confidence: rule.confidence, reason: `Adres ve başlıktan ${rule.type} çıkarıldı.` };
  }
  return { type: 'WebPage', confidence: 0.4, reason: 'Belirgin bir sinyal yok; genel sayfa türü önerildi.' };
}

/** Önizleme: sayfaya basılacak gerçek `<script>` bloğu. */
export function schemaPreview(schemaJson) {
  if (!schemaJson) return '';
  return `<script type="application/ld+json">\n${JSON.stringify(schemaJson, null, 2)}\n</script>`;
}

/** Boş bir iskelet — kullanıcı sıfırdan başlarken. */
export function schemaTemplate(type) {
  if (!SUPPORTED_TYPES.includes(type)) return null;
  const base = { '@context': 'https://schema.org', '@type': type };
  const fields = [...(REQUIRED_FIELDS[type] || []), ...(RECOMMENDED_FIELDS[type] || [])];
  for (const field of fields) {
    if (field === 'mainEntity') base[field] = [{ '@type': 'Question', name: '', acceptedAnswer: { '@type': 'Answer', text: '' } }];
    else if (field === 'step') base[field] = [{ '@type': 'HowToStep', name: '', text: '' }];
    else if (field === 'address') base[field] = { '@type': 'PostalAddress', streetAddress: '', addressLocality: '', addressCountry: 'TR' };
    else if (field === 'author') base[field] = { '@type': 'Person', name: '' };
    else if (field === 'offers') base[field] = { '@type': 'Offer', price: '', priceCurrency: 'TRY' };
    else base[field] = '';
  }
  return base;
}

export default {
  SUPPORTED_TYPES,
  REQUIRED_FIELDS,
  RECOMMENDED_FIELDS,
  typesOf,
  collectNodes,
  validateSchemaPayload,
  suggestSchemaType,
  schemaPreview,
  schemaTemplate,
};
