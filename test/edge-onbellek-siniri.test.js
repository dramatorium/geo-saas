/**
 * `/api/edge/page/:tenantId` ÖNBELLEK ANAHTARI ÜRETİMİ.
 *
 * ⚠️⚠️ NEDEN VAR (08-19'da ölçüldü). Önbellek anahtarı normalize edilmiş yolu ve
 *    sorguyu taşıyor; `?rand=1`, `?rand=2` (ya da `/olmayan-1`, `/olmayan-2`)
 *    her istekte YENİ bir anahtar açıyor ve BULUNAMAYAN sonuç da 300 saniye
 *    yazılıyordu. `edgeLimiter` IP başına 5000/dk olduğu için tek istemci 5
 *    dakikada ~25.000 kalıcı anahtar bırakabiliyordu; üstelik geçersiz kılma
 *    yalnız kanonik anahtarı siliyor, varyantları değil.
 *
 * ⚠️ ÖLÇÜM GERÇEK YAZMADAN: `cacheConnection.set` sarılıyor, yani TTL'i
 *    controller'ın kendi yolundan okuyoruz (sabit metnini okumuyoruz). Ağ yok.
 *
 * ⚠️ NÖBETÇİ "NEGATİF YAZILSIN" DEMİYOR, "yazılırsa ömrü kısa olsun" diyor:
 *    negatifi hiç önbelleğe yazmamak da geçerli bir çözüm ve bu testler onu da
 *    yeşil bırakır. Yasaklanan tek şey, uzun ömrü geri getirmek.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { edgePageHandler } from '../controllers/edgeController.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const TENANT = 'tenant_edge_ttl';
/** Negatif yanıt için kabul edilen en uzun ömür (saniye). */
const NEGATIF_TAVAN = 60;

const gercekGet = cacheConnection.get.bind(cacheConnection);
const gercekSet = cacheConnection.set.bind(cacheConnection);

let yazmalar = [];
let sahteDepo = new Map();

beforeEach(() => {
  prisma.__reset();
  yazmalar = [];
  sahteDepo = new Map();
  // Süre dolmasını taklit etmiyoruz: amaç TTL DEĞERİNİ ölçmek, Redis'i değil.
  cacheConnection.get = async (key) => (sahteDepo.has(key) ? sahteDepo.get(key) : null);
  cacheConnection.set = async (key, value, mod, ttl) => {
    yazmalar.push({ key, value, mod, ttl });
    sahteDepo.set(key, value);
    return 'OK';
  };
});

after(() => {
  cacheConnection.get = gercekGet;
  cacheConnection.set = gercekSet;
  connection.disconnect();
  cacheConnection.disconnect();
});

function seedPaidTenant() {
  prisma.__seed('workspace', [{ id: 'ws-edge-ttl', name: 'Edge', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'Edge Tenant', url: 'https://example.com', workspaceId: 'ws-edge-ttl' }]);
}

function seedStudioSayfasi(urlKey = 'example.com/hizmet') {
  prisma.__seed('contentDocument', [{
    id: 'doc-ttl-1', tenantId: TENANT, canonicalUrl: `https://${urlKey}`, canonicalUrlKey: urlKey,
  }]);
  prisma.__seed('contentDeployment', [{
    id: 'dep-ttl-1',
    tenantId: TENANT,
    documentId: 'doc-ttl-1',
    revisionId: 'rev-ttl-1',
    connectorType: 'EDGE',
    state: 'DELIVERED',
    manifest: { seo: { title: 'Çatı Yalıtımı' } },
    manifestHash: 'a'.repeat(64),
    createdAt: new Date('2026-08-18T10:00:00Z'),
  }]);
}

async function sayfayiIste(rawKey, path) {
  const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId: TENANT }, query: { path } });
  const res = mockRes();
  await edgePageHandler(req, res);
  return res;
}

/** Negatif ({found:false}) yazmaların TTL listesi. */
function negatifTtlListesi() {
  return yazmalar.filter((y) => JSON.parse(y.value)?.found === false).map((y) => y.ttl);
}

test('BULUNAMAYAN sayfa yanıtı UZUN ÖMÜRLÜ önbelleğe yazılamaz', async () => {
  seedPaidTenant();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');

  const res = await sayfayiIste(rawKey, '/studio-icerigi-olmayan-sayfa');

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.found, false);
  for (const ttl of negatifTtlListesi()) {
    assert.ok(ttl > 0 && ttl <= NEGATIF_TAVAN, `negatif yanıt ${ttl} sn önbellekleniyor (tavan ${NEGATIF_TAVAN})`);
  }
});

test('BULUNAN sayfa yanıtı tam süre (5 dk) önbellekte kalır', async () => {
  /* ⚠️ Negatif ömrü kısaltırken pozitifi de kısaltmak, Worker'ın her sayfa
     görüntülemesinde Postgres'e inmesi demek olurdu. İki ömür AYRI. */
  seedPaidTenant();
  seedStudioSayfasi();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');

  const res = await sayfayiIste(rawKey, '/hizmet');

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.found, true);
  const pozitif = yazmalar.filter((y) => JSON.parse(y.value)?.found === true);
  assert.equal(pozitif.length, 1);
  assert.equal(pozitif[0].ttl, 300);
  assert.equal(pozitif[0].mod, 'EX');
});

test('VARYANT SORGULAR ayrı anahtar açıyor ve hepsi kısa ömürlü kalıyor', async () => {
  /* ⚠️⚠️ ÖLÇÜLEN VEKTÖR: `?rand=N` normalize edildikten SONRA da anahtarda
     duruyor (`services/studio/urlKey.js` sorguyu bilerek koruyor, `?p=12` gibi
     gerçek sayfa kimlikleri sorguda yaşıyor). Yani varyant sayısı sınırsız ve
     tek koruma kalan ömür. */
  seedPaidTenant();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');

  const ADET = 50;
  for (let i = 0; i < ADET; i += 1) {
    const res = await sayfayiIste(rawKey, `/urunler?rand=${i}`);
    assert.equal(res.statusCode, 404);
  }

  const anahtarlar = new Set(yazmalar.map((y) => y.key));
  assert.equal(anahtarlar.size, ADET, 'varyantlar tek anahtara toplanmıyor (beklenen davranış)');
  const ttlListesi = negatifTtlListesi();
  assert.equal(ttlListesi.length, yazmalar.length, 'yazmaların hepsi negatif olmalı');
  const enUzun = Math.max(...ttlListesi);
  assert.ok(enUzun <= NEGATIF_TAVAN, `varyant çöpü ${enUzun} sn yaşıyor (tavan ${NEGATIF_TAVAN})`);
});

test('AYNI YOL ikinci kez istendiğinde önbellekten dönüyor (kısa TTL önbelleği öldürmedi)', async () => {
  seedPaidTenant();
  const { rawKey } = await createEdgeApiKey(TENANT, 'wp');

  const ilk = await sayfayiIste(rawKey, '/yok');
  const ikinci = await sayfayiIste(rawKey, '/yok');

  assert.equal(ilk.headers['X-Cache'], 'MISS');
  assert.equal(ikinci.headers['X-Cache'], 'HIT');
  assert.equal(ikinci.statusCode, 404);
  assert.equal(yazmalar.length, 1, 'HIT ikinci kez yazmamalı');
});
