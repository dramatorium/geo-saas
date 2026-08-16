/**
 * Citation Engine Adapter — Gemini.
 *
 * Mevcut services/citation/gemini.js içindeki runQuery'yi YENİDEN YAZMADAN sarar
 * (o dosya rapor üretiminde de kullanılıyor — bozulmamalı). Motor arayüzü:
 *   { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 */

import env from '../../../config/env.js';
import { runQuery as geminiRunQuery } from '../gemini.js';

export default {
  id: 'gemini',
  provider: 'google',
  label: 'Gemini',
  // Google Search grounding kaynak (uri/title) döndürür -> `cited` ölçülebilir.
  providesSources: true,
  isAvailable() {
    return Boolean(env.GEMINI_API_KEY);
  },
  async runQuery(query, opts = {}) {
    // Grounding açık (atıf kaynakları için). Mevcut imza: { answer, sources, raw }.
    return geminiRunQuery(query, { ...opts, grounding: true });
  },
};
