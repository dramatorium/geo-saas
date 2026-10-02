import env from '../../config/env.js';
import { buildSourceGapAnalysis, sourceDomain } from '../citation/sourceGap.js';
import { buildOffSiteStrategy } from '../citation/offSiteSources.js';
import { buildVolumeIndex, estimateVolume, rankQueriesByRoi } from './queryVolume.js';
import { summarizeAnswerQuality } from '../citation/answerQuality.js';
import { summarizeFactuality } from '../citation/factCheck.js';
import { analyzeFanOutCoverage } from '../citation/queryFanOut.js';
import { buildContentBrief } from '../content/contentBrief.js';
import { buildPersonaCoverage } from '../citation/personas.js';
import { assessPower } from '../citation/power.js';
import { buildFunnelBreakdown } from '../citation/queryFunnel.js';
import { buildCtrOpportunities } from '../gsc/opportunity.js';

const LOW_VISIBILITY_THRESHOLD = 25;
const QUERY_FAIL_THRESHOLD = 0.34;
const QUERY_WIN_THRESHOLD = 0.67;

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function pct(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  return Math.round(value);
}

function scoreTone(score) {
  if (score >= 67) return 'good';
  if (score >= 34) return 'warning';
  return 'critical';
}

function normalizeQueryStats(metric) {
  const runs = asArray(metric?.selfMentions?.runs);
  const byQuery = new Map();

  for (const run of runs) {
    const query = String(run?.query || '').replace(/\s+/g, ' ').trim();
    if (!query) continue;

    const current = byQuery.get(query) || {
      query,
      totalRuns: 0,
      mentioned: 0,
      cited: 0,
      visible: 0,
      competitors: {},
      engines: {},
      engineVisible: {},
    };

    current.totalRuns += 1;
    const gorundu = Boolean(run?.visible || run?.mentioned || run?.cited);
    if (run?.mentioned) current.mentioned += 1;
    if (run?.cited) current.cited += 1;
    if (gorundu) current.visible += 1;
    /* ⚠️⚠️ MOTOR BAŞINA GÖRÜNÜRLÜK (2026-10-02). `engines` yalnız KOŞU SAYISI
       tutuyordu, yani "bu sorgu hangi motorda sorulmuş" sorusuna cevap veriyordu
       ama "hangisinde görünmedin" sorusuna vermiyordu. Panelin İçerik Fırsatları
       tablosundaki "Hedef motor" sütunu tam bu yüzden sabit `—` basıyordu.
       ⚠️ İKİ SAYAÇ BİRDEN: toplam + görünen. Oranı panel kurmasın diye ikisi de
          taşınıyor; tek sayı gönderseydik "3 koşudan kaçında" bilgisi kaybolurdu. */
    if (run?.engine) {
      const motor = String(run.engine);
      current.engines[motor] = (current.engines[motor] || 0) + 1;
      if (gorundu) current.engineVisible[motor] = (current.engineVisible[motor] || 0) + 1;
    }

    for (const competitor of asArray(run?.competitors)) {
      const name = String(competitor || '').trim();
      if (name) current.competitors[name] = (current.competitors[name] || 0) + 1;
    }

    byQuery.set(query, current);
  }

  return [...byQuery.values()]
    .map((item) => {
      const visibilityRate = item.totalRuns ? item.visible / item.totalRuns : 0;
      const mentionRate = item.totalRuns ? item.mentioned / item.totalRuns : 0;
      const citationRate = item.totalRuns ? item.cited / item.totalRuns : 0;
      return {
        ...item,
        visibilityRate,
        mentionRate,
        citationRate,
        score: pct(visibilityRate * 100) ?? 0,
        topCompetitors: Object.entries(item.competitors)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([name, count]) => ({ name, count })),
        /* Bu sorgunun sorulduğu her motor: kaç koşuda soruldu, kaçında görüldün.
           Sıra EN KÖTÜDEN iyiye (görünürlük oranı artan): panel ilk sıradakini
           "hedef motor" diye yazıyor, yani müşteri en çok nerede kaybettiğini
           görüyor. Eşitlikte çok sorulan önde (daha güvenilir ölçüm). */
        engineBreakdown: Object.entries(item.engines)
          .map(([engine, runs]) => {
            const visible = item.engineVisible[engine] || 0;
            return { engine, runs, visible, visibilityRate: runs ? visible / runs : 0 };
          })
          .sort((a, b) => a.visibilityRate - b.visibilityRate || b.runs - a.runs),
      };
    })
    .sort((a, b) => a.score - b.score || b.totalRuns - a.totalRuns);
}

function topCompetitorsFromMetric(metric, scannedCompetitors) {
  const fromRuns = Object.entries(metric?.competitorMentions || {})
    .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
    .slice(0, 5)
    .map(([name, count]) => ({ name, count: Number(count || 0) }));

  if (fromRuns.length) return fromRuns;

  return asArray(scannedCompetitors)
    .filter((competitor) => typeof competitor.baselineScore === 'number')
    .sort((a, b) => b.baselineScore - a.baselineScore)
    .slice(0, 5)
    .map((competitor) => ({ name: competitor.name, count: competitor.baselineScore }));
}

function addReason(reasons, code, severity, title, evidence, explanation) {
  reasons.push({ code, severity, title, evidence, explanation });
}

/**
 * ⚠️⚠️ `code` AKSIYONUN KALICI KIMLIGI, metin degil. Iki yer ona bagli:
 *    1) `controllers/insightsController.js` → `createActionKey` ilerlemeyi
 *       (yapildi/yapilmadi) bu koda gore esliyor. Eskiden anahtar
 *       title+how+targetQueries HASH'iydi; metin LLM ile uretilir hale gelince
 *       her uretimde anahtar degisir ve kullanicinin "yapildi" isareti silinirdi.
 *    2) `services/insights/actionWriter.js` LLM'in SECEBILECEGI aksiyonlari bu
 *       kod kumesiyle sinirliyor, yani model yeni bir is TURU uyduramiyor.
 * ⚠️ Kod bir kez yayina cikinca DEGISTIRILEMEZ: degistirmek o aksiyonun tum
 *    `ActionProgress` gecmisini kopartir.
 */
function addAction(actions, code, priority, title, why, how, options = {}) {
  actions.push({
    code,
    priority,
    title,
    why,
    how,
    targetQueries: asArray(options.targetQueries).slice(0, 5),
    suggestedSections: asArray(options.suggestedSections).slice(0, 6),
    expectedImpact: options.expectedImpact || 'Bir sonraki taramada anılma ihtimalini artırır; garanti edilmez.',
    effort: options.effort || 'medium',
  });
}

function suggestedSectionsForQueries(tenant, failingQueries) {
  const businessType = tenant.businessType || 'işletme';
  const queries = failingQueries.map((item) => item.query).slice(0, 3);
  if (!queries.length) {
    return [
      `${businessType} hizmet kapsamı ve hizmet verilen bölgeler`,
      'Sık sorulan sorular ve net cevaplar',
      'Müşteri sonuçları, yorumlar ve güven sinyalleri',
    ];
  }

  return queries.flatMap((query) => [
    `"${query}" aramasını doğrudan cevaplayan H2 bölümü`,
    `${businessType} için karar kriterleri: fiyat, hız, güven, teslimat`,
  ]).slice(0, 6);
}

export function buildCitationCoaching({
  tenant,
  metric,
  competitors = [],
  clientScore = 0,
  avgCompetitorScore = 0,
  clientGap = 0,
  gscSearchPerformance = null,
} = {}) {
  const queryStats = normalizeQueryStats(metric);
  const failingQueries = queryStats.filter((item) => item.visibilityRate < QUERY_FAIL_THRESHOLD);
  const winningQueries = queryStats.filter((item) => item.visibilityRate >= QUERY_WIN_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const topCompetitors = topCompetitorsFromMetric(metric, competitors);
  const sourceGap = buildSourceGapAnalysis({ metric, tenant, competitors });
  // A1, off-site GEO oyun kitabı: alıntı kaynaklarını Reddit/Wikipedia/YouTube/haber
  // gibi türlere sınıfla → markanın görünmediği yüksek-değerli kaynaklar için aksiyon planı.
  const offSiteStrategy = buildOffSiteStrategy({
    sourceDomains: sourceGap.sourceDomains,
    runs: Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [],
    tenantDomain: sourceDomain(tenant?.url),
  });
  // Sorgu hunisi (#4): hangi satın alma aşamasında görünmüyorsun? Kalıcı LLM
  // etiketi (Tenant.queryFunnelMap) varsa onu, yoksa heuristiği kullanır (saf).
  let funnelDomain = '';
  try { funnelDomain = new URL(tenant?.url).hostname.replace(/^www\./, ''); } catch { /* url yok/bozuk */ }
  const funnel = buildFunnelBreakdown({
    trackedQueries: asArray(tenant?.trackedQueries),
    queryStats,
    funnelMap: tenant?.queryFunnelMap,
    brandName: tenant?.name,
    domain: funnelDomain,
    // GSC gerçek aramaları → marka talebi (Karar) aşamasını gerçek veriyle doldurur (#10).
    gscSearchPerformance,
  });
  // CTR-açığı fırsat radarı (#6): GSC searchPerformance varsa "hızlı kazanım"
  // sorgularını skorlar (pozisyon ~5-15 + yüksek gösterim + beklenenin altında CTR).
  // GSC bağlı değilse boş → aksiyon/blok üretilmez (tamamen sessiz).
  const googleOpportunity = buildCtrOpportunities(gscSearchPerformance);
  // B1, sorgu hacmi proxy'si (GSC gösterimi): aksiyonları ROI = hacim × boşluk ile
  // önceliklendir. GSC bağlı değilse index boş → estVolume null, roiPriority boş (sessiz).
  const volumeIndex = buildVolumeIndex(gscSearchPerformance);
  const roiPriority = rankQueriesByRoi(
    failingQueries.map((item) => ({ query: item.query, visibilityRate: item.visibilityRate })),
    volumeIndex,
  ).filter((item) => item.estVolume != null).slice(0, 6);
  // D2, query fan-out: en zayıf sorgunun alt-sorularını çıkar + markanın bilinen
  // içeriği (FAQ + hizmetler + tracked) bunları kapsıyor mu (alt-soru içerik boşluğu).
  const fanOutCorpus = [
    asArray(tenant?.faqItems).map((f) => `${f?.question || ''} ${f?.answer || ''}`).join(' '),
    asArray(tenant?.services).map((s) => `${s?.name || ''} ${s?.description || ''}`).join(' '),
    asArray(tenant?.trackedQueries).join(' '),
    winningQueries.map((w) => w.query).join(' '),
  ].filter(Boolean).join(' ');
  const fanOutSector = tenant?.businessType || asArray(tenant?.industryKeywords)[0] || '';
  const fanOut = failingQueries.length
    ? analyzeFanOutCoverage(failingQueries[0].query, fanOutCorpus, { sector: fanOutSector, city: tenant?.city || '' })
    : null;
  // G3, fan-out kapsamasını eyleme dönük SAYFA İSKELETİNE çevir (topic-cluster brief).
  const contentBrief = fanOut
    ? buildContentBrief(failingQueries[0].query, { sector: fanOutSector, city: tenant?.city || '', coverage: fanOut })
    : null;
  /* ⚠️⚠️ AKSİYON BLOĞUNUN ÜSTÜNE TAŞINDI (08-17). Bu iki ölçüm eskiden yalnız
     dönüş nesnesinin İÇİNDE hesaplanıyordu, yani panele gidiyor ama hiçbir
     aksiyona dönüşmüyordu: ölçüyorduk, söylemiyorduk. Aksiyon havuzu 11'den
     15'e çıkarılırken buradaki dördü de MEVCUT ama kullanılmayan sinyallerden
     türetildi; hiçbiri yeni bir ölçüm uydurmuyor. */
  const factuality = summarizeFactuality(
    Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [],
  );
  const personaCoverage = buildPersonaCoverage(
    fanOutSector,
    asArray(tenant?.trackedQueries),
    { city: tenant?.city || '' },
  );

  const reasons = [];
  const actions = [];

  const faqCount = asArray(tenant?.faqItems).length;
  const sameAsCount = asArray(tenant?.sameAsLinks).length;
  const assets = asArray(tenant?.assets);
  const assetTypes = new Set(assets.map((asset) => asset.assetType));
  const hasJsonLd = assetTypes.has('JSON_LD');
  const hasLlmsTxt = assetTypes.has('LLMS_TXT');
  const contentScore = typeof tenant?.semanticSimilarityScore === 'number'
    ? tenant.semanticSimilarityScore
    : null;
  const contentScorePct = contentScore === null ? null : Math.round(contentScore * 100);
  const confidence = metric?.selfMentions?.confidence || null;
  const confidenceBand = confidence
    && typeof confidence.scoreLow === 'number'
    && typeof confidence.scoreHigh === 'number'
    ? Math.max(0, Math.round(confidence.scoreHigh - confidence.scoreLow))
    : null;

  if (!metric) {
    addReason(
      reasons,
      'no_scan',
      'critical',
      'Henüz ölçüm yok',
      'Bu site için tamamlanmış atıf taraması bulunamadı.',
      'Neden alıntılanmadığınızı söylemek için önce aynı marka-nötr sorgularla bir AI görünürlük taraması gerekir.'
    );
    addAction(
      actions,
      'ilk_tarama',
      'high',
      'İlk atıf taramasını çalıştır',
      'Koçluk katmanı gerçek tarama verisi olmadan güvenilir öneri üretemez.',
      'Tenant ekranındaki "Atıf taraması başlat" butonunu çalıştırın; sonuç gelince bu liste sorgu bazında dolacaktır.',
      { effort: 'low', expectedImpact: 'Önce ölçüm zemini oluşur; sonrasında doğru içerik boşlukları görünür.' }
    );
  }

  if (metric && clientScore < LOW_VISIBILITY_THRESHOLD) {
    addReason(
      reasons,
      'low_visibility',
      'critical',
      'AI yanıtlarında marka görünürlüğü düşük',
      /* ⚠️ `avgCompetitorScore` NULL GELEBİLİR (08-15): rakip ATIF ölçümü koşmayan
         pakette (SEO Paketi) kıyas yok. Eski satır `?? 0` ile "rakip
         ortalaması %0" yazıyordu, yani hiç yapılmamış bir ölçümü sayıya
         çeviriyordu. Varsayılan hâlâ 0 (parametre imzası): sayı veren çağıranlar
         için davranış aynı. */
      avgCompetitorScore === null
        ? `Mevcut görünürlük %${pct(clientScore) ?? 0}. Rakip ortalaması bu ölçümde yok.`
        : `Mevcut görünürlük %${pct(clientScore) ?? 0}; rakip ortalaması %${pct(avgCompetitorScore) ?? 0}.`,
      'AI motorları cevap üretirken markayı yeterince güçlü bir kaynak/varlık olarak seçmiyor.'
    );
  }

  if (metric && clientGap < 0 && topCompetitors.length) {
    addReason(
      reasons,
      'competitor_pressure',
      'warning',
      'Rakipler aynı niyette daha baskın',
      `Öne çıkan rakipler: ${topCompetitors.map((item) => item.name).join(', ')}.`,
      'Rakip adları aynı sorgu kümelerinde daha sık geçtiği için cevaplarda sizin yerinizi alıyor.'
    );
  }

  if (failingQueries.length) {
    addReason(
      reasons,
      'failed_queries',
      'critical',
      'Bazı satın alma niyetlerinde hiç görünmüyorsunuz',
      failingQueries.slice(0, 3).map((item) => `%${item.score}: ${item.query}`).join(' | '),
      'Bu sorgular doğrudan hizmet talebine yakın; sayfa içeriği ve llms.txt bu soruları net cevaplamalı.'
    );
  }

  if (sourceGap.gaps.length) {
    addReason(
      reasons,
      'source_gap',
      'critical',
      'AI motorları başka kaynakları seçiyor',
      sourceGap.gaps.slice(0, 3).map((gap) => gap.message).join(' | '),
      'Bu sorgularda marka görünmezken rakip veya üçüncü taraf kaynaklar referans alınıyor; otorite ve kaynak erişimi boşluğu var.'
    );
  }

  if (contentScore !== null && contentScore < env.CONTENT_GAP_THRESHOLD) {
    addReason(
      reasons,
      'content_gap',
      'warning',
      'Rakiplerle anlamsal içerik örtüşmesi düşük',
      `İçerik örtüşmesi %${contentScorePct}; eşik %${Math.round(env.CONTENT_GAP_THRESHOLD * 100)}.`,
      'Rakiplerin AI tarafından kullanılan konu/kavram alanında daha fazla sonucu var.'
    );
  }

  if (faqCount < 4) {
    addReason(
      reasons,
      'thin_faq',
      'warning',
      'SSS kapsamı zayıf',
      `Mevcut FAQ sayısı: ${faqCount}.`,
      'AI cevapları kısa, net ve soru-cevap formatındaki bilgileri kolayca kullanır.'
    );
  }

  if (sameAsCount < 2) {
    addReason(
      reasons,
      'weak_entity',
      'warning',
      'Entity bağlantıları eksik',
      `Bağlı profil sayısı: ${sameAsCount}.`,
      'sameAs profilleri markanın gerçek işletme kimliğini farklı kaynaklarda bağlar.'
    );
  }

  if (typeof tenant?.googleRating !== 'number') {
    addReason(
      reasons,
      'missing_reviews',
      'info',
      'Google yorum sinyali bağlı değil',
      'Google puanı veya yorum sayısı yok.',
      'Yerel işletmelerde yorum/puan sinyali güven ve tercih gerekçesi sağlar.'
    );
  }

  if (!hasJsonLd || !hasLlmsTxt) {
    addReason(
      reasons,
      'missing_assets',
      'critical',
      'Üretilen varlıklar eksik',
      `JSON-LD: ${hasJsonLd ? 'var' : 'yok'}, llms.txt: ${hasLlmsTxt ? 'var' : 'yok'}.`,
      'Injector çalışsa bile eksik varlıklar AI motorlarına yeterli yapılandırılmış sinyal vermez.'
    );
  }

  if (confidenceBand !== null && (confidence?.n < 12 || confidenceBand >= 35)) {
    addReason(
      reasons,
      'measurement_uncertain',
      'info',
      'Ölçüm güven aralığı geniş',
      `Wilson 95% aralığı: %${Math.round(confidence.scoreLow)}-%${Math.round(confidence.scoreHigh)} (n=${confidence.n}).`,
      'AI cevapları değişken olduğu için birkaç tarama sonrası kararlar daha güvenilir hale gelir.'
    );
  }

  if (failingQueries.length) {
    addAction(
      actions,
      'niyet_icerik_blogu',
      'high',
      'Görünmediğiniz sorgular için niyet odaklı içerik bloğu ekle',
      'En büyük kayıp, marka-nötr satın alma sorgularında oluşuyor.',
      'Ana hizmet sayfasına veya ilgili kategori sayfasına bu sorguları doğrudan cevaplayan Türkçe bölümler ekleyin. Her bölümde hizmet alanı, teslimat/uygulama süreci, güven sinyali ve net iletişim çağrısı olsun.',
      {
        targetQueries: failingQueries.map((item) => item.query),
        suggestedSections: suggestedSectionsForQueries(tenant, failingQueries),
        expectedImpact: 'Bir sonraki taramada özellikle düşük skorlu sorgularda anılma ihtimalini artırır.',
        effort: 'medium',
      }
    );
  }

  if (topCompetitors.length && clientGap < 0) {
    addAction(
      actions,
      'guven_sinyali',
      'high',
      'Rakiplerin geçtiği cevaplara karşı güven sinyali ekle',
      'AI cevapları rakipleri tercih ediyorsa sizin sayfanızda karşılaştırılabilir güven sinyali azdır.',
      'Sayfaya gerçek müşteri yorumları, hizmet verilen mahalle/ilçe bilgileri, portfolyo örnekleri, garanti/süreç açıklaması ve işletme profillerine bağlantılar ekleyin.',
      {
        suggestedSections: [
          'Neden bizi tercih ediyorlar?',
          'Hizmet verilen bölgeler',
          'Gerçek müşteri yorumları',
          'İş örnekleri ve süreç',
        ],
        expectedImpact: 'AI motorlarının cevap gerekçesi olarak kullanabileceği güven sinyali sayısını artırır.',
        effort: 'medium',
      }
    );
  }

  if (sourceGap.opportunities.length) {
    const domains = sourceGap.opportunities.slice(0, 5).map((item) =>
      `${item.domain} (${item.gapCount} kaynak seçimi)`);
    addAction(
      actions,
      'otorite_kaynaklari',
      'high',
      'AI’ın kullandığı otorite ve dizin kaynaklarında yer alın',
      `AI cevaplarında sizi göstermeyen sorgularda şu bağımsız kaynaklar seçiliyor: ${domains.join(', ')}.`,
      'Bu kaynakların işletme profili, sektör dizini, editoryal liste veya kaynak gösterme koşullarını inceleyin. Uygunsa doğrulanabilir işletme bilgileriyle profil/mention kazanın; alakasız veya ücretli spam backlink satın almayın.',
      {
        targetQueries: sourceGap.gaps.map((gap) => gap.query),
        suggestedSections: sourceGap.opportunities.slice(0, 5)
          .map((item) => `${item.domain} için doğrulanabilir işletme profili / editoryal kaynak`),
        expectedImpact: 'AI motorlarının zaten kullandığı üçüncü taraf kaynaklarda marka otoritesi ve kaynak gösterilme ihtimali artar.',
        effort: 'medium',
      }
    );
  }

  if (googleOpportunity.opportunities.length) {
    /* ⚠️ BU BLOKTAKİ METİNLERDE UZUN TİRE (U+2014) YOK, BİLEREK. Koçluk metni
       yalnız panelde kalmıyor: WP eklentisinin Copilot kartı aynı yükü çekip
       müşterinin yönetim ekranında gösteriyor ve "editör yapılacakları"
       oradan kopyalanıp sayfa metnine giriyor. Uzun tire bu depoda yasak;
       ayırıcı olarak noktalı virgül kullanılıyor.
       Nöbetçi: test/musteri-ciktisi-uzun-tire.test.js */
    const top = googleOpportunity.opportunities.slice(0, 5);
    addAction(
      actions,
      'google_ctr_firsati',
      'high',
      'Google fırsatı: hazır sıralamada tıklama kazan',
      `Şu sorgularda zaten ilk sayfada sıradasınız ama beklenenin altında tıklanıyorsunuz (toplam ~${Math.round(googleOpportunity.summary.totalPotentialClicks)} potansiyel ek tıklama): ${top.map((o) => `"${o.query}" (poz. ${Math.round(o.position)}, %${(o.ctr * 100).toFixed(1)} CTR)`).join(', ')}.`,
      'Bu sorguların hedef sayfalarında başlık (title) ve meta açıklamayı arama niyetine göre yeniden yazın; net fayda + çağrı ekleyin, FAQ/HowTo schema ile zengin sonuç kazanın. Sıralama zaten var; CTR’yi yükseltmek hızlı ve düşük risklidir.',
      {
        targetQueries: top.map((o) => o.query),
        expectedImpact: 'Mevcut sıralamada CTR’yi beklenen seviyeye çekmek kısa vadede ek organik tıklama getirebilir (tahmin, garanti değil).',
        effort: 'low',
      }
    );
  }

  if (faqCount < 6) {
    addAction(
      actions,
      'sss_genislet',
      'medium',
      'SSS bölümünü AI cevap formatına göre genişlet',
      'FAQPage ve kısa cevaplar AI özetlerine kolay girer.',
      'En az 6-8 soru-cevap ekleyin. Sorular fiyat, hizmet bölgesi, teslimat/uygulama süresi, acil talep, güvence ve iletişim niyetlerini kapsasın. Cevaplar uydurma fiyat/saat içermesin.',
      {
        targetQueries: failingQueries.map((item) => item.query),
        suggestedSections: ['Fiyat nasıl belirlenir?', 'Hangi bölgelere hizmet veriyorsunuz?', 'Acil taleplerde süreç nasıl işler?'],
        effort: 'low',
      }
    );
  }

  if (sameAsCount < 3) {
    addAction(
      actions,
      'entity_baglari',
      'medium',
      'Marka/entity bağlarını güçlendir',
      'AI motorları işletmenin aynı varlık olduğunu farklı profillerden doğrular.',
      'Instagram, Facebook, LinkedIn, Google Business Profile ve varsa sektör dizin profil linklerini sitede görünür yapın; sistem bunları sameAs içine taşısın.',
      { effort: 'low', expectedImpact: 'Marka kimliği ve güven sinyali güçlenir.' }
    );
  }

  if (contentScore !== null && contentScore < env.CONTENT_GAP_THRESHOLD) {
    addAction(
      actions,
      'konu_ortusmesi',
      'medium',
      'Rakiplerle düşük örtüşen konu alanlarını tamamla',
      'Semantik skor, rakiplerin kapsadığı bazı kavramların sizin içerikte zayıf kaldığını gösteriyor.',
      'Rakiplerin sık geçtiği hizmet, bölge, malzeme/ürün, teslimat ve güven başlıklarını kendi gerçek teklifinizle açıklayan paragraflar ekleyin.',
      {
        suggestedSections: ['Hizmet kapsamı', 'Bölgesel uygunluk', 'Kullanılan ürün/malzeme', 'Garanti ve süreç'],
        effort: 'medium',
      }
    );
  }

  if (!hasJsonLd || !hasLlmsTxt) {
    addAction(
      actions,
      'injector_dogrula',
      'high',
      'Injector ve varlık yayınını doğrula',
      'AI motorlarının göreceği JSON-LD ve llms.txt yayında değilse içerik gücü tam taşınmaz.',
      'Paneldeki WordPress/Cloudflare kurulum değerleriyle siteyi bağlayın; ardından kaynak kodda "Okami" JSON-LD ve /llms.txt çıktısını kontrol edin.',
      { effort: 'low', expectedImpact: 'Teknik sinyalin canlı sitede görünmesini sağlar.' }
    );
  }

  if (confidenceBand !== null && (confidence?.n < 12 || confidenceBand >= 35)) {
    addAction(
      actions,
      'ikinci_olcum',
      'low',
      'Karar vermeden önce ikinci ölçümü al',
      'AI cevapları oynaktır; tek ölçüm bazen yanıltıcı olabilir.',
      'İçerik değişikliğinden önce veya hemen sonra aynı sorgu setiyle bir tarama daha başlatın; güven aralığı daraldıkça aksiyonları daha sert önceliklendirin.',
      { effort: 'low', expectedImpact: 'Yanlış pozitif/negatif karar riskini düşürür.' }
    );
  }

  /* ══════ 08-17'de eklenen dört aksiyon ══════
     Hepsi ZATEN ÖLÇÜLEN ama bugüne kadar aksiyona çevrilmemiş sinyallerden
     türüyor. Havuz 11 -> 15. Yeni ölçüm uydurulmadı; kapalı dünya bozulmuyor.
     Gerekçe: havuz küçük olduğu için model taramadan taramaya benzer liste
     üretiyordu (kullanıcı: "aynı şeyleri tekrarlamıyor değil mi?"). */

  /* ⚠️⚠️ EN SERT AKSİYON, EN UZUN SÜRE SESSİZ KALMIŞ OLANI. `factuality` her
     taramada hesaplanıp panele gidiyordu ama hiçbir aksiyona dönmüyordu: AI
     motorları işletme hakkında YANLIŞ BİLGİ veriyorsa kullanıcıya "şunu düzelt"
     denmiyordu. Görünürlüğü artırmaktan önce gelir; yanlış bilgiyle görünmek
     görünmemekten kötüdür. */
  if (factuality.alarm && factuality.flaggedRuns > 0) {
    const ornek = factuality.sample;
    addAction(
      actions,
      'yanlis_bilgi_duzelt',
      'high',
      'AI cevaplarındaki yanlış bilgiyi düzelt',
      `Ölçülen ${factuality.measuredRuns} cevabın ${factuality.flaggedRuns} tanesinde işletmeniz hakkında hatalı bilgi işareti var${ornek?.message ? `: ${ornek.message}` : '.'}`,
      'Doğru bilgiyi sitenizde tek ve net bir yerde yazın (iletişim, hizmet kapsamı, çalışma saatleri, kuruluş yılı), JSON-LD ile işaretleyin ve llms.txt içine alın. AI motorları çelişkili kaynak bulduğunda eskisini tekrarlamaya devam eder.',
      {
        effort: 'medium',
        expectedImpact: 'Yanlış bilginin tekrarlanma ihtimalini düşürür; motorların ne zaman güncelleyeceği garanti edilemez.',
        suggestedSections: factuality.flagTypes.slice(0, 4).map((f) => f.label),
      },
    );
  }

  /* Google puan/yorum sinyali: `missing_reviews` GEREKÇESİ vardı, aksiyonu yoktu. */
  if (typeof tenant?.googleRating !== 'number') {
    addAction(
      actions,
      'yorum_sinyali',
      'medium',
      'Google yorum ve puan sinyalini bağla',
      'Google puanı veya yorum sayısı ölçümde görünmüyor; AI cevapları tercih gerekçesi ararken bu sinyale bakıyor.',
      'Google İşletme Profilinizi doğrulayın, panelde bağlayın ve müşterilerden yorum isteyin. Puanı ve yorum sayısını sitenizde de yapısal veriyle (AggregateRating) yayınlayın.',
      { effort: 'low', expectedImpact: 'Güven sinyalini ölçülebilir hale getirir; skoru doğrudan yükselteceği garanti edilmez.' },
    );
  }

  /* Persona kapsaması: izlemediğin persona = göremediğin görünürlük açığı. */
  if (personaCoverage.missing.length) {
    addAction(
      actions,
      'persona_kapsami',
      'medium',
      'İzlenmeyen alıcı profillerinin sorgularını ekle',
      `${personaCoverage.total} alıcı profilinden ${personaCoverage.missing.length} tanesi hiç izlenmiyor, yani o kesimdeki görünürlüğünüz ölçülmüyor bile.`,
      `Şu profillerin sorgularını izleme listenize ekleyin: ${personaCoverage.missing.slice(0, 3).map((p) => `${p.label} (örn. "${p.suggestedQuery}")`).join('; ')}. Eklediğiniz sorgular bir sonraki taramada ölçülmeye başlar.`,
      {
        effort: 'low',
        expectedImpact: 'Ölçüm kapsamını genişletir; mevcut skoru doğrudan değiştirmez.',
        suggestedSections: personaCoverage.missing.slice(0, 4).map((p) => p.label),
      },
    );
  }

  /* Huni aşaması: hangi satın alma aşamasında görünmüyorsun. */
  const zayifAsama = asArray(funnel?.stages).find((s) => s.advice && s.queryCount > 0);
  if (zayifAsama) {
    addAction(
      actions,
      'huni_asamasi',
      'medium',
      `Satın alma hunisinde "${zayifAsama.label}" aşamasını güçlendir`,
      `${zayifAsama.label} aşamasında ${zayifAsama.queryCount} sorgudan ${zayifAsama.failingCount} tanesinde görünmüyorsunuz. ${zayifAsama.description}`,
      zayifAsama.advice,
      {
        effort: 'medium',
        targetQueries: asArray(zayifAsama.queries).map((q) => (typeof q === 'string' ? q : q?.query)).filter(Boolean).slice(0, 3),
      },
    );
  }

  if (!actions.length) {
    addAction(
      actions,
      'avantaji_koru',
      'low',
      'Mevcut avantajı koru ve tazelik sinyali ekle',
      'Mevcut ölçümde belirgin teknik veya içerik açığı görünmüyor.',
      'Ayda bir hizmet sayfalarını, FAQ cevaplarını ve llms.txt içeriğini gerçek yeni sonuçlarla güncelleyin.',
      { effort: 'low', expectedImpact: 'Görünürlük korunur ve eskiyen içerik riski azalır.' }
    );
  }

  const summary = reasons.length
    ? reasons.slice(0, 2).map((reason) => reason.title).join(' + ')
    : 'Belirgin bir alıntılanmama nedeni bulunmadı; düzenli ölçümle takip edin.';

  return {
    diagnosis: {
      title: 'Neden alıntılanmadınız?',
      summary,
      scoreTone: scoreTone(clientScore),
      reasons: reasons.slice(0, 6),
      confidence,
    },
    actions: actions
      .sort((a, b) => {
        const rank = { high: 0, medium: 1, low: 2 };
        return rank[a.priority] - rank[b.priority];
      })
      .slice(0, 6),
    failingQueries: failingQueries.slice(0, 6).map((item) => ({
      query: item.query,
      score: item.score,
      totalRuns: item.totalRuns,
      topCompetitors: item.topCompetitors,
      /* ⚠️ 2026-10-02: panelin "Hedef motor" sütunu buradan doluyor. Ölçüm hiç
         yoksa boş dizi gider ve panel `—` yazar; UYDURMA MOTOR ADI YAZILMAZ. */
      engineBreakdown: item.engineBreakdown,
      funnelStage: funnel.stageByQuery[item.query] || null,
      estVolume: estimateVolume(item.query, volumeIndex), // tahmini hacim (GSC proxy); yoksa null
    })),
    roiPriority,
    // KPI sayaçları (overview): taranan sorgu + atıf alınan sorgu (en güncel taramadan).
    queryCount: queryStats.length,
    citedQueryCount: queryStats.filter((item) => (item.cited || 0) > 0).length,
    winningQueries: winningQueries.map((item) => ({
      query: item.query,
      score: item.score,
      totalRuns: item.totalRuns,
    })),
    sourceGap,
    offSiteStrategy,
    // C2, yanıt-içi sıra + duygu (heuristik): "var/yok"un ötesinde nasıl anlatıldığın.
    answerQuality: summarizeAnswerQuality(Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : []),
    // D1, olgusal doğruluk: AI seni yanlış mı anlatıyor (doğrulanmış veriyle çelişki).
    factuality,
    // D2, en zayıf sorgunun fan-out alt-soru kapsaması (içerik boşluğu).
    fanOut,
    // G3, fan-out'tan üretilmiş içerik brief'i (yazılacak sayfa iskeleti).
    contentBrief,
    // G2, persona kapsaması: hangi alıcı-zihniyeti sorgularını izliyor/izlemiyorsun.
    personaCoverage,
    // Ölçüm gücü: mevcut n ile saptanabilir en küçük fark + 15 puan için gereken koşu (dürüst beklenti).
    measurementPower: metric?.selfMentions?.totalRuns
      ? assessPower((Number(metric.selfMentions.visibilityRate) || 0) * 100, metric.selfMentions.totalRuns, 15)
      : null,
    funnel,
    googleOpportunity,
  };
}

export default { buildCitationCoaching };
