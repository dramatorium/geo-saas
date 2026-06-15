/**
 * Multimodal GEO analizörü (E3).
 *
 * 2026: AI motorları artık görseli "görüyor", videoyu kare/transkript düzeyinde
 * "anlıyor"; özgün infografik/grafik doğrudan alıntılanıyor, how-to sorgularında
 * video öne çıkıyor. Bu modül bir sayfanın multimodal hazırlığını ölçer:
 *   - görsel alt-metin kapsaması (AI görseli alt+bağlamdan okur)
 *   - ImageObject şeması (özgün görselin alıntılanabilirliği)
 *   - video embed + VideoObject şeması (+ transkript önerisi)
 *   - Speakable (SpeakableSpecification) — sesli asistanlar
 * → skor + öneri. geoTechniques desenli AYRI blok; onPageAudit skoruna DOKUNMAZ.
 *
 * DÜRÜST: öneriler gerçek sayfa sinyalinden; uydurma yok. SAF: ağsız, DB'siz.
 */

import * as cheerio from 'cheerio';

const WEIGHTS = { imageAltCoverage: 0.3, imageObjectSchema: 0.2, video: 0.2, videoObjectSchema: 0.15, speakable: 0.15 };

/** @param {string} html @returns {{score,grade,signals,imageCount,imageAltCoverage,videoCount,recommendations,source}} */
export function analyzeMultimodal(html) {
  const $ = cheerio.load(String(html || ''));
  const imgs = $('img').toArray();
  const imageCount = imgs.length;
  const withAlt = imgs.filter((el) => String($(el).attr('alt') || '').trim()).length;
  const altRatio = imageCount ? withAlt / imageCount : 0;
  const videoCount = $('video, iframe[src*="youtube"], iframe[src*="youtu.be"], iframe[src*="vimeo"]').length;

  const raw = $.html();
  const hasImageObject = /"@type"\s*:\s*"ImageObject"/i.test(raw);
  const hasVideoObject = /"@type"\s*:\s*"VideoObject"/i.test(raw);
  const hasSpeakable = /speakable|SpeakableSpecification/i.test(raw);

  const signals = {
    images: imageCount > 0,
    imageAltCoverage: imageCount > 0 && altRatio >= 0.8,
    video: videoCount > 0,
    imageObjectSchema: hasImageObject,
    videoObjectSchema: hasVideoObject,
    speakable: hasSpeakable,
  };

  const recommendations = [];
  if (imageCount > 0 && altRatio < 0.8) {
    recommendations.push('Görsellere açıklayıcı alt metni ekleyin — AI görseli alt metin + bağlamdan "okur"; eksik alt = görünmez görsel.');
  }
  if (imageCount >= 2 && !hasImageObject) {
    recommendations.push('Özgün infografik/grafik/şemalara ImageObject şeması ekleyin — AI yanıtlarında doğrudan görsel kaynak olarak alıntılanabilir.');
  }
  if (videoCount > 0 && !hasVideoObject) {
    recommendations.push('Videolara VideoObject şeması + transkript ekleyin — AI videoyu transkript/kare düzeyinde anlıyor; how-to sorgularında öne çıkar.');
  } else if (videoCount === 0) {
    recommendations.push('Sık sorulan/"nasıl" sorularına kısa, transkriptli video ekleyin — multimodal AI aramada güçlü sinyal.');
  }
  if (!hasSpeakable) {
    recommendations.push('Ana cevap/SSS bölümüne Speakable (SpeakableSpecification) şeması ekleyin — sesli asistanlar bu bölümü okur.');
  }

  const score = Math.round(Object.entries(WEIGHTS).reduce((s, [k, w]) => s + (signals[k] ? w : 0), 0) * 100);
  return {
    score,
    grade: score >= 60 ? 'good' : score >= 30 ? 'warning' : 'critical',
    signals,
    imageCount,
    imageAltCoverage: Math.round(altRatio * 100),
    videoCount,
    recommendations,
    source: 'multimodal-geo-2026',
  };
}

export default { analyzeMultimodal };
