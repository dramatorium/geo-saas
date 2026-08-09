/**
 * İNDİRİMLİ DÖNEM BİTİNCE ABONELİĞİ LİSTE PLANINA TAŞIYAN İŞ.
 *
 * ⚠️⚠️ NEDEN VAR — BU İŞ ÇALIŞMAZSA GELİR SESSİZCE KESİLİR. Landing "ilk 3 ay
 *    %10 indirim" satıyor. iyzico abonelik planı sabit tutarlı olduğu için
 *    kurgu iki planlı: GİRİŞ planı indirimli tutarla ve `recurrenceCount: 3`
 *    ile açılıyor, yani ÜÇ ÖDEMEDEN SONRA KENDİLİĞİNDEN BİTİYOR (status
 *    EXPIRED, karttan bir daha çekim yok). Bu iş, üçüncü ödemeden sonra
 *    aboneliği liste planına taşıyor. Devre dışı bırakırsan her müşteri
 *    üçüncü ayın sonunda ödemeyi keser ve panelde hiçbir şey "hatalı"
 *    görünmez — abonelik "süresi doldu" der, geçer.
 *
 * ⚠️⚠️ `upgradePeriod: 'NEXT_PERIOD'` VE ÜÇÜNCÜ ÖDEMEDEN SONRA. Daha erken
 *    tetiklersen ilan ettiğimiz "ilk 3 ay" sözünü bozarsın: üçüncü çekim
 *    liste fiyatından olur. Eşiği düşürme.
 *
 * ⚠️ `resetRecurrenceCount: true` istemcide sabit — gerekçesi orada yazılı
 *    (yoksa abonelik liste planında da 3 ayda ölür).
 *
 * ⚠️ ZAMANLAYICI DEĞİL, EMNİYET AĞI OLARAK DA ÇALIŞIR: webhook kaçarsa bu
 *    günlük tarama yakalar. Bu yüzden idempotent — zaten liste planında olan
 *    aboneliğe dokunmuyor.
 */

import cron from 'node-cron';
import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { BILLING_PACKAGES } from '../../config/plans.js';
import {
  retrieveIyzicoSubscriptionDetail,
  upgradeIyzicoSubscription,
} from './iyzicoClient.js';
import { listePlanReference } from './paymentService.js';

const KILIT = 'abonelik-yukseltme';
const KILIT_TTL_MS = 10 * 60 * 1000;
/* Her gün 03:15 — yoğun saat dışı. iyzico çekimleri gün içinde döndüğü için
   bir sonraki sabah taramak üçüncü ödemeyi görmeye yetiyor. */
const CRON = process.env.ABONELIK_YUKSELTME_CRON || '15 3 * * *';
const TZ = process.env.TZ || 'Europe/Istanbul';

/** iyzico abonelik detayından BAŞARILI ödeme sayısını çıkarır. */
export function basariliOdemeSayisi(detay) {
  /* ⚠️ Alan adı iyzico sürümüne göre `orders` ya da `subscriptionOrders`
     gelebiliyor; ikisini de karşıla. Bilinmeyen biçimde 0 dön — 0 dönmek
     yükseltmeyi ERTELER (güvenli taraf), yanlışlıkla erken yükseltmez. */
  const kayitlar = detay?.data?.orders || detay?.data?.subscriptionOrders || [];
  if (!Array.isArray(kayitlar)) return 0;
  return kayitlar.filter((o) => String(o?.orderStatus || o?.status || '').toUpperCase() === 'SUCCESS')
    .length;
}

/** Abonelik hangi pakete ait — giriş planı referansından bulur. */
function paketiBul(abonelik) {
  return (
    Object.values(BILLING_PACKAGES).find((p) => p.id === abonelik.packageId) || null
  );
}

/**
 * Tek bir aboneliği değerlendirir ve gerekiyorsa yükseltir.
 * @returns {Promise<{durum: string, sebep?: string}>}
 */
export async function aboneligiDegerlendir(abonelik, bagimliliklar = {}) {
  const detayGetir = bagimliliklar.retrieveIyzicoSubscriptionDetail || retrieveIyzicoSubscriptionDetail;
  const yukselt = bagimliliklar.upgradeIyzicoSubscription || upgradeIyzicoSubscription;
  const listeRef = bagimliliklar.listePlanReference || listePlanReference;

  const paket = paketiBul(abonelik);
  if (!paket) return { durum: 'atlandi', sebep: `bilinmeyen paket: ${abonelik.packageId}` };

  const hedef = listeRef(paket);
  if (!hedef) return { durum: 'atlandi', sebep: `liste planı referansı tanımsız: ${paket.id}` };

  /* Zaten liste planındaysa dokunma — idempotenslik buradan geliyor. */
  if (abonelik.pricingPlanReferenceCode === hedef) return { durum: 'zaten-liste' };

  const detay = await detayGetir({ subscriptionReferenceCode: abonelik.subscriptionReferenceCode });
  const odeme = basariliOdemeSayisi(detay);
  if (odeme < paket.indirimAySayisi) {
    return { durum: 'erken', sebep: `${odeme}/${paket.indirimAySayisi} ödeme` };
  }

  await yukselt({
    subscriptionReferenceCode: abonelik.subscriptionReferenceCode,
    newPricingPlanReferenceCode: hedef,
  });

  await prisma.billingSubscription.update({
    where: { id: abonelik.id },
    data: { pricingPlanReferenceCode: hedef },
  });

  logger.info('[abonelik] liste planına yükseltildi', {
    workspaceId: abonelik.workspaceId,
    paket: paket.id,
    odeme,
  });
  return { durum: 'yukseltildi' };
}

/** Tüm uygun abonelikleri tarar. Fırlatmaz; sonucu döner. */
export async function yukseltmeTuruCalistir() {
  const adaylar = await prisma.billingSubscription.findMany({
    where: { provider: 'iyzico', status: 'ACTIVE' },
  });

  const sonuc = { taranan: adaylar.length, yukseltildi: 0, erken: 0, atlandi: 0, hata: 0 };
  for (const abonelik of adaylar) {
    try {
      const { durum, sebep } = await aboneligiDegerlendir(abonelik);
      if (durum === 'yukseltildi') sonuc.yukseltildi += 1;
      else if (durum === 'erken') sonuc.erken += 1;
      else if (durum === 'atlandi') {
        sonuc.atlandi += 1;
        /* ⚠️ Bu bir yapılandırma hatası: para akışını durdurur, sessiz kalmasın. */
        logger.warn('[abonelik] yükseltme atlandı', { id: abonelik.id, sebep });
      }
    } catch (err) {
      sonuc.hata += 1;
      logger.error('[abonelik] yükseltme hatası', {
        id: abonelik.id,
        error: err.message,
      });
    }
  }

  logger.info('[abonelik] yükseltme turu bitti', sonuc);
  return sonuc;
}

/**
 * ⚠️⚠️ `withLock` MODÜL TEPESİNDE İÇE AKTARILMIYOR, BURADA DİNAMİK — DENENDİ
 *    VE TESTLERİ KİLİTLEDİ. `services/queue/distributedLock.js` yüklendiği
 *    anda Redis bağlantısı açıyor; test dosyası bu modülü import edince
 *    süreç hiç çıkmıyor ve tek bir test bile koşmuyordu (çıktı bile
 *    üretmiyordu, teşhisi zor). Saf mantık (`aboneligiDegerlendir`,
 *    `basariliOdemeSayisi`) bağlantısız kalsın diye kilit yalnız
 *    zamanlayıcı gerçekten kurulurken yükleniyor.
 */
export function startAbonelikYukseltme() {
  if (!cron.validate(CRON)) {
    logger.error('[abonelik] geçersiz cron, zamanlayıcı başlatılmadı', { CRON });
    return null;
  }
  const task = cron.schedule(
    CRON,
    () => {
      import('../queue/distributedLock.js')
        .then(({ withLock }) => withLock(KILIT, { ttlMs: KILIT_TTL_MS }, yukseltmeTuruCalistir))
        .then(({ acquired }) => {
          if (!acquired) logger.info('[abonelik] tur başka bir worker\'da yürütülüyor');
        })
        .catch((err) => logger.error('[abonelik] cron hata', { error: err.message }));
    },
    { timezone: TZ },
  );
  logger.info(`[abonelik] yükseltme zamanlayıcısı kuruldu (cron="${CRON}" tz=${TZ})`);
  return task;
}

export default { startAbonelikYukseltme, yukseltmeTuruCalistir, aboneligiDegerlendir };
