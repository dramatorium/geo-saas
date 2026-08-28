/**
 * ÇAPRAZ KİRACI: İSTEMCİDEN GELEN İKİNCİ DÜZEY ID'LER.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 mutasyon kampanyası). `test/kiraci-izolasyon-invariant`
 *    yapısal nöbetçisinin 3. istisnası şöyle diyordu: "`where: { id: X }` satırı
 *    zaten TEK SATIRA kilitliyor, kapsam aramaya gerek yok". Bu cümle BİRİNCİ
 *    düzey id'ler (`tenantId`) için doğru, İKİNCİ düzey id'ler için YANLIŞ:
 *    `targetId`, `installationId`, `documentId`, `revisionId` isteğin GÖVDESİNDEN
 *    ya da yolundan geliyor ve o satır kiracıya değil BAŞKA bir modele ait.
 *    Tek satıra kilitlemek "doğru satır" demek değil, "tek satır" demek.
 *
 *    Ölçülen mutasyonlar (altısı da süiti 3246/3246 YEŞİL bıraktı):
 *      services/studio/deploymentService.js:179   getTarget
 *      services/connectors/deliveryService.js:146 previewDelivery
 *      services/connectors/deliveryService.js:431 checkTargetHealth
 *      services/connectors/installations.js:114   getInstallation
 *      services/studio/documentService.js:208     markDocumentAnalyzed (YAZMA)
 *      services/studio/revisionService.js:269     approveRevision son okuma
 *    Her birinde `where`den yalnız `tenantId` silindi.
 *
 * ⚠️⚠️ NE KADAR AĞIR: `targetId` `/revisions/:revisionId/deliver` ve `/preview`
 *    isteklerinin GÖVDESİNDEN geliyor (`routes/studio.js`). `getTarget`teki
 *    `tenantId` o değerin TEK sahiplik kapısı; rota kapısı (`requireTenantAccess`)
 *    yalnız `:tenantId`yi doğruluyor, gövdedeki hedefi doğrulamıyor. Kapı
 *    düşerse A kiracısı B'nin dağıtım hedefine dağıtım açar, `checkTargetHealth`
 *    başka müşterinin bağlantı durumunu okur, `markDocumentAnalyzed` başka
 *    kiracının dokümanına YAZAR. Yani müşteri sitesine yazan yüzeyde IDOR.
 *
 * ⚠️ Kardeş yüzeyler (documentService:176 `getDocument`, deploymentService:187
 *    `getDeployment`, revisionService:36 `getRevision`) mutasyonda KIRMIZI verdi:
 *    desen biliniyordu, bu altısı unutulmuştu. Buradaki testler o kardeşlerle
 *    aynı işi yapıyor.
 *
 * ⚠️ revisionService:269 BU DOSYADA YOK, bilerek: o satır `approveRevision`
 *    işleminin İÇİNDE ve aynı işlemde `updateMany({ where: { id, tenantId, ... } })`
 *    zaten count===1 istiyor, yani oraya gelindiğinde satır çoktan kiracıya
 *    doğrulanmış oluyor. `tenantId`yi silmek AYNI satırı döndürür; davranışla
 *    ayırt edilemez. O yüzden onun nöbetçisi YAPISAL:
 *    `test/kiraci-izolasyon-invariant.test.js` (daraltılmış 3. istisna).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import { markDocumentAnalyzed, upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, recordValidation, submitForReview } from '../services/studio/revisionService.js';
import { createDeployment } from '../services/studio/deploymentService.js';
import { checkTargetHealth, previewDelivery } from '../services/connectors/deliveryService.js';
import { createInstallation, getInstallation } from '../services/connectors/installations.js';

const A = 'tenant-a';
const B = 'tenant-b';

/** A'nın (saldıran) ve B'nin (kurban) kayıtları. */
let aDocumentId;
let aRevisionId;
let bTargetId;
let bDocumentId;
let bInstallationId;

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: A, name: 'A', url: 'https://a.example' },
    { id: B, name: 'B', url: 'https://b.example' },
  ]);

  const a = await upsertDocument({ tenantId: A, canonicalUrl: 'https://a.example/hizmet' });
  aDocumentId = a.document.id;
  const revision = await createRevision({ tenantId: A, documentId: aDocumentId, seo: { title: 'A başlığı' } });
  await submitForReview({ tenantId: A, revisionId: revision.id });
  await recordValidation({ tenantId: A, revisionId: revision.id, passed: true });
  await approveRevision({ tenantId: A, revisionId: revision.id });
  aRevisionId = revision.id;

  const b = await upsertDocument({ tenantId: B, canonicalUrl: 'https://b.example/hizmet' });
  bDocumentId = b.document.id;
  const bTarget = await prisma.deploymentTarget.create({
    data: { tenantId: B, connectorType: 'MANUAL', label: 'B ana site', capabilities: { preview: true, healthCheck: true } },
  });
  bTargetId = bTarget.id;
  const { installation } = await createInstallation({ tenantId: B, connectorType: 'MANUAL' });
  bInstallationId = installation.id;
});

/* ── deploymentService.js:179 getTarget ───────────────────────────────── */

test('⚠️⚠️ A, B`nin dağıtım HEDEFİNE dağıtım açamıyor (gövdeden gelen targetId)', async () => {
  /* `targetId` isteğin gövdesinden geliyor; rota kapısı yalnız `:tenantId`yi
     doğruluyor. Bu 404 düşerse A, B'nin sitesine yayın başlatır. */
  await assert.rejects(
    () => createDeployment({ tenantId: A, revisionId: aRevisionId, targetId: bTargetId }),
    (err) => {
      assert.equal(err.statusCode, 404, 'başka kiracının hedefi 404 dönmeli');
      assert.match(err.message, /Dağıtım hedefi bulunamadı/);
      return true;
    },
  );
  /* Yan etki de yok: B'nin hedefine bağlı hiçbir dağıtım kaydı doğmadı. */
  const kacak = await prisma.contentDeployment.findMany({ where: { targetId: bTargetId } });
  assert.equal(kacak.length, 0, 'çapraz kiracı dağıtım kaydı açıldı');
});

/* ── deliveryService.js:146 previewDelivery ───────────────────────────── */

test('⚠️⚠️ A, B`nin hedefiyle ÖNİZLEME paketi üretemiyor', async () => {
  /* Önizleme "hiçbir şey değişmiyor" diye zararsız görünüyor ama B'nin hedef
     yapılandırmasını (connectorType, capabilities) A'ya okutuyor ve A'nın
     içeriğini B'nin connector biçiminde paketliyor. */
  await assert.rejects(
    () => previewDelivery({ tenantId: A, revisionId: aRevisionId, targetId: bTargetId }),
    (err) => {
      assert.equal(err.statusCode, 404);
      assert.match(err.message, /Dağıtım hedefi bulunamadı/);
      return true;
    },
  );
});

/* ── deliveryService.js:431 checkTargetHealth ─────────────────────────── */

test('⚠️⚠️ A, B`nin hedefinin SAĞLIK durumunu okuyamıyor', async () => {
  /* Sağlık yanıtı başka müşterinin bağlantı durumunu ve çakışma bilgisini
     taşıyor; okuma ucu olması onu zararsız yapmıyor. */
  await assert.rejects(
    () => checkTargetHealth({ tenantId: A, targetId: bTargetId }),
    (err) => {
      assert.equal(err.statusCode, 404);
      assert.match(err.message, /Dağıtım hedefi bulunamadı/);
      return true;
    },
  );
});

/* ── installations.js:114 getInstallation ─────────────────────────────── */

test('⚠️⚠️ A, B`nin connector KURULUMUNU okuyamıyor', async () => {
  await assert.rejects(
    () => getInstallation(A, bInstallationId),
    (err) => {
      assert.equal(err.statusCode, 404);
      assert.match(err.message, /Connector kurulumu bulunamadı/);
      return true;
    },
  );
});

test('⚠️ sahibi KENDİ kurulumunu okuyabiliyor (aşırı düzeltme yok)', async () => {
  const kurulum = await getInstallation(B, bInstallationId);
  assert.equal(kurulum.id, bInstallationId);
  assert.equal(kurulum.tenantId, B);
});

/* ── documentService.js:208 markDocumentAnalyzed (YAZMA) ──────────────── */

test('⚠️⚠️ A, B`nin dokümanına analiz damgası YAZAMIYOR', async () => {
  const oncesi = await prisma.contentDocument.findFirst({ where: { id: bDocumentId } });

  await assert.rejects(
    () => markDocumentAnalyzed(A, bDocumentId, { contentFingerprint: 'a-nin-parmak-izi', analysisVersion: 99 }),
    (err) => {
      assert.equal(err.statusCode, 404, 'başka kiracının dokümanı 404 dönmeli');
      assert.match(err.message, /Doküman bulunamadı/);
      return true;
    },
  );

  /* ⚠️ 404 ATMASI YETMEZ: `updateMany` önce yazıp sonra `getDocument` ile
     patlayabilirdi. Satırın GERÇEKTEN değişmediğini ölçüyoruz. */
  const sonrasi = await prisma.contentDocument.findFirst({ where: { id: bDocumentId } });
  assert.equal(sonrasi.contentFingerprint, oncesi.contentFingerprint, 'B`nin parmak izi A tarafından yazıldı');
  assert.equal(sonrasi.analysisVersion, oncesi.analysisVersion, 'B`nin analiz sürümü A tarafından yazıldı');
});

test('⚠️ sahibi KENDİ dokümanını damgalayabiliyor (aşırı düzeltme yok)', async () => {
  const guncel = await markDocumentAnalyzed(A, aDocumentId, { contentFingerprint: 'abc123', analysisVersion: 7 });
  assert.equal(guncel.contentFingerprint, 'abc123');
  assert.equal(guncel.analysisVersion, 7);
});
