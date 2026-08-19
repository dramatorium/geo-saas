/**
 * Nöbetin OTONOM giriş noktaları: kapıyı taşıyan ince sarmalayıcılar.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA (08-14, AI ölçümü turu). Buradaki iki üretenin de İKİ
 *    çağıranı var ve ikisi AYNI kuralı istemiyor:
 *      `runTenantBoostVerification` → haftalık nöbet (kapılı) ·
 *          `POST /api/tenants/:id/boost-runs/:runId/verify` (rota kapısı:
 *          `requirePlanFeature('aiVisibility')`, panelden elle tetiklenir)
 *      `sendPilotWeeklyEmail`       → haftalık nöbet (kapılı) ·
 *          `POST /api/v1/insights/:id/pilot/email` (ADMIN; operatörün bilerek
 *          yaptığı gönderim, plan onu KAPATMAMALI)
 *    Kapı normalde ÜRETENİN içinde olur (deponun kuralı). Burada olmamasının
 *    ölçülebilir sebebi: `services/boost/boostVerifier.js` ve
 *    `services/growth/pilotEmail.js` bu turda BAŞKA BİR AJANIN düzenlediği
 *    dosyalar; oraya yazmak birleştirmede çakışma üretirdi. Kaçağı statik
 *    nöbetçi kolluyor (`test/seo-paketi-olcum.test.js`): `services/scheduler/`
 *    altında BU DOSYA DIŞINDA ham `runTenantBoostVerification(` ya da
 *    `sendPilotWeeklyEmail(` çağrısı bulursa kırmızı verir.
 *
 * ⚠️⚠️ ÖRNEK GÖSTERDİĞİMİZ DESEN 08-19'DA DEĞİŞTİ. Yukarıdaki paragraf eskiden
 *    `services/seo/serpRank.js`i "aynı desen" diye gösteriyordu (`otonomSerpRankTakibi`
 *    kapılı, çekirdek fonksiyon rota kapılı). O dosyada kapı artık ÜRETENİN
 *    İÇİNDE (`serpUretimKapisi`) ve ADMIN muafiyeti çağıranın bildirdiği `aktor`
 *    ile korunuyor; sarmalayıcı yalnız rezervasyonsuz ön kontrole indi.
 *    BURADAKİ İKİ SARMALAYICI HÂLÂ ESKİ ŞEKİLDE, sebebi teknik değil DOSYA
 *    SAHİPLİĞİ (yukarıda yazılı). Bu dosyalara dokunulabildiği ilk turda kapı
 *    üretene taşınmalı; o zamana kadar tek koruma statik nöbetçidir ve statik
 *    nöbetçi yalnız `services/scheduler/` altına bakar, yani BAŞKA bir dizinden
 *    gelen yeni bir otonom çağıran hâlâ kapıyı atlayabilir. Bilinen açık.
 *
 * NE KAPANIYOR ("SEO Danışmanlığı" paketinde, ölçülen davranış):
 *   1) Boost doğrulaması: kurulumda üretilen tek Boost (`source:'ONBOARDING'`,
 *      kotadan muaf) GENERATED kalıyor ve doğrulama HER HAFTA canlı siteyi çekip
 *      "Dağıtılamadı · Injector canlıda görünmüyor, eklenti kurulu/etkin mi?"
 *      yazıyordu. Müşterinin hiç satın almadığı bir eklenti için kırmızı arıza
 *      satırı; sağlayıcı parası değil ama YANLIŞ ÜRÜN SİNYALİ.
 *   2) Pilot e-postası: `PILOT_EMAILS_ENABLED` VARSAYILAN 'true' (config/env.js),
 *      yani bu paketteki müşteriye her hafta "AI görünürlüğünüz / önce-sonra"
 *      şablonlu, ölçümü olmayan bir e-posta gidiyordu.
 */

import prisma from '../db/prisma.js';
import { runTenantBoostVerification } from '../boost/boostVerifier.js';
import { sendPilotWeeklyEmail } from '../growth/pilotEmail.js';
import { NOBET_ADIMLARI, adimAtlamaRaporu, otonomAdimKapisi } from './nobetKapisi.js';
import logger from '../logger.js';

/** Kapıyı çalıştırır; kapalıysa atlama raporu, açıksa `calistir()` sonucu. */
async function kapiliCalistir(tenantId, { adim, calistir, kapiFn, db, etiket }) {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  // Tenant yoksa yapılacak iş de yok; nöbet özetine "plan durdu" YAZILMAZ.
  if (!tenant) return { skipped: true, reason: 'no_tenant' };

  const kapi = await kapiFn(tenant, { adim });
  if (!kapi.izinli) {
    logger.info(`[${etiket}] otonom adım atlandı (plan/paket)`, {
      tenantId, sebep: kapi.sebep, eksikLimit: kapi.eksikLimit || null, packageId: kapi.packageId || null,
    });
    // Hem eski sözleşme (`skipped/reason`) hem nöbet özeti şekli tek nesnede.
    return { skipped: true, reason: 'plan', ...adimAtlamaRaporu(kapi) };
  }
  return calistir(tenantId);
}

/**
 * Boost "öncesi ve sonrası" doğrulamasının otonom girişi.
 * @param {string} tenantId
 * @param {{kapiFn?:Function, dogrulaFn?:Function, db?:object}} [opts] test seam'leri;
 *        VARSAYILANLAR gerçek kapı + gerçek doğrulayıcı.
 */
export async function otonomBoostDogrulama(tenantId, {
  kapiFn = otonomAdimKapisi,
  dogrulaFn = runTenantBoostVerification,
  db = prisma,
} = {}) {
  return kapiliCalistir(tenantId, {
    adim: NOBET_ADIMLARI.BOOST_DOGRULAMA,
    calistir: dogrulaFn,
    kapiFn,
    db,
    etiket: 'boost-verify',
  });
}

/**
 * Haftalık pilot ("önce/sonra + hedefler + koçluk") e-postasının otonom girişi.
 * ⚠️ Env bayrağı (`PILOT_EMAILS_ENABLED`) üretenin İÇİNDE kalıyor; buradaki kapı
 *    yalnız plan/paket kararı. İkisi ayrı sorular.
 */
export async function otonomPilotEpostasi(tenantId, {
  kapiFn = otonomAdimKapisi,
  gonderFn = sendPilotWeeklyEmail,
  db = prisma,
} = {}) {
  return kapiliCalistir(tenantId, {
    adim: NOBET_ADIMLARI.PILOT_EPOSTA,
    calistir: gonderFn,
    kapiFn,
    db,
    etiket: 'pilot',
  });
}

export default { otonomBoostDogrulama, otonomPilotEpostasi };
