/**
 * ContentDeployment yaşam döngüsü — TESLİM, CANLI ve ETKİ kapıları.
 *
 * Bu dosya ürünün dürüstlük sözünü kod olarak taşıyor. Üç kapı, üç ayrı kanıt:
 *
 *   PENDING → DELIVERED : GEÇERLİ MAKBUZ (appliedHash === manifestHash)
 *   DELIVERED → LIVE    : BAĞIMSIZ canlı çıktı doğrulaması (passed=true)
 *   LIVE → VERIFIED     : baseline + AYNI motor setiyle takip ölçümü
 *
 * ⚠️⚠️ MAKBUZ DELIVERED"DA DURUR. Makbuz connector"ın "aldım, uyguladım" DİYEN
 *    beyanıdır; canlıda göründüğünün ölçümü DEĞİLDİR. Eklenti kaydı yazıp cache
 *    yüzünden hiç yayınlamamış olabilir. Bu yüzden `recordReceipt` asla LIVE ya
 *    da VERIFIED yazmaz, yazamaz.
 *
 * ⚠️⚠️ ETKİ DURUMU AYRI EKSEN. Bir dağıtım LIVE olup etkisi UNMEASURED
 *    kalabilir. `state` ile `impactState` bilerek iki ayrı kolon; birleştirmek
 *    "canlı = işe yaradı" yalanını üretirdi.
 *
 * ⚠️ ROLLBACK ESKİ KAYDI DÜZENLEMEZ. Yeni bir ContentDeployment açar
 *    (`rollbackOfId` eskiyi işaret eder). "Ne zaman neyi geri aldık" izi
 *    silinmez.
 */

import crypto from 'crypto';

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  acceptsImpactVerification,
  acceptsLiveVerification,
  computeImpactState,
  deploymentMachine,
  isRollbackable,
} from './deploymentState.js';
import { canonicalSeoJson, normalizeSeo } from './seoShape.js';
import { getRevision } from './revisionService.js';
import { getDocument } from './documentService.js';
import { resolvePlaceholders } from '../brand/placeholders.js';
import { getBrandProfile } from '../brand/brandProfile.js';

export const MANIFEST_SCHEMA_VERSION = 1;

/** SeoConfiguration"a yansıyan alanlar (canlı projeksiyon). */
const LIVE_FIELDS = [
  'title', 'metaDescription', 'canonicalUrl', 'robotsIndex', 'robotsFollow',
  'ogTitle', 'ogDescription', 'ogImageUrl', 'twitterCard', 'schemaJson', 'llmsTxt',
];

/**
 * LIVE_FIELDS içinde `Json?` olan alanlar.
 *
 * ⚠️⚠️ BU LİSTE HAYATİ. Canlı projeksiyon `...liveData` SPREAD"i ile yazılıyor,
 *    yani statik nöbetçi (test/prisma-json-null.test.js) çağrının içinde
 *    `schemaJson:` metnini GÖREMİYOR ve bu yolu denetleyemiyor. Boş schema"lı
 *    ilk canlı dağıtımda düz `null` gerçek Prisma"da 500 verirdi; sahte istemci
 *    kabul ettiği için testler yeşil kalırdı. Sentinel dönüşümü elle yapılıyor.
 */
const LIVE_JSON_FIELDS = new Set(['schemaJson']);

/** Canlı projeksiyon gövdesi — Json? alanlar sentinel"e çevrilir. */
function toLiveData(seo) {
  const data = {};
  for (const field of LIVE_FIELDS) {
    const value = seo[field] ?? null;
    data[field] = value === null && LIVE_JSON_FIELDS.has(field) ? Prisma.DbNull : value;
  }
  return data;
}

/**
 * Teslim manifesti — DETERMİNİSTİK.
 *
 * ⚠️ ZAMAN DAMGASI YOK, bilerek. Manifest"e `issuedAt` koysaydık aynı revision
 *    her çağrıda farklı hash üretir, idempotency çöker ve makbuz karşılaştırması
 *    imkânsızlaşırdı. Zaman bilgisi kaydın kendi `createdAt` alanında duruyor.
 */
/* Yer tutucu çözülen metin alanları. `schemaJson` BİLEREK YOK: JSON içinde
   jeton aramak, çözülen değerin JSON kaçışını da üstlenmek demek; kilitli
   alanlar zaten görünür metinde geçiyor. */
const YER_TUTUCU_ALANLARI = ['title', 'metaDescription', 'ogTitle', 'ogDescription', 'llmsTxt'];

export function buildDeploymentManifest({ document, revision, connectorType, profile = null }) {
  /* ⚠️⚠️ YER TUTUCULAR BURADA ÇÖZÜLÜYOR, DAHA ÖNCE HİÇBİR YERDE ÇÖZÜLMÜYORDU.
     Ölçülen açık (08-19): `autoFix` kilitli alanın DÜZ değerini `[TELEFON]`
     jetonuna çeviriyor (doğru: kilitli değer içerikte düz yazılmasın), doğrulama
     jetonu yalnız KONTROL için çözüyor (`validator.js`), ve `deploymentService`
     `revision.bodyHtml`i OLDUĞU GİBİ manifeste koyuyordu. Yani kilitli telefonu
     olan bir müşterinin CANLI SAYFASINDA `[TELEFON]` yazıyordu.
     ⚠️ Çözüm neden BURADA, doğrulamada değil: doğrulama anında çözersek `autoFix`
        bir sonraki turda değeri yine jetona çevirir ve salınım kurulur. Jeton
        depoda kalmalı (kilitli değer revision'da düz yazılmasın), yalnız TESLİM
        anında gerçek değere dönmeli.
     ⚠️ Hash'ten ÖNCE: `manifestHashOf` çözülmüş gövdeyi özetliyor, yani makbuz
        gerçekten uygulanan içeriği doğruluyor. Profil değişirse hash de değişir;
        bu doğru, çünkü teslim edilen içerik gerçekten değişti.
     ⚠️ `profile` GEÇİLMEZSE jeton olduğu gibi kalır ve aşağıdaki kapı teslimi
        durdurur; sessizce ham jeton göndermek en kötü seçenekti. */
  const seo = normalizeSeo(revision.seo);
  const cozulmemis = new Set();
  if (profile) {
    for (const alan of YER_TUTUCU_ALANLARI) {
      if (typeof seo[alan] !== 'string' || !seo[alan]) continue;
      const c = resolvePlaceholders(seo[alan], profile);
      seo[alan] = c.text;
      for (const t of [...c.unresolved, ...c.unknown]) cozulmemis.add(t);
    }
  }
  let bodyHtml = revision.bodyHtml || null;
  if (profile && typeof bodyHtml === 'string' && bodyHtml) {
    const c = resolvePlaceholders(bodyHtml, profile);
    bodyHtml = c.text;
    for (const t of [...c.unresolved, ...c.unknown]) cozulmemis.add(t);
  }

  /* Kalan jeton = teslim edilemez. Doğrulama bunu zaten `BRAND_PLACEHOLDER_UNRESOLVED`
     ile bloklamalıydı; buraya düşmesi profilin ONAYDAN SONRA boşaltıldığı anlamına
     gelir. Ham jetonu müşterinin sayfasına basmaktansa teslimi durdurmak doğru. */
  const kalan = [...cozulmemis, ...bulunanJetonlar(seo, bodyHtml, profile)];
  if (kalan.length) {
    throw new AppError('İçerikte çözülmemiş yer tutucu var; marka profilini tamamlayın.', 409, {
      code: 'CONTENT_PLACEHOLDER_UNRESOLVED',
      placeholders: [...new Set(kalan)],
    });
  }

  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    tenantId: revision.tenantId,
    documentId: document.id,
    canonicalUrl: document.canonicalUrl,
    externalDocumentId: document.externalDocumentId || null,
    connectorType,
    revisionId: revision.id,
    revisionNumber: revision.revisionNumber,
    contentHash: revision.contentHash,
    seo,
    bodyHtml,
  };
}

/* `profile` hiç verilmediyse çözüm koşmaz; jeton yine de kaçmasın diye
   metinler ayrıca taranıyor. */
function bulunanJetonlar(seo, bodyHtml, profile) {
  if (profile) return [];
  const parcalar = [...YER_TUTUCU_ALANLARI.map((a) => seo[a]), bodyHtml];
  const bulunan = [];
  for (const p of parcalar) {
    if (typeof p !== 'string' || !p) continue;
    for (const m of p.matchAll(/\[[A-Z_]+\]/g)) bulunan.push(m[0]);
  }
  return bulunan;
}

/** Manifestin kanonik sha256"sı. Makbuz bununla eşleşmezse teslim sayılmaz. */
export function manifestHashOf(manifest) {
  const core = [
    `v${MANIFEST_SCHEMA_VERSION}`,
    manifest.tenantId,
    manifest.documentId,
    manifest.revisionId,
    String(manifest.revisionNumber),
    manifest.connectorType,
    manifest.canonicalUrl,
    canonicalSeoJson(manifest.seo),
    manifest.bodyHtml || '',
  ].join('\n');
  return crypto.createHash('sha256').update(core).digest('hex');
}

/** (revision, target) çiftine sabitlenmiş idempotency anahtarı. */
export function deploymentIdempotencyKey(revisionId, targetId) {
  return crypto.createHash('sha256').update(`${revisionId}:${targetId}`).digest('hex');
}

async function getTarget(tenantId, targetId) {
  const target = await prisma.deploymentTarget.findFirst({ where: { id: targetId, tenantId } });
  if (!target) throw new AppError('Dağıtım hedefi bulunamadı.', 404);
  if (!target.isActive) throw new AppError('Dağıtım hedefi pasif.', 409);
  return target;
}

export async function getDeployment(tenantId, deploymentId) {
  if (!tenantId || !deploymentId) throw new AppError('tenantId ve deploymentId zorunlu.', 400);
  const deployment = await prisma.contentDeployment.findFirst({ where: { id: deploymentId, tenantId } });
  if (!deployment) throw new AppError('Dağıtım bulunamadı.', 404);
  return deployment;
}

/**
 * APPROVED bir revision için hedefe dağıtım kaydı açar (PENDING).
 *
 * ⚠️⚠️ İKİ KAPI: revision APPROVED olmalı **VE** validationState PASSED olmalı.
 *    İkincisi ayrıca kontrol ediliyor çünkü doğrulama, onaydan SONRA da
 *    yeniden koşabilir (marka profili değişti); "bir zamanlar onaylanmıştı"
 *    bugün teslim etmek için yeterli değil.
 *
 * İDEMPOTENT: aynı (revision, target) için ikinci çağrı VAR OLAN kaydı döner.
 */
export async function createDeployment({ tenantId, revisionId, targetId, impactBaseline = null } = {}) {
  const revision = await getRevision(tenantId, revisionId);
  const target = await getTarget(tenantId, targetId);
  const document = await getDocument(tenantId, revision.documentId);

  if (revision.state !== 'APPROVED') {
    throw new AppError(
      `Yalnız onaylanmış revision dağıtılabilir (mevcut durum: ${revision.state}).`,
      409,
      { revisionState: revision.state }
    );
  }
  if (revision.validationState !== 'PASSED') {
    throw new AppError(
      `Doğrulaması ${revision.validationState} olan revision için dağıtım açılamaz.`,
      409,
      { validationState: revision.validationState }
    );
  }

  /* ⚠️⚠️ UÇ DURUMDAKİ KAYIT YENİDEN KULLANILMIYOR (08-17 hata düzeltmesi).
     Eskiden idempotency kaydı DURUMUNA BAKILMADAN dönülüyordu. FAILED,
     CANCELLED ve ROLLED_BACK uç durum olduğu için o kayıt bir daha ilerleyemez:
     tek bir GEÇİCİ arıza (ağ koptu, hedef 500 verdi, makbuz gecikti) o
     (revision, hedef) çiftini KALICI olarak kilitliyordu. Kullanıcı "Yayınla"ya
     basıyor, hiçbir şey olmuyor, hata da almıyor (`deliverRevision` sessizce
     `skipped: true` dönüyor, controller 200 basıyor). Çıkış yolu yalnız yeni
     bir revision açıp yeniden onaylatmaktı ve bunu kullanıcı bilemezdi.
     ⚠️ Canlı durumlarda (PENDING/DELIVERED/LIVE/VERIFIED) idempotency AYNEN
        korunuyor: çift tıklama hâlâ ikinci dağıtım açmıyor. */
  const CANLI_DURUMLAR = ['PENDING', 'DELIVERED', 'LIVE', 'VERIFIED'];
  const idempotencyKey = deploymentIdempotencyKey(revisionId, targetId);
  const existing = await prisma.contentDeployment.findFirst({ where: { tenantId, idempotencyKey } });
  if (existing && CANLI_DURUMLAR.includes(existing.state)) return existing;

  const profile = await getBrandProfile(tenantId);
  const manifest = buildDeploymentManifest({
    document, revision, connectorType: target.connectorType, profile,
  });
  const manifestHash = manifestHashOf(manifest);

  /* ⚠️⚠️ UÇ DURUMDAKİ KAYIT SIFIRLANIYOR, YENİSİ AÇILMIYOR (2026-08-22 denetim
     bulgusu: 08-17'de "düzeltildi" yazan hata HÂLÂ DURUYORDU).
     Üstteki kapı uç durumdaki kaydı yeniden kullanmayı reddediyor ve akış
     `create`e düşüyor, ama `idempotencyKey` şemada `@unique`: `create` P2002
     alıyor, `catch` AYNI FAILED kaydı geri döndürüyor ve hiçbir şey değişmiyor.
     Ölçüldü (gerçek senaryo, WordPress bağlanmadan teslim):
       1) teslim -> FAILED, failure=not_connected
       [kullanıcı WordPress'i bağlar]
       2) yeniden teslim -> AYNI FAILED satır, skipped=true, connector HİÇ
          çağrılmıyor; panel donmuş eski hata metnini gösteriyor
       3) ContentDeployment satır sayısı: 1
     Çıkış yolu yalnız yeni bir revision açıp yeniden onaylatmaktı ve kullanıcı
     bunu bilemiyordu. Yorumun kendi cümlesi ("Kullanıcı Yayınla'ya basıyor,
     hiçbir şey olmuyor, hata da almıyor") bugüne kadar doğru kalmıştı.
     ⚠️ Sıfırlama, geri alma yolundaki kardeşiyle aynı desen: tek satır garantisi
        (`idempotencyKey`) ve denetim izi korunuyor, `failureReason` önceki
        denemeyi saklıyor. */
  if (existing) {
    const sifirlanan = await prisma.contentDeployment.update({
      where: { id: existing.id },
      data: {
        state: 'PENDING',
        manifest,
        manifestHash,
        deliveredAt: null,
        failureReason: `Yeniden teslim ediliyor. Önceki deneme (${existing.state}): `
          + `${String(existing.failureReason || 'sebep kaydedilmemiş').slice(0, 300)}`,
        impactBaseline: impactBaseline && typeof impactBaseline === 'object' ? impactBaseline : Prisma.DbNull,
      },
    });
    logger.warn('[studio] uç durumdaki dağıtım yeniden teslime açıldı', {
      tenantId, revisionId, targetId, deploymentId: existing.id, oncekiDurum: existing.state,
    });
    return sifirlanan;
  }

  try {
    return await prisma.contentDeployment.create({
      data: {
        tenantId,
        documentId: revision.documentId,
        revisionId,
        targetId,
        connectorType: target.connectorType,
        state: 'PENDING',
        manifest,
        manifestHash,
        idempotencyKey,
        impactBaseline: impactBaseline && typeof impactBaseline === 'object' ? impactBaseline : Prisma.DbNull,
      },
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      /* ⚠️ Gerçek YARIŞ: iki istek aynı anda `create` denedi. Kazananın kaydı
         dönüyor. Uç durum yolu YUKARIDA ele alındı, buraya düşmüyor. */
      const raced = await prisma.contentDeployment.findFirst({ where: { tenantId, idempotencyKey } });
      if (raced) return raced;
    }
    throw err;
  }
}

/**
 * MAKBUZ → DELIVERED (ve YALNIZ DELIVERED).
 *
 * @param {object} p
 * @param {object} p.receipt  { installationId, appliedHash, appliedAt?, connectorVersion? }
 */
export async function recordReceipt({ tenantId, deploymentId, receipt } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);

  const appliedHash = typeof receipt?.appliedHash === 'string' ? receipt.appliedHash : '';
  if (!appliedHash) throw new AppError('Makbuzda appliedHash yok.', 400);

  /* ⚠️⚠️ IDEMPOTANLIK ARTIK ÖZETE BAKIYOR (08-17 hata düzeltmesi). Eskiden
     `state === 'DELIVERED'` görünce makbuza HİÇ BAKMADAN dönülüyordu; yani
     zaten teslim edilmiş bir kayda gelen İKİNCİ ve FARKLI bir makbuz sessizce
     "başarılı" sayılıyordu. İki sorun birden:
       • Gerçek bir uyuşmazlık (hedef başka bir içerik uyguladı) hiç fark
         edilmiyordu; oysa aynı uyuşmazlık ilk makbuzda gelseydi dağıtımı FAILED
         yapıyordu. Aynı olay, sırasına göre farklı sonuç veriyordu.
       • Makbuz bu ürünün DENETİM ARTEFAKTI; "bu içeriği gerçekten sizin
         sisteminiz mi uyguladı" sorusuna cevap veren kayıt, sessizce
         yoksayılan bir çelişkiyle güvenilmez hale geliyordu.
     Artık aynı özet → idempotent no-op; farklı özet → mevcut hata yolu. */
  if (deployment.state === 'DELIVERED') {
    const oncekiOzet = deployment.receipt && typeof deployment.receipt === 'object'
      ? String(deployment.receipt.appliedHash || '')
      : '';
    if (oncekiOzet && oncekiOzet === appliedHash) return deployment; // gerçek tekrar
    if (oncekiOzet && oncekiOzet !== appliedHash) {
      throw new AppError(
        'Bu dağıtım için FARKLI bir makbuz zaten kayıtlı; ikinci makbuz kabul edilmedi.',
        409,
        { recordedHash: oncekiOzet, incomingHash: appliedHash },
      );
    }
    return deployment; // özet kaydedilmemiş eski kayıt: davranışı değiştirmiyoruz
  }

  // Sabit-zamanlı karşılaştırma: hash sızıntısını zamanlamayla ölçmeyi kapatır.
  const expected = Buffer.from(deployment.manifestHash, 'utf8');
  const actual = Buffer.from(appliedHash, 'utf8');
  const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!matches) {
    await failDeployment({ tenantId, deploymentId, reason: 'Makbuzdaki içerik özeti manifest ile eşleşmiyor.' });
    throw new AppError('Makbuz manifest ile eşleşmiyor; teslim kabul edilmedi.', 409);
  }

  deploymentMachine.assertTransition(deployment.state, 'DELIVERED');

  // ⚠️ Makbuz gövdesinde BOŞ ANAHTAR YAZMIYORUZ, anahtarı hiç koymuyoruz.
  //    İki nedenle: (a) `{installationId: null}` yazmak "kurulum bilinmiyor" ile
  //    "kurulum yok"u aynı görünüme sokardı, (b) Json? kolonuna yazılan gövdedeki
  //    düz null'lar statik nöbetçiyi (test/prisma-json-null.test.js) tetikliyor
  //    ve o nöbetçiyi muafiyetle zayıflatmak istemiyoruz.
  const receiptBody = { appliedHash, appliedAt: receipt.appliedAt || new Date().toISOString() };
  if (receipt.installationId) receiptBody.installationId = String(receipt.installationId).slice(0, 200);
  if (receipt.connectorVersion) receiptBody.connectorVersion = String(receipt.connectorVersion).slice(0, 50);
  /* ⚠️ NONCE VE İMZA SAKLANIYOR, atılmıyor. Makbuz bu ürünün DENETİM
     ARTEFAKTI: "bu içeriği gerçekten sizin sisteminiz mi uyguladı" sorusu
     aylar sonra sorulabilir ve imza atılmışsa cevaplanamaz. İkisi de SIR
     DEĞİL (imza, elimizde zaten olan verinin HMAC'i; nonce tek kullanımlık ve
     zaten tüketilmiş), yani saklamak yeni bir sızıntı yüzeyi açmıyor. */
  if (receipt.nonce) receiptBody.nonce = String(receipt.nonce).slice(0, 128);
  if (receipt.signature) receiptBody.signature = String(receipt.signature).slice(0, 256);
  /* ⚠️⚠️ GERİ ALMANIN KAYNAĞI SAKLANIYOR (08-19). Eklenti artık geri almayı ya
     GELEN manifestten ya da kendi yerel `last_known_good`undan uyguluyor ve
     hangisini kullandığını `appliedSource` ile bildiriyor. Bu alanı beyaz
     listeye almazsak eklenti tarafındaki ayrım KİMSENİN OKUMADIĞI bir bilgi
     olur: makbuz "uyguladım" der ama neyi uyguladığı kalıcı denetim kaydında
     hiç görünmez. Bu depoda bir tur önce tam bu sınıf yakalandı ("yazılmış,
     testli ve hiçbir yerden çağrılmamış altsistem").
     ⚠️ `contentSignature` ayrı bir HMAC: aynı timestamp ve nonce ile üretiliyor,
        yani başka bir makbuza taşınamıyor. Temel kanonik dize DEĞİŞMEDİ, Node
        ile PHP arasındaki imza paritesi bozulmadı. */
  if (receipt.appliedSource) receiptBody.appliedSource = String(receipt.appliedSource).slice(0, 32);
  if (receipt.appliedContentHash) {
    receiptBody.appliedContentHash = String(receipt.appliedContentHash).slice(0, 128);
  }
  if (receipt.contentSignature) {
    receiptBody.contentSignature = String(receipt.contentSignature).slice(0, 256);
  }

  const { count } = await prisma.contentDeployment.updateMany({
    where: { id: deploymentId, tenantId, state: 'PENDING' },
    data: { state: 'DELIVERED', receipt: receiptBody, deliveredAt: new Date() },
  });
  if (count !== 1) throw new AppError('Dağıtım durumu değişti, makbuz uygulanamadı.', 409);

  return getDeployment(tenantId, deploymentId);
}

/**
 * CANLI ÇIKTI DOĞRULAMASI → LIVE.
 *
 * `passed=false` gelirse durum DEĞİŞMEZ (DELIVERED"da kalır) ama denetim kaydı
 * yine de yazılır: "canlıda göremedik" bilgisi kaybolmamalı.
 */
export async function recordLiveVerification({ tenantId, deploymentId, passed, observed = null, observedHash = null, note = null } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);

  if (!acceptsLiveVerification(deployment.state)) {
    if (deployment.state === 'LIVE' || deployment.state === 'VERIFIED') return deployment; // idempotent
    throw new AppError(`Canlı doğrulama ${deployment.state} durumundaki dağıtıma uygulanamaz.`, 409);
  }

  await prisma.deploymentVerification.create({
    data: {
      tenantId,
      deploymentId,
      kind: 'LIVE_OUTPUT',
      passed: Boolean(passed),
      observed: observed && typeof observed === 'object' ? observed : Prisma.DbNull,
      expectedHash: deployment.manifestHash,
      observedHash: observedHash || null,
      note: typeof note === 'string' ? note.slice(0, 2000) : null,
    },
  });

  if (!passed) return getDeployment(tenantId, deploymentId);

  deploymentMachine.assertTransition(deployment.state, 'LIVE');
  const now = new Date();
  const { count } = await prisma.contentDeployment.updateMany({
    where: { id: deploymentId, tenantId, state: 'DELIVERED' },
    data: { state: 'LIVE', liveAt: now },
  });
  if (count !== 1) throw new AppError('Dağıtım durumu değişti.', 409);

  await projectLiveConfiguration({ tenantId, deployment, at: now });
  return getDeployment(tenantId, deploymentId);
}

/**
 * Canlı olan revision"ı SeoConfiguration"a yansıtır ve bir öncekini
 * `lastKnownGood` olarak saklar (rollback kaynağı).
 */
async function projectLiveConfiguration({ tenantId, deployment, at }) {

  const revision = await prisma.contentRevision.findFirst({
    where: { id: deployment.revisionId, tenantId },
  });
  if (!revision) return;

  /* ⚠️⚠️ AYNI SEBEP (08-17): geri alma kaydinin `revisionId`si geri ALINAN
     revision'i gosteriyor. Canli yapilandirmayi ondan yansitmak, geri almanin
     sonucunu kotu icerikle yazmak demekti; `lastKnownGood` da onunla eziliyor
     ve geri donus noktasi kayboluyordu. Manifest ne teslim edildiginin tek
     dogru kaynagi. */
  const seo = normalizeSeo(
    deployment.manifest && typeof deployment.manifest === 'object' && deployment.manifest.seo
      ? deployment.manifest.seo
      : revision.seo,
  );
  const existing = await prisma.seoConfiguration.findFirst({
    where: { tenantId, documentId: deployment.documentId },
  });

  const liveData = toLiveData(seo);

  if (!existing) {
    await prisma.seoConfiguration.create({
      data: {
        tenantId,
        documentId: deployment.documentId,
        ...liveData,
        sourceRevisionId: revision.id,
        contentHash: revision.contentHash,
        liveAt: at,
        // İlk canlı hal: geri dönülecek bir "iyi hal" YOK. Json? kolonu olduğu
        // için düz null değil sentinel yazılıyor (gerçek Prisma 500 verirdi).
        lastKnownGood: Prisma.DbNull,
      },
    });
    return;
  }

  const snapshot = {};
  for (const field of LIVE_FIELDS) snapshot[field] = existing[field] ?? null;
  snapshot.sourceRevisionId = existing.sourceRevisionId || null;
  snapshot.contentHash = existing.contentHash || null;

  await prisma.seoConfiguration.updateMany({
    where: { id: existing.id, tenantId },
    data: { ...liveData, sourceRevisionId: revision.id, contentHash: revision.contentHash, liveAt: at, lastKnownGood: snapshot },
  });
}

/**
 * ETKİ ÖLÇÜMÜ → VERIFIED.
 *
 * ⚠️ VERIFIED "işe yaradı" DEMEK DEĞİL, "ÖLÇÜLDÜ" demek. Etkinin yönü
 *    `impact` alanında ayrı durur ve nedensellik iddiası taşımaz.
 * ⚠️ Baseline yoksa ya da motor seti kıyaslanamazsa VERIFIED"a GEÇİLMEZ;
 *    dağıtım LIVE kalır ve etki UNMEASURED olarak damgalanır.
 */
export async function recordImpactVerification({
  tenantId,
  deploymentId,
  hasFollowUp,
  engineSetMatches = true,
  impact = null,
  note = null,
} = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);

  if (!acceptsImpactVerification(deployment.state)) {
    if (deployment.state === 'VERIFIED') return deployment; // idempotent
    throw new AppError(`Etki ölçümü ${deployment.state} durumundaki dağıtıma uygulanamaz.`, 409);
  }

  const hasBaseline = Boolean(deployment.impactBaseline);
  const verdict = computeImpactState({ hasBaseline, hasFollowUp: Boolean(hasFollowUp), engineSetMatches });

  /* ⚠️⚠️ AYNI SONUÇ İKİNCİ KEZ SATIR AÇMIYOR (08-17 hata düzeltmesi).
     `findDeploymentsReadyForImpact` "daha önce denendi" filtrelemesi yapmıyor:
     takip taraması olmayan HER canlı dağıtım için nöbet, her turda yeni bir
     `DeploymentVerification` satırı yazıyordu. Günlük cron + 100 canlı dağıtım
     = günde 100 satır, süresiz ve hepsi AYNI bilgiyi taşıyor (`impactState`
     zaten PENDING yazılıyor, ikinci satırın hiçbir katkısı yok).
     Denetim kaydı bilgi taşımalı; aynı cümleyi her gün tekrarlayan bir kayıt,
     gerçek bir değişikliği bulmayı zorlaştırmaktan başka bir şey yapmıyor. */
  const yazilacakPassed = verdict.state === 'MEASURED';
  /* ⚠️⚠️ ÇAĞIRANIN NOTU ÖNCELİKLİ (2026-08-22 denetim bulgusu). Eskiden
     `verdict.reason` kazanıyordu ve o, `computeImpactState`in SABİT metniydi:
     `engineSetMatches: false` bayrağı sorgu seti değişimi için de
     kullanıldığından kalıcı kayda "aynı motor setinde değil" yazılıyordu.
     HTTP cevabı doğru sebebi söylüyor, denetim kaydı yanlışını. Aylar sonra
     "neden ölçemedik" sorusunda operatör motor kotasını araştırır, oysa sorun
     kullanıcının sorgu listesini değiştirmesi.
     ⚠️ Çağıran not VERMEDİYSE davranış aynen eskisi: `verdict.reason`. */
  const yazilacakNot = (typeof note === 'string' && note.trim())
    ? note.slice(0, 2000)
    : (verdict.reason || null);
  /* ⚠️⚠️ SIRALAMA `checkedAt`, `createdAt` DEĞİL (2026-08-28 düzeltmesi).
     `DeploymentVerification` modelinde `createdAt` kolonu YOK; zaman damgası
     `checkedAt` (bkz. prisma/schema.prisma, `@@index([deploymentId, checkedAt])`).
     Gerçek Prisma var olmayan bir kolona `orderBy` verilince
     PrismaClientValidationError fırlatıyor, yani bu satır üretimde etki
     ölçümünün ALTI kod yolunu birden düşürüyordu: uçta 500, nöbette hata
     yutuluyor ve dağıtımlar sonsuza kadar LIVE + UNMEASURED kalıyordu.
     Belirti tam olarak sessiz.
     ⚠️ NEDEN GÖRÜNMEDİ: `test/helpers/fakePrisma.js` her `create`de satıra
        `createdAt` damgalıyordu, yani şemada olmayan kolonu var gibi
        gösteriyordu. Damga artık tablo bazlı ve sahte istemci şemada olmayan
        bir kolona `orderBy` verilince fırlatıyor. */
  const sonKayit = await prisma.deploymentVerification.findFirst({
    where: { tenantId, deploymentId, kind: 'IMPACT' },
    orderBy: { checkedAt: 'desc' },
  });
  // ⚠️ Karşılaştırma AŞAĞIDA YAZILAN değerlerin BİREBİR aynısı olmalı; ayrışırsa
  //    tekilleştirme ya hiç çalışmaz ya da gerçek bir değişikliği yutar.
  const ayniSonuc = Boolean(sonKayit)
    && sonKayit.passed === yazilacakPassed
    && (sonKayit.note || null) === (yazilacakNot || null);
  // Ölçülemeyen durumda erken çıkıyoruz: `impactState` zaten aynı değeri taşıyor.
  if (ayniSonuc && verdict.state !== 'MEASURED') return deployment;

  await prisma.deploymentVerification.create({
    data: {
      tenantId,
      deploymentId,
      kind: 'IMPACT',
      passed: yazilacakPassed,
      observed: impact && typeof impact === 'object' ? impact : Prisma.DbNull,
      note: yazilacakNot,
    },
  });

  if (verdict.state !== 'MEASURED') {
    // Ölçülemedi: durum LIVE kalır, etki damgası dürüstçe yazılır.
    await prisma.contentDeployment.updateMany({
      where: { id: deploymentId, tenantId, state: 'LIVE' },
      data: { impactState: verdict.state },
    });
    return getDeployment(tenantId, deploymentId);
  }

  deploymentMachine.assertTransition(deployment.state, 'VERIFIED');
  const { count } = await prisma.contentDeployment.updateMany({
    where: { id: deploymentId, tenantId, state: 'LIVE' },
    data: {
      state: 'VERIFIED',
      verifiedAt: new Date(),
      impactState: 'MEASURED',
      impact: impact && typeof impact === 'object' ? impact : Prisma.DbNull,
    },
  });
  if (count !== 1) throw new AppError('Dağıtım durumu değişti.', 409);
  return getDeployment(tenantId, deploymentId);
}

export async function failDeployment({ tenantId, deploymentId, reason } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);
  if (deployment.state === 'FAILED') return deployment;
  deploymentMachine.assertTransition(deployment.state, 'FAILED');

  const { count } = await prisma.contentDeployment.updateMany({
    where: { id: deploymentId, tenantId, state: deployment.state },
    data: {
      state: 'FAILED',
      failedAt: new Date(),
      failureReason: typeof reason === 'string' ? reason.slice(0, 1000) : 'Bilinmeyen hata.',
    },
  });
  if (count !== 1) throw new AppError('Dağıtım durumu değişti.', 409);
  return getDeployment(tenantId, deploymentId);
}

export async function cancelDeployment({ tenantId, deploymentId, reason = null } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);
  if (deployment.state === 'CANCELLED') return deployment;
  // Teslim edilmiş bir şey iptal EDİLEMEZ; doğru fiil rollback.
  deploymentMachine.assertTransition(deployment.state, 'CANCELLED');

  const { count } = await prisma.contentDeployment.updateMany({
    where: { id: deploymentId, tenantId, state: 'PENDING' },
    data: { state: 'CANCELLED', failureReason: typeof reason === 'string' ? reason.slice(0, 1000) : null },
  });
  if (count !== 1) throw new AppError('Dağıtım durumu değişti.', 409);
  return getDeployment(tenantId, deploymentId);
}

/**
 * GERİ ALMA — yeni ve izlenebilir bir dağıtım kaydı üretir.
 *
 * ⚠️ Eski kayıt DÜZENLENMEZ, yalnız ROLLED_BACK"e taşınır. Yeni kayıt
 *    `rollbackOfId` ile eskiyi işaret eder ve manifestinde last-known-good
 *    içerik taşınır.
 * ⚠️ Yeni kayıt PENDING doğar: geri alma da bir TESLİMDİR, connector"ın onu
 *    gerçekten uyguladığı makbuzla, canlıda göründüğü doğrulamayla kanıtlanır.
 *    "Geri aldık" demek geri alındığının ölçümü değildir.
 */
/**
 * Geri alma satırının TERMİNAL durumları.
 * ⚠️ `CANCELLED` de burada: iptal edilmiş bir geri alma da yeniden denenebilmeli,
 *    yoksa aynı kilit başka bir kapıdan geri gelir.
 */
const TERMINAL_GERI_ALMA = new Set(['FAILED', 'ROLLED_BACK', 'CANCELLED']);

export async function rollbackDeployment({ tenantId, deploymentId, reason = null } = {}) {
  const deployment = await getDeployment(tenantId, deploymentId);

  // ⚠️ İDEMPOTENCY KONTROLÜ GUARD"DAN ÖNCE GELMEK ZORUNDA. İlk geri alma
  //    orijinali ROLLED_BACK"e taşıyor; sıra ters olsaydı ikinci çağrı
  //    "ROLLED_BACK geri alınamaz" diye 409 atardı. Yani tekrar denenen
  //    (ağ koptu, kullanıcı iki kez bastı) bir geri alma HATA gibi görünürdü.
  const existing = await prisma.contentDeployment.findFirst({
    where: { tenantId, rollbackOfId: deploymentId },
  });
  /* ⚠️⚠️ TERMİNAL BİR GERİ ALMA SATIRI YENİDEN KULLANILMIYOR, SIFIRLANIYOR
     (2026-08-22 denetim bulgusu). Eski kod `existing`i DURUMUNA BAKMADAN
     döndürüyordu. Ölçülen çıkmaz:
       1) ilk geri alma denemesi başarısız (site erişilemez / sır çözülemedi /
          ağ koptu) -> rollback satırı FAILED
       2) ikinci deneme -> bu satır aynen dönüyor, `rollbackToLastKnownGood`
          connector'ı ÇAĞIRIYOR (müşterinin sitesine gerçek POST, bir
          `ConnectorNonce` yakılıyor), sonra `recordReceipt` 409 fırlatıyor:
          "FAILED durumundan DELIVERED durumuna geçilemez"
       3) orijinal artık ROLLED_BACK (isRollbackable false), rollback satırı
          FAILED (terminal), `idempotencyKey` @unique olduğu için YENİ satır da
          açılamıyor.
     Yani ürünün EMNİYET KOLU tek bir geçici hatadan sonra KALICI olarak
     kilitleniyordu: kötü içerik canlıda kalıyor, her yeni deneme yan etki
     üretip kayıt tutmuyor.
     ⚠️ Çözüm satırı SİLMEK değil SIFIRLAMAK: `idempotencyKey` tek satır
        garantisi veriyor ve denetim izi korunmalı. `PENDING`e dönüş bir DURUM
        GEÇİŞİ değil, aynı satır üzerinde YENİ BİR DENEME; bu yüzden geçiş
        tablosundan geçmiyor ve `failureReason` "önceki deneme" notuyla
        saklanıyor.
     ⚠️ CANLI durumdaki satır (PENDING/DELIVERED/LIVE/VERIFIED) AYNEN dönüyor:
        idempotency kapısının asıl işi o (ağ koptu, kullanıcı iki kez bastı). */
  if (existing && !TERMINAL_GERI_ALMA.has(existing.state)) {
    return { rollback: existing, original: deployment };
  }
  if (existing) {
    const sifirlanan = await prisma.contentDeployment.update({
      where: { id: existing.id },
      data: {
        state: 'PENDING',
        deliveredAt: null,
        failureReason: `Yeniden deneniyor. Önceki deneme (${existing.state}): `
          + `${String(existing.failureReason || 'sebep kaydedilmemiş').slice(0, 300)}`,
      },
    });
    logger.warn('[studio] terminal geri alma satırı yeniden denemeye açıldı', {
      tenantId, deploymentId, rollbackId: existing.id, oncekiDurum: existing.state,
    });
    return { rollback: sifirlanan, original: deployment };
  }

  if (!isRollbackable(deployment.state)) {
    throw new AppError(`${deployment.state} durumundaki dağıtım geri alınamaz.`, 409);
  }

  const config = await prisma.seoConfiguration.findFirst({
    where: { tenantId, documentId: deployment.documentId },
  });
  const lastKnownGood = config?.lastKnownGood || null;
  if (!lastKnownGood) {
    throw new AppError(
      'Geri dönülecek bilinen iyi bir yapılandırma yok (bu doküman için ilk canlı dağıtım).',
      409
    );
  }

  const document = await getDocument(tenantId, deployment.documentId);
  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    tenantId,
    documentId: deployment.documentId,
    canonicalUrl: document.canonicalUrl,
    externalDocumentId: document.externalDocumentId || null,
    connectorType: deployment.connectorType,
    revisionId: deployment.revisionId,
    revisionNumber: -1, // geri alma: yeni bir revision değil, eski halin kendisi
    contentHash: lastKnownGood.contentHash || null,
    seo: normalizeSeo(lastKnownGood),
    bodyHtml: null,
  };
  const manifestHash = manifestHashOf(manifest);

  return prisma.$transaction(async (tx) => {
    const moved = await tx.contentDeployment.updateMany({
      where: { id: deploymentId, tenantId, state: deployment.state },
      data: {
        state: 'ROLLED_BACK',
        failureReason: typeof reason === 'string' ? reason.slice(0, 1000) : null,
      },
    });
    if (moved.count !== 1) throw new AppError('Dağıtım durumu değişti, geri alma uygulanmadı.', 409);

    const rollback = await tx.contentDeployment.create({
      data: {
        tenantId,
        documentId: deployment.documentId,
        revisionId: deployment.revisionId,
        targetId: deployment.targetId,
        connectorType: deployment.connectorType,
        state: 'PENDING',
        manifest,
        manifestHash,
        idempotencyKey: crypto.createHash('sha256').update(`rollback:${deploymentId}`).digest('hex'),
        rollbackOfId: deploymentId,
      },
    });

    return { rollback, original: await tx.contentDeployment.findFirst({ where: { id: deploymentId, tenantId } }) };
  });
}

export async function listDeployments(tenantId, { documentId = null, state = null, take = 50 } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const where = { tenantId };
  if (documentId) where.documentId = documentId;
  if (state) where.state = state;
  return prisma.contentDeployment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(Number(take) || 50, 1), 200),
  });
}

export default {
  MANIFEST_SCHEMA_VERSION,
  buildDeploymentManifest,
  manifestHashOf,
  deploymentIdempotencyKey,
  getDeployment,
  createDeployment,
  recordReceipt,
  recordLiveVerification,
  recordImpactVerification,
  failDeployment,
  cancelDeployment,
  rollbackDeployment,
  listDeployments,
};
