/**
 * Citation Engine Adapter — Gemini.
 *
 * Mevcut services/citation/gemini.js içindeki runQuery'yi YENİDEN YAZMADAN sarar
 * (o dosya rapor üretiminde de kullanılıyor — bozulmamalı). Motor arayüzü:
 *   { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 */

import env from '../../../config/env.js';
import { runQuery as geminiRunQuery, MODEL as GEMINI_MODEL } from '../gemini.js';

export default {
  id: 'gemini',
  provider: 'google',
  label: 'Gemini',
  // Google Search grounding kaynak (uri/title) döndürür -> `cited` ölçülebilir.
  providesSources: true,
  isAvailable() {
    return Boolean(env.GEMINI_API_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return { saglayici: 'google', model: GEMINI_MODEL || null };
  },
  /* ⚠️⚠️ `maxRetries: 0` ZORUNLU, İSTEĞE BAĞLI DEĞİL (2026-09-06 ölçümü).
     `services/citation/gemini.js` KENDİ içinde 429/5xx için 3 kez daha deniyor
     (5s, 10s, 20s bekleyerek). Bu motoru çağıran `motorTara` ise sonucu
     `withRetry(retries: 2)` ile SARIYOR ve iki katman ÇARPILIYORDU: ölçülen
     sonuç TEK sorgu için 12 API çağrısı ve 106 saniye, oysa tasarlanan
     bütçe 3 çağrıydı.
     ⚠️ Zararı yalnız yavaşlık değil: hız sınırı olayının TAM ortasında sağlayıcıya
        dört kat fazla vurmak sınırı uzatıyor ve `saglayiciFreni.js` başında
        "yangına benzin döküyor" diye yazılmış davranışın ta kendisi.
     ⚠️ Tekrar politikası artık TEK yerde: `motorTara` -> `withRetry`. O katman
        daha geniş (ETIMEDOUT/ECONNRESET gibi ağ hatalarını da kapsıyor) ve
        `Retry-After` başlığını artık o okuyor.
     ⚠️ Depodaki diğer bütün çağıranlar (`services/llm/generate.js`,
        `controllers/insightsController.js`, `services/insights/actionWriter.js`)
        zaten `maxRetries: 0` geçiyordu; geride kalan tek yol burasıydı. */
  async runQuery(query, opts = {}) {
    // Grounding açık (atıf kaynakları için). Mevcut imza: { answer, sources, raw }.
    return geminiRunQuery(query, { ...opts, grounding: true, maxRetries: 0 });
  },
};
