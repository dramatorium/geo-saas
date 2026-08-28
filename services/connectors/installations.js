/**
 * Connector kurulumları + replay koruması.
 *
 * ⚠️⚠️ HAM SIR SUNUCUDA DURUYOR, ŞİFRELİ (`secretEnc`, AES-256-GCM). İKİ
 *    KOLON İKİ AYRI İŞ İÇİN: `secretHash` (sha256) YETKİLENDİRME ve arama
 *    içindir (sunulan bir sırdan kurulumu bulmak, EdgeApiKey kalıbı);
 *    `secretEnc` ise İMZAYI YENİDEN HESAPLAMAK içindir. HMAC bir API anahtarı
 *    değil PAYLAŞILAN SIRDIR: her teslimde manifesti imzalamak ve gelen makbuzu
 *    doğrulamak için ham değer gerekiyor, `resolveInstallationSecret` onu her
 *    çağrıda çözüyor. Yalnız hash saklansaydı bir hedefe İKİNCİ teslim
 *    imkânsız olurdu (gerekçe: prisma/schema.prisma ConnectorInstallation).
 * ⚠️⚠️ TEHDİT MODELİ BUNA GÖRE: veritabanı tek başına sızarsa sır çıkmaz, ama
 *    veritabanı + `GSC_TOKEN_ENC_KEY` birlikte sızarsa ÇIKAR. O yüzden anahtar
 *    rotasyonu (ve rotasyonda `secretEnc` yeniden şifreleme) bu modelin
 *    parçası. 08-28 turuna kadar bu başlık TAM TERSİNİ iddia ediyordu ve
 *    yanlış bir güven duygusu üretiyordu; kalıbı tekrar etmiyoruz, nöbetçi
 *    (test/connector-sir-yorumu.test.js) onu tırnak içinde bile arıyor.
 * ⚠️ Kullanıcıya sır yine yalnız BİR KEZ gösteriliyor (panel `publicInstallation`
 *    ne hash"i ne şifreli paketi dışarı veriyor); kaybederse yeni sır üretilir,
 *    eskisi iptal edilir.
 *
 * ⚠️⚠️ NONCE TÜKETİMİ ATOMİK OLMAK ZORUNDA. "Önce var mı diye bak, sonra yaz"
 *    yazımı iki eşzamanlı isteğin ikisini de geçirir (TOCTOU) ve replay koruması
 *    tam da eşzamanlı tekrarda çöker. Burada tekillik kısıtına YAZMAYI DENİYORUZ
 *    ve P2002 hatasını "bu nonce zaten kullanılmış" cevabı olarak okuyoruz;
 *    kararı veritabanı veriyor.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { decryptSecret, encryptSecret, isEncryptionConfigured } from '../crypto/secretBox.js';
import { NONCE_TTL_SECONDS, hashSecret, newSharedSecret } from './manifest.js';

const CONNECTOR_TYPES = new Set(['WORDPRESS', 'EDGE', 'MANUAL']);

/**
 * Yeni kurulum açar ve HAM SIRRI BİR KEZ döndürür.
 *
 * @returns {Promise<{installation:object, secret:string}>}
 */
export async function createInstallation({ tenantId, connectorType, externalSiteId = null, version = null, capabilities = null } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  if (!CONNECTOR_TYPES.has(connectorType)) throw new AppError(`Bilinmeyen connectorType: ${connectorType}`, 400);

  if (!isEncryptionConfigured()) {
    // ⚠️ Şifreleme anahtarı yoksa sırrı DÜZ saklamıyoruz, işlemi REDDEDİYORUZ.
    //    Düz saklamak "çalışıyor gibi görünen" ama veritabanı sızıntısında tüm
    //    connector'ları ele veren bir kurulum üretirdi.
    throw new AppError('Sır şifreleme anahtarı yapılandırılmamış; connector kurulumu açılamaz.', 500);
  }

  const secret = newSharedSecret();
  const installation = await prisma.connectorInstallation.create({
    data: {
      tenantId,
      connectorType,
      externalSiteId: externalSiteId ? String(externalSiteId).slice(0, 200) : null,
      secretHash: hashSecret(secret),
      secretEnc: encryptSecret(secret),
      // Kullanıcı hangi anahtarı gördüğünü ayırt edebilsin diye SON 4 hane.
      secretHint: secret.slice(-4),
      version: version ? String(version).slice(0, 50) : null,
      capabilities: capabilities && typeof capabilities === 'object' ? capabilities : undefined,
      status: 'ACTIVE',
    },
  });

  return { installation, secret };
}

/** Ham sırdan kurulumu bulur (yalnız ACTIVE). */
export async function resolveInstallationBySecret(tenantId, secret) {
  if (!tenantId || typeof secret !== 'string' || !secret) return null;
  const installation = await prisma.connectorInstallation.findFirst({
    where: { tenantId, secretHash: hashSecret(secret), status: 'ACTIVE' },
  });
  return installation || null;
}

/**
 * Panele dönen güvenli görünüm.
 *
 * ⚠️ `secretHash` VE `secretEnc` DIŞARI ÇIKMAZ. Hash'in kendisi sırrı vermez
 *    ama sözlük saldırısı için hedef olur; şifreli paket ise anahtar bir gün
 *    sızarsa doğrudan sırra çevrilir. Panelin ikisine de ihtiyacı yok.
 */
export function publicInstallation(installation) {
  if (!installation) return null;
  return {
    id: installation.id,
    connectorType: installation.connectorType,
    externalSiteId: installation.externalSiteId,
    secretHint: installation.secretHint,
    version: installation.version,
    status: installation.status,
    lastHealth: installation.lastHealth,
    lastSeenAt: installation.lastSeenAt,
    revokedAt: installation.revokedAt,
    createdAt: installation.createdAt,
  };
}

/** Tenant'ın tüm kurulumları (iptal edilenler dâhil, hijyen için görünür). */
export async function listInstallations(tenantId) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const rows = await prisma.connectorInstallation.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(publicInstallation);
}

export async function getInstallation(tenantId, installationId) {
  const installation = await prisma.connectorInstallation.findFirst({ where: { id: installationId, tenantId } });
  if (!installation) throw new AppError('Connector kurulumu bulunamadı.', 404);
  return installation;
}

/** Tenant"ın belirli bir tür için AKTİF kurulumu (yoksa null). */
export async function activeInstallation(tenantId, connectorType) {
  return prisma.connectorInstallation.findFirst({
    where: { tenantId, connectorType, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Kurulumun HAM paylaşılan sırrını çözer.
 *
 * ⚠️⚠️ YALNIZ İMZA HESABI İÇİN. Dönen değer HİÇBİR yanıta, loga, makbuza ya da
 *    hata mesajına yazılmaz; çağıran onu yalnız HMAC hesabına verir ve bırakır.
 * ⚠️ Çözülemezse `null` dönüyor ve SEBEBİ dışarı verilmiyor: şifreleme anahtarı
 *    döndüyse ya da kayıt bozulduysa saldırgana bilgi vermenin anlamı yok.
 */
export async function resolveInstallationSecret(tenantId, installationId) {
  const installation = await prisma.connectorInstallation.findFirst({
    where: { id: installationId, tenantId, status: 'ACTIVE' },
  });
  if (!installation?.secretEnc) return null;
  try {
    return decryptSecret(installation.secretEnc);
  } catch {
    return null;
  }
}

export async function revokeInstallation(tenantId, installationId) {
  const { count } = await prisma.connectorInstallation.updateMany({
    where: { id: installationId, tenantId, status: 'ACTIVE' },
    data: { status: 'REVOKED', revokedAt: new Date() },
  });
  if (count !== 1) throw new AppError('Kurulum bulunamadı ya da zaten iptal edilmiş.', 404);
  return getInstallation(tenantId, installationId);
}

/** Kurulum canlıdan haber verdi (healthCheck / makbuz). */
export async function touchInstallation(tenantId, installationId, health = null) {
  await prisma.connectorInstallation.updateMany({
    where: { id: installationId, tenantId },
    data: {
      lastSeenAt: new Date(),
      ...(health && typeof health === 'object' ? { lastHealth: health } : {}),
    },
  });
}

/**
 * Nonce"u ATOMİK olarak tüketir.
 *
 * @returns {Promise<boolean>} true = ilk kez görüldü (kabul), false = tekrar (red)
 */
export async function consumeNonce(installationId, nonce, expiresAt = null) {
  if (!installationId || !nonce) return false;
  const expiry = expiresAt || new Date(Date.now() + NONCE_TTL_SECONDS * 1000);
  try {
    await prisma.connectorNonce.create({
      data: { installationId, nonce: String(nonce).slice(0, 128), expiresAt: expiry },
    });
    return true;
  } catch (err) {
    // P2002 = (installationId, nonce) bileşik tekilliği ihlal edildi → TEKRAR.
    if (err?.code === 'P2002') return false;
    throw err;
  }
}

/**
 * Süresi geçmiş nonce"ları temizler (bakım işi).
 * ⚠️ SÜRESİ GEÇMEMİŞ HİÇBİR SATIR SİLİNMEZ: erken temizlik replay penceresini açar.
 */
export async function purgeExpiredNonces({ now = new Date() } = {}) {
  const { count } = await prisma.connectorNonce.deleteMany({ where: { expiresAt: { lt: now } } });
  return { removed: count };
}

export default {
  createInstallation,
  resolveInstallationBySecret,
  getInstallation,
  activeInstallation,
  revokeInstallation,
  touchInstallation,
  consumeNonce,
  purgeExpiredNonces,
};
