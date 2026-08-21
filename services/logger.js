/**
 * Winston Logger (yapılandırılmış loglama).
 *
 * Geliştirmede okunur renkli satırlar, production'da JSON. Başarısız BullMQ
 * işleri buraya hata izi + tenantId ile loglanır (mimari direktif gereği).
 */

import winston from 'winston';
import env from '../config/env.js';
import { izlem } from './observability/izlem.js';

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

/**
 * ⚠️⚠️ İZLEM BAĞLAMI HER SATIRA BURADAN BASILIYOR, ÇAĞRI YERLERİNDEN DEĞİL.
 *    Bu, bu değişikliğin en yüksek kaldıraçlı noktası: depodaki YÜZLERCE
 *    `logger.info(...)` çağrısının HİÇBİRİNE dokunmadan hepsi izlem kimliği
 *    kazanıyor. Alternatif (her çağrıya elle `izlemId` eklemek) hem yüzlerce
 *    düzenleme hem de "biri unutulur, zincir sessizce kopar" demekti.
 * ⚠️ ÇAĞRININ KENDİ VERDİĞİ ALAN KAZANIYOR: `info[alan]` doluysa üzerine
 *    yazılmıyor. Çağıran daha spesifik bir tenantId biliyorsa (örn. başka bir
 *    tenant adına iş yapıyorsa) bağlamdakinden doğrudur.
 * ⚠️ Bağlam YOKSA hiçbir alan eklenmiyor: açılış/cron gibi istek dışı yollarda
 *    boş `izlemId: null` satırları gürültüden başka bir şey üretmezdi.
 */
/**
 * Bağlamın ASLA ezemeyeceği alanlar.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (2026-08-22 denetim bulgusu). Koruma `info[alan] ===
 *    undefined` idi ve hangi alanın korunduğu FORMAT SIRASINA bağlıydı:
 *    `message`/`level`/`service` winston tarafından bu format'tan ÖNCE
 *    atandığı için güvenliydi, ama `timestamp` ve `stack` SONRA ekleniyor
 *    (`timestamp()` ve `errors()` zincirde daha geride). Ölçüldü: bağlama
 *    `timestamp`/`stack` konursa log satırının saati sessizce yanlış oluyor ve
 *    sahte bir yığın izi basılıyor.
 * ⚠️ Bugün tetiklenemiyor: bağlam anahtarları sabit ve `isBaglami`
 *    `TASINAN_ALANLAR` ile sınırlı. Bu bir GECİKMELİ TUZAK; ileride
 *    `baglamEkle({ timestamp: ... })` yazan biri log toplayıcısının
 *    sıralamasını bozar ve sebebi hiç bulunamaz. Bedeli bir `Set` kontrolü.
 */
const KORUNAN_ALANLAR = new Set(['level', 'message', 'timestamp', 'service', 'stack', 'splat']);

const izlemAlanlari = winston.format((info) => {
  const b = izlem();
  if (!b) return info;
  for (const [alan, deger] of Object.entries(b)) {
    if (KORUNAN_ALANLAR.has(alan)) continue;
    if (deger !== undefined && deger !== null && info[alan] === undefined) info[alan] = deger;
  }
  return info;
})();

const devLine = printf(({ level, message, timestamp: ts, stack, izlemId, ...meta }) => {
  const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  /* Geliştirmede izlem kimliğinin ilk 8 hanesi yeterli: satırı okunur tutuyor
     ama aynı isteğin satırlarını gözle eşleştirmeye yetiyor. JSON (production)
     çıktısında kimlik TAM hâliyle duruyor. */
  const iz = izlemId ? ` \u001b[90m[${String(izlemId).slice(0, 8)}]\u001b[39m` : '';
  /* ⚠️ SATIR SONLARI KATLANIYOR (2026-08-22 bulgusu). Gövde ham basılıyordu ve
     hata mesajına satır sonu koyabilen bir girdi (örn. yol parametresinden
     kurulan mesaj) dev çıktısını ikiye bölüp SAHTE bir log satırı üretiyordu.
     ⚠️ Yalnız geliştirmede geçerli: üretimde biçim `json()` ve satır sonu zaten
        kaçırılıyor. Yine de dev logu, arıza sırasında en çok okunan yüzey. */
  const govde = String(stack || message).replace(/[\r\n]+/g, ' \u23ce ');
  return `${ts}${iz} ${level}: ${govde}${extra}`;
});

const isProd = env.NODE_ENV === 'production';

const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: combine(izlemAlanlari, timestamp(), errors({ stack: true }), json()),
  defaultMeta: { service: 'geo-saas' },
  transports: [
    new winston.transports.Console({
      format: isProd
        /* ⚠️ `izlemAlanlari` BURADA YOK, bilerek: logger seviyesinde zaten
           koşuyor ve alanlar dolu geliyor. İki kez koşması zararsızdı ama
           "hangi sıra korunuyor" sorusunu iki yerde sordurup KORUNAN_ALANLAR
           kararını bulanıklaştırıyordu. */
        ? combine(timestamp(), errors({ stack: true }), json())
        : combine(colorize(), timestamp({ format: 'HH:mm:ss' }), errors({ stack: true }), devLine),
    }),
  ],
});

export default logger;
