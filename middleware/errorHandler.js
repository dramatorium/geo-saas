/**
 * Middleware Layer — Global Error Handling
 *
 * Provides:
 *  - AppError: a typed error carrying an HTTP status code.
 *  - asyncHandler: wraps async route handlers so rejected promises are routed
 *    into Express's error pipeline instead of crashing the process.
 *  - notFoundHandler: terminal 404 handler for unmatched routes.
 *  - errorHandler: the global error middleware producing structured JSON.
 *  - registerProcessGuards: catches truly uncaught exceptions / rejections.
 */

import env from '../config/env.js';
import { captureException } from '../services/observability/sentry.js';

/**
 * Application-aware error with an attached HTTP status code.
 */
export class AppError extends Error {
  /**
   * @param {string} message
   * @param {number} [statusCode=500]
   * @param {object} [details]
   */
  constructor(message, statusCode = 500, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }
}

/**
 * Wrap an async handler so any thrown error or rejected promise is forwarded
 * to next(), reaching the global errorHandler. Eliminates per-route try/catch.
 * @param {Function} fn
 * @returns {Function}
 */
export function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Terminal handler for requests that matched no route.
 */
export function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/**
 * Build the structured trace object. In production the raw stack is omitted to
 * avoid leaking internals, but the shape is always preserved.
 * @param {Error} err
 * @returns {object}
 */
function buildTrace(err) {
  const trace = {
    name: err.name || 'Error',
    type: err instanceof AppError ? 'operational' : 'unexpected',
  };

  if (err.details !== undefined) {
    trace.details = err.details;
  }

  if (env.NODE_ENV !== 'production') {
    trace.stack = typeof err.stack === 'string'
      ? err.stack.split('\n').map((line) => line.trim())
      : [];
  } else {
    trace.stack = ['hidden in production'];
  }

  return trace;
}

export const GENERIC_SERVER_MESSAGE = 'Beklenmeyen bir sunucu hatası oluştu.';

/**
 * İstemciye dönecek mesajı seçer.
 *
 * ⚠️ NEDEN: buildTrace prod'da stack'i gizliyordu ama `message` HAM dönüyordu —
 * oysa iç ayrıntıyı çoğunlukla stack değil MESAJ taşır: Prisma tablo/kolon adları
 * ve kısıt isimleri, axios'un iç servis URL'leri ("connect ECONNREFUSED 10.0.0.5:6379"),
 * dosya yolları. Yani "prod'da iç detay sızmasın" niyeti mesaj kapısından delinmişti.
 *
 * Kural:
 *   - AppError (isOperational) → mesaj KASITLI kullanıcı metnidir, aynen döner.
 *   - Operasyonel olmayan + 4xx → istemcinin kendi isteğiyle ilgili (ör. bozuk JSON
 *     gövdesi için body-parser'ın SyntaxError'ı); sunucu içi bilgi taşımaz, korunur.
 *   - Operasyonel olmayan + 5xx → prod'da GENEL mesaj; geliştirmede gerçeği görürsün.
 *
 * Sunucu tarafı kaybolmaz: gerçek mesaj aşağıda console.error ile loglanır ve
 * Sentry'ye tam hata nesnesiyle gider.
 */
export function clientMessage(err, statusCode, nodeEnv = env.NODE_ENV) {
  if (err?.isOperational && err.message) return err.message;
  if (statusCode < 500) return err?.message || GENERIC_SERVER_MESSAGE;
  if (nodeEnv !== 'production') return err?.message || GENERIC_SERVER_MESSAGE;
  return GENERIC_SERVER_MESSAGE;
}

/**
 * Global error-handling middleware. Must be registered LAST in the stack.
 * Express identifies it by its four-argument signature.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const statusCode = Number.isInteger(err.statusCode)
    ? err.statusCode
    : 500;

  // Loglanan ve Sentry'ye giden mesaj HER ZAMAN gerçek olanıdır (aşağıda).
  const message = err.message || 'Internal Server Error';

  /* eslint-disable no-console */
  console.error(`[ERROR] ${req.method} ${req.originalUrl} -> ${statusCode}: ${message}`);
  /* eslint-enable no-console */

  // Beklenmeyen (operasyonel olmayan) hataları + sunucu hatalarını Sentry'ye gönder.
  // Operasyonel 4xx (AppError) gürültüsünü dışarıda bırak.
  if (!err.isOperational || statusCode >= 500) {
    captureException(err, { method: req.method, url: req.originalUrl, statusCode });
  }

  const payload = {
    error: true,
    message: clientMessage(err, statusCode),
    trace: buildTrace(err),
  };

  if (res.headersSent) {
    return next(err);
  }

  return res.status(statusCode).json(payload);
}

/**
 * Install process-level guards for errors that escape Express entirely.
 * Logs them with full context; deliberately keeps the process alive in dev so
 * the developer can inspect, but exits in production to allow a clean restart.
 */
export function registerProcessGuards() {
  process.on('uncaughtException', (err) => {
    /* eslint-disable-next-line no-console */
    console.error('[FATAL] Uncaught Exception:', err);
    captureException(err, { kind: 'uncaughtException' });
    if (env.NODE_ENV === 'production') {
      process.exit(1);
    }
  });

  process.on('unhandledRejection', (reason) => {
    /* eslint-disable-next-line no-console */
    console.error('[FATAL] Unhandled Promise Rejection:', reason);
    captureException(reason instanceof Error ? reason : new Error(String(reason)), { kind: 'unhandledRejection' });
    if (env.NODE_ENV === 'production') {
      process.exit(1);
    }
  });
}

export default errorHandler;
