/**
 * Edge API key management.
 *
 * Routes are authenticated and tenant-access checked in routes/edge.js.
 */

import { AppError } from '../middleware/errorHandler.js';
import prisma from '../services/db/prisma.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createEdgeApiKey,
  listEdgeApiKeys,
  revokeEdgeApiKey,
} from '../services/edgeApiKeys.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Takip edilen + deploy edilen zip'i serve et (public/downloads). Eski
// `wp-plugin/geo-saas-injector.zip` `.gitignore`'da → deploy GÜNCELLEMEZ ve
// stale (v1.6.0) kalırdı; o yüzden panelin indirdiği güncel zip'e işaret et.
const WORDPRESS_INJECTOR_ZIP = path.join(__dirname, '..', 'public', 'downloads', 'geo-saas-injector.zip');

async function assertTenantExists(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
}

export async function createTenantEdgeKey(req, res) {
  const tenantId = req.params.tenantId;
  await assertTenantExists(tenantId);
  const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
  const { rawKey, key } = await createEdgeApiKey(tenantId, label);

  res.status(201).json({
    error: false,
    key,
    rawKey,
    note: 'Bu anahtar yalnızca bir kez gösterilir; sadece hash saklanır.',
  });
}

export async function listTenantEdgeKeys(req, res) {
  await assertTenantExists(req.params.tenantId);
  const keys = await listEdgeApiKeys(req.params.tenantId);
  res.status(200).json({ error: false, count: keys.length, keys });
}

export async function revokeTenantEdgeKey(req, res) {
  await assertTenantExists(req.params.tenantId);
  const key = await revokeEdgeApiKey(req.params.tenantId, req.params.keyId);
  if (!key) throw new AppError('Edge API anahtarı bulunamadı.', 404);
  res.status(200).json({ error: false, key });
}

export function downloadWordpressInjector(req, res) {
  return res.download(WORDPRESS_INJECTOR_ZIP, 'geo-saas-injector.zip');
}

export default { createTenantEdgeKey, listTenantEdgeKeys, revokeTenantEdgeKey, downloadWordpressInjector };
