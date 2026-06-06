/**
 * SSRF koruması — kullanıcıdan gelen URL'leri SUNUCU TARAFINDA çekmeden önce
 * doğrular. Public/oturumsuz uçlar (ör. /api/audit lead-magnet taraması) için
 * kritik: saldırgan iç ağ adreslerini (127.x, 10.x, 192.168.x, link-local
 * 169.254.x cloud metadata, IPv6 loopback/ULA) taratamasın.
 *
 * Yaklaşım: protokolü http/https'e kısıtla, kimlik bilgisini reddet, host'u
 * çözümle ve çözülen TÜM IP'leri özel/yerel aralıklara karşı kontrol et.
 */

import dns from 'node:dns/promises';
import net from 'node:net';

/** Bir IPv4/IPv6 adresinin özel/yerel/ayrılmış aralıkta olup olmadığı. */
export function isPrivateIp(ip) {
  if (net.isIP(ip) === 4) {
    const p = ip.split('.').map(Number);
    if (p.some((n) => Number.isNaN(n))) return true; // güvenli taraf
    if (p[0] === 0) return true;                       // 0.0.0.0/8
    if (p[0] === 10) return true;                      // 10/8
    if (p[0] === 127) return true;                     // loopback
    if (p[0] === 169 && p[1] === 254) return true;     // link-local + metadata
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true; // 172.16/12
    if (p[0] === 192 && p[1] === 168) return true;     // 192.168/16
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT 100.64/10
    if (p[0] >= 224) return true;                      // multicast/reserved
    return false;
  }
  const v = String(ip).toLowerCase();
  if (v === '::1' || v === '::') return true;          // loopback / unspecified
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7)); // IPv4-mapped
  if (v.startsWith('fe80')) return true;               // link-local
  if (v.startsWith('fc') || v.startsWith('fd')) return true;  // unique-local fc00::/7
  return false;
}

/**
 * URL'i public-http güvenli mi diye doğrular. Geçersiz/yerel ise hata fırlatır,
 * geçerliyse normalize URL string'ini döndürür.
 * @param {string} rawUrl
 * @returns {Promise<string>}
 */
export async function assertPublicHttpUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('Geçersiz URL.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Yalnızca http/https adresleri taranabilir.');
  }
  if (u.username || u.password) {
    throw new Error('URL kimlik bilgisi içeremez.');
  }

  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Yerel/iç ağ adresleri taranamaz.');
  }

  let ips;
  if (net.isIP(host)) {
    ips = [host];
  } else {
    let records;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error('Alan adı çözümlenemedi.');
    }
    ips = records.map((r) => r.address);
  }

  if (!ips.length) {
    throw new Error('Alan adı çözümlenemedi.');
  }
  for (const ip of ips) {
    if (isPrivateIp(ip)) {
      throw new Error('Yerel/özel ağ adresleri taranamaz (SSRF koruması).');
    }
  }
  return u.toString();
}

export default { assertPublicHttpUrl, isPrivateIp };
