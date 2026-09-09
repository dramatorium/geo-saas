/**
 * Services Layer — Boost Engine (central automation logic)
 *
 * Responsible for generating GEO assets, simulating deployment to integrated
 * platforms, and enforcing subscription gating. Reads/writes the JSON-backed
 * mock store at /config/mockStore.json so deployment state survives across
 * requests within a process lifetime.
 *
 *  - generateSemanticAssets(businessData) -> JSON-LD script block string
 *  - generateLlmTxt(businessData)         -> llms.txt markdown string
 *  - simulateWebhookDeploy(assets)        -> records an active deployment
 *  - subscriptionSyncValidator(clientId)  -> gates access; tears down if lapsed
 *  - assetTeardown(clientId)              -> wipes deployments for a client
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AppError } from '../middleware/errorHandler.js';
import { generate } from './llm/generate.js';
import { promptKunyesi } from './llm/promptKaydi.js';
import logger from './logger.js';
import { escapeJsonLdForHtml as jsonLdKacis } from './jsonLdKacis.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_PATH = path.join(__dirname, '..', 'config', 'mockStore.json');

/**
 * Read the mock store from disk, returning a parsed object.
 * @returns {object}
 */
function readStore() {
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
  } catch (err) {
    // Dosya yok/bozuk/okunamıyor: legacy /api/boost'u 500'lemek yerine boş
    // varsayılan store ile zarifçe devam et (şekil callerlarla uyumlu).
    logger.warn('[boostEngine] mockStore okunamadı; varsayılan kullanılıyor', { error: err.message });
    return { integrations: {}, clients: {}, activeDeployments: [] };
  }
}

/**
 * Persist the mock store to disk with stable formatting.
 * @param {object} store
 */
function writeStore(store) {
  try {
    fs.writeFileSync(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, 'utf-8');
  } catch (err) {
    // En iyi-çaba kalıcılık: yazılamazsa (read-only fs vb.) isteği bozmadan geç.
    logger.warn('[boostEngine] mockStore yazılamadı; bu istekte kalıcılık atlandı', { error: err.message });
  }
}

/**
 * Normalize a value to a trimmed string. NOT an HTML escaper despite the data
 * eventually landing in a <script> block — HTML-escaping happens at serialization
 * time via escapeJsonLdForHtml() (see generateSemanticAssets). Escaping here would
 * corrupt the stored JSON values (double-encoding + breaks boostVerifier JSON.parse).
 */
function safe(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

/**
 * JSON metnini HTML <script> bloğuna GÜVENLİ gömmek için kaçırır.
 * `<` `>` `&` → \uXXXX biçimine çevrilir: JSON ayrıştırıcı bunları aynı karaktere
 * geri çözer (schema ANLAMI değişmez) ama ham metinde artık `</script>` oluşamaz →
 * kötü niyetli bir tenant alanı (ör. companyName veya Google yorumu reviewBody) ile
 * müşterinin canlı sitesine stored XSS basılması İMKÂNSIZ.
 * NOT: kaynakta çift ters-bölü ŞART — `'\\u003c'` 6 karakterlik diziyi üretir;
 * `'<'` ise `<` karakterinin kendisidir (no-op).
 * @param {string} json  JSON.stringify çıktısı
 * @returns {string}
 */
/* ⚠️ Uygulama `services/jsonLdKacis.js`e taşındı (08-18): aynı kaçış üçüncü bir
   yerde gerekiyordu ve orada ATLANMIŞTI (saklı XSS). Çıktı bayt bayt aynı,
   yalnız kaynak tek. Buradaki takma ad, mevcut çağrı yerleri değişmesin diye. */
const escapeJsonLdForHtml = jsonLdKacis;

/**
 * İş tipini schema.org @type'a eşleyen kurallar (Türkçe + İngilizce terimler).
 * Sıra ÖNEMLİ: özel tipler genel olanlardan önce gelir (ilk eşleşen kazanır).
 * Örn. "online çiçek" → Florist olmalı, OnlineStore değil; bu yüzden Florist üstte.
 */
const SCHEMA_TYPE_RULES = [
  { type: 'SoftwareApplication',     re: /saas|yazılım|yazilim|uygulama|software|app|platform|api|cloud|bulut|siber güvenlik|siber guvenlik|dijital dönüşüm|dijital donusum|bilgi teknolojileri|bilişim|bilisim/ },
  /* ⚠️⚠️ SPOR ÜÇ AYRI ŞEY VE ÜÇÜ AYRI @type İSTİYOR (2026-09-10). Tek bir
     "spor" kuralı yazmak üçünü de yanlış yere gönderirdi:
       · KULÜP / FEDERASYON  -> SportsOrganization
       · SPOR YAYINCILIĞI    -> NewsMediaOrganization (haber gibi davranır)
       · SPOR SALONU / stüdyo -> ProfessionalService (aşağıdaki genel kural,
         DEĞİŞTİRİLMEDİ: orası bir yerel işletme, kulüp değil)
     ⚠️ SIRA: bu iki kural "spor salonu"nu YAKALAMAMALI. Desenler bilerek dar
        tutuldu (`spor salonu` ifadesi buraya girmiyor) ve genel kural aşağıda
        olduğu için salon yine ProfessionalService'e düşüyor.
     ⚠️ ÖLÇÜM (2026-09-10, canlı audit ucu): tff.org 34,9/F · fotomac 36,4/F ·
        mackolik 40,4/D · sporx 69,0/C — dördü de `Organization`a düşüyordu,
        yani doğru şemayı hiç önermiyorduk. */
  { type: 'NewsMediaOrganization',   re: /spor (haber|medya|gazete|yayın|yayin)|spor portalı|spor portali|maç sonuc|mac sonuc|puan durumu|skor merkezi/ },
  { type: 'SportsOrganization',      re: /(futbol|basketbol|voleybol|atletizm|güreş|gures|spor) ?(kulüb|kulub|klüb|klub|takım|takim|federasyon|federation)|sports ?(club|team|organization)|kulübü|kulubu/ },
  { type: 'Florist',                 re: /çiçek|cicek|florist/ },
  { type: 'Restaurant',              re: /restoran|lokanta|kafe|cafe|kahve|kebap|pizza|restaurant|yemek|pastane|fırın|firin|catering/ },
  { type: 'LegalService',            re: /avukat|hukuk|legal|law|arabulucu/ },
  { type: 'RealEstateAgent',         re: /emlak|gayrimenkul|real ?estate|property/ },
  { type: 'Dentist',                 re: /diş|dis klin|dişçi|disci|dentist/ },
  { type: 'MedicalBusiness',         re: /doktor|klinik|sağlık|saglik|hastane|medical|health|psikolog|diyetisyen|fizyoterapi|veteriner|eczane/ },
  { type: 'BeautySalon',             re: /kuaför|kuafor|güzellik|guzellik|berber|beauty|spa|bakım|bakim/ },
  { type: 'LodgingBusiness',         re: /otel|pansiyon|konaklama|hotel|hostel|tatil köyü|tatil koyu/ },
  { type: 'EducationalOrganization', re: /eğitim|egitim|kurs|okul|dershane|akademi|education|school|üniversite|universite|kolej/ },
  { type: 'AutomotiveBusiness',      re: /otomotiv|oto servis|oto tamir|lastik|automotive|oto kiralama|rent a car|oto galeri/ },
  { type: 'OnlineStore',             re: /e-?ticaret|e-?commerce|ecommerce|online (mağaza|magaza|satış|satis|store)/ },
  { type: 'Store',                   re: /mağaza|magaza|dükkan|dukkan|market|butik|store|shop|retail|perakende|mobilya|tekstil|moda|kuyumcu/ },
  { type: 'ProfessionalService',     re: /danışman|danisman|müşavir|musavir|ajans|pazarlama|muhasebe|consult|agency|marketing|hizmet|sigorta|finans|yatırım|yatirim|vergi|insan kaynakları|insan kaynaklari|kariyer|mimar|inşaat|insaat|dekorasyon|tadilat|boya|elektrikçi|elektrikci|tesisat|temizlik|peyzaj|nakliyat|lojistik|fotoğraf|fotograf|video|organizasyon|etkinlik|üretim|uretim|sanayi|makine|tarım|tarim|hayvancılık|hayvancilik|spor salonu|pilates|yoga|seyahat|turizm/ },
];

/** İş dikeyini en uygun schema.org @type'a eşler (Türkçe + İngilizce). */
export function resolveSchemaType(industryKeywords) {
  const text = (Array.isArray(industryKeywords)
    ? industryKeywords.join(' ')
    : safe(industryKeywords)
  ).toLowerCase();

  for (let i = 0; i < SCHEMA_TYPE_RULES.length; i += 1) {
    if (SCHEMA_TYPE_RULES[i].re.test(text)) {
      return SCHEMA_TYPE_RULES[i].type;
    }
  }
  return 'Organization';
}

/** Normalize free-form business input into a predictable shape. */
function normalizeBusinessData(businessData) {
  const data = businessData && typeof businessData === 'object' ? businessData : {};
  const companyName = safe(data.companyName) || 'Unnamed Company';
  const websiteUrl = safe(data.websiteUrl) || 'https://example.com';

  let keywords = data.industryKeywords;
  if (typeof keywords === 'string') {
    keywords = keywords.split(',').map((k) => k.trim()).filter(Boolean);
  }
  if (!Array.isArray(keywords)) {
    keywords = [];
  }

  const lang = data.lang === 'en' ? 'en' : 'tr'; // varsayılan: Türkçe
  return { companyName, websiteUrl, industryKeywords: keywords, lang };
}

/** Sektöre özel varlık için dil-farkında açıklama üretir. */
function buildDescription(lang, name, keywords) {
  const focus = keywords.length
    ? keywords.join(', ')
    : (lang === 'en' ? 'its industry' : 'kendi sektörü');
  return lang === 'en'
    ? `${name} specializes in ${focus}.`
    : `${name}, ${focus} alanında uzmanlaşmıştır.`;
}

/** llms.txt için dil-farkında etiketler ve sayfa şablonları. */
const LLM_LABELS = {
  tr: {
    tagline: (name, focus) => `${name}, ${focus} odaklı çözümler sunar.`,
    about: 'Hakkında',
    website: 'Web sitesi',
    focusAreas: 'Odak alanları',
    keyPages: 'Önemli Sayfalar',
    optional: 'Ek Sayfalar',
    focusFallback: 'ürün ve hizmetlerimiz',
    pages: [
      { path: '/', label: 'Ana Sayfa', desc: (n) => `${n} hakkında genel bakış.` },
      { path: '/urunler', label: 'Ürünler', desc: () => 'Ürün ve hizmet kataloğu.' },
      { path: '/hakkimizda', label: 'Hakkımızda', desc: (n) => `${n} hakkında bilgi.` },
      { path: '/iletisim', label: 'İletişim', desc: (n) => `${n} ile iletişim.` },
    ],
    optionalPages: [
      { path: '/blog', label: 'Blog', desc: () => 'Makaleler ve güncellemeler.' },
    ],
  },
  en: {
    tagline: (name, focus) => `${name} provides solutions focused on ${focus}.`,
    about: 'About',
    website: 'Website',
    focusAreas: 'Focus areas',
    keyPages: 'Key Pages',
    optional: 'Optional',
    focusFallback: 'our products and services',
    pages: [
      { path: '/', label: 'Home', desc: (n) => `Overview of ${n}.` },
      { path: '/products', label: 'Products', desc: () => 'Product catalog and capabilities.' },
      { path: '/pricing', label: 'Pricing', desc: () => 'Plans and pricing details.' },
      { path: '/docs', label: 'Documentation', desc: () => 'Technical and product documentation.' },
      { path: '/contact', label: 'Contact', desc: (n) => `How to reach ${n}.` },
    ],
    optionalPages: [
      { path: '/blog', label: 'Blog', desc: () => 'Articles and updates.' },
      { path: '/changelog', label: 'Changelog', desc: () => 'Recent changes and releases.' },
    ],
  },
};

/**
 * Google yorum verisinden Schema.org aggregateRating + review nesneleri üretir.
 * Geçerli puan/sayı yoksa null döner (JSON-LD'ye hiçbir şey eklenmez).
 * @param {{rating?:number, reviewCount?:number, reviews?:Array}} reviews
 * @returns {{ aggregateRating:object, review?:object[] }|null}
 */
function buildReviewSchema(reviews) {
  if (!reviews || typeof reviews.rating !== 'number' || !(reviews.reviewCount > 0)) {
    return null;
  }
  const out = {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: Math.round(reviews.rating * 10) / 10,
      reviewCount: reviews.reviewCount,
      bestRating: 5,
      worstRating: 1,
    },
  };
  const items = (reviews.reviews || [])
    .filter((r) => r && r.text && typeof r.rating === 'number')
    .slice(0, 5)
    .map((r) => ({
      '@type': 'Review',
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      author: { '@type': 'Person', name: r.author || 'Müşteri' },
      reviewBody: r.text,
    }));
  if (items.length) out.review = items;
  return out;
}

/**
 * SSS dizisinden Schema.org FAQPage nesnesi üretir. Boşsa null (JSON-LD'ye eklenmez).
 * @param {Array<{question:string, answer:string}>} faqs
 * @returns {object|null}
 */
function buildFaqSchema(faqs) {
  if (!Array.isArray(faqs) || !faqs.length) return null;
  const mainEntity = faqs
    .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string' && f.question && f.answer)
    .slice(0, 8)
    .map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    }));
  if (!mainEntity.length) return null;
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity };
}

/**
 * Kullanıcı-sağlamalı GERÇEK author verisinden Person (E-E-A-T). Yoksa null (uydurma yok).
 */
export function buildAuthorSchema(businessData = {}) {
  const name = typeof businessData.authorName === 'string' ? businessData.authorName.trim() : '';
  if (!name) return null;
  const author = { '@type': 'Person', name };
  if (businessData.authorTitle) author.jobTitle = String(businessData.authorTitle).trim();
  if (businessData.authorUrl) {
    const url = String(businessData.authorUrl).trim();
    author.url = url;
    author.sameAs = [url];
  }
  return author;
}

/** Kullanıcı-sağlamalı GERÇEK hizmetlerden OfferCatalog/Service. Yoksa null (uydurma yok). */
export function buildOfferCatalog(services) {
  const list = Array.isArray(services) ? services.filter((s) => s && s.name) : [];
  if (!list.length) return null;
  return {
    '@type': 'OfferCatalog',
    name: 'Hizmetler',
    itemListElement: list.slice(0, 20).map((s) => ({
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: String(s.name).trim(),
        ...(s.description ? { description: String(s.description).trim() } : {}),
      },
    })),
  };
}

export class BoostEngine {
  /**
   * Generate semantic JSON-LD asset blocks tailored to the business vertical.
   * Returns a single, syntactically valid <script> string ready to inject.
   * @param {object} businessData
   * @returns {{ schemaType:string, jsonLd:object[], scriptBlock:string }}
   */
  generateSemanticAssets(businessData) {
    const { companyName, websiteUrl, industryKeywords, lang } = normalizeBusinessData(businessData);
    const schemaType = resolveSchemaType(industryKeywords);

    // sameAs: işletmenin doğrulanmış sosyal/varlık profilleri (entity linking).
    const sameAs = Array.isArray(businessData.sameAs) ? businessData.sameAs.filter(Boolean) : [];

    const organization = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: companyName,
      url: websiteUrl,
      knowsAbout: industryKeywords,
      sameAs,
    };

    // WebSite: yalnız DOĞRULANMIŞ ad + URL. SearchAction (/search?q=...) ÜRETİLMEZ —
    // sitede arama sayfası olduğunu doğrulayamayız; var olmayan URL uydurmak yanlış.
    const website = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: companyName,
      url: websiteUrl,
    };

    const verticalEntity = {
      '@context': 'https://schema.org',
      '@type': schemaType,
      name: companyName,
      url: websiteUrl,
      description: buildDescription(lang, companyName, industryKeywords),
      // Tazelik sinyali (Perplexity güncel içeriği tercih eder). Deploy/scan anında
      // içerik gerçekten güncellendiği için uydurma değil; override edilebilir.
      dateModified: businessData.dateModified || new Date().toISOString().slice(0, 10),
    };

    if (schemaType === 'SoftwareApplication') {
      verticalEntity.applicationCategory = 'BusinessApplication';
      verticalEntity.operatingSystem = 'Web';
      // offers (price:0 / USD) ÜRETİLMEZ — gerçek fiyat verisi olmadan "ücretsiz teklif"
      // veya sabit döviz uydurmak yanlış (yalnız doğrulanmış bilgi).
    }

    // Varlık profillerini dikey-varlığa da bağla (entity disambiguation).
    if (sameAs.length) verticalEntity.sameAs = sameAs;

    // Google yorum sinyali varsa aggregateRating + review ekle (citable otorite).
    const reviewSchema = buildReviewSchema(businessData.reviews);
    if (reviewSchema) {
      Object.assign(verticalEntity, reviewSchema);
    }

    // Kullanıcı-sağlamalı GERÇEK veriden zengin schema (Tier 3; YALNIZ varsa, uydurma yok).
    if (businessData.foundingYear) organization.foundingDate = String(businessData.foundingYear);
    const author = buildAuthorSchema(businessData);
    if (author) verticalEntity.author = author;
    const offerCatalog = buildOfferCatalog(businessData.services);
    if (offerCatalog) verticalEntity.hasOfferCatalog = offerCatalog;

    const jsonLd = [organization, website, verticalEntity];

    // SSS varsa FAQPage ekle (AI'ın doğrudan alıntıladığı soru-cevap yapısı).
    const faqSchema = buildFaqSchema(businessData.faqs);
    if (faqSchema) jsonLd.push(faqSchema);

    const scriptBlock = jsonLd
      .map(
        (entity) =>
          `<script type="application/ld+json">\n${escapeJsonLdForHtml(JSON.stringify(entity, null, 2))}\n</script>`
      )
      .join('\n');

    return { schemaType, jsonLd, scriptBlock };
  }

  /**
   * Generate a complete llms.txt markdown asset for the business.
   * @param {object} businessData
   * @returns {string}
   */
  generateLlmTxt(businessData) {
    const { companyName, websiteUrl, industryKeywords, lang } = normalizeBusinessData(businessData);
    const L = LLM_LABELS[lang] || LLM_LABELS.tr;
    const focus = industryKeywords.length ? industryKeywords.join(', ') : L.focusFallback;

    // Google yorum sinyali varsa "Müşteri Değerlendirmeleri" bölümü ekle.
    const reviews = businessData.reviews;
    const reviewLines =
      reviews && typeof reviews.rating === 'number' && reviews.reviewCount > 0
        ? [
            '## Müşteri Değerlendirmeleri',
            '',
            `- Google puanı: ${Math.round(reviews.rating * 10) / 10}/5 (${reviews.reviewCount} değerlendirme)`,
            ...(reviews.reviews || [])
              .filter((r) => r.text)
              .slice(0, 3)
              .map(
                (r) =>
                  `- "${String(r.text).replace(/\s+/g, ' ').trim().slice(0, 160)}"${r.rating ? ` (${r.rating}/5)` : ''}`
              ),
            '',
          ]
        : [];

    const lines = [
      `# ${companyName}`,
      '',
      `> ${L.tagline(companyName, focus)}`,
      '',
      `## ${L.about}`,
      '',
      `- ${L.website}: ${websiteUrl}`,
      `- ${L.focusAreas}: ${focus}`,
      `- Son güncelleme: ${businessData.dateModified || new Date().toISOString().slice(0, 10)}`,
      '',
      ...reviewLines,
    ];
    // ÖNEMLİ: Sabit/uydurma sayfa URL'leri (/urunler, /iletisim, /blog, /pricing...)
    // llms.txt'e BASILMAZ — bu sayfaların sitede var olduğunu doğrulayamayız.
    // Yalnız doğrulanmış içerik kalır: ad, gerçek site URL'i, odak alanları, (varsa) yorumlar.

    return lines.join('\n');
  }

  /**
   * Trend motoru tetiklerse (sıralama düşüşü) çeşitlenmiş anahtar kelimeler
   * önerir — ilkel A/B döngüsü. Gemini hata verirse boş döner (deterministik fallback).
   * @param {object} businessData
   * @param {{ competitorName?:string, reason?:string }} [context]
   * @returns {Promise<string[]>}
   */
  async suggestVariantKeywords(businessData, context = {}) {
    const { companyName, industryKeywords } = normalizeBusinessData(businessData);
    try {
      const prompt = [
        `"${companyName}" markasının yapay zeka görünürlüğü düştü.`,
        context.competitorName ? `Rakip "${context.competitorName}" öne geçti.` : '',
        `Mevcut anahtar kelimeler: ${industryKeywords.join(', ') || 'yok'}.`,
        'Farklı bir açıdan, AI yanıtlarında alıntılanmayı artıracak 4-6 ALTERNATIF Türkçe anahtar kelime/öbek öner.',
        'Yalnızca virgülle ayrılmış liste döndür, başka hiçbir metin yazma.',
      ].filter(Boolean).join(' ');
      const { answer } = await generate(prompt, { locale: 'tr', grounding: false, kunye: promptKunyesi('anahtar-kelime-varyanti') });
      return String(answer || '')
        .split(/[,\n;]/)
        .map((s) => s.replace(/^[-*\d.\s]+/, '').trim())
        .filter((s) => s.length >= 2 && s.length <= 40)
        .slice(0, 6);
    } catch {
      return [];
    }
  }

  /**
   * Simulate pushing generated assets to integrated platforms via webhook.
   * Records the deployment in the mock store and flips integration webhook
   * states to "delivered".
   * @param {object} assets
   * @param {object} assets.businessData
   * @param {object} assets.semanticAssets  Output of generateSemanticAssets.
   * @param {string} assets.llmTxt          Output of generateLlmTxt.
   * @param {string} [clientId]
   * @returns {object} The recorded deployment record.
   */
  simulateWebhookDeploy(assets) {
    if (!assets || typeof assets !== 'object') {
      throw new AppError('simulateWebhookDeploy requires an assets object.', 400);
    }

    const store = readStore();
    const business = normalizeBusinessData(assets.businessData);
    const clientId = safe(assets.clientId) || 'anonymous';

    const deployment = {
      id: `dep_${Date.now()}_${store.activeDeployments.length + 1}`,
      clientId,
      companyName: business.companyName,
      websiteUrl: business.websiteUrl,
      schemaType: assets.semanticAssets?.schemaType || 'Organization',
      files: [
        {
          name: 'schema.jsonld',
          bytes: Buffer.byteLength(assets.semanticAssets?.scriptBlock || '', 'utf-8'),
        },
        {
          name: 'llms.txt',
          bytes: Buffer.byteLength(assets.llmTxt || '', 'utf-8'),
        },
      ],
      deployedAt: new Date().toISOString(),
      status: 'active',
    };

    store.activeDeployments.push(deployment);

    const nowIso = deployment.deployedAt;
    if (store.integrations.wordpress) {
      store.integrations.wordpress.lastWebhookState = 'delivered';
      store.integrations.wordpress.lastSyncAt = nowIso;
    }
    if (store.integrations.shopify) {
      store.integrations.shopify.lastWebhookState = 'delivered';
      store.integrations.shopify.lastSyncAt = nowIso;
    }

    writeStore(store);
    return deployment;
  }

  /**
   * Wipe every active deployment belonging to a client, rendering their
   * deployment array empty/dead. Called when a subscription lapses.
   * @param {string} clientId
   * @returns {{ removed:number, remaining:number }}
   */
  assetTeardown(clientId) {
    const store = readStore();
    const id = safe(clientId);
    const before = store.activeDeployments.length;

    store.activeDeployments = store.activeDeployments.filter(
      (d) => d.clientId !== id
    );

    const removed = before - store.activeDeployments.length;
    writeStore(store);

    return { removed, remaining: store.activeDeployments.length };
  }

  /**
   * Validate a client's subscription flag. If inactive, immediately tears down
   * their assets and reports the lapsed state.
   * @param {string} clientId
   * @returns {{ clientId:string, active:boolean, teardown?:object, client?:object }}
   */
  subscriptionSyncValidator(clientId) {
    const store = readStore();
    const id = safe(clientId);
    const client = store.clients[id];

    if (!client) {
      throw new AppError(`Unknown clientId "${id}".`, 404);
    }

    if (client.subscriptionActive !== true) {
      const teardown = this.assetTeardown(id);
      return {
        clientId: id,
        active: false,
        client,
        teardown,
        message: `Subscription inactive for ${client.companyName}. Assets torn down.`,
      };
    }

    return {
      clientId: id,
      active: true,
      client,
      message: `Subscription active for ${client.companyName}.`,
    };
  }

  /** Return the current list of active deployments from the store. */
  listDeployments() {
    return readStore().activeDeployments;
  }
}

const boostEngine = new BoostEngine();
export default boostEngine;
