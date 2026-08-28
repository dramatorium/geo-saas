/**
 * MANUEL / DIŞA AKTARMA CONNECTOR"I — WordPress"siz kullanımın taban yolu.
 *
 * ⚠️⚠️ BU CONNECTOR ÜRÜNÜN "KİLİTLENME KORKUSU"NA CEVABIDIR. Okami"yi bırakan
 *    ya da hiç CMS bağlamayan bir müşteri, onaylanmış çıktısını standart ve
 *    okunabilir biçimde alabilmeli. Bu yüzden burada özel bir format YOK: düz
 *    meta etiketleri, düz JSON-LD, düz llms.txt.
 *
 * ⚠️⚠️ MANUEL HEDEF "TESLİM EDİLDİ" DİYEBİLİR AMA "CANLI" DİYEMEZ. Dosyaları
 *    üretmek, onların siteye konduğu anlamına gelmez; kullanıcı elle yapıştırana
 *    kadar sayfada hiçbir şey değişmez. Bu yüzden `deliver` yalnız DELIVERED"a
 *    yetecek bir makbuz üretir ve `verify` yeteneği CANLI SAYFAYI ÇEKEREK
 *    çalışır. "Dosyayı indirdin, demek ki canlıdasın" çıkarımı yapılmaz.
 *
 * ⚠️ ÇIKTIDA SIR YOK. Kurulum talimatı anahtar, token ya da parola İÇERMEZ;
 *    üretilen dosyalar müşterinin sitesine kopyalanacak ve herkese açık olacak.
 */

import { AppError } from '../../middleware/errorHandler.js';
import { metaTagsHtmlBlock } from '../seo/metaTags.js';
import { normalizeSeo } from '../studio/seoShape.js';
import { FAILURE_REASONS } from './contract.js';
import { signReceipt } from './manifest.js';

export const CONNECTOR_VERSION = '2.0.0';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * `<head>` içine konacak meta bloğu.
 *
 * ⚠️ TÜM DEĞERLER KAÇIŞLANIYOR. Bir başlıkta geçen `"` karakteri kaçışlanmazsa
 *    öznitelik erken kapanır ve kullanıcının kendi sayfasına işaretleme
 *    enjeksiyonu yapılmış olur. AI ürettiği için değil, HER metin girdisi için.
 */
export function buildMetaBlock(seo) {
  const s = normalizeSeo(seo);
  const lines = [];

  if (s.title) lines.push(`<title>${escapeHtml(s.title)}</title>`);
  if (s.metaDescription) lines.push(`<meta name="description" content="${escapeHtml(s.metaDescription)}">`);
  if (s.canonicalUrl) lines.push(`<link rel="canonical" href="${escapeHtml(s.canonicalUrl)}">`);

  const robots = [s.robotsIndex ? 'index' : 'noindex', s.robotsFollow ? 'follow' : 'nofollow'].join(', ');
  lines.push(`<meta name="robots" content="${robots}">`);

  if (s.ogTitle) lines.push(`<meta property="og:title" content="${escapeHtml(s.ogTitle)}">`);
  if (s.ogDescription) lines.push(`<meta property="og:description" content="${escapeHtml(s.ogDescription)}">`);
  if (s.ogImageUrl) lines.push(`<meta property="og:image" content="${escapeHtml(s.ogImageUrl)}">`);
  if (s.twitterCard) lines.push(`<meta name="twitter:card" content="${escapeHtml(s.twitterCard)}">`);

  return lines.join('\n');
}

/**
 * JSON-LD bloğu.
 *
 * ⚠️ `</script>` DİZİSİ KIRILIYOR. JSON içinde geçen bir `</script>` metni
 *    tarayıcıda script etiketini ERKEN KAPATIR ve kalan JSON sayfaya HTML
 *    olarak düşer; bu, JSON-LD üzerinden XSS"in klasik yoludur.
 */
export function buildJsonLdBlock(schemaJson) {
  if (!schemaJson) return '';
  const json = JSON.stringify(schemaJson, null, 2).replace(/<\/(script)/gi, '<\\/$1');
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

/** llms.txt gövdesi. */
export function buildLlmsTxt(seo, document) {
  const s = normalizeSeo(seo);
  if (s.llmsTxt) return s.llmsTxt;

  const lines = ['# llms.txt'];
  if (s.title) lines.push('', `## ${s.title}`);
  if (s.metaDescription) lines.push('', s.metaDescription);
  if (document?.canonicalUrl) lines.push('', `Kaynak: ${document.canonicalUrl}`);
  return lines.join('\n');
}

/** Kurulum talimatı — sır İÇERMEZ. */
export function buildInstructions({ document, revision }) {
  return [
    'OKAMI MANUEL DAĞITIM',
    '',
    `Sayfa: ${document?.canonicalUrl || '-'}`,
    `Revision: #${revision?.revisionNumber ?? '-'} (${revision?.id || '-'})`,
    `İçerik özeti (hash): ${revision?.contentHash || '-'}`,
    '',
    'ADIMLAR',
    '1. meta-block.html içeriğini sayfanın <head> bölümüne yapıştırın.',
    '   Aynı adı taşıyan mevcut etiketler varsa ESKİLERİNİ KALDIRIN; iki tane',
    '   title ya da iki tane canonical bulunması arama motorlarında',
    '   öngörülemeyen davranışa yol açar.',
    '2. schema.jsonld içeriğini yine <head> bölümüne ekleyin.',
    '3. llms.txt dosyasını sitenizin kök dizinine koyun (/llms.txt adresinden',
    '   erişilebilmeli).',
    '4. Sayfayı yayınlayın ve önbelleğinizi temizleyin.',
    '5. Okami panelinde "Canlı doğrula" düğmesine basın.',
    '',
    'NOT: Bu paketi indirmiş olmanız içeriğin canlıda olduğu anlamına GELMEZ.',
    'Dağıtım, Okami canlı sayfanızı çekip alanları eşleştirene kadar',
    '"Teslim edildi" durumunda kalır.',
  ].join('\n');
}

/**
 * Dışa aktarma paketi (dosya adı -> içerik).
 *
 * ⚠️⚠️ `revision` BURAYA MANİFESTTEN GİYDİRİLMİŞ GELİR (`deliveryService`
 *    `manifestliRevision`). Ham revision"da kilitli alanlar `[TELEFON]` gibi
 *    yer tutucu olarak duruyor; müşteri bu paketi kendi `<head>`ine
 *    yapıştıracağı için burada çözülmemiş bir jeton doğrudan CANLI sayfaya
 *    çıkar. Çözümü connector"a değil tek bir üst katmana koyduk: üç
 *    connector"da tekrarlanan bir düzeltme, dördüncüde yeniden unutulurdu.
 */
export function buildExportBundle({ document, revision, manifest, manifestHash }) {
  const seo = revision?.seo || {};
  const files = {
    'meta-block.html': buildMetaBlock(seo),
    'llms.txt': buildLlmsTxt(seo, document),
    'KURULUM.txt': buildInstructions({ document, revision }),
    'manifest.json': JSON.stringify({ ...manifest, manifestHash }, null, 2),
  };
  const jsonLd = buildJsonLdBlock(normalizeSeo(seo).schemaJson);
  if (jsonLd) files['schema.jsonld'] = jsonLd;
  if (revision?.bodyHtml) files['icerik.html'] = revision.bodyHtml;
  return files;
}

/** Sözleşmeyi uygulayan connector nesnesi. */
export const manualConnector = {
  connectorType: 'MANUAL',
  version: CONNECTOR_VERSION,
  capabilities: {
    discoverDocuments: false, // manuel hedef bir sistem değil, bir dosya paketi
    fetchDocument: false,
    preview: true,
    deliver: true,
    rollback: true,  // önceki paketi yeniden üretebiliriz
    verify: true,    // canlı sayfa çekilerek doğrulanır
    healthCheck: true,
  },

  async preview({ document, revision, manifest, manifestHash }) {
    return { ok: true, artifacts: buildExportBundle({ document, revision, manifest, manifestHash }) };
  },

  /**
   * "Teslim" = paketi ÜRETMEK. Makbuz imzalanır çünkü paketi Okami üretti;
   * ama bu makbuz yalnız DELIVERED"a yeter (merkezî kural).
   */
  async deliver({ document, revision, manifest, manifestHash, secret }) {
    if (!secret) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    const artifacts = buildExportBundle({ document, revision, manifest, manifestHash });
    return {
      ok: true,
      artifacts,
      receipt: signReceipt({ manifestHash, secret, connectorVersion: CONNECTOR_VERSION }),
    };
  },

  async rollback({ document, revision, manifest, manifestHash, secret }) {
    if (!secret) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    return {
      ok: true,
      artifacts: buildExportBundle({ document, revision, manifest, manifestHash }),
      receipt: signReceipt({ manifestHash, secret, connectorVersion: CONNECTOR_VERSION }),
    };
  },

  /**
   * Canlı doğrulama: sayfayı çek, alanları karşılaştır.
   * Ortak uygulayıcı `services/connectors/liveVerifier.js` içinde.
   */
  async verify({ document, revision, verifyLive }) {
    if (typeof verifyLive !== 'function') throw new AppError('Canlı doğrulayıcı verilmedi.', 500);
    return verifyLive({ document, revision });
  },

  async healthCheck() {
    // Manuel hedefin bağlantısı yok; her zaman "hazır" ama yeteneği sınırlı.
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      notes: 'Manuel hedef: çıktı dosya olarak üretilir, siteye elle uygulanır.',
      conflicts: [],
    };
  },
};

export default manualConnector;
