/**
 * EDGE CONNECTOR — Cloudflare/Edge Worker dağıtım yolu.
 *
 * ⚠️⚠️ BU CONNECTOR"DA OKAMI HEM GÖNDERİCİ HEM UYGULAYICIDIR. WordPress"te
 *    içeriği uygulayan taraf müşterinin sitesindeki eklentidir; burada uygulayan
 *    taraf Okami"nin kendi servis katmanıdır (Worker, Okami"nin ucundan okur).
 *    Bu yüzden makbuz "karşı taraftan gelen bağımsız beyan" DEĞİL, "servis
 *    deposu artık bu içeriği taşıyor" demektir ve TAM OLARAK bu kadar anlam
 *    taşır.
 *
 * ⚠️⚠️ O YÜZDEN CANLI DOĞRULAMA BURADA DAHA DA KRİTİK. Servis deposuna yazmak,
 *    Worker"ın o sayfayı gerçekten yeniden yazdığı anlamına gelmez: Worker
 *    rotası kurulu olmayabilir, önbellek eski sürümü servis ediyor olabilir,
 *    müşteri DNS"i Cloudflare"den geçirmiyor olabilir. Üçünde de "makbuz"
 *    başarılıdır ve sayfa değişmemiştir. LIVE yalnız halka açık sayfa çekilip
 *    alanlar eşleştiğinde verilir.
 *
 * ⚠️ SERVİS KAYNAĞI AYRI BİR TABLO DEĞİL: edge ucu, o doküman için DELIVERED /
 *    LIVE / VERIFIED durumundaki EDGE dağıtımının manifestini okur. Böylece
 *    "teslim edildi" ile "servis edilen içerik" arasında sapma İMKÂNSIZ olur;
 *    ikisi aynı satırdır.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { canonicalUrlKey } from '../studio/urlKey.js';
import { FAILURE_REASONS } from './contract.js';
import { signReceipt } from './manifest.js';

export const CONNECTOR_VERSION = '2.0.0';

/** Edge ucunun servis edeceği durumlar. PENDING SERVİS EDİLMEZ. */
export const SERVED_STATES = Object.freeze(['DELIVERED', 'LIVE', 'VERIFIED']);

export const edgeConnector = {
  connectorType: 'EDGE',
  version: CONNECTOR_VERSION,
  capabilities: {
    // Edge bir içerik kaynağı değil, bir yeniden-yazma katmanı: keşif yapamaz.
    discoverDocuments: false,
    fetchDocument: false,
    preview: true,
    deliver: true,
    rollback: true,
    verify: true,
    healthCheck: true,
  },

  /* ⚠️ TESLİM yolu zaten manifestten okuyor (`resolveEdgeContent` servis edilen
     dağıtımın `manifest.seo`sunu döndürüyor); ÖNİZLEME 08-28"e kadar HAM
     revision"ı gösteriyordu ve iki yüzey ayrışıyordu: panelde `[TELEFON]`
     görünüp canlıda gerçek numara çıkıyordu (ya da tersi). Artık ikisi de
     manifestten besleniyor. */
  async preview({ revision }) {
    return { ok: true, artifacts: { seo: revision?.seo || null } };
  },

  /**
   * "Teslim" = dağıtım kaydının servis edilebilir duruma gelmesi.
   *
   * Kayıt zaten merkezî katman tarafından açıldı; burada yapılan tek şey
   * servis edilebilirliğin ÖN KOŞULLARINI doğrulamak ve makbuzu imzalamak.
   */
  async deliver({ tenantId, document, manifestHash, secret }) {
    if (!secret) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };

    // Edge yalnız tenant"ın KENDİ origin"indeki sayfaları yeniden yazabilir.
    const tenant = await prisma.tenant.findFirst({ where: { id: tenantId }, select: { url: true } });
    if (!tenant?.url) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };

    const docKey = canonicalUrlKey(document?.canonicalUrl);
    const originKey = canonicalUrlKey(tenant.url);
    if (!docKey || !originKey) return { ok: false, reason: FAILURE_REASONS.TARGET_NOT_FOUND };

    const docHost = docKey.split('/')[0];
    const originHost = originKey.split('/')[0];
    if (docHost !== originHost) {
      // ⚠️ Başka bir origin"e enjeksiyon: kesinlikle reddedilir.
      return { ok: false, reason: FAILURE_REASONS.REJECTED, detail: 'Doküman tenant origin"ine ait değil.' };
    }

    return {
      ok: true,
      receipt: signReceipt({ manifestHash, secret, connectorVersion: CONNECTOR_VERSION }),
    };
  },

  async rollback({ manifestHash, secret }) {
    if (!secret) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    return { ok: true, receipt: signReceipt({ manifestHash, secret, connectorVersion: CONNECTOR_VERSION }) };
  },

  async verify({ document, revision, verifyLive }) {
    if (typeof verifyLive !== 'function') throw new AppError('Canlı doğrulayıcı verilmedi.', 500);
    return verifyLive({ document, revision });
  },

  async healthCheck({ tenantId }) {
    // Edge anahtarı var mı? Yoksa Worker Okami"den okuyamaz.
    const key = await prisma.edgeApiKey.findFirst({ where: { tenantId, revokedAt: null } });
    const recentCrawl = await prisma.aiCrawlHit.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });

    return {
      ok: Boolean(key),
      checkedAt: new Date().toISOString(),
      conflicts: [],
      notes: key
        ? null
        : 'Bu tenant için edge anahtarı yok. Worker Okami\'den içerik okuyamaz.',
      // ⚠️ "Son tarama" bir DOĞRULAMA DEĞİL, ipucudur: Worker kurulu olmasa da
      //    AI tarayıcısı siteye uğrayabilir. Panelde de böyle sunuluyor.
      lastCrawlSeenAt: recentCrawl?.createdAt || null,
    };
  },
};

/**
 * Edge ucunun servis edeceği içeriği çözer.
 *
 * @param {string} tenantId
 * @param {string} rawUrl  İstenen sayfanın tam adresi
 * @returns {Promise<{ found:boolean, seo?:object, revisionId?:string, deploymentId?:string }>}
 */
export async function resolveEdgeContent(tenantId, rawUrl) {
  const urlKey = canonicalUrlKey(rawUrl);
  if (!tenantId || !urlKey) return { found: false };

  const document = await prisma.contentDocument.findFirst({ where: { tenantId, canonicalUrlKey: urlKey } });
  if (!document) return { found: false };

  const deployments = await prisma.contentDeployment.findMany({
    where: { tenantId, documentId: document.id, connectorType: 'EDGE' },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  const served = deployments.find((d) => SERVED_STATES.includes(d.state));
  if (!served) return { found: false };

  return {
    found: true,
    seo: served.manifest?.seo || null,
    revisionId: served.revisionId,
    deploymentId: served.id,
    state: served.state,
  };
}

export default edgeConnector;
