import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import {
  canonicalJson,
  signConnectorRequest,
} from '../services/wordpress/connector.js';
import {
  edgeWordpressConnectorManifestHandler,
  edgeWordpressDeploymentReceiptHandler,
} from '../controllers/wordpressConnectorController.js';
import { mockReq, mockRes } from './helpers/http.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const TENANT_ID = 'tenant-wp-connector';
const OTHER_TENANT_ID = 'tenant-wp-other';
const MANIFEST_PATH = `/api/v1/edge/connector/${TENANT_ID}/manifest`;
const RECEIPT_PATH = `/api/v1/edge/connector/${TENANT_ID}/deployments/boost-current/receipt`;

let rawKey;
let nonceSequence = 0;

const ASSET_ROWS = [
  {
    id: 'asset-json',
    tenantId: TENANT_ID,
    assetType: 'JSON_LD',
    content: '<script type="application/ld+json">{"@type":"Organization"}</script>',
    version: 4,
  },
  {
    id: 'asset-llms',
    tenantId: TENANT_ID,
    assetType: 'LLMS_TXT',
    content: '# Example\n\nCanonical company facts.',
    version: 7,
  },
  {
    id: 'asset-meta',
    tenantId: TENANT_ID,
    assetType: 'META_TAGS',
    content: '{"title":"Example","description":"Grounded description"}',
    version: 2,
  },
];

function snapshot(rows = ASSET_ROWS) {
  return rows.map(({ assetType, content, version }) => ({
    assetType,
    content,
    version,
    bytes: Buffer.byteLength(content),
  }));
}

function signedReq({
  method = 'GET',
  path = MANIFEST_PATH,
  params = { tenantId: TENANT_ID },
  body = {},
  headers = {},
  timestamp = Date.now().toString(),
  nonce = `connector-nonce-${String(++nonceSequence).padStart(5, '0')}`,
  key = rawKey,
} = {}) {
  const signature = signConnectorRequest({ rawKey: key, method, path, timestamp, nonce, body });
  return mockReq({
    method,
    originalUrl: path,
    params,
    body,
    headers: {
      'x-edge-key': key,
      'x-okami-timestamp': timestamp,
      'x-okami-nonce': nonce,
      'x-okami-signature': signature,
      ...headers,
    },
  });
}

async function fetchManifest(headers = {}) {
  const res = mockRes();
  await edgeWordpressConnectorManifestHandler(signedReq({ headers }), res);
  return res;
}

function receiptBody(manifest, overrides = {}) {
  return {
    idempotencyKey: 'deploy-idempotency-00000001',
    installationId: 'wp-installation-00000001',
    revision: manifest.revision,
    status: 'STORED',
    storedAt: new Date().toISOString(),
    siteUrl: 'https://example.com',
    plugin: {
      version: '2.0.0',
      wpVersion: '6.8.2',
      phpVersion: '8.3.9',
    },
    assets: manifest.assets.map(({ assetType, version, bytes, sha256 }) => ({
      assetType,
      version,
      bytes,
      sha256,
      status: 'STORED',
    })),
    capabilities: {
      connectorManifestV2: true,
      deploymentReceiptsV2: true,
    },
    diagnostics: {
      cachePurged: true,
      seoPlugins: ['wordpress-seo/wp-seo.php'],
    },
    ...overrides,
  };
}

function signedReceiptReq(body, {
  boostRunId = 'boost-current',
  headerIdempotencyKey = body.idempotencyKey,
} = {}) {
  const path = `/api/v1/edge/connector/${TENANT_ID}/deployments/${boostRunId}/receipt`;
  return signedReq({
    method: 'POST',
    path,
    params: { tenantId: TENANT_ID, boostRunId },
    body,
    headers: { 'x-okami-idempotency-key': headerIdempotencyKey },
  });
}

/* ⚠️ Tohumlama AYRI FONKSİYON: `beforeEach` bir testin ORTASINDA yeniden
   çalıştırılamıyor ve makbuz durum turu (aşağıda) her BoostRun durumu için temiz
   bir dünya istiyor (`WpDeploymentReceipt.boostRunId` tekil). */
async function tohumla({ boostStatus = 'GENERATED' } = {}) {
  nonceSequence = 0;
  prisma.__reset();
  prisma.__seed('workspace', [{ id: 'workspace-pro', name: 'PRO', plan: 'PRO' }]);
  prisma.__seed('tenant', [
    {
      id: TENANT_ID,
      name: 'Example',
      url: 'https://Example.com/site-path',
      workspaceId: 'workspace-pro',
    },
    {
      id: OTHER_TENANT_ID,
      name: 'Other',
      url: 'https://other.example.com',
      workspaceId: 'workspace-pro',
    },
  ]);
  prisma.__seed('assetCache', ASSET_ROWS);
  prisma.__seed('boostRun', [{
    id: 'boost-current',
    tenantId: TENANT_ID,
    status: boostStatus,
    source: 'AUTO_REBOOST',
    beforeAssets: [],
    afterAssets: snapshot(),
    createdAt: new Date('2026-08-13T10:00:00.000Z'),
  }]);
  ({ rawKey } = await createEdgeApiKey(TENANT_ID, 'Connector v2 test'));
}

beforeEach(async () => {
  await tohumla();
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('canonical JSON recursively sorts object keys without reordering arrays', () => {
  assert.equal(
    canonicalJson({ z: [{ b: 2, a: 1 }, 3], a: { d: false, c: null } }),
    '{"a":{"c":null,"d":false},"z":[{"a":1,"b":2},3]}',
  );
});

test('canonical JSON rejects non-ASCII object keys to keep PHP/JS ordering unambiguous', () => {
  assert.throws(() => canonicalJson({ 'ç': true }), /printable ASCII/);
});

const phpAvailable = spawnSync('php', ['-v'], { encoding: 'utf8' }).status === 0;
test('WordPress PHP and Node produce the same nested Unicode HMAC vector', {
  skip: phpAvailable ? false : 'php CLI not installed',
}, () => {
  const body = {
    idempotencyKey: 'wp-stored-golden-vector',
    plugin: { wpVersion: '6.8.2', version: '1.14.0' },
    assets: [{ status: 'STORED', sha256: 'a'.repeat(64), assetType: 'LLMS_TXT', version: 7, bytes: 5 }],
    diagnostics: { seoPlugins: ['Yoast SEO'], cachePurged: true },
    note: 'Türkçe / içerik\u2028satır',
  };
  const method = 'POST';
  const requestPath = '/api/v1/edge/connector/t/deployments/b/receipt';
  const timestamp = '1786629000';
  const nonce = 'fixture-nonce-0001';
  const rawKey = 'geo_edge_fixture';
  const clientPath = `${process.cwd()}/wp-plugin/geo-saas-injector/includes/connector-v2/class-okami-connector-client.php`;
  const encodedBody = Buffer.from(JSON.stringify(body)).toString('base64');
  const php = `
class WP_Error {}
function is_wp_error($value) { return $value instanceof WP_Error; }
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
define('ABSPATH', __DIR__);
require ${JSON.stringify(clientPath)};
$body = json_decode(base64_decode(${JSON.stringify(encodedBody)}), true);
$json = Okami_Connector_Client::canonical_json($body, true);
echo $json, "\\n";
echo hash_hmac('sha256', ${JSON.stringify(`${method}\n${requestPath}\n${timestamp}\n${nonce}\n`)} . $json, ${JSON.stringify(rawKey)}), "\\n";
`;
  const result = spawnSync('php', ['-r', php], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const [phpJson, phpHmac] = result.stdout.trim().split('\n');
  assert.equal(phpJson, canonicalJson(body));
  assert.equal(phpHmac, signConnectorRequest({
    rawKey, method, path: requestPath, timestamp, nonce, body,
  }));
});

test('signed manifest exposes deterministic revision, hashes and relevant Boost without secrets', async () => {
  const res = await fetchManifest();

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.protocolVersion, 2);
  assert.equal(res.body.tenantId, TENANT_ID);
  assert.equal(res.body.canonicalOrigin, 'https://example.com');
  assert.equal(res.body.origin, res.body.canonicalOrigin);
  assert.equal(res.body.boostRunId, 'boost-current');
  assert.deepEqual(res.body.latestBoostRun, {
    id: 'boost-current',
    status: 'GENERATED',
    source: 'AUTO_REBOOST',
    createdAt: new Date('2026-08-13T10:00:00.000Z'),
  });
  assert.match(res.body.revision, /^[a-f0-9]{64}$/);
  assert.equal(res.headers.ETag, `"${res.body.revision}"`);
  assert.equal(res.body.assets.length, 3);
  assert.ok(res.body.assets.every((asset) => /^[a-f0-9]{64}$/.test(asset.sha256)));
  assert.ok(res.body.assets.every((asset) => Buffer.byteLength(asset.content) === asset.bytes));
  assert.doesNotMatch(JSON.stringify(res.body), /geo_edge_|keyHash|signature/i);

  const again = await fetchManifest({ 'if-none-match': res.headers.ETag });
  assert.equal(again.statusCode, 304);
  assert.equal(again.body, undefined);
});

test('empty current snapshot is an authoritative rollback manifest with an empty receipt', async () => {
  prisma.__seed('boostRun', [{
    id: 'boost-empty-rollback',
    tenantId: TENANT_ID,
    status: 'ROLLED_BACK',
    source: 'ROLLBACK',
    beforeAssets: snapshot(),
    afterAssets: [],
    createdAt: new Date('2026-08-13T11:00:00.000Z'),
  }]);
  await prisma.assetCache.deleteMany({ where: { tenantId: TENANT_ID } });

  const manifest = (await fetchManifest()).body;
  assert.equal(manifest.boostRunId, 'boost-empty-rollback');
  assert.deepEqual(manifest.assets, []);

  const body = receiptBody(manifest, { idempotencyKey: 'deploy-empty-rollback-0001' });
  const res = mockRes();
  await edgeWordpressDeploymentReceiptHandler(
    signedReceiptReq(body, { boostRunId: 'boost-empty-rollback' }),
    res,
  );
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.receipt.assets, []);
});

test('FAILED run keeps deployment identity when its snapshot is still desired', async () => {
  await prisma.boostRun.update({ where: { id: 'boost-current' }, data: { status: 'FAILED' } });
  const manifest = (await fetchManifest()).body;
  assert.equal(manifest.boostRunId, 'boost-current');
  assert.equal(manifest.latestBoostRun.status, 'FAILED');

  const res = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(receiptBody(manifest)), res);
  assert.equal(res.statusCode, 201);
  assert.equal((await prisma.boostRun.findUnique({ where: { id: 'boost-current' } })).status, 'FAILED');
});

/**
 * BoostRunStatus enum'unun ŞEMADAKİ tam listesi.
 * Kaynaktan okunuyor ki yeni bir durum eklenince aşağıdaki karar yeniden
 * değerlendirilsin (test kırmızı verir ve gerekçeyi zorlar).
 */
const BOOST_DURUMLARI = (() => {
  const sema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const blok = sema.match(/enum\s+BoostRunStatus\s*\{([^}]*)\}/);
  return blok[1].split('\n').map((s) => s.trim()).filter((s) => /^[A-Z_]+$/.test(s));
})();

test('⚠️⚠️ makbuzda DURUM KAPISI YOK: BoostRun durumlarının HEPSİ makbuz kabul ediyor', async () => {
  /* ⚠️⚠️ NEDEN BU TEST VAR (2026-08-28 karşıt inceleme turu).
     `services/wordpress/connector.js` içinde `RECEIPT_RUN_STATUSES` adında bir
     küme ve `CONNECTOR_RUN_NOT_RECEIPTABLE` hata kodu vardı; küme
     `BoostRunStatus` enum'unun TAMAMIYDI, yani kapı hiçbir girdide
     tetiklenemiyordu ve o kod üretimde asla dönmüyordu. Ölçüldü: koşul
     `if (false && ...)` yapıldığında süitin tamamı yeşil kaldı.
     Kapı DARALTILMADI, KALDIRILDI: beş durumun beşi de meşru bir makbuz
     bağlamı (gerekçeleri connector.js'te satır satır yazılı). Doğruluk
     durumdan değil revision + varlık hash'i + bayatlık kontrolünden geliyor;
     onları bu dosyadaki "receipt validates idempotency header, origin,
     revision and asset hashes" testi ayrıca kilitliyor.
     ⚠️ Bu test kapının GERİ GELMESİNİ yakalar: daraltılmış bir küme, o durumu
        taşıyan turda 409 üretir ve buradaki döngü kırmızı verir. */
  assert.deepEqual(
    BOOST_DURUMLARI,
    ['GENERATED', 'DEPLOYED', 'VERIFIED', 'FAILED', 'ROLLED_BACK'],
    'BoostRunStatus değişmiş: "her durum makbuz kabul eder" kararını YENİDEN değerlendir '
    + '(connector.js içindeki gerekçe listesi bu beş duruma göre yazıldı).',
  );

  for (const durum of BOOST_DURUMLARI) {
    await tohumla({ boostStatus: durum });
    const manifest = (await fetchManifest()).body;
    assert.equal(manifest.latestBoostRun.status, durum, `${durum}: manifest koşuyu bulamadı`);

    const res = mockRes();
    await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(receiptBody(manifest)), res);
    assert.equal(res.statusCode, 201,
      `${durum} durumundaki koşu makbuz kabul etmiyor: sessiz bir durum kapısı geri gelmiş`);
    assert.equal(await prisma.wpDeploymentReceipt.count(), 1);
    // Makbuz BEYAN eder, durum makinesini DEĞİŞTİRMEZ.
    assert.equal((await prisma.boostRun.findUnique({ where: { id: 'boost-current' } })).status, durum);
  }
});

test('signed request rejects a bad signature, expired timestamp and nonce replay', async () => {
  const bad = signedReq();
  bad.headers['x-okami-signature'] = '0'.repeat(64);
  await assert.rejects(
    () => edgeWordpressConnectorManifestHandler(bad, mockRes()),
    (err) => err.statusCode === 401 && err.details?.code === 'CONNECTOR_SIGNATURE_INVALID',
  );

  const expired = signedReq({ timestamp: String(Date.now() - (6 * 60 * 1000)) });
  await assert.rejects(
    () => edgeWordpressConnectorManifestHandler(expired, mockRes()),
    (err) => err.statusCode === 401 && err.details?.code === 'CONNECTOR_TIMESTAMP_INVALID',
  );

  const replay = signedReq();
  await edgeWordpressConnectorManifestHandler(replay, mockRes());
  await assert.rejects(
    () => edgeWordpressConnectorManifestHandler(replay, mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_NONCE_REPLAY',
  );
  assert.equal(await prisma.wpConnectorNonce.count({ where: { tenantId: TENANT_ID } }), 1);
});

test('STORED receipt persists installation + receipt but never changes Boost status', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);
  const res = mockRes();

  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.replayed, false);
  assert.equal(res.body.receipt.status, 'STORED');
  assert.equal(res.body.receipt.boostRunId, 'boost-current');
  assert.equal(res.body.installation.instanceId, body.installationId);
  assert.equal(res.body.installation.origin, 'https://example.com');
  /* ⚠️ DELEGE ADI BÜYÜK `P` İLE (2026-08-28). Bu satır `wordpressInstallation`
     (küçük `p`) sayıyordu ve sahte istemcide o adla HAYALET bir tablo olduğu için
     geçiyordu; üretilen istemcide o delege YOK, yani üretimde makbuz ucu her
     çağrıda 500 veriyordu ve tabloya tek satır yazılmıyordu. Yanlış adı doğrulayan
     bir test, ürünün hatasını KİLİTLİYORDU. */
  assert.equal(await prisma.wordPressInstallation.count(), 1);
  assert.equal(await prisma.wpDeploymentReceipt.count(), 1);
  const persisted = await prisma.wpDeploymentReceipt.findUnique({ where: { boostRunId: 'boost-current' } });
  assert.deepEqual(persisted.capabilities, body.capabilities);
  assert.deepEqual(persisted.diagnostics, body.diagnostics);
  assert.equal(persisted.storedAt.toISOString(), body.storedAt);

  const run = await prisma.boostRun.findUnique({ where: { id: 'boost-current' } });
  assert.equal(run.status, 'GENERATED');
  assert.equal(run.deployedAt, undefined);
  assert.equal(run.verifiedAt, undefined);
  assert.equal(run.deployment, undefined);
});

test('receipt exact body retry is idempotent; changed body/key conflicts', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);
  const first = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), first);

  const replay = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), replay);
  assert.equal(replay.statusCode, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.receipt.id, first.body.receipt.id);
  assert.equal(await prisma.wpDeploymentReceipt.count(), 1);

  // The server may have committed while the HTTP response was lost. A later
  // desired-state change must not turn that exact retry into a stale conflict.
  await prisma.assetCache.update({
    where: { id: 'asset-llms' },
    data: { content: '# A later desired state', version: { increment: 1 } },
  });
  const replayAfterChange = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), replayAfterChange);
  assert.equal(replayAfterChange.statusCode, 200);
  assert.equal(replayAfterChange.body.replayed, true);
  assert.equal(await prisma.wpDeploymentReceipt.count(), 1);

  const changed = receiptBody(manifest, {
    diagnostics: { cachePurged: false, seoPlugins: [] },
  });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(changed), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_IDEMPOTENCY_CONFLICT',
  );

  const differentKey = receiptBody(manifest, { idempotencyKey: 'deploy-idempotency-00000002' });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(differentKey), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_RECEIPT_CONFLICT',
  );

  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { url: 'https://new-origin.example.com' },
  });
  const replayAfterOriginChange = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), replayAfterOriginChange);
  assert.equal(replayAfterOriginChange.statusCode, 200);
  assert.equal(replayAfterOriginChange.body.replayed, true);
});

test('receipt validates idempotency header, origin, revision and asset hashes', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);

  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(
      signedReceiptReq(body, { headerIdempotencyKey: 'deploy-idempotency-99999999' }),
      mockRes(),
    ),
    (err) => err.statusCode === 400 && err.details?.code === 'CONNECTOR_IDEMPOTENCY_MISMATCH',
  );

  const wrongOrigin = receiptBody(manifest, { siteUrl: 'https://attacker.example' });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(wrongOrigin), mockRes()),
    (err) => err.statusCode === 403 && err.details?.code === 'CONNECTOR_ORIGIN_MISMATCH',
  );

  const wrongRevision = receiptBody(manifest, { revision: 'f'.repeat(64) });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(wrongRevision), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_REVISION_MISMATCH',
  );

  const assets = body.assets.map((asset, index) => (
    index === 0 ? { ...asset, sha256: '0'.repeat(64) } : asset
  ));
  const wrongAssets = receiptBody(manifest, { assets });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(wrongAssets), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_ASSET_MISMATCH',
  );
});

test('receipt rejects an operational timestamp outside the bounded clock window', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest, {
    storedAt: new Date(Date.now() - (91 * 24 * 60 * 60 * 1000)).toISOString(),
  });
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), mockRes()),
    (err) => err.statusCode === 400
      && err.details?.code === 'CONNECTOR_RECEIPT_INVALID'
      && err.details?.field === 'storedAt',
  );
});

test('late receipt for an old Boost is rejected as a stale deployment', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);
  await prisma.assetCache.update({
    where: { id: 'asset-llms' },
    data: { content: '# Newer desired state', version: { increment: 1 } },
  });

  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_STALE_DEPLOYMENT',
  );
  assert.equal(await prisma.wpDeploymentReceipt.count(), 0);
  assert.equal((await prisma.boostRun.findUnique({ where: { id: 'boost-current' } })).status, 'GENERATED');
});

test('same content with a newer AssetCache version is still a stale deployment', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);
  await prisma.assetCache.update({
    where: { id: 'asset-json' },
    data: { version: { increment: 1 } },
  });

  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), mockRes()),
    (err) => err.statusCode === 409 && err.details?.code === 'CONNECTOR_STALE_DEPLOYMENT',
  );
  assert.equal(await prisma.wpDeploymentReceipt.count(), 0);
});

test('receipt route scopes BoostRun to the authenticated tenant', async () => {
  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);
  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(
      signedReceiptReq(body, { boostRunId: 'missing-or-other-tenant-run' }),
      mockRes(),
    ),
    (err) => err.statusCode === 404,
  );
});

/* ─────────────── YAN KAPILAR (2026-08-28 mutasyon kampanyası) ───────────────

   ⚠️⚠️ NEDEN EKLENDİ. `services/wordpress/connector.js` içindeki üç kapı
      MUTASYONLA devre dışı bırakıldı ve süit 3246/3246 YEŞİL kaldı:
        · nonce BİÇİM doğrulaması        (401 CONNECTOR_NONCE_INVALID)
        · makbuzda YİNELENEN asset türü  (400 CONNECTOR_RECEIPT_INVALID)
        · ÇAPRAZ KİRACI kurulum çakışması(409 CONNECTOR_INSTALLATION_CONFLICT)
      Üçü de yazılmış, gerekçelendirilmiş ve kollanmamış kapılardı.

   ⚠️ Bu uç EDGE ANAHTARIYLA konuşuyor (panel JWT`si değil) ve müşterinin kendi
      WordPress kurulumundan geliyor; yani gövdenin tamamı düşman girdi sayılır.
   ───────────────────────────────────────────────────────────────────────── */

test('⚠️⚠️ BOZUK NONCE 401 CONNECTOR_NONCE_INVALID veriyor (imza geçerli olsa bile)', async () => {
  /* ⚠️ İmza HER SEFERİNDE o nonce ile üretiliyor, yani ret sebebi imza değil
     BİÇİM. Biçim kapısı düşerse iki şey birden bozulur:
       · replay defterinin anahtarı (`sha256(tenantId\0nonce)`) sınırsız uzunlukta
         ve kontrolsüz karakterli girdiyle besleniyor,
       · 16 karakterin altındaki nonce`lar tahmin edilebilir hâle geliyor ve
         replay koruması istatistiksel olarak anlamını yitiriyor. */
  const bozukNonceler = {
    'çok kısa (16 altı)': 'kisa-nonce-01',
    'boşluk içeriyor': 'connector nonce 00001',
    'izinsiz karakter (/)': 'connector/nonce/00001',
    'çok uzun (128 üstü)': 'n'.repeat(129),
  };

  for (const [neden, nonce] of Object.entries(bozukNonceler)) {
    await assert.rejects(
      () => edgeWordpressConnectorManifestHandler(signedReq({ nonce }), mockRes()),
      (err) => {
        assert.equal(err.statusCode, 401, `${neden}: reddedilmedi`);
        assert.equal(err.details?.code, 'CONNECTOR_NONCE_INVALID', `${neden}: yanlış hata kodu`);
        return true;
      },
      neden,
    );
  }

  /* ⚠️ POZİTİF KONTROL: biçime uyan nonce hâlâ geçmeli, yoksa bu test "her şeyi
     reddeden" bir kapıyla da yeşil kalır ve eklentiyi tamamen kilitler. */
  const res = mockRes();
  await edgeWordpressConnectorManifestHandler(signedReq({ nonce: 'gecerli-nonce-0001' }), res);
  assert.equal(res.statusCode, 200);
});

test('⚠️⚠️ MAKBUZDA YİNELENEN asset türü 400 ile reddediliyor', async () => {
  /* ⚠️ Yineleme sessizce geçseydi, aynı `assetType` iki farklı hash ile makbuza
     girerdi ve "hangi içerik canlıda" sorusunun cevabı listedeki SIRAYA bağlı
     olurdu. Makbuz değişmez bir beyan; iki çelişkili beyanı aynı satıra
     yazmak, ölçümü doğrulanamaz hâle getirir. */
  const manifest = (await fetchManifest()).body;
  const temiz = receiptBody(manifest);
  const yinelenen = receiptBody(manifest, {
    assets: [...temiz.assets, { ...temiz.assets[0] }],
  });

  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(yinelenen), mockRes()),
    (err) => {
      assert.equal(err.statusCode, 400);
      assert.equal(err.details?.code, 'CONNECTOR_RECEIPT_INVALID');
      return true;
    },
  );
  assert.equal(await prisma.wpDeploymentReceipt.count(), 0, 'reddedilen makbuz yine de yazıldı');
});

test('⚠️⚠️ ÇAPRAZ KİRACI instanceId 409 CONNECTOR_INSTALLATION_CONFLICT (B`nin satırı KORUNUYOR)', async () => {
  /* ⚠️⚠️ BU KAPININ İKİ İŞİ VAR ve ikisi de ölçülüyor:
       1. A kiracısı, B`nin bilinen bir `instanceId`siyle makbuz gönderemez.
       2. Kapı düşerse `update` dalı B`nin satırını A`nın origin/sürüm bilgisiyle
          EZER ve makbuz B`nin kurulumuna bağlanır. Yani yalnız 409 dönmesi
          yetmez, B`nin satırının DEĞİŞMEDİĞİ de ölçülmeli. */
  const eskiTarih = new Date('2026-01-01T00:00:00.000Z');
  prisma.__seed('wordPressInstallation', [{
    id: 'wp-inst-other',
    tenantId: OTHER_TENANT_ID,
    instanceId: 'wp-installation-00000001', // receiptBody`nin kullandığı kimlik
    origin: 'https://other.example.com',
    pluginVersion: '1.0.0',
    wordpressVersion: '6.0.0',
    phpVersion: '8.0.0',
    lastSeenAt: eskiTarih,
    lastReceiptAt: eskiTarih,
  }]);

  const manifest = (await fetchManifest()).body;
  const body = receiptBody(manifest);

  await assert.rejects(
    () => edgeWordpressDeploymentReceiptHandler(signedReceiptReq(body), mockRes()),
    (err) => {
      assert.equal(err.statusCode, 409, 'başka kiracının kurulum kimliği kabul edildi');
      assert.equal(err.details?.code, 'CONNECTOR_INSTALLATION_CONFLICT');
      return true;
    },
  );

  const kurban = await prisma.wordPressInstallation.findUnique({ where: { instanceId: 'wp-installation-00000001' } });
  assert.equal(kurban.tenantId, OTHER_TENANT_ID, 'kurulum satırı sahibini değiştirdi');
  assert.equal(kurban.origin, 'https://other.example.com', 'B`nin origin`i A`nın origin`iyle ezildi');
  assert.equal(kurban.pluginVersion, '1.0.0', 'B`nin eklenti sürümü A`nın sürümüyle ezildi');
  assert.equal(new Date(kurban.lastReceiptAt).getTime(), eskiTarih.getTime(), 'B`nin makbuz damgası tazelendi');
  assert.equal(await prisma.wpDeploymentReceipt.count(), 0, 'çapraz kiracı makbuzu yazıldı');
});

test('⚠️ AYNI kiracının kendi instanceId`si sorunsuz geçiyor (aşırı düzeltme yok)', async () => {
  /* Çakışma kapısı yalnız BAŞKA kiracıyı durdurmalı; aynı kurulumun ikinci
     makbuzu `update` dalından geçip satırı tazelemeli. */
  prisma.__seed('wordPressInstallation', [{
    id: 'wp-inst-mine',
    tenantId: TENANT_ID,
    instanceId: 'wp-installation-00000001',
    origin: 'https://example.com',
    pluginVersion: '1.9.0',
    lastSeenAt: new Date('2026-01-01T00:00:00.000Z'),
    lastReceiptAt: new Date('2026-01-01T00:00:00.000Z'),
  }]);

  const manifest = (await fetchManifest()).body;
  const res = mockRes();
  await edgeWordpressDeploymentReceiptHandler(signedReceiptReq(receiptBody(manifest)), res);

  assert.equal(res.statusCode, 201, `makbuz kabul edilmedi: ${JSON.stringify(res.body)}`);
  const satir = await prisma.wordPressInstallation.findUnique({ where: { instanceId: 'wp-installation-00000001' } });
  assert.equal(satir.id, 'wp-inst-mine', 'var olan satır güncellenmedi, yenisi açıldı');
  assert.equal(satir.pluginVersion, '2.0.0', 'kendi kurulumunun sürümü tazelenmedi');
});
