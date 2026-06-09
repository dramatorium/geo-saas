/**
 * Citation Engine Adapter — Google AI Overviews (SGE), SerpApi üzerinden.
 *
 * Google AI Overviews, Türk kullanıcının sonucu asıl gördüğü GEO yüzeyidir ama
 * resmi API'si yoktur. SerpApi `engine=google` yanıtındaki `ai_overview`
 * alanını okur; yalnız `page_token` döndüyse `engine=google_ai_overview` ile
 * genişletir. Markanın AI Overview metninde geçmesi -> mentioned; referans
 * linklerinde domaini geçmesi -> cited (detectBrand bunu değerlendirir).
 *
 * ANAHTAR YOKSA isAvailable() false -> sessizce atlanır (sahte skor yok).
 * ÜCRETLİ: her sorgu bir SerpApi araması harcar. Tekrar eden aynı sorgular kısa
 * süreli memo ile tek çağrıya indirilir (runsPerQuery / tenant+rakip tasarrufu).
 *
 * Çıktı: { answer, sources:[{uri,title}] }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const MAX_RETRIES = 2;
// AI Overview bir sorgu için saniyeler/dakikalar boyunca stabildir; bu pencere
// haftalık taramanın ÇOK altında (bayatlamaz) ama tek tarama koşusundaki tekrar
// eden sorguları (runsPerQuery, tenant+rakip aynı kategori) dedupe eder.
const MEMO_TTL_MS = 10 * 60 * 1000;
const MEMO = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readMemo(key) {
  const entry = MEMO.get(key);
  if (entry && Date.now() - entry.at < MEMO_TTL_MS) return entry.value;
  if (entry) MEMO.delete(key);
  return null;
}

/** text_blocks'tan tüm snippet'leri (iç içe list/text_blocks dahil) toplar. */
function collectSnippets(blocks, out = []) {
  if (!Array.isArray(blocks)) return out;
  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    if (typeof b.snippet === 'string' && b.snippet.trim()) out.push(b.snippet.trim());
    if (Array.isArray(b.list)) collectSnippets(b.list, out);
    if (Array.isArray(b.text_blocks)) collectSnippets(b.text_blocks, out);
  }
  return out;
}

/** SerpApi yanıtından AI Overview'i sadeleştirir (saf, test edilebilir). */
export function parseAiOverview(data) {
  const aio = data?.ai_overview;
  if (!aio || typeof aio !== 'object') {
    return { hasOverview: false, pageToken: null, answer: '', sources: [] };
  }
  const answer = collectSnippets(aio.text_blocks).join(' ').replace(/\s+/g, ' ').trim();
  const refs = Array.isArray(aio.references) ? aio.references : [];
  const sources = refs
    .map((r) => ({ uri: String(r?.link || ''), title: String(r?.title || r?.source || '') }))
    .filter((s) => s.uri || s.title);
  return { hasOverview: true, pageToken: aio.page_token || null, answer, sources };
}

async function serpApiGet(params) {
  const { data } = await axios.get(env.SERPAPI_BASE_URL, {
    params,
    timeout: 30_000,
  });
  return data;
}

export default {
  id: 'ai_overview',
  label: 'Google AI Overviews',
  providesSources: true,
  isAvailable() {
    return Boolean(env.SERPAPI_KEY);
  },
  async runQuery(query, _opts = {}) {
    const cached = readMemo(query);
    if (cached) return cached;

    const common = {
      api_key: env.SERPAPI_KEY,
      google_domain: env.SERPAPI_GOOGLE_DOMAIN,
      gl: env.SERPAPI_GL,
      hl: env.SERPAPI_HL,
    };

    // 1) Normal arama — ai_overview inline veya yalnız page_token gelebilir.
    let parsed;
    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const data = await serpApiGet({ engine: 'google', q: query, ...common });
        parsed = parseAiOverview(data);
        break;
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
    if (!parsed) throw lastErr;

    // 2) Sadece page_token döndüyse (metin yok) genişletilmiş overview'i çek.
    if (!parsed.answer && parsed.pageToken) {
      try {
        const data = await serpApiGet({ engine: 'google_ai_overview', page_token: parsed.pageToken, ...common });
        parsed = parseAiOverview(data);
      } catch {
        // Genişletme başarısız: eldeki (boş) ile devam — bu sorguda görünmez sayılır.
      }
    }

    const result = { answer: parsed.answer, sources: parsed.sources };
    MEMO.set(query, { at: Date.now(), value: result });
    return result;
  },
};
