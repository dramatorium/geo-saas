/**
 * CONNECTOR SÖZLEŞMESİ — her dağıtım hedefinin uyduğu tek arayüz.
 *
 * Bir connector, Okami"nin onaylanmış içeriği dış dünyaya taşıdığı adaptördür.
 * WordPress, Cloudflare/Edge ve manuel dışa aktarma bugün; Shopify, Webflow ve
 * özel CMS"ler yarın. Merkezî akış (revision → onay → dağıtım → doğrulama →
 * rollback) HİÇBİRİNİ özel olarak tanımaz.
 *
 * ⚠️⚠️ MERKEZÎ DURUM ADLARI HEDEF TAŞIMAZ. `DELIVERED_TO_WP` gibi bir değer
 *    bilerek yoktur: hedefin ne olduğu `connectorType` alanındadır. Durum adına
 *    hedef gömmek, her yeni connector"da durum makinesini çoğaltmak ve panelden
 *    rapora kadar her tüketiciyi yeniden yazmak demekti.
 *
 * ⚠️⚠️ YETENEK BEYANI ZORUNLU VE DENETLENİR. Bir connector "rollback"i
 *    desteklemiyorsa merkezî katman onu ÇAĞIRMAZ; sessizce çağırıp hata yutmak,
 *    kullanıcıya var olmayan bir güvence satmak olurdu. Yetenek beyanı hedef
 *    oluşturulurken DONDURULUR (DeploymentTarget.capabilities), böylece
 *    connector sürümü değişince eski dağıtımların hangi güvenceyle yapıldığı
 *    kaybolmaz.
 *
 * ⚠️ CONNECTOR SIR TUTMAZ. Sırlar (WP application password, edge anahtarı, HMAC
 *    paylaşılan sırrı) mevcut şifreli/hash"li kolonlarda durur; connector onları
 *    yalnız çağrı anında okur ve ASLA manifest"e, makbuza, loga ya da hata
 *    mesajına yazmaz.
 */

import { AppError } from '../../middleware/errorHandler.js';

/** Sözleşmenin gerektirdiği yetenek adları. */
export const CAPABILITIES = Object.freeze([
  'discoverDocuments', // hedefteki sayfaları listeleyebilir
  'fetchDocument',     // tek bir sayfanın mevcut hâlini okuyabilir
  'preview',           // teslim edilecek çıktıyı önceden gösterebilir
  'deliver',           // onaylanmış revision"ı hedefe uygular
  'rollback',          // önceki hâle döndürebilir
  'verify',            // canlı çıktıyı bağımsız doğrulayabilir
  'healthCheck',       // bağlantı ve çakışma durumunu raporlar
]);

/** Sözleşmeyi uygulayan her modülde bulunması ZORUNLU alanlar. */
const REQUIRED_KEYS = ['connectorType', 'version', 'capabilities'];

/** Yetenek beyan edilmişse karşılığında bir fonksiyon da OLMAK ZORUNDA. */
export function assertConnectorShape(connector) {
  if (!connector || typeof connector !== 'object') {
    throw new AppError('Connector nesnesi geçersiz.', 500);
  }
  for (const key of REQUIRED_KEYS) {
    if (!connector[key]) throw new AppError(`Connector "${key}" alanını beyan etmeli.`, 500);
  }
  for (const capability of CAPABILITIES) {
    const declared = Boolean(connector.capabilities[capability]);
    const implemented = typeof connector[capability] === 'function';
    if (declared && !implemented) {
      throw new AppError(
        `Connector "${connector.connectorType}" ${capability} yeteneğini beyan ediyor ama uygulamıyor.`,
        500
      );
    }
    // Tersi de hata: uygulanmış ama beyan edilmemiş bir yetenek, merkezî katman
    // tarafından hiç çağrılmaz ve "neden çalışmıyor" diye aranırdı.
    if (!declared && implemented) {
      throw new AppError(
        `Connector "${connector.connectorType}" ${capability} fonksiyonunu uyguluyor ama beyan etmiyor.`,
        500
      );
    }
  }
  return true;
}

/** Bir yetenek gerçekten var mı? Yoksa 409 (sessiz no-op DEĞİL). */
export function assertCapability(connector, capability) {
  if (!CAPABILITIES.includes(capability)) {
    throw new AppError(`Bilinmeyen yetenek: ${capability}`, 500);
  }
  if (!connector?.capabilities?.[capability]) {
    throw new AppError(
      `"${connector?.connectorType || 'bilinmeyen'}" hedefi ${capability} desteklemiyor.`,
      409,
      { connectorType: connector?.connectorType || null, capability }
    );
  }
  return true;
}

/** Hedef oluşturulurken dondurulacak yetenek fotoğrafı. */
export function capabilitySnapshot(connector) {
  const snapshot = {};
  for (const capability of CAPABILITIES) snapshot[capability] = Boolean(connector?.capabilities?.[capability]);
  return { ...snapshot, connectorVersion: connector?.version || null };
}

/**
 * Teslim sonucunun ortak şekli. Her connector BUNU döndürmek zorunda.
 *
 * @typedef {object} DeliveryResult
 * @property {boolean} ok
 * @property {object}  [receipt]   { appliedHash, appliedAt, connectorVersion, installationId? }
 * @property {string}  [reason]    ok=false ise makine-okur sebep
 * @property {object}  [artifacts] manuel hedefte üretilen dosyalar
 */

/** Connector"ların hata döndürürken kullandığı standart sebepler. */
export const FAILURE_REASONS = Object.freeze({
  NOT_CONNECTED: 'not_connected',
  AUTH_FAILED: 'auth_failed',
  TARGET_NOT_FOUND: 'target_not_found',
  CONFLICT: 'conflict',
  REJECTED: 'rejected',
  NETWORK: 'network',
  UNSUPPORTED: 'unsupported',
});

export default {
  CAPABILITIES,
  FAILURE_REASONS,
  assertConnectorShape,
  assertCapability,
  capabilitySnapshot,
};
