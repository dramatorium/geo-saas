/**
 * Akıllı sorgu üreteci (#3) — bir işletme için GERÇEK müşterinin yapay zekaya
 * öneri ararken soracağı, MARKA-NÖTR, Türkçe, alıcı-niyetli sorgular üretir.
 *
 * Neden: eski `buildCategoryQueries` saf string şablonuydu ("en iyi {kategori}
 * öner"). LLM, işletmenin gerçek hizmet/niyet uzayına daha yakın sorgular üretir
 * -> ölçüm daha alakalı.
 *
 * İKİ KRİTİK INVARYANT:
 *  1) MARKA-NÖTR: tenant VE rakipler AYNI sorgularla ölçülür (adil benchmark).
 *     Marka adı/domain geçen sorgular elenir.
 *  2) STABİL: sorgular Tenant.trackedQueries'e KALICI yazılır; zaman serisi
 *     karşılaştırılabilir kalsın diye her taramada yeniden üretilmez.
 *
 * Gemini VE OpenAI'ı PARALEL kullanır (fallback DEĞİL — iki modelin sorguları
 * dönüşümlü birleştirilir, çeşitlilik artar). Hiçbiri üretemezse [] döner;
 * çağıran taraf mevcut heuristik buildCategoryQueries'e düşer ("boş > yanlış" —
 * sahte/marka-kirli sorgu üretmektense hiç üretme).
 */

import prisma from '../db/prisma.js';
import { generateAll } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { detectLocation } from '../analytics/discoveryEngine.js';
import { classifyQueriesFunnel, heuristicFunnelMap } from './queryFunnel.js';
import logger from '../logger.js';

/* ⚠️ DIŞARI VERİLİYOR: `services/observability/kapasite.js` bu tavanı model
   girdisi olarak kullanıyor ve eskiden ELLE KOPYALIYORDU (2026-08-22). */
export const MAX_QUERIES = 5;

function buildPrompt({ businessType, keywords, location }) {
  const kw = (keywords || []).filter(Boolean).slice(0, 8).join(', ');
  const loc = location && location !== 'Türkiye' ? location : '';
  return [
    'Bir işletmenin yapay zeka asistanlarındaki (ChatGPT, Gemini, Perplexity) görünürlüğünü ölçeceğiz.',
    "Gerçek bir müşterinin bu kategoride ÖNERİ/TAVSİYE ararken yapay zekaya soracağı, Türkçe, alıcı-niyetli sorular üret.",
    'KURALLAR:',
    '1) Hiçbir marka/firma adı GEÇMESİN (sorular marka-nötr olmalı).',
    '2) Kısa, doğal ve gerçekçi olsun (bir kullanıcının yazacağı gibi).',
    '3) Konum belirtilmişse sorulara dahil et.',
    '4) Her sorunun doğal cevabı bir veya daha fazla işletme/usta/hizmet sağlayıcı adı içermeli.',
    '5) Nasıl yapılır, renk seçimi, genel bilgi veya yalnız ürün/malzeme satan yer sorusu üretme; hizmet sağlayıcı önerisi iste.',
    `6) En fazla ${MAX_QUERIES} soru.`,
    'Yalnızca bir JSON dizi döndür, başka açıklama yok. Örnek: ["...", "..."]',
    '',
    `İş türü: ${businessType || 'işletme'}`,
    kw ? `Anahtar kelimeler: ${kw}` : '',
    loc ? `Konum: ${loc}` : '',
  ].filter(Boolean).join('\n');
}

/** LLM yanıtından sorgu dizisini ayıkla (önce JSON, olmazsa satır-satır). */
export function parseQueries(answer) {
  const text = String(answer || '').trim();
  if (!text) return [];
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  if (jsonMatch) {
    try {
      const arr = JSON.parse(jsonMatch[0]);
      if (Array.isArray(arr)) return arr.map((q) => String(q || '').trim());
    } catch {
      /* JSON bozuk -> satır moduna düş */
    }
  }
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim())
    .filter(Boolean);
}

/** Marka-nötrlük + uzunluk + tekillik filtreleri. */
export function sanitizeQueries(queries, { brandName, domain, max = MAX_QUERIES } = {}) {
  const brand = String(brandName || '').toLocaleLowerCase('tr').trim();
  const hostBase = String(domain || '').toLocaleLowerCase('tr').split('.')[0];
  const seen = new Set();
  const out = [];
  for (const raw of queries || []) {
    const q = String(raw || '').replace(/\s+/g, ' ').trim();
    const lower = q.toLocaleLowerCase('tr');
    if (q.length < 5 || q.length > 120) continue; // makul uzunluk
    if (brand.length >= 3 && lower.includes(brand)) continue; // marka-nötr
    if (hostBase.length >= 3 && lower.includes(hostBase)) continue; // domain-nötr
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(q);
    if (out.length >= max) break;
  }
  return out;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Birden çok sorgu listesini dönüşümlü (round-robin) tek listede birleştirir;
 * sonraki sanitize+cap adımında her sağlayıcı adil temsil edilsin diye.
 */
export function interleave(lists) {
  const out = [];
  const max = Math.max(0, ...(lists || []).map((l) => (l ? l.length : 0)));
  for (let i = 0; i < max; i += 1) {
    for (const l of lists) {
      if (l && i < l.length) out.push(l[i]);
    }
  }
  return out;
}

/**
 * Yeni üretilen sorgulara, ölçüm penceresi açık boost'ların hedef sorgularını
 * EKLER (normalize-dedup; yeni sorgular önce, aktif-boost sorguları sonra).
 *
 * NEDEN: regeneration eski sorguları düşürünce, o sorgularla deploy edilmiş
 * boost'un "sonra" taraması hiç oluşmaz → measureBoostImpact daima `pending` →
 * doğrulama döngüsü hiç kapanmaz. (Lagant Yapı self-pilotunda Boost 1, 19 Haz manuel
 * regenerasyonunda kayboldu → 17 gün ölçülemeden pending kaldı.) Aktif boost
 * sorgularını koruyarak deploy→7g before/after ölçümü mümkün kalır. Benchmark
 * adilliği bozulmaz: boost targetQueries de bu üreteçten gelmiş, marka-nötr.
 */
export function mergeActiveBoostQueries(generatedQueries, activeBoostQueries = []) {
  const out = [];
  const seen = new Set();
  for (const raw of [...(generatedQueries || []), ...(activeBoostQueries || [])]) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    const key = text.toLocaleLowerCase('tr');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/**
 * Bir tenant için marka-nötr Türkçe sorgular üretir (LLM). Başarısız/boş -> [].
 * @param {{id?:string, name?:string, url?:string, businessType?:string, industryKeywords?:string[]}} tenant
 * @returns {Promise<string[]>}
 */
export async function generateTrackedQueries(tenant) {
  if (!tenant) return [];
  const keywords = (tenant.industryKeywords || []).filter(Boolean);
  const location = detectLocation(keywords);
  const prompt = buildPrompt({ businessType: tenant.businessType, keywords, location });
  try {
    // Fallback DEĞİL: Gemini VE OpenAI paralel çalışır; ikisinin sorguları
    // dönüşümlü birleştirilip tek sanitize+cap'ten geçer (her ikisi de temsil edilir).
    const results = await generateAll(prompt, { locale: 'tr', multiline: true, kunye: promptKunyesi('sorgu-uretimi') });
    if (!results.length) return [];
    const lists = results.map((r) => parseQueries(r.answer));
    const queries = sanitizeQueries(interleave(lists), {
      brandName: tenant.name,
      domain: domainOf(tenant.url),
    });
    if (queries.length) {
      logger.info('[citation] LLM sorguları üretildi (çoklu sağlayıcı)', {
        tenantId: tenant.id, count: queries.length, providers: results.map((r) => r.provider),
      });
    }
    return queries;
  } catch (err) {
    logger.warn('[citation] LLM sorgu üretimi başarısız -> heuristik fallback', {
      tenantId: tenant?.id, error: err.message,
    });
    return [];
  }
}

/**
 * Üretip Tenant.trackedQueries'e yazar (onboarding refresh deseni; graceful).
 * Zaten doluysa dokunmaz (stabil zaman serisi) — `force` ile yeniden üretilir.
 * Boş üretimde YAZMAZ (bir sonraki sefer tekrar dener; o ana kadar heuristik).
 * Huni etiketi (#4): yeni üretimde LLM ile sınıflanır (classifyQueriesFunnel,
 * heuristik fallback'li); mevcut sorgu setinde etiket eksikse ücretsiz heuristik
 * backfill yazılır. Etiketler Tenant.queryFunnelMap'te kalıcıdır.
 * @returns {Promise<string[]>} kullanılacak sorgular (yeni üretilen ya da mevcut)
 */
export async function refreshTenantTrackedQueries(tenantId, { force = false, generate = generateTrackedQueries } = {}) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return [];
    const funnelOpts = { brandName: tenant.name, domain: domainOf(tenant.url) };
    if (!force && tenant.trackedQueries?.length) {
      if (!tenant.queryFunnelMap || !Object.keys(tenant.queryFunnelMap).length) {
        // Eski tenant: huni etiketi yok → heuristik backfill (LLM maliyeti yok).
        await prisma.tenant.update({
          where: { id: tenantId },
          data: { queryFunnelMap: heuristicFunnelMap(tenant.trackedQueries, funnelOpts) },
        });
      }
      return tenant.trackedQueries;
    }
    const generated = await generate(tenant);
    if (generated.length) {
      // Ölçüm penceresi açık (DEPLOYED, henüz doğrulanmamış) boost'ların hedef
      // sorgularını koru → regenerasyon doğrulama döngüsünü kırmasın (boost deploy→7g
      // before/after ölçülebilir kalır; bkz. mergeActiveBoostQueries). En yeni 3
      // ile sınırlı (trackedQueries şişmesin); VERIFIED boost'lar düşer (ölçüm bitti).
      const activeBoosts = await prisma.boostRun.findMany({
        where: { tenantId, status: 'DEPLOYED', verifiedAt: null },
        orderBy: { deployedAt: 'desc' },
        take: 3,
        select: { targetQueries: true },
      });
      const activeQueries = activeBoosts.flatMap((b) => (Array.isArray(b.targetQueries) ? b.targetQueries : []));
      const queries = mergeActiveBoostQueries(generated, activeQueries);
      const { map: queryFunnelMap } = await classifyQueriesFunnel(queries, funnelOpts);
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { trackedQueries: queries, queryFunnelMap },
      });
      return queries;
    }
    return generated;
  } catch (err) {
    logger.warn('[citation] trackedQueries refresh atlandı (degrade)', {
      tenantId, error: err.message,
    });
    return [];
  }
}

export default {
  generateTrackedQueries,
  refreshTenantTrackedQueries,
  parseQueries,
  sanitizeQueries,
  interleave,
  mergeActiveBoostQueries,
};
