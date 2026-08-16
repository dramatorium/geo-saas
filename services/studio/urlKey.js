/**
 * Kanonik adres normalizasyonu — doküman TEKİLLİĞİNİN tek kaynağı.
 *
 * `ContentDocument.canonicalUrlKey` bu fonksiyonun çıktısıdır ve
 * `@@unique([tenantId, canonicalUrlKey])` bunun üzerine kuruludur. Ham
 * `canonicalUrl` tekillik anahtarı OLARAK KULLANILAMAZ: aynı sayfa keşif
 * yoluna göre altı farklı yazımla gelebilir
 *   http://Example.com/a/ · https://www.example.com/a · https://example.com:443/a
 *   https://example.com/a?b=2&a=1 · https://example.com/a?a=1&b=2 · …/a#bolum
 * ve her biri ayrı doküman açsaydı analiz, revision ve dağıtım aynı sayfa için
 * bölünürdü.
 *
 * ⚠️ ŞEMA DÜŞÜRÜLÜR (http/https ayrımı anahtarda YOK). Sebep: sitenin HTTPS'e
 *    geçmesi aynı sayfayı ikinci kez keşfettirmemeli. Ham adres ayrıca
 *    `canonicalUrl` alanında saklanıyor, yani bilgi kaybı yok.
 * ⚠️ FRAGMENT (#…) DÜŞÜRÜLÜR: sunucuya hiç gitmez, ayrı sayfa değildir.
 * ⚠️ SORGU KORUNUR ama anahtarlar SIRALANIR: `?a=1&b=2` ile `?b=2&a=1` aynı
 *    kaynaktır. Sorguyu tamamen atmak yanlış olurdu (`?p=12` gibi gerçek sayfa
 *    kimlikleri sorguda yaşıyor).
 * ⚠️ İZLEME PARAMETRELERİ DÜŞÜRÜLÜR: utm_ önekliler, gclid, fbclid, msclkid…
 *    aynı sayfanın kampanya varyantıdır, ayrı doküman değil.
 * ⚠️ BÜYÜK/KÜÇÜK HARF: yalnız host küçültülür. Yol büyük/küçük harfe DUYARLIDIR
 *    (çoğu Linux sunucuda /Hakkimizda ile /hakkimizda farklı kaynaktır).
 */

const TRACKING_PARAMS = new Set([
  'gclid', 'fbclid', 'msclkid', 'dclid', 'yclid', 'ttclid', 'igshid',
  'mc_cid', 'mc_eid', 'ref_src', '_ga', '_gl',
]);

const DEFAULT_PORTS = new Set(['80', '443']);

/**
 * Adresi URL nesnesine çevirir; şemasızsa https varsayar.
 *
 * ⚠️ GİRDİ STRING OLMAK ZORUNDA (`String(raw)` ile zorlamıyoruz). Sayı gelirse
 *    zorlama sessiz bir felaket üretiyordu: `42` → `https://42` → Node bunu
 *    IPv4 sanıp `0.0.0.42` host"una çeviriyor, yani ÇÖP GİRDİ GEÇERLİ BİR
 *    DOKÜMAN ANAHTARI oluyordu (bu depoda testle ölçüldü).
 *
 * ⚠️ ŞEMASIZ girdide otorite gerçekten host GİBİ görünmeli: nokta içermeli ya da
 *    localhost olmalı. Bu kural olmadan `bozuk` metni `https://bozuk` diye
 *    ayrıştırılıyor ve iki ayrı çöp girdi AYNI dokümanmış gibi eşleşiyordu.
 */
export function parseUrlLoose(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  if (!hasScheme) {
    const authority = value.split(/[/?#]/, 1)[0];
    const host = authority.replace(/^[^@]*@/, '').replace(/:\d+$/, '');
    const isLocalhost = host.toLowerCase() === 'localhost';
    if (!isLocalhost && !host.includes('.')) return null;
  }

  try {
    const url = new URL(hasScheme ? value : `https://${value}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * Tekillik anahtarı üretir. Çözümlenemeyen adres için `null` döner — çağıran
 * bunu 400 ile reddetmelidir (sessiz boş anahtar İKİ farklı sayfayı aynı
 * dokümana çökertirdi).
 *
 * @param {string} raw
 * @returns {string|null}  "host/yol?sıralı-sorgu" biçiminde anahtar
 */
export function canonicalUrlKey(raw) {
  const url = parseUrlLoose(raw);
  if (!url) return null;

  let host = url.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  if (!host) return null;

  const port = url.port && !DEFAULT_PORTS.has(url.port) ? `:${url.port}` : '';

  // Yolu normalize et: yüzde-kodlamayı tek biçime indir, çoklu slash'ı tekle,
  // sondaki slash'ı düşür (kök hariç).
  let path;
  try {
    path = decodeURI(url.pathname);
  } catch {
    path = url.pathname; // bozuk kodlama: ham yol
  }
  /* ⚠️⚠️ UNICODE NORMALIZASYONU (08-17 hata düzeltmesi). `decodeURI` yüzde
     kodlamayı çözüyor ama NFC/NFD ayrımını çözmüyor: macOS'tan yapıştırılan ya
     da bazı araçlardan gelen "çatı" (NFD, c + birleştirici) ile sitemap'ten
     gelen "çatı" (NFC) FARKLI anahtar üretiyordu. Ölçüldü: aynı sayfa için
     `@@unique([tenantId, canonicalUrlKey])` İKİ ayrı ContentDocument açıyor,
     analiz/revision/dağıtım aynı sayfa için ikiye bölünüyordu. Bu dosyanın
     kendi başlığındaki senaryonun tam olarak kendisi. */
  path = path.normalize('NFC');
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.replace(/\/+$/, '');
  if (!path) path = '/';

  const params = [];
  for (const [key, value] of url.searchParams.entries()) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_')) continue;
    if (TRACKING_PARAMS.has(lower)) continue;
    params.push([key, value]);
  }
  // Anahtar, sonra değer: aynı anahtarın çok değerli hali de kararlı sıralanır.
  params.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const query = params.length
    ? `?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';

  return `${host}${port}${path}${query}`;
}

/** İki adres aynı kaynağı mı gösteriyor? */
export function sameDocument(a, b) {
  const keyA = canonicalUrlKey(a);
  const keyB = canonicalUrlKey(b);
  return Boolean(keyA) && keyA === keyB;
}

/** Adres bu origin'e mi ait? Tenant sınırı kontrolünde kullanılır. */
export function belongsToOrigin(rawUrl, rawOrigin) {
  const url = parseUrlLoose(rawUrl);
  const origin = parseUrlLoose(rawOrigin);
  if (!url || !origin) return false;
  const stripWww = (h) => (h.toLowerCase().startsWith('www.') ? h.toLowerCase().slice(4) : h.toLowerCase());
  return stripWww(url.hostname) === stripWww(origin.hostname);
}

/**
 * Edge sayfa onbelleginin anahtari.
 *
 * ⚠️⚠️ TEK YERDEN URETILIYOR (08-17 hata duzeltmesi). Anahtar bicimi yalnizca
 *    `edgeController` icinde yaziliydi ve HICBIR YERDE gecersiz kilinmiyordu:
 *    `grep -rn "edge:page"` tum depoda tek isabet veriyordu. Kardeslerinin
 *    (`edge:assets`, `edge:llmstxt`, `edge:coaching`, `edge:content-drafts`)
 *    hepsinin gecersiz kilma yolu var, yalniz bu atlanmisti.
 *    Sonuc: kullanici "Geri al"a basiyor, panel geri alindi diyor, ama uc 5
 *    dakika boyunca ESKI manifesti servis etmeye devam ediyordu. Worker'in
 *    kendi Cloudflare onbellegi de 300 sn, iki katman hizali degil: en kotu
 *    halde ~10 dakika. Geri alma bir emniyet ozelligi; gecikmeli calisan geri
 *    alma calismayan geri almadir. Ayni gecikme ters yonde de var: yeni teslim,
 *    daha once 404 onbellege girdiyse 5 dakika gorunmuyor.
 * ⚠️ Anahtari gecersiz kilan taraf onu IKINCI KEZ elle kurarsa iki bicim
 *    ayrisir; bu yuzden uretim tek fonksiyonda.
 */
export function edgePageCacheKey(tenantId, rawUrl, fallback = null) {
  return `edge:page:${tenantId}:${canonicalUrlKey(rawUrl) || fallback || ''}`;
}

export default { parseUrlLoose, canonicalUrlKey, sameDocument, belongsToOrigin, edgePageCacheKey };
