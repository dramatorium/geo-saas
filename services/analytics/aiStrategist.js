/**
 * AI Strateji Motoru — otonom ajanın "beyni".
 *
 * Kural/eşik bazlı re-boost yerine: tenant'ın GERÇEK görünürlük verisine
 * (anılmadığı sorgular, öne geçen rakipler, içerik-boşluğu, eksik varlıklar)
 * bakıp bir LLM ile TEŞHİS koyar ve HEDEFLİ optimizasyon aksiyonları (anahtar
 * kelime + konu) önerir. Açıklanabilir bir gerekçe döndürür.
 *
 * DİREKTİF: yalnız sağlanan veriye dayanır (uydurma yok). LLM hata verir veya
 * geçersiz JSON dönerse null döner -> ajan eski kurallı re-boost'a düşer.
 */

import prisma from '../db/prisma.js';
import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import logger from '../logger.js';

/** LLM JSON çıktısını katı şekilde ayrıştırır; hata -> null. */
function parseStrategyJson(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a === -1 || b === -1 || b <= a) return null;
  let obj;
  try {
    obj = JSON.parse(s.slice(a, b + 1));
  } catch {
    return null;
  }
  const clean = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .filter((x) => typeof x === 'string')
      .map((x) => x.replace(/\s+/g, ' ').trim())
      .filter((x) => x.length >= 2 && x.length <= 60)
      .slice(0, 8);
  const diagnosis = typeof obj.diagnosis === 'string' ? obj.diagnosis.trim().slice(0, 400) : '';
  const suggestedKeywords = clean(obj.suggestedKeywords);
  const focusTopics = clean(obj.focusTopics);
  const rationale = typeof obj.rationale === 'string' ? obj.rationale.trim().slice(0, 300) : '';
  if (!diagnosis || !suggestedKeywords.length) return null; // işe yarar bir strateji değil
  return { diagnosis, suggestedKeywords, focusTopics, rationale };
}

/** En güncel atıf taramasından sorgu-bazlı görünürlük + rakip sinyallerini çıkarır. */
function extractCitationSignals(metric) {
  const runs = Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [];
  const byQuery = {};
  for (const r of runs) {
    const q = r.query || '?';
    byQuery[q] = byQuery[q] || { total: 0, visible: 0 };
    byQuery[q].total += 1;
    if (r.visible || r.mentioned || r.cited) byQuery[q].visible += 1;
  }
  const failing = [];
  const winning = [];
  for (const [q, s] of Object.entries(byQuery)) {
    const rate = s.total ? s.visible / s.total : 0;
    if (rate < 0.34) failing.push(q);
    else if (rate >= 0.67) winning.push(q);
  }
  const topCompetitors = Object.entries(metric?.competitorMentions || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([n]) => n);
  return { failing, winning, topCompetitors };
}

export function boostReadyTargetPages(routes, failingQueries, max = 8) {
  const failingSet = new Set((Array.isArray(failingQueries) ? failingQueries : [])
    .map((query) => String(query || '').toLocaleLowerCase('tr')));
  return (Array.isArray(routes) ? routes : [])
    .filter((route) =>
      route?.boostEligible !== false &&
      route?.recommendedAction !== 'fix_index' &&
      failingSet.has(String(route?.query || '').toLocaleLowerCase('tr')))
    .slice(0, Math.max(1, Math.min(Number(max) || 8, 20)));
}

/**
 * Tenant için AI-destekli optimizasyon stratejisi üretir.
 * @returns {Promise<{diagnosis,suggestedKeywords,focusTopics,rationale}|null>}
 */
export async function decideStrategy(tenantId) {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return null;

    const [metric, competitors, gscConnection] = await Promise.all([
      prisma.citationMetric.findFirst({ where: { tenantId }, orderBy: { scannedAt: 'desc' } }),
      prisma.competitor.findMany({
        where: { tenantId, status: 'SCANNED', baselineScore: { not: null } },
        select: { name: true, baselineScore: true },
        orderBy: { baselineScore: 'desc' },
        take: 5,
      }),
      prisma.gscConnection.findUnique({ where: { tenantId } }),
    ]);

    const { failing, winning, topCompetitors } = extractCitationSignals(metric);
    const searchPerformance = gscConnection?.lastResult?.searchPerformance || {};
    const gscTopQueries = Array.isArray(searchPerformance.queries) ? searchPerformance.queries.slice(0, 8) : [];
    const gscLowCtr = Array.isArray(searchPerformance.lowCtr) ? searchPerformance.lowCtr.slice(0, 6) : [];
    const gscRoutes = Array.isArray(searchPerformance.targetRoutes) ? searchPerformance.targetRoutes : [];
    const targetPages = boostReadyTargetPages(gscRoutes, failing);
    const competitorAvg = competitors.length
      ? Math.round((competitors.reduce((a, c) => a + c.baselineScore, 0) / competitors.length))
      : null;
    const sim = typeof tenant.semanticSimilarityScore === 'number'
      ? Math.round(tenant.semanticSimilarityScore * 100)
      : null;

    const prompt = [
      'Sen bir GEO (AI görünürlük) stratejistisin. Aşağıdaki işletmenin AI motorlarındaki görünürlük verisine bakıp TEŞHİS koy ve SOMUT optimizasyon aksiyonları öner.',
      'KATI KURALLAR:',
      '- Yalnızca SAĞLANAN VERİYE dayan; veri yoksa varsayma/uydurma.',
      '- "Görünmediği/atıf almadığı sorgular" ve "öne geçen rakipler" en önemli ipuçlarıdır.',
      '- Öneriler işletme tipine ve GERÇEK boşluklara özgü olsun, jenerik olmasın.',
      '- SADECE şu JSON\'u döndür, başka metin/markdown yok:',
      '{"diagnosis":"<2-3 cümle Türkçe teşhis>","suggestedKeywords":["<içeriğe eklenecek 4-6 hedefli Türkçe anahtar kelime/öbek>"],"focusTopics":["<vurgulanacak konular>"],"rationale":"<1-2 cümle gerekçe>"}',
      '',
      'VERİ:',
      `İşletme: ${tenant.name} (${tenant.businessType})`,
      `Mevcut anahtar kelimeler: ${(tenant.industryKeywords || []).join(', ') || 'yok'}`,
      `AI görünürlük skoru: %${metric?.score ?? '?'}${competitorAvg !== null ? ` | Rakip ortalaması: %${competitorAvg}` : ''}`,
      sim !== null ? `Rakiplerle içerik örtüşmesi: %${sim} (düşük = içerik boşluğu)` : '',
      failing.length ? `Görünmediği/atıf almadığı sorgular (FIRSAT): ${failing.join(' | ')}` : '',
      winning.length ? `Göründüğü/atıf aldığı sorgular: ${winning.join(' | ')}` : '',
      gscTopQueries.length
        ? `Google'da gösterim alan sorgular: ${gscTopQueries.map((item) => `${item.query} (${item.impressions} gösterim, CTR %${Math.round(item.ctr * 100)})`).join(' | ')}`
        : '',
      gscLowCtr.length
        ? `Google'da gösterimi olup CTR'ı düşük fırsatlar: ${gscLowCtr.map((item) => `${item.query} -> ${item.page}`).join(' | ')}`
        : '',
      targetPages.length
        ? `Boost hedef sorgu-sayfa rotaları: ${targetPages.map((item) => `${item.query} -> ${item.targetPage}`).join(' | ')}`
        : '',
      topCompetitors.length ? `AI cevaplarında öne çıkan rakipler: ${topCompetitors.join(', ')}` : '',
      `Mevcut varlıklar: FAQ=${Array.isArray(tenant.faqItems) ? tenant.faqItems.length : 0}, Google puanı=${tenant.googleRating ?? 'yok'}, bağlı profil=${(tenant.sameAsLinks || []).length}`,
    ].filter(Boolean).join('\n');

    const { answer, provider } = await generate(prompt, { locale: 'tr', grounding: false, kunye: promptKunyesi('strateji') });
    const strategy = parseStrategyJson(answer);
    if (strategy) {
      logger.info('[aiStrategist] strateji üretildi', {
        tenantId,
        provider,
        keywords: strategy.suggestedKeywords,
      });
    } else {
      logger.warn('[aiStrategist] geçersiz/boş strateji -> kurallı fallback', { tenantId });
    }
    return strategy ? { ...strategy, targetQueries: failing.slice(0, 8), targetPages } : null;
  } catch (err) {
    logger.warn('[aiStrategist] strateji üretilemedi -> kurallı fallback', { tenantId, error: err.message });
    return null;
  }
}

export default { decideStrategy };
