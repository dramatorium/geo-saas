/**
 * Citation Engine — Gemini Provider (v0 prototype)
 *
 * Tek bir AI motoru (Google Gemini) için sağlayıcı arayüzü. Sorguyu Google
 * Search "grounding" ile çalıştırır; cevabı ve atıf yapılan kaynakları döndürür.
 * Diğer motorlar (Perplexity, OpenAI, …) ileride aynı `runQuery` imzasıyla
 * eklenecek — orkestrasyon kodu motordan bağımsız kalır.
 *
 *   runQuery(query, { locale }) -> { answer:string, sources:Array<{uri,title}>, raw }
 *
 * Ücretsiz katman: Gemini 2.5 Flash + grounding, günlük ücretsiz kota içinde.
 * Dakika-başı limit (429) ve geçici 5xx hataları için otomatik geri-çekilmeli
 * (exponential backoff) yeniden deneme yapar; Retry-After başlığı varsa ona uyar.
 *
 * Not: grounding kaynaklarının `uri` alanı çoğu zaman bir Google yönlendirme
 * bağlantısıdır; gerçek alan adı genelde `title` alanında gelir. Bu yüzden
 * tespit aşamasında her ikisine de bakıyoruz (bkz. detect.js).
 */

import axios from 'axios';
import env from '../../config/env.js';
import { normalizeInline, normalizeMultiline } from '../llm/text.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
/* ⚠️ DIŞA AÇIK: motor adaptörü ölçüm künyesinde bu değeri bildiriyor.
   Adaptör env'i ikinci kez okusaydı iki kaynak ayrışabilirdi. */
export const MODEL = env.GEMINI_MODEL;
const MAX_RETRIES = 3;

/** Belirtilen ms kadar bekler. */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Bir sorguyu Gemini'ye (Google Search grounding açık) sorar.
 * 429 (dakika-limiti) durumunda geri çekilerek yeniden dener.
 * @param {string} query  Türkçe arama sorgusu.
 * @param {{ locale?: string }} [opts]
 * @returns {Promise<{ answer:string, sources:Array<{uri:string,title:string}>, raw:object }>}
 */
export async function runQuery(query, opts = {}) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY .env içinde tanımlı değil. aistudio.google.com → Get API key.');
  }

  const url = `${API_BASE}/${MODEL}:generateContent?key=${apiKey}`;
  // grounding varsayılan açık; özet/üretim için { grounding:false } ile kapatılabilir.
  const grounding = opts.grounding !== false;
  const body = {
    contents: [{ role: 'user', parts: [{ text: query }] }],
    ...(grounding ? { tools: [{ google_search: {} }] } : {}),
  };

  // Çağrı başına yeniden deneme sayısı (generate() fallback'i için opts.maxRetries=0
  // -> ilk 429'da hemen fırlat, OpenAI'a düş; 35sn backoff bekleme).
  const maxRetries = Number.isInteger(opts.maxRetries) ? opts.maxRetries : MAX_RETRIES;

  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const { data } = await axios.post(url, body, {
        timeout: 30_000,
        headers: { 'Content-Type': 'application/json' },
      });

      const candidate = data?.candidates?.[0];

      // opts.multiline=true (örn. llms.txt) -> newline'ları koru; değilse tek satır.
      const joined = (candidate?.content?.parts || [])
        .map((p) => p.text || '')
        .join(opts.multiline ? '\n' : ' ');
      const answer = opts.multiline ? normalizeMultiline(joined) : normalizeInline(joined);

      const chunks = candidate?.groundingMetadata?.groundingChunks || [];
      const sources = chunks
        .map((c) => c.web)
        .filter(Boolean)
        .map((w) => ({ uri: w.uri || '', title: w.title || '' }));

      return { answer, sources, raw: data };
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      // 429 = dakika limiti; 5xx = geçici sağlayıcı hatası. Geri çekilerek tekrar dene.
      if ((status === 429 || status >= 500) && attempt < maxRetries) {
        const retryAfter = Number(err.response?.headers?.['retry-after']);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 5_000 * 2 ** attempt; // 5s, 10s, 20s
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

export default { runQuery };
