/**
 * "Bu HTML boş bir JS-shell mi?" (saf, cheerio). Statik fetch'te içeriği
 * görünmeyen SPA'ları (React/Vue/Next/Nuxt/Angular) saptar → render'a değer.
 *
 * KONSERVATİF: yalnız NET shell'leri işaretle (normal/içerikli sayfayı pahalı
 * render'a yollama). Yanlış-pozitif maliyet (gereksiz render) > yanlış-negatif.
 */

import * as cheerio from 'cheerio';

const MOUNT_SELECTORS = '#root, #app, #__next, #__nuxt, [data-reactroot], [data-server-rendered], [ng-app], [ng-version]';

export function looksLikeJsShell(html) {
  if (typeof html !== 'string' || !html.trim()) return false;

  let $;
  try {
    $ = cheerio.load(html);
  } catch {
    return false;
  }
  const $body = $('body');
  if (!$body.length) return false;

  const visible = $body.clone();
  visible.find('script, style, noscript, template').remove();
  const textLen = visible.text().replace(/\s+/g, ' ').trim().length;

  const scriptCount = $('script').length;
  if (scriptCount === 0) return false;       // JS yoksa shell değil
  if (textLen >= 600) return false;          // zaten yeterli içerik var

  const $mount = $(MOUNT_SELECTORS);
  const mountEmpty = $mount.length > 0 && $mount.text().replace(/\s+/g, '').length < 40;

  if (mountEmpty) return true;               // klasik boş SPA mount
  if (textLen < 200) return true;            // metin neredeyse yok + script var
  return false;
}

export default { looksLikeJsShell };
