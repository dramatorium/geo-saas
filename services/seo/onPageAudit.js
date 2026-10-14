/**
 * On-page SEO audit (Faz 1 — tam SEO paketi) — SAF, deterministik, ağsız.
 *
 * Verilen HTML'i klasik on-page SEO sinyallerine göre denetler ve 0-100 skor +
 * kontrol-listesi (geç/uyarı/başarısız) + Türkçe düzeltme önerisi üretir.
 * geoScoringEngine deseni: girdi HTML, çıktı deterministik skor (LLM/ağ yok).
 *
 * SEO ve GEO on-page'de ağır örtüşür (schema, içerik, taranabilirlik); bu modül
 * GEO skorunun KAPSAMADIĞI klasik SEO öğelerine odaklanır: title/meta/H1/canonical/
 * Open Graph/alt/viewport/lang/iç linkleme.
 */

import * as cheerio from 'cheerio';
import { serpKirpma, serpKirp, SERP_OLCU } from './pikselGenisligi.js';

const TITLE_MIN = 30;
/* ⚠️ `TITLE_MAX` / `META_MAX` KALDIRILDI (10-14): üst sınır kararı artık
   piksel genişliğinden geliyor (`pikselGenisligi.js`). Sabitleri "ihtimale
   karşı" bırakmak, iki ayrı üst sınırın birbirinden habersiz yaşadığı o klasik
   tuzağı kurardı. Alt sınırlar (TITLE_MIN / META_MIN) duruyor: onlar kırpma
   değil içerik zenginliği ölçüsü.
   ⚠️ `services/seo/metaTags.js` kendi `TITLE_MAX`ını ÜRETİM için kullanmaya
      devam ediyor (meta ÜRETİRKEN karakter bütçesi makul bir kısıt); burada
      kaldırılan DENETİM eşiği. */
const META_MIN = 120;

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/** status → skor ağırlığı çarpanı (good=1, warning=0.5, critical=0). info skora girmez. */
const STATUS_FACTOR = { good: 1, warning: 0.5, critical: 0, info: null };

/**
 * @param {string} html
 * @param {{url?:string}} [opts]
 * @returns {{score:number, grade:string, checks:Array, summary:object}}
 */
export function analyzeOnPageSeo(html, { url } = {}) {
  const $ = cheerio.load(String(html || ''));
  const host = hostOf(url);
  const checks = [];
  const add = (key, label, status, detail, fix) => checks.push({ key, label, status, detail, fix: fix || null });

  // 1) Title tag
  const title = clean($('head > title').first().text() || $('title').first().text());
  if (!title) {
    add('title', 'Sayfa başlığı (title)', 'critical', 'Sayfada <title> etiketi yok.', 'Her sayfaya 30-60 karakterlik, hedef sorguyu içeren benzersiz bir <title> ekleyin.');
  } else if (title.length < TITLE_MIN) {
    add('title', 'Sayfa başlığı (title)', 'warning', `Başlık ${title.length} karakter (ideal en az ${TITLE_MIN}).`, 'Başlığı zenginleştirin: marka + hizmet + konum.');
  } else {
    /* ⚠️⚠️ UZUNLUK KARARI ARTIK PİKSELDEN, KARAKTERDEN DEĞİL (10-14). Google
       sonucu çizilen genişliğe göre kırpıyor; karakter sayısı iki yönde birden
       yanılıyordu (gerekçe ve ölçüm: `services/seo/pikselGenisligi.js`).
       ⚠️ ALT SINIR KARAKTERDE KALDI: "çok kısa" bir içerik/zenginlik sorunu,
          kırpma sorunu değil; onu piksele çevirmek anlamı kaydırırdı. */
    const k = serpKirpma(title, 'baslik');
    if (k.kesilir) {
      add('title', 'Sayfa başlığı (title)', 'warning', `Başlık arama sonucunda kesilir (${k.genislik} px, sınır ${k.sinir} px).`, 'Başlığı kısaltın; en önemli kelimeleri başa alın.');
    } else if (k.sinirda) {
      add('title', 'Sayfa başlığı (title)', 'warning', `Başlık kırpılma sınırında (${k.genislik} px, sınır ${k.sinir} px).`, 'Birkaç kelime kısaltmak sonucun tam görünmesini garantiler.');
    } else {
      add('title', 'Sayfa başlığı (title)', 'good', `Başlık arama sonucuna sığıyor (${k.genislik} px, sınır ${k.sinir} px).`);
    }
  }

  // 2) Meta description
  const metaDesc = clean($('meta[name="description"]').attr('content'));
  if (!metaDesc) {
    add('metaDescription', 'Meta açıklama', 'critical', 'Meta description yok.', 'Sayfayı özetleyen, çağrı içeren 120-160 karakterlik bir meta description ekleyin (CTR\'yi artırır).');
  } else if (metaDesc.length < META_MIN) {
    add('metaDescription', 'Meta açıklama', 'warning', `Açıklama ${metaDesc.length} karakter (ideal en az ${META_MIN}).`, 'Açıklamayı genişletin; fayda ve çağrı ekleyin.');
  } else {
    const k = serpKirpma(metaDesc, 'aciklama');
    if (k.kesilir) {
      add('metaDescription', 'Meta açıklama', 'warning', `Açıklama arama sonucunda kesilir (${k.genislik} px, sınır ${k.sinir} px).`, 'Açıklamayı kısaltın; çağrıyı sona değil başa koyun.');
    } else if (k.sinirda) {
      add('metaDescription', 'Meta açıklama', 'warning', `Açıklama kırpılma sınırında (${k.genislik} px, sınır ${k.sinir} px).`, 'Birkaç kelime kısaltmak güvenli tarafta kalmanızı sağlar.');
    } else {
      add('metaDescription', 'Meta açıklama', 'good', `Meta açıklama arama sonucuna sığıyor (${k.genislik} px, sınır ${k.sinir} px).`);
    }
  }

  // 3) H1 — tam olarak bir tane
  const h1Count = $('h1').length;
  if (h1Count === 0) {
    add('h1', 'H1 başlığı', 'critical', 'Sayfada H1 yok.', 'Sayfanın ana konusunu net veren tek bir H1 ekleyin.');
  } else if (h1Count > 1) {
    add('h1', 'H1 başlığı', 'warning', `${h1Count} adet H1 var (ideal: 1).`, 'Tek bir ana H1 bırakın; diğerlerini H2/H3 yapın.');
  } else {
    add('h1', 'H1 başlığı', 'good', 'Tek bir H1 mevcut.');
  }

  // 4) Canonical
  const canonical = clean($('link[rel="canonical"]').attr('href'));
  if (!canonical) {
    add('canonical', 'Canonical etiketi', 'warning', 'rel="canonical" yok.', 'Yinelenen içerik sinyallerini netleştirmek için canonical URL ekleyin.');
  } else {
    add('canonical', 'Canonical etiketi', 'good', 'Canonical mevcut.');
  }

  // 5) Open Graph (sosyal paylaşım + bazı arama özellikleri)
  const ogTitle = $('meta[property="og:title"]').attr('content');
  const ogDesc = $('meta[property="og:description"]').attr('content');
  const ogImage = $('meta[property="og:image"]').attr('content');
  const ogCount = [ogTitle, ogDesc, ogImage].filter((v) => clean(v)).length;
  if (ogCount === 0) {
    add('openGraph', 'Open Graph etiketleri', 'warning', 'og:title/description/image yok.', 'Paylaşımlarda doğru görünmek için og:title, og:description ve og:image ekleyin.');
  } else if (ogCount < 3) {
    add('openGraph', 'Open Graph etiketleri', 'warning', `${ogCount}/3 Open Graph etiketi var.`, 'Eksik og:title/og:description/og:image etiketlerini tamamlayın.');
  } else {
    add('openGraph', 'Open Graph etiketleri', 'good', 'og:title, og:description ve og:image mevcut.');
  }

  // 6) Görsel alt text kapsamı
  const imgs = $('img').toArray();
  if (imgs.length === 0) {
    add('imageAlt', 'Görsel alt metni', 'info', 'Sayfada <img> bulunamadı.');
  } else {
    const withAlt = imgs.filter((el) => clean($(el).attr('alt'))).length;
    const ratio = withAlt / imgs.length;
    const pct = Math.round(ratio * 100);
    if (ratio >= 0.9) add('imageAlt', 'Görsel alt metni', 'good', `Görsellerin %${pct}'inde alt metni var.`);
    else if (ratio >= 0.5) add('imageAlt', 'Görsel alt metni', 'warning', `Görsellerin yalnız %${pct}'inde alt metni var.`, 'Tüm anlamlı görsellere açıklayıcı alt metni ekleyin (erişilebilirlik + görsel arama).');
    else add('imageAlt', 'Görsel alt metni', 'critical', `Görsellerin yalnız %${pct}'inde alt metni var.`, 'Görsellere alt metni ekleyin; çoğu eksik.');
  }

  // 7) Viewport (mobil uyum sinyali)
  const viewport = clean($('meta[name="viewport"]').attr('content'));
  if (!viewport) {
    add('viewport', 'Mobil viewport', 'critical', 'viewport meta etiketi yok.', 'Mobil uyumluluk için <meta name="viewport" content="width=device-width, initial-scale=1"> ekleyin.');
  } else {
    add('viewport', 'Mobil viewport', 'good', 'viewport meta etiketi mevcut.');
  }

  // 8) HTML lang
  const lang = clean($('html').attr('lang'));
  if (!lang) {
    add('lang', 'Dil etiketi (html lang)', 'warning', 'html lang özniteliği yok.', 'Türkçe içerik için <html lang="tr"> ayarlayın.');
  } else {
    add('lang', 'Dil etiketi (html lang)', 'good', `Dil: ${lang}.`);
  }

  // 9) Yapısal veri (JSON-LD) — SEO rich result + GEO ortak sinyali
  const ldCount = $('script[type="application/ld+json"]').length;
  if (ldCount === 0) {
    add('structuredData', 'Yapısal veri (JSON-LD)', 'warning', 'JSON-LD bulunamadı.', 'Okami injector ile schema.org JSON-LD basın (rich result + AI alıntı sinyali).');
  } else {
    add('structuredData', 'Yapısal veri (JSON-LD)', 'good', `${ldCount} JSON-LD bloğu mevcut.`);
  }

  // 10) İç linkleme (bilgi — skoru bozmaz)
  let internalLinks = 0;
  if (host) {
    for (const el of $('a[href]').toArray()) {
      const href = clean($(el).attr('href'));
      if (!href || href.startsWith('#')) continue;
      if (href.startsWith('/') && !href.startsWith('//')) { internalLinks += 1; continue; }
      const h = hostOf(href);
      if (h && h === host) internalLinks += 1;
    }
  }
  if (internalLinks >= 3) add('internalLinks', 'İç linkleme', 'good', `${internalLinks} iç bağlantı var.`);
  else add('internalLinks', 'İç linkleme', 'warning', `Yalnız ${internalLinks} iç bağlantı.`, 'İlgili hizmet/blog sayfalarına iç bağlantılar ekleyin; tarama ve otorite akışını güçlendirir.');

  // Skor: ağırlıksız (her kontrol eşit) good=1 / warning=0.5 / critical=0; info hariç.
  const scored = checks.filter((c) => STATUS_FACTOR[c.status] !== null);
  const score = scored.length
    ? Math.round((scored.reduce((sum, c) => sum + STATUS_FACTOR[c.status], 0) / scored.length) * 100)
    : 0;
  const grade = score >= 80 ? 'good' : score >= 50 ? 'warning' : 'critical';

  /* SERP önizlemesi (10-14): sayfanın arama sonucunda NASIL görüneceği.
     ⚠️ Yeni bir ölçüm değil, zaten hesaplanan kırpma verisinin sunum hâli.
        Ayrı bir uç/geçiş açmak aynı şeyi iki yerde hesaplatırdı.
     ⚠️ `kirpilmis` alanı Google'ın göstereceği TAHMİNİ metin; "böyle görünür"
        değil "böyle görünmesi beklenir" anlamında, sınır değerleriyle birlikte
        veriliyor ki okuyan ikisini karıştırmasın. */
  const serpOnizleme = {
    baslik: {
      metin: title || null,
      kirpilmis: title ? serpKirp(title, 'baslik') : null,
      ...(title ? serpKirpma(title, 'baslik') : { genislik: 0, sinir: SERP_OLCU.baslik.sinir, kesilir: false, sinirda: false, doluluk: 0 }),
    },
    aciklama: {
      metin: metaDesc || null,
      kirpilmis: metaDesc ? serpKirp(metaDesc, 'aciklama') : null,
      ...(metaDesc ? serpKirpma(metaDesc, 'aciklama') : { genislik: 0, sinir: SERP_OLCU.aciklama.sinir, kesilir: false, sinirda: false, doluluk: 0 }),
    },
    not: 'Genişlikler Arial metriklerinden hesaplanan tahmindir; tarayıcıya ve Google\'ın yazı tipine göre birkaç yüzde oynayabilir.',
  };

  return {
    score,
    grade,
    checks,
    serpOnizleme,
    summary: {
      total: scored.length,
      good: checks.filter((c) => c.status === 'good').length,
      warning: checks.filter((c) => c.status === 'warning').length,
      critical: checks.filter((c) => c.status === 'critical').length,
    },
  };
}

export default { analyzeOnPageSeo };
