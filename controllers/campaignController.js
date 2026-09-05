/**
 * UGC ve influencer kampanya uçları.
 *
 * ⚠️⚠️ İKİSİ DE DIŞ DÜNYAYA HİÇBİR ŞEY GÖNDERMİYOR. UGC tarafında ücretli video
 *    sağlayıcısı seçilmedi; influencer tarafında erişim/sözleşme/ödeme
 *    kullanıcının kendi kanallarından yürüyor.
 */

import { AppError } from '../middleware/errorHandler.js';
import { istekAc, durumDegistir as ugcDurum, uret, istekOzeti, DURUMLAR as UGC_DURUMLARI } from '../services/ugc/istek.js';
import {
  kampanyaAc, creatorEkle, durumDegistir as kampanyaDurum, kampanyaOzeti,
  DURUMLAR as KAMPANYA_DURUMLARI,
} from '../services/influencer/kampanya.js';

/* ───────── UGC ───────── */

/** GET /api/v1/campaigns/:tenantId/ugc */
export async function ugcOzetHandler(req, res) {
  return res.status(200).json({ error: false, ...(await istekOzeti({ tenantId: req.params.tenantId })) });
}

/** POST /api/v1/campaigns/:tenantId/ugc */
export async function ugcAcHandler(req, res) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const istek = await istekAc({
    tenantId: req.params.tenantId,
    istek: typeof b.istek === 'string' ? b.istek : '',
    oran: typeof b.oran === 'string' ? b.oran : '9:16',
    sureSn: Number.isInteger(b.sureSn) ? b.sureSn : 15,
  });
  return res.status(201).json({ error: false, istek });
}

/** POST /api/v1/campaigns/:tenantId/ugc/:istekId/durum */
export async function ugcDurumHandler(req, res) {
  const yeniDurum = String(req.body?.durum || '');
  if (!Object.values(UGC_DURUMLARI).includes(yeniDurum)) throw new AppError('Geçersiz durum.', 400);
  const istek = await ugcDurum({ tenantId: req.params.tenantId, istekId: req.params.istekId, yeniDurum });
  return res.status(200).json({ error: false, istek });
}

/** POST /api/v1/campaigns/:tenantId/ugc/:istekId/uret */
export async function ugcUretHandler(req, res) {
  const istek = await uret({ tenantId: req.params.tenantId, istekId: req.params.istekId });
  return res.status(200).json({ error: false, istek });
}

/* ───────── Influencer ───────── */

/** GET /api/v1/campaigns/:tenantId/influencer */
export async function kampanyaOzetHandler(req, res) {
  return res.status(200).json({ error: false, ...(await kampanyaOzeti({ tenantId: req.params.tenantId })) });
}

/** POST /api/v1/campaigns/:tenantId/influencer */
export async function kampanyaAcHandler(req, res) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const kampanya = await kampanyaAc({
    tenantId: req.params.tenantId,
    ad: typeof b.ad === 'string' ? b.ad : '',
    hedef: typeof b.hedef === 'string' ? b.hedef : null,
    platform: typeof b.platform === 'string' ? b.platform : null,
    butceMikroUsd: Number.isInteger(b.butceMikroUsd) ? b.butceMikroUsd : null,
    reklamAciklamasi: typeof b.reklamAciklamasi === 'string' ? b.reklamAciklamasi : null,
  });
  return res.status(201).json({ error: false, kampanya });
}

/** POST /api/v1/campaigns/:tenantId/influencer/:kampanyaId/creator */
export async function creatorEkleHandler(req, res) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const creator = await creatorEkle({
    tenantId: req.params.tenantId,
    kampanyaId: req.params.kampanyaId,
    ad: typeof b.ad === 'string' ? b.ad : '',
    profilAdresi: typeof b.profilAdresi === 'string' ? b.profilAdresi : null,
    notlar: typeof b.notlar === 'string' ? b.notlar : null,
  });
  return res.status(201).json({ error: false, creator });
}

/** POST /api/v1/campaigns/:tenantId/influencer/:kampanyaId/durum */
export async function kampanyaDurumHandler(req, res) {
  const yeniDurum = String(req.body?.durum || '');
  if (!Object.values(KAMPANYA_DURUMLARI).includes(yeniDurum)) throw new AppError('Geçersiz durum.', 400);
  const kampanya = await kampanyaDurum({
    tenantId: req.params.tenantId, kampanyaId: req.params.kampanyaId, yeniDurum,
  });
  return res.status(200).json({ error: false, kampanya });
}

export default {
  ugcOzetHandler, ugcAcHandler, ugcDurumHandler, ugcUretHandler,
  kampanyaOzetHandler, kampanyaAcHandler, creatorEkleHandler, kampanyaDurumHandler,
};
