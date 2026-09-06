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
 * ÜCRETLİ: her sorgu bir SerpApi araması harcar. runsPerQuery tekrarları gerçek,
 * bağımsız gözlemler olmalıdır; sonuçlar motor içinde memoize edilmez.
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
export async function requestWithRetry(requestFn, params) {
  return requestFn(params);
}

export default {
  id: 'ai_overview',
  /* ⚠️ SerpApi ÜÇ motorda ORTAK (ai_overview, ai_mode, copilot). Tarama
     sağlayıcı bazında paralelleştiği için bu etiket üçünü aynı şeride
     koyuyor: tek ve ücretli sağlayıcıya üç kat eşzamanlı yük binmesin. */
  provider: 'serpapi',
  label: 'Google AI Overviews',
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
      model: 'google_ai_overview',
      bolge: { gl: env.SERPAPI_GL || null, hl: env.SERPAPI_HL || null, domain: env.SERPAPI_GOOGLE_DOMAIN || null },
    };
  },
  async runQuery(query, opts = {}) {
    const requestFn = opts.requestFn || serpApiGet;
    const common = {
      api_key: env.SERPAPI_KEY,
      google_domain: env.SERPAPI_GOOGLE_DOMAIN,
      gl: env.SERPAPI_GL,
      hl: env.SERPAPI_HL,
    };

    // 1) Normal arama — ai_overview inline veya yalnız page_token gelebilir.
    const initial = await requestWithRetry(
      requestFn,
      { engine: 'google', q: query, ...common },
    );
    let parsed = parseAiOverview(initial);

    // 2) Sadece page_token döndüyse (metin yok) genişletilmiş overview'i çek.
    if (!parsed.answer && parsed.pageToken) {
      const expanded = await requestWithRetry(
        requestFn,
        { engine: 'google_ai_overview', page_token: parsed.pageToken, ...common },
      );
      parsed = parseAiOverview(expanded);
      if (!parsed.hasOverview || (!parsed.answer && !parsed.sources.length)) {
        throw new Error('SerpApi AI Overview genişletme yanıtı eksik');
      }
    }

    return { answer: parsed.answer, sources: parsed.sources };
  },
};
