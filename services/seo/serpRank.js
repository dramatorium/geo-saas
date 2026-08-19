/**
 * SERP rank takibi (tam SEO paketi — Faz 3) — SerpApi `engine=google`
 * `organic_results` üzerinden tracked sorgular için Google sıralaması.
 *
 * GSC (#7) zaten sitenin GÖRÜNDÜĞÜ sorgular için gerçek pozisyon verir (ücretsiz);
 * bu modül ise RANK ALMAK İSTEDİĞİN marka-nötr hedef sorgularda nerede olduğunu
 * ölçer (sitede henüz görünmeyebilir). Tamamlayıcı.
 *
 * MALİYET: SerpApi ÜCRETLİ + AI Overviews ile aynı kotayı paylaşır (free 100/ay).
 * Bu yüzden env-gated (SERPAPI_KEY) + sorgu sayısı sınırlı + OTOMATİK haftalık
 * DEĞİL (Faz 3a yalnız manuel tetikleme). Anahtar yoksa sessizce atlanır.
 */

import axios from 'axios';
import prisma from '../db/prisma.js';
import { NOBET_ADIMLARI, adimAtlamaRaporu, otonomAdimKapisi } from '../scheduler/nobetKapisi.js';
import { ATLAMA_KODLARI } from '../queue/jobSkip.js';
import env from '../../config/env.js';
import logger from '../logger.js';

const MAX_QUERIES = 8;

/**
 * Çağıranın KENDİNİ BİLDİRDİĞİ kimlik. Plan kapısı yalnız `OTONOM` için işler.
 *
 * ⚠️ `MANUEL` = `POST /insights/:tid/serp-rank/track` (`checkRole(['ADMIN'])`).
 *    Operatörün bilerek harcadığı düğme; `middleware/planAccess.js` ve
 *    `middleware/usageGuard.js` ADMIN'i zaten bypass ediyor, üretendeki kapı da
 *    aynı ayrımı korumak zorunda (aksi hâlde operatör FREE bir tenant'ı elle
 *    ölçemez hâle gelirdi, bu istenmeyen bir yan etki).
 */
export const SERP_AKTORLERI = Object.freeze({
  MANUEL: 'MANUEL',
  OTONOM: 'OTONOM',
});

/**
 * TENANT BAŞINA AYLIK SerpApi ARAMA TAVANI (serpRank'in payı), KAÇAK DÖNGÜ KESİCİSİ.
 *
 * ⚠️⚠️ BU BİR PAKET KOTASI DEĞİL, PAYLAŞILAN ÜCRETLİ ANAHTARIN SİGORTASIDIR.
 *    Ölçülen maliyet: bu fonksiyon izlenen sorgu başına 1 ÜCRETLİ SerpApi
 *    araması yapar, tavan `MAX_QUERIES` = 8, yani çağrı başına en fazla 8 arama.
 *    Aynı `SERPAPI_KEY`i `ai_overview`, `ai_mode` ve `copilot` motorları da
 *    kullanıyor (tek atıf taraması = 5 sorgu × 3 tekrar × 3 motor = 45 arama) ve
 *    ücretsiz katman ayda 100. Yani serpRank tarafındaki bir kaçak döngü, atıf
 *    ölçümünü üç motor birden düşürerek havuz skorunda SAHTE düşüş üretir
 *    (2026-06-17'de bir kez yaşandı, o sefer OpenAI kotasıydı).
 *
 * ⚠️ NEDEN AKTÖRDEN BAĞIMSIZ: plan kapısı ADMIN'i muaf tutmak ZORUNDA (yukarı
 *    bak), yani "yeni bir çağıran atlayamasın" güvencesini plan kapısı tek
 *    başına veremiyor. Bu tavan HERKESE (ADMIN dahil, pilot dahil) uygulanıyor;
 *    üretendeki kapının atlanamayan parçası budur.
 *
 * ⚠️ SAYI NEDEN 200: normal kullanım tenant başına ayda ~32 arama (haftalık
 *    otonom koşu × 8 sorgu) + operatörün birkaç elle ölçümü. 200, normal
 *    kullanımın ~6 katı, yani gerçek bir müşteriyi durdurmaz; buna karşılık
 *    kaçak bir döngü (kuyruk tekrarı, yanlış cron) dakikalar içinde buraya
 *    çarpar. Tavan dolunca sessiz kalınmıyor: WARN log + `skipped` gerekçesi.
 * ⚠️ ENV ANAHTARI EKLENMEDİ: `config/env.js` bu turda başka bir ajanın
 *    dosyası. Operatör SerpApi paketini büyütürse ya buradaki sabit yükseltilir
 *    ya da `SERPAPI_TENANT_AYLIK_TAVAN` şemaya eklenip burası ondan okur.
 */
export const AYLIK_SERPAPI_ARAMA_TAVANI = 200;

/** Ayın ilk gününün UTC başlangıcı (tavan takvim ayı başında sıfırlanır). */
function ayBasi(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Bu tenant'ın BU AY serpRank üzerinden harcadığı SerpApi araması.
 *
 * ⚠️ Kaynak `SerpRankCheck.totalQueries`: her satır, o koşuda GERÇEKTEN
 *    çalıştırılan sorgu sayısıdır ve sorgu başına tam 1 arama harcanır
 *    (`buildRankSnapshot` rakipleri AYNI `organic_results`tan ayıklıyor, ekstra
 *    çağrı yok). Yani satırların toplamı harcamanın kendisidir; ayrı bir sayaç
 *    tablosu açmadık (şema bu turda başka ajanda).
 * ⚠️ EKSİK OLAN: atıf motorlarının (`ai_overview`/`ai_mode`/`copilot`) aynı
 *    anahtardan harcadığı pay BURADA SAYILMIYOR; onların satır bazlı bir
 *    harcama kaydı yok. Bu tavan yalnız serpRank'in kendi payını sınırlar,
 *    "SerpApi faturasının tamamı" demek DEĞİL.
 */
async function ayinSerpApiHarcamasi(tenantId, { db = prisma, now = new Date() } = {}) {
  const rows = await db.serpRankCheck.findMany({
    where: { tenantId, checkedAt: { gte: ayBasi(now) } },
    select: { totalQueries: true },
  });
  return (Array.isArray(rows) ? rows : [])
    .reduce((toplam, row) => toplam + (Number(row?.totalQueries) || 0), 0);
}

/**
 * SERP rank ÜRETİMİNİN kapısı: ÜRETENİN İÇİNDE çalışır, çağıranda değil.
 *
 * ⚠️⚠️ NEDEN TAŞINDI (08-19): kapı yalnız `otonomSerpRankTakibi` sarmalayıcısında
 *    duruyordu; `trackTenantSerpRank` ise ADMIN ucundan DOĞRUDAN çağrılıyor ve o
 *    yolda hiçbir tavan yoktu. Deponun kuralı (bkz.
 *    `services/queue/processors/citationScannerProcessor.js` → `aiOlcumKapisi` ve
 *    `services/boost/boostQuota.js` → `boostUretimKapisi`): kapı üretende olmalı ki
 *    YENİ bir çağıran atlayamasın.
 *
 * İKİ AYRI SORU SORUYOR, bilerek ayrı:
 *   1) PLAN  : "müşterinin paketi otonom SERP takibini kapsıyor mu"
 *              (`otonomAdimKapisi` → `scheduledScans`). YALNIZ `OTONOM` aktöre
 *              uygulanır; pilot/workspace'siz tenant zaten muaf.
 *   2) BÜTÇE : "paylaşılan ücretli SerpApi anahtarında yer var mı"
 *              (`AYLIK_SERPAPI_ARAMA_TAVANI`). HERKESE uygulanır.
 *
 * ⚠️⚠️ AKTÖR BİLDİRİLMEZSE PLAN KAPISI UYGULANIR (fail-closed varsayılan).
 *    İlk yazımda varsayılan `null` idi ve plan kapısı yalnız kendini OTONOM
 *    diye bildirene uygulanıyordu; gerekçe "ADMIN ucunun elle ölçüm düğmesi
 *    kırılmasın" idi. Ölçüm o gerekçeyi çürüttü: ADMIN ucu (`insightsController`
 *    → `trackSerpRank`) zaten `aktor: MANUEL` BİLDİRİYOR, yani fail-closed
 *    varsayılan o yolu hiç etkilemiyor. Gerekçeyi ayakta tutan tek şey, ESKİ
 *    davranışı kilitleyen bir testti (`test/nobet-ucretli-adim-kapisi.test.js`)
 *    ve o test üretimde var olmayan bir çağrıyı taklit ediyordu.
 *    ⚠️ Fail-open'ın bedeli somuttu: `aktor` geçirmeyi UNUTAN yeni bir çağıran
 *       plan kapısından sessizce muaf olurdu. Bir kapının varsayılanı, onu
 *       yazmayı unutan kişiye göre seçilir.
 *    ⚠️ ADMIN/operatör muafiyeti KAYBOLMADI: `MANUEL` bildiren çağıran plan
 *       kapısına takılmıyor, yani FREE tenant'ta da elle ölçüm yapılabiliyor.
 *       Değişen tek şey, muafiyetin artık BİLDİRİLMESİ gerektiği.
 *
 * ⚠️ FIRLATMIYOR (`services/queue/jobSkip.js` sözleşmesi): plan/bütçe kararı hata
 *    değil; kuyruğa girerse `attempts:5` ile beş kez tekrarlanmasının anlamı yok.
 * ⚠️ REZERVASYON ALMIYOR: SERP'in `usageService` kovası yok. Bu yüzden kapının
 *    hem sarmalayıcıda hem üretende çalışması ÇİFT REZERVASYON üretemez; bedeli
 *    yalnız bir fazladan `getWorkspacePlanAccess` okumasıdır (ölçüldü, aşağıdaki
 *    teste kilitli).
 *
 * @returns {Promise<{izinli:boolean, kod:string|null, sebep:string|null, reason:string|null,
 *                    muaf:boolean, harcanan:number, tavan:number, planKapisi:object|null}>}
 */
export async function serpUretimKapisi(tenant, {
  aktor = SERP_AKTORLERI.OTONOM,
  planlananArama = 0,
  kapiFn = otonomAdimKapisi,
  tavan = AYLIK_SERPAPI_ARAMA_TAVANI,
  db = prisma,
  now = new Date(),
} = {}) {
  const taban = { izinli: true, kod: null, sebep: null, reason: null, muaf: false, tavan, planKapisi: null };
  if (!tenant?.id) return { ...taban, harcanan: 0 };

  // 1) PLAN: yalnız kendini OTONOM diye bildiren çağıranlar için.
  let planKapisi = null;
  if (aktor === SERP_AKTORLERI.OTONOM) {
    planKapisi = await kapiFn(tenant, { adim: NOBET_ADIMLARI.SERP_RANK, db });
    if (!planKapisi.izinli) {
      return {
        ...taban,
        izinli: false,
        kod: planKapisi.kod || ATLAMA_KODLARI.PLAN,
        sebep: planKapisi.sebep,
        reason: 'plan',
        harcanan: 0,
        planKapisi,
      };
    }
  }

  // 2) BÜTÇE: aktörden bağımsız; ADMIN de pilot da bu tavanın altında.
  const harcanan = await ayinSerpApiHarcamasi(tenant.id, { db, now });
  const planlanan = Math.max(0, Number(planlananArama) || 0);
  if (Number(tavan) > 0 && harcanan + planlanan > Number(tavan)) {
    return {
      ...taban,
      izinli: false,
      kod: ATLAMA_KODLARI.KOTA,
      sebep: `aylık SerpApi arama tavanı doldu (${harcanan}/${tavan}, bu koşu ${planlanan} arama isterdi)`,
      reason: 'serpapi_budget',
      harcanan,
      planKapisi,
    };
  }

  return { ...taban, harcanan, planKapisi, muaf: Boolean(planKapisi?.muaf) };
}

export function rankDomain(url) {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      .hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * organic_results içinde tenant domainini bul → {position,url,title} | null (SAF).
 * Host tam-eşleşme veya `.domain` suffix eşleşmesi (alt.alan adları dahil).
 */
export function parseOrganicRank(organicResults, domain) {
  const rows = Array.isArray(organicResults) ? organicResults : [];
  const target = String(domain || '').toLowerCase();
  if (!target) return null;
  for (const row of rows) {
    const host = rankDomain(row?.link);
    if (host && (host === target || host.endsWith(`.${target}`))) {
      const position = Number(row?.position);
      return {
        position: Number.isFinite(position) && position > 0 ? position : null,
        url: String(row?.link || ''),
        title: String(row?.title || ''),
      };
    }
  }
  return null;
}

async function serpApiGet(params) {
  const { data } = await axios.get(env.SERPAPI_BASE_URL, { params, timeout: 30_000 });
  return data;
}

/**
 * Sorgu listesi için rank anlık görüntüsü kurar (enjekte-edilebilir fetch → testable).
 * Per-sorgu hata atlanır (graceful). DEPOLAMA YOK — saf veri üretir.
 * @returns {{results:Array, avgPosition:number|null, rankedCount:number, totalQueries:number}}
 */
export async function buildRankSnapshot(queries, domain, {
  apiKey,
  requestFn = serpApiGet,
  competitors = [],
} = {}) {
  const common = {
    api_key: apiKey,
    google_domain: env.SERPAPI_GOOGLE_DOMAIN,
    gl: env.SERPAPI_GL,
    hl: env.SERPAPI_HL,
  };
  // Rakipler AYNI organic_results'tan ayıklanır → EKSTRA SerpApi çağrısı YOK (#12).
  const comps = (Array.isArray(competitors) ? competitors : [])
    .map((c) => ({ id: c?.id || null, name: c?.name || '', domain: String(c?.domain || '').toLowerCase() }))
    .filter((c) => c.domain);
  const results = [];
  for (const query of queries) {
    try {
      const data = await requestFn({ engine: 'google', q: query, ...common });
      const hit = parseOrganicRank(data?.organic_results, domain);
      const row = { query, position: hit?.position ?? null, url: hit?.url || null };
      if (comps.length) {
        row.competitors = comps.map((c) => ({
          id: c.id,
          name: c.name,
          position: parseOrganicRank(data?.organic_results, c.domain)?.position ?? null,
        }));
      }
      results.push(row);
    } catch (err) {
      logger.warn('[serp-rank] sorgu hatası → atlandı', { query, error: err.message });
      results.push({ query, position: null, url: null, error: true });
    }
  }
  const ranked = results.filter((r) => typeof r.position === 'number' && r.position > 0);
  const avgPosition = ranked.length
    ? Math.round((ranked.reduce((sum, r) => sum + r.position, 0) / ranked.length) * 10) / 10
    : null;
  return {
    results,
    avgPosition,
    rankedCount: ranked.length,
    totalQueries: results.length,
    competitorRanks: comps.length ? summarizeCompetitorRanks(results) : [],
  };
}

/**
 * Saklanan rank sonuçlarından (results[].competitors) rakip-başına özet üretir
 * (ort. pozisyon + sıralı sorgu sayısı). SAF — hem taze hem geçmiş okumada çalışır.
 * @returns {Array<{id,name,avgPosition:number|null,rankedCount:number,totalQueries:number}>}
 */
export function summarizeCompetitorRanks(results) {
  const rows = Array.isArray(results) ? results : [];
  const byId = new Map();
  for (const r of rows) {
    for (const c of Array.isArray(r?.competitors) ? r.competitors : []) {
      const key = c?.id || c?.name;
      if (!key) continue;
      if (!byId.has(key)) byId.set(key, { id: c.id || null, name: c.name || '', positions: [], total: 0 });
      const agg = byId.get(key);
      agg.total += 1;
      if (typeof c.position === 'number' && c.position > 0) agg.positions.push(c.position);
    }
  }
  return [...byId.values()].map((a) => ({
    id: a.id,
    name: a.name,
    avgPosition: a.positions.length ? Math.round((a.positions.reduce((s, p) => s + p, 0) / a.positions.length) * 10) / 10 : null,
    rankedCount: a.positions.length,
    totalQueries: a.total,
  })).sort((x, y) => (x.avgPosition ?? 999) - (y.avgPosition ?? 999));
}

/**
 * Bir tenant'ın tracked sorgularında SERP rank'ini ölçer ve SerpRankCheck olarak
 * saklar. env-gated (apiKey yoksa atlanır); ASLA fırlatmaz. `apiKey` enjekte
 * edilebilir (test/özel anahtar); varsayılan env.SERPAPI_KEY.
 *
 * ⚠️⚠️ PLAN + BÜTÇE KAPISI ARTIK BU FONKSİYONUN İÇİNDE (`serpUretimKapisi`),
 *    çağıranda değil. Kapının nereye konduğu ve ADMIN muafiyetinin neden
 *    korunduğu `serpUretimKapisi` başlığında yazılı.
 * ⚠️ Kapı, ilk ÜCRETLİ çağrıdan (`buildRankSnapshot`) hemen ÖNCE koşuyor;
 *    ondan önceki satırlar yalnız DB okuması ve para harcamıyor. Sorgu sayısı
 *    kapıya girdiği için bütçe kararı "bu koşu kaç arama isteyecek" bilgisiyle
 *    veriliyor, tahminle değil.
 * @param {string} tenantId
 * @param {{aktor?:string|null, requestFn?:Function, apiKey?:string, limit?:number,
 *          kapiFn?:Function, tavan?:number, db?:object}} [opts]
 * @returns {Promise<{skipped:boolean, reason?:string, checkId?:string, ...}>}
 */
export async function trackTenantSerpRank(tenantId, {
  requestFn = serpApiGet,
  apiKey = env.SERPAPI_KEY,
  limit = MAX_QUERIES,
  aktor = SERP_AKTORLERI.OTONOM,
  kapiFn = otonomAdimKapisi,
  tavan = AYLIK_SERPAPI_ARAMA_TAVANI,
  db = prisma,
} = {}) {
  try {
    if (!apiKey) return { skipped: true, reason: 'no_serpapi_key' };
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return { skipped: true, reason: 'no_tenant' };
    const domain = rankDomain(tenant.url);
    const queries = (Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : []).slice(0, limit);
    if (!domain || !queries.length) return { skipped: true, reason: 'no_queries' };

    const kapi = await serpUretimKapisi(tenant, {
      aktor, planlananArama: queries.length, kapiFn, tavan, db,
    });
    if (!kapi.izinli) {
      logger.warn('[serp-rank] ölçüm atlandı (kapı)', {
        tenantId, aktor, reason: kapi.reason, sebep: kapi.sebep, harcanan: kapi.harcanan, tavan: kapi.tavan,
      });
      /* Eski sözleşme (`skipped` BOOLEAN + `reason`) korunuyor: mevcut çağıranlar
         ve testler onu okuyor. `skipKod`/`atlandi`/`sebep` jobSkip sözleşmesinin
         alanları, bir gün bu yol kuyruğa taşınırsa izleyici doğru yazsın diye. */
      return {
        skipped: true,
        reason: kapi.reason,
        atlandi: true,
        skipKod: kapi.kod,
        kod: kapi.kod,
        sebep: kapi.sebep,
        harcanan: kapi.harcanan,
        tavan: kapi.tavan,
      };
    }

    // Rakipler aynı organic sonuçlardan ayıklanır (#12) — ekstra SerpApi maliyeti yok.
    const competitors = (await db.competitor.findMany({ where: { tenantId }, select: { id: true, name: true, url: true } }))
      .map((c) => ({ id: c.id, name: c.name, domain: rankDomain(c.url) }))
      .filter((c) => c.domain)
      .slice(0, 8);

    const snapshot = await buildRankSnapshot(queries, domain, { apiKey, requestFn, competitors });
    const check = await db.serpRankCheck.create({
      data: {
        tenantId,
        results: snapshot.results,
        avgPosition: snapshot.avgPosition,
        rankedCount: snapshot.rankedCount,
        totalQueries: snapshot.totalQueries,
        /* ⚠️ AÇIKÇA YAZILIYOR: kolonun DB varsayılanı `now()` ama aylık bütçe
           sayacı (`ayinSerpApiHarcamasi`) bu alanı SÜZÜYOR. Varsayılana
           bırakılırsa sahte istemcide alan `undefined` kalıyor ve sayaç kendi
           yazdığı satırı göremiyordu; yani sigorta testte hiç ölçülemezdi. */
        checkedAt: new Date(),
      },
    });
    return { skipped: false, checkId: check.id, ...snapshot };
  } catch (err) {
    logger.warn('[serp-rank] takip atlandı (degrade)', { tenantId, error: err.message });
    return { skipped: true, reason: 'error', error: err.message };
  }
}

/**
 * OTONOM (nöbet) giriş noktası: env bayrağı + REZERVASYONSUZ ÖN KONTROL.
 *
 * ⚠️⚠️ ROL DEĞİŞTİ (08-19): kapının kendisi artık üretende (`serpUretimKapisi`).
 *    Buradaki plan kontrolü KALDIRILMADI ama artık ikincil: görevi, nöbetin
 *    "bu tur neyi atladım" özetine `adimAtlamaRaporu` şeklini basmak
 *    (`agentHeartbeat.nobetAdimiCalistir` `atlandi` alanına bakıyor) ve
 *    reddedilecek bir koşu için tenant/rakip okumasını baştan yapmamak.
 *    Kararın sahibi üretendir; buraya bakmayan bir çağıran da durdurulur.
 * ⚠️ ÇİFT ÇALIŞMANIN BEDELİ ÖLÇÜLDÜ: SERP kapısı REZERVASYON ALMIYOR (SERP'in
 *    `usageService` kovası yok), yani `boostQuota`/`dlq.js`teki "çift rezervasyon"
 *    tuzağı burada oluşamaz. Aynı plan sorusu iki kez soruluyor ve bedeli tek bir
 *    fazladan `getWorkspacePlanAccess` okuması; `test/kapi-uretende.test.js`
 *    bunu sayıyor ki bir gün kova açılırsa bu satır sessizce çift rezerve etmesin.
 * ⚠️⚠️ NEDEN İKİ AYRI GİRİŞ (08-14, hâlâ geçerli): `trackTenantSerpRank`in iki
 *    çağıranı AYNI kuralı istemiyor:
 *      - haftalık nöbet  → plan kapsamıyorsa ÇALIŞMAMALI (ölçüldü: bayrak açıkken
 *        FREE tenant için izlenen sorgu başına 1 ÜCRETLİ SerpApi araması; SerpApi
 *        free katmanı ayda 100 ve AI Overviews ile aynı kotayı paylaşıyor),
 *      - `POST /insights/:tid/serp-rank/track` → `checkRole(['ADMIN'])` arkasında,
 *        operatörün bilerek harcadığı düğme; plan onu KAPATMAMALI.
 * ⚠️ Env bayrağı burada kalıyor: yeni bir cron yazan kişi `SERP_RANK_WEEKLY`i
 *    unutsa bile ücretli çağrı çıkmaz. Nöbet ayrıca kendi tarafında da bakıyor
 *    (o kontrol yalnız gereksiz DB okumasını önlüyor).
 * @returns {Promise<object>} `trackTenantSerpRank` sonucu ya da atlama raporu
 */
export async function otonomSerpRankTakibi(tenantId, {
  kapiFn = otonomAdimKapisi,
  // ⚠️ `env` nesnesi yüklemede DONDURULUYOR (config/env.js → Object.freeze), yani
  //    testte `process.env`i değiştirmek bu değeri DEĞİŞTİRMEZ. Bayrak bu yüzden
  //    parametre olarak da alınıyor; VARSAYILAN gerçek ayardır.
  bayrak = env.SERP_RANK_WEEKLY,
  ...opts
} = {}) {
  if (bayrak !== 'true') {
    /* Operatör ayarı; plan kararı DEĞİL. `atlandi` YOK: nöbet özetinde her hafta
       her tenant için "SERP kapalı" satırı üretmesin (özet o zaman okunmaz olur). */
    return { skipped: true, reason: 'serp_rank_weekly_off' };
  }
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) return { skipped: true, reason: 'no_tenant' };

  const kapi = await kapiFn(tenant, { adim: NOBET_ADIMLARI.SERP_RANK });
  if (!kapi.izinli) {
    logger.info('[serp-rank] otonom takip atlandı (plan)', { tenantId, sebep: kapi.sebep });
    // Hem eski sözleşme (`skipped/reason`) hem nöbet özeti şekli tek nesnede.
    return { skipped: true, reason: 'plan', ...adimAtlamaRaporu(kapi) };
  }
  /* ⚠️ `aktor` SPREAD'DEN SONRA: çağıranın `opts` içinde gönderdiği bir değer
     bu yolu MANUEL göstermesin. Otonom giriş her zaman otonomdur. */
  return trackTenantSerpRank(tenantId, { kapiFn, ...opts, aktor: SERP_AKTORLERI.OTONOM });
}

/** Son N rank koşusunu döndürür (panel/geçmiş). */
export async function getSerpRankHistory(tenantId, { limit = 8 } = {}) {
  return prisma.serpRankCheck.findMany({
    where: { tenantId },
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
}

export default {
  SERP_AKTORLERI,
  AYLIK_SERPAPI_ARAMA_TAVANI,
  rankDomain,
  parseOrganicRank,
  buildRankSnapshot,
  serpUretimKapisi,
  trackTenantSerpRank,
  otonomSerpRankTakibi,
  getSerpRankHistory,
};
