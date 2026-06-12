/**
 * Boost çalışması geçmişi: varlık değişikliklerini atomik önce/sonra snapshot'ları
 * ile kaydeder ve seçilen çalışmanın önceki haline geri dönüş sağlar.
 */

import prisma from '../db/prisma.js';
import { cacheDel } from '../cache/redisCache.js';
import { latestCompleteMetric } from '../citation/measurement.js';
import { AppError } from '../../middleware/errorHandler.js';
import { withTenantBoostLock } from './tenantBoostLock.js';

const ASSET_TYPES = ['JSON_LD', 'LLMS_TXT', 'META_TAGS'];

function cleanList(value, max = 12) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => typeof item === 'string')
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, max);
}

function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value || {}));
}

export function snapshotAssets(assets) {
  return (Array.isArray(assets) ? assets : [])
    .filter((asset) => ASSET_TYPES.includes(asset?.assetType) && typeof asset?.content === 'string')
    .map((asset) => ({
      assetType: asset.assetType,
      content: asset.content,
      version: Number(asset.version) || 0,
      bytes: Buffer.byteLength(asset.content),
    }))
    .sort((a, b) => a.assetType.localeCompare(b.assetType));
}

function snapshotSummary(snapshot) {
  return snapshotAssets(snapshot).map(({ assetType, version, bytes }) => ({ assetType, version, bytes }));
}

function targetPageSummary(context) {
  return (Array.isArray(context?.targetPages) ? context.targetPages : [])
    .filter((item) => item?.query && item?.targetPage)
    .slice(0, 8)
    .map((item) => ({
      query: String(item.query).slice(0, 120),
      targetPage: String(item.targetPage).slice(0, 500),
      matchType: item.matchType === 'exact' ? 'exact' : 'related',
    }));
}

function boostPolicySummary(context) {
  const policy = context?.boostPolicy;
  if (!policy || typeof policy !== 'object') return null;
  const evaluatedAt = (() => {
    if (!policy.evaluatedAt) return null;
    const parsed = new Date(policy.evaluatedAt);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  })();
  return {
    reason: String(policy.reason || '').slice(0, 80),
    evaluatedAt,
    matchedRunId: policy.matchedRunId || null,
    avoidedKeywords: cleanList(policy.avoidedKeywords, 8),
    avoidedFocusTopics: cleanList(policy.avoidedFocusTopics, 8),
    expandedQueries: cleanList(context?.expandedQueries, 8),
  };
}

async function writeAssetSnapshot(tx, tenantId, snapshot) {
  const normalized = snapshotAssets(snapshot);
  const byType = new Map(normalized.map((asset) => [asset.assetType, asset]));
  const written = [];

  for (const assetType of ASSET_TYPES) {
    const asset = byType.get(assetType);
    if (!asset) {
      await tx.assetCache.deleteMany({ where: { tenantId, assetType } });
      continue;
    }
    written.push(await tx.assetCache.upsert({
      where: { tenantId_assetType: { tenantId, assetType } },
      update: { content: asset.content, version: { increment: 1 } },
      create: { tenantId, assetType, content: asset.content, version: 1 },
    }));
  }
  return snapshotAssets(written);
}

export async function invalidateBoostCaches(tenantId) {
  await Promise.all([
    cacheDel(`edge:assets:${tenantId}`),
    cacheDel(`edge:llmstxt:${tenantId}`),
    cacheDel(`edge:coaching:${tenantId}`),
  ]);
}

export async function recordGeneratedBoost({
  tenantId,
  assets,
  source = 'ASSET_GENERATION',
  reason = null,
  context = {},
  targetQueries = [],
  focusTopics = [],
  semanticLlmsTxt,
}, { invalidate = invalidateBoostCaches } = {}) {
  const desiredSnapshot = snapshotAssets(
    Object.entries(assets || {}).map(([assetType, content]) => ({ assetType, content, version: 0 }))
  );
  if (!tenantId || !desiredSnapshot.length) throw new Error('boost run: tenantId ve en az bir varlık gerekli');

  const run = await prisma.$transaction(async (tx) => {
    const [currentAssets, recentMetrics] = await Promise.all([
      tx.assetCache.findMany({ where: { tenantId } }),
      tx.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 90 }),
    ]);
    const latestMetric = latestCompleteMetric(recentMetrics);
    const beforeAssets = snapshotAssets(currentAssets);
    const afterAssets = await writeAssetSnapshot(tx, tenantId, desiredSnapshot);

    if (semanticLlmsTxt !== undefined) {
      await tx.tenant.update({
        where: { id: tenantId },
        data: { llmsTxtContent: semanticLlmsTxt || null },
      });
    }

    return tx.boostRun.create({
      data: {
        tenantId,
        status: 'GENERATED',
        source: String(source || 'ASSET_GENERATION').slice(0, 80),
        reason: reason ? String(reason).slice(0, 240) : null,
        targetQueries: cleanList(targetQueries),
        focusTopics: cleanList(focusTopics),
        context: jsonSafe(context),
        beforeAssets,
        afterAssets,
        baselineScore: typeof latestMetric?.score === 'number' ? latestMetric.score : null,
      },
    });
  }, { isolationLevel: 'Serializable' });

  await invalidate(tenantId);
  return run;
}

async function rollbackBoostRunUnlocked(tenantId, boostRunId, {
  reason = null,
  invalidate = invalidateBoostCaches,
} = {}) {
  const target = await prisma.boostRun.findFirst({ where: { id: boostRunId, tenantId } });
  if (!target) throw new AppError('Boost çalışması bulunamadı.', 404);
  if (target.status === 'ROLLED_BACK') throw new AppError('Bu Boost zaten geri alındı.', 409);
  if (!Array.isArray(target.beforeAssets)) throw new AppError('Boost snapshot geri alınamaz.', 409);
  const previousRollback = await prisma.boostRun.findFirst({ where: { tenantId, rolledBackFromId: target.id } });
  if (previousRollback) throw new AppError('Bu Boost zaten geri alındı.', 409);

  const rollbackRun = await prisma.$transaction(async (tx) => {
    const [currentAssets, recentMetrics] = await Promise.all([
      tx.assetCache.findMany({ where: { tenantId } }),
      tx.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 90 }),
    ]);
    const latestMetric = latestCompleteMetric(recentMetrics);
    const beforeAssets = snapshotAssets(currentAssets);
    const afterAssets = await writeAssetSnapshot(tx, tenantId, target.beforeAssets);
    const llms = afterAssets.find((asset) => asset.assetType === 'LLMS_TXT');
    await tx.tenant.update({
      where: { id: tenantId },
      data: { llmsTxtContent: llms?.content || null },
    });
    await tx.boostRun.update({
      where: { id: target.id },
      data: {
        status: 'ROLLED_BACK',
        verifyNote: 'Bu Boost geri alındı; stop-loss sonrası yeniden ölçülmez.',
      },
    });

    return tx.boostRun.create({
      data: {
        tenantId,
        status: 'ROLLED_BACK',
        source: 'ROLLBACK',
        reason: reason ? String(reason).slice(0, 240) : `Boost ${target.id} geri alındı`,
        targetQueries: cleanList(target.targetQueries),
        focusTopics: cleanList(target.focusTopics),
        context: { rollbackTargetId: target.id, rollbackTargetSource: target.source },
        beforeAssets,
        afterAssets,
        baselineScore: typeof latestMetric?.score === 'number' ? latestMetric.score : null,
        rolledBackFromId: target.id,
      },
    });
  }, { isolationLevel: 'Serializable' });

  await invalidate(tenantId);
  return rollbackRun;
}

export async function rollbackBoostRun(tenantId, boostRunId, options = {}) {
  const { lock = withTenantBoostLock, ...rollbackOptions } = options;
  return lock(tenantId, () => rollbackBoostRunUnlocked(tenantId, boostRunId, rollbackOptions));
}

export function summarizeBoostRun(run) {
  return {
    id: run.id,
    tenantId: run.tenantId,
    status: run.status,
    source: run.source,
    reason: run.reason,
    targetQueries: cleanList(run.targetQueries),
    targetPages: targetPageSummary(run.context),
    focusTopics: cleanList(run.focusTopics),
    boostPolicy: boostPolicySummary(run.context),
    baselineScore: run.baselineScore,
    rolledBackFromId: run.rolledBackFromId,
    deployment: run.deployment ?? null,
    impact: run.impact ?? null,
    verifyNote: run.verifyNote ?? null,
    deployedAt: run.deployedAt ?? null,
    verifiedAt: run.verifiedAt ?? null,
    beforeAssets: snapshotSummary(run.beforeAssets),
    afterAssets: snapshotSummary(run.afterAssets),
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}

export default {
  snapshotAssets,
  invalidateBoostCaches,
  recordGeneratedBoost,
  rollbackBoostRun,
  summarizeBoostRun,
};
