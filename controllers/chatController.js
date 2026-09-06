/**
 * Sohbet yüzeyinin HTTP sınırı.
 *
 * ⚠️⚠️ KAPSAM HER ZAMAN `req.user.workspaceId`DEN, GÖVDEDEN ASLA. İstemcinin
 *    gönderdiği bir hesap kimliğine güvenmek, bu depoda nöbetçisi olan IDOR
 *    sınıfının ta kendisi olurdu. Gövdeden yalnız SORU ve seçili SİTE geliyor;
 *    site kimliği de servis içinde hesaba ait mi diye ayrıca doğrulanıyor.
 *
 * ⚠️⚠️ MODEL BİLEREK TAKILMIYOR. `sohbetCevabi` bir `modelEsleyici` kabul
 *    ediyor ama burada VERİLMİYOR, yani üretimde tek bir dış çağrı bile
 *    yapılmıyor. Sebep para: sohbet kutusu her soruda model çağırsaydı, açık
 *    kalan bir sekme bile harcama üretirdi ve harcamanın kendisi bu sohbetin
 *    cevapladığı sorulardan biri. Model takılacaksa bu satır bilinçli olarak
 *    değiştirilmeli; kaza ile açılamıyor.
 *
 * ⚠️ WORKSPACE'İ OLMAYAN KULLANICI: boş ekran değil AÇIK bir durum dönüyor.
 *    Sessiz boş cevap, "sohbet bozulmuş" diye okunurdu.
 */

import { AppError } from '../middleware/errorHandler.js';
import { sohbetCevabi, niyetListesi } from '../services/chat/cmoSohbeti.js';

function kapsam(req) {
  const workspaceId = req.user?.workspaceId || null;
  if (!workspaceId) {
    throw new AppError('Bu hesap henüz bir çalışma alanına bağlı değil.', 409, {
      code: 'WORKSPACE_REQUIRED',
    });
  }
  return workspaceId;
}

/**
 * GET /api/v1/chat/konular
 *
 * ⚠️ Panelin "neyi ölçüyorum" listesi. Panel bu listeyi KENDİ İÇİNDE tutmuyor:
 *    iki liste olsaydı biri diğerinden bağımsız bayatlar ve kullanıcı ekranda
 *    gördüğü ama sunucunun tanımadığı bir konuyu sorardı.
 * ⚠️ Kapsam kapısı YOK, bilerek: liste hesaba özel değil, sözlüğün kendisi.
 *    Kimlik doğrulaması yine de var (rota katmanında).
 */
export async function konularHandler(req, res) {
  return res.status(200).json({ error: false, konular: niyetListesi() });
}

/**
 * POST /api/v1/chat/soru
 *
 * ⚠️⚠️ POST, GET DEĞİL. Yan etkisi yok ama soru metni bir sorgu dizesinde
 *    taşınmamalı: adres çubuğuna, sunucu erişim kayıtlarına ve tarayıcı
 *    geçmişine düşer. Ayrıca tek soru altıdan fazla veritabanı okuması
 *    tetikliyor; ön-getirmeye açık bir GET olmaması iyi.
 */
export async function soruHandler(req, res) {
  const workspaceId = kapsam(req);
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const soru = typeof g.soru === 'string' ? g.soru : '';
  /* ⚠️ Site kimliği YALNIZ bir ipucu: hangi siteye bakıldığını panel biliyor.
     Yetki kararı bundan çıkmıyor; servis sitenin bu hesaba ait olduğunu ayrıca
     doğruluyor ve ait değilse veri DÖNMÜYOR. */
  const tenantId = typeof g.tenantId === 'string' && g.tenantId.trim()
    ? g.tenantId.trim().slice(0, 80)
    : null;

  const cevap = await sohbetCevabi({ soru, workspaceId, tenantId });
  return res.status(200).json({ error: false, ...cevap });
}

export default { soruHandler, konularHandler };
