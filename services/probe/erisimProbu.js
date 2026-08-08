/**
 * ERİŞİM PROBU — "yurtdışından / tanınmayan IP'den görünüyor musun?"
 *
 * NE İŞE YARAR: Bir sitenin AI motorlarınca alıntılanmamasının sebebi içerik
 * olmayabilir; site yabancı ya da itibarsız IP'leri WAF'ında kesiyor olabilir.
 * GPTBot, ClaudeBot ve PerplexityBot ABD/AB bulut IP'lerinden geliyor. Site
 * yurtdışına kapalıysa motorlar sayfayı HİÇ okuyamıyor. Bu prob o duvarı
 * teşhis eder ve nedensel, düzeltilebilir bir bulgu üretir.
 *
 * ⚠️⚠️ TASARIMIN ÇEKİRDEĞİ: KARAR TEK ÖRNEKTEN DEĞİL, DESENDEN ÇIKAR.
 *    Tor çıkışları kamuya açık engel listelerinde; OpenAI/Anthropic'in tarayıcı
 *    IP'leri DEĞİL. Yani "bir Tor çıkışı 403 yedi" hiçbir şey kanıtlamaz —
 *    tek başına kullanılırsa yanlış pozitif üretir. Tor'un buradaki DEĞERİ
 *    ucuz olması: 3 VPS 3 veri noktası verir, Tor 40 tane verir. Ülkeye göre
 *    korelasyon ancak bu örneklemle görülür:
 *      TR 8/8 geçti, DE 0/8, US 0/8   → ülke kuralı (aranan bulgu)
 *      hepsi 0/24                      → sert duvar
 *      aynı ülkede 5/8                 → IP itibarına göre challenge / hız limiti
 *    Tek çıkışa bakan bir sürüm yazma; `karar()` bunu zaten reddediyor.
 *
 * ⚠️⚠️ DEVRE ÇÖKMESİ ENGEL SAYILMAZ. Tor devreleri sık sık zaman aşımına
 *    uğrar; bunu "site engelliyor" diye okursan her siteyi engelli ilan
 *    edersin. `hata` sınıfı geçerli örnek sayılmıyor: oran YALNIZ sunucuya
 *    ulaşabilmiş örnekler üzerinden hesaplanıyor, hepsi çöktüyse karar
 *    `belirsiz` — "engelli" DEĞİL.
 *
 * ⚠️ NE İDDİA EDİLİR, NE EDİLMEZ: çıktı "yurtdışı/tanınmayan çıkışlara kapalı"
 *    der. "GPTBot engelleniyor" DEMEZ — o ancak Edge telemetrisi
 *    (`recordAiCrawlHit`) teyit ederse söylenebilir. Ölçtüğünle çıkardığın
 *    sonucu ayırmak ürünün ayırt edici özelliği; raporda karıştırma.
 *    `rapor()` güvenli cümleyi üretiyor, kendi cümleni yazma.
 *
 * ⚠️ `safeGet` YOLUNA DOKUNULMADI. Bu ayrı bir yol ve bayrakla kapalı
 *    (`ACCESS_PROBE=false` varsayılan). Sebep: SOCKS agent'a geçildiğinde
 *    ssrfGuard'ın `ssrfSafeLookup`'ı devre dışı kalır. Tor'a çıkan istek zaten
 *    senin iç ağına ulaşamaz (çıkış düğümü 10.x'e route edemez), yani asıl
 *    SSRF vektörü kapanıyor — ama bu yolu normal taramaya BAĞLAMA, koruma
 *    oradan gelmeye devam etmeli.
 */

import crypto from 'node:crypto';

/** Bir ülkeyi yargılamak için gereken en az GEÇERLİ örnek (sunucuya ulaşmış). */
export const MIN_GECERLI = 4;

/** Geçiş oranı eşikleri — arası "değişken". */
const ACIK_ESIK = 0.8;
const KAPALI_ESIK = 0.2;

/**
 * Challenge/engel imzaları. Durum kodu tek başına yetmiyor: Cloudflare
 * challenge'ı 403 de 503 de döndürebiliyor, bazı WAF'lar 200 ile challenge
 * sayfası basıyor. İmza + kod birlikte bakılıyor.
 */
const CHALLENGE_IZLERI = [
  'just a moment',            // Cloudflare Managed Challenge
  'attention required',       // Cloudflare firewall bloğu
  'checking your browser',    // eski Cloudflare IUAM
  'cf-chl',                   // Cloudflare challenge script/çerezi
  'incapsula incident',       // Imperva/Incapsula
  'access denied',            // genel WAF
  'request unsuccessful',     // Akamai
  'sucuri website firewall',
  'datadome',
  'ddos-guard',
  'are you a robot',
];

/** Sunucuya ULAŞMIŞ sayılan sınıflar — oran bunlar üzerinden hesaplanır. */
const GECERLI_SINIFLAR = new Set(['gecti', 'challenge', 'engel']);

/** Metni karşılaştırma için normalize eder (boşluk/büyüklük gürültüsü atılır). */
export function normalizeIcerik(metin) {
  return String(metin || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize edilmiş içeriğin kısa parmak izi. */
export function icerikOzeti(metin) {
  const n = normalizeIcerik(metin);
  if (!n) return null;
  return crypto.createHash('sha1').update(n).digest('hex').slice(0, 16);
}

/**
 * Tek bir örneği sınıflar. SAF — ağ yok, yan etki yok.
 *
 * @param {{status?:number, govde?:string, hata?:string}} ornek
 * @returns {'gecti'|'challenge'|'engel'|'hata'}
 */
export function siniflandir(ornek = {}) {
  // ⚠️ Ağ hatası ÖNCE bakılır: devre çökmesi engel değildir (dosya başı notu).
  if (ornek.hata) return 'hata';

  const kod = Number(ornek.status);
  if (!Number.isFinite(kod)) return 'hata';

  const govde = normalizeIcerik(ornek.govde).slice(0, 4000);
  const challenge = CHALLENGE_IZLERI.some((iz) => govde.includes(iz));

  // ⚠️ 200 + challenge imzası GERÇEK bir vaka: bazı WAF'lar challenge sayfasını
  //    200 ile basıyor. Yalnız koda bakan bir sürüm bunu "geçti" sayardı.
  if (challenge) return 'challenge';
  if (kod === 403 || kod === 429 || kod === 451 || kod === 503) return 'engel';
  if (kod >= 200 && kod < 400) return 'gecti';
  // 5xx (503 hariç) siteye ait bir arıza; engel diye okunmamalı.
  return kod >= 500 ? 'hata' : 'engel';
}

/**
 * Bir ülke grubunun durumunu örneklerden çıkarır. SAF.
 * @returns {{durum:'acik'|'kapali'|'degisken'|'belirsiz', gecerli:number, gecen:number, oran:number|null}}
 */
export function ulkeDurumu(ornekler = []) {
  const siniflar = ornekler.map((o) => o.sinif || siniflandir(o));
  const gecerli = siniflar.filter((s) => GECERLI_SINIFLAR.has(s)).length;
  const gecen = siniflar.filter((s) => s === 'gecti').length;

  if (gecerli < MIN_GECERLI) {
    return { durum: 'belirsiz', gecerli, gecen, oran: null };
  }
  const oran = gecen / gecerli;
  if (oran >= ACIK_ESIK) return { durum: 'acik', gecerli, gecen, oran };
  if (oran <= KAPALI_ESIK) return { durum: 'kapali', gecerli, gecen, oran };
  return { durum: 'degisken', gecerli, gecen, oran };
}

/**
 * Desenden karar üretir. SAF — probun tüm değeri burada.
 *
 * @param {{sinif?:string, ozet?:string|null, status?:number}} temel
 *        Kendi sunucumuzdan (safeGet, dürüst UA) alınan referans örnek.
 * @param {Record<string, Array>} ulkeler  ülke kodu → örnek dizisi
 */
export function karar(temel = {}, ulkeler = {}) {
  const temelSinif = temel.sinif || siniflandir(temel);

  const detay = {};
  for (const [ulke, ornekler] of Object.entries(ulkeler)) {
    detay[ulke] = ulkeDurumu(ornekler);
  }
  const yargilanan = Object.entries(detay).filter(([, d]) => d.durum !== 'belirsiz');
  const gecerliToplam = Object.values(detay).reduce((t, d) => t + d.gecerli, 0);

  const govde = { ulkeler: detay, gecerliToplam, guven: guvenSeviyesi(gecerliToplam, yargilanan.length) };

  // ⚠️ TEMEL ÖRNEK GEÇMEDİYSE KARAR YOK. Site bize de kapalıysa/çökmüşse
  //    ülke kuralı iddiası saçma olur — sorun ağda değil, sitede.
  if (temelSinif !== 'gecti') {
    return { ...govde, karar: 'belirsiz', sebep: 'temel-ornek-gecmedi', temelSinif };
  }
  if (yargilanan.length === 0) {
    return { ...govde, karar: 'belirsiz', sebep: 'yeterli-gecerli-ornek-yok', temelSinif };
  }

  const acik = yargilanan.filter(([, d]) => d.durum === 'acik');
  const kapali = yargilanan.filter(([, d]) => d.durum === 'kapali');
  const degisken = yargilanan.filter(([, d]) => d.durum === 'degisken');

  // ⚠️ ARANAN BULGU: bir ülke açık, bir başkası kapalı ⇒ coğrafi kural.
  //    Tek ülkeyle bu deseni göremezsin; en az iki ülke örneklenmeli.
  if (acik.length > 0 && kapali.length > 0) {
    return {
      ...govde,
      karar: 'ulke-kurali',
      sebep: 'ulkeler-ayrisiyor',
      temelSinif,
      acikUlkeler: acik.map(([u]) => u),
      kapaliUlkeler: kapali.map(([u]) => u),
    };
  }

  if (kapali.length === yargilanan.length) {
    return { ...govde, karar: 'sert-duvar', sebep: 'tum-cikislar-kapali', temelSinif };
  }

  if (degisken.length > 0 && kapali.length === 0) {
    return { ...govde, karar: 'degisken', sebep: 'ayni-ulkede-karisik', temelSinif };
  }

  // Hepsi açık — içerik aynı mı? Farklıysa cloaking şüphesi.
  if (temel.ozet) {
    const gecenOzetler = Object.values(ulkeler)
      .flat()
      .filter((o) => (o.sinif || siniflandir(o)) === 'gecti' && o.ozet)
      .map((o) => o.ozet);
    if (gecenOzetler.length >= MIN_GECERLI) {
      const farkli = gecenOzetler.filter((o) => o !== temel.ozet).length;
      if (farkli / gecenOzetler.length >= ACIK_ESIK) {
        return { ...govde, karar: 'farkli-icerik', sebep: 'ozet-uyusmuyor', temelSinif };
      }
    }
  }

  return { ...govde, karar: 'acik', sebep: 'tum-cikislar-gecti', temelSinif };
}

/** Örnek sayısına göre güven — rapora YAZILIR, gizlenmez. */
function guvenSeviyesi(gecerliToplam, yargilananUlke) {
  if (yargilananUlke >= 2 && gecerliToplam >= 16) return 'yuksek';
  if (yargilananUlke >= 2 && gecerliToplam >= 8) return 'orta';
  return 'dusuk';
}

/**
 * Rapor cümlesi. SAF.
 *
 * ⚠️ CÜMLELERİ BURADAN AL, ELDE YAZMA. Hiçbiri "GPTBot engelleniyor" demiyor:
 *    prob yalnız TANINMAYAN ÇIKIŞLARI ölçüyor, AI tarayıcısını değil. O iddiayı
 *    ancak `recordAiCrawlHit` telemetrisi destekleyebilir.
 */
export function rapor(sonuc) {
  const u = sonuc?.ulkeler || {};
  const say = (k) => Object.entries(u).filter(([, d]) => d.durum === k).map(([x]) => x.toUpperCase());

  switch (sonuc?.karar) {
    case 'ulke-kurali':
      return `Siteniz ${say('acik').join(', ')} çıkışlı isteklere yanıt veriyor, ${say('kapali').join(', ')} çıkışlarına kapalı. Bu bir coğrafi erişim kuralına benziyor; AI motorlarının tarayıcıları yurtdışı bulut IP'lerinden geliyor.`;
    case 'sert-duvar':
      return 'Siteniz denenen tüm dış çıkışlara kapalı; yalnız bizim doğrudan isteğimiz yanıt aldı. Tanınmayan istemcileri kesen bir güvenlik kuralı var.';
    case 'degisken':
      return 'Siteniz aynı ülkeden gelen isteklerin bir kısmına yanıt verip bir kısmını kesiyor. IP itibarına göre çalışan bir bot koruması ya da hız limiti var.';
    case 'farkli-icerik':
      return 'Siteniz dış çıkışlara farklı içerik dönüyor. Sayfanın tanınmayan istemcilere gösterilen hâli, bizim gördüğümüzden başka.';
    case 'acik':
      return 'Siteniz denenen tüm dış çıkışlara aynı içerikle yanıt verdi; erişim tarafında engel görünmüyor.';
    default:
      return 'Yeterli sayıda geçerli örnek toplanamadı; erişim engeli konusunda bir şey söylemiyoruz.';
  }
}

export default { siniflandir, ulkeDurumu, karar, rapor, icerikOzeti, normalizeIcerik, MIN_GECERLI };
