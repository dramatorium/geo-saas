/**
 * Tek çekim planının SÜRE BİTİRİCİSİ.
 *
 * ⚠️⚠️ BU DOSYA OLMADAN TEK ÇEKİM "BİR KEZ ÖDE, SONSUZA KULLAN" DEMEK.
 *    Abonelikte planın ne zaman biteceğini iyzico webhook'u söylüyor
 *    (`processIyzicoSubscriptionWebhook` → status). Tek çekimde BİZE KİMSE
 *    HABER VERMİYOR: ödeme bir kez alınıyor, sağlayıcı bir daha aramıyor.
 *    Süreyi kendimiz takip edip erişimi kendimiz kapatmak zorundayız.
 *
 * ⚠️⚠️ YALNIZ `ONE_TIME` SATIRLARA DOKUNUYOR. Aboneliği olan ya da operatörün
 *    elle plan verdiği workspace'e ASLA dokunmuyor:
 *      · Abonelikte durum webhook'tan geliyor; buradan FREE'ye çekmek, ödemesi
 *        devam eden müşterinin erişimini keserdi.
 *      · Elle atanmış plan (pilot, operatör kararı) süre taşımıyor; `planSource`
 *        varsayılanı `MANUAL` ve eski tüm kayıtlar da öyle, yani bu iş
 *        yayına çıktığı gün hiçbir mevcut müşteriyi etkilemiyor.
 *
 * ⚠️ YETKİYİ GENİŞLETMİYOR, YALNIZ DARALTIYOR. Tek yönlü: plan FREE'ye çekilir,
 *    asla yükseltilmez. Deponun 08-14'te kapattığı delik (paket övergüsünün
 *    yetki AÇMASI) bu yüzden geri açılmıyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/**
 * Süresi dolmuş sayılması için gereken gecikme payı.
 *
 * ⚠️ SIFIR DEĞİL: saat farkı, gecikmiş webhook ya da ödeme anındaki birkaç
 *    saniyelik kayma yüzünden müşteriyi ödediği günün sonunda kapı dışında
 *    bırakmayalım. Bir gün, tahsilat riski yaratmayacak kadar kısa.
 */
export const GECIKME_PAYI_MS = 24 * 60 * 60 * 1000;

/** Tek turda düşürülecek workspace sayısı (uzun kilit tutmamak için). */
export const TUR_BASINA = 200;

/**
 * Süresi dolmuş tek çekim planlarını FREE'ye çeker.
 *
 * ⚠️ `planPaidUntil` TEMİZLENMİYOR: hangi tarihe kadar ödendiği kayıt olarak
 *    kalıyor. Silseydik "bu müşteri ne zamana kadar ödemişti" sorusu
 *    cevapsız kalır ve yeniden ödeme akışında ne kadar süre ekleyeceğimizi
 *    bilemezdik.
 * ⚠️ `planSource` da `ONE_TIME` kalıyor: FREE'ye düşmüş olması ödemenin
 *    hiç yapılmadığı anlamına gelmiyor.
 *
 * İdempotent: ikinci tur aynı satırları görmez (`plan: { not: 'FREE' }`).
 *
 * @returns {{dusurulen:number}}
 */
export async function suresiDolanPlanlariDusur({ db = prisma, simdi = null, turBasina = TUR_BASINA } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const esik = new Date(an.getTime() - GECIKME_PAYI_MS);

  const adaylar = await db.workspace.findMany({
    where: {
      planSource: 'ONE_TIME',
      plan: { not: 'FREE' },
      planPaidUntil: { lt: esik },
    },
    select: { id: true, plan: true, planPaidUntil: true },
    take: turBasina,
  });

  let dusurulen = 0;
  for (const ws of adaylar) {
    await db.workspace.update({ where: { id: ws.id }, data: { plan: 'FREE' } });
    dusurulen += 1;
    /* ⚠️ HER DÜŞÜRME AYRI LOGLANIYOR. Bu, müşterinin erişimini kapatan bir
       işlem; toplu sayı yeterli değil, "hangi workspace ne zaman kapandı"
       sorusu destek tarafında sorulacak. */
    logger.info('[plan-expiry] tek çekim süresi doldu, plan FREE', {
      workspaceId: ws.id, oncekiPlan: ws.plan, planPaidUntil: ws.planPaidUntil,
    });
  }

  return { dusurulen };
}

/**
 * Tek çekim ödemesinin süresini uzatır ve planı verir.
 *
 * ⚠️⚠️ UZATMA, ÜZERİNE YAZMA DEĞİL. Süresi HENÜZ DOLMAMIŞ bir müşteri tekrar
 *    öderse kalan süresi kaybolmamalı: yeni süre mevcut bitişin ÜSTÜNE
 *    ekleniyor. Üzerine yazsaydık erken yenileyen müşteri para kaybederdi.
 * ⚠️ Süresi geçmişse bugünden başlıyor (geçmiş tarihe eklemek, ödediği ayın
 *    bir kısmını yemiş olurdu).
 *
 * @param {string} workspaceId
 * @param {{plan:string, ayAdedi:number}} paket
 * @returns {{planPaidUntil:Date, plan:string}}
 */
export async function tekCekimSuresiniUzat(workspaceId, { plan, ayAdedi }, { db = prisma, simdi = null } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const ws = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, planPaidUntil: true, planSource: true },
  });
  if (!ws) throw new Error(`plan-expiry: workspace bulunamadı (${workspaceId})`);

  const mevcut = ws.planPaidUntil instanceof Date ? ws.planPaidUntil : null;
  const baslangic = mevcut && mevcut.getTime() > an.getTime() ? mevcut : an;

  const yeni = new Date(baslangic.getTime());
  yeni.setMonth(yeni.getMonth() + Number(ayAdedi || 0));

  await db.workspace.update({
    where: { id: workspaceId },
    data: { plan, planPaidUntil: yeni, planSource: 'ONE_TIME' },
  });

  logger.info('[plan-expiry] tek çekim süresi uzatıldı', {
    workspaceId, plan, ayAdedi, planPaidUntil: yeni,
  });
  return { planPaidUntil: yeni, plan };
}

export default { suresiDolanPlanlariDusur, tekCekimSuresiniUzat, GECIKME_PAYI_MS };
