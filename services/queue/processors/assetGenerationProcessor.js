/**
 * Asset Generation Processor — boostEngine'i asenkron tetikler.
 *
 * Tenant -> (boostEngine POC mantığı: Türkçe JSON-LD + llms.txt) -> AssetCache.
 * Mevcut varlık varsa version artırılarak güncellenir.
 */

import prisma from '../../db/prisma.js';
import boostEngine from '../../boostEngine.js';
import { generateMetaTags } from '../../seo/metaTags.js';
import { generateLlmsTxtWithMetadata } from '../../boost/semanticExtractor.js';
import { recordGeneratedBoost } from '../../boost/runService.js';
import { saveTenantContentState } from '../../boost/contentMonitor.js';
import { withTenantBoostLock } from '../../boost/tenantBoostLock.js';
import logger from '../../logger.js';

export function filterAvoidedStrategyKeywords(values, context = {}) {
  const blocked = new Set((Array.isArray(context?.boostPolicy?.avoidedKeywords)
    ? context.boostPolicy.avoidedKeywords
    : [])
    .map((item) => String(item || '').trim().toLocaleLowerCase('tr'))
    .filter(Boolean));
  return [...new Set((Array.isArray(values) ? values : [])
    .map((item) => String(item || '').trim())
    .filter((item) => item && !blocked.has(item.toLocaleLowerCase('tr'))))];
}

/**
 * Bir boost'un ölçüleceği hedef sorguları çözer.
 * Açıkça verilmişse (AUTO_REBOOST / strateji yolları kendi alt-kümesini geçer)
 * onları korur; verilmemişse (onboarding / düz asset-gen) tenant'ın takip
 * sorgularına düşer. Boş targetQueries ile measureBoostImpact "no_target_queries"
 * ile çıkıp boost ASLA VERIFIED olamıyordu → fallback bunu kapatır.
 */
export function resolveTargetQueries(ctxTargetQueries, tenantTrackedQueries) {
  if (Array.isArray(ctxTargetQueries) && ctxTargetQueries.length) return ctxTargetQueries;
  return Array.isArray(tenantTrackedQueries) ? tenantTrackedQueries : [];
}

export async function processAssetGeneration(job, { tenantLock = withTenantBoostLock } = {}) {
  const { tenantId } = job.data;
  if (!tenantId) throw new Error('asset-gen: "tenantId" gerekli.');
  return tenantLock(tenantId, () => generateTenantAssets(job));
}

async function generateTenantAssets(job) {
  const { tenantId } = job.data;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`asset-gen: tenant bulunamadı (${tenantId})`);
  const ctx = job.data.context || {};

  let business = {
    companyName: tenant.name,
    websiteUrl: tenant.url,
    industryKeywords: tenant.industryKeywords,
    lang: 'tr',
    // Google yorum sinyali (varsa) -> JSON-LD aggregateRating + llms.txt bölümü.
    reviews: tenant.reviewData || null,
    // Doğrulanmış sosyal/varlık profilleri -> JSON-LD sameAs (entity linking).
    sameAs: tenant.sameAsLinks || [],
    // Grounded SSS -> JSON-LD FAQPage (AI'ın alıntıladığı soru-cevap).
    faqs: tenant.faqItems || [],
    // Kullanıcı-sağlamalı GERÇEK veri (Tier 3): author/E-E-A-T + hizmetler + kuruluş + tazelik.
    authorName: tenant.authorName || null,
    authorTitle: tenant.authorTitle || null,
    authorUrl: tenant.authorUrl || null,
    services: Array.isArray(tenant.services) ? tenant.services : null,
    foundingYear: tenant.foundingYear || null,
    dateModified: tenant.siteContentChangedAt ? new Date(tenant.siteContentChangedAt).toISOString().slice(0, 10) : undefined,
  };

  // A/B self-correction (trend motoru tetikledi):
  //  - AI stratejisti HEDEFLİ anahtar kelime verdiyse onları kullan (akıllı ajan),
  //  - yoksa Gemini varyasyon önerisine düş (kurallı fallback).
  if (job.data.variation) {
    const ctx = job.data.context || {};
    let extra = filterAvoidedStrategyKeywords(ctx.strategistKeywords, ctx);
    if (extra.length) {
      logger.info('[asset-gen] AI-stratejik anahtar kelimeler kullanıldı', {
        tenantId,
        extra,
        diagnosis: ctx.diagnosis,
      });
    } else {
      extra = filterAvoidedStrategyKeywords(await boostEngine.suggestVariantKeywords(business, ctx), ctx);
      if (extra.length) logger.info('[asset-gen] A/B varyasyonu (kurallı)', { tenantId, extra });
    }
    if (extra.length) {
      business = {
        ...business,
        industryKeywords: [...new Set([...(business.industryKeywords || []), ...extra])],
      };
    }
  }

  // JSON-LD (deterministik POC mantığı).
  const { scriptBlock } = boostEngine.generateSemanticAssets(business);

  // llms.txt: önce SEMANTİK çıkarım (scrape + Gemini); başarısızsa şablona düş.
  let llmsTxt;
  let semanticMd = null;
  let siteContent = null;
  try {
    const generated = await generateLlmsTxtWithMetadata(tenant, {
      targetRoutes: ctx.targetPages || [],
    });
    llmsTxt = generated.markdown;
    semanticMd = llmsTxt;
    siteContent = generated.content;
    logger.info('[asset-gen] semantik llms.txt üretildi', { tenantId, bytes: llmsTxt.length });
  } catch (err) {
    llmsTxt = boostEngine.generateLlmTxt(business);
    logger.warn('[asset-gen] semantik llms.txt başarısız, şablona düşüldü', { tenantId, error: err.message });
  }
  // SEO meta etiketleri (Faz 2): optimize title/meta/OG, doğrulanmış tenant
  // verisinden (uydurma yok). Anlamlı veri yoksa null → asset yazılmaz.
  const metaTags = generateMetaTags(business);
  const assets = { JSON_LD: scriptBlock, LLMS_TXT: llmsTxt };
  if (metaTags) assets.META_TAGS = JSON.stringify(metaTags);

  const boostRun = await recordGeneratedBoost({
    tenantId,
    assets,
    source: job.data.source || (job.data.variation ? 'AUTO_REBOOST' : 'ASSET_GENERATION'),
    reason: ctx.reason || null,
    context: ctx,
    // Hedef sorgu yoksa tenant'ın takip sorgularına düş (bkz. resolveTargetQueries).
    targetQueries: resolveTargetQueries(ctx.targetQueries, tenant.trackedQueries),
    focusTopics: ctx.focusTopics || [],
    semanticLlmsTxt: llmsTxt,
  });

  logger.info('[asset-gen] varlıklar + BoostRun yazıldı (JSON_LD + LLMS_TXT)', {
    tenantId,
    boostRunId: boostRun.id,
    semantic: !!semanticMd,
  });
  if (siteContent) {
    await saveTenantContentState(tenantId, siteContent).catch((err) => {
      logger.warn('[asset-gen] site içerik baz çizgisi kaydedilemedi', { tenantId, error: err.message });
    });
  }
  return { tenantId, boostRunId: boostRun.id, assets: ['JSON_LD', 'LLMS_TXT'], semantic: !!semanticMd };
}

export default { processAssetGeneration };
