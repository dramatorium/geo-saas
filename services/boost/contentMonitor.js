/**
 * Website içerik değişikliği monitörü.
 *
 * Ham site içeriğini saklamaz. Sitemap destekli taramadan yalnız sayfa bazlı
 * SHA-256 hash/boyut özeti üretir. İlk tarama baz çizgidir; sonraki taramada
 * değişiklik varsa Boost işi kuyruğa alınır; yeni hash ancak asset worker
 * başarıyla varlık ürettikten sonra Tenant'a yazılır.
 */

import crypto from 'node:crypto';
import prisma from '../db/prisma.js';
import { extractSiteContent } from './semanticExtractor.js';
import logger from '../logger.js';

const STATE_VERSION = 1;

function normalizeContent(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('tr')
    .replace(/\s+/g, ' ')
    .trim();
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizedDocuments(content) {
  const documents = Array.isArray(content?.documents) && content.documents.length
    ? content.documents
    : [{
        url: content?.pages?.[0] || '',
        title: content?.title || '',
        description: content?.description || '',
        text: content?.text || '',
      }];
  const byUrl = new Map();
  for (const document of documents) {
    let url;
    try {
      url = new URL(document?.url).toString();
    } catch {
      continue;
    }
    const normalized = normalizeContent([
      document?.title,
      document?.description,
      document?.text,
    ].filter(Boolean).join('\n'));
    if (!normalized) continue;
    byUrl.set(url, {
      url,
      hash: sha256(normalized),
      bytes: Buffer.byteLength(normalized),
    });
  }
  return [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url));
}

export function buildSiteContentState(content, scannedAt = new Date()) {
  const pages = normalizedDocuments(content);
  if (!pages.length) throw new Error('content monitor: hash üretilecek website içeriği yok.');
  return {
    version: STATE_VERSION,
    aggregateHash: sha256(pages.map((page) => `${page.url}:${page.hash}`).join('\n')),
    pages,
    sitemapUrls: (Array.isArray(content?.sitemapUrls) ? content.sitemapUrls : [])
      .filter((url) => typeof url === 'string')
      .slice(0, 12),
    scannedAt: scannedAt.toISOString(),
  };
}

function previousPages(state) {
  return new Map(
    (Array.isArray(state?.pages) ? state.pages : [])
      .filter((page) => page?.url && page?.hash)
      .map((page) => [page.url, page.hash])
  );
}

export function diffSiteContent(previousState, currentState) {
  const before = previousPages(previousState);
  const after = previousPages(currentState);
  const addedPages = [];
  const changedPages = [];
  const removedPages = [];

  for (const [url, hash] of after) {
    if (!before.has(url)) addedPages.push(url);
    else if (before.get(url) !== hash) changedPages.push(url);
  }
  for (const url of before.keys()) {
    if (!after.has(url)) removedPages.push(url);
  }
  return {
    changed: previousState?.aggregateHash !== currentState.aggregateHash,
    addedPages,
    changedPages,
    removedPages,
  };
}

export async function saveTenantContentState(tenantId, content, {
  scannedAt = new Date(),
  markChanged = false,
} = {}) {
  if (content?.discoveryError) {
    throw new Error(`content monitor: sitemap keşfi eksik (${content.discoveryError})`);
  }
  if (Array.isArray(content?.failedPages) && content.failedPages.length) {
    throw new Error(`content monitor: ${content.failedPages.length} sayfa taranamadı`);
  }
  const state = buildSiteContentState(content, scannedAt);
  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      siteContentHash: state.aggregateHash,
      siteContentState: state,
      siteContentScannedAt: scannedAt,
      ...(markChanged ? { siteContentChangedAt: scannedAt } : {}),
    },
  });
  return state;
}

/**
 * @returns {Promise<{status:string,changed:boolean,hash?:string,diff?:object,error?:string}>}
 */
export async function monitorTenantContent(tenantId, {
  extractFn = extractSiteContent,
  refreshSignals,
  enqueueBoost,
  now = () => new Date(),
} = {}) {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        url: true,
        workspaceId: true,
        siteContentHash: true,
        siteContentState: true,
      },
    });
    if (!tenant?.url) return { status: 'skipped', changed: false };

    const scannedAt = now();
    const content = await extractFn(tenant.url);
    if (content?.discoveryError) {
      throw new Error(`content monitor: sitemap keşfi eksik (${content.discoveryError})`);
    }
    if (Array.isArray(content?.failedPages) && content.failedPages.length) {
      throw new Error(`content monitor: ${content.failedPages.length} sayfa taranamadı`);
    }
    const state = buildSiteContentState(content, scannedAt);
    const previousHash = tenant.siteContentHash || tenant.siteContentState?.aggregateHash || null;
    if (
      previousHash
      && Array.isArray(tenant.siteContentState?.sitemapUrls)
      && tenant.siteContentState.sitemapUrls.length
      && !state.sitemapUrls.length
    ) {
      throw new Error('content monitor: önceki sitemap bu taramada doğrulanamadı');
    }
    const diff = diffSiteContent(tenant.siteContentState, state);

    if (!previousHash) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          siteContentHash: state.aggregateHash,
          siteContentState: state,
          siteContentScannedAt: scannedAt,
        },
      });
      logger.info('[content-monitor] ilk baz çizgi kaydedildi', { tenantId, pages: state.pages.length });
      return { status: 'baseline', changed: false, hash: state.aggregateHash, diff };
    }

    if (previousHash === state.aggregateHash) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: { siteContentState: state, siteContentScannedAt: scannedAt },
      });
      return { status: 'unchanged', changed: false, hash: state.aggregateHash, diff };
    }

    if (typeof enqueueBoost !== 'function') {
      throw new Error('content monitor: değişiklik için enqueueBoost gerekli.');
    }
    let signalRefresh = null;
    if (typeof refreshSignals === 'function') {
      try {
        signalRefresh = await refreshSignals({ tenantId: tenant.id, content, diff });
      } catch (err) {
        signalRefresh = { error: String(err?.message || err).slice(0, 240) };
        logger.warn('[content-monitor] website değişti fakat bağlı sinyaller tam yenilenemedi', {
          tenantId,
          error: err.message,
        });
      }
    }
    await enqueueBoost({
      tenantId: tenant.id,
      workspaceId: tenant.workspaceId,
      source: 'CONTENT_CHANGE',
      context: {
        reason: 'website-content-changed',
        previousContentHash: previousHash,
        siteContentHash: state.aggregateHash,
        addedPages: diff.addedPages,
        changedPages: diff.changedPages,
        removedPages: diff.removedPages,
        ...(signalRefresh ? { signalRefresh } : {}),
      },
    });

    // Yeni hash burada ilerletilmez. Asset worker başarıyla tamamlandığında
    // saveTenantContentState() baz çizgiyi günceller; worker başarısızsa sonraki
    // heartbeat aynı değişikliği yeniden deneyebilir.
    await prisma.tenant
      .update({
        where: { id: tenant.id },
        data: { siteContentScannedAt: scannedAt, siteContentChangedAt: scannedAt },
      })
      .catch((err) => {
        logger.warn('[content-monitor] Boost kuyruğa alındı fakat tarama zamanı yazılamadı', {
          tenantId,
          error: err.message,
        });
      });
    logger.info('[content-monitor] website değişti -> Boost kuyruğa alındı', {
      tenantId,
      added: diff.addedPages.length,
      changed: diff.changedPages.length,
      removed: diff.removedPages.length,
    });
    return { status: 'boost-enqueued', changed: true, hash: state.aggregateHash, diff };
  } catch (err) {
    logger.warn('[content-monitor] tarama/değişiklik kontrolü atlandı', { tenantId, error: err.message });
    return { status: 'failed', changed: false, error: err.message };
  }
}

export default { buildSiteContentState, diffSiteContent, saveTenantContentState, monitorTenantContent };
