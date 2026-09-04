/**
 * KUYRUK EŞ ZAMANLILIKLARI — tek doğruluk kaynağı.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA (2026-08-22 denetim bulgusu). Bu sayılar `worker.js`
 *    içinde satır içi sabitti ve `services/observability/kapasite.js` onları
 *    ELLE KOPYALIYORDU (`ATIF_ESZAMANLILIK = 2`). Kapasite modülünün kendi
 *    başlığı "sabitler içeri aktarılıyor, KOPYALANMIYOR; elle kopyalansaydı
 *    model sessizce eskiyip yanlış kapasite sayısı üretirdi ve bu, kapasite
 *    modelinin en tehlikeli arıza biçimi: kimse yanlış olduğunu fark etmez"
 *    diyordu. İddia doğruydu, uygulama değildi.
 *
 * ⚠️ `worker.js` BURADAN OKUYAMAYAN bir yerden import EDİLEMİYOR: o modül
 *    yüklenince Redis'e bağlanıp worker açıyor ve süit hermetik. Bu dosya saf
 *    veri, hiçbir şey import etmiyor; hem worker hem kapasite modeli hem de
 *    testler güvenle okuyabiliyor.
 */

/**
 * İş türü -> aynı anda koşan en fazla iş.
 *
 * ⚠️ Gerekçeler `services/queue/worker.js` içindeki çağrı satırlarında; buradaki
 *    sayı ürünün FRENİ, keyfî bir ayar değil.
 */
export const ESZAMANLILIK = Object.freeze({
  /* ⚠️ Ajan koşumu: iş başına 1-2 LLM çağrısı + site çekimi. Düşük tutuldu
     çünkü ajanlar kullanıcı tetiklemeli ve eşzamanlı çok koşum, sağlayıcı hız
     limitini nöbetin ölçüm işleriyle paylaşır. */
  AGENT_RUN: 2,
  ONBOARDING: 3,
  /* ⚠️ Atıf taraması: iş başına 120'ye varan sağlayıcı çağrısı ve ücretli kota.
     Kapasite modelinin günlük tavanı doğrudan bu sayıya bağlı. */
  CITATION_SCAN: 2,
  ASSET_GEN: 5,
  COMPARISON: 2,
  SEO_CRAWL: 2,
  STUDIO_AI_WRITE: 2,
});

export default ESZAMANLILIK;
