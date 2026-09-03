/**
 * Citation Engine Adapter — OpenAI (ChatGPT).
 *
 * Web-arama destekli model (varsayılan `OPENAI_MODEL`, bkz. config/env.js) ile sorguyu
 * çalıştırır; cevabı ve (varsa) url_citation annotation'larını kaynak olarak
 * döndürür. ANAHTAR YOKSA isAvailable() false -> motor atlanır (sahte skor yok).
 *
 * Arayüz: { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 * Çıktı:  { answer, sources:[{uri,title}], raw }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const API_URL = 'https://api.openai.com/v1/chat/completions';
const MAX_RETRIES = 2;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** OpenAI annotation listesinden {uri,title} kaynaklarını çıkarır. */
function extractSources(message) {
  const annotations = message?.annotations || [];
  return annotations
    .filter((a) => a?.type === 'url_citation' && a.url_citation)
    .map((a) => ({ uri: a.url_citation.url || '', title: a.url_citation.title || '' }))
    .filter((s) => s.uri || s.title);
}

export default {
  id: 'openai',
  provider: 'openai',
  label: 'ChatGPT',
  providesSources: true, // arama modeli url_citation döndürür
  isAvailable() {
    return Boolean(env.OPENAI_API_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return { saglayici: 'openai', model: env.OPENAI_MODEL || null };
  },
  async runQuery(query, opts = {}) {
    const model = env.OPENAI_MODEL;
    const locale = opts.locale || 'tr';
    const body = {
      model,
      messages: [
        {
          role: 'system',
          content:
            locale === 'tr'
              ? 'Türkçe yanıtla. Soruyu güncel web bilgisiyle yanıtla ve kaynak göster.'
              : 'Answer with current web information and cite sources.',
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
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
            'Content-Type': 'application/json',
          },
        });
        const message = data?.choices?.[0]?.message || {};
        const answer = String(message.content || '').replace(/\s+/g, ' ').trim();
        return { answer, sources: extractSources(message), raw: data };
      } catch (err) {
        lastErr = err;
        const status = err.response?.status;
        const code = err.response?.data?.error?.code;
        // insufficient_quota kalıcıdır (bakiye yok) -> tekrar deneme, hemen fırlat.
        const retriable = (status === 429 || status >= 500) && code !== 'insufficient_quota';
        if (retriable && attempt < MAX_RETRIES) {
          await sleep(3_000 * 2 ** attempt); // 3s, 6s
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  },
};
