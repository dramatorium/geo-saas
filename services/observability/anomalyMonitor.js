/**
 * Finansal anomali izleme (kredi/ödeme).
 *
 * `detectFinancialAnomalies()` SAF bir fonksiyondur (DB/ağ yok → kolay test):
 * ham kayıtları alır, anomali listesi döndürür. `runFinancialAnomalyScan()`
 * Prisma'dan son pencereyi çeker, saf dedektörü çağırır ve her anomali için
 * sendAlert() tetikler. Worker sürecinde saatlik cron ile çalışır.
 *
 * Yakaladığı durumlar:
 *   - NEGATIVE_CREDITS      : bir workspace bakiyesi < 0 (asla olmamalı — invariant).
 *   - CREDIT_GRANT_MISMATCH : PAID ödemenin verdiği kredi katalogla uyuşmuyor (tamper/bug).
 *   - FAILED_PAYMENT_SPIKE  : pencere içinde FAILED ödeme sayısı eşik üstü (kart deneme/fraud).
 *   - STUCK_RESERVATIONS    : uzun süredir RESERVED kalmış rezervasyon (kredi düşmüş ama iş bitmemiş).
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import env from '../../config/env.js';
import { BILLING_PACKAGES } from '../../config/plans.js';
import { sendAlert } from './alerts.js';

/**
 * @param {object} input
 * @param {Array<{id:string,credits:number}>} [input.negativeWorkspaces]
 * @param {Array<object>} [input.recentPayments]
 * @param {Array<object>} [input.stuckReservations]
 * @param {Record<string,{credits:number}>} [input.catalog]
 * @param {{failedPayment:number}} input.thresholds
 * @returns {Array<{code:string, level:string, title:string, message:string, context:object}>}
 */
export function detectFinancialAnomalies({
  negativeWorkspaces = [],
  recentPayments = [],
  stuckReservations = [],
  catalog = BILLING_PACKAGES,
  thresholds,
}) {
  const anomalies = [];

  for (const ws of negativeWorkspaces) {
    if (typeof ws.credits === 'number' && ws.credits < 0) {
      anomalies.push({
        code: 'NEGATIVE_CREDITS',
        level: 'critical',
        title: 'Negatif kredi bakiyesi',
        message: `Workspace ${ws.id} bakiyesi ${ws.credits} (negatif olmamalı).`,
        context: { workspaceId: ws.id, credits: ws.credits },
      });
    }
  }

  for (const p of recentPayments) {
    if (p.status !== 'PAID') continue;
    const pkg = catalog[p.packageId];
    if (pkg && p.creditsGranted != null && Number(p.creditsGranted) !== Number(pkg.credits)) {
      anomalies.push({
        code: 'CREDIT_GRANT_MISMATCH',
        level: 'critical',
        title: 'Kredi tutarsızlığı (tamper/bug şüphesi)',
        message: `Ödeme ${p.id}: verilen ${p.creditsGranted}, katalog ${pkg.credits} (paket ${p.packageId}).`,
        context: { paymentId: p.id, packageId: p.packageId, granted: p.creditsGranted, expected: pkg.credits },
      });
    }
  }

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
      title: 'Takılı kredi rezervasyonu',
      message: `${stuckReservations.length} rezervasyon uzun süredir RESERVED (kredi düşmüş, iş bitmemiş).`,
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

    const [negativeWorkspaces, recentPayments, stuckReservations] = await Promise.all([
      prisma.workspace.findMany({ where: { credits: { lt: 0 } }, select: { id: true, credits: true } }),
      prisma.payment.findMany({
        where: { createdAt: { gte: windowStart } },
        select: { id: true, status: true, packageId: true, creditsGranted: true },
      }),
      prisma.creditReservation.findMany({
        where: { status: 'RESERVED', createdAt: { lt: stuckCutoff } },
        select: { id: true, workspaceId: true, createdAt: true },
      }),
    ]);

    const anomalies = detectFinancialAnomalies({
      negativeWorkspaces,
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
