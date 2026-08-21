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
const izlemAlanlari = winston.format((info) => {
  const b = izlem();
  if (!b) return info;
  for (const [alan, deger] of Object.entries(b)) {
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
  return `${ts}${iz} ${level}: ${stack || message}${extra}`;
});

const isProd = env.NODE_ENV === 'production';

const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: combine(izlemAlanlari, timestamp(), errors({ stack: true }), json()),
  defaultMeta: { service: 'geo-saas' },
  transports: [
    new winston.transports.Console({
      format: isProd
        ? combine(izlemAlanlari, timestamp(), errors({ stack: true }), json())
        : combine(izlemAlanlari, colorize(), timestamp({ format: 'HH:mm:ss' }), errors({ stack: true }), devLine),
    }),
  ],
});

export default logger;
