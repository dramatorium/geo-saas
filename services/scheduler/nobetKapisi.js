/**
 * Haftalık nöbetin SAĞLAYICI PARASI HARCAYAN adımları için plan kapısı.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, dördüncü tur). Önceki turlar nöbetin iki yolunu kapattı
 *    (autopilot taslak üretimi, Boost üretimi) ama nöbetin TAMAMI taranmamıştı.
 *    Enstrümante koşum (gerçek `runWeeklyHeartbeat`, sahte sağlayıcı; sayaçlar
 *    `services/llm/generate.js` + `services/ssrfGuard.js` + `axios` yerine
 *    geçirilerek) FREE planlı bir workspace'te şunu ölçtü, tenant başına HAFTADA:
 *      1 × LLM `generate`  ← services/notifications/reportGenerator.js
 *      2 × SerpApi GET     ← services/seo/serpRank.js (izlenen sorgu başına 1,
 *                            tavan 8; yalnız SERP_RANK_WEEKLY='true' iken)
 *      5 × HTTP çekim      ← müşterinin KENDİ sitesi (sitemap + metin), para değil
 *      1 × POST            ← kendi Python servisimiz, para değil
 *    Yani "ömür boyu 1 tarama hakkı olan FREE hesap her hafta LLM üretimi
 *    tetikliyor" sınıfı iki adımda daha açıktı. SerpApi ayrıca ÜCRETLİ ve free
 *    katmanı ayda 100 arama; iki FREE tenant tek başına o kotayı yakabiliyordu.
 *
 * ⚠️ KAPI ARTIK ÜRETENİN İÇİNDE (08-14, bir sonraki tur; önceki tur onu geçici
 *    olarak çağıranda tutuyordu çünkü üretenler başka ajanın dosya sahipliğindeydi):
 *      - `services/notifications/reportGenerator.js` → `generateWeeklyReport`
 *        kapıyı KENDİ İÇİNDE koşturuyor (tek çağıranı nöbet).
 *      - `services/seo/serpRank.js` → `otonomSerpRankTakibi` (otonom giriş noktası).
 *        ⚠️ `trackTenantSerpRank` BİLEREK kapısız kaldı: ikinci çağıranı
 *        `controllers/insightsController.js` → `POST /serp-rank/track` ve o rota
 *        `checkRole(['ADMIN'])` arkasında; operatörün "şimdi ölç" düğmesini plan
 *        kapatmamalı (aynı ayrım `contentDrafts.js`te de var:
 *        `autoGenerateContentDrafts` kapılı, `generateTenantContentDrafts` rota
 *        kapılı). YENİ BİR OTOMATİK ÇAĞIRAN (cron/nöbet) yazan kişi
 *        `otonomSerpRankTakibi`yi çağırmak zorunda; `test/nobet-ucretli-adim-kapisi.test.js`
 *        içindeki statik nöbetçi `services/scheduler/` altında ham çağrıyı yakalar.
 *
 * ⚠️ NEDEN `scheduledScans` ANAHTARI: yeni bir plan bayrağı `config/plans.js`e
 *    yazmak gerekirdi, o dosya bu turlarda BAŞKA BİR AJANDA. `scheduledScans`
 *    zaten "otonom haftalık döngü senin planında var mı" sorusunun karşılığı
 *    (FREE false · PRO/AGENCY true) ve rapor da SERP takibi de o döngünün
 *    ürünü: FREE'de haftalık tarama olmadığı için raporun özetleyeceği yeni
 *    ölçüm de yok. Ayrı bir bayrak istenirse `PLAN_LIMITS`e eklenip burada tek
 *    satır değişir.
 */

import prisma from '../db/prisma.js';
import { getWorkspacePlanAccess } from '../billing/planLimits.js';
import { ATLAMA_KODLARI } from '../queue/jobSkip.js';

/** Kapıdan geçen adımlar (log/özet anahtarları olarak da kullanılıyor). */
export const NOBET_ADIMLARI = Object.freeze({
  HAFTALIK_RAPOR: 'HAFTALIK_RAPOR',
  SERP_RANK: 'SERP_RANK',
});

const ADIM_ETIKETLERI = Object.freeze({
  HAFTALIK_RAPOR: 'haftalık yönetici özeti (LLM)',
  SERP_RANK: 'haftalık SERP rank takibi (SerpApi, ücretli)',
});

/**
 * ⚠️⚠️ PİLOT MUAFİYETİ AÇIKÇA YAZILI VARSAYIMDIR, ÖLÇÜM DEĞİL.
 *    Kural: `workspaceId === null` olan tenant = operatörün (ADMIN) elle
 *    eklediği pilot/vitrin hesabı; plan da kota da uygulanmaz (`usageGuard`ın
 *    ADMIN bypass'ının aynısı). `boostQuota.boostPlanKapisi` ve
 *    `contentDrafts.autopilotKotaKapisi` de aynı varsayımı kullanıyor.
 * ⚠️ VARSAYIMIN KIRILDIĞI HÂL: pilot tenant bir workspace'e BAĞLIYSA ve o
 *    workspace FREE ise, haftalık Boost + autopilot taslakları + (bu modülle)
 *    rapor/SERP adımları SESSİZCE durur. Kod pilotu normal FREE kullanıcıdan
 *    AYIRT EDEMEZ (ayırt edecek bir bayrak icat etmedik, iki doğruluk kaynağı
 *    olurdu) ve canlı veriye bakamıyoruz; bu yüzden varsayımı doğrulamak yerine
 *    SESSİZLİĞİ kaldırdık: kapı `sessizDurus` işaretini döndürüyor, nöbet
 *    etkilenen tenant kimliklerini WARN seviyesinde toplu logluyor. Operatör o
 *    listede pilotunu görürse varsayım kırılmış demektir; kalıcı çözüm pilot
 *    workspace'ini ücretli kademeye çekmek ya da tenant'ı workspace'siz
 *    bırakmaktır.
 */
export function pilotMuafiyeti(tenant) {
  return !tenant?.workspaceId;
}

/**
 * Nöbetin bir adımı bu tenant için çalışabilir mi?
 * @param {{id: string, workspaceId?: string|null}} tenant
 * @param {{adim?: string, db?: object}} [opts]
 * @returns {Promise<{izinli: boolean, muaf: boolean, kod: string|null, sebep: string|null,
 *                    plan: string|null, adim: string, sessizDurus: boolean}>}
 */
export async function otonomAdimKapisi(tenant, { adim = NOBET_ADIMLARI.HAFTALIK_RAPOR, db = prisma } = {}) {
  const taban = { adim, muaf: false, kod: null, sebep: null, plan: null, sessizDurus: false };
  if (!tenant?.id) {
    return { ...taban, izinli: false, kod: ATLAMA_KODLARI.BILINMEYEN, sebep: 'tenant yok' };
  }
  if (pilotMuafiyeti(tenant)) {
    return { ...taban, izinli: true, muaf: true };
  }

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) {
    return { ...taban, izinli: false, kod: ATLAMA_KODLARI.PLAN, sebep: 'workspace bulunamadı' };
  }
  if (access.limits?.scheduledScans !== true) {
    return {
      ...taban,
      izinli: false,
      kod: ATLAMA_KODLARI.PLAN,
      plan: access.plan || null,
      sebep: `plan ${ADIM_ETIKETLERI[adim] || adim} adımını kapsamıyor`,
      /* Workspace VAR ama plan otonom döngüyü kapsamıyor: otomatik üretim bu
         tenant için duruyor. Pilot varsayımının kırıldığı hâl de tam olarak bu,
         o yüzden sessiz geçmiyoruz. */
      sessizDurus: true,
    };
  }
  return { ...taban, izinli: true, plan: access.plan || null };
}

/**
 * Kapalı kapıyı ÜRETENİN dönüş değerine çevirir (tek şekil).
 *
 * ⚠️ Kapı üretenin içine taşınınca nöbetin "bu tur neyi atladım" özeti kaynağını
 *    kaybediyordu; o özet sessiz duruşu görünür kılan tek şey. Bu yüzden üreten
 *    fonksiyonlar reddi FIRLATMIYOR, bu şekli DÖNDÜRÜYOR ve nöbet
 *    (`agentHeartbeat.nobetAdimiCalistir`) `atlandi` alanına bakıp topluyor.
 * @param {object} kapi `otonomAdimKapisi` sonucu
 */
export function adimAtlamaRaporu(kapi) {
  return {
    atlandi: true,
    adim: kapi?.adim || null,
    kod: kapi?.kod || null,
    sebep: kapi?.sebep || null,
    plan: kapi?.plan || null,
    sessizDurus: Boolean(kapi?.sessizDurus),
  };
}

export default { NOBET_ADIMLARI, otonomAdimKapisi, pilotMuafiyeti, adimAtlamaRaporu };
