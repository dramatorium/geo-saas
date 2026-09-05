/**
 * UGC İSTEĞİ — taslak, onay, üretim tarifi.
 *
 * ⚠️⚠️ ÜCRETLİ ÇAĞRI YAPILMIYOR. Bugün yalnız `mock` sağlayıcı kayıtlı ve o da
 *    video üretmiyor, ÜRETİM TARİFİ üretiyor. Gerçek sağlayıcı seçilene kadar
 *    böyle kalacak (görev tanımının açık maddesi).
 *
 * ⚠️⚠️ ÜRETİMDEN ÖNCE MALİYET GÖSTERİLİYOR ama bugün o maliyet BİLİNMİYOR
 *    (`null`), 0 DEĞİL. "Bedava" demek, sağlayıcı seçilince gelecek faturayı
 *    gizlemek olurdu.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { saglayiciAl, gercekSaglayiciVarMi, ORANLAR, SURE } from './saglayici.js';

export const DURUMLAR = Object.freeze({
  TASLAK: 'TASLAK', ONAYLI: 'ONAYLI', URETILDI: 'URETILDI', IPTAL: 'IPTAL',
});

const GECISLER = Object.freeze({
  TASLAK: ['ONAYLI', 'IPTAL'],
  ONAYLI: ['URETILDI', 'IPTAL'],
  URETILDI: [],
  IPTAL: [],
});

/** İstek açar. */
export async function istekAc({ tenantId, istek, oran = '9:16', sureSn = 15, db = prisma } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  if (typeof istek !== 'string' || !istek.trim()) throw new AppError('Video isteği boş olamaz.', 400);
  if (!ORANLAR.includes(oran)) throw new AppError(`Desteklenen oranlar: ${ORANLAR.join(', ')}`, 400);
  if (!Number.isInteger(sureSn) || sureSn < SURE.enAz || sureSn > SURE.enFazla) {
    throw new AppError(`Süre ${SURE.enAz}-${SURE.enFazla} saniye arasında olmalı.`, 400);
  }
  return db.ugcIstegi.create({
    data: { tenantId, istek: istek.trim().slice(0, 4000), oran, sureSn, durum: DURUMLAR.TASLAK },
  });
}

/**
 * Üretimden ÖNCE gösterilecek özet.
 *
 * ⚠️ `gercekVideo: false` ve `maliyet: null` kullanıcıya AÇIKÇA söyleniyor.
 */
export function uretimOnizlemesi({ saglayiciAdi = 'mock' } = {}) {
  const s = saglayiciAl(saglayiciAdi);
  return {
    saglayici: s.ad,
    gercekVideo: s.gercekVideo,
    maliyetMikroUsd: s.maliyetTahmini(),
    not: s.gercekVideo
      ? null
      : 'Video sağlayıcısı henüz seçilmedi. Şimdilik yalnız üretim tarifi (senaryo, hook, sahneler) hazırlanıyor; dosya üretilmiyor.',
  };
}

/** Durum geçişi. Üretim yalnız ONAYLI istekte yapılabiliyor. */
export async function durumDegistir({ tenantId, istekId, yeniDurum, db = prisma } = {}) {
  const i = await db.ugcIstegi.findFirst({ where: { id: istekId, tenantId } });
  if (!i) throw new AppError('İstek bulunamadı.', 404);
  const izinli = GECISLER[i.durum] || [];
  if (!izinli.includes(yeniDurum)) {
    throw new AppError(`Bu geçiş yapılamaz: ${i.durum} -> ${yeniDurum}`, 409, { code: 'UGC_BAD_TRANSITION' });
  }
  const { count } = await db.ugcIstegi.updateMany({
    where: { id: istekId, tenantId, durum: i.durum }, data: { durum: yeniDurum },
  });
  if (!count) throw new AppError('İsteğin durumu bu arada değişmiş olabilir.', 409);
  return db.ugcIstegi.findFirst({ where: { id: istekId, tenantId } });
}

/**
 * Üretim tarifini hazırlar.
 *
 * ⚠️⚠️ YALNIZ ONAYLI İSTEKTE. Onaysız üretim, sağlayıcı bağlandığı gün
 *    onaysız PARA HARCAMASI demek olurdu; kapı bugünden yerinde.
 * ⚠️⚠️ SONUÇ `gercekVideo` ALANINI SAĞLAYICIDAN ALIYOR, sabit yazmıyor:
 *    gerçek sağlayıcı eklendiği gün kayıt kendiliğinden doğruyu söylesin.
 */
export async function uret({ tenantId, istekId, saglayiciAdi = 'mock', senaryoFn = null, db = prisma } = {}) {
  const i = await db.ugcIstegi.findFirst({ where: { id: istekId, tenantId } });
  if (!i) throw new AppError('İstek bulunamadı.', 404);
  if (i.durum !== DURUMLAR.ONAYLI) {
    throw new AppError('Yalnız onaylanmış bir istek üretilebilir.', 409, { code: 'UGC_NOT_APPROVED' });
  }

  const s = saglayiciAl(saglayiciAdi);
  const senaryo = senaryoFn ? await senaryoFn(i) : { ozet: i.istek, sahneler: [], hook: null };
  const cikti = await s.uret({ senaryo, oran: i.oran, sureSn: i.sureSn });

  await db.ugcIstegi.updateMany({
    where: { id: istekId, tenantId, durum: DURUMLAR.ONAYLI },
    data: {
      durum: DURUMLAR.URETILDI,
      saglayici: s.ad,
      gercekVideo: cikti.gercekVideo === true,
      tarif: cikti.tarif ?? senaryo,
      dosyaAdresi: cikti.dosya || null,
      maliyetMikroUsd: s.maliyetTahmini(),
    },
  });
  return db.ugcIstegi.findFirst({ where: { id: istekId, tenantId } });
}

/** Panel özeti. */
export async function istekOzeti({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const istekler = await db.ugcIstegi.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 100 });
  return {
    gercekSaglayiciVar: gercekSaglayiciVarMi(),
    not: gercekSaglayiciVarMi() ? null : uretimOnizlemesi().not,
    istekler: istekler.map((i) => ({
      id: i.id, durum: i.durum, oran: i.oran, sureSn: i.sureSn,
      gercekVideo: i.gercekVideo, dosyaAdresi: i.dosyaAdresi,
      maliyetMikroUsd: i.maliyetMikroUsd, olusturuldu: i.createdAt,
    })),
  };
}

export default { istekAc, durumDegistir, uret, istekOzeti, uretimOnizlemesi, DURUMLAR };
