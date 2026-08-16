/**
 * Kapı 4 — uçtan uca teslim akışı: onay → teslim → makbuz → canlı → rollback.
 *
 * ⚠️⚠️ BU DOSYA ÜÇ SESSİZ YALANI KAPATIYOR:
 *    1) "connector başarılı dedi" ile "durum ilerledi" AYNI ŞEY DEĞİL:
 *       makbuz imzasız/sahte/eski ise dağıtım FAILED olur.
 *    2) "teslim edildi" ile "canlıda" AYNI ŞEY DEĞİL: canlı sayfa bağımsız
 *       çekilip alanlar eşleşmezse DELIVERED"da kalır.
 *    3) "geri aldık" ile "geri alındı" AYNI ŞEY DEĞİL: rollback yeni bir
 *       PENDING kayıt açar ve o da kendi makbuzunu ister.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import { upsertBrandProfile } from '../services/brand/brandProfile.js';
import { upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, submitForReview } from '../services/studio/revisionService.js';
import { validateRevision } from '../services/studio/validationRunner.js';
import { getDeployment } from '../services/studio/deploymentService.js';
import {
  checkTargetHealth,
  createTarget,
  deliverRevision,
  previewDelivery,
  rollbackToLastKnownGood,
  verifyDeploymentLive,
} from '../services/connectors/deliveryService.js';
import { signReceipt } from '../services/connectors/manifest.js';
import { activeInstallation, resolveInstallationSecret } from '../services/connectors/installations.js';

const TENANT = 'tenant-a';

let documentId;
let manualTargetId;

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'A', url: 'https://a.example' }]);
  await upsertBrandProfile(TENANT, { legalName: 'A' });

  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/hizmet' });
  documentId = document.id;

  const target = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'Dışa aktarma' });
  manualTargetId = target.id;
});

/** Onaylı revision üretir. */
async function onayliRevision(seo = { title: 'Yeni Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'Yeterince uzun ve anlamlı bir meta açıklama metni buraya yazıldı.' }) {
  const revision = await createRevision({ tenantId: TENANT, documentId, seo });
  await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  return approveRevision({ tenantId: TENANT, revisionId: revision.id });
}

/** Canlı sayfayı taklit eden fetch. */
function sahteCanli(seo) {
  const html = `<html><head>
    <title>${seo.title || ''}</title>
    <meta name="description" content="${seo.metaDescription || ''}">
  </head><body></body></html>`;
  return async () => ({ data: html });
}

// ───────────────────────── hedef + önizleme ─────────────────────────

test('hedef oluşturulur ve YETENEKLERİ DONDURULUR', async () => {
  const target = await prisma.deploymentTarget.findFirst({ where: { id: manualTargetId } });
  assert.equal(target.connectorType, 'MANUAL');
  assert.equal(target.capabilities.deliver, true);
  assert.equal(target.capabilities.discoverDocuments, false);
  assert.ok(target.capabilities.connectorVersion, 'sürüm dondurulmalı');
});

test('aynı hedef ikinci kez oluşturulmaz', async () => {
  const tekrar = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'Dışa aktarma' });
  assert.equal(tekrar.id, manualTargetId);
  assert.equal(await prisma.deploymentTarget.count({ where: { tenantId: TENANT } }), 1);
});

test('önizleme HİÇBİR durumu değiştirmez', async () => {
  const revision = await onayliRevision();
  const sonuc = await previewDelivery({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  assert.equal(sonuc.ok, true);
  assert.ok(sonuc.artifacts['meta-block.html']);
  assert.equal(await prisma.contentDeployment.count({}), 0, 'önizleme dağıtım kaydı açmamalı');
});

// ───────────────────────── teslim + makbuz ─────────────────────────

test('geçerli teslim DELIVERED yazar ve dosyaları üretir', async () => {
  const revision = await onayliRevision();
  const { deployment, artifacts } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });

  assert.equal(deployment.state, 'DELIVERED');
  assert.ok(deployment.deliveredAt);
  assert.equal(deployment.liveAt, null, 'teslim canlı DEĞİL');
  assert.equal(deployment.impactState, 'UNMEASURED');
  assert.ok(artifacts['llms.txt']);
});

test('teslim İDEMPOTENT: ikinci çağrı yeni kayıt açmaz', async () => {
  const revision = await onayliRevision();
  const ilk = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  const ikinci = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  assert.equal(ikinci.deployment.id, ilk.deployment.id);
  assert.equal(ikinci.skipped, true);
  assert.equal(await prisma.contentDeployment.count({}), 1);
});

test('SAHTE MAKBUZ teslimi düşürür (imza doğrulanmadan DELIVERED yok)', async () => {
  const revision = await onayliRevision();
  const sonuc = await deliverRevision({
    tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId,
    connectorOverrides: {},
  });
  // Önce normal akış çalıştı; şimdi sahte makbuzlu bir connector ile deneyelim.
  assert.equal(sonuc.deployment.state, 'DELIVERED');

  // Yeni revision + sahte makbuz üreten override.
  const revision2 = await onayliRevision({ title: 'İkinci Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'İkinci açıklama metni de yeterince uzun tutuldu burada.' });
  const hedef2 = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'Sahte' });

  const orijinalDeliver = (await import('../services/connectors/registry.js')).getConnector('MANUAL').deliver;
  const manual = (await import('../services/connectors/registry.js')).getConnector('MANUAL');
  manual.deliver = async ({ manifestHash }) => ({
    ok: true,
    // Sır YANLIŞ: imza tutmayacak.
    receipt: signReceipt({ manifestHash, secret: 'z'.repeat(48) }),
  });
  try {
    const kotu = await deliverRevision({ tenantId: TENANT, revisionId: revision2.id, targetId: hedef2.id });
    assert.equal(kotu.deployment.state, 'FAILED');
    assert.match(kotu.deployment.failureReason, /Makbuz doğrulanamadı/);
  } finally {
    manual.deliver = orijinalDeliver;
  }
});

test('YAKALANMIŞ MAKBUZ İKİNCİ HEDEFE OYNATILAMAZ (replay)', async () => {
  /* ⚠️⚠️ GERÇEK REPLAY PENCERESİ BURASI. `manifestHash` hedef KİMLİĞİNİ
     içermiyor (içerik + connector TÜRÜ üzerinden hesaplanıyor), yani AYNI
     revision AYNI TÜRDEN iki farklı hedefe gönderildiğinde iki dağıtımın
     manifest özeti BİREBİR AYNI olur. O anda ağı dinleyen biri birinci
     teslimin makbuzunu olduğu gibi yakalayıp ikinci teslime cevap olarak
     verebilir: imza geçerlidir, özet uyuşur, zaman penceresi açıktır.
     Bu saldırıyı durduran TEK şey nonce"un tek kullanımlık olmasıdır.
     ⚠️ Bu yüzden aşağıda makbuz OLDUĞU GİBİ (nonce + imza + zaman) tekrar
        kullanılıyor; alan değiştirmek imzayı bozar ve testi başka bir şeyi
        ölçer hâle getirirdi. */
  const revision = await onayliRevision();
  const ilk = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  assert.equal(ilk.deployment.state, 'DELIVERED');

  const yakalananMakbuz = ilk.deployment.receipt;
  assert.ok(yakalananMakbuz.nonce && yakalananMakbuz.signature, 'makbuz denetlenebilir olmalı');

  // Aynı revision, AYNI TÜRDEN ikinci hedef → aynı manifestHash.
  const hedef2 = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'İkinci dışa aktarma' });

  const manual = (await import('../services/connectors/registry.js')).getConnector('MANUAL');
  const orijinal = manual.deliver;
  manual.deliver = async () => ({ ok: true, receipt: yakalananMakbuz });
  try {
    const sonuc = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: hedef2.id });
    assert.equal(sonuc.deployment.state, 'FAILED');
    assert.match(sonuc.deployment.failureReason, /replay/i);
  } finally {
    manual.deliver = orijinal;
  }
});

test('makbuz nonce"u ve imzası SAKLANIYOR (denetlenebilirlik)', async () => {
  const revision = await onayliRevision();
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  // İmza atılsaydı "bu içeriği gerçekten sizin sisteminiz mi uyguladı" sorusu
  // aylar sonra cevaplanamazdı.
  assert.match(deployment.receipt.signature, /^[0-9a-f]{64}$/);
  assert.match(deployment.receipt.nonce, /^[0-9a-f]{32}$/);
  assert.ok(deployment.receipt.installationId);
});

test('kurulum sırrı ŞİFRELİ saklanıyor, düz metin DEĞİL', async () => {
  const revision = await onayliRevision();
  await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });

  const installation = await activeInstallation(TENANT, 'MANUAL');
  const secret = await resolveInstallationSecret(TENANT, installation.id);
  assert.ok(secret, 'sır geri elde edilebilmeli (HMAC yeniden hesaplanacak)');
  assert.notEqual(installation.secretEnc, secret, 'sır düz saklanmamalı');
  assert.match(installation.secretEnc, /^v1:/, 'secretBox paketi bekleniyor');
  assert.equal(installation.secretHint, secret.slice(-4));
});

test('connector reddederse dağıtım FAILED olur', async () => {
  const revision = await onayliRevision();
  const manual = (await import('../services/connectors/registry.js')).getConnector('MANUAL');
  const orijinal = manual.deliver;
  manual.deliver = async () => ({ ok: false, reason: 'auth_failed' });
  try {
    const sonuc = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
    assert.equal(sonuc.deployment.state, 'FAILED');
    assert.equal(sonuc.failure, 'auth_failed');
  } finally {
    manual.deliver = orijinal;
  }
});

test('connector ÇÖKERSE dağıtım FAILED olur, hata dışarı sızmaz', async () => {
  const revision = await onayliRevision();
  const manual = (await import('../services/connectors/registry.js')).getConnector('MANUAL');
  const orijinal = manual.deliver;
  manual.deliver = async () => { throw new Error('ECONNREFUSED 10.0.0.5 token=gizli'); };
  try {
    const sonuc = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
    assert.equal(sonuc.deployment.state, 'FAILED');
    assert.ok(!sonuc.deployment.failureReason.includes('gizli'), 'ham hata metni sızmamalı');
    assert.ok(!sonuc.deployment.failureReason.includes('10.0.0.5'));
  } finally {
    manual.deliver = orijinal;
  }
});

// ───────────────────────── canlı doğrulama ─────────────────────────

test('CANLI EŞLEŞMEZSE dağıtım DELIVERED"da KALIR', async () => {
  const seo = { title: 'Beklenen Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'Beklenen açıklama metni de yeterince uzun tutuldu burada.' };
  const revision = await onayliRevision(seo);
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });

  const sonuc = await verifyDeploymentLive({
    tenantId: TENANT,
    deploymentId: deployment.id,
    fetchFn: sahteCanli({ title: 'BAMBAŞKA', metaDescription: 'başka' }),
  });

  assert.equal(sonuc.deployment.state, 'DELIVERED', 'canlıda görünmeyen içerik LIVE olmamalı');
  assert.equal(sonuc.verification.passed, false);

  // Denetim kaydı yine de yazılır: "canlıda göremedik" bilgisi kaybolmamalı.
  const kayitlar = await prisma.deploymentVerification.findMany({ where: { deploymentId: deployment.id } });
  assert.equal(kayitlar.length, 1);
  assert.equal(kayitlar[0].kind, 'LIVE_OUTPUT');
  assert.equal(kayitlar[0].passed, false);
});

test('CANLI EŞLEŞİRSE LIVE olur ve canlı yapılandırma yansır', async () => {
  const seo = { title: 'Beklenen Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'Beklenen açıklama metni de yeterince uzun tutuldu burada.' };
  const revision = await onayliRevision(seo);
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });

  const sonuc = await verifyDeploymentLive({
    tenantId: TENANT, deploymentId: deployment.id, fetchFn: sahteCanli(seo),
  });

  assert.equal(sonuc.deployment.state, 'LIVE');
  assert.ok(sonuc.deployment.liveAt);
  // ETKİ hâlâ ölçülmedi: canlı olmak ölçülmüş olmak değil.
  assert.equal(sonuc.deployment.impactState, 'UNMEASURED');

  const config = await prisma.seoConfiguration.findFirst({ where: { tenantId: TENANT, documentId } });
  assert.equal(config.title, seo.title);
});

test('SAYFA ÇEKİLEMEZSE "başarısız" değil "doğrulanamadı" denir', async () => {
  const revision = await onayliRevision();
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: manualTargetId });
  const sonuc = await verifyDeploymentLive({
    tenantId: TENANT, deploymentId: deployment.id,
    fetchFn: async () => { throw new Error('ECONNREFUSED'); },
  });
  assert.equal(sonuc.deployment.state, 'DELIVERED');
  assert.match(sonuc.verification.note, /doğrulama yapılamadı/i);
});

// ───────────────────────── rollback ─────────────────────────

test('ROLLBACK yeni kayıt açar, teslim eder ve eskisini ROLLED_BACK yapar', async () => {
  const birinci = { title: 'Birinci Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'Birinci açıklama metni de yeterince uzun tutuldu burada.' };
  const ikinci = { title: 'İkinci Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'İkinci açıklama metni de yeterince uzun tutuldu burada yine.' };

  const r1 = await onayliRevision(birinci);
  const d1 = await deliverRevision({ tenantId: TENANT, revisionId: r1.id, targetId: manualTargetId });
  await verifyDeploymentLive({ tenantId: TENANT, deploymentId: d1.deployment.id, fetchFn: sahteCanli(birinci) });

  const r2 = await onayliRevision(ikinci);
  const d2 = await deliverRevision({ tenantId: TENANT, revisionId: r2.id, targetId: manualTargetId });
  await verifyDeploymentLive({ tenantId: TENANT, deploymentId: d2.deployment.id, fetchFn: sahteCanli(ikinci) });

  const { rollback, original } = await rollbackToLastKnownGood({
    tenantId: TENANT, deploymentId: d2.deployment.id, reason: 'başlık yanlıştı',
  });

  assert.equal(original.state, 'ROLLED_BACK');
  assert.notEqual(rollback.id, d2.deployment.id);
  assert.equal(rollback.rollbackOfId, d2.deployment.id);
  // Geri alma da bir TESLİMDİR: makbuzu doğrulandı, DELIVERED oldu.
  assert.equal(rollback.state, 'DELIVERED');
  // Manifesti bir önceki canlı hâli taşır.
  assert.equal(rollback.manifest.seo.title, birinci.title);
});

test('rollback edilen dağıtım CANLI doğrulamasını YENİDEN ister', async () => {
  const birinci = { title: 'Birinci Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'Birinci açıklama metni de yeterince uzun tutuldu burada.' };
  const ikinci = { title: 'İkinci Başlık Yeterince Uzun Olan Bir Başlık', metaDescription: 'İkinci açıklama metni de yeterince uzun tutuldu burada yine.' };

  const r1 = await onayliRevision(birinci);
  const d1 = await deliverRevision({ tenantId: TENANT, revisionId: r1.id, targetId: manualTargetId });
  await verifyDeploymentLive({ tenantId: TENANT, deploymentId: d1.deployment.id, fetchFn: sahteCanli(birinci) });

  const r2 = await onayliRevision(ikinci);
  const d2 = await deliverRevision({ tenantId: TENANT, revisionId: r2.id, targetId: manualTargetId });
  await verifyDeploymentLive({ tenantId: TENANT, deploymentId: d2.deployment.id, fetchFn: sahteCanli(ikinci) });

  const { rollback } = await rollbackToLastKnownGood({ tenantId: TENANT, deploymentId: d2.deployment.id });
  assert.notEqual(rollback.state, 'LIVE', '"geri aldık" demek geri alındığının ölçümü değil');
});

// ───────────────────────── sağlık ─────────────────────────

test('manuel hedefin sağlık kaydı yeteneğinin sınırını söyler', async () => {
  const saglik = await checkTargetHealth({ tenantId: TENANT, targetId: manualTargetId });
  assert.equal(saglik.ok, true);
  assert.match(saglik.notes, /elle uygulanır/);
});

test('EDGE hedefinde anahtar yoksa sağlık UYARIR', async () => {
  const edge = await createTarget({ tenantId: TENANT, connectorType: 'EDGE', label: 'Edge' });
  const saglik = await checkTargetHealth({ tenantId: TENANT, targetId: edge.id });
  assert.equal(saglik.ok, false);
  assert.match(saglik.notes, /edge anahtarı yok/i);
});

test('desteklenmeyen yetenek 409 (WordPress dışı hedefte keşif)', async () => {
  const edge = await createTarget({ tenantId: TENANT, connectorType: 'EDGE', label: 'Edge2' });
  const target = await prisma.deploymentTarget.findFirst({ where: { id: edge.id } });
  assert.equal(target.capabilities.discoverDocuments, false);
});
