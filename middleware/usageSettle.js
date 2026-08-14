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
 *    DEĞİŞMEZ (yanıt gönderildikten sonra fırlatmak Express'te "headers already
 *    sent" üretir, hata yolu da bozulurdu).
 * ⚠️ HATA YOLUNDA BIRAKIYORUZ (release): mevcut desen bu ("release-on-failure").
 *    Bunun bilinen bedeli şu: sağlayıcı bozuk JSON döndürüp 502 alındığında LLM
 *    parası zaten harcanmış olur ama kullanıcıdan kota düşmez. Alternatifi
 *    (5xx'te tüket) müşteriyi bizim sağlayıcı arızamız için cezalandırırdı.
 *    Tekrarlı 502 ile kasıtlı LLM yakma riskine karşı tek fren rota
 *    limitleyicisi; uç zaten ücretli plan kapısının arkasında.
 *
 * ⚠️⚠️ ÖLÇÜLDÜ (08-14): Boost tarafında ölçülen "bedava üretim" şekli BURADA DA
 *    AYNEN VARDI (`test/kota-tuketim-kaybi-http.test.js`). Tetikleyici gerçekçi:
 *    `consumeUsageReservation` `serializable()` içinde koşuyor ve YALNIZ P2034
 *    (write conflict) için 3 kez deniyor, üçüncüde FIRLATIYOR; buradaki `.catch()`
 *    onu yutuyordu. Ölçülen sonuç: taslaklar üretildi (LLM parası yandı), kullanıcı
 *    201 aldı, `usageEvent` 0, rezervasyon RESERVED, süpürme RELEASED yazıyor →
 *    aylık kotadan HİÇ düşülmüyor, üst sınır da yok (5 ardışık olay: 5 üretim, 0 kota).
 *    MALİYET (ölçülmüş birim): bir CONTENT_DRAFT üretimi = 1 site çıkarımı +
 *    1 LLM çağrısı, en fazla `TASLAK_URETIM_BASINA_TAVAN` taslak.
 *
 * KALICI ÇÖZÜM `services/billing/usageService.js`TE (aynı gün, ayrı iş): tüketim
 * hatası rezervasyonda damgalanıyor (`consumeFailedAt`) ve borç taraması
 * (`settlePendingConsumptions`) onu RELEASED değil CONSUMED yazıyor; 72 saat
 * kapatılamazsa müşteri lehine vazgeçiliyor.
 *
 * ⚠️ BU DOSYADA YAPILAN: tüketim artık TEK DENEME değil (aşağıdaki `tuketimiKapat`).
 *    P2034 geçici bir çakışmadır; aradaki bekleme onu çoğu zaman kurtarır ve borç
 *    hiç oluşmaz. Tekrar GÜVENLİ, üç ayrı nedenden: tüketim idempotent (CONSUMED
 *    satırda ikinci çağrı `idempotentReplay` döner), damga YALNIZ ilk hatada
 *    yazılıyor (vazgeçme valfinin saati tazelenmesin), `UsageEvent.reservationId`
 *    unique. Tekrar başarılı olursa satır CONSUMED olur ve damga eskimiş kalır;
 *    borç taraması `status:'RESERVED'` süzdüğü için ona bir daha dokunmaz
 *    (çift ücret yok, teste kilitli).
 */

import logger from '../services/logger.js';
import { consumeUsageReservation, releaseUsageReservation } from '../services/billing/usageService.js';

/* Tüketim denemesi sayısı ve denemeler arası bekleme. Yanıt ZATEN GÖNDERİLDİ,
   yani bu bekleme kullanıcıyı bekletmiyor; toplam en fazla ~330 ms. */
const TUKETIM_DENEMELERI = 3;
const TUKETIM_BEKLEME_MS = [80, 250];

function uyu(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    // Süreç kapanışını bu beklemeler geciktirmesin (worker/test kapanışı).
    if (typeof t.unref === 'function') t.unref();
  });
}

/**
 * Rezervasyonu tüketir; YALNIZ FIRLATAN hatada tekrar dener.
 * ⚠️ `{ok:false}` dönüşleri (missing/released/yarış) KALICI: tekrar denemek
 *    aynı cevabı verir, boşuna gecikme olur.
 */
async function tuketimiKapat(reservationId, tenantId, { bekle }) {
  let sonHata = null;
  for (let deneme = 1; deneme <= TUKETIM_DENEMELERI; deneme += 1) {
    try {
      const sonuc = await consumeUsageReservation(reservationId, { tenantId });
      return { sonuc, deneme, hata: null };
    } catch (err) {
      sonHata = err;
      if (deneme < TUKETIM_DENEMELERI) {
        // eslint-disable-next-line no-await-in-loop
        await bekle(TUKETIM_BEKLEME_MS[deneme - 1] ?? TUKETIM_BEKLEME_MS[TUKETIM_BEKLEME_MS.length - 1]);
      }
    }
  }
  return { sonuc: null, deneme: TUKETIM_DENEMELERI, hata: sonHata };
}

export function settleUsage(handler, { reason = 'request-failed', bekle = uyu } = {}) {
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

    const { sonuc, deneme, hata } = await tuketimiKapat(
      reservationId,
      req.params?.tenantId,
      { bekle },
    );
    if (sonuc?.ok) {
      if (deneme > 1) {
        logger.warn('[usage] rezervasyon tüketimi tekrar denemede kapandı', { reservationId, deneme });
      }
      return;
    }
    /* ⚠️ `error` seviyesi bilinçli: bu satır sessiz kalırsa gelir kaybı fark
       edilmez (bu depoda tekrarlayan sınıf). Borcun kendisi `usageService` içinde
       ayrıca damgalanıp loglanıyor ("tüketim borcu"); buradaki satır İSTEK
       bağlamını (tenant, deneme sayısı) taşıyor, o taraf onu göremiyor. */
    logger.error('[usage] istek içi kota tüketimi kapanmadı', {
      reservationId,
      tenantId: req.params?.tenantId || null,
      denemeler: deneme,
      // Sağlayıcı/DB hatasını yutma: kodu ve mesajı olduğu gibi taşı.
      hataKodu: hata?.code || null,
      hata: hata?.message || null,
      sonuc: hata ? null : sonuc,
      sonrasi: hata
        ? 'tüketim borcu damgalandı; borç taraması (settlePendingConsumptions) kapatacak'
        : 'kalıcı red (missing/released): rezervasyon zaten kapanmış, tekrar denenmez',
    });
  };
}

export default { settleUsage };
