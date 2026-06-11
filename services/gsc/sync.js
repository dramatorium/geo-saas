/**
 * Tenant GSC index senkronu — manuel uç (gscController.gscSync) ve haftalık
 * ajan (agentHeartbeat) AYNI mantığı paylaşır. FIRLATMAZ: { ok, reason } döner
 * (ajan döngüsünü bozmamak için). Sonuç + hata DB'ye (GscConnection) yazılır.
 */

import prisma from '../db/prisma.js';
import { isEncryptionConfigured, decryptSecret } from '../crypto/secretBox.js';
import { isOAuthConfigured } from './oauth.js';
import * as gsc from './client.js';
import { discoverSitemap } from '../boost/sitemap.js';
import logger from '../logger.js';

/** OAuth + şifreleme birlikte yapılandırıldı mı? */
export function gscConfigured() {
  return isOAuthConfigured() && isEncryptionConfigured();
}

/**
 * Bir tenant'ın index + Search Analytics durumunu GSC'den çek + GscConnection'a yaz.
 * @returns {Promise<{ok:boolean, reason?:string, error?:string, summary?:object}>}
 */
export async function syncTenantGscIndex(tenantId, {
  prismaClient = prisma,
  configured = gscConfigured,
  decrypt = decryptSecret,
  discoverFn = discoverSitemap,
  fetchSummary = gsc.fetchGscSummary,
} = {}) {
  if (!configured()) return { ok: false, reason: 'not_configured' };

  const conn = await prismaClient.gscConnection.findUnique({ where: { tenantId } });
  if (!conn) return { ok: false, reason: 'not_connected' };
  if (!conn.propertyUrl) return { ok: false, reason: 'no_property' };

  const tenant = await prismaClient.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant?.url) return { ok: false, reason: 'no_tenant_url' };

  let discovered = { sitemapUrls: [], pageUrls: [] };
  let discoveryError = null;
  try {
    discovered = await discoverFn(tenant.url, { maxUrls: 20 });
  } catch (err) {
    discoveryError = String(err?.message || err).slice(0, 240);
    logger.warn('[gsc] sitemap keşfi başarısız, ana sayfa denetlenecek', { tenantId, error: discoveryError });
  }
  const urls = gsc.tenantInspectionUrls(tenant, discovered.pageUrls, 10);

  try {
    const refreshToken = decrypt(conn.refreshTokenEnc);
    const summary = await fetchSummary({
      refreshToken,
      siteUrl: conn.propertyUrl,
      urls,
      targetQueries: tenant.trackedQueries || [],
    });
    const inspectedUrls = Array.isArray(summary.inspections)
      ? summary.inspections.map((item) => item?.url).filter(Boolean)
      : urls;
    summary.sitemap = {
      discovered: Array.isArray(discovered.pageUrls) ? discovered.pageUrls.length : 0,
      inspected: inspectedUrls.length,
      inspectedUrls,
      sitemapUrls: Array.isArray(discovered.sitemapUrls) ? discovered.sitemapUrls.slice(0, 8) : [],
      ...(discoveryError ? { discoveryError } : {}),
    };
    if (summary.searchPerformance?.error && conn.lastResult?.searchPerformance && !conn.lastResult.searchPerformance.error) {
      summary.searchPerformance = {
        ...conn.lastResult.searchPerformance,
        syncError: summary.searchPerformance.error,
      };
    }
    await prismaClient.gscConnection.update({
      where: { tenantId },
      data: { lastResult: summary, lastSyncedAt: new Date(), status: 'CONNECTED', lastError: null },
    });
    return { ok: true, summary };
  } catch (err) {
    const error = (err.message || 'bilinmeyen hata').slice(0, 240);
    await prismaClient.gscConnection
      .update({ where: { tenantId }, data: { lastSyncedAt: new Date(), status: 'ERROR', lastError: error } })
      .catch(() => {});
    logger.warn('[gsc] tenant senkron hatası', { tenantId, error });
    return { ok: false, reason: 'error', error };
  }
}

export default { gscConfigured, syncTenantGscIndex };
