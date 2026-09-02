/**
 * Meta Conversions API (CAPI) köprüsü: kendi pazarlama ölçümümüz.
 *
 * ⚠️⚠️ BU DOSYA `ga4Forward.js` İLE KARIŞTIRILMASIN, İKİSİ ZIT YÖNLERE BAKIYOR.
 *    `ga4Forward` bir ÜRÜN ÖZELLİĞİ: müşterinin AI trafiğini müşterinin KENDİ
 *    GA4 property'sine iter, kimlik bilgisi tenant kaydından gelir.
 *    Bu dosya ise BİZİM reklam ölçümümüz: tek bir Meta pikseline, env'den gelen
 *    tek bir kimlikle yazar. Tenant kavramı burada yok.
 *
 * NEDEN SUNUCU KANALI VAR: tarayıcı pikseli tek başına eksik ölçüyor. iOS'ta
 * ITP, reklam engelleyiciler ve `connect.facebook.net`i kesen kurumsal ağlar
 * olayların bir bölümünü yutuyor. Aynı olay sunucudan da gönderilince Meta iki
 * kanalı `event_id` ile eşleştirip TEK dönüşüm sayıyor; yalnız birinden geleni
 * de kaybetmiyor.
 *
 * ⚠️⚠️ `event_id` SÖZLEŞME: tarayıcı ile sunucu AYNI dizgeyi göndermek zorunda,
 *    yoksa tekilleştirme çalışmaz ve her dönüşüm İKİ KEZ sayılır. Bu doğrudan
 *    teklif optimizasyonuna giriyor, yani sessiz bir ölçüm hatası değil, para
 *    kaybı. Kimin hangi kimliği ürettiği `donusumKimligi()` altında yazılı.
 *
 * ⚠️ FIRE-AND-FORGET: hiçbir çağıran bu modülü `await` etmemeli. İletişim
 *    formu, kayıt ve ödeme yanıtları Meta'nın gecikmesine bağlanamaz.
 *    Fonksiyonların hiçbiri fırlatmıyor; başarısızlık `{gonderildi:false}`.
 *
 * ⚠️ KİŞİSEL VERİ HAM GİTMEZ. E-posta, telefon, ad; hepsi normalize edilip
 *    sha256'ya çevriliyor (Meta'nın istediği biçim). Hash'lenmeyen tek alanlar
 *    Meta'nın açıkça ham beklediği teknik alanlar: IP, User-Agent, `_fbp`,
 *    `_fbc`. Bu ayrım `kullaniciVerisi()` içinde tek yerde yaşıyor.
 */

import crypto from 'node:crypto';
import axios from 'axios';
import env from '../../config/env.js';
import logger from '../logger.js';

const GRAPH_TABAN = 'https://graph.facebook.com';

/* Piksel kimliği yalnız rakam (Meta'nın verdiği biçim). Yanlış biçimde
   yapılandırılmış bir değerle ağ isteği açmıyoruz; sessizce uyuyoruz. */
const PIKSEL_RE = /^\d{10,20}$/;

/* Meta'nın kabul ettiği standart olay adları. Serbest metin de kabul ediyor
   ama o zaman olay Events Manager'da "özel olay" kovasına düşüyor ve hazır
   dönüşüm optimizasyonlarına girmiyor. Bu yüzden ad kümesi KAPALI: yanlış
   yazılmış bir ad ("Purchese") sessizce özel olaya dönüşmesin. */
export const OLAYLAR = Object.freeze({
  SAYFA: 'PageView',
  ILGI: 'Lead',
  KAYIT: 'CompleteRegistration',
  ODEME_BASLADI: 'InitiateCheckout',
  SATIN_ALMA: 'Purchase',
});

const GECERLI_OLAYLAR = new Set(Object.values(OLAYLAR));

/** Yapılandırma tam mı (piksel kimliği + erişim jetonu). */
export function yapilandirildiMi() {
  return Boolean(PIKSEL_RE.test(String(env.META_PIXEL_ID || '').trim()) && env.META_CAPI_ACCESS_TOKEN);
}

/* ═══════════════════════════════════════════════════════════════════
   1) NORMALİZE + HASH (hepsi SAF, ağ yok)
   ═══════════════════════════════════════════════════════════════════ */

/** sha256 hex. Boş/geçersiz girdi null döner (Meta boş hash'i reddediyor). */
export function ozetle(deger) {
  const s = String(deger == null ? '' : deger).trim();
  if (!s) return null;
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

/**
 * E-posta normalizasyonu: kırp + küçük harf. Meta'nın istediği tam olarak bu.
 *
 * ⚠️ GMAIL NOKTA/ARTI KURALI UYGULANMIYOR, bilerek. "a.b+etiket@gmail.com" ile
 *    "ab@gmail.com" Gmail için aynı kutu ama Meta'nın kendi tarafındaki hash
 *    de kullanıcının YAZDIĞI adresten üretiliyor. Biz "akıllı" davranıp
 *    sadeleştirirsek iki taraf farklı hash üretir ve eşleşme KAYBOLUR.
 */
export function epostaNormalize(deger) {
  const s = String(deger == null ? '' : deger).trim().toLowerCase();
  return s.includes('@') ? s : '';
}

/**
 * Telefon normalizasyonu: yalnız rakam, ülke kodu DAHİL, baştaki + olmadan.
 *
 * ⚠️ TÜRKİYE VARSAYIMI AÇIKÇA YAZILI. Formdaki alan serbest metin
 *    (`contactController` LIMITS notu: "insan okuyacak, makine değil") ve TR
 *    kullanıcısı numarasını neredeyse her zaman ülke kodsuz yazıyor:
 *      "0532 123 45 67" · "532 123 45 67" · "+90 532 123 45 67"
 *    Ülke kodu eklenmezse hash "5321234567" üzerinden çıkar ve Meta'daki
 *    "905321234567" hash'iyle ASLA eşleşmez, yani alan boşuna gönderilir.
 * ⚠️ Yabancı numaraya dokunulmuyor: ülke kodu zaten varsa (11+ hane ve 90 ile
 *    başlamıyorsa) olduğu gibi bırakılıyor. Yanlış ülke kodu eklemek, hiç
 *    eklememekten kötü.
 */
export function telefonNormalize(deger) {
  const rakam = String(deger == null ? '' : deger).replace(/\D+/g, '');
  if (!rakam) return '';
  // 0532... -> 90532...
  if (rakam.length === 11 && rakam.startsWith('0')) return `90${rakam.slice(1)}`;
  // 532... -> 90532...
  if (rakam.length === 10 && rakam.startsWith('5')) return `90${rakam}`;
  // 00905... -> 905...
  if (rakam.startsWith('00')) return rakam.slice(2);
  return rakam;
}

/**
 * Ülke normalizasyonu: iki harfli ISO 3166-1 alpha-2, küçük harf.
 *
 * ⚠️⚠️ TAM AD KABUL EDİLMİYOR, ÇEVRİLİYOR. Fatura profilinde alan SERBEST METİN
 *    ve pratikte "Türkiye", "Turkey", "TR" üçü de geliyor. Ham hâlini
 *    hash'lemek üç farklı hash üretir ve Meta'nın "tr" hash'iyle HİÇBİRİ
 *    eşleşmez, yani alan boşuna gönderilir. Tanınmayan değer BOŞ dönüyor:
 *    yanlış ülke göndermek, hiç göndermemekten kötü.
 * ⚠️ Liste kasten kısa; bu ürünün müşterisi bugün Türkiye'de. Yeni pazar
 *    açılırsa buraya satır eklenir.
 */
export function ulkeKoduNormalize(deger) {
  const ham = String(deger == null ? '' : deger).trim().toLowerCase();
  if (!ham) return '';
  if (/^[a-z]{2}$/.test(ham)) return ham;
  const esler = { türkiye: 'tr', turkiye: 'tr', turkey: 'tr', türkiye_cumhuriyeti: 'tr' };
  return esler[ham.replace(/\s+/g, '_')] || '';
}

/** Ad/soyad normalizasyonu: küçük harf, noktalama ve boşluk atılır. */
export function adNormalize(deger) {
  return String(deger == null ? '' : deger)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/* ═══════════════════════════════════════════════════════════════════
   2) İSTEKTEN SİNYAL TOPLAMA
   ═══════════════════════════════════════════════════════════════════ */

/**
 * `_fbp` ve `_fbc` çerezlerini istekten okur.
 *
 * ⚠️ İKİSİ EŞLEŞTİRMENİN EN GÜÇLÜ SİNYALİ, hash'lenmiş e-postadan bile güçlü:
 *    doğrudan Meta'nın kendi tıklama/tarayıcı kimliği. Rıza yokken piksel
 *    bunları YAZMIYOR (`fbq('consent','revoke')`), yani burada boş dönmeleri
 *    normal ve doğru davranış; eksikliği hata değil.
 * ⚠️ `req.cookies` cookie-parser'a bağlı. Bağlı olmayan bir uçta çağrılırsa
 *    ham `Cookie` başlığından okunuyor, yoksa sessizce boş.
 */
export function fbCerezleri(req) {
  const dogrudan = req?.cookies;
  if (dogrudan && (dogrudan._fbp || dogrudan._fbc)) {
    return { fbp: dogrudan._fbp || null, fbc: dogrudan._fbc || null };
  }
  const ham = String(req?.headers?.cookie || '');
  const bul = (ad) => {
    const m = ham.match(new RegExp(`(?:^|;\\s*)${ad}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : null;
  };
  return { fbp: bul('_fbp'), fbc: bul('_fbc') };
}

/**
 * `fbclid` sorgu parametresinden `_fbc` biçimi üretir.
 *
 * ⚠️ NE ZAMAN GEREKİR: reklamdan gelen ziyaretçi henüz rıza vermediyse piksel
 *    `_fbc` çerezini yazmıyor, ama tıklama kimliği ADRESTE duruyor. Sunucu
 *    kanalı o kimliği yine de kullanabilir. Biçim Meta'nın tanımladığı gibi:
 *    `fb.1.<zaman-ms>.<fbclid>`.
 * ⚠️ ÇEREZ VARSA O KAZANIR (`kullaniciVerisi` sırası): çerezdeki değer gerçek
 *    tıklama anını taşır, buradaki ise isteğin anını.
 */
export function fbclidDenFbc(fbclid, simdiMs = Date.now()) {
  const temiz = String(fbclid || '').trim();
  if (!temiz || !/^[\w.-]{1,255}$/.test(temiz)) return null;
  return `fb.1.${simdiMs}.${temiz}`;
}

/**
 * İstemci IP'si. Express `req.ip` zaten `trust proxy` ayarına saygı duyuyor.
 *
 * ⚠️ IPv6 EŞLEŞTİRİLMİŞ IPv4 (`::ffff:1.2.3.4`) SADELEŞTİRİLİYOR: Meta düz
 *    IPv4 bekliyor, önekli hâli sessizce geçersiz sayılıyor. Ters vekil
 *    arkasında Node bu biçimi sık üretiyor.
 */
export function istemciIp(req) {
  const ham = String(req?.ip || req?.socket?.remoteAddress || '').trim();
  if (!ham) return null;
  const m = ham.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return m ? m[1] : ham;
}

/**
 * `user_data` bloğunu kurar. SAF fonksiyon.
 *
 * ⚠️ HANGİ ALAN HASH'LENİR, HANGİSİ HAM GİDER: kişisel veri (e-posta, telefon,
 *    ad, soyad, dış kimlik) HASH'lenir; Meta'nın teknik alanları (IP, UA, fbp,
 *    fbc) HAM gider. Teknik alanları hash'lemek eşleştirmeyi sessizce sıfırlar,
 *    kişisel alanı ham göndermek ise ham kişisel veriyi yurt dışına aktarır.
 *    İkisi de sessiz hata; ayrım bu fonksiyonun dışına çıkmasın.
 */
export function kullaniciVerisi({
  eposta, telefon, ad, soyad, disKimlik, sehir, postaKodu, ulke, ip, tarayici, fbp, fbc,
} = {}) {
  const veri = {};
  const epostaHash = ozetle(epostaNormalize(eposta));
  const telefonHash = ozetle(telefonNormalize(telefon));
  const adHash = ozetle(adNormalize(ad));
  const soyadHash = ozetle(adNormalize(soyad));
  const kimlikHash = ozetle(disKimlik);
  const sehirHash = ozetle(adNormalize(sehir));
  const postaHash = ozetle(String(postaKodu || '').replace(/\s+/g, '').toLowerCase());
  const ulkeHash = ozetle(ulkeKoduNormalize(ulke));

  if (epostaHash) veri.em = [epostaHash];
  if (telefonHash) veri.ph = [telefonHash];
  if (adHash) veri.fn = [adHash];
  if (soyadHash) veri.ln = [soyadHash];
  if (kimlikHash) veri.external_id = [kimlikHash];
  if (sehirHash) veri.ct = [sehirHash];
  if (postaHash) veri.zp = [postaHash];
  if (ulkeHash) veri.country = [ulkeHash];
  if (ip) veri.client_ip_address = ip;
  if (tarayici) veri.client_user_agent = tarayici;
  if (fbp) veri.fbp = fbp;
  if (fbc) veri.fbc = fbc;
  return veri;
}

/**
 * Pazarlama rızası verilmiş mi (`okami_cerez` birinci taraf çerezi).
 *
 * ⚠️⚠️ SUNUCU KANALI RIZAYA TABİ, TARAYICI PİKSELİNDEN DAHA SIKI. Fark bilinçli:
 *    Google etiketi rıza yokken ÇEREZSİZ sinyal gönderiyor, yani kimlik taşımayan
 *    bir ping. CAPI'nin böyle bir kipi YOK; gönderdiği her olay hash'lenmiş
 *    e-posta ve ham IP taşıyor, yani doğrudan kişisel veri aktarımı. Rızayı
 *    REDDETMİŞ bir ziyaretçi için bunu yapmak, tarayıcıda kapattığımız kapıyı
 *    sunucudan açmak olurdu.
 *
 * ⚠️⚠️ `/tesekkur` İSTİSNASI BURAYA UZATILMADI. O sayfa Google etiketini rızadan
 *    bağımsız yüklüyor (kullanıcı kararı, gerekçesi `public/tesekkur.html`
 *    başında) ve yasal metinler bunu açıkça yazıyor. Ama oradaki istisnanın
 *    konusu ÇEREZSİZ bir dönüşüm sinyali; CAPI'de karşılığı hash'lenmiş
 *    e-posta + IP göndermek olurdu, bu aynı şey değil.
 *    ⚠️ İstisnayı Meta'ya da uzatmak istersen (satın alma sinyalini rıza
 *       vermeyen müşteride de kazanmak için): tek yapılacak `metaOlayiIlet`
 *       çağrısına muafiyet bayrağı geçirmek, AMA önce üç yasal metni
 *       (`/cerezler`, `/gizlilik`, `/kvkk`) düzelt. Metinler bugün Meta'ya
 *       aktarımı rızaya bağlı anlatıyor; bayrağı tek başına açmak onları
 *       yalanlar.
 *
 * ⚠️ Çerez biçimi `public/cerez.js` ile SÖZLEŞME: `{v:<sürüm>, reklam:<bool>}`.
 *    Orada `ANAHTAR`/`SURUM` değişirse burası da değişmeli.
 * ⚠️ Sürüm KONTROL EDİLMİYOR, bilerek: eski sürümlü bir rıza kaydı tarayıcıda
 *    zaten bant yeniden gösterilerek tazeleniyor. Burada da reddetmek, tazeleme
 *    penceresindeki her olayı düşürürdü; "reklam:true" demiş bir kullanıcının
 *    iradesi sürüm atlamasıyla ortadan kalkmıyor.
 */
export function rizaVarMi(req) {
  try {
    const dogrudan = req?.cookies?.okami_cerez;
    let ham = dogrudan;
    if (!ham) {
      const m = String(req?.headers?.cookie || '').match(/(?:^|;\s*)okami_cerez=([^;]*)/);
      if (!m) return false;
      ham = decodeURIComponent(m[1]);
    }
    const kayit = typeof ham === 'string' ? JSON.parse(ham) : ham;
    return kayit?.reklam === true;
  } catch {
    return false;
  }
}

/* ═══════════════════════════════════════════════════════════════════
   3) GÖVDE
   ═══════════════════════════════════════════════════════════════════ */

/**
 * CAPI gövdesi. SAF fonksiyon, test edilebilir.
 *
 * ⚠️ `event_time` SANİYE, milisaniye DEĞİL. Milisaniye gönderilirse Meta olayı
 *    "gelecekte" sayıp reddediyor ve hata yanıtı bizim tarafımızda sessizce
 *    yutuluyor (fire-and-forget), yani yanlış birim FARK EDİLMEZ.
 * ⚠️ `action_source: 'website'` sabit: olaylarımızın hepsi web kaynaklı.
 *    Değişirse `event_source_url` zorunluluğu da değişir.
 */
export function govdeKur({ olay, olayKimligi, zamanMs, kaynakAdres, kullanici, ozelVeri, testKodu } = {}) {
  const kayit = {
    event_name: olay,
    event_time: Math.floor((Number(zamanMs) || Date.now()) / 1000),
    action_source: 'website',
    user_data: kullanici || {},
  };
  if (olayKimligi) kayit.event_id = String(olayKimligi);
  if (kaynakAdres) kayit.event_source_url = String(kaynakAdres);

  const temiz = {};
  for (const [k, v] of Object.entries(ozelVeri || {})) {
    if (v !== undefined && v !== null && v !== '') temiz[k] = v;
  }
  if (Object.keys(temiz).length) kayit.custom_data = temiz;

  const govde = { data: [kayit] };
  if (testKodu) govde.test_event_code = String(testKodu);
  return govde;
}

/* ═══════════════════════════════════════════════════════════════════
   4) GÖNDERİM (ağ)
   ═══════════════════════════════════════════════════════════════════ */

/**
 * Tek olayı Meta'ya gönderir. ASLA fırlatmaz.
 * @returns {Promise<{gonderildi:boolean, sebep?:string}>}
 */
export async function olayGonder({
  pikselKimligi, erisimJetonu, apiSurumu, olay, olayKimligi, zamanMs,
  kaynakAdres, kullanici, ozelVeri, testKodu, gonderFn,
} = {}) {
  const piksel = String(pikselKimligi || '').trim();
  if (!PIKSEL_RE.test(piksel) || !erisimJetonu) return { gonderildi: false, sebep: 'yapilandirilmadi' };
  if (!GECERLI_OLAYLAR.has(olay)) return { gonderildi: false, sebep: 'bilinmeyen_olay' };

  const surum = String(apiSurumu || 'v21.0').trim();
  const url = `${GRAPH_TABAN}/${surum}/${piksel}/events`;
  const govde = govdeKur({ olay, olayKimligi, zamanMs, kaynakAdres, kullanici, ozelVeri, testKodu });

  /* ⚠️ JETON GÖVDEDE, ADRESTE DEĞİL. `?access_token=` de çalışıyor ve Meta'nın
     örneklerinin çoğu öyle, ama o adres erişim kaydına, hata izlerine ve
     giden vekil günlüklerine ham yazılır. Bu depo aynı gerekçeyle
     `url_passthrough`u da kapatmıştı. */
  const gonder = gonderFn || ((u, b) => axios.post(u, b, { timeout: 4000 }));
  try {
    await gonder(url, { ...govde, access_token: erisimJetonu });
    return { gonderildi: true };
  } catch (err) {
    /* ⚠️ Meta hatayı 400 + JSON gövdesinde açıklıyor; mesajı düşürmek teşhisi
       imkânsızlaştırıyordu. Jeton gövdede olduğu için loga sızmıyor. */
    const detay = err?.response?.data?.error?.message || err.message;
    return { gonderildi: false, sebep: detay };
  }
}

/**
 * Env yapılandırmasıyla olay gönderir. FIRE-AND-FORGET çağrılmalı (await'siz).
 *
 * ⚠️ ÇAĞIRAN KALIBI:
 *      metaOlayiIlet({ req, olay: OLAYLAR.ILGI, olayKimligi, eposta })
 *        .catch(() => {});
 *    `await` koyma; iletişim formunun yanıtı Meta'nın gecikmesine bağlanamaz.
 */
export async function metaOlayiIlet({
  req, olay, olayKimligi, eposta, telefon, ad, soyad, disKimlik,
  sehir, postaKodu, ulke, ozelVeri, kaynakAdres, zamanMs,
} = {}) {
  try {
    if (!yapilandirildiMi()) return { gonderildi: false, sebep: 'yapilandirilmadi' };
    /* ⚠️ RIZA KAPISI ÇAĞIRANDA DEĞİL BURADA (tarayıcı tarafındaki `donusumGonder`
       ile aynı gerekçe: çağıran kendi bayrağını tutarsa iki kaynak ayrışır ve
       rızasını geri çekmiş bir kullanıcıya olay gider). */
    if (!rizaVarMi(req)) return { gonderildi: false, sebep: 'riza_yok' };

    const { fbp, fbc } = fbCerezleri(req);
    const adresFbc = fbc || fbclidDenFbc(req?.query?.fbclid);
    const kullanici = kullaniciVerisi({
      eposta, telefon, ad, soyad, disKimlik, sehir, postaKodu, ulke,
      ip: istemciIp(req),
      tarayici: req?.headers?.['user-agent'] || null,
      fbp,
      fbc: adresFbc,
    });

    return await olayGonder({
      pikselKimligi: env.META_PIXEL_ID,
      erisimJetonu: env.META_CAPI_ACCESS_TOKEN,
      apiSurumu: env.META_CAPI_API_VERSION,
      testKodu: env.META_CAPI_TEST_EVENT_CODE || null,
      olay, olayKimligi, zamanMs, ozelVeri,
      kaynakAdres: kaynakAdres || istekAdresi(req),
      kullanici,
    });
  } catch (err) {
    logger.warn('[meta-capi] olay iletimi atlandı', { olay, error: err.message });
    return { gonderildi: false, sebep: err.message };
  }
}

/** İsteğin tam adresi (`event_source_url`). Kurulamıyorsa null. */
export function istekAdresi(req) {
  try {
    const host = req?.get?.('host') || req?.headers?.host;
    if (!host) return null;
    const sema = req?.protocol || 'https';
    return `${sema}://${host}${req?.originalUrl || req?.url || ''}`;
  } catch {
    return null;
  }
}

/**
 * Tarayıcı ile paylaşılacak tekilleştirme kimliği üretir.
 *
 * ⚠️⚠️ HANGİ OLAYIN KİMLİĞİNİ KİM ÜRETİYOR (sözleşme, tek yer burası):
 *      Lead                  -> TARAYICI üretir, form gövdesinde `olayKimligi`
 *                               alanıyla sunucuya taşır.
 *      CompleteRegistration  -> SUNUCU üretir: `kayit:<kullaniciKimligi>`.
 *                               Tarayıcı kanalı yok (kayıt sonrası yönlendirme
 *                               panele gidiyor, oraya piksel koymuyoruz).
 *      InitiateCheckout      -> SUNUCU üretir: `odeme:<referans>`, yanıtla
 *                               tarayıcıya döner.
 *      Purchase              -> `odemeKimligi`. Google Ads'in `transaction_id`
 *                               değeriyle AYNI dizge; iki reklam platformunda
 *                               da aynı işlem aynı kimlikle tekilleşiyor.
 */
export function donusumKimligi(onek, deger) {
  const d = String(deger || '').trim();
  if (!d) return null;
  return onek ? `${onek}:${d}` : d;
}

export default {
  OLAYLAR,
  yapilandirildiMi,
  ozetle,
  epostaNormalize,
  telefonNormalize,
  adNormalize,
  ulkeKoduNormalize,
  rizaVarMi,
  fbCerezleri,
  fbclidDenFbc,
  istemciIp,
  kullaniciVerisi,
  govdeKur,
  olayGonder,
  metaOlayiIlet,
  istekAdresi,
  donusumKimligi,
};
