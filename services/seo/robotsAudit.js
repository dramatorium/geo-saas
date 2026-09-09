/**
 * robots.txt AI-bot erişim denetimi (F2) — sunucu-taraflı (her site, WP-dışı dahil).
 *
 * En sinsi GEO hatası: robots.txt'te AI tarayıcılarını (GPTBot/PerplexityBot/Google-Extended)
 * yanlışlıkla ENGELLEMEK → AI seni hiç tarayamaz → görünmez olursun. Bu modül robots.txt'i
 * çekip AI botlarına tam-blok (`Disallow: /`) var mı denetler.
 *
 * DÜRÜSTLÜK: tam blok yoksa sorun yok; bazı eğitim botlarını ENGELLEMEK meşru olabilir
 * (bkz. G5 pay-per-crawl) → yalnız GÖRÜNÜRLÜK-KRİTİK botlar (cevap motorları) için uyarır.
 * parse* SAF; auditTenantRobots safeGet ile çeker (SSRF-korumalı).
 */

import prisma from '../db/prisma.js';
import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';

const AI_BOTS = [
  { bot: 'gptbot', label: 'GPTBot', critical: true },
  { bot: 'oai-searchbot', label: 'OAI-SearchBot', critical: true },
  { bot: 'chatgpt-user', label: 'ChatGPT-User', critical: true },
  { bot: 'claudebot', label: 'ClaudeBot', critical: true },
  { bot: 'perplexitybot', label: 'PerplexityBot', critical: true },
  { bot: 'google-extended', label: 'Google-Extended', critical: true },
  { bot: 'applebot-extended', label: 'Applebot-Extended', critical: false },
  { bot: 'bytespider', label: 'Bytespider', critical: false },
  { bot: 'ccbot', label: 'CCBot', critical: false },
  { bot: 'amazonbot', label: 'Amazonbot', critical: false },
  { bot: 'meta-externalagent', label: 'Meta-ExternalAgent', critical: false },
];

/** robots.txt → Map<userAgent(lower), {disallow:[], allow:[]}> (gruplama, yorum/boş satır temiz). */
export function parseRobotsRules(robotsTxt) {
  const map = new Map();
  let current = [];
  let sawRule = false;
  for (const rawLine of String(robotsTxt || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^([a-zA-Z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'user-agent') {
      if (sawRule) { current = []; sawRule = false; } // kural sonrası yeni UA → yeni grup
      const ua = value.toLowerCase();
      current.push(ua);
      if (!map.has(ua)) map.set(ua, { disallow: [], allow: [] });
    } else if (field === 'disallow') {
      sawRule = true;
      for (const ua of current) map.get(ua)?.disallow.push(value);
    } else if (field === 'allow') {
      sawRule = true;
      for (const ua of current) map.get(ua)?.allow.push(value);
    }
  }
  return map;
}

function isFullyBlocked(rules) {
  if (!rules) return false;
  const blocksRoot = rules.disallow.includes('/');
  const allowsRoot = rules.allow.includes('/');
  return blocksRoot && !allowsRoot;
}

/** AI botlarına tam-blok var mı (SAF). @returns {{wildcardAll, blocked, criticalBlockedCount, hasIssue, recommendations, aiBotsChecked}} */
export function parseRobotsAiAccess(robotsTxt) {
  const map = parseRobotsRules(robotsTxt);
  const wildcardAll = isFullyBlocked(map.get('*'));
  const blocked = [];
  for (const b of AI_BOTS) {
    const rules = map.get(b.bot);
    const botBlocked = rules ? isFullyBlocked(rules) : wildcardAll; // kendi grubu yoksa * geçerli
    if (botBlocked) blocked.push({ bot: b.bot, label: b.label, critical: b.critical, viaWildcard: !rules });
  }
  const critical = blocked.filter((b) => b.critical);
  const recommendations = [];
  if (critical.length) {
    recommendations.push(`robots.txt şu cevap-motoru botlarını ENGELLİYOR: ${critical.map((b) => b.label).join(', ')} — AI'da görünmek istiyorsan bu botlara izin ver (ilgili Disallow: / satırını kaldır).`);
  }
  return {
    wildcardAll,
    blocked,
    criticalBlockedCount: critical.length,
    hasIssue: critical.length > 0,
    recommendations,
    aiBotsChecked: AI_BOTS.length,
  };
}

/**
 * Bir ORIGIN'in robots.txt'ini çeker + AI erişimini denetler.
 *
 * ⚠️⚠️ BU FONKSİYON `auditTenantRobots`TAN AYRILDI (2026-09-10), KOPYALANMADI.
 *    Sebep: aynı denetim artık İKİ çağırana lazım — kiracı nöbeti (tenantId
 *    ile) ve PUBLIC AUDIT UCU (yalnız URL ile, oturum yok). Çekme + zaman
 *    aşımı + boyut tavanı + "robots yoksa sorun yok" kuralı tek yerde kalsın;
 *    ikinci bir kopya ilk düzeltmede ayrı düşerdi.
 */
export async function denetleOriginRobots(origin, { fetchFn } = {}) {
  try {
    // robots.txt için 8MB emniyet tavanı anlamsız (Google bile ilk 500 KiB'ı okur).
    // ⚠️ DAVRANIŞ: axios limiti aşınca KIRPMAZ, FIRLATIR → 512KB'ı aşan robots.txt
    // aşağıdaki catch'e düşer ve denetim `skipped: 'fetch_failed'` olur. Bilinçli:
    // bu boyutta bir robots.txt zaten gerçek tarayıcılarda tanımsız davranıyor demektir.
    const get = fetchFn || ((u) => safeGet(u, {
      timeout: 8000, responseType: 'text', validateStatus: () => true,
      maxContentLength: FETCH_LIMITS.ROBOTS_TXT,
    }));
    const res = await get(`${origin}/robots.txt`);
    const status = res?.status ?? 200;
    const body = typeof res?.data === 'string' ? res.data : (typeof res === 'string' ? res : '');
    if (status >= 400 || !body.trim()) {
      return { skipped: false, robotsFound: false, hasIssue: false, blocked: [], recommendations: [], note: 'robots.txt yok/boş → tüm botlara açık (sorun yok).' };
    }
    return { skipped: false, robotsFound: true, ...parseRobotsAiAccess(body) };
  } catch (err) {
    return { skipped: true, reason: 'fetch_failed', error: err.message };
  }
}

/** Tenant'ın /robots.txt'ini çeker + AI erişimini denetler (SSRF-korumalı, graceful). */
export async function auditTenantRobots(tenantId, { prismaClient = prisma, fetchFn } = {}) {
  const tenant = await prismaClient.tenant.findUnique({ where: { id: tenantId }, select: { id: true, url: true } });
  if (!tenant?.url) return { skipped: true, reason: 'no_url' };
  let origin;
  try { origin = new URL(/^https?:\/\//i.test(tenant.url) ? tenant.url : `https://${tenant.url}`).origin; } catch { return { skipped: true, reason: 'bad_url' }; }
  return denetleOriginRobots(origin, { fetchFn });
}

export default { parseRobotsRules, parseRobotsAiAccess, denetleOriginRobots, auditTenantRobots };
