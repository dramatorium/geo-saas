/**
 * Render servisi için bağımsız SSRF guard'ı (ana app'ten import edemez — ayrı
 * container). Hem ana navigasyon URL'i hem her alt-kaynak (page.route) için
 * kullanılır. Headless tarayıcı bir SSRF yükselticisidir: çözülen TÜM IP'leri
 * özel aralığa karşı doğrularız; container ayrıca postgres/redis ağından izoledir.
 */

import dns from 'node:dns/promises';
import net from 'node:net';

export function isPrivateIp(ip) {
  if (net.isIP(ip) === 4) {
    const p = ip.split('.').map(Number);
    if (p.some((n) => Number.isNaN(n))) return true;
    if (p[0] === 0) return true;
    if (p[0] === 10) return true;
    if (p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true; // link-local + cloud metadata
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT
    if (p[0] >= 224) return true;
    return false;
  }
  const v = String(ip).toLowerCase();
  if (v === '::1' || v === '::') return true;
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  if (v.startsWith('fe80')) return true;
  if (v.startsWith('fc') || v.startsWith('fd')) return true;
  return false;
}

/** Hızlı senkron blok: localhost/.local/.internal + özel IP-literal. */
export function isBlockedHostnameSync(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIP(h) && isPrivateIp(h)) return true;
  return false;
}

const cache = new Map(); // hostname -> { at, allowed }
const TTL_MS = 60_000;

/** Host izinli mi? Çözülen tüm IP'ler public olmalı. Kısa süreli cache'li. */
export async function isHostAllowed(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (isBlockedHostnameSync(h)) return false;
  if (net.isIP(h)) return !isPrivateIp(h);

  const c = cache.get(h);
  if (c && Date.now() - c.at < TTL_MS) return c.allowed;

  let allowed = false;
  try {
    const recs = await dns.lookup(h, { all: true });
    allowed = recs.length > 0 && recs.every((r) => !isPrivateIp(r.address));
  } catch {
    allowed = false;
  }
  cache.set(h, { at: Date.now(), allowed });
  return allowed;
}

/** Ana navigasyon URL'ini doğrular; güvenliyse normalize string döner, değilse fırlatır. */
export async function assertPublicHttpUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('geçersiz URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('yalnız http/https');
  if (u.username || u.password) throw new Error('URL kimlik bilgisi içeremez');
  if (!(await isHostAllowed(u.hostname))) throw new Error('engellenen host (SSRF)');
  return u.toString();
}

export default { isPrivateIp, isBlockedHostnameSync, isHostAllowed, assertPublicHttpUrl };
