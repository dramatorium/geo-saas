/**
 * Abonelik ve ödeme anomali izleme.
 *
 * `detectFinancialAnomalies()` SAF bir fonksiyondur (DB/ağ yok → kolay test):
 * ham kayıtları alır, anomali listesi döndürür. `runFinancialAnomalyScan()`
 * Prisma'dan son pencereyi çeker, saf dedektörü çağırır ve her anomali için
 * sendAlert() tetikler. Worker sürecinde saatlik cron ile çalışır.
 *
 * Yakaladığı durumlar:
 *   - FAILED_PAYMENT_SPIKE  : pencere içinde FAILED ödeme sayısı eşik üstü (kart deneme/fraud).
 *   - STUCK_RESERVATIONS    : uzun süredir RESERVED kalmış kullanım rezervasyonu.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import env from '../../config/env.js';
import { sendAlert } from './alerts.js';

/**
 * @param {object} input
 * @param {Array<object>} [input.recentPayments]
 * @param {Array<object>} [input.stuckReservations]
 * @param {{failedPayment:number}} input.thresholds
 * @returns {Array<{code:string, level:string, title:string, message:string, context:object}>}
 */
export function detectFinancialAnomalies({
  recentPayments = [],
  stuckReservations = [],
  thresholds,
}) {
  const anomalies = [];

  const failedCount = recentPayments.filter((p) => p.status === 'FAILED').length;
  if (failedCount >= thresholds.failedPayment) {
    anomalies.push({
      code: 'FAILED_PAYMENT_SPIKE',
      level: 'warn',
      title: 'Başarısız ödeme artışı',
      message: `Son pencerede ${failedCount} başarısız ödeme (eşik ${thresholds.failedPayment}).`,
      context: { failedCount, threshold: thresholds.failedPayment },
    });
  }

  if (stuckReservations.length > 0) {
    anomalies.push({
      code: 'STUCK_RESERVATIONS',
      level: 'warn',
      title: 'Takılı kullanım rezervasyonu',
      message: `${stuckReservations.length} kullanım rezervasyonu uzun süredir RESERVED.`,
      context: { count: stuckReservations.length, ids: stuckReservations.map((r) => r.id).slice(0, 20) },
    });
  }

  return anomalies;
}

/** Prisma'dan çekip dedektörü çalıştırır ve anomalileri uyarıya çevirir. */
export async function runFinancialAnomalyScan() {
  try {
    const windowStart = new Date(Date.now() - env.FINANCIAL_ANOMALY_WINDOW_HOURS * 3600 * 1000);
    const stuckCutoff = new Date(Date.now() - env.STUCK_RESERVATION_HOURS * 3600 * 1000);

    const [recentPayments, stuckReservations] = await Promise.all([
      prisma.payment.findMany({
        where: { createdAt: { gte: windowStart } },
        select: { id: true, status: true, packageId: true },
      }),
      prisma.usageReservation.findMany({
        where: { status: 'RESERVED', createdAt: { lt: stuckCutoff } },
        select: { id: true, workspaceId: true, createdAt: true },
      }),
    ]);

    const anomalies = detectFinancialAnomalies({
      recentPayments,
      stuckReservations,
      thresholds: { failedPayment: env.FAILED_PAYMENT_ALERT_THRESHOLD },
    });

    for (const a of anomalies) {
      await sendAlert({ level: a.level, key: `fin:${a.code}`, title: a.title, message: a.message, context: a.context });
    }

    logger.info('[anomaly] finansal tarama tamamlandı', {
      anomalies: anomalies.length,
      codes: anomalies.map((a) => a.code),
    });
    return anomalies;
  } catch (err) {
    logger.error('[anomaly] finansal tarama hatası', { error: err.message });
    return [];
  }
}

export default { detectFinancialAnomalies, runFinancialAnomalyScan };
