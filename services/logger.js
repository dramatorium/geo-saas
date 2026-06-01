/**
 * Winston Logger (yapılandırılmış loglama).
 *
 * Geliştirmede okunur renkli satırlar, production'da JSON. Başarısız BullMQ
 * işleri buraya hata izi + tenantId ile loglanır (mimari direktif gereği).
 */

import winston from 'winston';
import env from '../config/env.js';

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

const devLine = printf(({ level, message, timestamp: ts, stack, ...meta }) => {
  const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${ts} ${level}: ${stack || message}${extra}`;
});

const isProd = env.NODE_ENV === 'production';

const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: combine(timestamp(), errors({ stack: true }), json()),
  defaultMeta: { service: 'geo-saas' },
  transports: [
    new winston.transports.Console({
      format: isProd
        ? combine(timestamp(), errors({ stack: true }), json())
        : combine(colorize(), timestamp({ format: 'HH:mm:ss' }), errors({ stack: true }), devLine),
    }),
  ],
});

export default logger;
