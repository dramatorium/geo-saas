/**
 * Kuyruk birikmesi (queue lag) izleme.
 *
 * Worker sürecinde periyodik olarak BullMQ bekleyen iş sayılarını okur; toplam
 * QUEUE_LAG_ALERT_THRESHOLD'u aşarsa uyarı verir (cooldown ile susturulur).
 * Redis'e worker zaten bağlı olduğundan ek bağlantı maliyeti yoktur.
 */

import env from '../../config/env.js';
import logger from '../logger.js';
import {
  onboardingQueue,
  citationQueue,
  assetQueue,
  comparisonQueue, seoCrawlQueue, studioWriteQueue } from '../queue/index.js';
import { sendAlert } from './alerts.js';

export async function sampleQueueLag() {
  /* ⚠️⚠️ ALTI KUYRUĞUN ALTISI DA ÖRNEKLENİYOR (08-17 hata düzeltmesi). Eskiden
     dördü sayılıyor, `seoCrawlQueue` ve `studioWriteQueue` hiç girmiyordu.
     `worker.js` Studio kuyruğu için "kullanıcı isteğiyle tetikleniyor ve ani
     yığılma yapabiliyor" diye not düşmüş ve eşzamanlılığı 2; 200 iş biriktiğinde
     `total` bunu GÖRMÜYOR ve `QUEUE_LAG_ALERT_THRESHOLD` hiç tetiklenmiyordu.
     ⚠️ Bunun ayrı bir önemi var: "kuyrukta 6 saatten uzun bekleyen iş" bu turda
        düzeltilen muhasebe hatasının TETİKLEYİCİSİ ve onu erken görecek tek
        mekanizma buydu; iki yeni kuyruk için kördü. */
  const [onboarding, citation, asset, comparison, seoCrawl, studioWrite] = await Promise.all([
    onboardingQueue.getWaitingCount(),
    citationQueue.getWaitingCount(),
    assetQueue.getWaitingCount(),
    comparisonQueue.getWaitingCount(),
    seoCrawlQueue.getWaitingCount(),
    studioWriteQueue.getWaitingCount(),
  ]);
  const total = onboarding + citation + asset + comparison + seoCrawl + studioWrite;
  return { onboarding, citation, asset, comparison, seoCrawl, studioWrite, total };
}

export function startQueueLagMonitor({ intervalMs, threshold } = {}) {
  const every = intervalMs || env.QUEUE_LAG_CHECK_MS;
  const limit = threshold || env.QUEUE_LAG_ALERT_THRESHOLD;

  const tick = async () => {
    try {
      const lag = await sampleQueueLag();
      if (lag.total >= limit) {
        await sendAlert({
          level: 'warn',
          key: 'queue-lag',
          title: 'Kuyruk birikmesi',
          message: `Toplam bekleyen iş ${lag.total} (eşik ${limit}).`,
          context: lag,
        });
      }
    } catch (err) {
      logger.warn('[queue-lag] örnekleme hatası', { error: err.message });
    }
  };

  const timer = setInterval(tick, every);
  timer.unref?.(); // izleme süreç kapanışını engellemesin
  logger.info('[queue-lag] izleme başlatıldı', { intervalMs: every, threshold: limit });
  return timer;
}

export default { startQueueLagMonitor, sampleQueueLag };
