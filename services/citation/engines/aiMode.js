/**
 * Citation Engine Adapter — Google AI Mode, SerpApi üzerinden.
 *
 * AI Mode, Google'ın AI Overviews'tan AYRI konuşma yüzeyidir (üretken, çok-turlu).
 * SerpApi `engine=google_ai_mode` yanıtındaki `text_blocks` (cevap metni) +
 * `references` (kaynak linkleri) okunur. Marka metinde geçerse -> mentioned;
 * referans domaini geçerse -> cited (detectBrand değerlendirir).
 *
 * ANAHTAR YOKSA isAvailable() false -> sessizce atlanır (sahte skor yok).
 * ÜCRETLİ: her sorgu bir SerpApi araması harcar (AI Overviews ile aynı kota).
 *
 * Çıktı: { answer, sources:[{uri,title}] }
 */

import axios from 'axios';
import env from '../../../config/env.js';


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

/** SerpApi google_ai_mode yanıtını sadeleştirir (saf, test edilebilir). */
export function parseAiMode(data) {
  // AI Mode alanları üst seviyede; bazı yanıtlarda ai_mode/ai_overview sarmalı olabilir.
  const root = data?.ai_mode || data?.ai_overview || data || {};
  const blocks = Array.isArray(root.text_blocks) ? root.text_blocks
    : (Array.isArray(data?.text_blocks) ? data.text_blocks : []);
  const answer = collectSnippets(blocks).join(' ').replace(/\s+/g, ' ').trim();
  const refsRaw = Array.isArray(root.references) ? root.references
    : (Array.isArray(data?.references) ? data.references : []);
  const sources = refsRaw
    .map((r) => ({ uri: String(r?.link || ''), title: String(r?.title || r?.source || '') }))
    .filter((s) => s.uri || s.title);
  return { answer, sources };
}

async function serpApiGet(params) {
  const { data } = await axios.get(env.SERPAPI_BASE_URL, { params, timeout: 30_000 });
  return data;
}

/* TEKRAR BURADA YOK, BILEREK (2026-09-06). Bu yardimci 429/5xx icin kendi
   tekrar dongusunu kosuyordu, ama motoru cagiran `motorTara` sonucu zaten
   `withRetry(retries: 2)` ile SARIYOR ve iki katman CARPILIYORDU. Gercek kod
   yolunda olculdu: tek sorgu icin 9 API cagrisi / 27 saniye, butce 3'tu.
   UYARI: BU UC MOTOR (ai_overview, ai_mode, copilot) AYNI SerpApi HESABINI
   paylasiyor, yani carpim burada uc katina cikiyordu: tek taramada tek
   saglayiciya 27 cagri. `saglayiciFreni.js` basindaki "yangina benzin"
   uyarisinin tarif ettigi durum tam olarak buydu.
   UYARI: dayaniklilik kaybedilmedi; `withRetry` ayni ayrimi yapiyor, ustelik
   ag hatalarini da kapsiyor ve `Retry-After` basligini okuyor. */
async function requestWithRetry(requestFn, params) {
  return requestFn(params);
}

export default {
  id: 'ai_mode',
  /* ⚠️ SerpApi ortak sağlayıcı; gerekçe `aiOverview.js` içinde. */
  provider: 'serpapi',
  label: 'Google AI Mode',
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
      model: 'google_ai_mode',
      bolge: { gl: env.SERPAPI_GL || null, hl: env.SERPAPI_HL || null, domain: env.SERPAPI_GOOGLE_DOMAIN || null },
    };
  },
  async runQuery(query, opts = {}) {
    const requestFn = opts.requestFn || serpApiGet;
    const data = await requestWithRetry(
      requestFn,
      {
        engine: 'google_ai_mode',
        q: query,
        api_key: env.SERPAPI_KEY,
        google_domain: env.SERPAPI_GOOGLE_DOMAIN,
        gl: env.SERPAPI_GL,
        hl: env.SERPAPI_HL,
      },
    );
    return parseAiMode(data);
  },
};
