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

/** Taban → güncel: yeni "kazanılan" sorgular (eskiden azınlık, şimdi çoğunluk). */
function computeQueryWins(baselineMetric, currentMetric) {
  const before = visibilityRateByQuery(baselineMetric);
  const after = visibilityRateByQuery(currentMetric);
  const wins = [];
  for (const [query, currentRate] of after) {
    const baseRate = before.get(query) ?? 0;
    if (currentRate >= WIN_RATE && baseRate < WIN_RATE) {
      wins.push({ query, baselineRate: round(baseRate), currentRate: round(currentRate) });
    }
  }
  return wins.sort((a, b) => (b.currentRate - b.baselineRate) - (a.currentRate - a.baselineRate));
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
      losses.push({ query, baselineRate: round(before.get(query) ?? 0), currentRate: round(currentRate) });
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
/**
 * SEO paketi özeti (#11): SERP rank trendi + teknik crawl. SAF. Geçmiş EN YENİ
 * önce (desc) beklenir; latest=[0], previous=[1] (trend için). Hiç veri yoksa null.
 * SERP pozisyonu DÜŞÜK = iyi → delta = previous − latest (pozitif = iyileşme/yukarı).
 */
export function buildSeoSummary({ serpRankHistory = [], technicalCrawl = null } = {}) {
  const checks = asArray(serpRankHistory).filter((c) => c && toDate(c.checkedAt));
  const latest = checks[0] || null;
  const previous = checks[1] || null;

  let serpRank = null;
  if (latest) {
    const cur = typeof latest.avgPosition === 'number' ? Math.round(latest.avgPosition * 10) / 10 : null;
    const prev = previous && typeof previous.avgPosition === 'number' ? previous.avgPosition : null;
    const delta = cur !== null && prev !== null ? Math.round((prev - cur) * 10) / 10 : null;
    let trend = 'flat';
    if (!previous) trend = 'new';
    else if (delta === null) trend = 'flat';
    else if (delta > 0.5) trend = 'up';
    else if (delta < -0.5) trend = 'down';
    serpRank = {
      avgPosition: cur,
      rankedCount: Number(latest.rankedCount) || 0,
      totalQueries: Number(latest.totalQueries) || 0,
      trend,
      delta,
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
  const lift = baselineScore !== null && currentScore !== null ? round(currentScore - baselineScore) : null;

  // Ölçüm bütünlüğü: motor seti taramalar arası değişirse havuz % KIYASLANAMAZ
  // (yeni motor eklenir / biri kota-hatasıyla düşer). before/after'ı yalnız her iki
  // taramada da ölçülen motorların kesişiminde de kıyasla (apples-to-apples).
  const commonEngines = baseline && current && baseline !== current
    ? compareCommonEngines(baseline, current)
    : null;

  const queryWins = baseline && current && baseline !== current
    ? computeQueryWins(baseline, current)
    : [];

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
      lift === null ? 'İkinci tarama bekleniyor.' : lift > 0 ? `Görünürlük +${lift} puan.` : `Değişim ${lift} puan; içerik aksiyonlarına devam.`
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
      visibility: { baseline: baselineScore, current: currentScore, lift },
      // ⚠️ null KORUNUYOR (gerekçe `nullableRound` başında): ölçülmemiş kıyas 0 değil.
      competitorGap: { current: nullableRound(clientGap), avgCompetitor: nullableRound(avgCompetitorScore) },
      queryWins: { count: queryWins.length, queries: queryWins.slice(0, 8) },
      queryLosses: { count: queryLosses.length, queries: queryLosses.slice(0, 8) },
      scans: scanCount,
    },
    beforeAfter: {
      baseline: baseline ? { score: baselineScore, at: baseline.scannedAt } : null,
      current: current ? { score: currentScore, at: current.scannedAt } : null,
      deltaScore: lift,
      hasComparison: Boolean(baseline && current && baseline !== current),
      commonEngines,
    },
    firstWeekGoals,
    goalProgress: { done: goalsDone, total: firstWeekGoals.length },
    directive,
    // SEO paketi (#11): SERP rank trendi + teknik crawl özeti (veri yoksa null).
    seo: buildSeoSummary({ serpRankHistory, technicalCrawl }),
  };
}

export default { buildPilotReport, buildSeoSummary };
