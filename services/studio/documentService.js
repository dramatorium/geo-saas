/**
 * ContentDocument yaşam döngüsü — platformdan BAĞIMSIZ doküman defteri.
 *
 * ⚠️ HER SORGU TENANT-KAPSAMLI. Bu dosyada `findUnique({ where: { id } })`
 *    BİLEREK KULLANILMIYOR: id tek başına tekil olduğu için Prisma onu kabul
 *    ederdi ve bir tenant, başka bir tenant'ın doküman kimliğini tahmin edip
 *    okuyabilirdi. Her okuma `findFirst({ where: { id, tenantId } })`, her yazma
 *    `updateMany({ where: { id, tenantId, ... } })` üzerinden gider.
 *
 * ⚠️ WordPress ZORUNLU DEĞİL. `externalDocumentId` / `connectorType` nullable;
 *    yalnız canonicalUrl ile doküman açılabilir (WordPress kullanmayan tenant
 *    tüm akışı bu yolla koşar).
 */

import { Prisma } from '@prisma/client';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { belongsToOrigin, canonicalUrlKey } from './urlKey.js';

/** Bir istekte keşfedilebilecek en fazla doküman (bellek/DB koruması). */
export const MAX_DISCOVERY_BATCH = 500;

const SOURCE_TYPES = new Set(['CONNECTOR', 'URL', 'MANUAL']);
const CONNECTOR_TYPES = new Set(['WORDPRESS', 'EDGE', 'MANUAL']);

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

/**
 * Dokümanı açar ya da var olanı günceller. (tenantId, canonicalUrlKey) üstünden
 * İDEMPOTENT: aynı sayfa iki kez keşfedilirse ikinci çağrı yeni satır AÇMAZ.
 *
 * @returns {Promise<{document:object, created:boolean}>}
 */
export async function upsertDocument({
  tenantId,
  canonicalUrl,
  title = null,
  sourceType = 'URL',
  externalDocumentId = null,
  externalSiteId = null,
  connectorType = null,
  connectorMetadata = null,
  contentFingerprint = null,
} = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);

  const urlKey = canonicalUrlKey(canonicalUrl);
  if (!urlKey) {
    throw new AppError(`Geçersiz doküman adresi: ${String(canonicalUrl).slice(0, 200)}`, 400);
  }
  if (!SOURCE_TYPES.has(sourceType)) {
    throw new AppError(`Bilinmeyen sourceType: ${sourceType}`, 400);
  }
  if (connectorType !== null && !CONNECTOR_TYPES.has(connectorType)) {
    throw new AppError(`Bilinmeyen connectorType: ${connectorType}`, 400);
  }


  const existing = await prisma.contentDocument.findFirst({ where: { tenantId, canonicalUrlKey: urlKey } });

  if (existing) {
    // ⚠️ SESSİZ ÜZERİNE YAZMA YOK: yalnız GERÇEKTEN gelen alanlar güncellenir.
    //    Null gönderen bir keşif turu, elle girilmiş başlığı silmemeli.
    const patch = { lastSeenAt: new Date() };
    const title2 = cleanText(title, 500);
    if (title2) patch.title = title2;
    if (externalDocumentId) patch.externalDocumentId = String(externalDocumentId).slice(0, 200);
    if (externalSiteId) patch.externalSiteId = String(externalSiteId).slice(0, 200);
    if (connectorType) patch.connectorType = connectorType;
    if (connectorMetadata && typeof connectorMetadata === 'object') patch.connectorMetadata = connectorMetadata;
    if (contentFingerprint) patch.contentFingerprint = String(contentFingerprint).slice(0, 128);
    if (sourceType !== 'URL') patch.sourceType = sourceType;

    const { count } = await prisma.contentDocument.updateMany({
      where: { id: existing.id, tenantId },
      data: patch,
    });
    if (count !== 1) throw new AppError('Doküman güncellenemedi.', 409);
    const document = await prisma.contentDocument.findFirst({ where: { id: existing.id, tenantId } });
    return { document, created: false };
  }

  try {
    const document = await prisma.contentDocument.create({
      data: {
        tenantId,
        canonicalUrl: String(canonicalUrl).trim().slice(0, 2048),
        canonicalUrlKey: urlKey,
        title: cleanText(title, 500),
        sourceType,
        externalDocumentId: externalDocumentId ? String(externalDocumentId).slice(0, 200) : null,
        externalSiteId: externalSiteId ? String(externalSiteId).slice(0, 200) : null,
        connectorType,
        // ⚠️ Json? kolonuna düz `null` GERÇEK Prisma'da 500 verir (sahte istemci
        //    kabul eder) → sentinel şart. Bkz. test/prisma-json-null.test.js.
        connectorMetadata: connectorMetadata && typeof connectorMetadata === 'object' ? connectorMetadata : Prisma.DbNull,
        contentFingerprint: contentFingerprint ? String(contentFingerprint).slice(0, 128) : null,
        lastSeenAt: new Date(),
      },
    });
    return { document, created: true };
  } catch (err) {
    // Yarış: iki keşif aynı sayfayı aynı anda açtı. Bileşik tekillik ikinciyi
    // düşürdü; onun için doğru davranış hata değil, var olanı döndürmek.
    if (err?.code === 'P2002') {
      const document = await prisma.contentDocument.findFirst({ where: { tenantId, canonicalUrlKey: urlKey } });
      if (document) return { document, created: false };
    }
    throw err;
  }
}

/** Toplu keşif. Kısmi başarı normaldir: bozuk adres tüm turu düşürmez. */
export async function discoverDocuments(tenantId, entries = []) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const list = Array.isArray(entries) ? entries.slice(0, MAX_DISCOVERY_BATCH) : [];

  /* ⚠️⚠️ ADRES TENANT'IN KENDİ ALAN ADINA AİT OLMALI (08-17 hata düzeltmesi).
     `belongsToOrigin` tam bu iş için yazılmış, açıklamasında "tenant sınırı
     kontrolünde kullanılır" diyor, ama HİÇBİR YERDEN çağrılmıyordu. Kapı
     olmayınca herhangi bir hesap (FREE dahil) rakip bir siteyi doküman diye
     ekleyip analiz ettirebiliyordu: sunucumuz üçüncü tarafın sayfasını çekiyor,
     JS gerektiriyorsa headless tarayıcıya veriyor; yani kimliği bizim IP'mize
     bağlı, kotasız bir tarayıcı hizmeti açılmış oluyordu. Ayrıca tenant'ın genel
     puanı ve bulgu sayıları müşteriye ait olmayan sayfalarla kirleniyordu.
     ⚠️ Kapı `upsertDocument` İLKELİNE DEĞİL buraya konuldu: ilkel, testlerin ve
        iç akışların kasten sınır dışı kayıt üretmesine izin vermeli (edge
        connector'ın kendi origin kapısı böyle sınanıyor, katmanlı savunma).
        Kullanıcıya bakan üç keşif yolunun (elle ekleme, sitemap, connector)
        üçü de buradan geçiyor.
     ⚠️ Tenant adresi tanımsızsa kapı uygulanmıyor: kurulumun ilk anında adres
        boş olabilir ve o hâlde her ekleme reddedilirse ürün kullanılamaz olurdu.
     ⚠️ Reddedilen satır TÜM turu düşürmüyor, `skipped` + hata olarak raporlanıyor;
        30 adreslik bir sitemap turunda tek yabancı adres yüzünden hiçbir şey
        eklenmemesi daha kötü bir sonuç olurdu. */
  const sahip = await prisma.tenant.findFirst({ where: { id: tenantId }, select: { url: true } });
  const sahipAdresi = sahip?.url || null;

  const result = { created: 0, updated: 0, skipped: 0, errors: [], documents: [] };
  for (const entry of list) {
    try {
      if (sahipAdresi && !belongsToOrigin(entry?.canonicalUrl, sahipAdresi)) {
        throw new AppError(`Bu adres sitenize ait değil: ${String(entry?.canonicalUrl || '').slice(0, 200)}`, 400);
      }
      const { document, created } = await upsertDocument({ tenantId, ...entry });
      result.documents.push(document);
      if (created) result.created += 1;
      else result.updated += 1;
    } catch (err) {
      result.skipped += 1;
      // Adresi kısaltarak taşıyoruz; ham girdi loga/JSON'a tam basılmıyor.
      result.errors.push({
        canonicalUrl: String(entry?.canonicalUrl || '').slice(0, 200),
        message: err instanceof AppError ? err.message : 'Doküman kaydedilemedi.',
      });
    }
  }
  if (Array.isArray(entries) && entries.length > MAX_DISCOVERY_BATCH) {
    result.errors.push({
      canonicalUrl: null,
      message: `Tek turda en fazla ${MAX_DISCOVERY_BATCH} doküman işlenir; ${entries.length - MAX_DISCOVERY_BATCH} adres bu tura alınmadı.`,
    });
  }
  return result;
}

/** Tenant-kapsamlı tekil okuma. Başka tenant'ın dokümanı 404 döner. */
export async function getDocument(tenantId, documentId) {
  if (!tenantId || !documentId) throw new AppError('tenantId ve documentId zorunlu.', 400);
  const document = await prisma.contentDocument.findFirst({ where: { id: documentId, tenantId } });
  if (!document) throw new AppError('Doküman bulunamadı.', 404);
  return document;
}

/** Adres üstünden tenant-kapsamlı arama (connector "bu sayfa bizde var mı" sorar). */
export async function findDocumentByUrl(tenantId, url) {
  const urlKey = canonicalUrlKey(url);
  if (!tenantId || !urlKey) return null;
  return prisma.contentDocument.findFirst({ where: { tenantId, canonicalUrlKey: urlKey } });
}

export async function listDocuments(tenantId, { activeOnly = true, connectorType = null, take = 100, skip = 0 } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const where = { tenantId };
  if (activeOnly) where.isActive = true;
  if (connectorType) where.connectorType = connectorType;
  return prisma.contentDocument.findMany({
    where,
    orderBy: { discoveredAt: 'desc' },
    take: Math.min(Math.max(Number(take) || 100, 1), MAX_DISCOVERY_BATCH),
    skip: Math.max(Number(skip) || 0, 0),
  });
}

/** Analiz turu bittiğinde parmak izi + sürüm damgası. */
export async function markDocumentAnalyzed(tenantId, documentId, { contentFingerprint, analysisVersion } = {}) {
  const data = {};
  if (contentFingerprint) data.contentFingerprint = String(contentFingerprint).slice(0, 128);
  if (Number.isInteger(analysisVersion)) data.analysisVersion = analysisVersion;
  if (!Object.keys(data).length) return getDocument(tenantId, documentId);

  const { count } = await prisma.contentDocument.updateMany({ where: { id: documentId, tenantId }, data });
  if (count !== 1) throw new AppError('Doküman bulunamadı.', 404);
  return getDocument(tenantId, documentId);
}

export default {
  MAX_DISCOVERY_BATCH,
  upsertDocument,
  discoverDocuments,
  getDocument,
  findDocumentByUrl,
  listDocuments,
  markDocumentAnalyzed,
};
