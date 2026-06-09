/**
 * Render servisi için bağımsız SSRF guard'ı (ana app'ten import edemez — ayrı
 * container). Hem ana navigasyon URL'i hem her alt-kaynak (page.route) için
 * kullanılır. Headless tarayıcı bir SSRF yükselticisidir: çözülen TÜM IP'leri
 * özel aralığa karşı doğrularız; container ayrıca postgres/redis ağından izoledir.
 */

import dns from 'node:dns/promises';
import net from 'node:net';

function normalizeHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h;
}

function ipv6ToBigInt(ip) {
  if (net.isIP(ip) !== 6) return null;
  let value = String(ip).toLowerCase().split('%')[0];
  const ipv4Match = value.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (ipv4Match) {
    const octets = ipv4Match[1].split('.').map(Number);
    const tail = `${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
    value = value.slice(0, -ipv4Match[1].length) + tail;
  }

  const halves = value.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const groups = halves.length === 2
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left;
  if (groups.length !== 8) return null;
  return groups.reduce((out, group) => (out << 16n) | BigInt(`0x${group || '0'}`), 0n);
}

function ipv6Prefix(value, prefix, bits) {
  return value >> BigInt(128 - bits) === prefix >> BigInt(128 - bits);
}

export function isPrivateIp(ip) {
  const normalized = normalizeHostname(ip);
  if (net.isIP(normalized) === 4) {
    const p = normalized.split('.').map(Number);
    if (p.some((n) => Number.isNaN(n))) return true;
    if (p[0] === 0) return true;
    if (p[0] === 10) return true;
    if (p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true; // link-local + cloud metadata
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) return true;
    if (p[0] === 192 && p[1] === 88 && p[2] === 99) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true; // benchmark
    if (p[0] === 198 && p[1] === 51 && p[2] === 100) return true; // documentation
    if (p[0] === 203 && p[1] === 0 && p[2] === 113) return true;  // documentation
    if (p[0] >= 224) return true;
    return false;
  }
  const value = ipv6ToBigInt(normalized);
  if (value === null) return true;
  if (value === 0n || value === 1n) return true; // unspecified / loopback
  if (value >> 32n === 0xffffn) {
    const v4 = Number(value & 0xffffffffn);
    return isPrivateIp(`${v4 >>> 24}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`);
  }
  if (ipv6Prefix(value, 0n, 96)) return true; // IPv4-compatible/reserved
  if (ipv6Prefix(value, (0x64n << 112n) | (0xff9bn << 96n), 96)) return true; // NAT64
  if (ipv6Prefix(value, (0x64n << 112n) | (0xff9bn << 96n) | (1n << 80n), 48)) return true;
  if (ipv6Prefix(value, 0x2001n << 112n, 32)) return true; // Teredo
  if (ipv6Prefix(value, 0x2002n << 112n, 16)) return true; // 6to4
  if (ipv6Prefix(value, 0xfc00n << 112n, 7)) return true;  // unique-local
  if (ipv6Prefix(value, 0xfe80n << 112n, 10)) return true; // link-local
  if (ipv6Prefix(value, 0xfec0n << 112n, 10)) return true; // deprecated site-local
  if (ipv6Prefix(value, 0xff00n << 112n, 8)) return true;  // multicast
  return false;
}

/** Hızlı senkron blok: localhost/.local/.internal + özel IP-literal. */
export function isBlockedHostnameSync(hostname) {
  const h = normalizeHostname(hostname);
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIP(h) && isPrivateIp(h)) return true;
  return false;
}

/** Host'u çözer, tüm IP'leri doğrular ve bağlantıda kullanılacak public IP'yi döndürür. */
export async function resolvePublicAddress(hostname, lookup = dns.lookup) {
  const h = normalizeHostname(hostname);
  if (isBlockedHostnameSync(h)) throw new Error('engellenen host (SSRF)');
  if (net.isIP(h)) return { address: h, family: net.isIP(h) };

  let recs;
  try {
    recs = await lookup(h, { all: true, verbatim: true });
  } catch {
    throw new Error('alan adı çözümlenemedi');
  }
  if (!Array.isArray(recs) || !recs.length) throw new Error('alan adı çözümlenemedi');
  if (recs.some((r) => isPrivateIp(r.address))) throw new Error('engellenen host (SSRF)');
  return recs[0];
}

/** Host izinli mi? Her çağrıda taze DNS çözümü yapar; pozitif sonuç cache'lenmez. */
export async function isHostAllowed(hostname) {
  try {
    await resolvePublicAddress(hostname);
    return true;
  } catch {
    return false;
  }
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

export default {
  isPrivateIp,
  isBlockedHostnameSync,
  resolvePublicAddress,
  isHostAllowed,
  assertPublicHttpUrl,
};
