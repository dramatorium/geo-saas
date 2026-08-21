/**
 * Citation Engine Adapter — Microsoft Copilot (Bing), SerpApi üzerinden (#15).
 *
 * Copilot, Bing'in AI cevap yüzeyidir; resmi API'si yoktur (AI Overviews gibi).
 * SerpApi `engine=bing` yanıtındaki AI cevap bloğunu okur — `ai_overview` (SerpApi
 * normalize ederse Google ile aynı şekil) VEYA `answer_box`. Markanın cevap
 * metninde geçmesi → mentioned; referans linklerinde domaini → cited (detectBrand).
 * TR'de Copilot kullanımı arttığı için eklendi.
 *
 * ANAHTAR YOKSA isAvailable() false → sessizce atlanır (sahte skor yok).
 * ÜCRETLİ: her sorgu bir SerpApi araması. AI cevap yüzeyi YOKSA boş döner → o koşu
 * "görünür değil" (aiOverview ile aynı dürüst semantik; organik sonuç SAYILMAZ).
 *
 * Çıktı: { answer, sources:[{uri,title}] }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const MAX_RETRIES = 2;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

/**
 * SerpApi bing yanıtından Copilot/AI cevabını sadeleştirir (SAF, test edilebilir).
 * Önce `ai_overview` (Google ile aynı şekil), sonra `answer_box`. Yüzey yoksa hasAnswer:false.
 * Organik sonuçlar KULLANILMAZ (SEO ≠ Copilot atfı).
 */
export function parseBingCopilot(data) {
  const aio = data?.ai_overview;
  if (aio && typeof aio === 'object') {
    const answer = collectSnippets(aio.text_blocks).join(' ').replace(/\s+/g, ' ').trim();
    const sources = (Array.isArray(aio.references) ? aio.references : [])
      .map((r) => ({ uri: String(r?.link || ''), title: String(r?.title || r?.source || '') }))
      .filter((s) => s.uri || s.title);
    if (answer || sources.length) return { hasAnswer: true, answer, sources };
  }
  const box = data?.answer_box;
  if (box && typeof box === 'object') {
    const answer = String(
      box.answer || box.snippet || box.result || (Array.isArray(box.snippets) ? box.snippets.join(' ') : '') || '',
    ).replace(/\s+/g, ' ').trim();
    const sources = [];
    if (box.link) sources.push({ uri: String(box.link), title: String(box.title || '') });
    for (const r of (Array.isArray(box.references) ? box.references : [])) {
      sources.push({ uri: String(r?.link || ''), title: String(r?.title || '') });
    }
    const clean = sources.filter((s) => s.uri || s.title);
    if (answer || clean.length) return { hasAnswer: true, answer, sources: clean };
  }
  return { hasAnswer: false, answer: '', sources: [] };
}

async function serpApiGet(params) {
  const { data } = await axios.get(env.SERPAPI_BASE_URL, { params, timeout: 30_000 });
  return data;
}

export async function requestWithRetry(requestFn, params, sleepFn = sleep) {
  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      return await requestFn(params);
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      const retryable = !status || status === 429 || status >= 500;
      if (retryable && attempt < MAX_RETRIES) {
        await sleepFn(3_000 * 2 ** attempt);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export default {
  id: 'copilot',
  /* ⚠️ SerpApi ortak sağlayıcı; gerekçe `aiOverview.js` içinde. */
  provider: 'serpapi',
  label: 'Microsoft Copilot (Bing)',
  providesSources: true,
  isAvailable() {
    return Boolean(env.SERPAPI_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return {
      saglayici: 'serpapi',
      model: 'bing',
      bolge: { gl: env.SERPAPI_GL || null },
    };
  },
  async runQuery(query, opts = {}) {
    const requestFn = opts.requestFn || serpApiGet;
    const sleepFn = opts.sleepFn || sleep;
    const data = await requestWithRetry(
      requestFn,
      { engine: 'bing', q: query, cc: env.SERPAPI_GL, api_key: env.SERPAPI_KEY },
      sleepFn,
    );
    const parsed = parseBingCopilot(data);
    return { answer: parsed.answer, sources: parsed.sources };
  },
};
