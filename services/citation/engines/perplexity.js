/**
 * Citation Engine Adapter — Perplexity (sonar).
 *
 * OpenAI-uyumlu chat completions API'si (api.perplexity.ai). Cevap + yerel
 * citations/search_results döndürür. ANAHTAR YOKSA isAvailable() false -> atlanır.
 *
 * Arayüz: { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 * Çıktı:  { answer, sources:[{uri,title}], raw }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const API_URL = 'https://api.perplexity.ai/chat/completions';
const MAX_RETRIES = 2;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Perplexity yanıtından kaynakları toplar (search_results | citations). */
function extractSources(data) {
  const results = Array.isArray(data?.search_results) ? data.search_results : [];
  if (results.length) {
    return results
      .map((r) => ({ uri: r.url || '', title: r.title || '' }))
      .filter((s) => s.uri || s.title);
  }
  // Eski biçim: düz URL dizisi.
  const citations = Array.isArray(data?.citations) ? data.citations : [];
  return citations.map((u) => ({ uri: String(u || ''), title: '' })).filter((s) => s.uri);
}

export default {
  id: 'perplexity',
  provider: 'perplexity',
  label: 'Perplexity',
  providesSources: true, // sonar her zaman citations döndürür
  isAvailable() {
    return Boolean(env.PERPLEXITY_API_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return { saglayici: 'perplexity', model: env.PERPLEXITY_MODEL || null };
  },
  async runQuery(query, opts = {}) {
    const model = env.PERPLEXITY_MODEL;
    const locale = opts.locale || 'tr';
    const body = {
      model,
      messages: [
        {
          role: 'system',
          content: locale === 'tr' ? 'Türkçe ve kaynak göstererek yanıtla.' : 'Answer and cite sources.',
        },
        { role: 'user', content: query },
      ],
    };

    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const { data } = await axios.post(API_URL, body, {
          timeout: 30_000,
          headers: {
            Authorization: `Bearer ${env.PERPLEXITY_API_KEY}`,
            'Content-Type': 'application/json',
          },
        });
        const answer = String(data?.choices?.[0]?.message?.content || '')
          .replace(/\s+/g, ' ')
          .trim();
        return { answer, sources: extractSources(data), raw: data };
      } catch (err) {
        lastErr = err;
        const status = err.response?.status;
        if ((status === 429 || status >= 500) && attempt < MAX_RETRIES) {
          await sleep(3_000 * 2 ** attempt);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  },
};
