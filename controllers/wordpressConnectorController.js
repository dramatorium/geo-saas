/** Connector v2 HTTP boundary. Authentication remains in the shared edge-key guard. */

import { AppError } from '../middleware/errorHandler.js';
import { assertEdgeAccess } from './edgeController.js';
import {
  getConnectorManifest,
  saveDeploymentReceipt,
  verifyConnectorSignature,
} from '../services/wordpress/connector.js';

function headerValue(req, name) {
  const value = req?.headers?.[name]
    ?? (typeof req?.get === 'function' ? req.get(name) : undefined);
  return Array.isArray(value) ? value[0] : value;
}

function quoteEtag(revision) {
  return `"${revision}"`;
}

function etagMatches(value, etag) {
  return String(value || '').split(',').some((candidate) => {
    const normalized = candidate.trim().replace(/^W\//i, '');
    return normalized === '*' || normalized === etag;
  });
}

async function authorizeSignedConnector(req, tenantId) {
  const auth = await assertEdgeAccess(req, tenantId);
  await verifyConnectorSignature(req, { tenantId, edgeKeyId: auth.keyId });
  return auth;
}

/** GET /api/{v1/}edge/connector/:tenantId/manifest */
export async function edgeWordpressConnectorManifestHandler(req, res) {
  const { tenantId } = req.params;
  await authorizeSignedConnector(req, tenantId);
  const manifest = await getConnectorManifest(tenantId);
  const etag = quoteEtag(manifest.revision);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (etagMatches(headerValue(req, 'if-none-match'), etag)) return res.status(304).send();
  return res.status(200).json(manifest);
}

/** POST /api/{v1/}edge/connector/:tenantId/deployments/:boostRunId/receipt */
export async function edgeWordpressDeploymentReceiptHandler(req, res) {
  const { tenantId, boostRunId } = req.params;
  await authorizeSignedConnector(req, tenantId);

  const idempotencyHeader = headerValue(req, 'x-okami-idempotency-key');
  if (!idempotencyHeader) {
    throw new AppError('x-okami-idempotency-key başlığı gerekli.', 400, {
      code: 'CONNECTOR_IDEMPOTENCY_REQUIRED',
    });
  }
  const result = await saveDeploymentReceipt({
    tenantId,
    boostRunId,
    body: req.body,
    idempotencyKeyHeader: idempotencyHeader,
  });
  return res.status(result.replayed ? 200 : 201).json(result);
}

export default {
  edgeWordpressConnectorManifestHandler,
  edgeWordpressDeploymentReceiptHandler,
};
