/**
 * Ödeme sonrası teşekkür sayfasının TEK KULLANIMLIK makbuz jetonu.
 *
 * ⚠️⚠️ NEDEN VAR (08-14): başarılı ödeme dönüşü bugüne kadar `/dashboard`a
 *    gidiyordu ve Google Ads dönüşüm etiketi PANELİN İÇİNDEYDİ
 *    (`public/app.js` → ADS_DONUSUM_DAMGASI). Google'ın tarifi "snippet onay
 *    sayfasının <head>'inde, sayfa yüklenince ateşlensin" diyor; panel her
 *    açılışta yüklendiği için orada koşulsuz ateşlemek Ads hesabını
 *    kullanılamaz veriyle doldururdu. Ayrı bir onay sayfası (`/tesekkur`)
 *    yapılınca yeni soru şu oldu: sayfayı adres çubuğuna yazan biri dönüşüm
 *    saydırabilmemeli. Cevap bu jeton.
 *
 * ⚠️⚠️ PARA BİLGİSİ ADRESTE TAŞINMIYOR, BİLEREK. `/tesekkur?tutar=9000` yazan
 *    bir tasarım üç şeyi birden kaybederdi:
 *      1. tutar tarayıcı geçmişine, ekran görüntüsüne ve sayfadaki HERHANGİ
 *         bir üçüncü taraf betiğinin `location.search`ine düşer,
 *      2. tutar İSTEMCİDEN geldiği için Ads'e sahte değer göndermek bir URL
 *         yazmak kadar kolay olur (ROAS raporu çöpe gider),
 *      3. jeton zaten gerekiyor, ikinci bir alan taşımanın kazancı yok.
 *    Adreste YALNIZ jeton var; tutar/paket/ödeme kimliği sunucudan
 *    `POST /api/v1/billing/tesekkur/dogrula` ile alınıyor.
 *
 * ⚠️⚠️ JETONU SAYFANIN İSTEĞİ TÜKETİYOR, BELGEYİ BASAN GET DEĞİL. Veriyi
 *    doğrudan HTML'e gömen bir sürüm de yazıldı (yer tutucu + `replaceAll`) ve
 *    çalışıyordu; terk edilme sebebi şu: o kurguda jetonu SAYFAYI AÇAN HER ŞEY
 *    yakıyor. Tarayıcı ön-yüklemesi, bağlantı tarayan güvenlik yazılımı ya da
 *    bir önizleme botu adrese GET atarsa jeton ölür ve gerçek kullanıcı
 *    dönüşümü kaybeder, üstelik bunun hiçbir belirtisi olmaz. Tüketim POST'a
 *    bağlanınca bu sınıf tamamen kapanıyor.
 * ⚠️ Bedeli: dönüşüm olayı sayfa yüklenirken DEĞİL, doğrulama cevabı gelince
 *    gidiyor. Ads tarafında kayıp yok (gtag.js zaten asenkron yükleniyor ve
 *    olay dataLayer kuyruğunda bekliyor), yalnız kullanıcı cevap gelmeden
 *    sekmeyi kapatırsa olay gitmez. Bu, yanlış saymaktansa eksik sayma
 *    tarafında kalmak demek; deponun her yerindeki tercihle aynı.
 *
 * ⚠️⚠️ JETON ADRESTE TAŞINIYOR VE BU TAM OLARAK KAPATILMIŞ DEĞİL. Buradaki eski
 *    not "log sızıntısı riski `urlMask` tarafından zaten kapalı" diyordu; YANLIŞ
 *    ve düzeltildi (08-15 denetimi). `services/observability/urlMask.js` YALNIZ
 *    BİZİM ÇIKTIMIZI maskeliyor (logger + Sentry olayı/izi; sorgu değerlerinin
 *    tamamını `***` yapıyor, izin listesi tutmuyor, `test/tesekkur-jetonu.test.js`
 *    bunu ölçüyor). Kapsamadığı, bizim kodumuzun DIŞINDA kalan üç yol var:
 *      · gtag `page_location` olarak SAYFANIN TAM ADRESİNİ Google'a gönderiyor,
 *        yani jeton üçüncü tarafa gidiyor,
 *      · ters vekil erişim kaydı (Caddy/Nginx) istek satırını ham yazıyor,
 *      · tarayıcı geçmişi, yer imi, ekran görüntüsü ve dış bağlantılarda Referer.
 *    Kalan riskin BÜYÜKLÜĞÜ küçük ve bilinçli kabul edildi: jeton tek kullanımlık,
 *    15 dakika yaşıyor ve karşılığındaki makbuz kişisel veri taşımıyor (bkz.
 *    `makbuzNormalize`); ele geçiren birinin yapabileceği en kötü şey bir
 *    dönüşümü YAKMAK, yani ölçümü eksiltmek.
 * ⚠️ Daraltma SUNUCUDA DEĞİL, SAYFADA: `public/tesekkur.html`in satır içi bloğu
 *    jetonu gtag `config` çalışmadan ÖNCE adresten söküyor ve `public/tesekkur.js`
 *    (`jetonuOku` + `history.replaceState`) adresi temizliyor. Yani Google'a ve
 *    tarayıcı geçmişine gitme yolu kapanıyor; ters vekil erişim kaydındaki İLK
 *    istek satırı yine jetonu taşıyor (o kaydın saklama süresi ayrı bir konu).
 *
 * DEPOLAMA: Redis (`cacheConnection`), yoksa süreç-içi Map.
 * ⚠️ Tablo AÇMADIM, bilinçli: jeton dakikalarla yaşayan geçici bir kayıt,
 *    Postgres'e yazmak migration + retention temizliği + `Json?` null tuzağı
 *    (ölçülmüş) getirirdi. Redis'in `PX` süresi ve `GETDEL` atomikliği bu işin
 *    tam karşılığı. Desen `services/observability/alerts.js` → `acquireAlertSlot`
 *    ile aynı: DİNAMİK import + `NODE_ENV!=='test'` kapısı (testin import
 *    grafiğine ioredis sokmak CI'da asılmaya yol açıyor, ölçüldü).
 * ⚠️ Redis kalıcılığı garanti DEĞİL (`docker-compose.yml`: `redis:7`, AOF
 *    kapalı, yalnız RDB anlık görüntüsü). Redis yeniden başlarsa o anda uçan
 *    jetonlar kaybolur; bedeli "dönüşüm sayılmaz", yani ölçüm eksilir, yanlış
 *    ölçüm oluşmaz. Doğru taraf bu.
 */

import crypto from 'node:crypto';
import env from '../../config/env.js';
import logger from '../logger.js';

/** Jeton ömrü. "Dakikalar" mertebesi: dönüş anında kullanılıyor, 15 dk bol. */
export const JETON_TTL_MS = 15 * 60 * 1000;

/* 32 bayt = 256 bit entropi (base64url 43 karakter). Kaba kuvvet konu dışı;
   asıl amaç adresi elle yazan birinin dönüşüm saydıramaması. */
const JETON_BAYT = 32;

const ONEK_JETON = 'okami:tesekkur:jeton:';
const ONEK_ODEME = 'okami:tesekkur:odeme:';

/* Redis yokken kullanılan süreç-içi yedek. ⚠️ TAVAN ŞART: Redis uzun süre
   kapalı kalırsa bu Map sınırsız büyür ve sızıntıya döner. */
const BELLEK_TAVANI = 500;
const bellekJetonlar = new Map(); // jetonOzeti -> { makbuz, sonKullanma }
const bellekOdemeler = new Map(); // odemeKimligi -> sonKullanma

/**
 * Jetonun kendisi DEĞİL özeti saklanıyor.
 * ⚠️ Redis bu üründe BullMQ ile paylaşılıyor; bir dökümde ya da `KEYS` çeken
 *    başka bir süreçte canlı jetonların düz metin durması gereksiz risk.
 *    Aynı gerekçe şemadaki `AuthToken.tokenHash` için de geçerli.
 */
function jetonOzeti(jeton) {
  return crypto.createHash('sha256').update(String(jeton)).digest('hex');
}

/**
 * Redis istemcisi (yoksa null → süreç-içi yedeğe düşülür).
 * @param {object|null} verilen test için enjekte edilen sahte istemci
 */
async function redisIstemcisi(verilen) {
  if (verilen) return verilen;
  if (env.NODE_ENV === 'test') return null;
  try {
    const { cacheConnection } = await import('../queue/connection.js');
    return cacheConnection;
  } catch (err) {
    logger.warn('[tesekkur] Redis istemcisi yüklenemedi, süreç-içi yedeğe düşülüyor', { error: err.message });
    return null;
  }
}

/** Süresi geçmişleri at, tavanı aşarsa en eskileri düşür (Map ekleme sırasını korur). */
function bellekBudama(map, now) {
  for (const [anahtar, deger] of map) {
    const sonKullanma = typeof deger === 'number' ? deger : deger?.sonKullanma;
    if (!Number.isFinite(sonKullanma) || sonKullanma <= now) map.delete(anahtar);
  }
  while (map.size > BELLEK_TAVANI) {
    const ilk = map.keys().next();
    if (ilk.done) break;
    map.delete(ilk.value);
  }
}

/**
 * Makbuzu güvenli biçime sokar. Sayfaya SUNULAN veri budur, o yüzden kişisel
 * veri (e-posta, ad, fatura adresi) BİLEREK yok: jetonu eline geçiren herkes
 * bu gövdeyi görebilir.
 *
 * ⚠️⚠️ ALAN ADLARI SAYFANIN SÖZLEŞMESİ (`public/tesekkur.js` → `makbuz.paket`,
 *    `makbuz.paketKimligi`, `makbuz.tutar`, `makbuz.paraBirimi`,
 *    `makbuz.odemeKimligi`). Bir adı değiştirirsen sayfa sessizce `undefined`
 *    okur: özet satırı boş kalır ve dönüşüm değeri 1,0'a düşer, hiçbir
 *    şey patlamaz. `test/tesekkur-jetonu.test.js` iki dosyayı karşılaştırıp
 *    bunu kilitliyor (aynı işte iki ajan paralel çalıştı, sözleşme bir kez
 *    ayrıştı; nöbetçi o yüzden var).
 * @returns {{odemeKimligi:string,paket:string|null,paketKimligi:string|null,tutar:number|null,paraBirimi:string}|null}
 */
export function makbuzNormalize(ham) {
  const odemeKimligi = String(ham?.odemeKimligi || '').trim();
  if (!odemeKimligi) return null;
  const tutar = Number(ham?.tutar);
  return {
    odemeKimligi,
    paket: String(ham?.paket || '').trim() || null,
    paketKimligi: String(ham?.paketKimligi || '').trim() || null,
    /* ⚠️ Sayı olarak duruyor: Ads `value` alanı sayı bekliyor ve istemcide
       `parseFloat` ile uğraşmak yerel biçim (virgül/nokta) tuzağı açıyor. */
    tutar: Number.isFinite(tutar) && tutar > 0 ? tutar : null,
    paraBirimi: (String(ham?.paraBirimi || 'TRY').trim().toUpperCase()) || 'TRY',
  };
}

/**
 * Tek kullanımlık jeton üretir ve makbuzu TTL boyunca saklar.
 *
 * ⚠️⚠️ ÖDEME BAŞINA BİR KEZ. iyzico callback'i tarayıcıdan gelen bir POST;
 *    kullanıcı o adımda F5'e basarsa (ya da iyzico isteği tekrarlarsa)
 *    `processIyzicoCallback` yine ACTIVE döner ve buraya İKİNCİ kez gelinir.
 *    İkinci jeton üretilseydi aynı ödeme iki dönüşüm sayardı. `SET NX` damgası
 *    ikinciyi engelliyor; çağıran jetonsuz yönlendirir, sayfa da dönüşüm
 *    göndermez (`transaction_id` ile Ads tarafındaki tekilleştirme ikinci
 *    savunma, bunun yerine geçmez).
 *
 * @returns {Promise<string|null>} jeton, ya da null (bu ödeme için zaten üretilmiş)
 */
export async function tesekkurJetonuUret(hamMakbuz, { now = Date.now(), istemci = null } = {}) {
  const makbuz = makbuzNormalize(hamMakbuz);
  if (!makbuz) {
    logger.warn('[tesekkur] makbuz eksik, jeton üretilmedi (ödeme kimliği yok)');
    return null;
  }

  const jeton = crypto.randomBytes(JETON_BAYT).toString('base64url');
  const ozet = jetonOzeti(jeton);
  const sonKullanma = now + JETON_TTL_MS;
  const govde = JSON.stringify(makbuz);

  const redis = await redisIstemcisi(istemci);
  if (redis) {
    try {
      const damga = await redis.set(`${ONEK_ODEME}${makbuz.odemeKimligi}`, '1', 'PX', JETON_TTL_MS, 'NX');
      if (damga !== 'OK') {
        logger.info('[tesekkur] bu ödeme için jeton zaten üretilmiş, ikincisi verilmedi', {
          odemeKimligi: makbuz.odemeKimligi,
        });
        return null;
      }
      await redis.set(`${ONEK_JETON}${ozet}`, govde, 'PX', JETON_TTL_MS);
      return jeton;
    } catch (err) {
      /* Sağlayıcı/altyapı hatasını YUTMA: jeton üretilemezse dönüşüm sayılmaz
         ve bunun sebebini sonradan aramak imkânsız olur. */
      logger.warn('[tesekkur] Redis jeton yazamadı, süreç-içi yedeğe düşülüyor', {
        odemeKimligi: makbuz.odemeKimligi,
        error: err.message,
      });
    }
  }

  bellekBudama(bellekOdemeler, now);
  bellekBudama(bellekJetonlar, now);
  if (bellekOdemeler.has(makbuz.odemeKimligi)) {
    logger.info('[tesekkur] bu ödeme için jeton zaten üretilmiş (bellek), ikincisi verilmedi', {
      odemeKimligi: makbuz.odemeKimligi,
    });
    return null;
  }
  bellekOdemeler.set(makbuz.odemeKimligi, sonKullanma);
  bellekJetonlar.set(ozet, { makbuz, sonKullanma });
  return jeton;
}

/**
 * Jetonu TÜKETİR (tek kullanım) ve makbuzu döner.
 *
 * ⚠️ `GETDEL` atomik: oku+sil tek komut. `get` + `del` ayrı yazılsaydı iki
 *    eşzamanlı istek (kullanıcı sekmeyi çoğaltır, tarayıcı isteği tekrarlar)
 *    ikisi de "geçerli" cevabı alır ve dönüşüm iki kez gider.
 * ⚠️ ÜÇ DURUM VAR, İKİSİ DEĞİL: `DOGRULANAMADI` "Redis'e soramadım" demek,
 *    `GECERSIZ` "sordum, yok" demek. İkisi de dönüşüm göndermez ama arıza
 *    ayıklamada aynı şey değil; tek koda indirirsen Redis kesintisi sessizce
 *    "kullanıcı adres çubuğuna yazmış" gibi görünür.
 * ⚠️ Kullanılmış ile hiç var olmayan jeton AYRILMIYOR: ayırmak için mezar taşı
 *    kaydı gerekirdi, karşılığı yalnız kozmetik bir mesaj farkı.
 *
 * @returns {Promise<{durum:'GECERLI'|'GECERSIZ'|'DOGRULANAMADI', makbuz:object|null}>}
 */
export async function tesekkurJetonuTuket(jeton, { now = Date.now(), istemci = null } = {}) {
  const temiz = String(jeton || '').trim();
  if (!temiz) return { durum: 'GECERSIZ', makbuz: null };

  const ozet = jetonOzeti(temiz);
  let redisArizasi = false;

  const redis = await redisIstemcisi(istemci);
  if (redis) {
    try {
      const govde = await redis.getdel(`${ONEK_JETON}${ozet}`);
      if (govde) {
        try {
          return { durum: 'GECERLI', makbuz: JSON.parse(govde) };
        } catch (err) {
          logger.warn('[tesekkur] makbuz gövdesi çözülemedi', { error: err.message });
          return { durum: 'GECERSIZ', makbuz: null };
        }
      }
    } catch (err) {
      redisArizasi = true;
      logger.warn('[tesekkur] Redis jeton okunamadı', { error: err.message });
    }
  }

  /* Redis yolunda bulunamadıysa süreç-içi yedeğe de bak: jeton Redis
     kapalıyken üretilmiş olabilir (üretim orada belleğe düşüyor). */
  bellekBudama(bellekJetonlar, now);
  const kayit = bellekJetonlar.get(ozet);
  if (kayit && kayit.sonKullanma > now) {
    bellekJetonlar.delete(ozet); // tek kullanım
    return { durum: 'GECERLI', makbuz: kayit.makbuz };
  }
  if (kayit) bellekJetonlar.delete(ozet);

  return { durum: redisArizasi ? 'DOGRULANAMADI' : 'GECERSIZ', makbuz: null };
}

/** Test yardımcısı: süreç-içi yedek durumunu sıfırlar. */
export function _bellegiSifirla() {
  bellekJetonlar.clear();
  bellekOdemeler.clear();
}

export default { tesekkurJetonuUret, tesekkurJetonuTuket, makbuzNormalize, JETON_TTL_MS };
