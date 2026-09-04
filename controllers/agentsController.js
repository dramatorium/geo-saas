/**
 * Komuta merkezi HTTP sınırı.
 *
 * ⚠️⚠️ KAPSAM HER ZAMAN `req.user.workspaceId`DEN, GÖVDEDEN/SORGUDAN ASLA.
 *    İstemcinin gönderdiği bir `workspaceId`e güvenmek, bu depoda nöbetçisi
 *    olan IDOR sınıfının ta kendisi olurdu. Onay kararı yazımı da aynı kapsamı
 *    servise geçiriyor (`services/agents/onay.js` -> `kapsamZorunlu`).
 *
 * ⚠️ WORKSPACE'İ OLMAYAN KULLANICI: hesabı henüz bir çalışma alanına bağlı
 *    değilse boş ekran değil AÇIK bir durum dönüyor. Sessiz boş liste,
 *    "ajanlarım kayboldu" diye okunurdu.
 */

import { AppError } from '../middleware/errorHandler.js';
import { komutaOzeti } from '../services/agents/komutaOzeti.js';
import { onayla, reddet } from '../services/agents/onay.js';

function kapsam(req) {
  const workspaceId = req.user?.workspaceId || null;
  if (!workspaceId) {
    throw new AppError('Bu hesap henüz bir çalışma alanına bağlı değil.', 409, {
      code: 'WORKSPACE_REQUIRED',
    });
  }
  return workspaceId;
}

/** GET /api/v1/agents/ozet */
export async function ozetHandler(req, res) {
  const workspaceId = kapsam(req);
  const ozet = await komutaOzeti({ workspaceId });
  return res.status(200).json(ozet);
}

/** POST /api/v1/agents/onaylar/:onayId/onayla */
export async function onaylaHandler(req, res) {
  const workspaceId = kapsam(req);
  const kayit = await onayla(req.params.onayId, {
    karariVerenId: req.user.id,
    workspaceId,
  });
  return res.status(200).json({ ok: true, onay: kayit });
}

/** POST /api/v1/agents/onaylar/:onayId/reddet */
export async function reddetHandler(req, res) {
  const workspaceId = kapsam(req);
  const gerekce = typeof req.body?.gerekce === 'string' ? req.body.gerekce : null;
  const kayit = await reddet(req.params.onayId, {
    karariVerenId: req.user.id,
    workspaceId,
    gerekce,
  });
  return res.status(200).json({ ok: true, onay: kayit });
}

export default { ozetHandler, onaylaHandler, reddetHandler };
