/**
 * JETON BÜTÇESİ: sağlayıcının dakikalık jeton sınırına ÖNCEDEN uymak.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-06, canlı hesapta ölçüldü). Bir müşteride "ChatGPT
 *    ölçüm yapamadı" her taramada tekrarlıyordu. Bitmiş bakiye sanıldı, ELENDİ:
 *    anahtar çalışıyor, gecikme 8 sn, `insufficient_quota` yok. Gerçek sebep
 *    dakikalık JETON sınırı:
 *      `x-ratelimit-limit-tokens: 45000`  (istek sınırı 500, hiç sıkışmıyor)
 *      bir tarama sorgusu 17.400-17.600 jeton (3 ölçümde tutarlı), ~16.400'ü
 *      İSTEM: `gpt-5-search-api` arama sonuçlarını bağlama enjekte ediyor.
 *    Yani dakikada ancak 2,6 sorgu kaldırıyor; tarama ise 5 sorgu x 3 tekrar =
 *    15 çağrıyı ~8 sn arayla gönderiyor = sınırın 2,9 KATI. Motor kabaca 3.
 *    çağrıda 429 yiyor ve pencere 60 saniyeye kadar sıfırlanmıyor.
 *
 * ⚠️⚠️ ELENEN ÇÖZÜMLER, hepsi ölçülerek:
 *    (a) `web_search_options.search_context_size` low/medium/high -> istem jetonu
 *        16.435 / 16.639 / 16.437. Bu modelde o düğme HİÇBİR ŞEY değiştirmiyor.
 *    (b) Kademe yükseltme -> hesap zaten yüksek kademede (`gpt-4o-mini` 2.000.000
 *        TPM). 45.000 sınırı MODELE ÖZEL; para eklemek değiştirmiyor.
 *    (c) Başka arama modeli -> `gpt-4o-search-preview` ve
 *        `gpt-4o-mini-search-preview` KULLANIMDAN KALDIRILMIŞ (model_not_found).
 *    Geriye tek gerçek çözüm kaldı: kendi hızımızı bütçeye uydurmak.
 *
 * ⚠️⚠️ SAĞLAYICI FRENİNİN (`saglayiciFreni.js`) KOPYASI DEĞİL, KARDEŞİ.
 *    Fren TEPKİSEL: 429 sayar, eşiği geçince sağlayıcıyı bir süre atlar. Bu ise
 *    ÖNLEYİCİ: sağlayıcının kendi bildirdiği kalan bütçeyi okuyup 429'a hiç
 *    girmiyor. Freni buraya katlamak yanlış olurdu; biri arızayı yönetiyor,
 *    diğeri arızayı doğurmuyor.
 *
 * ⚠️ FAIL-OPEN: başlık yoksa ya da okunamıyorsa BEKLEME YOK. Bir hız yönetimi
 *    mekanizması yüzünden ürünün ana işini durdurmak, korumanın kendisinden
 *    büyük zarar (aynı gerekçe `saglayiciFreni.js` ve `circuitBreaker.js`te).
 *
 * ⚠️ Saf + enjekte edilebilir (saat ve uyku dışarıdan): `config/env.js` yükte
 *    donduğu için testler ortam kuramıyor, bu depoda yerleşik çözüm.
 */

/** Bir TPM penceresi en fazla 60 sn; bundan uzun bekleme taramayı sebepsiz kilitler. */
export const EN_UZUN_BEKLEME_MS = 65_000;

/**
 * Pencerenin bitişine eklenen emniyet payı (ms).
 *
 * ⚠️⚠️ TAM SIFIRLAMA ANINA UYANMAK 429 YEDİRİYOR. Kalan süre başlığı OKUNDUĞU
 *    anda hesaplanıyor, uyku ise birkaç milisaniye SONRA başlıyor; aradaki fark
 *    kadar erken uyanıyoruz ve pencere henüz dönmemiş oluyor. CI'da bu yüzden
 *    kırmızı alındı (yerelde saat farkı sıfıra yuvarlandığı için görünmüyordu).
 *    Sağlayıcının penceresi de milisaniye keskinliğinde değil; yarım saniye
 *    fazladan beklemek 6 dakikalık bir şeritte ölçülemez, erken uyanmanın
 *    bedeli ise motorun komple düşmesi.
 */
export const EMNIYET_PAYI_MS = 500;

/** Başlık hiç görülmediyse kullanılacak maliyet tahmini (ölçüm: ~17.500). */
export const VARSAYILAN_MALIYET = 18_000;

/** Yeni bir bütçe izleyici. Sağlayıcı başına bir tane. */
export function butceOlustur() {
  return { kalan: null, sifirlanmaAni: null, sonMaliyet: null };
}

/**
 * `x-ratelimit-reset-tokens` biçimini ms'ye çevirir.
 *
 * ⚠️ OpenAI birden fazla biçim gönderiyor: `38.044s`, `120ms`, `1m30s`, `6m0s`.
 *    Tek biçim varsaymak, en sık karşılaşılanı doğru okuyup diğerinde SESSİZCE
 *    sıfır dönmek demekti; sıfır "bekleme gerekmiyor" anlamına gelir ve tam da
 *    beklenmesi gereken anda beklemezdik.
 */
export function sureyiMsCevir(ham) {
  const metin = String(ham || '').trim().toLowerCase();
  if (!metin) return null;
  const parcalar = metin.match(/(\d+(?:\.\d+)?)(ms|s|m|h)/g);
  if (!parcalar) return null;
  let toplam = 0;
  for (const p of parcalar) {
    const [, sayi, birim] = p.match(/(\d+(?:\.\d+)?)(ms|s|m|h)/);
    const n = Number(sayi);
    if (!Number.isFinite(n)) return null;
    if (birim === 'ms') toplam += n;
    else if (birim === 's') toplam += n * 1000;
    else if (birim === 'm') toplam += n * 60_000;
    else if (birim === 'h') toplam += n * 3_600_000;
  }
  return toplam;
}

/**
 * Yanıt başlıklarından bütçeyi okur. Okunamazsa `null` (uydurma değer yok).
 *
 * @returns {{kalan:number, sifirlamaMs:number}|null}
 */
export function basliklardanOku(basliklar) {
  if (!basliklar) return null;
  /* Harf durumuna duyarsız arama. Axios yanıt başlıklarını küçük harfe
     çeviriyor, ama başka bir istemci ya da vekil sunucu `X-RateLimit-...`
     gönderebilir; üç sabit varyantı denemek onu KAÇIRIYORDU (kendi testim
     yakaladı). Başlık sayısı tek haneli, tam tarama bedelsiz. */
  const kucuk = {};
  for (const [k, v] of Object.entries(basliklar)) kucuk[String(k).toLowerCase()] = v;
  const al = (ad) => kucuk[ad.toLowerCase()];
  const kalanHam = al('x-ratelimit-remaining-tokens');
  const sifirHam = al('x-ratelimit-reset-tokens');
  if (kalanHam === undefined || kalanHam === null || kalanHam === '') return null;
  const kalan = Number(kalanHam);
  if (!Number.isFinite(kalan) || kalan < 0) return null;
  const sifirlamaMs = sureyiMsCevir(sifirHam);
  return { kalan, sifirlamaMs: Number.isFinite(sifirlamaMs) ? sifirlamaMs : 0 };
}

/** Yanıttan gerçekleşen maliyeti okur (gelecek çağrının tahmini olur). */
export function maliyetOku(veri) {
  const t = Number(veri?.usage?.total_tokens);
  return Number.isFinite(t) && t > 0 ? t : null;
}

/** Yanıt geldikten sonra bütçeyi günceller. */
export function guncelle(butce, { basliklar, veri, simdi = Date.now() } = {}) {
  const okunan = basliklardanOku(basliklar);
  const maliyet = maliyetOku(veri);
  if (maliyet) butce.sonMaliyet = maliyet;
  if (okunan) {
    butce.kalan = okunan.kalan;
    butce.sifirlanmaAni = simdi + okunan.sifirlamaMs;
  }
  return butce;
}

/**
 * Bir sonraki çağrıdan ÖNCE beklenmesi gereken süre (ms). 0 = bekleme yok.
 *
 * ⚠️⚠️ SABİT HIZ DEĞİL, GERÇEK BÜTÇE. Sabit "24 saniyede bir çağrı" kuralı,
 *    bütçe boşken de bekletirdi ve taramayı sebepsiz uzatırdı. Burada ilk
 *    çağrılar tam hızda gidiyor, yalnız bütçe bir sonraki çağrıya yetmediğinde
 *    pencerenin sıfırlanması bekleniyor.
 *
 * ⚠️ Bütçe hiç okunmadıysa (ilk çağrı, ya da başlık yok) BEKLEME YOK: fail-open.
 */
export function beklemeSuresi(butce, { simdi = Date.now() } = {}) {
  if (!butce || butce.kalan === null) return 0;
  const maliyet = butce.sonMaliyet || VARSAYILAN_MALIYET;
  if (butce.kalan >= maliyet) return 0;
  if (!butce.sifirlanmaAni) return 0;
  const kalanSure = butce.sifirlanmaAni - simdi;
  if (kalanSure <= 0) return 0;
  /* Emniyet payı: pencerenin tam bitiş anına uyanmak erken kalkmak demek. */
  const beklenecek = kalanSure + EMNIYET_PAYI_MS;
  /* Tavan: pencere 60 sn'den uzun bildirilirse (bozuk başlık ya da farklı
     sınır türü) taramayı dakikalarca kilitlemek yerine deneyip 429'u görmek
     daha az zarar. Fren zaten arkada duruyor. */
  return Math.min(beklenecek, EN_UZUN_BEKLEME_MS);
}

/** Gerekiyorsa bekler. `uyku` enjekte edilebilir (test ağsız + hızlı). */
export async function butceyeUy(butce, { simdi = Date.now(), uyku = null, kayit = null } = {}) {
  const ms = beklemeSuresi(butce, { simdi });
  if (ms <= 0) return 0;
  if (kayit) kayit(ms, butce);
  const bekle = uyku || ((s) => new Promise((r) => setTimeout(r, s)));
  await bekle(ms);
  /* Beklendi: pencere sıfırlandı sayılıyor. Bir sonraki yanıt gerçek değeri
     zaten yazacak; burada `null` bırakmak, sıfırlanmış pencerede İKİNCİ kez
     beklememizi engelliyor. */
  butce.kalan = null;
  butce.sifirlanmaAni = null;
  return ms;
}

export default {
  EN_UZUN_BEKLEME_MS, VARSAYILAN_MALIYET, EMNIYET_PAYI_MS,
  butceOlustur, sureyiMsCevir, basliklardanOku, maliyetOku, guncelle, beklemeSuresi, butceyeUy,
};
