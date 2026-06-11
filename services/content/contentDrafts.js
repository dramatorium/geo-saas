import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { extractSiteContent } from '../boost/semanticExtractor.js';
import { latestCompleteMetric } from '../citation/measurement.js';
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

export function renderContentDraftHtml(draft) {
  const blocks = [
    headingBlock(draft.h2),
    paragraphBlock(draft.shortAnswer),
  ];

  if (draft.serviceScope) {
    blocks.push(headingBlock('Hizmet kapsamı'), paragraphBlock(draft.serviceScope));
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

function targetRoutes(connection) {
  return asArray(connection?.lastResult?.searchPerformance?.targetRoutes)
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
    return host(parsed) === host(base) ? parsed.toString() : fallback || base.toString();
  } catch {
    return fallback || tenantUrl;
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

function sanitizeGeneratedDraft(raw, requested, tenantUrl) {
  const targetPage = sameSiteUrl(raw?.targetPage, tenantUrl, requested.targetPage);
  const draft = {
    targetQuery: requested.query,
    targetPage,
    title: cleanText(raw?.title, 180) || cleanText(raw?.h2, 180) || requested.query,
    h2: cleanText(raw?.h2, 180),
    shortAnswer: cleanText(raw?.shortAnswer, 1200),
    serviceScope: cleanText(raw?.serviceScope, 1800) || null,
    faqItems: sanitizeFaqs(raw?.faqs || raw?.faqItems),
  };
  if (!draft.h2 || !draft.shortAnswer) {
    throw new AppError(`"${requested.query}" için H2 veya kısa cevap üretilemedi.`, 502);
  }
  draft.contentHtml = renderContentDraftHtml(draft);
  return draft;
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
  const [tenant, metrics, connection] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: 100 }),
    prisma.gscConnection.findUnique({ where: { tenantId } }),
  ]);
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const metric = latestCompleteMetric(metrics);
  if (!metric) throw new AppError('İçerik taslağı için tamamlanmış atıf taraması gerekli.', 409);

  const routes = targetRoutes(connection);
  const routeByQuery = new Map(routes.map((route) => [normalizeQuery(route.query), route.targetPage]));
  const requested = queryStats(metric).slice(0, Math.max(1, Math.min(Number(maxDrafts) || MAX_DRAFTS, MAX_DRAFTS)))
    .map((item) => ({
      query: item.query,
      targetPage: sameSiteUrl(routeByQuery.get(normalizeQuery(item.query)), tenant.url, tenant.url),
    }));
  if (!requested.length) {
    throw new AppError('Taslak üretilecek başarısız sorgu bulunamadı.', 409);
  }

  const site = await extractFn(tenant.url, { priorityPages: requested.map((item) => item.targetPage) });
  const prompt = [
    'Aşağıdaki GERÇEK WEBSITE KANITINI kullanarak Türkçe website içerik taslakları üret.',
    'Yalnız verilen kanıta dayan. Fiyat, süre, garanti, bölge, referans veya hizmet uydurma.',
    'Her hedef sorgu için kısa ve doğrudan cevap, hizmet kapsamı ve en fazla 5 FAQ üret.',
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
    return sanitizeGeneratedDraft(raw, item, tenant.url);
  });

  const evidence = {
    metricId: metric.id,
    provider: result?.provider || 'unknown',
    generatedAt: new Date().toISOString(),
    pages: asArray(site.documents).slice(0, 6).map((document) => ({
      url: document.url,
      title: cleanText(document.title, 180),
    })),
  };
  const existing = await prisma.contentDraft.findMany({ where: { tenantId } });
  const created = [];
  for (const draft of drafts) {
    created.push(await prisma.contentDraft.create({
      data: { tenantId, status: 'DRAFT', ...draft, evidence },
    }));
  }
  for (const draft of existing.filter((item) => ACTIVE_STATUSES.has(item.status))) {
    await prisma.contentDraft.update({ where: { id: draft.id }, data: { status: 'ARCHIVED' } });
  }
  await invalidateEdgeContentDrafts(tenantId);
  return created.map((draft) => publicDraft(draft));
}

/**
 * Haftalık ajan için "autopilot" taslak üretimi — onay kapısı korunarak.
 *
 * Yalnız aktif (DRAFT/APPROVED) taslak KALMAMIŞSA üretir: onay bekleyen kuyruğu
 * asla ezmez (generateTenantContentDrafts yeni üretimde eski aktifleri arşivler).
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
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (draft.status !== 'APPROVED' && draft.status !== 'PUBLISHED') {
    throw new AppError('Yalnız onaylı taslaklar yayınlandı olarak işaretlenebilir.', 409);
  }
  const postId = Number(wpPostId);
  if (!Number.isInteger(postId) || postId <= 0) throw new AppError('Geçerli WordPress post ID gerekli.', 400);

  const published = await prisma.contentDraft.update({
    where: { id: draftId },
    data: {
      status: 'PUBLISHED',
      publishedAt: draft.publishedAt || new Date(),
      wpPostId: postId,
      wpUrl: cleanText(wpUrl, 1000) || null,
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
