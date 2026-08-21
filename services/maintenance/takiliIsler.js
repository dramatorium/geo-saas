/**
 * TAKILI KALMIŞ İŞ KAYITLARINI ÇÖZ (Redis kaybı sonrası kurtarma).
 *
 * ⚠️⚠️ NEDEN VAR (08-21, DR incelemesi). Üretimde ölçüldü: Redis'teki 289
 *    anahtarın 288'i BullMQ kuyruk durumu. Redis kaybolursa uçuştaki işler
 *    kaybolur, ama `JobQueueTracker` satırları Postgres'te `PENDING`/`ACTIVE`
 *    olarak KALIR ve hiçbir şey onları kapatmaz:
 *      · `services/maintenance/retention.js` PENDING'i BİLEREK korumuyor,
 *      · hiçbir worker o satırı tüketmiyor (kuyrukta karşılığı yok).
 *    Sonuç iki katmanlı:
 *      1. Kullanıcıya panelde sonsuza kadar "işleniyor" görünüyor.
 *      2. ⚠️⚠️ DAHA PAHALISI: `dailyScanHeartbeat` "son 20 saatte tarama işi
 *         açılmış" diye o tenant'ın GERÇEK günlük taramasını ATLIYOR. Yani
 *         sahte bir bekleyen iş, MÜŞTERİNİN ÖDEDİĞİ bir ölçümü düşürüyor.
 *         Aynı tuzak `enqueueCitationScan` içinde de yazılı.
 *
 * ⚠️⚠️ KOTA TARAFI BURADA DEĞİL, BİLEREK. Sızan `RESERVED` rezervasyonları
 *    `sweepStaleReservations()` çözüyor (haftalık nöbet + `reserveUsage`
 *    içinde lazy self-heal). Burada ikinci bir kopya yazmak, bu depodaki en
 *    pahalı hata sınıfını (elle ikiz, sonra biri güncellenir öteki kalır)
 *    faturalama koduna sokardı. Bu modül YALNIZ iş kaydını kapatıyor.
 *
 * ⚠️⚠️ YENİDEN KUYRUĞA ALMIYOR, BİLEREK. `JobQueueTracker` iş YÜKÜNÜ tutmuyor:
 *    `context` yalnız anlamsal etiket (`MANUAL_SCAN`, `FIRST_SCAN`,
 *    `SCHEDULED_COMPETITOR_SCAN`...), `usageReservationId`/`competitorId` gibi
 *    alanlar orada YOK. Eksik yükle yeniden kuyruğa almak, kotadan düşen
 *    (5 sorgu × 3 tekrar × 8 motor = 120 sağlayıcı çağrısı) bir işi yanlış
 *    parametrelerle tekrar çalıştırmak demek.
 *    Doğru davranış: kaydı KAPAT, sistemin kendi mekanizmaları devralsın.
 *    · Zamanlanmış taramalar: `dailyScanHeartbeat`/`agentHeartbeat` bir sonraki
 *      turda zaten yeniden açar (kapanan kayıt artık onları bloklamıyor).
 *    · Elle başlatılanlar: kullanıcı panelden tekrar tetikler; artık "işleniyor"
 *      değil "başarısız" gördüğü için tetikleyebilir durumda.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/* ⚠️ EŞİK SAATLERCE, DAKİKALARCA DEĞİL. En pahalı iş (atıf taraması) 120
   sağlayıcı çağrısı yapıyor ve sağlayıcı yavaşladığında uzayabiliyor; eşiği
   dar tutmak ÇALIŞAN işleri "takılmış" sayıp kapatır, sonra worker bitirince
   kayıt geriye dönmez ve panel yalan söyler. 6 saat, en uzun meşru işin çok
   üstünde. */
export const VARSAYILAN_ESIK_SAAT = 6;

/* ⚠️ TEK TURDA DOKUNULACAK ÜST SINIR. Kaçak bir sorgu ya da yanlış eşik
   binlerce kaydı birden kapatmasın; büyük birikimde birden çok tur çalıştır ve
   aradaki farkı gör. */
export const VARSAYILAN_TAVAN = 500;

const TAKILI_DURUMLAR = ['PENDING', 'ACTIVE'];

/** İş kaydına yazılan gerekçe. Panel bunu kullanıcıya gösteriyor. */
export function cozumNotu(saat) {
  return `Kuyruk kaydı kayboldu (${saat} saatten uzun süredir işlenmedi); iş kapatıldı. Tekrar deneyebilirsiniz.`;
}

/**
 * Takılı iş kayıtlarını bulur, isteğe bağlı olarak kapatır.
 *
 * @param {object}  o
 * @param {number}  [o.esikSaat]   Bu kadar saatten eski PENDING/ACTIVE kayıtlar takılı sayılır.
 * @param {number}  [o.tavan]      Tek turda en fazla kaç kayıt.
 * @param {boolean} [o.uygula]     `false` (varsayılan) = kuru koşu, hiçbir şey yazılmaz.
 * @param {number}  [o.now]        Şimdi (ms); test için.
 * @param {object}  [o.db]         Prisma istemcisi; test için.
 * @returns {Promise<{bulunan:number, kapatilan:number, tureGore:object, kayitlar:Array}>}
 */
export async function takiliIsleriCoz({
  esikSaat = VARSAYILAN_ESIK_SAAT,
  tavan = VARSAYILAN_TAVAN,
  uygula = false,
  now = Date.now(),
  db = prisma,
} = {}) {
  const saat = Number(esikSaat) > 0 ? Number(esikSaat) : VARSAYILAN_ESIK_SAAT;
  const sinir = new Date(now - saat * 3600 * 1000);

  const kayitlar = await db.jobQueueTracker.findMany({
    where: { status: { in: TAKILI_DURUMLAR }, updatedAt: { lt: sinir } },
    orderBy: { updatedAt: 'asc' },
    take: Math.min(Math.max(Number(tavan) || VARSAYILAN_TAVAN, 1), 5000),
    select: {
      id: true, jobType: true, status: true, context: true,
      tenantId: true, workspaceId: true, createdAt: true, updatedAt: true,
    },
  });

  const tureGore = {};
  for (const k of kayitlar) tureGore[k.jobType] = (tureGore[k.jobType] || 0) + 1;

  if (!uygula || kayitlar.length === 0) {
    return { bulunan: kayitlar.length, kapatilan: 0, tureGore, kayitlar };
  }

  /* ⚠️⚠️ KOŞULLU GÜNCELLEME: `status` yeniden koşula konuyor. Bu betik
     çalışırken bir worker aynı işi bitirebilir; koşulsuz yazsaydık BİTMİŞ bir
     işi FAILED'a çevirip kullanıcıya yalan söylerdik. Yarışı kaybeden tur
     `count: 0` alır ve kaydı olduğu gibi bırakır.
     Aynı desen `services/auth/ikiAsamali.js` içindeki yedek kod tüketiminde de
     var (aynı sınıf hata orada ölçülmüştü). */
  let kapatilan = 0;
  for (const k of kayitlar) {
    try {
      const yazim = await db.jobQueueTracker.updateMany({
        where: { id: k.id, status: { in: TAKILI_DURUMLAR } },
        data: { status: 'FAILED', errorLog: cozumNotu(saat) },
      });
      if (yazim?.count === 1) kapatilan += 1;
    } catch (err) {
      logger.warn('[takili-isler] kayıt kapatılamadı', { trackerId: k.id, error: err?.message });
    }
  }

  if (kapatilan) {
    logger.warn('[takili-isler] takılı iş kaydı kapatıldı', {
      kapatilan, bulunan: kayitlar.length, esikSaat: saat, tureGore,
    });
  }
  return { bulunan: kayitlar.length, kapatilan, tureGore, kayitlar };
}

export default { takiliIsleriCoz, cozumNotu, VARSAYILAN_ESIK_SAAT, VARSAYILAN_TAVAN };
