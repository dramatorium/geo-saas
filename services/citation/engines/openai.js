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
import { butceOlustur, butceyeUy, guncelle } from '../jetonButcesi.js';
import logger from '../../logger.js';

const API_URL = 'https://api.openai.com/v1/chat/completions';

/* SAGLAYICI JETON BUTCESI (2026-09-06). Modul duzeyinde, bilerek: `CITATION_SCAN`
   eszamanliligi 2, yani ayni surecte iki tarama kosabiliyor ve ikisi de AYNI
   OpenAI butcesini harciyor. Ortak durum bunu dogru modelliyor; her taramaya
   ayri sayac vermek, ikisinin birlikte siniri asmasini gormezden gelirdi.
   UYARI: durum SURECE ozel. Birden fazla worker konteyneri kosarsa her biri
   yalniz kendi cagrilarini gorur ve toplam yine sinira dayanabilir; o durumda
   butce Redis'e tasinmali (fren orada duruyor, deseni hazir). */
const jetonButcesi = butceOlustur();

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

    /* ⚠️⚠️ BURADA TEKRAR YOK, BİLEREK (2026-09-06 ölçümü). Eskiden bu gövdede
       429/5xx için 3s ve 6s bekleyen kendi tekrar döngüsü vardı. Ama bu motoru
       çağıran `motorTara` sonucu zaten `withRetry(retries: 2)` ile SARIYOR ve
       iki katman ÇARPILIYORDU: ölçülen sonuç TEK sorgu için 9 API çağrısı ve
       28 saniye, oysa tasarlanan bütçe 3 çağrıydı. (Aynı hata Gemini
       bağdaştırıcısında 12 çağrı / 106 saniyeye çıkıyordu.)
       ⚠️ Zararı yalnız yavaşlık değil: hız sınırı olayının tam ortasında
          sağlayıcıya üç kat fazla vurmak sınırı uzatıyor.
       ⚠️ Hiçbir dayanıklılık KAYBEDİLMEDİ, tersine genişledi: `withRetry`
          `insufficient_quota`yı buradaki kontrolün aynısıyla kalıcı sayıyor
          (`err.response.data.error.code` dahil), üstelik ETIMEDOUT/ECONNRESET
          gibi ağ hatalarını da kapsıyor ve `Retry-After` başlığını okuyor.
       ⚠️ Bu, depo kuralının doğrudan uygulaması: "aynı işi yapan ikinci bir
          sistem kurma, önce mevcut karşılığını ara ve onu genişlet." */
    /* Butceye UY, sonra cagir. Olculdu: bir sorgu ~17.500 jeton, sinir dakikada
       45.000, yani dakikada ~2,6 sorgu. Beklemeden gonderince motor 3. cagrida
       429 yiyor ve tum tarama "olcum yapamadi" oluyordu. Gerekce
       `services/citation/jetonButcesi.js` basinda. */
    /* ⚠️⚠️ BEKLEME YALNIZ KUYRUK YOLUNDA (2026-09-07 bulgusu). Bu motor
       `services/llm/generate.js` uzerinden SENKRON HTTP uclarinda da
       cagriliyor (`POST /api/tenants/:id/discover-competitors`, onboarding).
       Butce beklemesi 65 saniyeye kadar cikabiliyor; istek yolunda bu, kuyruk
       icin tasarlanmis bir hiz yonetiminin musterinin istegini bir dakikadan
       fazla ASMASI demekti. Bekleme artik acikca istenmedikce yapilmiyor;
       `motorTara` (kuyruk yolu) `butceBekle: true` geciyor.
       ⚠️ OGRENME HER YOLDA ACIK: asagidaki `guncelle` cagrilari istek yolunda
       da kosuyor, yani orada harcanan jeton kuyrugun butce goruntusune giriyor.
       Beklemeyi kapatmak, olcumu kor birakmak degil. */
    if (opts.butceBekle) {
      await butceyeUy(jetonButcesi, {
        uyku: opts.uyku || null,
        kayit: (ms, b) => logger.info('[citation] jeton butcesi bekletti', {
          engine: 'openai', bekleyisMs: ms, kalanJeton: b.kalan,
        }),
      });
    }
    let yanit;
    try {
      yanit = await axios.post(API_URL, body, {
        timeout: 30_000,
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
      });
    } catch (err) {
      /* ⚠️⚠️ 429 YANITINDAN DA OGRENILIYOR (2026-09-07 bulgusu). Butce yalniz
         BASARI yolunda guncelleniyordu; bir kez 429 yenince mekanizma
         korlesiyor ve bayat "kalan" degeriyle kapali pencereye ustuste cagri
         atiyordu. Oysa sinir bilgisi 429 yanitinin BASLIKLARINDA da geliyor.
         Hata yeniden firlatiliyor; burada yapilan tek sey ogrenmek. */
      if (err && err.response && err.response.headers) {
        guncelle(jetonButcesi, { basliklar: err.response.headers, veri: err.response.data });
      }
      throw err;
    }
    const data = yanit.data;
    /* Butce SAGLAYICININ KENDI bildirdiginden okunuyor, bizim saydigimizdan
       degil: paylasilan bir hesapta baska bir surec de harciyor olabilir. */
    guncelle(jetonButcesi, { basliklar: yanit.headers, veri: data });
    const message = data?.choices?.[0]?.message || {};
    const answer = String(message.content || '').replace(/\s+/g, ' ').trim();
    return { answer, sources: extractSources(message), raw: data };
  },
};
