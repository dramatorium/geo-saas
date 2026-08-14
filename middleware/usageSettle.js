/**
 * Rezervasyonu SENKRON uçlarda kapatan sarmalayıcı.
 *
 * Kuyruğa alınan işlerde döngü şöyle: `usageGuard` rezerve eder → worker başarıda
 * `consumeUsageReservation`, hatada `releaseUsageReservation` çağırır. Ama içerik
 * taslağı üretimi gibi uçlar işi İSTEK İÇİNDE yapıyor (kuyruk yok, worker yok);
 * kapatma sorumluluğu bir yerde durmazsa rezervasyon RESERVED kalır ve kotayı
 * 6 saatlik `sweepStaleReservations` çözene kadar kilitler.
 *
 * ⚠️ SIRA ÖNEMLİ: handler yanıtı kendisi gönderiyor. Bu yüzden `consume` yanıt
 *    GÖNDERİLDİKTEN sonra çalışır; consume patlarsa kullanıcının aldığı 201
 *    değişmez, rezervasyon RESERVED kalır ve stale-sweep bırakır (kullanıcı
 *    lehine hata: bir üretim bedava sayılır, ters yönde asla ücret yazılmaz).
 * ⚠️ HATA YOLUNDA BIRAKIYORUZ (release): mevcut desen bu ("release-on-failure").
 *    Bunun bilinen bedeli şu: sağlayıcı bozuk JSON döndürüp 502 alındığında LLM
 *    parası zaten harcanmış olur ama kullanıcıdan kota düşmez. Alternatifi
 *    (5xx'te tüket) müşteriyi bizim sağlayıcı arızamız için cezalandırırdı.
 *    Tekrarlı 502 ile kasıtlı LLM yakma riskine karşı tek fren rota
 *    limitleyicisi; uç zaten ücretli plan kapısının arkasında.
 */

import logger from '../services/logger.js';
import { consumeUsageReservation, releaseUsageReservation } from '../services/billing/usageService.js';

export function settleUsage(handler, { reason = 'request-failed' } = {}) {
  return async function settled(req, res, next) {
    const reservationId = req.usageReservation?.id || null;
    try {
      await handler(req, res, next);
    } catch (err) {
      if (reservationId) {
        // Bırakma hatası isteğin hatasını GÖLGELEMEMELİ; asıl hata yukarı gitmeli.
        await releaseUsageReservation(reservationId, `${reason}:${err.message}`.slice(0, 300))
          .catch((releaseErr) => logger.warn('[usage] rezervasyon bırakılamadı', {
            reservationId, error: releaseErr.message,
          }));
      }
      throw err;
    }
    if (!reservationId) return; // ADMIN (usageGuard bypass) → rezervasyon yok.
    const result = await consumeUsageReservation(reservationId, { tenantId: req.params?.tenantId })
      .catch((err) => {
        logger.error('[usage] rezervasyon tüketilemedi (stale-sweep bırakacak)', {
          reservationId, error: err.message,
        });
        return { ok: false };
      });
    if (!result?.ok) {
      logger.warn('[usage] rezervasyon tüketilmedi', { reservationId, result });
    }
  };
}

export default { settleUsage };
