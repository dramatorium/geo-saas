/**
 * Citation Engine Adapter — Anthropic (Claude).
 *
 * Messages API + `web_search` server tool ile sorguyu çalıştırır; cevabı ve
 * (web aramasından gelen) atıf kaynaklarını döndürür. ANAHTAR YOKSA isAvailable()
 * false -> motor atlanır (sahte skor yok). Ölçüm ucuz olsun diye varsayılan model
 * Haiku (claude-haiku-4-5-20251001); thinking/effort KULLANILMAZ (Haiku'da effort
 * hata verir + ölçüm için gereksiz).
 *
 * Arayüz: { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 * Çıktı:  { answer, sources:[{uri,title}], raw }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
// Haiku 4.5 dinamik-filtreli web_search_20260209'u DESTEKLEMEZ; GA sürüm
// (beta header gerektirmez) kullanılır.
const WEB_SEARCH_TOOL = { type: 'web_search_20250305', name: 'web_search' };
const MAX_TOKENS = 1024; // kısa faktüel cevap yeter (ucuz ölçüm)

/** Anthropic Messages API istek gövdesini kurar (saf — testlenebilir). */
export function buildMessagesBody(query, opts = {}) {
  const locale = opts.locale || 'tr';
  return {
    model: env.ANTHROPIC_MODEL,
    max_tokens: MAX_TOKENS,
    system:
      locale === 'tr'
        ? 'Türkçe yanıtla. Soruyu güncel web bilgisiyle yanıtla ve kaynak göster.'
        : 'Answer with current web information and cite sources.',
    messages: [{ role: 'user', content: String(query || '') }],
    tools: [WEB_SEARCH_TOOL],
  };
}

/**
 * Yanıt content bloklarından {uri,title} kaynaklarını toplar (saf — testlenebilir).
 * İki kaynaktan: web_search_tool_result referansları + metin bloğu citation'ları.
 * uri'ye göre tekilleştirir.
 */
export function extractSources(content) {
  const blocks = Array.isArray(content) ? content : [];
  const out = [];
  const seen = new Set();
  const push = (uri, title) => {
    const u = String(uri || '').trim();
    if (!u || seen.has(u)) return;
    seen.add(u);
    out.push({ uri: u, title: String(title || '').trim() });
  };
  for (const block of blocks) {
    if (block?.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const result of block.content) {
        if (result?.type === 'web_search_result') push(result.url, result.title);
      }
    }
    if (block?.type === 'text' && Array.isArray(block.citations)) {
      for (const citation of block.citations) push(citation?.url, citation?.title);
    }
  }
  return out;
}

/** content bloklarındaki tüm metni birleştirir. */
function extractAnswer(content) {
  const blocks = Array.isArray(content) ? content : [];
  return blocks
    .filter((b) => b?.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default {
  id: 'claude',
  provider: 'anthropic',
  label: 'Claude',
  providesSources: true, // web_search atıf/kaynak döndürür -> `cited` ölçülebilir
  isAvailable() {
    return Boolean(env.ANTHROPIC_API_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return { saglayici: 'anthropic', model: env.ANTHROPIC_MODEL || null };
  },
  async runQuery(query, opts = {}) {
    const body = buildMessagesBody(query, opts);

    /* TEKRAR BURADA YOK, BILEREK (2026-09-06). Bu govdede 429/5xx icin kendi
       tekrar dongusu vardi ve `motorTara`nin `withRetry(retries: 2)` sarmaliyla
       CARPILIYORDU: olculdu, tek sorgu icin 9 API cagrisi / 27 saniye, butce
       3'tu. Zarari yavaslik degil; hiz siniri olayinin ortasinda saglayiciya uc
       kat fazla vurmak siniri uzatiyor.
       UYARI: dayaniklilik kaybedilmedi, genisledi: `withRetry` ayni 429/5xx
       ayrimini yapiyor, ETIMEDOUT/ECONNRESET gibi ag hatalarini da kapsiyor ve
       `Retry-After` basligini okuyor. */
    const { data } = await axios.post(API_URL, body, {
      timeout: 30_000,
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
    });
    return { answer: extractAnswer(data?.content), sources: extractSources(data?.content), raw: data };
  },
};
