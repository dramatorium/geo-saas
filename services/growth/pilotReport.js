/**
 * Pilot / Growth raporu (#10) — ticari katman.
 *
 * `buildPilotReport()` SAF bir fonksiyondur (DB/ağ yok → kolay test): bir
 * tenant'ın pilot ömrü boyunca "önce/sonra" tablosunu, ilk-7-gün hedeflerini,
 * başarı metriklerini (AI görünürlük artışı, rakip farkı, sorgu kazanımı) ve
 * "şu 3 içeriği ekle, sonra tekrar tara" koçluk direktifini üretir.
 *
 * Pilot başlangıcı = tenant.createdAt (yeni model/migration gerekmez). Mevcut
 * coaching (services/insights/coaching.js) ve CitationMetric zaman serisi
 * üstüne kurulur; var olan mantık yeniden yazılmaz.
 */

import { compareCommonEngines } from '../citation/engineCoverage.js';
import { detectQuerySetDrift, metricQuerySet } from '../citation/measurement.js';
import { algilayiciAyni } from '../citation/protokol.js';

const WIN_RATE = 0.5; // bir sorguda "kazanım": cevapların yarısında anılmak
const PILOT_WINDOW_DAYS = 7;

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function toDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function round(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.round(value * 100) / 100;
}

/* ⚠️ `round` SAYI OLMAYANI 0 YAPIYOR ve bu rakip kıyasında yalana dönüyor
   (08-15): rakip ATIF ölçümü koşmayan pakette çağıran null geçiyor, `round`
   onu 0'a çevirince "rakip ortalaması %0, fark +42" çıkıyordu. Kıyas alanları
   bundan böyle null'u KORUYOR; e-posta ve paylaşılan rapor `fmtScore` ile zaten
   tire basıyor. Diğer alanlarda (skor, lift) 0 doğru varsayılan, orası değişmedi. */
function nullableRound(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  return Math.round(value * 100) / 100;
}

/** Bir metrikten sorgu→görünürlük oranı haritası (mention veya citation). */
function visibilityRateByQuery(metric) {
  const byQuery = new Map();
  for (const run of asArray(metric?.selfMentions?.runs)) {
    const query = String(run?.query || '').replace(/\s+/g, ' ').trim();
    if (!query) continue;
    const cur = byQuery.get(query) || { total: 0, visible: 0 };
    cur.total += 1;
    if (run?.visible || run?.mentioned || run?.cited) cur.visible += 1;
    byQuery.set(query, cur);
  }
  const out = new Map();
  for (const [query, { total, visible }] of byQuery) {
    out.set(query, total ? visible / total : 0);
  }
  return out;
}

/**
 * Taban → güncel: yeni "kazanılan" sorgular (eskiden azınlık, şimdi çoğunluk).
 *
 * ⚠️⚠️ TABANDA HİÇ ÖLÇÜLMEMİŞ SORGU KAZANIM SAYILMAZ (08-28 ölçümü). Eski satır
 *    `before.get(query) ?? 0` idi, yani taban taramasında HİÇ SORULMAMIŞ bir
 *    sorgu tabanı 0 varsayılarak "kazanıldı" sayılıyordu. Uçtan uca ölçüldü:
 *    iki sorgu HİÇ DEĞİŞMEZKEN (0/2) üçüncüsü sonradan eklenince rapor
 *    "AI görünürlük %0 -> %40, +40 puan, Kazanılan sorgu 1" diyordu.
 * ⚠️⚠️ Bu satır ürünün İKİ ayrı yerinde çelişiyordu: kardeş modül
 *    `services/boost/boostVerifier.js` (`computeQueryImpact`) aynı durumu
 *    "baseline yokken 0 varsaymak yeni bir sorguyu sahte 0->X iyileşmesi yapar"
 *    diye REDDEDİYOR. Aynı ürün, iki kural. Kural artık tek: taban ölçümü
 *    olmayan sorgu kıyasa girmez, ayrı `newlyTracked` listesine düşer.
 * ⚠️ Yüzey önemli: bu sayı giriş gerektirmeyen public rapora (`/r/:token`) ve
 *    haftalık e-postaya "AI sizi öneriyor" başlığıyla gidiyor.
 *
 * @returns {{wins:Array, newlyTracked:Array}}
 */
function computeQueryWins(baselineMetric, currentMetric) {
  const before = visibilityRateByQuery(baselineMetric);
  const after = visibilityRateByQuery(currentMetric);
  const wins = [];
  const newlyTracked = [];
  for (const [query, currentRate] of after) {
    if (!before.has(query)) {
      // İlk kez ölçülen sorgu: kazanım DEĞİL, yalnız güncel durum.
      newlyTracked.push({ query, baselineRate: null, currentRate: round(currentRate) });
      continue;
    }
    const baseRate = before.get(query);
    if (currentRate >= WIN_RATE && baseRate < WIN_RATE) {
      wins.push({ query, baselineRate: round(baseRate), currentRate: round(currentRate) });
    }
  }
  return {
    wins: wins.sort((a, b) => (b.currentRate - b.baselineRate) - (a.currentRate - a.baselineRate)),
    newlyTracked: newlyTracked.sort((a, b) => b.currentRate - a.currentRate),
  };
}

/**
 * Güncelde HÂLÂ "kaybedilen" sorgular: görünürlük oranı eşiğin (WIN_RATE) altında
 * kalanlar. Şimdiki durumdan (current) türetilir; taban oranı varsa bağlam için
 * eklenir (ilerledi ama hâlâ eşik altı mı, hiç kıpırdamadı mı görünür).
 */
function computeQueryLosses(currentMetric, baselineMetric) {
  const after = visibilityRateByQuery(currentMetric);
  const before = visibilityRateByQuery(baselineMetric);
  const losses = [];
  for (const [query, currentRate] of after) {
    if (currentRate < WIN_RATE) {
      /* ⚠️ Taban ölçümü yoksa `0` DEĞİL null: kazanım tarafında kapatılan yalanın
         (ölçülmemişi 0 saymak) küçük puntolu hâli burada duruyordu. */
      losses.push({ query, baselineRate: nullableRound(before.get(query)), currentRate: round(currentRate) });
    }
  }
  return losses.sort((a, b) => a.currentRate - b.currentRate); // en kötü (en düşük oran) önce
}

function dayNumber(startedAt, now) {
  const start = toDate(startedAt);
  if (!start) return 1;
  const diffDays = Math.floor((now.getTime() - start.getTime()) / (24 * 3600 * 1000));
  return Math.max(1, diffDays + 1);
}

function goal(key, title, status, detail) {
  return { key, title, status, detail };
}

/**
 * @param {object} input
 * @param {object} input.tenant            { name, businessType, createdAt, assets?[] }
 * @param {Array}  input.metricsAsc        CitationMetric[] eskiden yeniye (score, scannedAt, selfMentions)
 * @param {object} input.coaching          buildCitationCoaching() çıktısı
 * @param {number} [input.avgCompetitorScore]
 * @param {number} [input.clientGap]
 * @param {number} [input.completedActionCount]  tamamlanan içerik aksiyonu sayısı (ActionProgress)
 * @param {Date}   [input.now]
 */
/** `SerpRankCheck.results` satırından sorgu → pozisyon haritası (yalnız sıralananlar). */
function serpPositionByQuery(check) {
  const out = new Map();
  for (const row of asArray(check?.results)) {
    const query = String(row?.query || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
    const pos = Number(row?.position);
    if (!query || !Number.isFinite(pos) || pos <= 0) continue;
    out.set(query, pos);
  }
  return out;
}

function ortalama(sayilar) {
  if (!sayilar.length) return null;
  return Math.round((sayilar.reduce((a, b) => a + b, 0) / sayilar.length) * 10) / 10;
}

/**
 * İki SERP koşusunu KIYASLANABİLİR biçimde karşılaştırır.
 *
 * ⚠️⚠️ SIRALAMAYI KAYBETMEK "İYİLEŞME" OLARAK YAZILIYORDU (08-28 ölçümü).
 *    Ortalama pozisyon YALNIZ sıralanan sorgular üzerinden alınıyor; bir sorgu
 *    ilk sayfadan düşünce PAYDADAN DA ÇIKIYOR ve geri kalanların ortalaması
 *    kendiliğinden "iyileşiyor". Ölçüldü: hafta1 [3,9] -> ort 6.0 (2/2);
 *    hafta2'de 9. sıradaki sorgu düştü -> [3] -> ort 3.0 (1/2) ve çıktı
 *    `trend:'up', delta:3`, public rapor "ort. poz. 3 · 3 sıra iyileşti".
 *    Yani müşteri sıralama KAYBEDERKEN kutlama mesajı alıyordu.
 * ⚠️ Tercih edilen yol ORTAK SORGU KESİŞİMİ: `SerpRankCheck.results` sorgu
 *    bazında saklandığı için iki koşuda da sıralanan sorguların ortalaması
 *    apples-to-apples. Payda böylece TANIM GEREĞİ aynı.
 * ⚠️ `results` taşımayan eski kayıtlarda kesişim kurulamıyor; orada tek
 *    güvenli kural "payda aynıysa kıyasla, değilse KIYASLAMA".
 * ⚠️ Kesişim kıyası kapsam kaybını GİZLEMESİN diye `droppedCount` ayrıca
 *    taşınıyor: "değişim yok" derken 1 sorgunun düştüğü de yazılabilsin.
 */
function serpKarsilastirmasi(latest, previous) {
  const sonHarita = serpPositionByQuery(latest);
  const oncekiHarita = serpPositionByQuery(previous);
  const sonRanked = Number(latest?.rankedCount) || 0;
  const sonTotal = Number(latest?.totalQueries) || 0;
  const oncekiRanked = Number(previous?.rankedCount) || 0;
  const oncekiTotal = Number(previous?.totalQueries) || 0;

  if (sonHarita.size && oncekiHarita.size) {
    const ortak = [...oncekiHarita.keys()].filter((q) => sonHarita.has(q));
    const dusen = [...oncekiHarita.keys()].filter((q) => !sonHarita.has(q)).length;
    const giren = [...sonHarita.keys()].filter((q) => !oncekiHarita.has(q)).length;
    if (ortak.length) {
      return {
        basis: 'common_queries',
        queries: ortak.length,
        previousAvg: ortalama(ortak.map((q) => oncekiHarita.get(q))),
        currentAvg: ortalama(ortak.map((q) => sonHarita.get(q))),
        droppedCount: dusen,
        gainedCount: giren,
        previousRanked: oncekiRanked, previousTotal: oncekiTotal,
      };
    }
    // Ortak sorgu yok: iki koşu tamamen farklı sorgular ölçmüş.
    return {
      basis: null, queries: 0, previousAvg: null, currentAvg: null,
      droppedCount: dusen, gainedCount: giren,
      previousRanked: oncekiRanked, previousTotal: oncekiTotal,
      reason: 'no_common_query',
    };
  }

  // `results` yok (eski kayıt): yalnız payda AYNIYKEN kıyasla.
  const paydaAyni = sonRanked === oncekiRanked && sonTotal === oncekiTotal && sonRanked > 0;
  if (paydaAyni && typeof latest?.avgPosition === 'number' && typeof previous?.avgPosition === 'number') {
    return {
      basis: 'same_denominator',
      queries: sonRanked,
      previousAvg: Math.round(previous.avgPosition * 10) / 10,
      currentAvg: Math.round(latest.avgPosition * 10) / 10,
      droppedCount: 0, gainedCount: 0,
      previousRanked: oncekiRanked, previousTotal: oncekiTotal,
    };
  }
  return {
    basis: null, queries: 0, previousAvg: null, currentAvg: null,
    droppedCount: 0, gainedCount: 0,
    previousRanked: oncekiRanked, previousTotal: oncekiTotal,
    reason: 'coverage_changed',
  };
}

/**
 * SEO paketi özeti (#11): SERP rank trendi + teknik crawl. SAF. Geçmiş EN YENİ
 * önce (desc) beklenir; latest=[0], previous=[1] (trend için). Hiç veri yoksa null.
 * SERP pozisyonu DÜŞÜK = iyi → delta = previous − latest (pozitif = iyileşme/yukarı).
 * ⚠️ Trend artık ham `avgPosition` farkı DEĞİL: gerekçesi `serpKarsilastirmasi`da.
 */
export function buildSeoSummary({ serpRankHistory = [], technicalCrawl = null } = {}) {
  const checks = asArray(serpRankHistory).filter((c) => c && toDate(c.checkedAt));
  const latest = checks[0] || null;
  const previous = checks[1] || null;

  let serpRank = null;
  if (latest) {
    const cur = typeof latest.avgPosition === 'number' ? Math.round(latest.avgPosition * 10) / 10 : null;
    const comparison = previous ? serpKarsilastirmasi(latest, previous) : null;
    const delta = comparison && comparison.basis
      ? Math.round((comparison.previousAvg - comparison.currentAvg) * 10) / 10
      : null;
    let trend = 'flat';
    if (!previous) trend = 'new';
    else if (!comparison?.basis) trend = 'incomparable';
    else if (delta > 0.5) trend = 'up';
    else if (delta < -0.5) trend = 'down';
    serpRank = {
      avgPosition: cur,
      rankedCount: Number(latest.rankedCount) || 0,
      totalQueries: Number(latest.totalQueries) || 0,
      trend,
      delta,
      /* Trendin NASIL kurulduğu yanıtta taşınıyor: e-posta ve public rapor
         etiketi buradan yazılıyor, iki yerde ayrı kural yazılmıyor. */
      comparison,
      checkedAt: latest.checkedAt,
    };
  }

  const crawl = technicalCrawl && toDate(technicalCrawl.checkedAt) ? {
    brokenCount: Number(technicalCrawl.brokenCount) || 0,
    redirectCount: Number(technicalCrawl.redirectCount) || 0,
    duplicateCount: Number(technicalCrawl.duplicateCount) || 0,
    pagesCrawled: Number(technicalCrawl.results?.pagesCrawled) || null,
    checkedAt: technicalCrawl.checkedAt,
  } : null;

  if (!serpRank && !crawl) return null;
  return { available: true, serpRank, technicalCrawl: crawl };
}

export function buildPilotReport({
  tenant,
  metricsAsc = [],
  coaching = {},
  avgCompetitorScore = 0,
  clientGap = 0,
  completedActionCount = 0,
  serpRankHistory = [],
  technicalCrawl = null,
  now = new Date(),
} = {}) {
  const metrics = asArray(metricsAsc).filter((m) => toDate(m.scannedAt));
  const baseline = metrics[0] || null;
  const current = metrics[metrics.length - 1] || null;
  const scanCount = metrics.length;

  const baselineScore = baseline ? round(baseline.score) : null;
  const currentScore = current ? round(current.score) : null;
  const hasComparison = Boolean(baseline && current && baseline !== current);

  /* ⚠️⚠️ SORGU SETİ DEĞİŞTİYSE TABAN → GÜNCEL FARKI KIYASLANAMAZ (08-28).
     Genel skor, o taramada SORULAN sorguların ortalamasıdır; set değişince iki
     sayı farklı sorulara verilen cevapları özetler ve farkları anlamsızdır.
     Motor seti için zaten kurulmuş olan kural (`commonEngines`) sorgu setinde
     hiç kurulmamıştı; `detectQuerySetDrift` yazılmıştı ama bu raporda
     çağrılmıyordu.
     ⚠️ `detectQuerySetDrift` YENİ→ESKİ sıra bekliyor (metricsAsc'in tersi) ve
        ikinci argüman olarak GÜNCEL metriğin kendi sorgu seti veriliyor: burada
        sorulan soru "tracked liste kaydı mı" değil, "taban ve güncel AYNI
        soruları mı sordu" (`seriesChanged`). */
  const querySetDrift = hasComparison
    ? detectQuerySetDrift([...metrics].reverse(), [...metricQuerySet(current)])
    : null;
  const querySetChanged = Boolean(querySetDrift?.seriesChanged);

  /* ⚠️⚠️ ALGILAYICI SÜRÜMÜ DE AYNI KAPIDA (2026-08-28 gerileme bulgusu).
     `ALGILAYICI_SURUMU` aynı gün v1'den v2'ye çıktı; v1 ile ölçülmüş bir tabanı
     v2 ölçümüyle kıyaslamak sahte DÜŞÜŞ üretiyor (marka algılaması değişti, site
     değişmedi). Bu rapor giriş gerektirmeyen public linke ve haftalık e-postaya
     gidiyor, yani yanlış sayı doğrudan müşterinin müşterisine ulaşıyor.
     ⚠️ Sorgu setiyle AYNI kapı, çünkü sonuç aynı: iki sayı aynı şeyi ölçmüyor.
     ⚠️ `kiyaslanabilirNeden` raporda taşınıyor: "kıyaslanamaz" demek yetmiyor,
        okuyanın NEDEN olduğunu görmesi lazım (motor seti mi, sorgu seti mi,
        algılayıcı mı). */
  const algilayici = hasComparison
    ? algilayiciAyni(baseline?.protokol, current?.protokol)
    : { ayni: true, sebep: null };
  const detectorChanged = hasComparison && !algilayici.ayni;

  const kiyaslanamaz = querySetChanged || detectorChanged;
  const scoreComparable = hasComparison ? !kiyaslanamaz : null;
  const kiyaslanabilirNeden = !hasComparison
    ? null
    : (querySetChanged
      ? 'sorgu seti taban taramasından bu yana değişti'
      : (detectorChanged ? algilayici.sebep : null));
  const lift = (baselineScore !== null && currentScore !== null && !kiyaslanamaz)
    ? round(currentScore - baselineScore)
    : null;

  // Ölçüm bütünlüğü: motor seti taramalar arası değişirse havuz % KIYASLANAMAZ
  // (yeni motor eklenir / biri kota-hatasıyla düşer). before/after'ı yalnız her iki
  // taramada da ölçülen motorların kesişiminde de kıyasla (apples-to-apples).
  const commonEngines = hasComparison ? compareCommonEngines(baseline, current) : null;

  const { wins: queryWins, newlyTracked } = hasComparison
    ? computeQueryWins(baseline, current)
    : { wins: [], newlyTracked: [] };

  // Hâlâ kaybedilen sorgular: tek tarama olsa bile anlamlı (şu anki durum).
  const queryLosses = current ? computeQueryLosses(current, baseline) : [];

  const assetTypes = new Set(asArray(tenant?.assets).map((a) => a.assetType));
  const assetsLive = assetTypes.has('JSON_LD') && assetTypes.has('LLMS_TXT');

  // İlk 7 gün hedefleri — mevcut sinyallerden türetilir (hepsi ölçülebilir).
  const firstWeekGoals = [
    goal(
      'first_scan',
      'İlk AI görünürlük taraması tamamlandı',
      scanCount >= 1 ? 'done' : 'todo',
      scanCount >= 1 ? `Taban skor %${baselineScore}.` : 'Tenant ekranından ilk taramayı başlatın.'
    ),
    goal(
      'injector_live',
      'Injector kuruldu (JSON-LD + llms.txt yayında)',
      assetsLive ? 'done' : 'todo',
      assetsLive ? 'Yapılandırılmış sinyaller canlı sitede.' : 'WordPress/Cloudflare kurulum değerleriyle injector’ı bağlayın.'
    ),
    goal(
      'content_actions',
      'Önerilen 3 içerik aksiyonu tamamlandı',
      completedActionCount >= 3 ? 'done' : completedActionCount > 0 ? 'in_progress' : 'todo',
      `${completedActionCount}/3 aksiyon tamamlandı.`
    ),
    goal(
      'second_scan',
      'İkinci tarama ile ölçüm doğrulandı',
      scanCount >= 2 ? 'done' : 'todo',
      scanCount >= 2 ? 'Değişim önce/sonra olarak karşılaştırılabiliyor.' : 'İçerik eklendikten sonra ikinci taramayı çalıştırın.'
    ),
    goal(
      'visibility_up',
      'AI görünürlük taban skorunun üstüne çıkıldı',
      lift !== null && lift > 0 ? 'done' : scanCount >= 2 ? 'in_progress' : 'todo',
      /* ⚠️ `lift === null` ARTIK İKİ AYRI ŞEY: "ikinci tarama yok" ve "sorgu
         seti değişti, kıyaslanamaz". İkisini aynı cümleye yıkmak, var olan
         ikinci taramayı yok saymak olurdu. */
      querySetChanged
        ? 'Sorgu seti taban taramasından bu yana değişti; taban ile güncel skor kıyaslanamaz. Aynı sorgu setiyle yeni bir tarama gerekiyor.'
        : lift === null ? 'İkinci tarama bekleniyor.' : lift > 0 ? `Görünürlük +${lift} puan.` : `Değişim ${lift} puan; içerik aksiyonlarına devam.`
    ),
  ];

  const goalsDone = firstWeekGoals.filter((g) => g.status === 'done').length;

  // "Şu 3 içeriği ekle, sonra tekrar tara" — koçluktan en öncelikli 3 aksiyon.
  const topActions = asArray(coaching?.actions)
    .filter((a) => !a.done) // tamamlanmamışlara odaklan (varsa done bilgisi)
    .slice(0, 3);
  const directive = {
    title: 'Şu 3 içeriği ekle, sonra tekrar tara',
    intro: topActions.length
      ? 'AI görünürlüğünü en hızlı artıracak 3 somut adım. Tamamlayıp tek bir tarama başlatın; etkiyi önce/sonra olarak ölçeceğiz.'
      : 'Şu an belirgin bir içerik açığı yok. Mevcut avantajı koruyun ve düzenli tarama ile takip edin.',
    actions: topActions.map((a) => ({
      title: a.title,
      how: a.how,
      why: a.why,
      targetQueries: asArray(a.targetQueries).slice(0, 5),
      effort: a.effort || 'medium',
    })),
    reScan: {
      cta: 'Atıf taramasını tekrar başlat',
      note: 'İçerikleri ekledikten sonra aynı sorgu setiyle yeniden tarayın; skor değişimi bu raporda görünür.',
    },
  };

  return {
    pilot: {
      tenantName: tenant?.name || '',
      businessType: tenant?.businessType || null,
      startedAt: tenant?.createdAt || null,
      dayNumber: dayNumber(tenant?.createdAt, now),
      windowDays: PILOT_WINDOW_DAYS,
    },
    successMetrics: {
      visibility: {
        baseline: baselineScore,
        current: currentScore,
        lift,
        /* `null` = kıyas yok (tek tarama); `false` = kıyas VAR ama kıyaslanamaz.
           Metin katmanı (e-posta + public rapor) bu ikisini ayrı yazıyor. */
        comparable: scoreComparable,
        /* ⚠️ Sebep kodu MAKİNE OKUNUR, metin AYRI: panel ve e-posta koda göre
           dallanabilsin, kullanıcı cümleyi okusun. Üç sebep de aynı kapıdan
           geçiyor (motor seti kardeş alanda, `beforeAfter.commonEngines`). */
        incomparableReason: querySetChanged
          ? 'query_set_changed'
          : (detectorChanged ? 'detector_changed' : null),
        incomparableNote: kiyaslanabilirNeden,
      },
      // ⚠️ null KORUNUYOR (gerekçe `nullableRound` başında): ölçülmemiş kıyas 0 değil.
      competitorGap: { current: nullableRound(clientGap), avgCompetitor: nullableRound(avgCompetitorScore) },
      queryWins: { count: queryWins.length, queries: queryWins.slice(0, 8) },
      /* Taban taramasında HİÇ ölçülmemiş sorgular: kazanım değil, "ilk ölçüm". */
      newlyTracked: { count: newlyTracked.length, queries: newlyTracked.slice(0, 8) },
      queryLosses: { count: queryLosses.length, queries: queryLosses.slice(0, 8) },
      scans: scanCount,
    },
    beforeAfter: {
      baseline: baseline ? { score: baselineScore, at: baseline.scannedAt } : null,
      current: current ? { score: currentScore, at: current.scannedAt } : null,
      deltaScore: lift,
      hasComparison,
      commonEngines,
      /* Sorgu seti kıyaslanabilirliği motor seti kıyasının yanında taşınıyor:
         iki ayrı "kıyaslanamaz" sebebi aynı yerden okunabilsin. */
      querySet: querySetDrift
        ? {
          comparable: !querySetChanged,
          changed: querySetChanged,
          baselineCount: baseline ? metricQuerySet(baseline).size : 0,
          /* ⚠️ İKİ SAYI AYNI ÇİFTTEN (08-28 denetim bulgusu). `currentCount`
             eskiden `querySetDrift.lastMeasuredCount`tan geliyordu; o değer
             `completeMetrics` süzgecinden geçmiş BAŞKA bir metriğe ait olabiliyor
             ve rapor iki farklı çiftin sayılarını yan yana yazıyordu. Artık
             ikisi de bu raporun KENDİ seçtiği çiftten okunuyor. */
          currentCount: current ? metricQuerySet(current).size : 0,
        }
        : null,
      /* ⚠️ Algılayıcı sürümü kıyasın ÜÇÜNCÜ ekseni; motor ve sorgu setinin
         yanında, aynı yerden okunabilsin. */
      algilayici: hasComparison
        ? { comparable: !detectorChanged, changed: detectorChanged, note: algilayici.sebep }
        : null,
    },
    firstWeekGoals,
    goalProgress: { done: goalsDone, total: firstWeekGoals.length },
    directive,
    // SEO paketi (#11): SERP rank trendi + teknik crawl özeti (veri yoksa null).
    seo: buildSeoSummary({ serpRankHistory, technicalCrawl }),
  };
}

export default { buildPilotReport, buildSeoSummary };
