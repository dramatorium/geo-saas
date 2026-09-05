/**
 * Vektörel bilgi katmanı uçları.
 *
 * ⚠️⚠️ ARAMA GET, TAZELEME POST. Tazeleme gömme servisini çalıştırıyor, yani
 *    maliyeti var ve yan etkili; GET olsaydı tarayıcı ön-getirmesi ya da bir
 *    link önizlemesi onu tetikleyebilirdi.
 *
 * ⚠️ Kapsam `requireTenantAccess` ile ROTADA, ayrıca servis katmanı da
 *    `tenantId`siz çalışmayı reddediyor. İki katman bilerek: rota kapısı
 *    unutulursa servis yine de kapalı kalıyor.
 */

import { AppError } from '../middleware/errorHandler.js';
import { indeksiTazele } from '../services/knowledge/indeks.js';
import { bilgiAra } from '../services/knowledge/arama.js';
import { bagOnerileriUret } from '../services/knowledge/bagOnerisi.js';

const SORU_TAVANI = 500;

/** POST /api/v1/knowledge/:tenantId/tazele */
export async function tazeleHandler(req, res) {
  const sonuc = await indeksiTazele({ tenantId: req.params.tenantId });
  return res.status(200).json({ error: false, sonuc });
}

/** GET /api/v1/knowledge/:tenantId/ara?q=... */
export async function araHandler(req, res) {
  const soru = typeof req.query.q === 'string' ? req.query.q : '';
  if (soru.length > SORU_TAVANI) {
    throw new AppError(`Soru en fazla ${SORU_TAVANI} karakter olabilir.`, 400);
  }
  const limitHam = Number(req.query.limit);
  const limit = Number.isInteger(limitHam) && limitHam > 0 ? Math.min(limitHam, 25) : 8;

  const sonuc = await bilgiAra({ tenantId: req.params.tenantId, soru, limit });
  return res.status(200).json({ error: false, ...sonuc });
}

/** POST /api/v1/knowledge/:tenantId/bag-onerileri */
export async function bagOnerisiHandler(req, res) {
  const sonuc = await bagOnerileriUret({ tenantId: req.params.tenantId });
  return res.status(200).json({ error: false, ...sonuc });
}

export default { tazeleHandler, araHandler, bagOnerisiHandler };
