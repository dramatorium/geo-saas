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
 *
 * ⚠️⚠️ YUKARIDAKİ SON MADDE 08-19'DA DEĞİŞTİ. O tarihe kadar burada
 *    "`trackTenantSerpRank` BİLEREK kapısız kaldı" yazıyordu; gerekçe ADMIN ucunun
 *    (`POST /serp-rank/track`, `checkRole(['ADMIN'])`) plan tarafından
 *    kapatılmaması gerektiğiydi. Doğruydu ama eksikti: çekirdek fonksiyon o hâliyle
 *    HİÇBİR tavan taşımıyordu, yani yeni bir çağıran ücretli SerpApi çağrısını
 *    sınırsız yapabilirdi. Bugünkü hâl (`serpRank.js` → `serpUretimKapisi`):
 *      PLAN kapısı  → yalnız `aktor: OTONOM` için (ADMIN muafiyeti KORUNDU),
 *      BÜTÇE kapısı → herkese (tenant başına aylık SerpApi arama tavanı).
 *    Bu modül (`otonomAdimKapisi`) PLAN kapısının kendisi olarak kullanılmaya
 *    devam ediyor; değişen şey NEREDEN çağrıldığı.
 *    YENİ BİR OTOMATİK ÇAĞIRAN yazan kişi `otonomSerpRankTakibi`yi çağırmalı ya da
 *    `aktor: SERP_AKTORLERI.OTONOM` geçmelidir; `test/kapi-uretende.test.js`
 *    içindeki statik nöbetçi izin listesi dışındaki ham çağrıyı yakalar.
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
  /* Boost "öncesi ve sonrası" doğrulaması (canlı site çekimi + etki ölçümü). */
  BOOST_DOGRULAMA: 'BOOST_DOGRULAMA',
  /* Haftalık pilot e-postası (önce/sonra + hedefler + koçluk). */
  PILOT_EPOSTA: 'PILOT_EPOSTA',
  /* Haftalık ATIF taraması (AI görünürlük ölçümü) ve onun SEO paketindeki
     karşılığı olan TEKNİK SEO taraması. İkisi de nöbetin kuyruğa alma dalında
     ayrışıyor (`olcumModu`), o yüzden ayrı adım adı taşımıyorlar. */
});

const ADIM_ETIKETLERI = Object.freeze({
  HAFTALIK_RAPOR: 'haftalık yönetici özeti (LLM)',
  SERP_RANK: 'haftalık SERP rank takibi (SerpApi, ücretli)',
  BOOST_DOGRULAMA: 'Boost öncesi/sonrası doğrulaması',
  PILOT_EPOSTA: 'haftalık pilot e-postası (önce/sonra)',
});

/**
 * Adım başına GEREKLİ etkin limitler (bayrak → `true`, sayı → `> 0`).
 *
 * ⚠️⚠️ NEDEN LİSTE, TEK BAYRAK DEĞİL (08-14, AI ölçümü turu): `scheduledScans`
 *    "otonom haftalık döngü var mı" sorusunun cevabı ve dört adımın da ön koşulu.
 *    Ama `seo-danismanlik` paketinde döngü VAR, içindeki her şey YOK: rapor ve
 *    SERP takibi koşmalı, Boost öncesi/sonrası doğrulaması KOŞMAMALI.
 * ⚠️⚠️ İKİNCİ TURDA DEĞİŞTİ (kullanıcı: "SEO pakette ai ölçüm olmalı freedeki
 *    gibi"): BOOST_DOGRULAMA ve PILOT_EPOSTA eskiden `aiVisibility` istiyordu.
 *    O bayrak artık SEO paketinde de `true` (ölçüm açıldı), yani kapı GEVŞERDİ.
 *    Yeni dayanaklar, ikisi de ölçülebilir:
 *      BOOST_DOGRULAMA → `boostRuns` (SEO'da 0). "Öncesi ve sonrası" bir BOOST'un
 *        etkisini ölçüyor; Boost üretemeyen pakette doğrulanacak koşu da yok.
 *        Ölçülen davranış: kurulumdaki tek Boost (ONBOARDING, kotadan muaf)
 *        GENERATED kalıyor ve doğrulama her hafta canlı siteyi çekip
 *        "Dağıtılamadı · Injector canlıda görünmüyor" yazıyordu; müşterinin satın
 *        almadığı bir eklenti için kırmızı arıza satırı.
 *      PILOT_EPOSTA → `otomatikAiTaramasi` (SEO'da false). Haftalık e-posta
 *        "bu hafta ne değişti" anlatıyor; otomatik ATIF taraması olmayan pakette
 *        sayılar haftalarca AYNI kalır, yani her hafta aynı e-posta gider.
 * ⚠️ SERP takibi ve HAFTALIK RAPOR bilerek yalnız `scheduledScans` istiyor: ikisi
 *    de SEO paketinin SATIN ALDIĞI haftalık döngünün parçası.
 *    ⚠️ BİLİNEN EKSİK: raporun veri kaynağı
 *    (`services/notifications/reportGenerator.js`) bugün SALT atıf/karşılaştırma
 *    metriği okuyor, yani SEO paketinde özet zayıf kalır (ayda 2 manuel ölçüm
 *    dışında yeni veri yok). O dosyayı teknik tarama + SERP ile beslemek AYRI İŞ;
 *    uydurma veri üretilmiyor, boş diziler boş kalıyor.
 */
const ADIM_GEREKSINIMLERI = Object.freeze({
  HAFTALIK_RAPOR: ['scheduledScans'],
  SERP_RANK: ['scheduledScans'],
  BOOST_DOGRULAMA: ['scheduledScans', 'boostRuns'],
  PILOT_EPOSTA: ['scheduledScans', 'otomatikAiTaramasi'],
});

/** Bir limit adının 403/atlama cümlesinde geçecek Türkçe karşılığı. */
const LIMIT_ETIKETLERI = Object.freeze({
  scheduledScans: 'otomatik (zamanlanmış) tarama',
  aiVisibility: 'AI görünürlük ölçümü',
  otomatikAiTaramasi: 'otomatik AI görünürlük taraması',
  boostRuns: 'Boost (yapısal sinyal) üretimi',
});

/**
 * Gereksinim karşılanıyor mu? Bayrak `true` olmalı, sayı `0`dan büyük.
 * ⚠️ Bilinmeyen tip (dize/undefined) KAPALI sayılır: `middleware/planAccess.js`
 *    → `limitYeterli` ile aynı duruş. Yeni bir gereksinim yazarken tipini yanlış
 *    seçmek kapıyı sessizce açmasın.
 */
function gereksinimKarsilandi(deger) {
  if (typeof deger === 'boolean') return deger;
  if (typeof deger === 'number') return Number.isFinite(deger) && deger > 0;
  return false;
}

/** Nöbetin bir tenant için hangi ÖLÇÜMÜ koşturacağı. */
export const OLCUM_MODLARI = Object.freeze({
  AI: 'AI',     // atıf taraması (AI motorlarında alıntılanma)
  SEO: 'SEO',   // teknik SEO taraması + SERP takibi
  /* ⚠️⚠️ ÜÇÜNCÜ MOD (2026-09-07 kullanıcı kararı: "seo paketi kalksın ve tüm
     seo şeyleri ai seo paketine geçsin"). Mod bugüne kadar YA/YA idi ve teknik
     SEO taraması YALNIZ kalkan `seo-danismanlik` paketinde koşuyordu; paket
     kalkınca o ölçüm hiçbir pakette kalmayacaktı. Artık iki bayrak bağımsız
     (`otomatikAiTaramasi`, `otomatikSeoTaramasi`) ve nöbet ikisini birden
     koşturabiliyor.
     ⚠️ ESKİ DEĞERLER KORUNDU: `=== OLCUM_MODLARI.SEO` diye bakan çağıran
        "yalnız SEO" durumunu görmeye devam ediyor. */
  AI_VE_SEO: 'AI_VE_SEO', // ikisi birden
  YOK: 'YOK',   // otonom döngü yok (FREE) ya da workspace okunamadı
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
  /* Gereksinim listesi bilinmeyen bir adım için boşsa `scheduledScans`e düşülür:
     yeni bir adım eklenip listeye yazılmazsa KAPI GEVŞEMESİN. */
  const gereken = ADIM_GEREKSINIMLERI[adim] || ['scheduledScans'];
  const eksik = gereken.find((anahtar) => !gereksinimKarsilandi(access.limits?.[anahtar]));
  if (eksik) {
    return {
      ...taban,
      izinli: false,
      kod: ATLAMA_KODLARI.PLAN,
      plan: access.plan || null,
      /* Cümle iki bilgiyi de taşıyor: hangi adım durdu, hangi hak eksik. Paket
         bazlı duruşta ("SEO paketi AI ölçümü içermiyor") operatörün logdan
         anlaması gereken şey ikincisi. */
      sebep: `plan ${ADIM_ETIKETLERI[adim] || adim} adımını kapsamıyor`
        + ` (eksik hak: ${LIMIT_ETIKETLERI[eksik] || eksik})`,
      eksikLimit: eksik,
      packageId: access.packageId || null,
      /* Workspace VAR ama plan otonom döngüyü kapsamıyor: otomatik üretim bu
         tenant için duruyor. Pilot varsayımının kırıldığı hâl de tam olarak bu,
         o yüzden sessiz geçmiyoruz.
         ⚠️ `aiVisibility` eksikse bu bir ARIZA DEĞİL, SATIN ALINAN PAKETİN
            TANIMI (SEO Paketi AI ölçümü içermiyor). Yine de `sessizDurus`
            bırakıldı: operatör "bu tenant'ta AI ölçümü koşmuyor" bilgisini
            haftalık özette görmeli, yoksa bir sonraki destek biletinde tahmin
            yürütür. WARN gürültüsü çoğalırsa ayrım burada yapılır. */
      sessizDurus: true,
    };
  }
  return { ...taban, izinli: true, plan: access.plan || null, packageId: access.packageId || null };
}

/**
 * Nöbet bu tenant için HANGİ ÖLÇÜMÜ koşturacak: AI atıf taraması mı, teknik SEO
 * taraması mı, hiçbiri mi?
 *
 * ⚠️⚠️ NEDEN VAR (08-14 ürün kararı): "SEO Paketi" paketi haftalık otomatik
 *    tarama SATIYOR ama OTOMATİK ATIF taraması satmıyor. Nöbet o güne kadar TÜM
 *    aktif tenant'lar için atıf taraması kuyruğa alıyordu; bu paket için haftada
 *    240 ücretli çağrı demekti (ölçüm: tenant başına 5 sorgu × 3 tekrar × etkin
 *    motor = prod'da 120, artı rakip başına 40).
 * ⚠️⚠️ ANAHTAR `otomatikAiTaramasi`, `aiVisibility` DEĞİL (ikinci tur, kullanıcı:
 *    "SEO pakette ai ölçüm olmalı freedeki gibi"). O pakette AI ölçümü AÇIK ama
 *    TALEP ÜZERİNE (ayda 2 manuel tarama); nöbet yine SEO modunda kalmalı.
 *    `aiVisibility`ye bakan bir dallanma bu kararla birlikte sessizce haftalık
 *    ücretli taramayı geri açardı.
 * ⚠️ TEK OKUMA: mod bir kez çözülüp nöbet döngüsünde taşınıyor; her adımın
 *    workspace'i yeniden okuması N+1 sorgu demekti.
 * ⚠️ Pilot (workspace'siz tenant) AI modunda: operatörün vitrin hesabı bugün de
 *    atıf taraması alıyor, bu turda davranışı değiştirmiyoruz.
 *
 * @returns {Promise<{mod:string, muaf:boolean, plan:string|null, packageId:string|null,
 *                    limits:object|null, sebep:string|null}>}
 */
export async function olcumModu(tenant, { db = prisma } = {}) {
  const taban = { muaf: false, plan: null, packageId: null, limits: null, sebep: null };
  if (!tenant?.id) return { ...taban, mod: OLCUM_MODLARI.YOK, sebep: 'tenant yok' };
  if (pilotMuafiyeti(tenant)) return { ...taban, mod: OLCUM_MODLARI.AI, muaf: true };

  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  if (!access) return { ...taban, mod: OLCUM_MODLARI.YOK, sebep: 'workspace bulunamadı' };

  const ortak = {
    muaf: false,
    plan: access.plan || null,
    packageId: access.packageId || null,
    limits: access.limits || null,
  };
  if (access.limits?.scheduledScans !== true) {
    return { ...ortak, mod: OLCUM_MODLARI.YOK, sebep: 'plan otomatik taramayı kapsamıyor' };
  }
  /* İki ölçüm BAĞIMSIZ. Eskiden tek bayrağa bakılıyordu ve "AI yoksa SEO"
     deniyordu; o kural teknik SEO taramasını AI paketlerinden dışlıyordu. */
  const ai = access.limits?.otomatikAiTaramasi === true;
  const seo = access.limits?.otomatikSeoTaramasi === true;
  if (ai && seo) return { ...ortak, mod: OLCUM_MODLARI.AI_VE_SEO, sebep: null };
  if (ai) return { ...ortak, mod: OLCUM_MODLARI.AI, sebep: null };
  if (seo) return { ...ortak, mod: OLCUM_MODLARI.SEO, sebep: 'pakette otomatik AI taraması yok, ölçüm talep üzerine' };
  /* ⚠️ İKİSİ DE KAPALIYKEN ÖLÇÜM YOK, "AI'a düş" YOK: satılmamış bir ölçümü
     sağlayıcı parasıyla koşturmak olurdu (aynı gerekçe `agentHeartbeat`
     içindeki fail-closed dalında). */
  return { ...ortak, mod: OLCUM_MODLARI.YOK, sebep: 'pakette otomatik ölçüm yok' };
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
    /* Paket + eksik hak: "hangi paket hangi adımı durdurdu" sorusunun cevabı
       destek biletinde ilk sorulan şey (403 gövdesindeki `kapatan` ile aynı iş). */
    packageId: kapi?.packageId || null,
    eksikLimit: kapi?.eksikLimit || null,
    sessizDurus: Boolean(kapi?.sessizDurus),
  };
}

export default {
  NOBET_ADIMLARI,
  OLCUM_MODLARI,
  otonomAdimKapisi,
  olcumModu,
  pilotMuafiyeti,
  adimAtlamaRaporu,
};
