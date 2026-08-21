/**
 * OPERATÖR TEŞHİSİ — "SQL yazmadan neyin bozulduğunu gör".
 *
 * ⚠️⚠️ NEDEN VAR. Admin panosunda bugüne kadar SAYAÇLAR vardı (`dataHealth`:
 *    kaç stale rezervasyon, kaç süresi dolmuş davet) ama operatörün gerçekten
 *    sorduğu dört soru cevapsızdı:
 *      · Bu ölçüm neden başarısız oldu?
 *      · Hangi sağlayıcı hata verdi?
 *      · Hangi rezervasyon açık kaldı?
 *      · Hangi dağıtım takılı bekliyor?
 *    Bu dosya o dördünü kayıttan okuyor. Veri zaten vardı; eksik olan onu
 *    birleştirip gösteren yüzeydi.
 *
 * ⚠️⚠️ HER SATIR İZLEM KİMLİĞİ TAŞIYOR. Teşhisin asıl kazancı burada: panelde
 *    "bu iş patladı" satırını görüp kimliği log'a taşıyabilmek. Kimlik olmadan
 *    operatör yine dosya taramasına düşüyor.
 *
 * ⚠️ BU MODÜL YAZMIYOR, YALNIZ OKUYOR. Teşhis yüzeyinin yan etkisi olmamalı;
 *    bir olayın ortasında "bakayım" demek durumu değiştirmemeli.
 */

import prisma from '../db/prisma.js';
import { frenliSaglayicilar } from '../citation/saglayiciFreni.js';
import { ALL_ENGINES } from '../citation/engines/index.js';

/** Açık sayılma eşiği: bu kadar saatten uzun RESERVED kalan rezervasyon sızmış. */
export const ACIK_REZERVASYON_SAAT = 6;

/** Dağıtım bu kadar saatten uzun ara durumda kalırsa takılı sayılır. */
export const TAKILI_DAGITIM_SAAT = 2;

/* ⚠️ ARA DURUMLAR: `PENDING` henüz gönderilmedi, `DELIVERED` gönderildi ama
   canlı doğrulanmadı, `LIVE` canlı ama doğrulama beklemiyor.
   `VERIFIED`/`FAILED`/`ROLLED_BACK`/`CANCELLED` terminaldir, takılamaz. */
const ARA_DAGITIM_DURUMLARI = ['PENDING', 'DELIVERED'];

/** Başarısız/duraklatılmış işler, izlem kimliğiyle. */
export async function basarisizIsler({ limit = 20, db = prisma } = {}) {
  const satirlar = await db.jobQueueTracker.findMany({
    where: { status: { in: ['FAILED', 'PAUSED'] } },
    orderBy: { updatedAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, jobType: true, status: true, context: true, errorLog: true,
      skipCode: true, skipReason: true, tenantId: true, workspaceId: true,
      izlemId: true, createdAt: true, updatedAt: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    /* ⚠️ Hata metni KISALTILIYOR ama SİLİNMİYOR: panelde yığın izi basmak hem
       okunmaz hem sızıntı yüzeyi; ilk satır teşhis için yeterli, tamamı log'da. */
    hataOzeti: s.errorLog ? String(s.errorLog).split('\n')[0].slice(0, 200) : null,
  }));
}

/** Sızmış (uzun süredir RESERVED) kullanım rezervasyonları. */
export async function acikRezervasyonlar({ saat = ACIK_REZERVASYON_SAAT, limit = 20, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - saat * 3600 * 1000);
  const satirlar = await db.usageReservation.findMany({
    where: { status: 'RESERVED', createdAt: { lt: sinir } },
    orderBy: { createdAt: 'asc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, workspaceId: true, tenantId: true, operation: true, periodKey: true,
      amount: true, reason: true, createdAt: true, jobTrackerId: true, queueJobId: true,
      consumeFailedAt: true, consumeFailReason: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    yasSaat: Math.floor((now - new Date(s.createdAt).getTime()) / 3600000),
    /* ⚠️ `consumeFailedAt` DOLU olan rezervasyon "sızmış" değil BORÇLU: ürün
       çıktı ama kullanım yazılamadı. İkisi farklı arıza ve farklı müdahale
       istiyor (biri bırakılır, öteki settlePendingConsumptions ile kapatılır). */
    tur: s.consumeFailedAt ? 'borclu' : 'sizmis',
  }));
}

/**
 * Son ölçümlerde HANGİ MOTOR kaç kez hata verdi.
 *
 * ⚠️⚠️ BU, "SKOR NEDEN DÜŞTÜ" SORUSUNUN İLK DURAĞI. Bu depoda ölçülmüş olay
 *    (2026-06-17): OpenAI kotası bitti, motor seti daraldı, skor %38'den %20'ye
 *    indi ve GERÇEK gerileme sanıldı. Kayıt o bilgiyi `selfMentions.coverage`
 *    içinde tutuyordu ama hiçbir ekran göstermiyordu.
 */
export async function motorArizalari({ gun = 7, limit = 100, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - gun * 24 * 3600 * 1000);
  const metrikler = await db.citationMetric.findMany({
    where: { scannedAt: { gte: sinir } },
    orderBy: { scannedAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 100, 1), 500),
    select: { id: true, tenantId: true, score: true, scannedAt: true, selfMentions: true },
  });

  const motorlar = {};
  let eksikKapsam = 0;
  for (const m of metrikler) {
    const kapsam = m?.selfMentions?.coverage;
    if (!kapsam) continue;
    if (kapsam.complete === false) eksikKapsam += 1;
    for (const basarisiz of Array.isArray(kapsam.failedEngines) ? kapsam.failedEngines : []) {
      const id = basarisiz?.id;
      if (!id) continue;
      const kayit = motorlar[id] || (motorlar[id] = { motor: id, adet: 0, sonHata: null, sonOlcum: null, kotaSuphesi: false });
      kayit.adet += 1;
      if (!kayit.sonHata && basarisiz.error) {
        kayit.sonHata = String(basarisiz.error).slice(0, 200);
        kayit.sonOlcum = m.id;
      }
      /* ⚠️ Kota/oran-sınırı ÖZEL OLARAK işaretleniyor: operatörün müdahalesi
         farklı (anahtar/kota yenile), ve bu depodaki en pahalı yanlış teşhisin
         kaynağı tam olarak bu sınıftı. */
      if (/quota|rate.?limit|too many|\b429\b|insufficient/i.test(basarisiz.error || '')) {
        kayit.kotaSuphesi = true;
      }
    }
  }
  return {
    incelenenOlcum: metrikler.length,
    eksikKapsamliOlcum: eksikKapsam,
    motorlar: Object.values(motorlar).sort((a, b) => b.adet - a.adet),
  };
}

/** Ara durumda takılı kalmış dağıtımlar. */
export async function takiliDagitimlar({ saat = TAKILI_DAGITIM_SAAT, limit = 20, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - saat * 3600 * 1000);
  const satirlar = await db.contentDeployment.findMany({
    where: { state: { in: ARA_DAGITIM_DURUMLARI }, createdAt: { lt: sinir } },
    orderBy: { createdAt: 'asc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, tenantId: true, state: true, connectorType: true, targetId: true,
      documentId: true, revisionId: true, createdAt: true, deliveredAt: true,
      failureReason: true, idempotencyKey: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    yasSaat: Math.floor((now - new Date(s.createdAt).getTime()) / 3600000),
  }));
}

/** Dört sorunun cevabını tek çağrıda toplar. */
export async function teshisOzeti({ now = Date.now(), db = prisma } = {}) {
  /* ⚠️ FRENLİ SAĞLAYICILAR DA GÖSTERİLİYOR. Fren sessizce çalışırsa operatör
     "skor neden düştü" sorusunda motor setinin daraldığını görür ama SEBEBİNİ
     göremez; frenin kendisi görünür olmadan teşhis yarım kalır. */
  const saglayicilar = [...new Set(ALL_ENGINES.map((e) => e.provider || e.id))];
  const [isler, rezervasyonlar, motor, dagitimlar, frenli] = await Promise.all([
    basarisizIsler({ db }),
    acikRezervasyonlar({ now, db }),
    motorArizalari({ now, db }),
    takiliDagitimlar({ now, db }),
    frenliSaglayicilar(saglayicilar).catch(() => []),
  ]);
  return {
    basarisizIsler: isler,
    acikRezervasyonlar: rezervasyonlar,
    motorArizalari: motor,
    takiliDagitimlar: dagitimlar,
    frenliSaglayicilar: frenli,
    ozet: {
      frenliSaglayici: frenli.length,
      basarisizIs: isler.length,
      acikRezervasyon: rezervasyonlar.length,
      borcluRezervasyon: rezervasyonlar.filter((r) => r.tur === 'borclu').length,
      arizaliMotor: motor.motorlar.length,
      kotaSuphesi: motor.motorlar.some((m) => m.kotaSuphesi),
      takiliDagitim: dagitimlar.length,
    },
  };
}

/**
 * TEK ölçümün künyesi: neden bu skor çıktı.
 *
 * ⚠️ Bu, müşteri "dünkü ölçümüm neden böyle" dediğinde bakılacak yer. Motor
 *    seti, tamamlayan/başarısız motorlar ve ölçüm protokolü künyesi bir arada.
 */
export async function olcumAcikla(metricId, { db = prisma } = {}) {
  const m = await db.citationMetric.findUnique({
    where: { id: metricId },
    select: {
      id: true, tenantId: true, score: true, scannedAt: true,
      protokol: true, protokolSurumu: true, selfMentions: true,
    },
  });
  if (!m) return null;
  const kapsam = m?.selfMentions?.coverage || {};
  return {
    id: m.id,
    tenantId: m.tenantId,
    score: m.score,
    scannedAt: m.scannedAt,
    kapsam: {
      tam: kapsam.complete ?? null,
      etkinMotorlar: kapsam.enabledEngines || [],
      tamamlayanMotorlar: kapsam.completedEngines || [],
      basarisizMotorlar: kapsam.failedEngines || [],
      tekrar: kapsam.runsPerQuery ?? null,
      paketTavani: kapsam.planRunsPerQuery ?? null,
      paketDaraltti: kapsam.narrowedByPlan ?? null,
    },
    guven: m?.selfMentions?.confidence || null,
    /* ⚠️ Künye 08-21 öncesi kayıtlarda YOK (`protokolSurumu` 0). `null` dönmek,
       "künye vardı ama boş" ile "hiç künye yok"u karıştırırdı; sürüm de
       veriliyor ki fark görünsün. */
    protokol: m.protokol || null,
    protokolSurumu: m.protokolSurumu ?? 0,
  };
}

export default {
  basarisizIsler,
  acikRezervasyonlar,
  motorArizalari,
  takiliDagitimlar,
  teshisOzeti,
  olcumAcikla,
  ACIK_REZERVASYON_SAAT,
  TAKILI_DAGITIM_SAAT,
};
