/**
 * Kapı 1 — dağıtım kapıları.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ üç yalanı kapatmak:
 *    1) "makbuz geldi → canlıda"      → recordReceipt YALNIZ DELIVERED yazar.
 *    2) "canlıda → işe yaradı"        → LIVE"ın etkisi UNMEASURED olabilir.
 *    3) "geri aldık → geri alındı"    → rollback PENDING doğar, kanıtı ayrı.
 *
 * Biri `recordReceipt` içine `state:'LIVE'` yazarsa ya da rollback"i eski kaydı
 * düzenleyecek şekilde değiştirirse aşağıdaki testler DÜŞER.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import { upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, recordValidation, submitForReview } from '../services/studio/revisionService.js';
import {
  cancelDeployment,
  createDeployment,
  failDeployment,
  getDeployment,
  manifestHashOf,
  recordImpactVerification,
  recordLiveVerification,
  recordReceipt,
  rollbackDeployment,
} from '../services/studio/deploymentService.js';

const TENANT = 'tenant-a';
const OTHER = 'tenant-b';

let documentId;
let targetId;

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: TENANT, name: 'A', url: 'https://a.example' },
    { id: OTHER, name: 'B', url: 'https://b.example' },
  ]);
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/hizmet' });
  documentId = document.id;
  const target = await prisma.deploymentTarget.create({
    data: { tenantId: TENANT, connectorType: 'WORDPRESS', label: 'Ana site', capabilities: { deliver: true } },
  });
  targetId = target.id;
});

/** Onaylı revision üretir. */
async function onayliRevision(seo = { title: 'Yeni başlık' }) {
  const revision = await createRevision({ tenantId: TENANT, documentId, seo });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  await recordValidation({ tenantId: TENANT, revisionId: revision.id, passed: true });
  return approveRevision({ tenantId: TENANT, revisionId: revision.id });
}

/** PENDING dağıtım. */
async function bekleyenDagitim(opts = {}) {
  const revision = await onayliRevision(opts.seo);
  return createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId, ...opts });
}

/** DELIVERED dağıtım (geçerli makbuzla). */
async function teslimEdilmis(opts = {}) {
  const deployment = await bekleyenDagitim(opts);
  return recordReceipt({
    tenantId: TENANT,
    deploymentId: deployment.id,
    receipt: { installationId: 'inst-1', appliedHash: deployment.manifestHash, connectorVersion: '1.14.0' },
  });
}

/** LIVE dağıtım. */
async function canliDagitim(opts = {}) {
  const deployment = await teslimEdilmis(opts);
  return recordLiveVerification({ tenantId: TENANT, deploymentId: deployment.id, passed: true, observed: { title: true } });
}

// ─────────────────────── açılış kapıları ───────────────────────

test('ONAYLANMAMIŞ revision için dağıtım AÇILAMAZ', async () => {
  const revision = await createRevision({ tenantId: TENANT, documentId, seo: { title: 'T' } });
  await assert.rejects(
    () => createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId }),
    (err) => { assert.equal(err.statusCode, 409); assert.match(err.message, /onaylanmış/i); return true; }
  );
  assert.equal(await prisma.contentDeployment.count({}), 0);
});

test('doğrulaması sonradan FAILED"a dönmüş onaylı revision da dağıtılamaz', async () => {
  const revision = await onayliRevision();
  // Marka profili değişti → yeniden doğrulama başarısız.
  await recordValidation({ tenantId: TENANT, revisionId: revision.id, passed: false });
  await assert.rejects(
    () => createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId }),
    (err) => { assert.equal(err.statusCode, 409); assert.match(err.message, /Doğrulaması/i); return true; }
  );
});

test('dağıtım açma İDEMPOTENT: aynı (revision, hedef) ikinci kayıt açmaz', async () => {
  const revision = await onayliRevision();
  const bir = await createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId });
  const iki = await createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId });
  assert.equal(iki.id, bir.id);
  assert.equal(await prisma.contentDeployment.count({}), 1);
});

test('AYNI revision İKİ FARKLI hedefe ayrı ayrı hazırlanabilir', async () => {
  const revision = await onayliRevision();
  const edge = await prisma.deploymentTarget.create({
    data: { tenantId: TENANT, connectorType: 'EDGE', label: 'Edge', capabilities: {} },
  });
  const wp = await createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId });
  const ed = await createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId: edge.id });
  assert.notEqual(wp.id, ed.id);
  assert.equal(wp.connectorType, 'WORDPRESS');
  assert.equal(ed.connectorType, 'EDGE');
  // Aynı içerik, farklı hedef → manifest hash"leri FARKLI (hedef hash"e giriyor).
  assert.notEqual(wp.manifestHash, ed.manifestHash);
});

test('dağıtım tenant sınırını aşmaz', async () => {
  const deployment = await bekleyenDagitim();
  await assert.rejects(
    () => getDeployment(OTHER, deployment.id),
    (err) => { assert.equal(err.statusCode, 404); return true; }
  );
});

// ─────────────────────── makbuz kapısı ───────────────────────

test('MAKBUZ YALNIZ DELIVERED yazar — LIVE ya da VERIFIED yapamaz', async () => {
  const deployment = await teslimEdilmis();
  assert.equal(deployment.state, 'DELIVERED');
  assert.ok(deployment.deliveredAt);
  assert.equal(deployment.liveAt, null);
  assert.equal(deployment.verifiedAt, null);
  assert.equal(deployment.impactState, 'UNMEASURED');
});

test('manifestle EŞLEŞMEYEN makbuz teslim saymaz, dağıtımı FAILED yapar', async () => {
  const deployment = await bekleyenDagitim();
  await assert.rejects(
    () => recordReceipt({
      tenantId: TENANT, deploymentId: deployment.id,
      receipt: { appliedHash: 'f'.repeat(64) },
    }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
  assert.equal((await getDeployment(TENANT, deployment.id)).state, 'FAILED');
});

test('appliedHash"siz makbuz 400', async () => {
  const deployment = await bekleyenDagitim();
  await assert.rejects(
    () => recordReceipt({ tenantId: TENANT, deploymentId: deployment.id, receipt: {} }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
});

test('makbuz İDEMPOTENT: aynı makbuz iki kez gelirse durum bozulmaz', async () => {
  const deployment = await teslimEdilmis();
  const tekrar = await recordReceipt({
    tenantId: TENANT, deploymentId: deployment.id,
    receipt: { appliedHash: deployment.manifestHash },
  });
  assert.equal(tekrar.state, 'DELIVERED');
  assert.equal(new Date(tekrar.deliveredAt).getTime(), new Date(deployment.deliveredAt).getTime());
});

test('manifest DETERMİNİSTİK — aynı girdi aynı hash', async () => {
  const deployment = await bekleyenDagitim();
  assert.equal(manifestHashOf(deployment.manifest), deployment.manifestHash);
  assert.equal(manifestHashOf(deployment.manifest), manifestHashOf(deployment.manifest));
});

// ─────────────────────── canlı doğrulama kapısı ───────────────────────

test('CANLI DOĞRULAMA OLMADAN LIVE OLUNAMAZ', async () => {
  const deployment = await teslimEdilmis();
  assert.equal(deployment.state, 'DELIVERED');
  // Doğrulama başarısız → durum DELIVERED"da kalır.
  const sonra = await recordLiveVerification({
    tenantId: TENANT, deploymentId: deployment.id, passed: false, note: 'Sayfada bulunamadı',
  });
  assert.equal(sonra.state, 'DELIVERED');
  // Ama denetim kaydı YAZILIR: "canlıda göremedik" bilgisi kaybolmaz.
  const kayitlar = await prisma.deploymentVerification.findMany({ where: { deploymentId: deployment.id } });
  assert.equal(kayitlar.length, 1);
  assert.equal(kayitlar[0].passed, false);
});

test('başarılı canlı doğrulama → LIVE + SeoConfiguration yansıması', async () => {
  const deployment = await canliDagitim({ seo: { title: 'Canlı Başlık', metaDescription: 'Açıklama' } });
  assert.equal(deployment.state, 'LIVE');
  assert.ok(deployment.liveAt);

  const config = await prisma.seoConfiguration.findFirst({ where: { tenantId: TENANT, documentId } });
  assert.equal(config.title, 'Canlı Başlık');
  assert.equal(config.sourceRevisionId, deployment.revisionId);
  assert.equal(config.lastKnownGood, null, 'ilk canlı halde geri dönülecek iyi hal YOK');
});

test('ikinci canlı dağıtım öncekini lastKnownGood olarak saklar', async () => {
  await canliDagitim({ seo: { title: 'Birinci' } });
  await canliDagitim({ seo: { title: 'İkinci' } });

  const config = await prisma.seoConfiguration.findFirst({ where: { tenantId: TENANT, documentId } });
  assert.equal(config.title, 'İkinci');
  assert.equal(config.lastKnownGood.title, 'Birinci');
});

test('LIVE bir dağıtımın ETKİSİ hâlâ UNMEASURED olabilir', async () => {
  const deployment = await canliDagitim();
  assert.equal(deployment.state, 'LIVE');
  assert.equal(deployment.impactState, 'UNMEASURED', 'canlı olmak ölçülmüş olmak DEĞİL');
});

// ─────────────────────── etki kapısı ───────────────────────

test('BASELINE YOKSA VERIFIED OLUNAMAZ (etki geriye dönük uydurulamaz)', async () => {
  const deployment = await canliDagitim();
  const sonra = await recordImpactVerification({ tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: true });
  assert.equal(sonra.state, 'LIVE', 'baseline yokken VERIFIED"a geçilmemeli');
  assert.equal(sonra.impactState, 'UNMEASURED');
});

test('baseline var ama takip ölçümü yok → LIVE + PENDING etki', async () => {
  const revision = await onayliRevision();
  let deployment = await createDeployment({
    tenantId: TENANT, revisionId: revision.id, targetId,
    impactBaseline: { score: 0.4, engines: ['a', 'b'] },
  });
  deployment = await recordReceipt({
    tenantId: TENANT, deploymentId: deployment.id, receipt: { appliedHash: deployment.manifestHash },
  });
  deployment = await recordLiveVerification({ tenantId: TENANT, deploymentId: deployment.id, passed: true });

  const sonra = await recordImpactVerification({ tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: false });
  assert.equal(sonra.state, 'LIVE');
  assert.equal(sonra.impactState, 'PENDING');
});

test('MOTOR SETİ DEĞİŞMİŞSE VERIFIED OLUNAMAZ', async () => {
  const revision = await onayliRevision();
  let deployment = await createDeployment({
    tenantId: TENANT, revisionId: revision.id, targetId, impactBaseline: { score: 0.4, engines: ['a', 'b'] },
  });
  deployment = await recordReceipt({ tenantId: TENANT, deploymentId: deployment.id, receipt: { appliedHash: deployment.manifestHash } });
  deployment = await recordLiveVerification({ tenantId: TENANT, deploymentId: deployment.id, passed: true });

  const sonra = await recordImpactVerification({
    tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: true, engineSetMatches: false,
  });
  assert.equal(sonra.state, 'LIVE');
  assert.equal(sonra.impactState, 'UNMEASURED');
});

test('baseline + aynı motor setiyle takip → VERIFIED + MEASURED', async () => {
  const revision = await onayliRevision();
  let deployment = await createDeployment({
    tenantId: TENANT, revisionId: revision.id, targetId, impactBaseline: { score: 0.4, engines: ['a', 'b'] },
  });
  deployment = await recordReceipt({ tenantId: TENANT, deploymentId: deployment.id, receipt: { appliedHash: deployment.manifestHash } });
  deployment = await recordLiveVerification({ tenantId: TENANT, deploymentId: deployment.id, passed: true });

  const sonra = await recordImpactVerification({
    tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: true, engineSetMatches: true,
    impact: { before: 0.4, after: 0.55 },
  });
  assert.equal(sonra.state, 'VERIFIED');
  assert.equal(sonra.impactState, 'MEASURED');
  assert.deepEqual(sonra.impact, { before: 0.4, after: 0.55 });
});

test('⚠️⚠️ AYNI SONUÇ ikinci kez satır AÇMIYOR (son kayıt `checkedAt`e göre okunuyor)', async () => {
  /* ⚠️⚠️ NEDEN VAR (2026-08-28 karşıt inceleme turu). Tekilleştirme "son IMPACT
     kaydını" okuyor ve bunu `orderBy: { createdAt: 'desc' }` ile yapıyordu.
     `DeploymentVerification` modelinde `createdAt` KOLONU YOK, zaman damgası
     `checkedAt`. Gerçek Prisma orada PrismaClientValidationError fırlatıyor,
     yani etki ölçümünün ALTI kod yolu birden düşüyordu: uçta 500, nöbette hata
     yutuluyor, dağıtımlar sonsuza kadar LIVE + UNMEASURED kalıyordu. Belirti
     tam olarak sessiz.
     Düzenek de suç ortağıydı: her `create`de satıra `createdAt` damgalıyor ve
     şemada olmayan kolonu VAR gibi gösteriyordu (artık tablo bazlı, bkz.
     `test/sahte-prisma-sapmasi.test.js`). */
  const revision = await onayliRevision();
  let deployment = await createDeployment({
    tenantId: TENANT, revisionId: revision.id, targetId, impactBaseline: { score: 0.4, engines: ['a'] },
  });
  deployment = await recordReceipt({
    tenantId: TENANT, deploymentId: deployment.id, receipt: { appliedHash: deployment.manifestHash },
  });
  deployment = await recordLiveVerification({ tenantId: TENANT, deploymentId: deployment.id, passed: true });

  // Takip ölçümü yok: iki turda da AYNI sonuç (PENDING) yazılmalı, tek satır.
  await recordImpactVerification({ tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: false });
  await recordImpactVerification({ tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: false });

  const kayitlar = await prisma.deploymentVerification.findMany({
    where: { deploymentId: deployment.id, kind: 'IMPACT' },
  });
  assert.equal(kayitlar.length, 1,
    'aynı cümle her turda yeni satır açıyor: günlük nöbet + 100 canlı dağıtım = günde 100 kopya kayıt');
  assert.ok(kayitlar[0].checkedAt instanceof Date, 'zaman damgası `checkedAt` olmalı');
  assert.equal(kayitlar[0].createdAt, undefined,
    'bu modelde `createdAt` YOK; varmış gibi davranan her sorgu üretimde 500 verir');
});

test('DELIVERED durumdan doğrudan etki ölçümü uygulanamaz', async () => {
  const deployment = await teslimEdilmis();
  await assert.rejects(
    () => recordImpactVerification({ tenantId: TENANT, deploymentId: deployment.id, hasFollowUp: true }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

// ─────────────────────── iptal / hata / rollback ───────────────────────

test('PENDING iptal edilebilir, DELIVERED EDİLEMEZ', async () => {
  const bekleyen = await bekleyenDagitim();
  const iptal = await cancelDeployment({ tenantId: TENANT, deploymentId: bekleyen.id, reason: 'vazgeçildi' });
  assert.equal(iptal.state, 'CANCELLED');

  const teslim = await teslimEdilmis();
  await assert.rejects(
    () => cancelDeployment({ tenantId: TENANT, deploymentId: teslim.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('ROLLBACK YENİ KAYIT ÜRETİR, eskisini düzenlemez', async () => {
  await canliDagitim({ seo: { title: 'Birinci' } });
  const ikinci = await canliDagitim({ seo: { title: 'İkinci' } });

  const { rollback, original } = await rollbackDeployment({
    tenantId: TENANT, deploymentId: ikinci.id, reason: 'başlık yanlıştı',
  });

  assert.equal(original.state, 'ROLLED_BACK');
  assert.notEqual(rollback.id, ikinci.id, 'geri alma AYNI kaydı düzenlememeli');
  assert.equal(rollback.rollbackOfId, ikinci.id);
  // Geri alma da bir TESLİMDİR: kanıtı ayrı, bu yüzden PENDING doğar.
  assert.equal(rollback.state, 'PENDING');
  // Manifesti last-known-good içeriği taşır.
  assert.equal(rollback.manifest.seo.title, 'Birinci');
});

test('rollback İDEMPOTENT: ikinci çağrı üçüncü kayıt açmaz', async () => {
  await canliDagitim({ seo: { title: 'Birinci' } });
  const ikinci = await canliDagitim({ seo: { title: 'İkinci' } });
  const bir = await rollbackDeployment({ tenantId: TENANT, deploymentId: ikinci.id });
  const iki = await rollbackDeployment({ tenantId: TENANT, deploymentId: ikinci.id });
  assert.equal(iki.rollback.id, bir.rollback.id);
});

test('bilinen iyi hal yoksa rollback 409 (sessizce boş içerik basmaz)', async () => {
  const ilk = await canliDagitim({ seo: { title: 'Birinci' } });
  await assert.rejects(
    () => rollbackDeployment({ tenantId: TENANT, deploymentId: ilk.id }),
    (err) => { assert.equal(err.statusCode, 409); assert.match(err.message, /iyi bir yapılandırma yok/i); return true; }
  );
});

test('PENDING dağıtım geri alınamaz (henüz teslim edilmedi)', async () => {
  const bekleyen = await bekleyenDagitim();
  await assert.rejects(
    () => rollbackDeployment({ tenantId: TENANT, deploymentId: bekleyen.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('FAILED uç durumdur — üzerine geçiş yazılamaz', async () => {
  const deployment = await bekleyenDagitim();
  await failDeployment({ tenantId: TENANT, deploymentId: deployment.id, reason: 'ağ hatası' });
  await assert.rejects(
    () => recordReceipt({ tenantId: TENANT, deploymentId: deployment.id, receipt: { appliedHash: deployment.manifestHash } }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

/* ═══════ 2026-08-22: uç durumdan çıkış yolu ═══════ */

test('⚠️⚠️ BAŞARISIZ teslimden sonra YENİDEN teslim gerçekten çalışıyor', async () => {
  /* 08-17'de "düzeltildi" yazan hata hâlâ duruyordu: kapı uç durumdaki kaydı
     yeniden kullanmayı reddediyor ve akış `create`e düşüyor, ama
     `idempotencyKey` şemada `@unique` olduğu için `create` P2002 alıyor ve
     `catch` AYNI FAILED kaydı geri döndürüyordu.
     Gerçek senaryo: kullanıcı WordPress'i bağlamadan teslim ediyor (FAILED,
     not_connected), sonra bağlıyor ve yeniden deniyor. Eskiden connector HİÇ
     çağrılmıyordu ve panel donmuş eski hata metnini gösteriyordu; çıkış yolu
     yalnız yeni bir revision açmaktı ve kullanıcı bunu bilemiyordu. */
  const ilk = await bekleyenDagitim();
  await failDeployment({
    tenantId: TENANT, deploymentId: ilk.id, reason: 'Teslim reddedildi (not_connected).',
  });

  const ikinci = await createDeployment({
    tenantId: TENANT, revisionId: ilk.revisionId, targetId: ilk.targetId,
  });
  assert.equal(ikinci.id, ilk.id, 'yeni satır açıldı: idempotencyKey tek satır garantisini kaybetti');
  assert.equal(ikinci.state, 'PENDING',
    `uç durumdan çıkılamıyor (state ${ikinci.state}); teslim kalıcı olarak kilitli`);
  assert.match(ikinci.failureReason, /Yeniden teslim/,
    'önceki denemenin izi kaybolmuş: denetim izi bozuldu');
  assert.match(ikinci.failureReason, /not_connected/, 'önceki hata sebebi saklanmıyor');
});

test('⚠️ CANLI durumdaki dağıtım yeniden kullanılıyor (çift tıklama korunuyor)', async () => {
  /* Sıfırlama uç duruma ÖZGÜ: canlı bir dağıtımda idempotency kapısı hâlâ
     ikinci satır açmamalı, yoksa çift tıklama iki teslim üretirdi. */
  const ilk = await bekleyenDagitim();
  const ikinci = await createDeployment({
    tenantId: TENANT, revisionId: ilk.revisionId, targetId: ilk.targetId,
  });
  assert.equal(ikinci.id, ilk.id);
  assert.equal(ikinci.state, 'PENDING');
  assert.equal(ikinci.failureReason ?? null, null, 'canlı kayda "yeniden deneme" notu yazıldı');
});
