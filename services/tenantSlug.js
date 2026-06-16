/**
 * Tenant URL slug'ı — ham CUID yerine insan-okunur tanımlayıcı (`/tenant/lagantyapi-com`).
 * Erişim zaten requireTenantAccess ile korumalı (slug gizli değil); bu salt kozmetik/profesyonellik.
 *
 * Saf `slugify` (ağsız) + `generateUniqueTenantSlug` (db enjekte edilebilir; çakışmada -2/-3).
 */

const TR_MAP = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };

/** Bir metni URL-güvenli slug'a çevirir (TR karakter dönüşümü + nokta→tire). */
export function slugify(input) {
  let s = String(input || '').trim();
  // url ise hostname'i al (www atılır)
  try {
    if (/^https?:\/\//i.test(s) || /\./.test(s)) {
      const host = /^https?:\/\//i.test(s) ? new URL(s).hostname : s.split('/')[0];
      if (host && host.includes('.')) s = host.replace(/^www\./i, '');
    }
  } catch { /* url değilse metni kullan */ }
  s = s.replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => TR_MAP[c] || c).toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'site';
}

/**
 * Benzersiz slug üretir. existsFn(slug)→bool veya db verilirse tenant.findFirst ile kontrol.
 * Çakışırsa `-2`, `-3`… ekler.
 * @returns {Promise<string>}
 */
export async function generateUniqueTenantSlug({ name, url } = {}, { db, existsFn, excludeId = null } = {}) {
  const base = slugify(url || name || 'site');
  const exists = existsFn || (async (slug) => {
    if (!db?.tenant?.findFirst) return false;
    const row = await db.tenant.findFirst({ where: { slug }, select: { id: true } });
    return Boolean(row && row.id !== excludeId);
  });
  let candidate = base;
  for (let i = 2; i < 1000; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await exists(candidate))) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${Date.now().toString(36)}`; // aşırı çakışma (olmaz) → zaman ekiyle garanti
}

export default { slugify, generateUniqueTenantSlug };
