/**
 * Asset Generation Processor — boostEngine'i asenkron tetikler.
 *
 * Tenant -> (boostEngine POC mantığı: Türkçe JSON-LD + llms.txt) -> AssetCache.
 * Mevcut varlık varsa version artırılarak güncellenir.
 */

import prisma from '../../db/prisma.js';
import boostEngine from '../../boostEngine.js';
import { generateLlmsTxt } from '../../boost/semanticExtractor.js';
import logger from '../../logger.js';

async function upsertAsset(tenantId, assetType, content) {
  return prisma.assetCache.upsert({
    where: { tenantId_assetType: { tenantId, assetType } },
    update: { content, version: { increment: 1 } },
    create: { tenantId, assetType, content, version: 1 },
  });
}

export async function processAssetGeneration(job) {
  const { tenantId } = job.data;
  if (!tenantId) throw new Error('asset-gen: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`asset-gen: tenant bulunamadı (${tenantId})`);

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
  };

  // A/B self-correction (trend motoru tetikledi):
  //  - AI stratejisti HEDEFLİ anahtar kelime verdiyse onları kullan (akıllı ajan),
  //  - yoksa Gemini varyasyon önerisine düş (kurallı fallback).
  if (job.data.variation) {
    const ctx = job.data.context || {};
    let extra = Array.isArray(ctx.strategistKeywords) ? ctx.strategistKeywords : [];
    if (extra.length) {
      logger.info('[asset-gen] AI-stratejik anahtar kelimeler kullanıldı', {
        tenantId,
        extra,
        diagnosis: ctx.diagnosis,
      });
    } else {
      extra = await boostEngine.suggestVariantKeywords(business, ctx);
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
  await upsertAsset(tenantId, 'JSON_LD', scriptBlock);

  // llms.txt: önce SEMANTİK çıkarım (scrape + Gemini); başarısızsa şablona düş.
  let llmsTxt;
  let semanticMd = null;
  try {
    llmsTxt = await generateLlmsTxt(tenant);
    semanticMd = llmsTxt;
    logger.info('[asset-gen] semantik llms.txt üretildi', { tenantId, bytes: llmsTxt.length });
  } catch (err) {
    llmsTxt = boostEngine.generateLlmTxt(business);
    logger.warn('[asset-gen] semantik llms.txt başarısız, şablona düşüldü', { tenantId, error: err.message });
  }
  await upsertAsset(tenantId, 'LLMS_TXT', llmsTxt);
  if (semanticMd) {
    await prisma.tenant.update({ where: { id: tenantId }, data: { llmsTxtContent: semanticMd } });
  }

  logger.info('[asset-gen] varlıklar yazıldı (JSON_LD + LLMS_TXT)', { tenantId, semantic: !!semanticMd });
  return { tenantId, assets: ['JSON_LD', 'LLMS_TXT'], semantic: !!semanticMd };
}

export default { processAssetGeneration };
