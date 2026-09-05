/**
 * ContentRevision yaşam döngüsü — ONAY KAPISININ bulunduğu yer.
 *
 * Durum tablosu (services/studio/revisionState.js) yalnız "bu geçiş meşru mu"
 * sorusuna cevap verir. "Bu geçişe HAKKIN var mı" sorusu burada yanıtlanıyor:
 *
 *   ⚠️⚠️ ONAY İÇİN İKİ ŞART BİRDEN: state === REVIEW_REQUIRED **VE**
 *      validationState === 'PASSED'. İkincisi olmadan hiçbir revision APPROVED
 *      olamaz ve APPROVED olmayan revision için ContentDeployment AÇILAMAZ
 *      (services/studio/deploymentService.js). Marka doğrulaması bu yüzden
 *      "uyarı" değil, gerçek bir kapı.
 *
 *   ⚠️ GEÇİŞLER ATOMİK: her durum değişimi `updateMany` + beklenen ESKİ durum
 *      koşuluyla yazılır ve `count === 1` doğrulanır. Önce oku-sonra yaz
 *      yapsaydık iki eşzamanlı onay isteği aynı revision'ı iki kez onaylar,
 *      iki ayrı dağıtım açardı.
 */

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { revisionMachine } from './revisionState.js';
import { allowsApproval, validationMachine } from './validationState.js';
import { checkSeoShape, normalizeSeo, seoContentHash, diffSeo } from './seoShape.js';
import { getDocument } from './documentService.js';

/** Gövde HTML"i için sert depolama sınırı. */
export const MAX_BODY_BYTES = 400_000;

const ORIGINS = new Set(['HUMAN', 'GENERATED_DRAFT', 'IMPORTED']);

/** Tenant-kapsamlı tekil okuma (id tek başına YETMEZ — çapraz tenant sızıntısı). */
export async function getRevision(tenantId, revisionId) {
  if (!tenantId || !revisionId) throw new AppError('tenantId ve revisionId zorunlu.', 400);
  const revision = await prisma.contentRevision.findFirst({ where: { id: revisionId, tenantId } });
  if (!revision) throw new AppError('Revision bulunamadı.', 404);
  return revision;
}

export async function listRevisions(tenantId, documentId, { take = 50 } = {}) {
  await getDocument(tenantId, documentId); // sahiplik kapısı
  return prisma.contentRevision.findMany({
    where: { tenantId, documentId },
    orderBy: { revisionNumber: 'desc' },
    take: Math.min(Math.max(Number(take) || 50, 1), 200),
  });
}

/**
 * Yeni revision açar (her zaman DRAFT). Onay akışının başlangıcı.
 *
 * ⚠️ AI çıktısı da buradan girer ve DRAFT olur; `origin='GENERATED_DRAFT'`
 *    yalnız ROZETİ değiştirir, ayrıcalık vermez.
 */
export async function createRevision({
  tenantId,
  documentId,
  seo,
  bodyHtml = null,
  origin = 'HUMAN',
  rationale = null,
  claims = null,
  createdById = null,
} = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  if (!ORIGINS.has(origin)) throw new AppError(`Bilinmeyen origin: ${origin}`, 400);
  await getDocument(tenantId, documentId);

  const shapeIssues = checkSeoShape(seo);
  if (shapeIssues.length) {
    throw new AppError(`SEO alanları geçersiz: ${shapeIssues[0].message}`, 400, { issues: shapeIssues });
  }
  if (typeof bodyHtml === 'string' && Buffer.byteLength(bodyHtml) > MAX_BODY_BYTES) {
    throw new AppError(`İçerik gövdesi ${MAX_BODY_BYTES} baytı aşamaz.`, 413);
  }

  const normalized = normalizeSeo(seo);
  const body = typeof bodyHtml === 'string' && bodyHtml.trim() ? bodyHtml : null;
  const contentHash = seoContentHash(normalized, body);

  // Sıra numarası: en yüksek + 1. Yarış durumunda bileşik tekillik ikinci
  // yazıcıyı P2002 ile düşürür; bir kez yeniden deniyoruz (sessiz kayıp yok).
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const last = await prisma.contentRevision.findFirst({
      where: { tenantId, documentId },
      orderBy: { revisionNumber: 'desc' },
    });
    const revisionNumber = (last?.revisionNumber || 0) + 1;
    try {
      return await prisma.contentRevision.create({
        data: {
          tenantId,
          documentId,
          state: 'DRAFT',
          origin,
          revisionNumber,
          seo: normalized,
          bodyHtml: body,
          rationale: typeof rationale === 'string' ? rationale.slice(0, 4000) : null,
          // ⚠️ Beyan `seo` içine GÖMÜLEMEZ: normalizeSeo tanımadığı anahtarları
          //    düşürür (hash determinizmi). Ayrı kolon + Json? sentineli.
          claims: claims && typeof claims === 'object' ? claims : Prisma.DbNull,
          contentHash,
          validationState: 'PENDING',
          createdById: createdById || null,
        },
      });
    } catch (err) {
      /* ⚠️⚠️ YALNIZ REVISION NUMARASI ÇAKIŞMASI YENİDEN DENENİYOR (2026-08-22
         denetim bulgusu). Eski kod HER P2002'yi yutup döngüyü sürdürüyordu;
         `ContentRevision`a ikinci bir benzersizlik eklenirse döngü boşa üç kez
         döner ve yine hata verirdi. Hedef alanı doğrulamak, o sessiz yanlış
         yeniden denemeyi kapatıyor. */
      const hedef = Array.isArray(err?.meta?.target) ? err.meta.target : [];
      const numaraCakismasi = err?.code === 'P2002'
        && hedef.includes('revisionNumber') && hedef.includes('documentId');
      if (numaraCakismasi && attempt < 2) continue;
      /* ⚠️⚠️ DÖNGÜ TÜKENİNCE 409, HAM PRISMA HATASI DEĞİL (aynı bulgu).
         Eskiden `throw err` ile ham hata çıkıyordu; `errorHandler` onda
         `statusCode` bulamadığı için HTTP 500 + jenerik "sunucu hatası" metni
         basıyordu ve aşağıdaki 409 satırı ULAŞILAMAZ ölü koddu. Ölçüldü: aynı
         dokümana 6 eşzamanlı `createRevision`, üçü 500 alıyor.
         Sessiz veri kaybı yoktu (bileşik tekillik tutuyor) ama kullanıcıya
         "tekrar deneyin" yerine 500 gidiyor ve operatör logunda bu bir uygulama
         hatası gibi görünüyordu. */
      if (numaraCakismasi) {
        throw new AppError('Revision numarası ayrılamadı, tekrar deneyin.', 409, {
          code: 'REVISION_NUMBER_RACE',
        });
      }
      throw err;
    }
  }
  throw new AppError('Revision numarası ayrılamadı, tekrar deneyin.', 409, {
    code: 'REVISION_NUMBER_RACE',
  });
}

/**
 * Doğrulama sonucunu YAZAR. Validator'ın kendisi services/brand/ altında;
 * burası yalnız sonucu kalıcılaştırır ve durum makinesini uygular.
 *
 * İDEMPOTENT: aynı sonucu ikinci kez yazmak hata değildir (yalnız deneme
 * sayacı artar). Aynı içerik + aynı profil her zaman aynı sonucu verdiği için
 * tekrar koşum güvenlidir.
 */
export async function recordValidation({ tenantId, revisionId, passed, report = null, fixedContent = null } = {}) {
  const revision = await getRevision(tenantId, revisionId);

  if (revision.state === 'SUPERSEDED') {
    throw new AppError('Geçmiş (SUPERSEDED) revision yeniden doğrulanamaz.', 409);
  }

  const target = passed ? 'PASSED' : 'FAILED';

  // PASSED/FAILED üstüne doğrudan yazamayız: yol FAILED → PENDING → PASSED.
  // Yeniden doğrulama çağrısı bu ara adımı kendisi atar.
  let from = revision.validationState;
  if (from !== 'PENDING') {
    validationMachine.assertTransition(from, 'PENDING');
    const reset = await prisma.contentRevision.updateMany({
      where: { id: revisionId, tenantId, validationState: from },
      data: { validationState: 'PENDING' },
    });
    if (reset.count !== 1) throw new AppError('Doğrulama durumu değişti, tekrar deneyin.', 409);
    from = 'PENDING';
  }

  validationMachine.assertTransition(from, target);

  /* ⚠️⚠️ DOĞRULANAN İÇERİK KAYDEDİLİYOR (08-17 hata düzeltmesi).
     Eskiden `applyDeterministicFixes` bellekte düzeltilmiş bir gövde üretiyor,
     doğrulama O DÜZELTİLMİŞ HÂL üzerinde koşup PASSED yazıyor, ama düzeltilmiş
     değer HİÇBİR YERE yazılmıyordu. Yani kapı A nesnesini onaylıyor, sistem B
     nesnesini yayınlıyordu: uydurma telefon, uydurma fiyat, garanti iddiası ya
     da `<script>` gövdede DURUYOR, panelde "Doğrulama geçildi" yazıyor,
     manifest'e giriyor ve müşterinin sitesine basılıyordu. Ürünün kapalı dünya
     sözü tam olarak burada çöküyordu.
     ⚠️ Aynı `updateMany` içinde yazılıyor: durum damgası ile içerik AYRI
        işlemlerde yazılsaydı arada bir hata "PASSED ama eski gövde" bırakırdı,
        yani düzeltmek istediğimiz durumun aynısı.
     ⚠️ `contentHash` de güncelleniyor; yoksa hash artık gövdeyi tarif etmiyor
        ve tekilleştirme yanlış eşleşme yapardı. */
  const icerikYamasi = {};
  if (fixedContent && typeof fixedContent === 'object') {
    if (fixedContent.seo && typeof fixedContent.seo === 'object') icerikYamasi.seo = fixedContent.seo;
    if (typeof fixedContent.bodyHtml === 'string') icerikYamasi.bodyHtml = fixedContent.bodyHtml;
    if (typeof fixedContent.contentHash === 'string') icerikYamasi.contentHash = fixedContent.contentHash;
  }

  const { count } = await prisma.contentRevision.updateMany({
    where: { id: revisionId, tenantId, validationState: 'PENDING' },
    data: {
      ...icerikYamasi,
      validationState: target,
      // ⚠️ Json? kolonu: düz `null` gerçek Prisma'da 500 (test/prisma-json-null.test.js).
      validationReport: report && typeof report === 'object' ? report : Prisma.DbNull,
      validatedAt: new Date(),
      validationAttempts: { increment: 1 },
    },
  });
  if (count !== 1) throw new AppError('Doğrulama yazılamadı, durum değişmiş olabilir.', 409);

  return getRevision(tenantId, revisionId);
}

/** DRAFT → REVIEW_REQUIRED. İncelemeye gönderme. */
export async function submitForReview({ tenantId, revisionId } = {}) {
  const revision = await getRevision(tenantId, revisionId);
  if (revision.state === 'REVIEW_REQUIRED') return revision; // idempotent no-op

  revisionMachine.assertTransition(revision.state, 'REVIEW_REQUIRED');

  const { count } = await prisma.contentRevision.updateMany({
    where: { id: revisionId, tenantId, state: 'DRAFT' },
    data: { state: 'REVIEW_REQUIRED' },
  });
  if (count !== 1) throw new AppError('Revision durumu değişti, tekrar deneyin.', 409);
  return getRevision(tenantId, revisionId);
}

/**
 * REVIEW_REQUIRED → APPROVED.
 *
 * ⚠️⚠️ İKİ KAPI: durum + doğrulama. `validationState !== 'PASSED'` ise 409.
 * ⚠️ İDEMPOTENT: zaten APPROVED bir revision ikinci çağrıda AYNI kaydı döner,
 *    yeni bir onay damgası ya da yeni bir SUPERSEDED turu üretmez.
 */
export async function approveRevision({
  tenantId, revisionId, approvedById = null, supheleriGordum = false,
} = {}) {
  const revision = await getRevision(tenantId, revisionId);

  if (revision.state === 'APPROVED') return revision; // idempotent

  if (!allowsApproval(revision.validationState)) {
    throw new AppError(
      revision.validationState === 'FAILED'
        ? 'Doğrulaması başarısız bir revision onaylanamaz. Önce bulguları giderin.'
        : 'Revision henüz doğrulanmadı. Onaydan önce doğrulama çalışmalı.',
      409,
      { validationState: revision.validationState }
    );
  }

  /* ⚠️⚠️ ÜÇÜNCÜ KAPI: KIRMIZI TAKIM ŞÜPHESİ. Münazara çözülmediyse ya da
     ölçülemediyse onay BLOKLANMIYOR, çünkü çözülmemiş bir münazaranın gideceği
     yer zaten İNSAN ve onaylayan da o insan. Ama SESSİZ DE GEÇMİYOR: onaylayan
     kişi şüpheleri gördüğünü AÇIKÇA beyan etmek zorunda. Blokesiz ve beyansız
     bir geçiş, kırmızı takımı süs hâline getirirdi.
     ⚠️ Münazara HİÇ ÇALIŞMADIYSA kapı devrede değil: eski revizyonlar ve
        münazarasız akış olduğu gibi çalışıyor. Kapı yalnız EKLİYOR. */
  const munazara = revision.munazaraRaporu && typeof revision.munazaraRaporu === 'object'
    ? revision.munazaraRaporu : null;
  const cozulmemis = munazara
    && (munazara.sonuc === 'COZULMEDI' || munazara.sonuc === 'OLCULEMEDI');
  if (cozulmemis && supheleriGordum !== true) {
    throw new AppError(
      munazara.sonuc === 'OLCULEMEDI'
        ? 'Kırmızı takım incelemesi çalıştırılamadı. Onaylamadan önce bunu gördüğünüzü onaylayın.'
        : 'Kırmızı takım çözülmemiş şüpheler bıraktı. Onaylamadan önce bunları gördüğünüzü onaylayın.',
      409,
      { code: 'DEBATE_UNRESOLVED', sonuc: munazara.sonuc, supheler: munazara.supheler || [] }
    );
  }

  revisionMachine.assertTransition(revision.state, 'APPROVED');

  const now = new Date();
  const gorulduBeyani = {
    onaylayanId: approvedById || null,
    an: now.toISOString(),
    supheSayisi: Array.isArray(munazara?.supheler) ? munazara.supheler.length : 0,
  };
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.contentRevision.updateMany({
      where: { id: revisionId, tenantId, state: 'REVIEW_REQUIRED', validationState: 'PASSED' },
      data: {
        state: 'APPROVED',
        approvedAt: now,
        approvedById: approvedById || null,
        /* ⚠️ BEYAN KAYDA GİRİYOR: kim, ne zaman ve KAÇ ŞÜPHEYİ görerek onayladı.
           Beyanı saklamamak, onayı "tıklandı" seviyesinde bırakırdı.
           ⚠️ Beyan nesnesi YUKARIDA kuruluyor, burada değil: `Json?` nöbetçisi
              alan değerinin içindeki `null`ı kolonun kendisine düz null yazımı
              sanıp yanlış alarm veriyordu. İç içe null meşru bir JSON değeri;
              muafiyet eklemek yerine ifade sadeleştirildi, nöbetçi tam silahlı
              kaldı. */
        ...(cozulmemis ? { munazaraRaporu: { ...munazara, gorulduBeyani } } : {}),
      },
    });
    if (count !== 1) {
      throw new AppError('Revision onaylanamadı; durumu bu arada değişmiş olabilir.', 409);
    }

    // Önceki onaylı revision(lar) SUPERSEDED olur. `updateMany` ile toplu ve
    // koşullu: yalnız APPROVED olanlar, yalnız bu doküman, yalnız bu tenant.
    await tx.contentRevision.updateMany({
      where: { tenantId, documentId: revision.documentId, state: 'APPROVED', id: { not: revisionId } },
      data: { state: 'SUPERSEDED', supersededAt: now, supersededById: revisionId },
    });

    await tx.contentDocument.updateMany({
      where: { id: revision.documentId, tenantId },
      data: { currentRevisionId: revisionId },
    });

    return tx.contentRevision.findFirst({ where: { id: revisionId, tenantId } });
  });
}

/** Dokümanın yürürlükteki onaylı revision"ı (yoksa null). */
export async function getCurrentRevision(tenantId, documentId) {
  await getDocument(tenantId, documentId);
  return prisma.contentRevision.findFirst({
    where: { tenantId, documentId, state: 'APPROVED' },
    orderBy: { revisionNumber: 'desc' },
  });
}

/**
 * ÖNCE/SONRA farkı. "Önce" varsayılan olarak CANLI yapılandırmadır (kullanıcı
 * gerçekte neyin değişeceğini görmeli), canlı yoksa bir önceki revision.
 */
export async function buildRevisionDiff(tenantId, revisionId) {
  const revision = await getRevision(tenantId, revisionId);
  const live = await prisma.seoConfiguration.findFirst({
    where: { tenantId, documentId: revision.documentId },
  });

  let before = null;
  let baseline = 'empty';
  if (live) {
    before = live;
    baseline = 'live';
  } else {
    const previous = await prisma.contentRevision.findFirst({
      where: { tenantId, documentId: revision.documentId, revisionNumber: { lt: revision.revisionNumber } },
      orderBy: { revisionNumber: 'desc' },
    });
    if (previous) {
      before = previous.seo;
      baseline = 'previous_revision';
    }
  }

  return {
    revisionId,
    documentId: revision.documentId,
    baseline, // 'live' | 'previous_revision' | 'empty'
    changes: diffSeo(before, revision.seo),
    bodyChanged: Boolean(revision.bodyHtml),
  };
}

export default {
  MAX_BODY_BYTES,
  getRevision,
  listRevisions,
  createRevision,
  recordValidation,
  submitForReview,
  approveRevision,
  getCurrentRevision,
  buildRevisionDiff,
};
