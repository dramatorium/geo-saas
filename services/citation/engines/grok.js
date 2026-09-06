/**
 * Citation Engine Adapter — xAI (Grok).
 *
 * Grok'un OpenAI-uyumlu chat completions ucu (api.x.ai/v1) ile sorguyu çalıştırır;
 * canlı arama açıksa yanıt `citations` (URL listesi) döndürür → kaynak. ANAHTAR
 * YOKSA isAvailable() false -> motor atlanır (sahte skor yok).
 *
 * Arayüz: { id, label, providesSources, isAvailable(), runQuery(query, opts) }
 * Çıktı:  { answer, sources:[{uri,title}], raw }
 */

import axios from 'axios';
import env from '../../../config/env.js';

const API_URL = 'https://api.x.ai/v1/chat/completions';


/** Grok yanıtından kaynakları toplar (citations URL listesi | annotations url_citation). */
function extractSources(data, message) {
  const citations = Array.isArray(data?.citations) ? data.citations : [];
  const fromCitations = citations
    .map((u) => ({ uri: typeof u === 'string' ? u : String(u?.url || ''), title: typeof u === 'object' ? String(u?.title || '') : '' }))
    .filter((s) => s.uri);
  const annotations = Array.isArray(message?.annotations) ? message.annotations : [];
  const fromAnnotations = annotations
    .filter((a) => a?.type === 'url_citation' && a.url_citation)
    .map((a) => ({ uri: a.url_citation.url || '', title: a.url_citation.title || '' }))
    .filter((s) => s.uri);
  return [...fromCitations, ...fromAnnotations];
}

export default {
  id: 'grok',
  provider: 'xai',
  label: 'Grok',
  /* ⚠️ BEYAN KOŞULLU: canlı arama kapatılırsa bu motor kaynak DÖNDÜREMEZ ve
     `providesSources` yalan olur. Sabit `true` yazmak, kapalı kipte atıf
     ölçümünü "yapıldı ve sıfır" gibi okutuyordu. */
  get providesSources() {
    return Boolean(env.XAI_LIVE_SEARCH);
  },
  isAvailable() {
    return Boolean(env.XAI_API_KEY);
  },
  /* ⚠️ ÖLÇÜM KÜNYESİ (08-21). Model adı env'den okunuyor ve ölçüm ANINDA
     kaydediliyor. Gerekçesi `services/citation/protokol.js` başında: model
     sürümü değişince eski skorlar kıyaslanamaz hâle geliyor ve bugün bunun
     kaydı hiçbir yerde tutulmuyordu. */
  surum() {
    return {
      saglayici: 'xai',
      model: env.XAI_MODEL || null,
      /* ⚠️⚠️ ARAMA KİPİ DE KÜNYEDE. Canlı aramayı açıp kapamak, model sürümünü
         değiştirmekle AYNI ağırlıkta: kapalıyken motor modelin hafızasından
         cevap veriyor ve atıf oranı yapısal olarak sıfır oluyor. İki kip
         arasındaki skorlar KIYASLANAMAZ; künyeye yazılmazsa bu fark sessizce
         "skor düştü/arttı" diye okunur (bu depoda aynı tuzağa motor SETİ
         değişiminde bir kez düşüldü). */
      arama: env.XAI_LIVE_SEARCH ? 'canli' : 'kapali',
    };
  },
  async runQuery(query, opts = {}) {
    const locale = opts.locale || 'tr';
    const body = {
      model: env.XAI_MODEL,
      /* ⚠️⚠️ CANLI ARAMA AÇIKÇA İSTENİYOR (09-06 düzeltmesi). xAI'de canlı
         arama OPT-IN: `search_parameters` gönderilmezse Grok web'e hiç
         bakmıyor ve yanıtta `citations` alanı dönmüyor. Bu dosya `citations`
         okuyor ve `providesSources: true` diyordu, yani kaynak çıkarma kodu
         canlı arama İÇİN yazılmış ama istek onu hiç istemiyordu; sonuç,
         atıf oranı yapısal olarak sıfır olan ve bunu hiçbir yerde
         söylemeyen bir motordu.

         ⚠️⚠️ `mode: 'on'`, `'auto'` DEĞİL ve bu bir ÖLÇÜM kararı. `auto`da
         arama yapılıp yapılmayacağına model karar veriyor; aynı sorgu bir
         koşuda arayıp diğerinde aramazsa `cited` değeri modelin keyfine
         bağlı olur ve iki tarama KIYASLANAMAZ hâle gelir. Bu ürünün tek
         ayırt edici iddiası ölçümün kıyaslanabilir olması; maliyeti
         öngörülebilir kılan şey `mode` değil `max_search_results` tavanı. */
      ...(env.XAI_LIVE_SEARCH
        ? {
          search_parameters: {
            mode: 'on',
            max_search_results: env.XAI_MAX_SEARCH_RESULTS,
            /* Yalnız web: `x` (sosyal) kaynakları GEO ölçümünde marka
               alan adıyla eşleşmiyor ve kaynak başına ücreti şişiriyor. */
            sources: [{ type: 'web' }],
          },
        }
        : {}),
      messages: [
        {
          role: 'system',
          content: locale === 'tr'
            ? 'Türkçe yanıtla. Soruyu güncel web bilgisiyle yanıtla ve kaynak göster.'
            : 'Answer with current web information and cite sources.',
        },
        { role: 'user', content: query },
      ],
    };

    /* TEKRAR BURADA YOK, BILEREK (2026-09-06). Bu gövdede 429/5xx icin kendi
       tekrar dongusu vardi, ama motoru cagiran `motorTara` sonucu zaten
       `withRetry(retries: 2)` ile SARIYOR ve iki katman CARPILIYORDU. Gercek
       kod yolunda olculdu: tek sorgu icin 9 API cagrisi / 27 saniye, oysa
       tasarlanan butce 3 cagriydi.
       UYARI: zarari yavaslik degil, hiz siniri olayinin tam ortasinda
       saglayiciya UC KAT fazla vurmak; sinir uzuyor. Gerekce
       `services/citation/saglayiciFreni.js` basinda da yazili.
       UYARI: dayaniklilik KAYBEDILMEDI, genisledi: `withRetry` ayni 429/5xx
       ayrimini yapiyor, ustelik ETIMEDOUT/ECONNRESET gibi ag hatalarini da
       kapsiyor ve `Retry-After` basligini okuyor. */
    const { data } = await axios.post(API_URL, body, {
      timeout: 30_000,
      headers: {
        Authorization: `Bearer ${env.XAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
    });
    const message = data?.choices?.[0]?.message || {};
    const answer = String(message.content || '').replace(/\s+/g, ' ').trim();
    return { answer, sources: extractSources(data, message), raw: data };
  },
};
