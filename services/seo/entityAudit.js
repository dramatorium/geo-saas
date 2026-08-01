/**
 * Entity / otorite hazırlık denetimi (C3).
 *
 * AI motorları markayı bir "varlık" (entity) olarak tanıdıkça daha güvenilir
 * alıntılar. Bu denetim, markanın entity sinyallerini ölçer:
 *   - sameAs kapsamı: büyük platformlara (LinkedIn/Wikipedia/X/IG/FB/YT/Crunchbase)
 *     bağlı mı; eksik olanlar = boşluk.
 *   - konum netliği (şehir).
 *   - otorite profili (LinkedIn/Wikipedia/Crunchbase'ten en az biri).
 *   - Wikidata kaydı (GERÇEK, opsiyonel ağ kontrolü; enjekte edilebilir, graceful).
 * → hazırlık skoru + önceliklendirilmiş öneriler. A1 off-site ile birleşir.
 *
 * buildEntityAudit SAF (ağsız). checkWikidataPresence ağ kullanır (SSRF-safe).
 */

import prisma from '../db/prisma.js';
import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';

const TARGET_PLATFORMS = [
  { key: 'linkedin', label: 'LinkedIn', hosts: ['linkedin.com'], authority: true },
  { key: 'wikipedia', label: 'Wikipedia', hosts: ['wikipedia.org', 'wikidata.org'], authority: true },
  { key: 'crunchbase', label: 'Crunchbase', hosts: ['crunchbase.com'], authority: true },
  { key: 'x', label: 'X (Twitter)', hosts: ['x.com', 'twitter.com'] },
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'] },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com'] },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com'] },
];

function hostOf(url) {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      .hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}
function normalize(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}

/**
 * @param {object} args
 * @param {object} args.tenant      { name, city, sameAsLinks }
 * @param {object} [args.wikidata]  checkWikidataPresence çıktısı (opsiyonel)
 * @returns {{score,grade,sameAs,hasLocation,hasAuthorityProfile,recommendations,wikidata?,source}}
 */
export function buildEntityAudit({ tenant, wikidata = null } = {}) {
  const links = Array.isArray(tenant?.sameAsLinks) ? tenant.sameAsLinks : [];
  const linkHosts = links.map(hostOf).filter(Boolean);
  const present = [];
  const missing = [];
  for (const p of TARGET_PLATFORMS) {
    const has = linkHosts.some((h) => p.hosts.some((ph) => h === ph || h.endsWith(`.${ph}`)));
    (has ? present : missing).push({ key: p.key, label: p.label, authority: Boolean(p.authority) });
  }
  const hasLocation = Boolean(tenant?.city && String(tenant.city).trim());
  const hasAuthorityProfile = present.some((p) => p.authority);

  // Hazırlık skoru: sameAs kapsamı (≤60) + konum (15) + otorite profili (25).
  const sameAsScore = Math.round((present.length / TARGET_PLATFORMS.length) * 60);
  const score = Math.min(100, sameAsScore + (hasLocation ? 15 : 0) + (hasAuthorityProfile ? 25 : 0));

  const recommendations = [];
  if (missing.some((m) => m.key === 'wikipedia')) {
    recommendations.push({
      key: 'wikipedia', priority: 5,
      text: wikidata?.exists
        ? 'Wikidata kaydınız var görünüyor — sayfanıza sameAs ile bağlayın (entity doğrulaması).'
        : 'Wikipedia/Wikidata kaydı oluşturup sameAs ile bağlayın — AI otoritesinin en güçlü çıpası.',
    });
  }
  if (missing.some((m) => m.key === 'linkedin')) {
    recommendations.push({ key: 'linkedin', priority: 4, text: 'LinkedIn şirket sayfanızı sameAs ile bağlayın (otorite + entity doğrulama).' });
  }
  if (!hasLocation) {
    recommendations.push({ key: 'location', priority: 3, text: 'İşletme konumunu (şehir/adres) ekleyin — yerel AEO + entity netliği.' });
  }
  for (const m of missing) {
    if (m.key === 'wikipedia' || m.key === 'linkedin') continue;
    recommendations.push({ key: m.key, priority: 2, text: `${m.label} profilinizi sameAs’a ekleyin (entity tutarlılığı).` });
  }
  recommendations.sort((a, b) => b.priority - a.priority);

  const out = {
    score,
    grade: score >= 75 ? 'good' : score >= 40 ? 'warning' : 'critical',
    sameAs: { present, missing, total: TARGET_PLATFORMS.length, presentCount: present.length },
    hasLocation,
    hasAuthorityProfile,
    recommendations: recommendations.slice(0, 8),
    source: 'entity-readiness',
  };
  if (wikidata) out.wikidata = wikidata;
  return out;
}

/**
 * Wikidata'da marka adıyla bir kayıt var mı (GERÇEK kontrol; wbsearchentities).
 * `fetchFn` test için enjekte edilebilir. ASLA fırlatmaz (graceful).
 * @returns {Promise<{checked,exists,exactMatch?,topLabel?,id?,error?}>}
 */
export async function checkWikidataPresence(name, { fetchFn } = {}) {
  const q = String(name || '').trim();
  if (!q) return { checked: false, exists: false };
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=tr&type=item&limit=5&search=${encodeURIComponent(q)}`;
  try {
    // Üçüncü taraf JSON ucu (Wikidata, limit=5) — en az güvenilen kaynak, en dar limit.
    const get = fetchFn || ((u) => safeGet(u, {
      timeout: 8000, responseType: 'json', maxContentLength: FETCH_LIMITS.JSON_API,
    }));
    const res = await get(url);
    const data = res?.data ?? res;
    const hits = Array.isArray(data?.search) ? data.search : [];
    const exact = hits.find((h) => normalize(h?.label) === normalize(q)) || null;
    return {
      checked: true,
      exists: hits.length > 0,
      exactMatch: Boolean(exact),
      topLabel: hits[0]?.label || null,
      id: (exact || hits[0])?.id || null,
    };
  } catch (err) {
    return { checked: false, exists: false, error: err.message };
  }
}

/** Orkestrasyon: tenant'ı yükler + entity denetimi + (gerçek) Wikidata kontrolü. */
export async function assembleEntityAudit(tenantId, { prismaClient = prisma, fetchFn } = {}) {
  const tenant = await prismaClient.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true, city: true, sameAsLinks: true },
  });
  if (!tenant) return { skipped: true, reason: 'no_tenant' };
  const wikidata = await checkWikidataPresence(tenant.name, { fetchFn });
  return {
    skipped: false,
    tenant: { id: tenant.id, name: tenant.name },
    ...buildEntityAudit({ tenant, wikidata }),
  };
}

export default { buildEntityAudit, checkWikidataPresence, assembleEntityAudit };
