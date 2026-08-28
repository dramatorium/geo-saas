/**
 * WordPress Connector v2 server core.
 *
 * Security contract:
 *   METHOD\nPATH\nTIMESTAMP\nNONCE\nCANONICAL_JSON_BODY
 * is authenticated with HMAC-SHA256 using the tenant-scoped raw edge key.
 * The raw key and signature are never persisted. A tenant-salted nonce hash is
 * persisted so a valid signed request cannot be replayed inside its time window.
 *
 * ⚠️⚠️ DELEGE ADI `wordPressInstallation`, BÜYÜK `P` İLE (2026-08-28 düzeltmesi).
 *    Beş çağrı `prisma.wordpressInstallation` (küçük `p`) yazıyordu ve üretilen
 *    istemcide o ad YOK: Prisma delege adını model adının yalnız İLK harfini
 *    küçülterek türetiyor, yani `WordPressInstallation` -> `wordPressInstallation`.
 *    Ölçüldü: `node_modules/.prisma/client/index.d.ts` içinde
 *    `get wordPressInstallation()` var, küçük `p`li delege hiç yok (küçük `p`li
 *    eşleşmeler Tenant üzerindeki `wordpressInstallations` İLİŞKİ alanı).
 *    Sonuç: makbuz ucu üretimde HER çağrıda `Cannot read properties of
 *    undefined` verip 500 dönüyordu ve `WordPressInstallation` tablosuna tek
 *    satır yazılmıyordu.
 *    ⚠️ NEDEN GÖRÜNMEDİ: `test/helpers/fakePrisma.js` iki adı da kayıtlı
 *       tutuyordu (hayalet girdi kaldırıldı) ve test yanlış adı doğruluyordu.
 *       Nöbetçi: `test/sahte-prisma-sapmasi.test.js`.
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const CONNECTOR_PROTOCOL_VERSION = 2;
export const CONNECTOR_SIGNATURE_WINDOW_MS = 5 * 60 * 1000;

const CONTENT_TYPES = {
  JSON_LD: 'text/html; charset=utf-8',
  LLMS_TXT: 'text/markdown; charset=utf-8',
  META_TAGS: 'application/json; charset=utf-8',
};

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

/** RFC-8785-inspired JSON canonical form: recursive object-key sorting. */
export function canonicalJson(value) {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Canonical JSON sonlu sayılar gerektirir.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.some((key) => !/^[\x20-\x7e]+$/.test(key))) {
      throw new TypeError('Canonical JSON object keys must be printable ASCII.');
    }
    return `{${keys.sort().map((key) => (
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`
    )).join(',')}}`;
  }
  throw new TypeError('Canonical JSON yalnız JSON değerlerini kabul eder.');
}

export function connectorRequestPath(req) {
  const raw = String(req?.originalUrl || req?.url || req?.path || '/');
  if (/^https?:\/\//i.test(raw)) return new URL(raw).pathname || '/';
  return raw.split('?')[0].split('#')[0] || '/';
}

export function canonicalConnectorRequest({ method, path, timestamp, nonce, body = {} }) {
  return [
    String(method || 'GET').toUpperCase(),
    String(path || '/'),
    String(timestamp),
    String(nonce),
    canonicalJson(body ?? {}),
  ].join('\n');
}

/** Public helper so the WordPress implementation and contract tests share the exact algorithm. */
export function signConnectorRequest({ rawKey, method, path, timestamp, nonce, body = {} }) {
  return crypto
    .createHmac('sha256', String(rawKey || '').trim())
    .update(canonicalConnectorRequest({ method, path, timestamp, nonce, body }), 'utf8')
    .digest('hex');
}

function headerValue(req, name) {
  const fromMap = req?.headers?.[name];
  const value = fromMap === undefined && typeof req?.get === 'function' ? req.get(name) : fromMap;
  return Array.isArray(value) ? value[0] : value;
}

function timestampMillis(raw) {
  const value = String(raw || '');
  if (!/^\d{10}(?:\d{3})?$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return null;
  return value.length === 10 ? number * 1000 : number;
}

function signaturesEqual(actual, expected) {
  if (!/^[a-f0-9]{64}$/i.test(String(actual || ''))) return false;
  const left = Buffer.from(String(actual).toLowerCase(), 'hex');
  const right = Buffer.from(expected, 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Verifies freshness + HMAC, then atomically reserves the nonce in Postgres.
 * `assertEdgeAccess` must run first and its `keyId` must be passed here.
 */
export async function verifyConnectorSignature(req, {
  tenantId,
  edgeKeyId,
  now = Date.now(),
} = {}) {
  const rawKey = String(headerValue(req, 'x-edge-key') || '').trim();
  const timestamp = String(headerValue(req, 'x-okami-timestamp') || '');
  const nonce = String(headerValue(req, 'x-okami-nonce') || '');
  const signature = String(headerValue(req, 'x-okami-signature') || '');

  if (!rawKey || !timestamp || !nonce || !signature) {
    throw new AppError('İmzalı connector başlıkları eksik.', 401, {
      code: 'CONNECTOR_SIGNATURE_REQUIRED',
    });
  }
  if (!/^[A-Za-z0-9._~-]{16,128}$/.test(nonce)) {
    throw new AppError('Connector nonce geçersiz.', 401, { code: 'CONNECTOR_NONCE_INVALID' });
  }

  const requestTime = timestampMillis(timestamp);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (requestTime === null || !Number.isFinite(nowMs)
    || Math.abs(nowMs - requestTime) > CONNECTOR_SIGNATURE_WINDOW_MS) {
    throw new AppError('Connector imzasının zaman damgası geçersiz veya süresi dolmuş.', 401, {
      code: 'CONNECTOR_TIMESTAMP_INVALID',
    });
  }

  const method = String(req?.method || 'GET').toUpperCase();
  const path = connectorRequestPath(req);
  const body = method === 'GET' || method === 'HEAD' ? {} : (req?.body ?? {});
  let expected;
  try {
    expected = signConnectorRequest({ rawKey, method, path, timestamp, nonce, body });
  } catch {
    throw new AppError('Connector istek gövdesi imzalanabilir JSON değil.', 400, {
      code: 'CONNECTOR_BODY_INVALID',
    });
  }
  if (!signaturesEqual(signature, expected)) {
    throw new AppError('Connector imzası doğrulanamadı.', 401, {
      code: 'CONNECTOR_SIGNATURE_INVALID',
    });
  }

  const nowDate = new Date(nowMs);
  const nonceHash = sha256(`${tenantId}\0${nonce}`);
  // Sampled GC avoids turning every five-minute poll into a global DELETE.
  // Nonces are random, so this runs roughly once per 128 signed requests.
  if (Number.parseInt(nonceHash.slice(0, 2), 16) < 2) {
    await prisma.wpConnectorNonce.deleteMany({ where: { expiresAt: { lte: nowDate } } });
  }
  try {
    await prisma.wpConnectorNonce.create({
      data: {
        tenantId,
        edgeKeyId,
        nonceHash,
        method,
        path,
        expiresAt: new Date(requestTime + CONNECTOR_SIGNATURE_WINDOW_MS),
      },
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      throw new AppError('Bu connector isteği daha önce işlendi.', 409, {
        code: 'CONNECTOR_NONCE_REPLAY',
      });
    }
    throw err;
  }

  return { method, path, timestamp, nonceHash };
}

export function normalizeConnectorOrigin(value) {
  let parsed;
  try {
    parsed = new URL(String(value || ''));
  } catch {
    throw new AppError('WordPress origin geçersiz.', 400, { code: 'CONNECTOR_ORIGIN_INVALID' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new AppError('WordPress origin geçersiz.', 400, { code: 'CONNECTOR_ORIGIN_INVALID' });
  }
  return parsed.origin.toLowerCase();
}

function assetDescriptor(asset, { includeContent = false } = {}) {
  const content = typeof asset?.content === 'string' ? asset.content : null;
  const version = Number(asset?.version);
  if (!asset?.assetType || content === null || !Number.isInteger(version) || version < 0) return null;
  const result = {
    assetType: String(asset.assetType),
    version,
    bytes: Buffer.byteLength(content, 'utf8'),
    sha256: sha256(content),
  };
  if (includeContent) {
    result.contentType = CONTENT_TYPES[result.assetType] || 'text/plain; charset=utf-8';
    result.content = content;
  }
  return result;
}

function describeAssets(assets, options) {
  return (Array.isArray(assets) ? assets : [])
    .map((asset) => assetDescriptor(asset, options))
    .filter(Boolean)
    .sort((a, b) => a.assetType.localeCompare(b.assetType));
}

function assetStateKey(assets) {
  return canonicalJson(describeAssets(assets));
}

export function computeConnectorRevision({ tenantId, origin, boostRunId = null, assets }) {
  return sha256(canonicalJson({
    protocolVersion: CONNECTOR_PROTOCOL_VERSION,
    tenantId,
    origin,
    boostRunId,
    assets: describeAssets(assets),
  }));
}

function publicBoost(run) {
  if (!run) return null;
  return {
    id: run.id,
    status: run.status,
    source: run.source,
    createdAt: run.createdAt,
  };
}

/** Builds a deterministic, secret-free manifest from current public assets. */
export async function getConnectorManifest(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, url: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const origin = normalizeConnectorOrigin(tenant.url);
  const currentAssets = await prisma.assetCache.findMany({ where: { tenantId } });
  const assets = describeAssets(currentAssets, { includeContent: true });

  // A Boost is relevant only when its immutable after-snapshot is exactly the
  // state being served. This prevents a late receipt from being attached to a
  // newer or manually changed asset set.
  const currentState = assetStateKey(currentAssets);
  const recentRuns = await prisma.boostRun.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      status: true,
      source: true,
      createdAt: true,
      afterAssets: true,
    },
  });
  const latestBoostRun = recentRuns.find((run) => (
    assetStateKey(run.afterAssets) === currentState
  )) || null;
  const boostRunId = latestBoostRun?.id || null;
  const revision = computeConnectorRevision({ tenantId, origin, boostRunId, assets: currentAssets });

  return {
    protocolVersion: CONNECTOR_PROTOCOL_VERSION,
    tenantId,
    canonicalOrigin: origin,
    origin, // backwards-compatible alias; both values are public and identical
    revision,
    boostRunId,
    latestBoostRun: publicBoost(latestBoostRun),
    assets,
  };
}

function requiredText(value, field, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > max || /[\u0000-\u001f]/.test(text)) {
    throw new AppError(`${field} geçersiz.`, 400, { code: 'CONNECTOR_RECEIPT_INVALID', field });
  }
  return text;
}

function optionalVersion(value, field) {
  if (value === undefined || value === null || value === '') return null;
  return requiredText(value, field, 64);
}

function receiptAssets(value) {
  if (!Array.isArray(value) || value.length > 10) {
    throw new AppError('Receipt asset listesi geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'assets',
    });
  }
  const seen = new Set();
  return value.map((asset) => {
    if (!isPlainObject(asset)) {
      throw new AppError('Receipt asset kaydı geçersiz.', 400, { code: 'CONNECTOR_RECEIPT_INVALID' });
    }
    const assetType = requiredText(asset.assetType, 'assets.assetType', 40);
    if (seen.has(assetType)) {
      throw new AppError('Receipt içinde yinelenen asset türü var.', 400, {
        code: 'CONNECTOR_RECEIPT_INVALID',
      });
    }
    seen.add(assetType);
    if (!Number.isInteger(asset.version) || asset.version < 0
      || !Number.isInteger(asset.bytes) || asset.bytes < 0
      || !/^[a-f0-9]{64}$/i.test(String(asset.sha256 || ''))
      || asset.status !== 'STORED') {
      throw new AppError('Receipt asset özeti geçersiz.', 400, {
        code: 'CONNECTOR_RECEIPT_INVALID',
        field: `assets.${assetType}`,
      });
    }
    return {
      assetType,
      version: asset.version,
      bytes: asset.bytes,
      sha256: String(asset.sha256).toLowerCase(),
      status: asset.status,
    };
  }).sort((a, b) => a.assetType.localeCompare(b.assetType));
}

function receiptCapabilities(value) {
  if (!isPlainObject(value)) {
    throw new AppError('Receipt capabilities geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'capabilities',
    });
  }
  const entries = Object.entries(value);
  if (entries.length > 30 || entries.some(([key, enabled]) => (
    !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(key) || typeof enabled !== 'boolean'
  ))) {
    throw new AppError('Receipt capabilities geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'capabilities',
    });
  }
  return Object.fromEntries(entries.sort(([left], [right]) => left.localeCompare(right)));
}

function parseStoredAt(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new AppError('storedAt geçersiz.', 400, { code: 'CONNECTOR_RECEIPT_INVALID' });
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    throw new AppError('storedAt geçerli ISO-8601 biçiminde olmalı.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'storedAt',
    });
  }
  const skewMs = parsed.getTime() - Date.now();
  if (skewMs > CONNECTOR_SIGNATURE_WINDOW_MS || skewMs < -(90 * 24 * 60 * 60 * 1000)) {
    throw new AppError('storedAt makul zaman penceresinin dışında.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'storedAt',
    });
  }
  return parsed;
}

function normalizeReceiptBody(body) {
  if (!isPlainObject(body)) {
    throw new AppError('Connector receipt gövdesi geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
    });
  }
  if (!isPlainObject(body.plugin) || !isPlainObject(body.capabilities)
    || !isPlainObject(body.diagnostics)) {
    throw new AppError('Connector receipt nesneleri eksik.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
    });
  }
  const idempotencyKey = requiredText(body.idempotencyKey, 'idempotencyKey', 128);
  if (!/^[A-Za-z0-9._~-]{16,128}$/.test(idempotencyKey)) {
    throw new AppError('idempotencyKey geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'idempotencyKey',
    });
  }
  if (body.status !== 'STORED') {
    throw new AppError('Yalnız STORED deployment receipt kabul edilir.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'status',
    });
  }
  if (typeof body.diagnostics.cachePurged !== 'boolean'
    || !Array.isArray(body.diagnostics.seoPlugins)
    || body.diagnostics.seoPlugins.length > 30
    || body.diagnostics.seoPlugins.some((item) => typeof item !== 'string' || item.length > 120)) {
    throw new AppError('Receipt diagnostics geçersiz.', 400, {
      code: 'CONNECTOR_RECEIPT_INVALID',
      field: 'diagnostics',
    });
  }
  return {
    idempotencyKey,
    status: body.status,
    origin: normalizeConnectorOrigin(body.siteUrl),
    revision: requiredText(body.revision, 'revision', 128),
    assets: receiptAssets(body.assets),
    installation: {
      instanceId: requiredText(body.installationId, 'installationId', 128),
      pluginVersion: optionalVersion(body.plugin.version, 'plugin.version'),
      wordpressVersion: optionalVersion(body.plugin.wpVersion, 'plugin.wpVersion'),
      phpVersion: optionalVersion(body.plugin.phpVersion, 'plugin.phpVersion'),
    },
    capabilities: receiptCapabilities(body.capabilities),
    diagnostics: {
      cachePurged: body.diagnostics.cachePurged,
      seoPlugins: body.diagnostics.seoPlugins.map((item) => item.trim()).filter(Boolean),
    },
    storedAt: parseStoredAt(body.storedAt),
  };
}

function publicInstallation(installation) {
  return {
    id: installation.id,
    instanceId: installation.instanceId,
    tenantId: installation.tenantId,
    origin: installation.origin,
    pluginVersion: installation.pluginVersion,
    wordpressVersion: installation.wordpressVersion,
    phpVersion: installation.phpVersion,
    lastSeenAt: installation.lastSeenAt,
  };
}

function publicReceipt(receipt) {
  return {
    id: receipt.id,
    tenantId: receipt.tenantId,
    installationId: receipt.installationId,
    boostRunId: receipt.boostRunId,
    idempotencyKey: receipt.idempotencyKey,
    protocolVersion: receipt.protocolVersion,
    revision: receipt.revision,
    origin: receipt.origin,
    status: receipt.status,
    assets: receipt.assets,
    capabilities: receipt.capabilities,
    diagnostics: receipt.diagnostics,
    storedAt: receipt.storedAt,
    receivedAt: receipt.receivedAt,
  };
}

/**
 * Persists an immutable receipt. Same canonical body => idempotent success;
 * any different body for the already receipted Boost => 409 conflict.
 */
export async function saveDeploymentReceipt({ tenantId, boostRunId, body, idempotencyKeyHeader = null }) {
  const normalized = normalizeReceiptBody(body);
  if (idempotencyKeyHeader !== null
    && String(idempotencyKeyHeader).trim() !== normalized.idempotencyKey) {
    throw new AppError('Idempotency başlığı ve gövdesi eşleşmiyor.', 400, {
      code: 'CONNECTOR_IDEMPOTENCY_MISMATCH',
    });
  }

  // Resolve an already committed exact retry before consulting mutable
  // tenant/run/origin state. This covers a lost HTTP response even after a
  // later site or desired-state change.
  const requestHash = sha256(canonicalJson(body));
  const byIdempotencyKey = await prisma.wpDeploymentReceipt.findUnique({
    where: { idempotencyKey: normalized.idempotencyKey },
  });
  if (byIdempotencyKey) {
    if (byIdempotencyKey.tenantId === tenantId
      && byIdempotencyKey.boostRunId === boostRunId
      && byIdempotencyKey.requestHash === requestHash) {
      const installation = await prisma.wordPressInstallation.findUnique({
        where: { id: byIdempotencyKey.installationId },
      });
      return {
        replayed: true,
        receipt: publicReceipt(byIdempotencyKey),
        installation: publicInstallation(installation),
      };
    }
    throw new AppError('Idempotency anahtarı farklı bir receipt için kullanılmış.', 409, {
      code: 'CONNECTOR_IDEMPOTENCY_CONFLICT',
    });
  }

  const [tenant, run, currentAssets] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, url: true } }),
    prisma.boostRun.findFirst({ where: { id: boostRunId, tenantId } }),
    prisma.assetCache.findMany({ where: { tenantId } }),
  ]);
  if (!tenant || !run) throw new AppError('Connector deployment bulunamadı.', 404);

  const tenantOrigin = normalizeConnectorOrigin(tenant.url);
  if (normalized.origin !== tenantOrigin) {
    throw new AppError('Receipt origin tenant sitesiyle eşleşmiyor.', 403, {
      code: 'CONNECTOR_ORIGIN_MISMATCH',
    });
  }

  const existingReceipt = await prisma.wpDeploymentReceipt.findUnique({ where: { boostRunId } });
  if (existingReceipt) {
    throw new AppError('Bu Boost için farklı bir deployment receipt zaten var.', 409, {
      code: 'CONNECTOR_RECEIPT_CONFLICT',
    });
  }

  const expectedAssets = describeAssets(run.afterAssets);
  const reportedAssets = normalized.assets.map(({ status: _status, ...asset }) => asset);
  if (canonicalJson(reportedAssets) !== canonicalJson(expectedAssets)) {
    throw new AppError('Receipt asset hashleri Boost snapshot ile eşleşmiyor.', 409, {
      code: 'CONNECTOR_ASSET_MISMATCH',
    });
  }
  if (assetStateKey(currentAssets) !== assetStateKey(run.afterAssets)) {
    throw new AppError('Bu deployment güncel connector varlıklarının gerisinde kaldı.', 409, {
      code: 'CONNECTOR_STALE_DEPLOYMENT',
    });
  }
  const expectedRevision = computeConnectorRevision({
    tenantId,
    origin: tenantOrigin,
    boostRunId: run.id,
    assets: run.afterAssets,
  });
  if (normalized.revision !== expectedRevision) {
    throw new AppError('Receipt revision güncel Boost ile eşleşmiyor.', 409, {
      code: 'CONNECTOR_REVISION_MISMATCH',
      expectedRevision,
    });
  }

  /* ⚠️⚠️ DURUM KAPISI YOK, BİLEREK (2026-08-28). Burada `RECEIPT_RUN_STATUSES`
     adında bir küme ve `CONNECTOR_RUN_NOT_RECEIPTABLE` kodu vardı; küme
     `BoostRunStatus` enum'unun BEŞ değerinin BEŞİNİ de içeriyordu, yani kapı
     hiçbir girdide tetiklenemiyordu ve o hata kodu üretimde asla dönmüyordu.
     Ölçüldü: koşul `if (false && ...)` yapıldığında tüm süit yeşil kaldı.
     Kapıyı DARALTMAK denendi ve reddedildi, çünkü beş durumun beşi de meşru:
       · GENERATED  -> normal akış (WordPress üretilmiş anlık görüntüyü uyguluyor)
       · DEPLOYED   -> yeniden uygulama (önbellek temizliği, çoklu sunucu)
       · VERIFIED   -> aynı şekilde yeniden uygulama
       · FAILED     -> canlı doğrulayıcı yavaş/kapalı WordPress'ten ÖNCE koşmuş
                       olabilir; anlık görüntü hâlâ güncelse geç uygulama geçerli
       · ROLLED_BACK-> geri alma manifesti YETKİLİ manifesttir (boş anlık görüntü
                       de bir istenen durumdur), `test/wordpress-connector.test.js`
                       bunu ayrıca sınıyor
     Bu yüzden doğruluk durumdan DEĞİL, yukarıdaki üç sıkı kontrolden geliyor:
     revision eşleşmesi + varlık hash'lerinin Boost anlık görüntüsüyle
     eşleşmesi + `assetStateKey` bayatlık kontrolü. Üçü de bu satırın ÜSTÜNDE
     ve atlanamıyor.
     ⚠️ Yeni bir `BoostRunStatus` eklenirse bu karar YENİDEN değerlendirilmeli:
        `test/wordpress-connector.test.js` -> "makbuzda DURUM KAPISI YOK" testi
        enum'u şemadan okuyup sayıyor ve beş durumun beşi için de makbuzu
        gerçekten gönderiyor, yani sessizce geri konan bir kapı orada kırmızı
        verir. */

  const instance = await prisma.wordPressInstallation.findUnique({
    where: { instanceId: normalized.installation.instanceId },
  });
  if (instance && instance.tenantId !== tenantId) {
    throw new AppError('WordPress installation başka bir tenant ile eşleşiyor.', 409, {
      code: 'CONNECTOR_INSTALLATION_CONFLICT',
    });
  }

  const now = new Date();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const installation = instance
        ? await tx.wordPressInstallation.update({
          where: { id: instance.id },
          data: {
            origin: tenantOrigin,
            pluginVersion: normalized.installation.pluginVersion,
            wordpressVersion: normalized.installation.wordpressVersion,
            phpVersion: normalized.installation.phpVersion,
            lastSeenAt: now,
            lastReceiptAt: now,
          },
        })
        : await tx.wordPressInstallation.create({
          data: {
            tenantId,
            instanceId: normalized.installation.instanceId,
            origin: tenantOrigin,
            pluginVersion: normalized.installation.pluginVersion,
            wordpressVersion: normalized.installation.wordpressVersion,
            phpVersion: normalized.installation.phpVersion,
            lastSeenAt: now,
            lastReceiptAt: now,
          },
        });
      const receipt = await tx.wpDeploymentReceipt.create({
        data: {
          tenantId,
          installationId: installation.id,
          boostRunId,
          idempotencyKey: normalized.idempotencyKey,
          protocolVersion: CONNECTOR_PROTOCOL_VERSION,
          revision: normalized.revision,
          origin: tenantOrigin,
          status: normalized.status,
          assets: normalized.assets,
          capabilities: normalized.capabilities,
          diagnostics: normalized.diagnostics,
          requestHash,
          storedAt: normalized.storedAt,
        },
      });
      return { installation, receipt };
    });
    return {
      replayed: false,
      receipt: publicReceipt(result.receipt),
      installation: publicInstallation(result.installation),
    };
  } catch (err) {
    // Real Postgres serializes the unique boostRunId race. Re-read and apply
    // the same exact-replay rule rather than surfacing a raw Prisma error.
    if (err?.code === 'P2002') {
      const raced = await prisma.wpDeploymentReceipt.findUnique({ where: { boostRunId } });
      if (raced?.tenantId === tenantId && raced.requestHash === requestHash) {
        const installation = await prisma.wordPressInstallation.findUnique({
          where: { id: raced.installationId },
        });
        return {
          replayed: true,
          receipt: publicReceipt(raced),
          installation: publicInstallation(installation),
        };
      }
      throw new AppError('Bu Boost için farklı bir deployment receipt zaten var.', 409, {
        code: 'CONNECTOR_RECEIPT_CONFLICT',
      });
    }
    throw err;
  }
}

export default {
  canonicalJson,
  canonicalConnectorRequest,
  signConnectorRequest,
  verifyConnectorSignature,
  computeConnectorRevision,
  getConnectorManifest,
  saveDeploymentReceipt,
};
