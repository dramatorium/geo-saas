/**
 * Citation Scanner Processor — citation-poc.js'in BullMQ'ya taşınmış hali.
 *
 * Tenant -> otomatik Türkçe sorgular -> (gemini.js + detect.js POC mantığı)
 *   -> CitationMetric kaydı. gemini.js zaten 429 için kendi exponential
 *   backoff'unu yapar; BullMQ ayrıca iş-seviyesi backoff sağlar (çift koruma).
 */

import axios from 'axios';
import prisma from '../../db/prisma.js';
import { runBrandScan } from '../../citation/engines/index.js';
import { deductCredits, CREDIT_COSTS } from '../../billing/creditService.js';
import logger from '../../logger.js';

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
}

/** Tenant'tan otomatik Türkçe sorgu üretir. */
function buildQueries(tenant) {
  const kws = (tenant.industryKeywords || []).filter(Boolean).slice(0, 3);
  const seeds = kws.length ? kws : [tenant.businessType];
  const queries = seeds.map((k) => `en iyi ${k} öner`);
  queries.push(`${tenant.name} güvenilir mi`);
  return queries;
}

/** Rakip için ad-temelli Türkçe sorgular. */
function buildCompetitorQueries(competitor) {
  return [
    `${competitor.name} hakkında bilgi`,
    `${competitor.name} yorumları ve değerlendirmeleri`,
    `${competitor.name} güvenilir mi`,
  ];
}

/**
 * Rakip baseline taraması. Önce erişilebilirlik: 403/404 veya ulaşılamaz ise
 * SKIPPED işaretlenir (DİREKTİF #5 — onboarding'i bozmaz). Aksi halde Gemini
 * ile anılma oranı ölçülür ve Competitor.baselineScore'a yazılır.
 */
async function scanCompetitor(competitorId) {
  const competitor = await prisma.competitor.findUnique({ where: { id: competitorId } });
  if (!competitor) throw new Error(`citation: rakip bulunamadı (${competitorId})`);

  try {
    const res = await axios.get(competitor.url, {
      timeout: 8000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: () => true,
      headers: { 'User-Agent': 'GEO-SaaS-Bot/1.0', Accept: 'text/html' },
    });
    if (res.status === 403 || res.status === 404) {
      await prisma.competitor.update({
        where: { id: competitorId },
        data: { status: 'SKIPPED', lastScannedAt: new Date() },
      });
      logger.warn(`[citation] rakip SKIPPED (HTTP ${res.status})`, { competitorId, url: competitor.url });
      return { competitorId, skipped: true, httpStatus: res.status };
    }
  } catch (err) {
    await prisma.competitor.update({
      where: { id: competitorId },
      data: { status: 'SKIPPED', lastScannedAt: new Date() },
    });
    logger.warn('[citation] rakip erişilemedi -> SKIPPED', { competitorId, error: err.code || err.message });
    return { competitorId, skipped: true };
  }

  const brand = {
    name: competitor.name,
    domain: domainOf(competitor.url),
    aliases: [competitor.name],
    competitors: [],
  };
  const queries = buildCompetitorQueries(competitor);
  // Çoklu motor: etkin tüm motorlarda tek tur. (Gemini-only ise eski davranış.)
  const { runs, enabledEngineIds } = await runBrandScan({ brand, queries, runsPerQuery: 1 });
  const total = runs.length;
  const mentioned = runs.filter((r) => r.mentioned || r.cited).length;
  const score = total ? Math.round((mentioned / total) * 100) : 0;
  logger.info('[citation] rakip taraması motorları', { competitorId, engines: enabledEngineIds });

  await prisma.competitor.update({
    where: { id: competitorId },
    data: { baselineScore: score, status: 'SCANNED', lastScannedAt: new Date() },
  });
  logger.info(`[citation] rakip baseline skor %${score}`, { competitorId, name: competitor.name });
  return { competitorId, score };
}

export async function processCitationScan(job) {
  const { tenantId, competitorId } = job.data;

  // Rakip baseline modu (onboarding keşfi tarafından tetiklenir).
  if (competitorId) {
    return scanCompetitor(competitorId);
  }

  if (!tenantId) throw new Error('citation: "tenantId" gerekli.');

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error(`citation: tenant bulunamadı (${tenantId})`);

  const brand = {
    name: tenant.name,
    domain: domainOf(tenant.url),
    aliases: [tenant.name],
    competitors: job.data.competitors || [],
  };
  const queries = job.data.queries || buildQueries(tenant);
  const runsPerQuery = job.data.runsPerQuery || 3;

  // Çoklu motor taraması (Gemini + varsa OpenAI/Perplexity). Motor-kırılımlı.
  const { runs: engineRuns, byEngine, enabledEngineIds } = await runBrandScan({
    brand,
    queries,
    runsPerQuery,
  });
  if (!enabledEngineIds.length) {
    logger.warn('[citation] etkin atıf motoru yok (API anahtarı?) -> skor 0', { tenantId });
  }

  const competitorTally = {};
  let cited = 0;
  let mentioned = 0;
  const total = engineRuns.length;
  for (const r of engineRuns) {
    if (r.cited) cited += 1;
    if (r.mentioned) mentioned += 1;
    r.competitorsFound.forEach((c) => {
      competitorTally[c] = (competitorTally[c] || 0) + 1;
    });
  }
  // Çalıştırma kayıtları motor bilgisiyle (geriye uyumlu alan adları korunur).
  const runs = engineRuns.map((r) => ({
    engine: r.engineId,
    query: r.query,
    cited: r.cited,
    mentioned: r.mentioned,
    competitors: r.competitorsFound,
  }));

  // Genel skor = tüm motorların çalıştırmalarında havuzlanmış anılma oranı
  // (tek motor -> eski davranışla birebir).
  const score = total ? Math.round((mentioned / total) * 100) : 0;

  await prisma.citationMetric.create({
    data: {
      tenantId,
      competitorMentions: competitorTally,
      selfMentions: {
        runs,
        citationRate: total ? cited / total : 0,
        mentionRate: total ? mentioned / total : 0,
        totalRuns: total,
        engines: enabledEngineIds, // hangi motorlar koştu
        byEngine, // motor-kırılımı: { gemini:{score,citationRate,...}, ... }
      },
      score,
    },
  });

  // Tarama başına kredi düş (workspace bağlıysa; atomic).
  if (tenant.workspaceId) {
    await deductCredits(tenant.workspaceId, CREDIT_COSTS.SCAN, 'citation-scan');
  }

  logger.info(`[citation] tarama bitti — skor %${score}`, {
    tenantId,
    score,
    engines: enabledEngineIds,
    byEngine: Object.fromEntries(Object.entries(byEngine).map(([k, v]) => [k, v.score])),
  });
  return { tenantId, score, byEngine };
}

export default { processCitationScan };
