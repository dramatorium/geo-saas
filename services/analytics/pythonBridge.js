/**
 * Python Bridge — Node <-> FastAPI semantik mikroservis köprüsü.
 *
 * DİREKTİF: Python servisi kapalıysa Node ÇÖKMEZ — uyarı loglar, fallback
 * (null) default skorlarla devam eder; Gemini kuyruğu kesintisiz çalışır.
 */

import axios from 'axios';
import env from '../../config/env.js';
import prisma from '../db/prisma.js';
import { extractCleanText } from '../boost/semanticExtractor.js';
import logger from '../logger.js';

/** Cosine için kullanılacak en fazla rakip sayısı (her biri ayrıca scrape edilir). */
const MAX_COMPETITORS_FOR_SEMANTICS = 3;

const PY_URL = env.SEMANTIC_SERVICE_URL;
const TIMEOUT_MS = env.SEMANTIC_TIMEOUT_MS;

/** Python erişilemezse kullanılan güvenli varsayılanlar. */
const FALLBACK_SCORES = {
  semanticSimilarityScore: null,
  sentimentScore: null,
  extractedEntities: null,
};

/** POST /analyze-text — temizlenmiş metin metrikleri (hata -> null). */
export async function analyzeText(content, url = null) {
  try {
    const { data } = await axios.post(
      `${PY_URL}/api/v1/semantic/analyze-text`,
      { content, url },
      { timeout: TIMEOUT_MS }
    );
    return data;
  } catch (err) {
    logger.warn('[pythonBridge] analyze-text başarısız (servis kapalı olabilir)', { error: err.message });
    return null;
  }
}

/** POST /compare-gap — semantik skorlar; Python down ise fallback döner (fırlatmaz). */
export async function compareGap(clientText, competitorTexts = []) {
  try {
    const { data } = await axios.post(
      `${PY_URL}/api/v1/semantic/compare-gap`,
      { client_text: clientText, competitor_texts: competitorTexts },
      { timeout: TIMEOUT_MS }
    );
    return {
      semanticSimilarityScore:
        typeof data.semantic_similarity_score === 'number' ? data.semantic_similarity_score : null,
      sentimentScore: typeof data.sentiment_score === 'number' ? data.sentiment_score : null,
      extractedEntities: data.extracted_entities ?? null,
    };
  } catch (err) {
    logger.warn('[pythonBridge] compare-gap başarısız -> fallback default skorlar (Python down?)', {
      error: err.message,
    });
    return { ...FALLBACK_SCORES };
  }
}

/**
 * Gömme sınırları — Python tarafındaki `MAX_EMBED_BATCH`/`MAX_EMBED_CHARS` ile
 * AYNI sayılar.
 *
 * ⚠️ İki taraf ayrışırsa: Node fazlasını gönderir, Python 400 benzeri bir hata
 *    döndürür ve TÜM toplu istek düşer. Sınırı burada da bilmek, isteği daha
 *    ucuza ve daha okunur biçimde bölmemizi sağlıyor. Nöbetçi ikisini kilitler.
 */
export const GOMME_TOPLU_TAVANI = 64;
export const GOMME_KARAKTER_TAVANI = 8000;

/**
 * POST /embed — metinleri VEKTÖRE çevirir.
 *
 * ⚠️⚠️ DEGRADE İLE BOŞ SONUÇ AYRI DÖNÜYOR. Servis kapalıysa ya da model
 *    yüklenemediyse `{ vektorler: null, degrade: true }`; bu, "benzer bir şey
 *    yok" DEĞİL "ölçemedik" demek. İkisini `[]` altında birleştirmek, bu
 *    depoda tekrar tekrar düzeltilen sınıfın aynısı olurdu: eksik ölçümü tam
 *    sonuç gibi göstermek.
 *
 * ⚠️ Model adı ve boyut da dönüyor: saklanan vektörün hangi uzayda üretildiği
 *    bilinmezse, model değiştiğinde eski vektörler sessizce anlamsızlaşır.
 *
 * @returns {Promise<{vektorler: number[][]|null, model: string|null, boyut: number|null, degrade: boolean, hata: string|null}>}
 */
export async function gommeUret(texts = [], { temizleHtml = true } = {}) {
  const liste = (Array.isArray(texts) ? texts : []).filter((s) => typeof s === 'string' && s.trim());
  if (!liste.length) return { vektorler: [], model: null, boyut: null, degrade: false, hata: null };
  if (liste.length > GOMME_TOPLU_TAVANI) {
    /* Sessiz kırpma YOK: kırpılan metinler indekste sebebi görünmeyen boşluk
       bırakırdı. Çağıran parçalamak zorunda ve bunu bilerek yapıyor. */
    return {
      vektorler: null, model: null, boyut: null, degrade: true,
      hata: `en fazla ${GOMME_TOPLU_TAVANI} metin gömülebilir, ${liste.length} verildi`,
    };
  }

  try {
    const { data } = await axios.post(
      `${PY_URL}/api/v1/semantic/embed`,
      { texts: liste, clean_html: temizleHtml },
      { timeout: TIMEOUT_MS }
    );
    if (!Array.isArray(data?.vectors)) {
      return { vektorler: null, model: null, boyut: null, degrade: true, hata: data?.error || 'vektör gelmedi' };
    }
    return {
      vektorler: data.vectors,
      model: typeof data.model === 'string' ? data.model : null,
      boyut: typeof data.dim === 'number' ? data.dim : null,
      degrade: false,
      hata: null,
    };
  } catch (err) {
    logger.warn('[pythonBridge] embed başarısız (servis kapalı olabilir)', { error: err.message });
    return { vektorler: null, model: null, boyut: null, degrade: true, hata: err.message };
  }
}

/**
 * Tenant için semantik skorları hesaplatıp Postgres'e yazar.
 * Python kapalıysa fallback (null) ile devam eder; ASLA fırlatmaz.
 */
export async function computeAndSaveSemantics(tenantId, clientText, competitorTexts = []) {
  const scores = await compareGap(clientText, competitorTexts);
  try {
    await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        semanticSimilarityScore: scores.semanticSimilarityScore,
        sentimentScore: scores.sentimentScore,
        // Json? alanına null ataması belirsiz; yoksa dokunma (undefined).
        extractedEntities: scores.extractedEntities ?? undefined,
      },
    });
    logger.info('[pythonBridge] semantik skorlar kaydedildi', {
      tenantId,
      similarity: scores.semanticSimilarityScore,
      sentiment: scores.sentimentScore,
    });
  } catch (err) {
    logger.error('[pythonBridge] skor kaydı başarısız', { tenantId, error: err.message });
  }
  return scores;
}

/**
 * Tenant'ın GÜNCEL içerik-boşluğu skorlarını yeniden hesaplar.
 *
 * Önemli: cosine'in anlamlı olması için rakipleri İSİM yerine gerçek SAYFA
 * METNİ ile karşılaştırır (her rakip URL'i best-effort scrape edilir; başarısız
 * olursa isme düşer). Onboarding'de ve haftalık heartbeat'te kullanılır.
 * ASLA fırlatmaz — hata olursa null döner, çağıran akış bozulmaz.
 */
export async function refreshTenantSemantics(tenantId) {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { url: true },
    });
    if (!tenant?.url) return null;

    const { text } = await extractCleanText(tenant.url);

    const competitors = await prisma.competitor.findMany({
      where: { tenantId },
      select: { name: true, url: true },
      take: MAX_COMPETITORS_FOR_SEMANTICS,
    });

    const competitorTexts = [];
    for (const c of competitors) {
      let ctext = c.name || '';
      try {
        const res = await extractCleanText(c.url);
        // Sayfa metni isimden zenginse onu kullan (cosine için daha anlamlı).
        if (res?.text && res.text.length > ctext.length) ctext = res.text;
      } catch (err) {
        logger.warn('[pythonBridge] rakip metni çekilemedi, isim kullanılacak', {
          url: c.url,
          error: err.message,
        });
      }
      if (ctext.trim()) competitorTexts.push(ctext);
    }

    return await computeAndSaveSemantics(tenantId, text, competitorTexts);
  } catch (err) {
    logger.warn('[pythonBridge] refreshTenantSemantics atlandı (degrade)', {
      tenantId,
      error: err.message,
    });
    return null;
  }
}

export default { analyzeText, compareGap, gommeUret, computeAndSaveSemantics, refreshTenantSemantics };
