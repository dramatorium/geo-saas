import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { extractSiteContent } from '../boost/semanticExtractor.js';
import { latestCompleteMetric } from '../citation/measurement.js';
import { buildSourceGapAnalysis } from '../citation/sourceGap.js';
import { classifyQueryFunnel } from '../citation/queryFunnel.js';
import { analyzeGeoTechniques } from '../seo/geoTechniques.js';
import { generate } from '../llm/generate.js';
import logger from '../logger.js';

const MAX_DRAFTS = 3;
const MAX_SOURCE_TEXT = 16_000;
const FAIL_RATE = 0.34;
const ACTIVE_STATUSES = new Set(['DRAFT', 'APPROVED']);

async function invalidateEdgeContentDrafts(tenantId) {
  const { cacheDel } = await import('../cache/redisCache.js');
  await cacheDel(`edge:content-drafts:${tenantId}`);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function cleanText(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeQuery(value) {
  return cleanText(value, 240).toLocaleLowerCase('tr-TR');
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  }[char]));
}

function paragraphBlock(text) {
  return `<!-- wp:paragraph -->\n<p>${escapeHtml(text)}</p>\n<!-- /wp:paragraph -->`;
}

function headingBlock(text, level = 2) {
  return `<!-- wp:heading {"level":${level}} -->\n<h${level}>${escapeHtml(text)}</h${level}>\n<!-- /wp:heading -->`;
}

// B2 — karşılaştırma tablosu: AI motorları tabloyu düz metinden daha güvenilir çıkarır.
function tableBlock(headers, rows) {
  const head = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return `<!-- wp:table -->\n<figure class="wp-block-table"><table><thead>${head}</thead><tbody>${body}</tbody></table></figure>\n<!-- /wp:table -->`;
}

// İçeriğe gömülü JSON-LD (yayınlanınca sayfa gövdesinde; AI/Google okur).
function jsonLdBlock(obj) {
  return `<!-- wp:html -->\n<script type="application/ld+json">${JSON.stringify(obj)}</script>\n<!-- /wp:html -->`;
}

const COMPARISON_STAGES = new Set(['evaluation', 'decision']);

/**
 * GERÇEK `tenant.services` (≥2, adlı) → karşılaştırma tablosu + ItemList şema.
 * UYDURMA YOK: yalnız kullanıcının girdiği hizmet ad/açıklamaları; yetersizse null.
 * @returns {{title,columns,rows,itemList}|null}
 */
export function buildServiceComparison(tenant) {
  const services = asArray(tenant?.services)
    .map((s) => ({ name: cleanText(s?.name, 120), description: cleanText(s?.description, 300) }))
    .filter((s) => s.name)
    .slice(0, 8);
  if (services.length < 2) return null;
  return {
    title: 'Hizmet karşılaştırması',
    columns: ['Hizmet', 'Kapsam'],
    rows: services.map((s) => [s.name, s.description || '—']),
    itemList: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: services.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: s.name,
        ...(s.description ? { description: s.description } : {}),
      })),
    },
  };
}

export function renderContentDraftHtml(draft) {
  const blocks = [
    headingBlock(draft.h2),
    paragraphBlock(draft.shortAnswer),
  ];

  if (draft.serviceScope) {
    blocks.push(headingBlock('Hizmet kapsamı'), paragraphBlock(draft.serviceScope));
  }

  if (draft.comparison) {
    blocks.push(
      headingBlock(draft.comparison.title),
      tableBlock(draft.comparison.columns, draft.comparison.rows),
      jsonLdBlock(draft.comparison.itemList),
    );
  }

  if (draft.faqItems.length) {
    blocks.push(headingBlock('Sık sorulan sorular'));
    for (const item of draft.faqItems) {
      blocks.push(headingBlock(item.question, 3), paragraphBlock(item.answer));
    }
  }

  return blocks.join('\n\n');
}

function parseJsonAnswer(answer) {
  const text = String(answer || '')
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = Math.min(...['[', '{'].map((char) => {
      const index = text.indexOf(char);
      return index === -1 ? Number.POSITIVE_INFINITY : index;
    }));
    const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
    if (!Number.isFinite(start) || end <= start) {
      throw new AppError('AI içerik taslağı geçerli JSON döndürmedi.', 502);
    }
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new AppError('AI içerik taslağı geçerli JSON döndürmedi.', 502);
    }
  }
}

function queryStats(metric) {
  const stats = new Map();
  for (const run of asArray(metric?.selfMentions?.runs)) {
    const query = cleanText(run?.query, 240);
    if (!query) continue;
    const key = normalizeQuery(query);
    const current = stats.get(key) || { query, total: 0, visible: 0 };
    current.total += 1;
    if (run?.visible || run?.mentioned || run?.cited) current.visible += 1;
    stats.set(key, current);
  }
  return [...stats.values()]
    .map((item) => ({ ...item, visibilityRate: item.total ? item.visible / item.total : 0 }))
    .filter((item) => item.visibilityRate < FAIL_RATE)
    .sort((a, b) => a.visibilityRate - b.visibilityRate || b.total - a.total);
}

/**
 * sourceGap analizini sorgu bazında özetler (motorlar arası birleştirir).
 * "Rakibin/dış otoritenin alıntılandığı ama markanın görünmediği" sorgular.
 * @returns {Map<string, {query,competitors:Set,domains:Set,engines:Set,evidenceRuns:number,hasCompetitor:boolean}>}
 */
function buildGapIndex(analysis) {
  const index = new Map();
  for (const gap of asArray(analysis?.gaps)) {
    const key = normalizeQuery(gap?.query);
    if (!key) continue;
    const current = index.get(key) || {
      query: gap.query,
      competitors: new Set(),
      domains: new Set(),
      engines: new Set(),
      evidenceRuns: 0,
      hasCompetitor: false,
    };
    current.evidenceRuns += Number(gap?.evidenceRuns) || 0;
    if (gap?.engineLabel) current.engines.add(gap.engineLabel);
    for (const source of asArray(gap?.sources)) {
      if (source?.competitorName) {
        current.competitors.add(source.competitorName);
        current.hasCompetitor = true;
      } else if (source?.type === 'competitor') {
        current.hasCompetitor = true;
      }
      if (source?.domain) current.domains.add(source.domain);
    }
    index.set(key, current);
  }
  return index;
}

/** Taslak kanıtına eklenecek kompakt rakip-boşluk bağlamı (yoksa null). */
function gapEvidence(gap) {
  if (!gap) return null;
  const competitors = [...gap.competitors].slice(0, 5);
  const sourceDomains = [...gap.domains].slice(0, 5);
  const engines = [...gap.engines].slice(0, 5);
  const reason = competitors.length
    ? `Bu sorguda ${competitors.slice(0, 3).join(', ')} alıntılanıyor, siz görünmüyorsunuz.`
    : sourceDomains.length
      ? `Bu sorguda ${sourceDomains.slice(0, 3).join(', ')} gibi dış kaynaklar alıntılanıyor, siz görünmüyorsunuz.`
      : 'Bu sorguda dış kaynaklar alıntılanıyor, siz görünmüyorsunuz.';
  return { hasCompetitor: gap.hasCompetitor, competitors, sourceDomains, engines, evidenceRuns: gap.evidenceRuns, reason };
}

function targetRoutes(connection) {
  return asArray(connection?.lastResult?.searchPerformance?.targetRoutes)
    .filter((route) => route?.boostEligible !== false && route?.recommendedAction !== 'fix_index')
    .map((route) => ({
      query: cleanText(route?.query, 240),
      targetPage: cleanText(route?.targetPage, 1000),
    }))
    .filter((route) => route.query && route.targetPage);
}

function sameSiteUrl(candidate, tenantUrl, fallback) {
  try {
    const base = new URL(tenantUrl);
    const parsed = new URL(candidate || fallback || tenantUrl, base);
    const host = (url) => url.hostname.replace(/^www\./, '').toLowerCase();
    const allowedProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    return allowedProtocol && host(parsed) === host(base) ? parsed.toString() : fallback || base.toString();
  } catch {
    return fallback || tenantUrl;
  }
}

function strictSameSiteUrl(candidate, tenantUrl) {
  const value = cleanText(candidate, 1000);
  if (!value) return null;
  const normalized = sameSiteUrl(value, tenantUrl, null);
  try {
    const parsedCandidate = new URL(value, tenantUrl);
    const parsedNormalized = new URL(normalized);
    return parsedCandidate.toString() === parsedNormalized.toString() ? normalized : null;
  } catch {
    return null;
  }
}

function sanitizeFaqs(value) {
  return asArray(value)
    .map((item) => ({
      question: cleanText(item?.question, 240),
      answer: cleanText(item?.answer, 900),
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 5);
}

function sanitizeGeneratedDraft(raw, requested, tenant) {
  const tenantUrl = tenant?.url || tenant; // geriye uyumlu: url string da kabul
  const draft = {
    targetQuery: requested.query,
    targetPage: sameSiteUrl(requested.targetPage, tenantUrl, tenantUrl),
    title: cleanText(raw?.title, 180) || cleanText(raw?.h2, 180) || requested.query,
    h2: cleanText(raw?.h2, 180),
    shortAnswer: cleanText(raw?.shortAnswer, 1200),
    serviceScope: cleanText(raw?.serviceScope, 1800) || null,
    faqItems: sanitizeFaqs(raw?.faqs || raw?.faqItems),
  };
  if (!draft.h2 || !draft.shortAnswer) {
    throw new AppError(`"${requested.query}" için H2 veya kısa cevap üretilemedi.`, 502);
  }
  // B2 — karar/değerlendirme aşamasındaki sorgularda GERÇEK hizmetlerden karşılaştırma
  // tablosu + ItemList şema ekle (uydurma yok; tenant objesi + ≥2 hizmet gerekir).
  if (tenant && typeof tenant === 'object') {
    const stage = classifyQueryFunnel(requested.query, { brandName: tenant.name });
    if (COMPARISON_STAGES.has(stage)) {
      const comparison = buildServiceComparison(tenant);
      if (comparison) draft.comparison = comparison;
    }
  }
  draft.contentHtml = renderContentDraftHtml(draft);
  return draft;
}

/**
 * Yayın-öncesi GEO skoru (D3): taslağın HTML'ini Princeton-temelli geoTechniques ile
 * puanlar → yayınlamadan önce eksik tekniği (kaynak/istatistik/alıntı/SSS) göster.
 * Üret→PUANLA→iyileştir→yayınla döngüsünü kapatır. SAF (geoTechniques ağsız).
 */
export function scoreDraftContent(contentHtml) {
  if (!contentHtml) return null;
  const a = analyzeGeoTechniques(contentHtml);
  return { score: a.score, grade: a.grade, signals: a.signals, recommendations: a.recommendations };
}

function publicDraft(draft, { includeContent = true } = {}) {
  return {
    id: draft.id,
    tenantId: draft.tenantId,
    status: draft.status,
    targetQuery: draft.targetQuery,
    targetPage: draft.targetPage,
    title: draft.title,
    h2: draft.h2,
    shortAnswer: draft.shortAnswer,
    serviceScope: draft.serviceScope,
    faqItems: asArray(draft.faqItems),
    comparison: draft.comparison || null,
    geoScore: scoreDraftContent(draft.contentHtml), // D3 — yayın-öncesi GEO skoru
    ...(includeContent ? { contentHtml: draft.contentHtml } : {}),
    evidence: draft.evidence || null,
    approvedAt: draft.approvedAt || null,
    publishedAt: draft.publishedAt || null,
    wpPostId: draft.wpPostId || null,
    wpUrl: draft.wpUrl || null,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

export async function listTenantContentDrafts(tenantId, { approvedOnly = false } = {}) {
  const drafts = await prisma.contentDraft.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  return drafts
    .filter((draft) => !approvedOnly || draft.status === 'APPROVED')
    .map((draft) => publicDraft(draft));
}

export async function generateTenantContentDrafts(tenantId, {
  extractFn = extractSiteContent,
  generateFn = generate,
  maxDrafts = MAX_DRAFTS,
} = {}) {
  const [tenant, metrics, connection, existing, competitors] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 100 }),
    prisma.gscConnection.findUnique({ where: { tenantId } }),
    prisma.contentDraft.findMany({ where: { tenantId } }),
    prisma.competitor.findMany({ where: { tenantId } }),
  ]);
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const metric = latestCompleteMetric(metrics);
  if (!metric) throw new AppError('İçerik taslağı için tamamlanmış atıf taraması gerekli.', 409);

  const routes = targetRoutes(connection);
  const routeByQuery = new Map(routes.map((route) => [normalizeQuery(route.query), route.targetPage]));
  const approvedQueries = new Set(existing
    .filter((draft) => draft.status === 'APPROVED')
    .map((draft) => normalizeQuery(draft.targetQuery)));

  // Konu seçimi: rakibin (veya dış otoritenin) alıntılandığı ama markanın görünmediği
  // sorguları ÖNCELİKLE hedefle ("bul → DOLDUR" döngüsü). sourceGap bu sinyali zaten
  // üretir; aday yoksa mevcut fail-rate sıralamasına düşer (geriye dönük uyumlu).
  const gapByQuery = buildGapIndex(buildSourceGapAnalysis({ metric, tenant, competitors }));
  const limit = Math.max(1, Math.min(Number(maxDrafts) || MAX_DRAFTS, MAX_DRAFTS));
  const requested = queryStats(metric)
    .filter((item) => !approvedQueries.has(normalizeQuery(item.query)))
    .map((item) => {
      const gap = gapByQuery.get(normalizeQuery(item.query)) || null;
      const tier = gap ? (gap.hasCompetitor ? 2 : 1) : 0; // 2: rakip alıntılı, 1: dış otorite, 0: düz fail-rate
      return { ...item, gap, tier };
    })
    .sort((a, b) => (
      b.tier - a.tier
      || (b.gap?.evidenceRuns || 0) - (a.gap?.evidenceRuns || 0)
      || a.visibilityRate - b.visibilityRate
      || b.total - a.total
    ))
    .slice(0, limit)
    .map((item) => ({
      query: item.query,
      targetPage: sameSiteUrl(routeByQuery.get(normalizeQuery(item.query)), tenant.url, tenant.url),
      gap: item.gap,
    }));
  if (!requested.length) {
    const message = approvedQueries.size
      ? 'Başarısız sorgular için onaylı taslaklar zaten WordPress yayını bekliyor.'
      : 'Taslak üretilecek başarısız sorgu bulunamadı.';
    throw new AppError(message, 409);
  }

  const site = await extractFn(tenant.url, { priorityPages: requested.map((item) => item.targetPage) });
  const prompt = [
    'Aşağıdaki GERÇEK WEBSITE KANITINI kullanarak Türkçe website içerik taslakları üret.',
    'Yalnız verilen kanıta dayan. Fiyat, süre, garanti, bölge, referans veya hizmet uydurma.',
    'Her hedef sorgu için kısa ve doğrudan cevap, hizmet kapsamı ve en fazla 5 FAQ üret.',
    'AI alıntısını artıran teknikler — YALNIZ kanıtta varsa kullan, ASLA UYDURMA: (1) somut sayı/istatistik (yüzde, miktar, süre) ekle; (2) bir iddiayı kanıttaki adlı kaynağa/otoriteye bağla; (3) varsa gerçek müşteri/uzman alıntısı ("...") kullan; (4) net başlık (H2/H3) ve paragraf başına yüksek bilgi yoğunluğu.',
    'Çıktı yalnız geçerli JSON olsun: {"drafts":[{"targetQuery":"","targetPage":"","title":"","h2":"","shortAnswer":"","serviceScope":"","faqs":[{"question":"","answer":""}]}]}',
    `İŞLETME: ${tenant.name}`,
    `WEBSITE: ${tenant.url}`,
    `HEDEFLER: ${JSON.stringify(requested)}`,
    'GERÇEK WEBSITE KANITI:',
    String(site.text || '').slice(0, MAX_SOURCE_TEXT),
  ].join('\n\n');
  const result = await generateFn(prompt, { locale: 'tr', grounding: false, multiline: true });
  const parsed = parseJsonAnswer(result?.answer);
  const generated = asArray(parsed?.drafts || parsed);
  const generatedByQuery = new Map(generated.map((item) => [normalizeQuery(item?.targetQuery), item]));

  const drafts = requested.map((item, index) => {
    const raw = generatedByQuery.get(normalizeQuery(item.query)) || generated[index];
    if (!raw) throw new AppError(`"${item.query}" için içerik taslağı üretilemedi.`, 502);
    return sanitizeGeneratedDraft(raw, item, tenant);
  });

  const baseEvidence = {
    metricId: metric.id,
    provider: result?.provider || 'unknown',
    generatedAt: new Date().toISOString(),
    pages: asArray(site.documents).slice(0, 6).map((document) => ({
      url: document.url,
      title: cleanText(document.title, 180),
    })),
  };
  const created = await prisma.$transaction(async (tx) => {
    const rows = [];
    for (let index = 0; index < drafts.length; index += 1) {
      // Her taslağa hangi rakip/sorguda kaybedildiğinin bağlamını ekle (drafts[i] ↔ requested[i]).
      const evidence = { ...baseEvidence, gap: gapEvidence(requested[index]?.gap) };
      rows.push(await tx.contentDraft.create({
        data: { tenantId, status: 'DRAFT', ...drafts[index], evidence },
      }));
    }
    for (const draft of existing.filter((item) => item.status === 'DRAFT')) {
      await tx.contentDraft.update({ where: { id: draft.id }, data: { status: 'ARCHIVED' } });
    }
    return rows;
  });
  await invalidateEdgeContentDrafts(tenantId);
  return created.map((draft) => publicDraft(draft));
}

/**
 * Haftalık ajan için "autopilot" taslak üretimi — onay kapısı korunarak.
 *
 * Yalnız aktif (DRAFT/APPROVED) taslak KALMAMIŞSA üretir: onay bekleyen kuyruğu
 * asla ezmez.
 * Tamamlanmış tarama / başarısız sorgu yokluğu (409) sessiz beklenen durumdur;
 * hiçbir hata fırlatılmaz — heartbeat'i durduramaz.
 */
export async function autoGenerateContentDrafts(tenantId, {
  generateFn = generateTenantContentDrafts,
} = {}) {
  try {
    const existing = await prisma.contentDraft.findMany({ where: { tenantId } });
    const activeCount = existing.filter((draft) => ACTIVE_STATUSES.has(draft.status)).length;
    if (activeCount > 0) {
      return { generated: 0, skipped: 'aktif taslaklar onay bekliyor' };
    }
    const drafts = await generateFn(tenantId);
    logger.info('[drafts] haftalık autopilot taslakları üretildi', { tenantId, count: drafts.length });
    return { generated: drafts.length, skipped: null };
  } catch (err) {
    const expectedSkip = err instanceof AppError && err.statusCode === 409;
    if (!expectedSkip) {
      logger.warn('[drafts] haftalık autopilot taslak üretimi atlandı', { tenantId, error: err.message });
    }
    return { generated: 0, skipped: err.message };
  }
}

export async function approveContentDraft(tenantId, draftId, approvedById = null) {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (draft.status !== 'DRAFT' && draft.status !== 'APPROVED') {
    throw new AppError('Yalnız açık taslaklar onaylanabilir.', 409);
  }
  const existing = await prisma.contentDraft.findMany({ where: { tenantId } });
  const approvedDuplicate = existing.find((item) => (
    item.id !== draftId
    && item.status === 'APPROVED'
    && normalizeQuery(item.targetQuery) === normalizeQuery(draft.targetQuery)
  ));
  if (approvedDuplicate) {
    throw new AppError('Bu sorgu için başka bir taslak zaten WordPress yayını bekliyor.', 409);
  }
  const approved = draft.status === 'APPROVED'
    ? draft
    : await prisma.contentDraft.update({
        where: { id: draftId },
        data: { status: 'APPROVED', approvedAt: new Date(), approvedById: approvedById || null },
      });
  await invalidateEdgeContentDrafts(tenantId);
  return publicDraft(approved);
}

export async function markContentDraftPublished(tenantId, draftId, { wpPostId, wpUrl } = {}) {
  const [draft, tenant] = await Promise.all([
    prisma.contentDraft.findUnique({ where: { id: draftId } }),
    prisma.tenant.findUnique({ where: { id: tenantId } }),
  ]);
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  if (draft.status !== 'APPROVED' && draft.status !== 'PUBLISHED') {
    throw new AppError('Yalnız onaylı taslaklar yayınlandı olarak işaretlenebilir.', 409);
  }
  const postId = Number(wpPostId);
  if (!Number.isInteger(postId) || postId <= 0) throw new AppError('Geçerli WordPress post ID gerekli.', 400);
  const requestedUrl = cleanText(wpUrl, 1000);
  const publishedUrl = strictSameSiteUrl(requestedUrl, tenant.url);
  if (requestedUrl && !publishedUrl) {
    throw new AppError('WordPress yayın URL’si tenant websitesiyle eşleşmiyor.', 400);
  }
  if (draft.status === 'PUBLISHED' && draft.wpPostId !== postId) {
    throw new AppError('Bu taslak farklı bir WordPress postu olarak zaten yayınlandı.', 409);
  }

  const published = await prisma.contentDraft.update({
    where: { id: draftId },
    data: {
      status: 'PUBLISHED',
      publishedAt: draft.publishedAt || new Date(),
      wpPostId: postId,
      wpUrl: publishedUrl || draft.wpUrl || null,
    },
  });
  await invalidateEdgeContentDrafts(tenantId);
  return publicDraft(published);
}

export default {
  generateTenantContentDrafts,
  autoGenerateContentDrafts,
  listTenantContentDrafts,
  approveContentDraft,
  markContentDraftPublished,
  renderContentDraftHtml,
};
