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
import { cuzdanOzeti, cuzdanAyarla } from '../services/agents/cuzdan.js';
import { tarayipOner, taramaGorunumu } from '../services/selfheal/tarama.js';
import { ajanPerformansi } from '../services/analytics/ajanPerformansi.js';
import { bayrakDurumu } from '../services/ozellikBayragi.js';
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

/** GET /api/v1/agents/cuzdan */
export async function cuzdanOzetiHandler(req, res) {
  const workspaceId = kapsam(req);
  const cuzdan = await cuzdanOzeti({ workspaceId });
  return res.status(200).json({ error: false, cuzdan });
}

/**
 * PUT /api/v1/agents/cuzdan
 *
 * ⚠️⚠️ DURDURMA ANAHTARINI HERKES ÇEVİREBİLİR, AÇMAYI YALNIZ ADMIN. Kaçak bir
 *    döngüyü gören ilk kişinin rol beklemesi anlamsız; para o sırada yanıyor.
 *    Tersi doğru değil: durdurmayı KALDIRMAK, harcamayı yeniden serbest bırakan
 *    bir karar ve rol kapısı orada duruyor (rota katmanında).
 */
export async function cuzdanAyarHandler(req, res) {
  const workspaceId = kapsam(req);
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const cuzdan = await cuzdanAyarla({
    workspaceId,
    gunlukTavanMikroUsd: g.gunlukTavanMikroUsd,
    aylikTavanMikroUsd: g.aylikTavanMikroUsd,
    durduruldu: g.durduruldu,
    durdurmaGerekcesi: typeof g.durdurmaGerekcesi === 'string' ? g.durdurmaGerekcesi.slice(0, 300) : null,
    durduranId: req.user?.id || null,
    bilinmeyenMaliyet: g.bilinmeyenMaliyet,
  });
  return res.status(200).json({ error: false, cuzdan });
}

/**
 * POST /api/v1/agents/oz-onarim/tara
 *
 * ⚠️ POST, GET DEĞİL: tarama onay kuyruğuna satır YAZIYOR. GET olsaydı bir
 *    tarayıcı ön-getirmesi ya da link önizlemesi onay talebi açabilirdi.
 * ⚠️ Hiçbir çare buradan UYGULANMIYOR; yalnız teşhis edilip öneri açılıyor.
 */
export async function ozOnarimHandler(req, res) {
  const workspaceId = kapsam(req);
  const sonuc = await tarayipOner({ workspaceId });
  /* ⚠️ Görünüm ağacı SUNUCUDA doğrulanıyor; panel yalnız çiziyor. Doğrulamayı
     istemciye bırakmak, kapıyı en kolay atlanacak yere koymak olurdu. */
  const { gorunum, atilan, kirpildi } = taramaGorunumu(sonuc);
  return res.status(200).json({ error: false, ...sonuc, gorunum, gorunumAtilan: atilan, gorunumKirpildi: kirpildi });
}

/**
 * GET /api/v1/agents/performans
 *
 * ⚠️ Bu sayfa otomasyonun NE YAPTIĞINI sayar, ne işe yaradığını DEĞİL.
 *    Görünürlük etkisi ayrı ölçülüyor ve baseline gerektiriyor.
 */
export async function performansHandler(req, res) {
  const workspaceId = kapsam(req);
  const performans = await ajanPerformansi({ workspaceId });
  return res.status(200).json({ error: false, ...performans, bayraklar: bayrakDurumu() });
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
