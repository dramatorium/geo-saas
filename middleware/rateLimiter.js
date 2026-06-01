/**
 * Middleware Layer — In-Memory Rate Limiter
 *
 * Protects routes against spam using a fixed-window counter keyed by client IP.
 * Pure vanilla JavaScript with a Map-backed store and a periodic sweep that
 * evicts expired windows to prevent unbounded memory growth.
 */

import { AppError } from './errorHandler.js';

/**
 * Create a rate-limiting middleware instance.
 * @param {object} [options]
 * @param {number} [options.windowMs=60000]  Window length in milliseconds.
 * @param {number} [options.max=30]          Max requests allowed per window.
 * @returns {Function} Express middleware.
 */
export function createRateLimiter(options = {}) {
  const windowMs = Number.isInteger(options.windowMs) ? options.windowMs : 60_000;
  const max = Number.isInteger(options.max) ? options.max : 30;

  /** @type {Map<string, { count: number, resetAt: number }>} */
  const hits = new Map();

  // Periodically sweep expired entries so the Map does not grow forever.
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of hits.entries()) {
      if (now >= record.resetAt) {
        hits.delete(ip);
      }
    }
  }, windowMs);
  // Do not keep the event loop alive solely for the sweep timer.
  if (typeof sweep.unref === 'function') {
    sweep.unref();
  }

  /**
   * Resolve the client IP from the request, tolerating proxies.
   * @param {import('express').Request} req
   * @returns {string}
   */
  function resolveIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  return function rateLimiter(req, res, next) {
    const ip = resolveIp(req);
    const now = Date.now();
    let record = hits.get(ip);

    if (!record || now >= record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(ip, record);
    }

    record.count += 1;

    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (record.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return next(
        new AppError(
          `Rate limit exceeded. Try again in ${resetSeconds}s.`,
          429,
          { ip, limit: max, windowMs }
        )
      );
    }

    return next();
  };
}

export default createRateLimiter;
