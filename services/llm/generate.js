/**
 * Üretken LLM çağrısı — çok sağlayıcılı dayanıklılık.
 *
 * Önce Gemini (`runQuery`). Gemini kota/429/5xx ile başarısız olursa ve
 * OPENAI_API_KEY varsa OpenAI'a düşer. Böylece üretken görevler (FAQ,
 * sınıflandırma, llms.txt, rapor, rakip keşfi) Gemini dolduğunda da çalışır.
 *
 * NOT: Bu, atıf ÖLÇÜMÜ (citation engines) için DEĞİLDİR — orada her motor saf
 * kalmalı (byEngine kırılımı doğru olsun). Burası yalnız üretken çağrılar içindir.
 *
 * Dönüş: { answer, sources, raw, provider }  (runQuery ile uyumlu + provider).
 */

import axios from 'axios';
import env from '../../config/env.js';
import logger from '../logger.js';
import { runQuery as geminiRunQuery } from '../citation/gemini.js';
import openaiEngine from '../citation/engines/openai.js';
import { normalizeInline, normalizeMultiline } from './text.js';

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';

/** Gemini hatası OpenAI'a düşmeyi hak ediyor mu? (kota/429/5xx/timeout) */
function shouldFallback(err) {
  const status = err?.response?.status;
  return status === 429 || (typeof status === 'number' && status >= 500) || err?.code === 'ETIMEDOUT';
}

/** Arama gerektirmeyen, ucuz OpenAI metin üretimi (grounding:false fallback). */
async function openaiPlain(prompt, opts = {}) {
  const locale = opts.locale || 'tr';
  const { data } = await axios.post(
    OPENAI_CHAT_URL,
    {
      model: env.OPENAI_GEN_MODEL,
      messages: [
        { role: 'system', content: locale === 'tr' ? 'Türkçe ve öz yanıtla.' : 'Answer concisely.' },
        { role: 'user', content: prompt },
      ],
    },
    {
      timeout: 30_000,
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    }
  );
  // multiline (örn. llms.txt) -> newline koru; değilse tek satır.
  const content = data?.choices?.[0]?.message?.content || '';
  const answer = opts.multiline ? normalizeMultiline(content) : normalizeInline(content);
  return { answer, sources: [], raw: data, provider: 'openai' };
}

/**
 * Üretken LLM çağrısı (Gemini -> OpenAI fallback).
 * @param {string} prompt
 * @param {{ locale?: string, grounding?: boolean }} [opts]
 * @returns {Promise<{ answer:string, sources:Array, raw:object, provider:string }>}
 */
export async function generate(prompt, opts = {}) {
  // OpenAI fallback varsa Gemini'yi fail-fast yap (35sn backoff bekleme).
  const geminiOpts = env.OPENAI_API_KEY ? { ...opts, maxRetries: 0 } : opts;
  try {
    const r = await geminiRunQuery(prompt, geminiOpts);
    return { ...r, provider: 'gemini' };
  } catch (err) {
    if (!shouldFallback(err) || !env.OPENAI_API_KEY) throw err;
    logger.warn('[llm] Gemini başarısız -> OpenAI fallback', {
      status: err?.response?.status,
      grounding: !!opts.grounding,
    });
    // grounding gerekiyorsa (kaynaklı) arama-motoru adaptörünü kullan; değilse ucuz plain.
    if (opts.grounding) {
      const r = await openaiEngine.runQuery(prompt, opts);
      return { ...r, provider: 'openai' };
    }
    return openaiPlain(prompt, opts);
  }
}

/**
 * Üretken çağrı — fallback DEĞİL: mevcut TÜM sağlayıcıları (Gemini + OpenAI)
 * PARALEL çalıştırır ve başarılı sonuçların HEPSİNİ döndürür. Çağıran taraf
 * sonuçları birleştirir (örn. sorgu üretiminde çeşitlilik için iki modelin
 * çıktısı havuzlanır). Bir sağlayıcı hata verir/anahtarı yoksa sessizce atlanır.
 *
 * NOT: generate() gibi bu da atıf ÖLÇÜMÜ için DEĞİL — yalnız üretken çağrılar.
 * @returns {Promise<Array<{ answer:string, sources:Array, raw:object, provider:string }>>}
 */
export async function generateAll(prompt, opts = {}) {
  const tasks = [];
  if (env.GEMINI_API_KEY) {
    tasks.push(
      geminiRunQuery(prompt, { ...opts, maxRetries: 0 }).then((r) => ({ ...r, provider: 'gemini' }))
    );
  }
  if (env.OPENAI_API_KEY) {
    tasks.push(
      opts.grounding
        ? openaiEngine.runQuery(prompt, opts).then((r) => ({ ...r, provider: 'openai' }))
        : openaiPlain(prompt, opts)
    );
  }
  const settled = await Promise.allSettled(tasks);
  const results = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value?.answer) results.push(s.value);
    else if (s.status === 'rejected') {
      logger.warn('[llm] generateAll: bir sağlayıcı atlandı', { error: s.reason?.message });
    }
  }
  return results;
}

export default { generate, generateAll };
