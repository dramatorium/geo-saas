/**
 * SEO meta etiket üreteci (tam SEO paketi, Faz 2). SAF, deterministik.
 *
 * Boost çıktısına optimize `<title>` + meta description + Open Graph üretir.
 * Faz 1 audit "neyi düzelt" der; bu modül düzeltmeyi ÜRETİR. Injector (WP/edge)
 * title/description'ı DEĞİŞTİRİR (mevcut varsa), OG etiketlerini EKLER.
 *
 * DÜRÜSTLÜK ("only-verified assets" ilkesi): yalnız DOĞRULANMIŞ tenant verisinden
 * üretir (ad, hizmet alanları, şehir, gerçek Google yorumu). Uydurma fiyat/iddia/
 * görsel YOK; bilinmeyen alan atlanır. Üretilecek anlamlı veri yoksa null döner.
 */

const TITLE_MAX = 60;
const DESC_MAX = 160;
const DESC_MIN_USEFUL = 50;

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/** max'ı aşarsa kelime sınırında kes (mid-word kesme yok); aşmıyorsa olduğu gibi. */
function clampWords(str, max) {
  const s = clean(str);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

function pickCity(businessData) {
  return clean(businessData?.city || businessData?.location);
}

function pickName(businessData) {
  return clean(businessData?.companyName || businessData?.name);
}

function pickKeywords(businessData) {
  const kw = businessData?.industryKeywords;
  return Array.isArray(kw) ? kw.map(clean).filter(Boolean) : [];
}

function pickReviews(businessData) {
  const r = businessData?.reviews || {};
  const rating = Number(r.rating ?? businessData?.googleRating);
  const count = Number(r.count ?? businessData?.googleReviewCount);
  if (Number.isFinite(rating) && rating > 0 && Number.isFinite(count) && count > 0) {
    return { rating: Math.round(rating * 10) / 10, count: Math.round(count) };
  }
  return null;
}

/**
 * @param {object} businessData  { companyName/name, websiteUrl/url, industryKeywords[], city, reviews|googleRating/Count }
 * @returns {{title:string, description:string, og:{title:string,description:string,image:string|null}}|null}
 */
export function generateMetaTags(businessData = {}) {
  const name = pickName(businessData);
  if (!name) return null; // doğrulanmış ad yoksa üretme (boş > yanlış)

  const keywords = pickKeywords(businessData);
  const city = pickCity(businessData);
  const reviews = pickReviews(businessData);
  const focusTitle = keywords.slice(0, 2).join(', ');
  const focusList = keywords.slice(0, 3).join(', ');

  /* Title: "ad - odak [| şehir]", 60 karaktere kelime-sınırında kırp.
     ⚠️⚠️ AYIRICI DÜZ TİRE, UZUN TİRE (U+2014) DEĞİL. Bu iki dize müşterinin
        CANLI sayfasına basılıyor (Cloudflare Worker `<title>` yeniden yazımı ve
        WP eklentisinin `pre_get_document_title` kancası). Uzun tire bu projede
        yasak; ayrıca bazı SERP/paylaşım yüzeylerinde farklı genişlikte
        çiziliyor ve 60 karakterlik pencerede öngörülemez kırpmaya yol açıyor.
        Nöbetçi: test/musteri-ciktisi-uzun-tire.test.js */
  let title = name;
  if (focusTitle) title = `${name} - ${focusTitle}`;
  if (city && `${title} | ${city}`.length <= TITLE_MAX) title = `${title} | ${city}`;
  title = clampWords(title, TITLE_MAX) || clampWords(name, TITLE_MAX);

  // Description: doğrulanmış alanlardan grounded cümle; uydurma iddia yok.
  let description;
  if (focusList) {
    description = city
      ? `${name}, ${city}'de ${focusList} alanında hizmet veriyor.`
      : `${name}, ${focusList} alanında hizmet veriyor.`;
  } else {
    description = city ? `${name} - ${city}.` : `${name}.`;
  }
  if (reviews) description += ` Google'da ${reviews.rating}/5 (${reviews.count} değerlendirme).`;
  description = clampWords(description, DESC_MAX);
  // Çok kısa/anlamsız (yalnız ad) ise yine de döndür; injector title'ı zaten düzeltir,
  // ama tamamen boşsa null. (name garanti dolu, bu yüzden description hep ≥ name.)

  return {
    title,
    description,
    og: {
      title,
      description,
      image: clean(businessData?.ogImage) || null, // doğrulanmış görsel yoksa atla
    },
    meaningful: Boolean(focusTitle || city || reviews) || description.length >= DESC_MIN_USEFUL,
  };
}

function escAttr(value) {
  return String(value || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * Open Graph etiketlerini EKLENMEYE uygun HTML bloğu olarak üretir (additive).
 * title/description injector tarafından DEĞİŞTİRİLİR; bu blok yalnız OG içerir.
 * @returns {string}
 */
export function metaTagsHtmlBlock(meta) {
  if (!meta || !meta.og) return '';
  const og = meta.og;
  const lines = [];
  if (clean(og.title)) lines.push(`<meta property="og:title" content="${escAttr(og.title)}">`);
  if (clean(og.description)) lines.push(`<meta property="og:description" content="${escAttr(og.description)}">`);
  if (clean(og.image)) lines.push(`<meta property="og:image" content="${escAttr(og.image)}">`);
  return lines.join('\n');
}

export default { generateMetaTags, metaTagsHtmlBlock };
