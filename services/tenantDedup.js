/**
 * Tenant tekilleştirme yardımcıları (host bazlı; www / protokol / trailing-slash
 * toleranslı). Aynı site farklı workspace'lerde tekrar onboard edilince metrikler
 * ve "proof" parçalanır (gözlemlendi: lagantyapi.com 6 farklı workspace'te). Bu
 * saf fonksiyonlar hem onboarding guard'ı hem de admin tespit panelini besler.
 */

/** URL → normalize edilmiş host anahtarı (www'siz, küçük harf). Geçersizse ''. */
export function hostKey(url) {
  try {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const u = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** İki URL aynı siteye mi işaret ediyor (host bazlı). */
export function sameSite(a, b) {
  const ka = hostKey(a);
  return Boolean(ka) && ka === hostKey(b);
}

/**
 * Aynı host'u paylaşan ve BİRDEN FAZLA workspace'e yayılmış tenant gruplarını
 * döndürür (cross-workspace duplicate = parçalanmış pilot/metric şüphesi).
 * @param {{id?:string,name?:string,url?:string,workspaceId?:string|null}[]} tenants
 */
export function findCrossWorkspaceDuplicates(tenants = []) {
  const byHost = new Map();
  for (const t of Array.isArray(tenants) ? tenants : []) {
    const key = hostKey(t?.url);
    if (!key) continue;
    if (!byHost.has(key)) byHost.set(key, []);
    byHost.get(key).push(t);
  }
  const groups = [];
  for (const [host, rows] of byHost) {
    const workspaces = new Set(rows.map((r) => r.workspaceId || '∅'));
    if (rows.length > 1 && workspaces.size > 1) {
      groups.push({
        host,
        count: rows.length,
        workspaceCount: workspaces.size,
        tenants: rows.map((r) => ({ id: r.id || null, name: r.name || null, workspaceId: r.workspaceId || null })),
      });
    }
  }
  return groups.sort((a, b) => b.count - a.count);
}

export default { hostKey, sameSite, findCrossWorkspaceDuplicates };
