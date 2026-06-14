/**
 * İçerik tazelik çürümesi alarmı (B3).
 *
 * 2026 bulgusu: çeyrekte güncellenmeyen sayfa AI alıntısını ~3× hızlı kaybeder.
 * Yayınlanmış (PUBLISHED) içerik taslaklarından `staleDays` (vars. 90 = çeyrek)
 * üzeri güncellenmemiş olanları işaretler → "yenile" aksiyonu (WP köprüsü).
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

const DEFAULT_STALE_DAYS = 90;
const MAX_ITEMS = 10;

function ageInDays(from, now) {
  const t = new Date(from).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.floor((now - t) / 86_400_000);
}

/**
 * @param {object} args
 * @param {Array} args.contentDrafts  ContentDraft kayıtları (status/publishedAt/title/targetQuery/wpUrl)
 * @param {number} [args.now]
 * @param {number} [args.staleDays]
 * @returns {{staleDays:number, staleCount:number, items:Array, oldestAgeDays:number|null}}
 */
export function buildFreshnessAlerts({ contentDrafts = [], now = Date.now(), staleDays = DEFAULT_STALE_DAYS } = {}) {
  const threshold = Number(staleDays) > 0 ? Math.floor(Number(staleDays)) : DEFAULT_STALE_DAYS;
  const items = (Array.isArray(contentDrafts) ? contentDrafts : [])
    .filter((d) => d && d.status === 'PUBLISHED' && d.publishedAt)
    .map((d) => ({
      id: d.id,
      title: d.title || d.targetQuery || 'Yayınlanan sayfa',
      wpUrl: d.wpUrl || null,
      publishedAt: d.publishedAt,
      ageDays: ageInDays(d.publishedAt, now),
    }))
    .filter((d) => d.ageDays != null && d.ageDays >= threshold)
    .sort((a, b) => b.ageDays - a.ageDays)
    .slice(0, MAX_ITEMS);
  return {
    staleDays: threshold,
    staleCount: items.length,
    items,
    oldestAgeDays: items.length ? items[0].ageDays : null,
  };
}

export default { buildFreshnessAlerts };
