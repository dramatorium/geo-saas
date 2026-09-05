/**
 * Headless render servisi istemcisi (Faz 2). RENDER_SERVICE_URL boşsa KAPALI →
 * çağıranlar statik HTML ile devam eder (bugünkü davranış, sıfır risk).
 *
 * htmlWithRenderFallback: statik HTML JS-shell ise render servisine düşer; render
 * kapalı/başarısız ise statik HTML'i döndürür (graceful).
 */

import axios from 'axios';
import env from '../../config/env.js';
import logger from '../logger.js';
import { looksLikeJsShell } from './jsShell.js';

export function isRenderEnabled() {
  return Boolean(env.RENDER_SERVICE_URL);
}

/**
 * Render servisi yanıtını çözer. SAF: ağ yok, env yok.
 *
 * ⚠️⚠️ AYRI VE DIŞA AÇIK, ÇÜNKÜ ENV DONMUŞ HÂLDE OKUNUYOR. `config/env.js`
 *    yüklenirken bir kez okunup donuyor; testte `RENDER_SERVICE_URL`
 *    ayarlanamıyor, yani `renderUrlAyrintili`nin mutlu yolu birim testten
 *    geçirilemiyor. Çözümleme mantığını burada tutmak, o mantığın
 *    ölçülebilmesini sağlıyor; aksi hâlde alan taşıma kuralları
 *    ölçülmemiş kalırdı.
 *
 * @param {any} data Servis gövdesi.
 * @returns {{html:string, status:number|null, finalUrl:string|null,
 *            jsHatalari:string[]|undefined, jsHataSayisi:number|undefined}|null}
 */
export function renderYanitiCoz(data) {
  const html = typeof data?.html === 'string' ? data.html : null;
  if (!html || !html.length) return null;
  return {
    html,
    status: Number.isFinite(data?.status) ? data.status : null,
    finalUrl: typeof data?.finalUrl === 'string' ? data.finalUrl : null,
    /* ⚠️⚠️ ALAN YOKSA `undefined` KALIYOR, BOŞ DİZİYE ÇEVRİLMİYOR. Eski bir
       render servisi sürümü bu alanları hiç göndermiyor ve `[]`e çevirmek
       "toplandı, hata yoktu" demek olurdu. Tüketici (`sayfaSagligi.js`) bu
       ayrımı okuyup boyutu `OLCULEMEDI` işaretliyor; ayrım kaybolursa
       ölçülmemiş bir sayfa temiz sayfa gibi görünür. */
    jsHatalari: Array.isArray(data?.jsHatalari) ? data.jsHatalari.map((h) => String(h)) : undefined,
    jsHataSayisi: Number.isFinite(data?.jsHataSayisi) ? data.jsHataSayisi : undefined,
  };
}

/**
 * URL'i render servisine gönderir ve yanıtın TAMAMINI verir. FIRLATMAZ.
 *
 * ⚠️⚠️ `jsHatalari` KADEME 2 DOĞRULAMASININ TEK KAYNAĞI. Betik yürütmesine
 *    dokunan bir kod değişikliğinden (`defer`, öğe taşıma) sonra "etiket
 *    yerinde" cevabı yetmiyor: etiketi yerinde duran bir sayfa konsolda hata
 *    basıp çalışmıyor olabilir. `services/coding/sayfaSagligi.js` bu alanı
 *    okuyor ve alan gelmezse o boyutu `OLCULEMEDI` işaretliyor.
 *
 * ⚠️⚠️ ALANIN YOKLUĞU İLE BOŞ DİZİ AYRI ŞEYLER ve burada bilerek korunuyor:
 *    `[]` "toplandı, hata yoktu" demek; `undefined` "hiç toplanmadı" demek.
 *    Yokluğu boş diziye çevirmek, ölçemediğimiz bir sayfayı temiz sayfa gibi
 *    göstermek olurdu ve bu depoda tekrar tekrar düzeltilen hata sınıfının
 *    tam kendisi (`null` ≠ `0`, "ölçemedik" ≠ "sonuç yok").
 *
 * @returns {Promise<{html:string, status:number|null, finalUrl:string|null,
 *                    jsHatalari:string[]|undefined, jsHataSayisi:number|undefined}|null>}
 */
export async function renderUrlAyrintili(url) {
  if (!isRenderEnabled()) return null;
  const base = String(env.RENDER_SERVICE_URL).replace(/\/+$/, '');
  try {
    const { data } = await axios.post(
      `${base}/render`,
      { url },
      {
        timeout: env.RENDER_TIMEOUT_MS,
        maxBodyLength: 64 * 1024,
        maxContentLength: env.RENDER_MAX_RESPONSE_BYTES,
        headers: { 'Content-Type': 'application/json' },
      },
    );
    return renderYanitiCoz(data);
  } catch (err) {
    logger.warn('[render] servis çağrısı başarısız', { url, error: err.message });
    return null;
  }
}

/**
 * URL'i render servisine gönderir → render edilmiş HTML (veya null). FIRLATMAZ.
 *
 * ⚠️ İKİNCİ BİR İSTEMCİ DEĞİL: `renderUrlAyrintili`ye devrediyor. Çağıranların
 *    çoğu yalnız HTML istiyor ve hepsini yeni şekle taşımak, bu fonksiyonun
 *    sözleşmesini bozardı.
 */
export async function renderUrl(url) {
  const sonuc = await renderUrlAyrintili(url);
  return sonuc ? sonuc.html : null;
}

/**
 * Statik HTML JS-shell ise render'a düş, değilse/başarısızsa statik döndür.
 * @param {string} url
 * @param {string} staticHtml  safeGet'ten gelen statik HTML
 * @param {{enabled?:boolean, renderFn?:(url:string)=>Promise<string|null>}} [opts] test enjeksiyonu
 * @returns {Promise<string>}
 */
export async function htmlWithRenderFallback(url, staticHtml, opts = {}) {
  const enabled = opts.enabled ?? isRenderEnabled();
  if (!enabled) return staticHtml;
  if (!looksLikeJsShell(staticHtml)) return staticHtml;

  const renderFn = opts.renderFn || renderUrl;
  const rendered = await renderFn(url);
  if (rendered) {
    logger.info('[render] JS-shell render edildi', {
      url,
      staticLen: staticHtml ? staticHtml.length : 0,
      renderedLen: rendered.length,
    });
    return rendered;
  }
  return staticHtml;
}

export default { isRenderEnabled, renderUrl, renderUrlAyrintili, renderYanitiCoz, htmlWithRenderFallback };
