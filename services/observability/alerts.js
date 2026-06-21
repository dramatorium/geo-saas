/**
 * Birleşik uyarı (alert) servisi.
 *
 * Tek giriş noktası `sendAlert()`:
 *   1. Her zaman winston'a loglar (seviye eşlemeli).
 *   2. ALERT_MIN_LEVEL altındaki uyarıları dışarı GÖNDERMEZ (yine loglar).
 *   3. Aynı `key` için ALERT_COOLDOWN_SECONDS içinde tekrarı susturur
 *      (süreç-içi Map — alarm fırtınası önler; Redis bağımlılığı yok).
 *   4. error/critical seviyeleri Sentry'ye `captureMessage` ile düşer.
 *   5. ALERT_WEBHOOK_URL varsa Slack/Discord/genel uyumlu JSON POST eder.
 *
 * ASLA throw etmez — gözlemlenebilirlik katmanı uygulamayı bozmamalı.
 */

import env from '../../config/env.js';
import logger from '../logger.js';
import { captureMessage } from './sentry.js';

export const LEVELS = { info: 10, warn: 20, error: 30, critical: 40 };

// key -> son gönderim epoch(ms). Süreç ömrü boyunca tutulur.
const lastSent = new Map();

function logAtLevel(level, line, meta) {
  if (level === 'critical' || level === 'error') logger.error(line, meta);
  else if (level === 'warn') logger.warn(line, meta);
  else logger.info(line, meta);
}

/** Bu seviye dışarı gönderilmeli mi (ALERT_MIN_LEVEL eşiği)? */
export function meetsMinLevel(level) {
  const min = LEVELS[env.ALERT_MIN_LEVEL] ?? LEVELS.warn;
  return (LEVELS[level] ?? LEVELS.warn) >= min;
}

/** key için cooldown dolmuş mu (yani gönderebilir miyiz)? now enjekte edilebilir (test). */
export function cooldownPassed(key, now = Date.now()) {
  if (!key) return true;
  const cooldownMs = (env.ALERT_COOLDOWN_SECONDS || 0) * 1000;
  if (cooldownMs <= 0) return true;
  const prev = lastSent.get(key);
  return prev === undefined || now - prev >= cooldownMs;
}

/** Test/yardımcı: cooldown durumunu temizle. */
export function _resetCooldowns() {
  lastSent.clear();
}

/**
 * Cooldown slotunu ATOMİK al (check+set tek op). Çok-worker'da aynı uyarının her
 * worker'da bir kez gitmesini önler: Redis `SET key ts NX PX cooldownMs` (cacheConnection,
 * DİNAMİK import → alerts.js test grafiğine Redis sokmaz; yalnız cooldown>0 + key'de çalışır).
 * Redis yoksa/hata → süreç-içi Map'e düşer (mevcut davranış; alert kaynağı cron'lar zaten
 * distributedLock'lu → tek-worker'da yeterli). now enjekte edilebilir (test).
 * @returns {Promise<boolean>} slot alındı mı (gönderebilir miyiz)
 */
async function acquireAlertSlot(key, now = Date.now()) {
  if (!key) return true;
  const cooldownMs = (env.ALERT_COOLDOWN_SECONDS || 0) * 1000;
  if (cooldownMs <= 0) return true;
  // Üretimde Redis (cross-worker atomik). Testte/Redis-yoksa süreç-içi Map'e düş —
  // testte connection.js'i import ETME (eager ioredis retry'ı test sürecini asar; CI-hang).
  if (env.NODE_ENV !== 'test') {
    try {
      const { cacheConnection } = await import('../queue/connection.js');
      const ok = await cacheConnection.set(`alert:cd:${key}`, String(now), 'PX', cooldownMs, 'NX');
      return ok === 'OK';
    } catch { /* Redis erişilemez → aşağıdaki süreç-içi fallback */ }
  }
  const prev = lastSent.get(key);
  if (prev === undefined || now - prev >= cooldownMs) { lastSent.set(key, now); return true; }
  return false;
}

async function postWebhook(payload) {
  if (!env.ALERT_WEBHOOK_URL) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch (err) {
    logger.warn('[alert] webhook gönderilemedi', { error: err.message });
    return false;
  }
}

/**
 * @param {object} a
 * @param {'info'|'warn'|'error'|'critical'} [a.level]
 * @param {string} [a.key]      cooldown/dedup anahtarı (örn. 'queue-lag')
 * @param {string} a.title
 * @param {string} [a.message]
 * @param {object} [a.context]
 * @returns {Promise<{level:string, logged:boolean, gated:boolean, suppressed:boolean, delivered:boolean}>}
 */
export async function sendAlert({ level = 'warn', key, title, message = '', context } = {}) {
  const lvl = LEVELS[level] ? level : 'warn';
  const line = `[ALERT:${lvl}] ${title}${message ? ` — ${message}` : ''}`;
  logAtLevel(lvl, line, context);

  const result = { level: lvl, logged: true, gated: false, suppressed: false, delivered: false };

  if (!meetsMinLevel(lvl)) {
    result.gated = true;
    return result;
  }
  // Cross-worker dedup: cooldown slotunu ATOMİK al (Redis NX; yoksa süreç-içi Map fallback).
  if (!(await acquireAlertSlot(key))) {
    result.suppressed = true;
    return result;
  }

  // Sentry: yalnız error/critical (gürültüyü önle).
  if (lvl === 'error' || lvl === 'critical') {
    captureMessage(`${title}${message ? ` — ${message}` : ''}`, lvl === 'critical' ? 'fatal' : 'error', context);
  }

  result.delivered = await postWebhook({
    text: `${severityEmoji(lvl)} *${title}*${message ? `\n${message}` : ''}`,
    level: lvl,
    title,
    message,
    context: context || {},
    service: 'geo-saas',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
  return result;
}

function severityEmoji(level) {
  return { info: 'ℹ️', warn: '⚠️', error: '🔴', critical: '🆘' }[level] || '⚠️';
}

export default { sendAlert, meetsMinLevel, cooldownPassed, LEVELS, _resetCooldowns };
