/**
 * EK KREDİ SATIŞI — paket yükseltmeden kredi almanın yolu.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA VE AYRI AKIŞ. Ek kredi paketi bir PLAN SATMIYOR: tek
 *    çekim yolunun (`createOneTimeCheckout`) her kapısı plan kademesi, paket
 *    çakışması ve `planPaidUntil` üzerine kurulu. Kredi satışını oraya
 *    sıkıştırmak iki şeyi birden bozardı:
 *      · kredi alan müşteriye plan verilir ya da `planPackageId` üzerine
 *        yazılırdı (paket çakışma kapısı tam bunu engellemek için var);
 *      · aktif aboneliği olan tek çekim yapamıyor, oysa kredisi biten müşteri
 *        TAM OLARAK abone olan müşteri. Kapı burada olmamalı.
 *
 * ⚠️⚠️ BU AKIŞ PLANA HİÇ DOKUNMUYOR. `planGranted` yazılmıyor, `planPaidUntil`
 *    ilerletilmiyor, `planPackageId` değişmiyor. Tek yaptığı şey bakiyeye kredi
 *    eklemek. Bir gün kredi paketine yetki bağlamak istersen bunu bilerek yap;
 *    kazayla olmasın diye `KREDI_PAKETLERI` satırlarında `plan` alanı YOK.
 *
 * ⚠️ İDEMPOTENT: callback iki kez gelirse kredi iki kez yüklenmemeli. Kapı
 *    `Payment.status` (PAID satıra ikinci kez dokunulmuyor) ve ayrıca defterde
 *    `paymentId` izi var.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getKrediPaketi, formatTRY } from '../../config/plans.js';
import { krediYukle } from '../billing/krediCuzdani.js';
import { normalizeBillingProfile } from './billingProfile.js';

/**
 * Ödeme kaydı PAID'e geçtiğinde kredinin cüzdana yazılması.
 *
 * ⚠️⚠️ YARIŞ KAPISI `updateMany` İLE: iki paralel callback'in ikisi de kredi
 *    yazamasın. Tek çekim yolunda ölçülmüş hatanın (her koşu bir ay daha
 *    ekliyor) kredi ikizi.
 *
 * @returns {Promise<{yuklendi:boolean, kredi?:number, bakiye?:number}>}
 */
export async function krediOdemesiniIsle(payment, { db = prisma } = {}) {
  const paket = getKrediPaketi(payment.packageId);
  if (!paket) return { yuklendi: false };

  const varOlan = await db.krediHareketi.findFirst({
    where: { workspaceId: payment.workspaceId, paymentId: payment.id, tur: 'SATIN_ALMA' },
    select: { id: true },
  });
  if (varOlan) return { yuklendi: false, tekrar: true };

  const sonuc = await krediYukle({
    workspaceId: payment.workspaceId,
    miktar: paket.kredi,
    tur: 'SATIN_ALMA',
    aciklama: `${paket.name} satın alındı`,
    paymentId: payment.id,
    db,
  });
  if (!sonuc) return { yuklendi: false };
  logger.info('[kredi] ek kredi satın alındı', {
    workspaceId: payment.workspaceId, paketId: paket.id, kredi: paket.kredi, bakiye: sonuc.bakiye,
  });
  return { yuklendi: true, kredi: paket.kredi, bakiye: sonuc.bakiye };
}

/**
 * Ek kredi ödeme kaydını açar. Sağlayıcı çağrısı ÇAĞIRANA bırakılıyor
 * (`initializeIyzicoOneTimeCheckout`), çünkü o istemci bu modüle bağlı değil
 * ve test edilebilirlik için enjekte ediliyor.
 */
export async function krediCheckoutKaydiAc({
  paymentId, workspaceId, paket, providerRef, billingProfile, raw, db = prisma,
}) {
  return db.payment.create({
    data: {
      id: paymentId,
      workspaceId,
      provider: 'iyzico',
      providerRef,
      packageId: paket.id,
      billingType: 'ONE_TIME',
      amount: formatTRY(paket.priceTRY),
      currency: 'TRY',
      billingSnapshot: normalizeBillingProfile(billingProfile),
      status: 'PENDING',
      /* ⚠️ `planGranted` BİLEREK YAZILMIYOR (null kalıyor): bu satır bir plan
         satışı değil. Ciro raporları ve plan sağlama yolu bu alana bakıyor. */
      rawPayload: raw,
    },
  });
}

/** Satın alınabilir kredi paketini çözer; yoksa 400. */
export function krediPaketiCoz(packageId) {
  const paket = getKrediPaketi(packageId);
  if (!paket) throw new AppError('Geçersiz kredi paketi.', 400);
  return paket;
}

export default { krediOdemesiniIsle, krediCheckoutKaydiAc, krediPaketiCoz };
