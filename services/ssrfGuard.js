/**
 * SSRF koruması — kullanıcıdan gelen URL'leri SUNUCU TARAFINDA çekmeden önce
 * doğrular. Public/oturumsuz uçlar (ör. /api/audit lead-magnet taraması) için
 * kritik: saldırgan iç ağ adreslerini (127.x, 10.x, 192.168.x, link-local
 * 169.254.x cloud metadata, IPv6 loopback/ULA) taratamasın.
 *
 * Katmanlar:
 *   1. assertPublicHttpUrl — protokol/kimlik/host şekil kontrolü + ilk DNS
 *      çözümünde tüm IP'leri özel aralığa karşı doğrular (hızlı ret).
 *   2. ssrfSafeLookup'lı http/https agent — bağlantı anında host'u çözer,
 *      doğrular ve YALNIZ doğrulanan IP'ye bağlanır. Bu, hem DNS rebinding'i
 *      (TOCTOU: kontrol public, istek private) hem de REDIRECT hop'larını
 *      kapatır (her hop aynı agent'tan, dolayısıyla aynı lookup'tan geçer).
 *   3. beforeRedirect — her yönlendirme hedefinin protokol/host şeklini de
 *      senkron doğrular (derinlemesine savunma).
 * safeGet bu üçünü tek çağrıda birleştirir.
 */

import dns from 'node:dns/promises';
import dnsCb from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import axios from 'axios';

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

/** Bir IPv4/IPv6 adresinin özel/yerel/ayrılmış aralıkta olup olmadığı. */
export function isPrivateIp(ip) {
  const normalized = normalizeHostname(ip);
  if (net.isIP(normalized) === 4) {
    const p = normalized.split('.').map(Number);
    if (p.some((n) => Number.isNaN(n))) return true; // güvenli taraf
    if (p[0] === 0) return true;                       // 0.0.0.0/8
    if (p[0] === 10) return true;                      // 10/8
    if (p[0] === 127) return true;                     // loopback
    if (p[0] === 169 && p[1] === 254) return true;     // link-local + metadata
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true; // 172.16/12
    if (p[0] === 192 && p[1] === 168) return true;     // 192.168/16
    if (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) return true;
    if (p[0] === 192 && p[1] === 88 && p[2] === 99) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT 100.64/10
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true;
    if (p[0] === 198 && p[1] === 51 && p[2] === 100) return true;
    if (p[0] === 203 && p[1] === 0 && p[2] === 113) return true;
    if (p[0] >= 224) return true;                      // multicast/reserved
    return false;
  }
  const value = ipv6ToBigInt(normalized);
  if (value === null) return true;
  if (value === 0n || value === 1n) return true;
  if (value >> 32n === 0xffffn) {
    const v4 = Number(value & 0xffffffffn);
    return isPrivateIp(`${v4 >>> 24}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`);
  }
  if (ipv6Prefix(value, 0n, 96)) return true;
  if (ipv6Prefix(value, (0x64n << 112n) | (0xff9bn << 96n), 96)) return true;
  if (ipv6Prefix(value, (0x64n << 112n) | (0xff9bn << 96n) | (1n << 80n), 48)) return true;
  if (ipv6Prefix(value, 0x2001n << 112n, 32)) return true;
  if (ipv6Prefix(value, 0x2002n << 112n, 16)) return true;
  if (ipv6Prefix(value, 0xfc00n << 112n, 7)) return true;
  if (ipv6Prefix(value, 0xfe80n << 112n, 10)) return true;
  if (ipv6Prefix(value, 0xfec0n << 112n, 10)) return true;
  if (ipv6Prefix(value, 0xff00n << 112n, 8)) return true;
  return false;
}

/** Şekil kontrolü: protokol http/https, kimlik bilgisi yok, host yerel değil. */
export function assertUrlShapeAllowed(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Yalnızca http/https adresleri taranabilir.');
  }
  if (u.username || u.password) {
    throw new Error('URL kimlik bilgisi içeremez.');
  }
  const host = normalizeHostname(u.hostname);
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Yerel/iç ağ adresleri taranamaz.');
  }
  return host;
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
  const host = assertUrlShapeAllowed(u);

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

/**
 * Node http/https agent'larına verilen guarded `lookup`. Host'u çözer, çözülen
 * TÜM IP'leri doğrular ve yalnız doğrulanan adresi döndürür. Soket bu adrese
 * bağlanır (yeniden çözüm yok) → DNS rebinding kapanır; her redirect hop'u da
 * yeni bir bağlantı olduğundan aynı kontrolden geçer.
 *
 * Node lookup sözleşmesi: (hostname, options, callback). all:false ise
 * callback(err, address, family); all:true ise callback(err, [{address,family}]).
 */
export function ssrfSafeLookup(hostname, options, callback) {
  const cb = typeof options === 'function' ? options : callback;
  const opts = typeof options === 'function'
    ? {}
    : (typeof options === 'number' ? { family: options } : (options || {}));

  dnsCb.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return cb(err);
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: opts.family || 0 }];
    if (!list.length) {
      return cb(Object.assign(new Error('SSRF koruması: alan adı çözümlenemedi.'), { code: 'ENOTFOUND' }));
    }
    for (const a of list) {
      if (isPrivateIp(a.address)) {
        return cb(Object.assign(
          new Error('SSRF koruması: özel/yerel IP adresine bağlantı engellendi.'),
          { code: 'ESSRFBLOCKED' }
        ));
      }
    }
    if (opts.all) return cb(null, list);
    return cb(null, list[0].address, list[0].family);
  });
}

// Guarded lookup'lı tekil agent'lar (lookup saf; yeniden kullanım güvenli).
let _agents = null;
export function safeHttpAgents() {
  if (!_agents) {
    _agents = {
      httpAgent: new http.Agent({ lookup: ssrfSafeLookup }),
      httpsAgent: new https.Agent({ lookup: ssrfSafeLookup }),
    };
  }
  return _agents;
}

/**
 * Yanıt gövdesi bayt tavanı.
 *
 * ⚠️ NEDEN VARSAYILAN GEREKLİ: axios'ta `maxContentLength` verilmezse varsayılan **-1**'dir,
 * yani SINIRSIZ. safeGet eskiden limit verilmediğinde anahtarı config'e hiç koymuyordu →
 * çağıranın 9'u (geoController.fetchHtml dahil) sınırsız çekiyordu. `POST /api/audit`
 * oturumsuz ve kullanıcının verdiği URL'yi çeker; saldırgan kendi sunucusundan devasa bir
 * gövde akıtıp sunucu belleğini tüketebilirdi (apiWriteLimiter yalnız istek SAYISINI sınırlar,
 * istek başına belleği değil).
 *
 * 8MB, açık limit veren çağıranlar için ZATEN üst sınırdı — yani hiçbir mevcut çağıran
 * bunun üstüne çıkamıyordu; değişen tek şey, limit VERMEYENLERİN sınırsız kalmaması.
 */
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MIN_RESPONSE_BYTES = 64 * 1024;

/** Verilen limiti [64KB, 8MB] aralığına oturtur; geçersiz/eksikse tavanı döndürür. */
export function resolveResponseLimit(maxContentLength) {
  const n = Number(maxContentLength);
  if (!Number.isFinite(n)) return MAX_RESPONSE_BYTES;
  return Math.max(MIN_RESPONSE_BYTES, Math.min(n, MAX_RESPONSE_BYTES));
}

/**
 * İçerik tipine göre en-az-yetki limitleri. 8MB tavanı bir EMNİYET SUPABIDIR,
 * hedef değil: bir robots.txt'in 8MB olmasının meşru bir sebebi yoktur.
 * Beklenen boyutu bilinen çağrılar bunlardan birini geçmeli.
 *
 * ROBOTS_TXT — Google yalnız ilk 500 KiB'ı ayrıştırır; ötesi zaten yok sayılır.
 * LLMS_TXT   — kısa Markdown özet dosyası.
 * JSON_API   — üçüncü taraf JSON uçları (ör. Wikidata arama, limit=5).
 * PAGE_HTML  — tam sayfa HTML.
 *   ⚠️ 2MB ile başlamıştı, 4MB'a ÇIKARILDI (öz-inceleme, 08-01): bu limit public
 *   `POST /api/audit` yolunda da kullanılıyor ve o yol ürünün lead magnet'i. Limit
 *   aşılınca axios KIRPMAZ, FIRLATIR → aday müşterinin ağır sayfası gerçek skor
 *   yerine placeholder alırdı. 8MB'a kıyasla 2MB'ın güvenlik kazancı marjinal
 *   (ikisi de belleği sınırlar), yanlış-negatif maliyeti ise gerçek. 4MB gerçek
 *   dünyadaki en ağır HTML belgelerinin de üstünde ve hâlâ gerçek bir sınır.
 */
export const FETCH_LIMITS = Object.freeze({
  ROBOTS_TXT: 512 * 1024,
  LLMS_TXT: 512 * 1024,
  JSON_API: 256 * 1024,
  PAGE_HTML: 4 * 1024 * 1024,
});

/** Her redirect hop'unun protokol/host şeklini senkron doğrular (derinlemesine savunma). */
export function assertRedirectAllowed(options) {
  const protocol = String(options?.protocol || '').toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('SSRF koruması: yönlendirme yalnızca http/https olabilir.');
  }
  const host = normalizeHostname(String(options?.hostname || options?.host || '').replace(/:\d+$/, ''));
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('SSRF koruması: yönlendirme yerel/iç ağ adresine yapılamaz.');
  }
}

/**
 * SSRF'e karşı sertleştirilmiş axios.get. Kullanıcı kontrollü URL'ler için
 * `axios.get` yerine BUNU kullan. Redirect + DNS rebinding'e karşı korur.
 *
 * @param {string} rawUrl
 * @param {{timeout?:number, maxRedirects?:number, responseType?:string, maxContentLength?:number,
 *          headers?:object, validateStatus?:(s:number)=>boolean}} [opts]
 */
export async function safeGet(rawUrl, {
  timeout = 8000,
  maxRedirects = 3,
  responseType = 'text',
  maxContentLength,
  headers = {},
  validateStatus = () => true,
} = {}) {
  const url = await assertPublicHttpUrl(rawUrl); // şekil + ilk DNS doğrulaması
  const { httpAgent, httpsAgent } = safeHttpAgents();
  const cappedRedirects = Math.max(0, Math.min(Number(maxRedirects) || 0, 5));
  // Limit verilmese bile HER ZAMAN bir tavan geçilir (bkz. MAX_RESPONSE_BYTES).
  const responseLimit = resolveResponseLimit(maxContentLength);

  return axios.get(url, {
    timeout,
    responseType,
    maxContentLength: responseLimit,
    maxRedirects: cappedRedirects,
    httpAgent,
    httpsAgent,
    beforeRedirect: (redirectOptions) => assertRedirectAllowed(redirectOptions),
    validateStatus,
    headers: { 'User-Agent': 'GEO-SaaS-Bot/1.0', ...headers },
  });
}

export default {
  assertPublicHttpUrl,
  assertUrlShapeAllowed,
  isPrivateIp,
  ssrfSafeLookup,
  safeHttpAgents,
  assertRedirectAllowed,
  resolveResponseLimit,
  MAX_RESPONSE_BYTES,
  FETCH_LIMITS,
  safeGet,
};
