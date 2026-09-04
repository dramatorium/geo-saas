/**
 * Strateji hafızası HTTP sınırı.
 *
 * ⚠️⚠️ KİRACI KAPSAMI ROTADAN, GÖVDEDEN DEĞİL. `requireTenantAccess` zaten
 *    `:tenantId` üzerinde sahiplik doğruluyor; controller o parametreyi
 *    kullanıyor ve gövdedeki bir `tenantId` alanına ASLA bakmıyor. Gövdeye
 *    güvenmek bu depoda nöbetçisi olan IDOR sınıfının ta kendisi.
 *
 * ⚠️⚠️ HTTP'DEN GELEN HER YAZIM `YAZAR.KULLANICI`. Uçtan gelen istek tanımı
 *    gereği insan kararıdır: kilitli kaydı değiştirebilir ve kurduğu bağ
 *    doğrudan onaylıdır. Makine yolu (ajan) servisi DOĞRUDAN çağırıyor ve
 *    `YAZAR.MAKINE` geçiyor; ikisini tek uca indirmek, ajanın kendini
 *    kullanıcı gibi göstermesine kapı açardı.
 */

import { AppError } from '../middleware/errorHandler.js';
import { belgeYaz, kilitAyarla, bagYaz, bagKarari, YAZAR } from '../services/strategy/hafiza.js';
import { stratejiGrafi } from '../services/strategy/graf.js';

const TURLER = new Set(['SIRKET', 'ICP', 'KONUMLANDIRMA', 'RAKIP', 'MARKA_SESI', 'ICERIK_SUTUNU', 'KANAL', 'PLAN', 'YOLCULUK']);
const GUVEN = new Set(['YUKSEK', 'ORTA', 'DUSUK', 'BILINMIYOR']);
const DOGRULAMA = new Set(['KULLANICI_GIRDI', 'KAYNAKLI', 'CIKARIM', 'DOGRULANMADI', 'BILINMIYOR']);

/** GET /api/v1/strategy/:tenantId/graf */
export async function grafHandler(req, res) {
  const graf = await stratejiGrafi({ tenantId: req.params.tenantId });
  return res.status(200).json(graf);
}

/** POST /api/v1/strategy/:tenantId/belge */
export async function belgeHandler(req, res) {
  const g = req.body || {};
  if (!TURLER.has(String(g.tur))) throw new AppError('Geçersiz kayıt türü.', 400, { code: 'STRATEGY_BAD_TYPE' });
  if (g.guven !== undefined && !GUVEN.has(String(g.guven))) throw new AppError('Geçersiz güven değeri.', 400);
  if (g.dogrulama !== undefined && !DOGRULAMA.has(String(g.dogrulama))) throw new AppError('Geçersiz doğrulama değeri.', 400);

  const belge = await belgeYaz({
    tenantId: req.params.tenantId,
    belgeId: g.belgeId || null,
    tur: g.tur,
    baslik: g.baslik,
    govde: g.govde ?? null,
    kaynakUrl: g.kaynakUrl ?? null,
    kaynakAlindi: g.kaynakAlindi ?? null,
    guven: g.guven ?? 'BILINMIYOR',
    dogrulama: g.dogrulama ?? 'DOGRULANMADI',
    yazan: YAZAR.KULLANICI,
    degistirenId: req.user?.id || null,
  });
  return res.status(g.belgeId ? 200 : 201).json({ ok: true, belge });
}

/** POST /api/v1/strategy/:tenantId/belge/:belgeId/kilit */
export async function kilitHandler(req, res) {
  const belge = await kilitAyarla({
    tenantId: req.params.tenantId,
    belgeId: req.params.belgeId,
    kilitli: Boolean(req.body?.kilitli),
  });
  return res.status(200).json({ ok: true, belge });
}

/** POST /api/v1/strategy/:tenantId/bag */
export async function bagHandler(req, res) {
  const g = req.body || {};
  const bag = await bagYaz({
    tenantId: req.params.tenantId,
    kaynakId: g.kaynakId,
    hedefId: g.hedefId,
    tur: typeof g.tur === 'string' && g.tur.trim() ? g.tur.trim().slice(0, 40) : 'destekler',
    yazan: YAZAR.KULLANICI,
    onaylayanId: req.user?.id || null,
  });
  return res.status(201).json({ ok: true, bag });
}

/** POST /api/v1/strategy/:tenantId/bag/:bagId/karar */
export async function bagKararHandler(req, res) {
  const bag = await bagKarari({
    tenantId: req.params.tenantId,
    bagId: req.params.bagId,
    onay: Boolean(req.body?.onay),
    onaylayanId: req.user?.id || null,
  });
  return res.status(200).json({ ok: true, bag });
}

export default { grafHandler, belgeHandler, kilitHandler, bagHandler, bagKararHandler };
