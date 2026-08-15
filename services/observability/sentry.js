/**
 * Sentry hata izleme — opsiyonel ve zarif.
 *
 * SENTRY_DSN tanımlı değilse SDK hiç yüklenmez ve tüm capture* çağrıları no-op
 * olur (uygulama aynen çalışır, sadece loglar). Hem API hem worker süreçleri
 * boot'ta initSentry() çağırır. Dinamik import sayesinde test/boot, DSN yokken
 * @sentry/node'u hiç çalıştırmaz.
 */

import env from '../../config/env.js';
import logger from '../logger.js';
import { sentryOlayiniTemizle, sentryIziniTemizle } from './urlMask.js';

let sentry = null;
let initPromise = null;

/** Süreç başında bir kez çağrılır. context: 'api' | 'worker'. */
export function initSentry(context = 'app') {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!env.SENTRY_DSN) {
      logger.info('[sentry] DSN yok — hata izleme devre dışı (no-op).');
      return null;
    }
    try {
      const Sentry = await import('@sentry/node');
      Sentry.init({
        dsn: env.SENTRY_DSN,
        environment: env.NODE_ENV,
        tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
        serverName: `geo-saas-${context}`,
        /* ⚠️⚠️ SIR TEMİZLİĞİ (08-14 üçüncü tur): SDK, çağıran hiçbir şey vermese
           bile olaya isteğin TAM adresini (sorgu dahil), çerezleri ve
           `Authorization` başlığını kendi ekliyor; giden çağrıların iz kayıtlarına
           da ham sorgu dizesini koyuyor (`?key=GEMINI_API_KEY`). Ölçüm ve dosya
           satırları services/observability/urlMask.js içinde.
           ⚠️ Entegrasyon ayarıyla (`requestDataIntegration({ include: … })`)
              denendi, YETMİYOR: `query_string`i kapatsan bile sorgu
              `request.url` içinde duruyor. O yüzden olayın kendisi temizleniyor.
           ⚠️ İkisi de olayı ASLA düşürmez (null dönmez); temizlik patlarsa
              bağlam silinir, hata yine gider. */
        beforeSend: sentryOlayiniTemizle,
        beforeBreadcrumb: sentryIziniTemizle,
      });
      Sentry.setTag('process', context);
      sentry = Sentry;
      logger.info('[sentry] başlatıldı', { environment: env.NODE_ENV, process: context });
      return sentry;
    } catch (err) {
      logger.warn('[sentry] başlatılamadı; hata izleme devre dışı', { error: err.message });
      sentry = null;
      return null;
    }
  })();
  return initPromise;
}

export function captureException(error, context) {
  try {
    if (!sentry) return;
    sentry.captureException(error, context ? { extra: context } : undefined);
  } catch {
    /* izleme asla uygulamayı bozmamalı */
  }
}

export function captureMessage(message, level = 'info', context) {
  try {
    if (!sentry) return;
    sentry.captureMessage(message, { level, ...(context ? { extra: context } : {}) });
  } catch {
    /* yut */
  }
}

export function isSentryEnabled() {
  return Boolean(sentry);
}

export default { initSentry, captureException, captureMessage, isSentryEnabled };
