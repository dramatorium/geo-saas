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

/** URL'i render servisine gönderir → render edilmiş HTML (veya null). FIRLATMAZ. */
export async function renderUrl(url) {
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
    const html = typeof data?.html === 'string' ? data.html : null;
    return html && html.length ? html : null;
  } catch (err) {
    logger.warn('[render] servis çağrısı başarısız', { url, error: err.message });
    return null;
  }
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

export default { isRenderEnabled, renderUrl, htmlWithRenderFallback };
