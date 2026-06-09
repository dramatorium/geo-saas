/**
 * Tenant GSC index senkronu — manuel uç (gscController.gscSync) ve haftalık
 * ajan (agentHeartbeat) AYNI mantığı paylaşır. FIRLATMAZ: { ok, reason } döner
 * (ajan döngüsünü bozmamak için). Sonuç + hata DB'ye (GscConnection) yazılır.
 */

import prisma from '../db/prisma.js';
import { isEncryptionConfigured, decryptSecret } from '../crypto/secretBox.js';
import { isOAuthConfigured } from './oauth.js';
import * as gsc from './client.js';
import logger from '../logger.js';

/** OAuth + şifreleme birlikte yapılandırıldı mı? */
export function gscConfigured() {
  return isOAuthConfigured() && isEncryptionConfigured();
}

/**
 * Bir tenant'ın index durumunu GSC'den çek + GscConnection'a yaz.
 * @returns {Promise<{ok:boolean, reason?:string, error?:string, summary?:object}>}
 */
export async function syncTenantGscIndex(tenantId) {
  if (!gscConfigured()) return { ok: false, reason: 'not_configured' };

  const conn = await prisma.gscConnection.findUnique({ where: { tenantId } });
  if (!conn) return { ok: false, reason: 'not_connected' };
  if (!conn.propertyUrl) return { ok: false, reason: 'no_property' };

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const urls = gsc.tenantInspectionUrls(tenant);

  try {
    const refreshToken = decryptSecret(conn.refreshTokenEnc);
    const summary = await gsc.fetchIndexSummary({ refreshToken, siteUrl: conn.propertyUrl, urls });
    await prisma.gscConnection.update({
      where: { tenantId },
      data: { lastResult: summary, lastSyncedAt: new Date(), status: 'CONNECTED', lastError: null },
    });
    return { ok: true, summary };
  } catch (err) {
    const error = (err.message || 'bilinmeyen hata').slice(0, 240);
    await prisma.gscConnection
      .update({ where: { tenantId }, data: { lastSyncedAt: new Date(), status: 'ERROR', lastError: error } })
      .catch(() => {});
    logger.warn('[gsc] tenant senkron hatası', { tenantId, error });
    return { ok: false, reason: 'error', error };
  }
}

export default { gscConfigured, syncTenantGscIndex };
