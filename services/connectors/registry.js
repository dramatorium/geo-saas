/**
 * CONNECTOR KAYIT DEFTERİ.
 *
 * Yeni bir connector eklemek üç adımdır ve BAŞKA HİÇBİR YER DEĞİŞMEZ:
 *   1. `ConnectorType` enum"una değer ekle (Prisma migration).
 *   2. Sözleşmeyi uygulayan modülü yaz (services/connectors/<ad>Connector.js).
 *   3. Bu dosyadaki haritaya kaydet.
 *
 * ⚠️ ŞEKİL DENETİMİ SÜREÇ AÇILIRKEN KOŞAR. Beyan ettiği yeteneği uygulamayan
 *    (ya da uyguladığını beyan etmeyen) bir connector, ilk isteği beklemeden
 *    import anında patlar. Yarım uygulanmış bir connector"un canlıda
 *    "desteklenmiyor" diye sessizce hiçbir şey yapmaması çok daha kötü.
 */

import { AppError } from '../../middleware/errorHandler.js';
import { assertConnectorShape, capabilitySnapshot } from './contract.js';
import edgeConnector from './edgeConnector.js';
import manualConnector from './manualConnector.js';
import wordpressConnector from './wordpressConnector.js';

const REGISTRY = new Map([
  ['WORDPRESS', wordpressConnector],
  ['EDGE', edgeConnector],
  ['MANUAL', manualConnector],
]);

// Import anında doğrula: bozuk bir connector süreç başlarken görülsün.
for (const connector of REGISTRY.values()) assertConnectorShape(connector);

export function getConnector(connectorType) {
  const connector = REGISTRY.get(connectorType);
  if (!connector) throw new AppError(`Bilinmeyen connector türü: ${connectorType}`, 400);
  return connector;
}

export function listConnectors() {
  return [...REGISTRY.values()].map((connector) => ({
    connectorType: connector.connectorType,
    version: connector.version,
    capabilities: capabilitySnapshot(connector),
  }));
}

export function hasConnector(connectorType) {
  return REGISTRY.has(connectorType);
}

export default { getConnector, listConnectors, hasConnector };
