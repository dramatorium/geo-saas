/**
 * Boost/varlık ÜRETİMİNİN plan + kota kapısı.
 *
 * ⚠️⚠️ NEDEN VAR (08-14 üçüncü tur): `assetGenerationProcessor.js` içinde tek bir
 *    plan/kota referansı yoktu. Haftalık nöbet bu yolu iki kapıdan tetikliyor
 *    (`monitorTenantContent` → içerik değişti → Boost, `detectAndAct` →
 *    `strategicReboost` → AUTO_REBOOST) ve ikisi de plana da kotaya da bakmıyordu.
 *    Yani taslak üretiminde kapatılan sınıf ("ömür boyu 1 tarama hakkı olan FREE
 *    hesap sınırsız LLM üretimi tetikleyebiliyor") Boost yolunda AÇIKTI.
 *
 * ÖLÇÜM (enstrümante koşum; sahte LLM + sahte site, sayaçlar gerçek koddan):
 *    asset-gen işi (variation YOK) : 1 LLM `generate` + 9 HTTP çekim
 *    asset-gen işi (variation VAR) : 2 LLM çağrısı + 9 HTTP çekim
 *    içerik değişti yolu (nöbet)   : + 1 LLM (`refreshTenantFaqs`) + 9 çekim
 *    trend re-boost yolu           : + 1 LLM (`aiStrategist.decideStrategy`)
 *
 * TASARIM: kapı ÜRETENİN İÇİNDE (`generateTenantAssets`), çağıranda değil, ki
 * yeni bir çağıran (yeni cron, elle kuyruğa basma, DLQ tekrarı) atlayamasın.
 * Çağıranlarda yalnız REZERVASYONSUZ ön kontrol (`boostPlanKapisi`) var; amacı
 * "nasılsa reddedilecek" bir Boost için stratejist/SSS LLM parasını baştan
 * yakmamak. Rezervasyonun tek sahibi üretendir (çift rezervasyon/çift bırakma
 * çıkmasın diye ön kontrol asla rezerve etmez).
 *
 * ⚠️ `ONBOARDING` kaynaklı koşu KOTASIZ: o üretim site slotuyla (ONBOARDING
 *    kovası) zaten ölçülüyor ve yeni kullanıcı ilk günden JSON-LD + llms.txt'siz
 *    kalmamalı. `source` kullanıcıdan gelmiyor (yalnız iç çağıranlar geçiyor),
 *    yani bu muafiyet dışarıdan taklit edilemez.
 * ⚠️ Workspace'siz tenant = operatör/pilot (ADMIN-onboard). `usageGuard`ın ADMIN
 *    bypass'ının aynısı: kapı yok, rezervasyon yok. Pilotun autopilot'u kapanmaz.
 */

import prisma from '../db/prisma.js';
import { getWorkspacePlanAccess } from '../billing/planLimits.js';
import {
  USAGE_OPERATIONS,
  consumeUsageReservation,
  releaseUsageReservation,
  reserveUsage,
} from '../billing/usageService.js';
import logger from '../logger.js';
import { krediFiyati } from '../../config/krediler.js';

/* Kotadan muaf Boost kaynakları. Genişletirken dikkat: buraya eklenen her kaynak
   "bu üretim başka bir kovada ölçülüyor" demek zorunda, yoksa delik açarsın. */
export const KOTASIZ_BOOST_KAYNAKLARI = Object.freeze(['ONBOARDING']);

export function kotasizBoostKaynagi(source) {
  return KOTASIZ_BOOST_KAYNAKLARI.includes(String(source || '').trim().toUpperCase());
}

/**
 * Tenant'ın Boost üretimi için plan durumu (REZERVASYON YAPMAZ).
 * @param {string} tenantId
 * @param {{source?: string|null, db?: object}} [opts]
 * @returns {Promise<{izinli: boolean, sebep: string|null, muaf: boolean, workspaceId: string|null}>}
 */
export async function boostPlanKapisi(tenantId, { source = null, db = prisma } = {}) {
  const kapali = (sebep) => ({ izinli: false, sebep, muaf: false, workspaceId: null });
  if (!tenantId) return kapali('tenantId gerekli');
  if (kotasizBoostKaynagi(source)) {
    return { izinli: true, sebep: null, muaf: true, workspaceId: null };
  }

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return kapali('tenant bulunamadı');
  // Pilot/ADMIN tenant: workspace yok → plan da kota da yok.
  if (!tenant.workspaceId) return { izinli: true, sebep: null, muaf: true, workspaceId: null };

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) return kapali('workspace bulunamadı');
  if (!(Number(access.limits.boostRuns) > 0)) {
    return kapali('plan Boost üretimini kapsamıyor');
  }
  return { izinli: true, sebep: null, muaf: false, workspaceId: tenant.workspaceId };
}

/**
 * Plan kapısı + kota rezervasyonu. Üreten fonksiyon bunu çağırır.
 * @returns {Promise<{izinli: boolean, sebep: string|null, rezervasyon: object|null}>}
 */
export async function boostUretimKapisi(tenantId, { source = null, reason = null, db = prisma } = {}) {
  const plan = await boostPlanKapisi(tenantId, { source, db });
  if (!plan.izinli) return { izinli: false, sebep: plan.sebep, rezervasyon: null };
  if (plan.muaf) return { izinli: true, sebep: null, rezervasyon: null };

  const rezervasyon = await reserveUsage({
    workspaceId: plan.workspaceId,
    tenantId,
    operation: USAGE_OPERATIONS.BOOST_RUN,
    // Gerekçe ön eki kaynağı taşıyor: kullanım kaydından harcamanın içerik
    // değişikliğinden mi trend re-boost'undan mı geldiği okunabilsin.
    reason: reason || `boost:${String(source || 'ASSET_GENERATION').toUpperCase()}:${tenantId}`,
  });
  /* ⚠️ CÜMLE 2026-10-02'DE DEĞİŞTİ: "aylık Boost üretim kotası dolu" idi ve
     artık yanlış olurdu (aylık kova yok, kredi var). Sayı cümleye yazılıyor
     çünkü müşterinin ilk sorusu "ne kadar lazımdı". */
  if (!rezervasyon) {
    return { izinli: false, sebep: `kredi yetmiyor (bu çalışma ${krediFiyati('BOOST_RUN')} kredi)`, rezervasyon: null };
  }
  return { izinli: true, sebep: null, rezervasyon };
}

/**
 * Başarılı üretimden SONRA tüketir. Tüketim patlarsa rezervasyon RESERVED kalır
 * ve 6 saatlik süpürme bırakır (kullanıcı lehine; `middleware/usageSettle.js` ve
 * `contentDrafts` autopilot'u ile aynı yön). Bu fonksiyon ASLA fırlatmaz:
 * kuyruk işi `attempts:5` ile tekrar deneniyor ve tüketim hatasından ötürü
 * yeniden çalışmak LLM parasını ikinci kez yakardı.
  *
 * ⚠️⚠️ YUKARIDAKİ "6 SAATLİK SÜPÜRME BIRAKIR" CÜMLESİ ARTIK YANLIŞ (08-17'de
 *    ölçüldü). Bugünkü davranış: `consumeUsageReservation` hata yolunda
 *    `consumeFailedAt` damgası atıyor → `sweepStaleReservations` toplu bırakma
 *    sorgusundan damgalı satırları ÇIKARIYOR (`consumeFailedAt: null` koşulu) →
 *    `settlePendingConsumptions` onları RELEASED değil CONSUMED yazıyor.
 *    Yani sonuç "kullanıcı lehine bırakma" DEĞİL, "geç faturalama".
 *    Bu yorum bir sonraki kişiye kotanın kullanıcı lehine sızdığını söylüyordu;
 *    o varsayımla yeni bir dal yazan kişi ya çift ücret ya bedava üretim
 *    çıkarırdı. `usageService.js`in dosya başlığı doğru, çağıranların yorumları
 *    bir tur geride kalmıştı.
 */
export async function boostKotasiniTuket(rezervasyon, tenantId) {
  if (!rezervasyon?.id) return { ok: true, skipped: true };
  try {
    return await consumeUsageReservation(rezervasyon.id, { tenantId });
  } catch (err) {
    logger.warn('[boost-kota] rezervasyon tüketilemedi (süpürmeye kalıyor)', {
      tenantId, reservationId: rezervasyon.id, error: err.message,
    });
    return { ok: false, error: err.message };
  }
}

/** Üretim patlarsa kotayı geri verir. ASLA fırlatmaz (asıl hata yukarı gitsin). */
export async function boostKotasiniBirak(rezervasyon, sebep) {
  if (!rezervasyon?.id) return { ok: true, skipped: true };
  try {
    return await releaseUsageReservation(rezervasyon.id, sebep);
  } catch (err) {
    logger.warn('[boost-kota] rezervasyon bırakılamadı', {
      reservationId: rezervasyon.id, error: err.message,
    });
    return { ok: false, error: err.message };
  }
}

export default {
  KOTASIZ_BOOST_KAYNAKLARI,
  kotasizBoostKaynagi,
  boostPlanKapisi,
  boostUretimKapisi,
  boostKotasiniTuket,
  boostKotasiniBirak,
};
