/**
 * Log ve Sentry'ye giden adreslerdeki SORGU DEĞERLERİNİ maskeler.
 *
 * ⚠️⚠️ NEDEN VAR (08-14 üçüncü tur denetim bulgusu): `server.js`teki body-parser
 *    log'u sorguyu soyuyordu ("log'a token yazmanın karşılığı yok" diye yazılıydı)
 *    ama 40 satır aşağıda `middleware/errorHandler.js` aynı sorguyu HAM basıyordu:
 *      console.error(`[ERROR] ${req.method} ${req.originalUrl} …`)
 *      captureException(err, { url: req.originalUrl })
 *    `?token=…` taşıyan her yolda (e-posta doğrulama, şifre sıfırlama, `/davet`)
 *    4xx/5xx olduğunda token yine log'a ve Sentry'ye yazılıyordu. Yani savunma
 *    gerçekte yoktu, tek bir yerde vardı.
 *
 * ⚠️ NEDEN DEĞERLER SİLİNİYOR AMA ANAHTARLAR KALIYOR: adresi tamamen soymak
 *    (`/api/x`) hata ayıklamayı körleştiriyor, "hangi parametrelerle çağrılmış"
 *    bilgisi çoğu arızada ilk bakılan şey. Anahtar adları sır taşımıyor, değerler
 *    taşıyor. Çıktı: `/dogrula?token=***&kaynak=***`.
 *
 * ⚠️ NEDEN "HASSAS ANAHTAR LİSTESİ" YOK: `token|code|key|secret` gibi bir izin
 *    listesi tutmayı denemedim, çünkü liste eskir ve kaçırılan tek anahtarın
 *    bedeli log'da duran bir sır. Değerlerin TAMAMI maskeleniyor; `?page=2`nin
 *    değerini kaybetmek, `?token=…`i kaçırmaktan ucuz.
 *
 * ⚠️ Bu dosya SAF: hiçbir şey import etmiyor. `middleware/errorHandler.js` ve
 *    `services/observability/sentry.js` ikisi de buradan besleniyor; helper'ı
 *    errorHandler'a koysaydım sentry.js → errorHandler.js → sentry.js döngüsü
 *    olurdu (denendi, ESM'de çalışır ama boot sırasına bağımlı bir tuzak).
 *
 * ⚠️⚠️ BİLİNEN SINIR, ABARTMA: burası YALNIZ SORGU DİZESİNİ maskeliyor. YOL
 *    içindeki sırlar maskelenmiyor ve `server.js`te yolda token taşıyan iki uç
 *    var: `/r/:token` (paylaşılan rapor) ve `/badge/:token.svg`. İkisi de
 *    tasarımı gereği login'siz ve herkese açık bağlantı, yani log'a düşen değer
 *    oturum sırrı değil; yine de "artık log'a sır yazılmıyor" demek YANLIŞ olur.
 *    Yolu maskelemek `/api/v1/tenants/<id>/…` gibi adresleri de körleştireceği
 *    için bilerek yapılmadı. Yolda gerçek bir sır taşıyan yeni bir uç eklenirse
 *    burası yetmez, o ucun kendi maskesi gerekir.
 */

/* Log satırı sınırı. Uzun sorgu dizeleri (ör. imza taşıyan callback'ler) log'u
   şişiriyor; anahtar adı sayısı zaten hata ayıklamaya yetiyor. */
const URL_LOG_SINIRI = 300;
const ANAHTAR_SINIRI = 40;

/** Sentry'ye asla gitmemesi gereken başlıklar (değerleri maskelenir). */
const HASSAS_BASLIKLAR = new Set([
  'authorization', 'proxy-authorization', 'cookie', 'set-cookie',
  'x-edge-key', 'x-health-token', 'x-api-key', 'x-iyz-signature-v3',
]);

/**
 * `/dogrula?token=abc&x=1` → `/dogrula?token=***&x=***`
 * Mutlak adreste de çalışır (`https://api…/dogrula?token=abc`), Sentry'nin
 * `event.request.url` alanı mutlak geliyor.
 * @param {unknown} rawUrl
 * @returns {string}
 */
export function maskeliUrl(rawUrl) {
  const url = typeof rawUrl === 'string' ? rawUrl : String(rawUrl ?? '');
  const soru = url.indexOf('?');
  if (soru === -1) return url.slice(0, URL_LOG_SINIRI);

  const yol = url.slice(0, soru);
  const sorgu = url.slice(soru + 1);
  if (!sorgu) return yol.slice(0, URL_LOG_SINIRI);

  const parcalar = sorgu.split('&').filter(Boolean).map((parca) => {
    const esit = parca.indexOf('=');
    /* ⚠️ Değersiz parametre (`?debug`) tamamen düşüyor: orada anahtarla değeri
       ayırt etmenin yolu yok, "anahtar" sanılan şey sırrın kendisi olabilir.
       Bu üründe değersiz parametre kullanılmıyor, bedeli sıfıra yakın. */
    if (esit === -1) return '***';
    return `${parca.slice(0, esit).slice(0, ANAHTAR_SINIRI)}=***`;
  });

  return `${yol}?${parcalar.join('&')}`.slice(0, URL_LOG_SINIRI);
}

/**
 * Sentry `beforeSend`: olayın istek bloğundaki sırları temizler.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (ölçüldü, @sentry/node 8.55.2 kaynağında):
 *    - `requestDataIntegration` VARSAYILAN açık ve `include.query_string: true`,
 *      `cookies: true`, `headers: true` (core/integrations/requestdata.js).
 *    - `SentryHttpInstrumentation` gelen her istekte izolasyon kapsamına
 *      `normalizedRequest` yazıyor, `url` alanı SORGU DAHİL mutlak adres
 *      (utils-hoist/requestdata.js: `absoluteUrl`).
 *    Yani `captureException` çağrısında biz `url` göndermesek bile Sentry olayı
 *    tam adresi, çerezleri ve `Authorization` başlığını kendi başına ekliyordu.
 *    `include: { query_string: false }` TEK BAŞINA YETMİYOR, çünkü sorgu
 *    `request.url` içinde de duruyor; o yüzden entegrasyon ayarı değil, olayın
 *    kendisi temizleniyor.
 *
 * ⚠️ HATA DURUMUNDA KAPALI TARAFA DÜŞÜYOR: temizlik patlarsa istek bloğu tamamen
 *    siliniyor. Yarım temizlenmiş bir blok göndermek, hiç bağlam göndermemekten
 *    kötü (sır sızabilir); hatanın kendisi yine Sentry'ye gidiyor.
 * @param {object|null} event
 * @returns {object|null}
 */
export function sentryOlayiniTemizle(event) {
  if (!event || typeof event !== 'object') return event;
  const istek = event.request;
  if (!istek || typeof istek !== 'object') return event;

  try {
    if (istek.url !== undefined) istek.url = maskeliUrl(istek.url);
    if (istek.query_string !== undefined) istek.query_string = '[maskelendi]';
    // Çerez = oturum/refresh token. Hata ayıklamada değeri yok, riski yüksek.
    if (istek.cookies !== undefined) delete istek.cookies;

    const basliklar = istek.headers;
    if (basliklar && typeof basliklar === 'object') {
      for (const ad of Object.keys(basliklar)) {
        if (HASSAS_BASLIKLAR.has(ad.toLowerCase())) basliklar[ad] = '***';
      }
    }
  } catch {
    event.request = undefined;
  }
  return event;
}

/**
 * Sentry `beforeBreadcrumb`: giden HTTP izlerindeki sorguyu maskeler.
 *
 * ⚠️ NEDEN (ölçüldü, node/integrations/http/SentryHttpInstrumentation.js):
 *    iz kaydında `data.url` sorgusuz (`getSanitizedUrlString`) ama `data['http.query']`
 *    HAM sorgu dizesi. Bu üründe sağlayıcı anahtarı sorguda giden çağrılar var
 *    (`services/citation/gemini.js`: `…:generateContent?key=${apiKey}`,
 *    `controllers/healthController.js`: `…/models?key=${key}`), yani bir Gemini
 *    arızasında GEMINI_API_KEY Sentry'ye iz olarak düşebiliyordu.
 * @param {object|null} breadcrumb
 * @returns {object|null}
 */
export function sentryIziniTemizle(breadcrumb) {
  if (!breadcrumb || typeof breadcrumb !== 'object') return breadcrumb;
  const veri = breadcrumb.data;
  if (!veri || typeof veri !== 'object') return breadcrumb;

  try {
    if (typeof veri.url === 'string') veri.url = maskeliUrl(veri.url);
    if (typeof veri['http.query'] === 'string') veri['http.query'] = maskeliUrl(veri['http.query']);
  } catch {
    breadcrumb.data = { temizlenemedi: true };
  }
  return breadcrumb;
}

export default { maskeliUrl, sentryOlayiniTemizle, sentryIziniTemizle };
