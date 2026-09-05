/**
 * Sosyal gönderi taslağı uçları.
 *
 * ⚠️⚠️ YAYIN UCU YOK ve olmayacak: bu ürün hiçbir sosyal gönderiyi kendi
 *    yayınlamıyor. `ELLE_YAYINLANDI` geçişi kullanıcının BEYANINI kaydediyor,
 *    bir yayın işlemi tetiklemiyor.
 */

import { AppError } from '../middleware/errorHandler.js';
import { taslakYaz, yenidenDenetle, durumDegistir, gonderiOzeti, DURUMLAR } from '../services/social/gonderi.js';
import prisma from '../services/db/prisma.js';

/** Markanın kendi alan adı: öz-tanıtım oranı bunsuz ölçülemez. */
async function kendiAlanAdi(tenantId) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!t?.url) return null;
  try { return new URL(t.url).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return null; }
}

/** GET /api/v1/social/:tenantId */
export async function ozetHandler(req, res) {
  const ozet = await gonderiOzeti({ tenantId: req.params.tenantId });
  return res.status(200).json({ error: false, ...ozet });
}

/** POST /api/v1/social/:tenantId/taslak */
export async function taslakHandler(req, res) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const gonderi = await taslakYaz({
    tenantId: req.params.tenantId,
    platform: String(b.platform || ''),
    metin: typeof b.metin === 'string' ? b.metin : '',
    baslik: typeof b.baslik === 'string' ? b.baslik.slice(0, 300) : null,
    hedef: typeof b.hedef === 'string' ? b.hedef.slice(0, 200) : null,
    aciklama: typeof b.aciklama === 'string' ? b.aciklama.slice(0, 500) : null,
    kendiAlanAdi: await kendiAlanAdi(req.params.tenantId),
  });
  return res.status(201).json({ error: false, gonderi });
}

/** POST /api/v1/social/:tenantId/:gonderiId/denetle */
export async function denetleHandler(req, res) {
  const rapor = await yenidenDenetle({
    tenantId: req.params.tenantId,
    gonderiId: req.params.gonderiId,
    kendiAlanAdi: await kendiAlanAdi(req.params.tenantId),
  });
  return res.status(200).json({ error: false, rapor });
}

/** POST /api/v1/social/:tenantId/:gonderiId/durum */
export async function durumHandler(req, res) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const yeniDurum = String(b.durum || '');
  if (!Object.values(DURUMLAR).includes(yeniDurum)) {
    throw new AppError('Geçersiz durum.', 400);
  }
  const gonderi = await durumDegistir({
    tenantId: req.params.tenantId,
    gonderiId: req.params.gonderiId,
    yeniDurum,
    kullaniciId: req.user?.id || null,
    yayinAdresi: typeof b.yayinAdresi === 'string' ? b.yayinAdresi : null,
  });
  return res.status(200).json({ error: false, gonderi });
}

export default { ozetHandler, taslakHandler, denetleHandler, durumHandler };
