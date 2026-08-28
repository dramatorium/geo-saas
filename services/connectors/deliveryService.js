/**
 * DAĞITIM ORKESTRASYONU — merkezî durum makinesi ile connector"lar arasındaki köprü.
 *
 * ⚠️⚠️ DURUM GEÇİŞLERİNİ BU DOSYA YAZMAZ. Her geçiş
 *    services/studio/deploymentService.js üzerinden gider ve oradaki guard"lara
 *    tabidir. Burada yapılan tek şey connector"ı çağırmak ve dönen sonucu o
 *    fonksiyonlara TAŞIMAK. Böylece "connector başarılı dedi" ile "durum
 *    ilerledi" arasında tek bir kapı kalır; iki ayrı yerden durum yazan bir
 *    tasarımda o kapı er ya da geç atlanır.
 *
 * ⚠️⚠️ HER CONNECTOR AYNI KURALLARA TABİ. WordPress"e özel bir kısayol, Edge"e
 *    özel bir "zaten bizim sistemimiz, doğrulamaya gerek yok" istisnası YOK.
 *    Edge"de uygulayan taraf Okami"nin kendisi olsa bile LIVE için halka açık
 *    sayfa çekilir.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import logger from '../logger.js';
import { getDocument } from '../studio/documentService.js';
import { getRevision } from '../studio/revisionService.js';
import {
  buildDeploymentManifest,
  createDeployment,
  failDeployment,
  getDeployment,
  manifestHashOf,
  recordLiveVerification,
  recordReceipt,
  rollbackDeployment,
} from '../studio/deploymentService.js';
import { getBrandProfile } from '../brand/brandProfile.js';
import { assertCapability, capabilitySnapshot } from './contract.js';
import {
  activeInstallation,
  consumeNonce,
  createInstallation,
  resolveInstallationSecret,
  touchInstallation,
} from './installations.js';
import { ensureFreshValidation } from '../studio/validationRunner.js';
import { verifyLiveOutput } from './liveVerifier.js';
import { buildSignedEnvelope, verifyReceipt } from './manifest.js';
import { getConnector } from './registry.js';

/**
 * Connector"a giden revision"ı MANİFESTTEKİ ÇÖZÜLMÜŞ içerikle giydirir.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). `buildDeploymentManifest` yer tutucuları
 *    çözüyor (`[TELEFON]` -> gerçek numara) ve `manifestHash` ÇÖZÜLMÜŞ içeriği
 *    özetliyor; connector"lar ise müşteriye giden `seo` bloğunu HAM
 *    `revision`dan üretiyordu. Ölçüldü, WordPress connector"ın gövdesi:
 *      title:       "Kombi servisi - [TELEFON]"
 *      description: "Bize ulasin: [TELEFON] / [EPOSTA]"
 *    Eklenti (`okami_rest_apply`) yalnız bu ÜST DÜZEY `seo` bloğunu post
 *    meta"ya yazıyor, `manifest.seo`ya hiç bakmıyor: jeton müşterinin CANLI
 *    sayfasına basılıyordu. 08-19"da kapatılan deliğin connector ucundan geri
 *    açılması (manifest doğruydu, teslim edilen paket değildi).
 * ⚠️⚠️ İKİNCİ SONUÇ, DAHA SİNSİ: `verifyDeploymentLive` beklentiyi manifestten
 *    (çözülmüş) alıp canlıyı (jetonlu) karşılaştırıyor. `title` ve
 *    `metaDescription` KRİTİK alan olduğu için doğrulama hiçbir zaman geçmiyor,
 *    dağıtım sonsuza kadar DELIVERED"da kalıyor ve arıza yanlış katmanda
 *    (canlı doğrulayıcıda) aranıyordu.
 * ⚠️ TEK YERDE ÇÖZÜLDÜ: üç connector"ın (WordPress / manuel / edge) hem teslim
 *    hem önizleme yolu buradan besleniyor. Düzeltme connector"ların içine
 *    yazılsaydı dördüncü connector eklendiğinde aynı hata yeniden doğardı.
 */
function manifestliRevision(revision, manifest) {
  const m = manifest && typeof manifest === 'object' ? manifest : null;
  if (!m || !m.seo || typeof m.seo !== 'object') {
    /* ⚠️ Bu dala düşülmemeli: teslim de önizleme de manifesti ÖNCE üretiyor.
       Sessizce ham revision"a dönmek jetonun müşteriye gitmesi demek olduğu
       için en azından iz bırakılıyor. Fırlatmıyoruz: manifest şekli eski olan
       (schemaVersion atlamış) bir kayıt yüzünden teslim yolunu komple
       kapatmak, jeton riskinden daha büyük bir hasar olurdu. */
    logger.warn('[connector] manifest seo bloğu yok, ham revision kullanılıyor', {
      revisionId: revision?.id || null,
    });
    return revision;
  }
  return {
    ...revision,
    seo: m.seo,
    // ⚠️ `hasOwnProperty`: manifest `bodyHtml: null` taşıyabilir ve bu "gövde
    //    yok" demektir; `||` ile yazsaydık ham gövde geri sızardı.
    bodyHtml: Object.prototype.hasOwnProperty.call(m, 'bodyHtml') ? m.bodyHtml : (revision?.bodyHtml ?? null),
  };
}

/**
 * Hedef oluşturur ve connector"ın YETENEKLERİNİ DONDURUR.
 *
 * ⚠️ Yetenek fotoğrafı hedefe yazılıyor: connector sürümü değişip bir yetenek
 *    kaybolursa, o hedefe yapılmış eski dağıtımların hangi güvenceyle yapıldığı
 *    kayıtta kalır.
 */
export async function createTarget({ tenantId, connectorType, label, config = null, isDefault = false } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const connector = getConnector(connectorType);
  const cleanLabel = String(label || connectorType).trim().slice(0, 120) || connectorType;

  const existing = await prisma.deploymentTarget.findFirst({
    where: { tenantId, connectorType, label: cleanLabel },
  });
  if (existing) return existing;

  return prisma.deploymentTarget.create({
    data: {
      tenantId,
      connectorType,
      label: cleanLabel,
      config: config && typeof config === 'object' ? config : undefined,
      capabilities: capabilitySnapshot(connector),
      isDefault: Boolean(isDefault),
    },
  });
}

export async function listTargets(tenantId) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  return prisma.deploymentTarget.findMany({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
}

/**
 * Hedef için kurulumu ve HAM paylaşılan sırrı hazırlar (yoksa kurulum açar).
 *
 * ⚠️ Sır şifreli saklandığı için var olan kurulumda da geri elde edilebiliyor.
 *    Yalnız hash saklasaydık ikinci bir teslim İMKÂNSIZ olurdu (bkz.
 *    prisma/schema.prisma → ConnectorInstallation.secretEnc notu).
 */
async function ensureInstallation(tenantId, connectorType) {
  const existing = await activeInstallation(tenantId, connectorType);
  if (existing) {
    const secret = await resolveInstallationSecret(tenantId, existing.id);
    return { installation: existing, secret };
  }
  return createInstallation({ tenantId, connectorType });
}

/**
 * Önizleme — hiçbir şey teslim edilmez, hiçbir durum değişmez.
 */
export async function previewDelivery({ tenantId, revisionId, targetId } = {}) {
  const revision = await getRevision(tenantId, revisionId);
  const document = await getDocument(tenantId, revision.documentId);
  const target = await prisma.deploymentTarget.findFirst({ where: { id: targetId, tenantId } });
  if (!target) throw new AppError('Dağıtım hedefi bulunamadı.', 404);

  const connector = getConnector(target.connectorType);
  assertCapability(connector, 'preview');

  /* ⚠️⚠️ ÖNİZLEME DE YER TUTUCU KAPISINDAN GEÇİYOR (2026-08-22 denetim bulgusu).
     Eskiden `buildDeploymentManifest` HİÇ çağrılmıyordu ve marka profili hiç
     okunmuyordu, yani teslim yolunun 409 `CONTENT_PLACEHOLDER_UNRESOLVED` ile
     durdurduğu içerik burada KOPYALA-YAPIŞTIRA HAZIR paket olarak çıkıyordu.
     Ölçüldü, üretilen `meta-block.html`:
       <title>Kombi servisi - [TELEFON]</title>
       <meta name="description" content="Bize ulasin: [TELEFON] / [EMAIL]">
     ve `KURULUM.txt` "meta-block.html içeriğini sayfanın <head> bölümüne
     yapıştırın" diyordu. Müşteri sitesinin başlığında `[TELEFON]` yazması,
     ürünün "kapalı dünya" sözünü doğrudan bozan görünür bir hata.
     ⚠️ İKİNCİ KUSUR AYNI ÇAĞRIDA: `manifest`/`manifestHash` connector'a hiç
        geçirilmiyordu, o yüzden pakete `manifest.json` olarak `{}` yazılıyordu. */
  const profile = await getBrandProfile(tenantId);
  const manifest = buildDeploymentManifest({
    document, revision, connectorType: target.connectorType, profile,
  });
  /* ⚠️ ÖNİZLEME PAKETİ DE MANİFESTTEN BESLENİYOR (2026-08-28). Manifest
     üretiliyor ama connector"a HAM `revision` geçiliyordu; `manualConnector`
     `meta-block.html`i `revision.seo`dan kurduğu için önizleme paketinde
     `<title>Kombi servisi - [TELEFON]</title>` çıkıyordu ve KURULUM.txt onu
     "sayfanızın <head> bölümüne yapıştırın" diyordu. */
  return connector.preview({
    tenantId,
    document,
    revision: manifestliRevision(revision, manifest),
    manifest,
    manifestHash: manifestHashOf(manifest),
  });
}

/**
 * TESLİM: hedefe uygula, makbuzu doğrula, DELIVERED"a taşı.
 *
 * @param {object} p
 * @param {string} [p.secret] Ham paylaşılan sır (yoksa kurulum sırasında üretilen kullanılır)
 */
export async function deliverRevision({ tenantId, revisionId, targetId, secret = null, impactBaseline = null, connectorOverrides = {} } = {}) {
  /* ⚠️⚠️ TESLİMDEN ÖNCE DOĞRULAMA TAZELENİYOR (08-17 hata düzeltmesi).
     `createDeployment` yalnız `validationState === 'PASSED'` diye bakıyordu ve o
     damgayı HİÇBİR ŞEY bayatlatmıyordu: `upsertBrandProfile` mevcut revision'ların
     damgasına dokunmuyor, `ensureFreshValidation` ise yazılmış ve TESTLİ olduğu
     hâlde hiçbir yerden çağrılmıyordu (bu depoda altıncı kez aynı sınıf: yazılıp
     bağlanmamış alt sistem). Sonuç: taslak doğrulanıp onaylandıktan SONRA müşteri
     marka profiline bir yasaklı iddia eklese ya da bir hizmeti silse bile, bayat
     PASSED damgası teslimi geçiriyordu; artık ihlal olan içerik yayınlanıyordu.
     `deploymentService.js` içindeki kapının kendi yorumu zaten bunu vaat ediyordu:
     "bir zamanlar onaylanmıştı bugün teslim etmek için yeterli değil". */
  await ensureFreshValidation({ tenantId, revisionId });

  const deployment = await createDeployment({ tenantId, revisionId, targetId, impactBaseline });

  // Zaten teslim edilmişse tekrar gönderme (idempotent).
  if (deployment.state !== 'PENDING') return { deployment, skipped: true };

  const revision = await getRevision(tenantId, revisionId);
  const document = await getDocument(tenantId, revision.documentId);
  const connector = getConnector(deployment.connectorType);
  assertCapability(connector, 'deliver');

  const { installation, secret: freshSecret } = await ensureInstallation(tenantId, deployment.connectorType);
  const sharedSecret = secret || freshSecret;
  if (!sharedSecret) {
    /* ⚠️ HAM SIR SUNUCUDA DURUYOR (AES-256-GCM ile `secretEnc`), yalnız hash"i
       değil; `resolveInstallationSecret` her teslimde çözüyor (gerekçe:
       prisma/schema.prisma ConnectorInstallation.secretEnc notu, HMAC bir API
       anahtarı değil PAYLAŞILAN SIRDIR ve imza yeniden hesaplanmak zorunda).
       Buraya düşmek sırrı hiç saklamadığımız anlamına GELMEZ, ÇÖZEMEDİK
       demektir: şifreleme anahtarı döndü/eksik ya da kayıt bozuldu. Tek çıkış
       yolu yeni sır üretmek. (08-28 turuna kadar bu yorum kodun tersini
       söylüyordu; nöbetçi test/connector-sir-yorumu.test.js.) */
    await failDeployment({
      tenantId,
      deploymentId: deployment.id,
      reason: 'Connector paylaşılan sırrı elde yok. Kurulum anahtarını yeniden üretin.',
    });
    return { deployment: await getDeployment(tenantId, deployment.id), skipped: false };
  }

  const envelope = buildSignedEnvelope({
    manifest: deployment.manifest,
    manifestHash: deployment.manifestHash,
    secret: sharedSecret,
  });

  let result;
  try {
    result = await connector.deliver({
      tenantId,
      document,
      // ⚠️ HAM revision DEĞİL: jetonlar manifeste çözülmüş hâlde duruyor.
      revision: manifestliRevision(revision, deployment.manifest),
      manifest: deployment.manifest,
      manifestHash: deployment.manifestHash,
      envelope,
      secret: sharedSecret,
      ...connectorOverrides,
    });
  } catch (err) {
    logger.warn('[connector] teslim hatası', { connectorType: deployment.connectorType, message: err?.message });
    await failDeployment({ tenantId, deploymentId: deployment.id, reason: 'Hedefe bağlanılamadı.' });
    return { deployment: await getDeployment(tenantId, deployment.id), skipped: false };
  }

  if (!result?.ok) {
    /* ⚠️⚠️ SAĞLAYICININ KENDİ MESAJI ARTIK KAYBOLMUYOR (08-17). Connector
       `{ok:false, reason, detail}` döndürüyor ama `detail` hiçbir yere
       yazılmıyordu ve bu dalda log da yoktu (log yalnız istisna dalındaydı).
       Destek elinde sadece "auth_failed" kalıyor, sebebini göremiyordu: yanlış
       uygulama parolası mı, eski eklenti mi, paylaşılan sır uyuşmazlığı mı?
       Arıza yanlış katmanda aranıyordu. `detail` sır içermiyor. */
    const ayrinti = String(result?.detail || '').slice(0, 300);
    logger.warn('[connector] teslim reddedildi', {
      connectorType: deployment.connectorType,
      reason: result?.reason || 'bilinmeyen',
      detail: ayrinti || null,
    });
    await failDeployment({
      tenantId,
      deploymentId: deployment.id,
      reason: `Teslim reddedildi (${result?.reason || 'bilinmeyen'}).${ayrinti ? ` Hedefin yanıtı: ${ayrinti}` : ''}`,
    });
    return { deployment: await getDeployment(tenantId, deployment.id), skipped: false, failure: result?.reason || null };
  }

  // ⚠️⚠️ MAKBUZ İMZASI DOĞRULANMADAN DELIVERED YAZILMAZ. İmzasız bir makbuz
  //    "uyguladım" diyen herhangi biri tarafından üretilebilirdi.
  const receiptCheck = verifyReceipt({
    receipt: result.receipt,
    manifestHash: deployment.manifestHash,
    secret: sharedSecret,
  });
  if (!receiptCheck.ok) {
    await failDeployment({
      tenantId,
      deploymentId: deployment.id,
      reason: `Makbuz doğrulanamadı (${receiptCheck.reason}).`,
    });
    return { deployment: await getDeployment(tenantId, deployment.id), skipped: false, failure: receiptCheck.reason };
  }

  // Replay: aynı makbuz nonce"u ikinci kez kabul edilmez.
  const fresh = await consumeNonce(installation.id, result.receipt.nonce);
  if (!fresh) {
    await failDeployment({ tenantId, deploymentId: deployment.id, reason: 'Makbuz tekrar oynatıldı (replay).' });
    return { deployment: await getDeployment(tenantId, deployment.id), skipped: false, failure: 'replay_detected' };
  }

  await touchInstallation(tenantId, installation.id, result.conflicts?.length ? { conflicts: result.conflicts } : null);

  const updated = await recordReceipt({
    tenantId,
    deploymentId: deployment.id,
    receipt: { ...result.receipt, installationId: installation.id },
  });

  return { deployment: updated, skipped: false, artifacts: result.artifacts || null, conflicts: result.conflicts || [] };
}

/**
 * CANLI DOĞRULAMA: sayfayı bağımsız çek, alanları karşılaştır, LIVE"a taşı.
 *
 * ⚠️ Makbuz burada HİÇ KULLANILMIYOR, bilerek.
 */
export async function verifyDeploymentLive({ tenantId, deploymentId, fetchFn = null } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);
  const revision = await getRevision(tenantId, deployment.revisionId);
  const document = await getDocument(tenantId, deployment.documentId);
  const connector = getConnector(deployment.connectorType);
  assertCapability(connector, 'verify');

  /* ⚠️⚠️ BEKLENTİ MANİFESTTEN OKUNUYOR, REVISION'DAN DEĞİL (08-17 düzeltmesi).
     Geri alma kaydı `revisionId` olarak GERİ ALINAN (kötü) revision'ı işaret
     ediyor; manifest ise doğru içeriği (last-known-good) taşıyor. Beklenti
     revision'dan okununca iki yanlış aynı anda oluyordu:
       • Gerçekten uygulanmış bir geri alma "canlıda göremedik" diye DELIVERED'da
         kalıyor, yani başarılı geri alma asla LIVE olamıyordu.
       • Uygulanmamış bir geri alma (site eski sayfayı önbellekten veriyor)
         "canlıda doğrulandı" damgası alıyordu; üstelik `lastKnownGood` kötü
         hâlle eziliyor ve geri dönüş noktası KURTARILAMAZ şekilde kayboluyordu.
     Manifest her dağıtım için "ne teslim edildi" sorusunun tek doğru kaynağı. */
  const beklenenRevision = deployment.manifest && typeof deployment.manifest === 'object' && deployment.manifest.seo
    ? { ...revision, seo: deployment.manifest.seo }
    : revision;

  const result = await connector.verify({
    tenantId,
    document,
    revision: beklenenRevision,
    verifyLive: (args) => verifyLiveOutput({ ...args, fetchFn }),
  });

  const updated = await recordLiveVerification({
    tenantId,
    deploymentId,
    passed: Boolean(result?.passed),
    observed: result?.observed || null,
    observedHash: result?.observedHash || null,
    note: result?.note || null,
  });

  return { deployment: updated, verification: result };
}

/**
 * GERİ ALMA: yeni dağıtım kaydı açar ve last-known-good"u hedefe uygular.
 *
 * ⚠️ Yeni kayıt PENDING doğar ve buradan teslim edilir; "geri aldık" demek
 *    geri alındığının ölçümü değildir.
 */
export async function rollbackToLastKnownGood({ tenantId, deploymentId, reason = null, secret = null } = {}) {
  const { rollback, original } = await rollbackDeployment({ tenantId, deploymentId, reason });

  const connector = getConnector(rollback.connectorType);
  assertCapability(connector, 'rollback');

  const document = await getDocument(tenantId, rollback.documentId);
  const { installation, secret: freshSecret } = await ensureInstallation(tenantId, rollback.connectorType);
  const sharedSecret = secret || freshSecret;
  if (!sharedSecret) {
    await failDeployment({ tenantId, deploymentId: rollback.id, reason: 'Connector paylaşılan sırrı elde yok.' });
    return { rollback: await getDeployment(tenantId, rollback.id), original };
  }

  const envelope = buildSignedEnvelope({
    manifest: rollback.manifest,
    manifestHash: rollback.manifestHash,
    secret: sharedSecret,
  });

  let result;
  try {
    result = await connector.rollback({
      tenantId,
      document,
      manifest: rollback.manifest,
      manifestHash: rollback.manifestHash,
      envelope,
      secret: sharedSecret,
      /* ⚠️ Geri alma zaten manifestten besleniyordu; aynı yardımcıya bağlandı
         ki üç yolun (önizleme/teslim/geri alma) şekli birbirinden ayrışmasın. */
      revision: manifestliRevision(
        { id: rollback.revisionId, contentHash: rollback.manifest?.contentHash || null },
        rollback.manifest,
      ),
    });
  } catch (err) {
    logger.warn('[connector] rollback hatası', { message: err?.message });
    await failDeployment({ tenantId, deploymentId: rollback.id, reason: 'Hedefe bağlanılamadı.' });
    return { rollback: await getDeployment(tenantId, rollback.id), original };
  }

  if (!result?.ok) {
    await failDeployment({ tenantId, deploymentId: rollback.id, reason: `Geri alma reddedildi (${result?.reason || 'bilinmeyen'}).` });
    return { rollback: await getDeployment(tenantId, rollback.id), original };
  }

  const receiptCheck = verifyReceipt({ receipt: result.receipt, manifestHash: rollback.manifestHash, secret: sharedSecret });
  if (!receiptCheck.ok) {
    await failDeployment({ tenantId, deploymentId: rollback.id, reason: `Makbuz doğrulanamadı (${receiptCheck.reason}).` });
    return { rollback: await getDeployment(tenantId, rollback.id), original };
  }

  const fresh = await consumeNonce(installation.id, result.receipt.nonce);
  if (!fresh) {
    await failDeployment({ tenantId, deploymentId: rollback.id, reason: 'Makbuz tekrar oynatıldı (replay).' });
    return { rollback: await getDeployment(tenantId, rollback.id), original };
  }

  const updated = await recordReceipt({
    tenantId,
    deploymentId: rollback.id,
    receipt: { ...result.receipt, installationId: installation.id },
  });

  return { rollback: updated, original, artifacts: result.artifacts || null };
}

/** Hedefin sağlık + çakışma durumu. */
export async function checkTargetHealth({ tenantId, targetId } = {}) {
  const target = await prisma.deploymentTarget.findFirst({ where: { id: targetId, tenantId } });
  if (!target) throw new AppError('Dağıtım hedefi bulunamadı.', 404);
  const connector = getConnector(target.connectorType);
  assertCapability(connector, 'healthCheck');
  return connector.healthCheck({ tenantId, target });
}

export default {
  createTarget,
  listTargets,
  previewDelivery,
  deliverRevision,
  verifyDeploymentLive,
  rollbackToLastKnownGood,
  checkTargetHealth,
};
