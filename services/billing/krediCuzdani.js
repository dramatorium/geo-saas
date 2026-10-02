/**
 * KREDİ CÜZDANI — bakiyeyi değiştiren tek kapı.
 *
 * ⚠️⚠️ BAKİYE DEFTERDEN TÜRER, TERSİ DEĞİL. `Workspace.krediBakiyesi` bir
 *    ÖZET; doğrunun kaynağı `KrediHareketi` satırlarıdır. Bu dosyadaki her
 *    fonksiyon ikisini AYNI işlemde yazıyor. Bakiyeyi deftere satır yazmadan
 *    değiştiren kod yazma: "kredim nereye gitti" sorusunun cevabı o defter ve
 *    cevabı veremeyen bir kota sistemi bu üründe kabul edilemez (dürüst ölçüm
 *    satıyoruz).
 *
 * ⚠️⚠️ DÜŞÜM ATOMİK OLMAK ZORUNDA. `updateMany` + `krediBakiyesi: { gte: miktar }`
 *    koşulu, iki eşzamanlı işin aynı son krediyi harcamasını veritabanı
 *    seviyesinde engelliyor. Önce okuyup sonra yazmak (read-modify-write)
 *    denendi ve ELENDİ: bu depoda kuyruk işleri paralel koşuyor ve aynı sınıf
 *    kaçak `UsageReservation` tarafında bir kez ölçülmüştü (5 ardışık olay =
 *    5 bedava üretim).
 *
 * ⚠️ BU DOSYA `usageService`i IMPORT ETMİYOR. Tersi geçerli: rezervasyon
 *    kurulurken buradaki `krediDus` çağrılıyor. İki yönlü import döngü kurar
 *    ve `config/krediler.js` zaten `usageService`ten okuyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/** Panelde ve defterde görünen açıklamanın üst sınırı. */
const ACIKLAMA_SINIRI = 180;

function temizAciklama(metin) {
  return String(metin || '').replace(/\s+/g, ' ').trim().slice(0, ACIKLAMA_SINIRI) || 'kredi hareketi';
}

/**
 * Krediyi DÜŞER ve deftere yazar. Bakiye yetmezse hiçbir şey yapmaz.
 *
 * ⚠️⚠️ DÖNÜŞ `null` = BAKİYE YETMEDİ, hata değil. Çağıran (rezervasyon) bunu
 *    402 ile karşılıyor; exception fırlatmak, kota dolmasını sistem arızası
 *    gibi loglardı ve gerçek arızalar gürültüye karışırdı.
 *
 * @param {object} args
 * @param {string} args.workspaceId
 * @param {number} args.miktar        Pozitif kredi sayısı (düşülecek).
 * @param {string} args.aciklama
 * @param {object} [args.db]          İşlem istemcisi; rezervasyonla AYNI
 *                                    işlemde çalışmak için geçilir.
 * @returns {Promise<{bakiye:number, hareketId:string}|null>}
 */
export async function krediDus({
  workspaceId, miktar, aciklama, operation = null, reservationId = null, tenantId = null, db = prisma,
} = {}) {
  if (!workspaceId || !Number.isInteger(miktar) || miktar <= 0) return null;

  /* ⚠️ KOŞULLU GÜNCELLEME: `gte` olmadan bakiye eksiye düşebilirdi. Postgres
     bu satırı kilitliyor, yani iki paralel iş aynı krediyi harcayamıyor. */
  const dusum = await db.workspace.updateMany({
    where: { id: workspaceId, krediBakiyesi: { gte: miktar } },
    data: { krediBakiyesi: { decrement: miktar } },
  });
  if (dusum.count !== 1) {
    logger.info('[kredi] bakiye yetmedi', { workspaceId, miktar, operation });
    return null;
  }

  const ws = await db.workspace.findUnique({ where: { id: workspaceId }, select: { krediBakiyesi: true } });
  const sonraki = ws?.krediBakiyesi ?? 0;
  const hareket = await db.krediHareketi.create({
    data: {
      workspaceId,
      tur: 'HARCAMA',
      /* ⚠️ İŞARET: harcama NEGATİF yazılıyor. Defterin toplamı bakiyeye eşit
         olmak zorunda ve tür bazlı işaret çıkarmak tek bir unutmada bakiyeyi
         sessizce bozardı. */
      miktar: -miktar,
      sonrakiBakiye: sonraki,
      operation,
      reservationId,
      tenantId,
      aciklama: temizAciklama(aciklama),
    },
  });
  return { bakiye: sonraki, hareketId: hareket.id };
}

/**
 * Krediyi GERİ VERİR (iş düştü, iptal oldu ya da operatör telafi ediyor).
 *
 * ⚠️⚠️ ÇİFT İADE KORUMASI ÇAĞIRANDA DEĞİL BURADA: aynı rezervasyon için zaten
 *    bir IADE satırı varsa ikincisi yazılmıyor. Rezervasyon bırakma yolu
 *    idempotent olmak zorunda (`releaseUsageReservation` tekrar çağrılabiliyor)
 *    ve korumasız bir iade, her tekrar çağrıda müşteriye bedava kredi basardı.
 */
export async function krediIade({
  workspaceId, miktar, aciklama, operation = null, reservationId = null, tenantId = null, db = prisma,
} = {}) {
  if (!workspaceId || !Number.isInteger(miktar) || miktar <= 0) return null;

  if (reservationId) {
    /* ⚠️⚠️ `workspaceId` KAPSAMI ŞART, yalnız `reservationId` YETMEZ. İlk hâli
       kapsamsızdı ve `test/kiraci-izolasyon-invariant.test.js` yakaladı:
       rezervasyon kimliği cuid, yani çakışma pratikte yok, ama kapsamsız
       sorgu BÜTÜN çalışma alanlarının satırlarını tarıyor. Deponun kuralı
       bu sorguyu kimliğin benzersizliğine güvenerek yazmamak; aynı sınıf
       burada ikinci bir sonuç da üretirdi: başka bir çalışma alanının
       satırını görüp iadeyi "zaten yapılmış" sayardı. */
    const varOlan = await db.krediHareketi.findFirst({
      where: { workspaceId, reservationId, tur: 'IADE' },
      select: { id: true },
    });
    if (varOlan) return { bakiye: null, hareketId: varOlan.id, tekrar: true };
  }

  await db.workspace.update({
    where: { id: workspaceId },
    data: { krediBakiyesi: { increment: miktar } },
  });
  const ws = await db.workspace.findUnique({ where: { id: workspaceId }, select: { krediBakiyesi: true } });
  const sonraki = ws?.krediBakiyesi ?? 0;
  const hareket = await db.krediHareketi.create({
    data: {
      workspaceId,
      tur: 'IADE',
      miktar,
      sonrakiBakiye: sonraki,
      operation,
      reservationId,
      tenantId,
      aciklama: temizAciklama(aciklama),
    },
  });
  return { bakiye: sonraki, hareketId: hareket.id, tekrar: false };
}

/**
 * Kredi YÜKLER: paket yenilemesi, ek kredi satın alma ya da operatör düzeltmesi.
 *
 * ⚠️ `tur` ZORUNLU ve dar: defterin okunur olması, hangi kredinin nereden
 *    geldiğinin ayrılmasına bağlı. "Hepsi PAKET_YENILEME olsun" demek, satın
 *    alınan krediyi pakete dahil gibi göstermek olurdu (iade taleplerinde
 *    cevaplanamaz bir soru).
 */
export async function krediYukle({
  workspaceId, miktar, tur, aciklama, paymentId = null, db = prisma,
} = {}) {
  if (!workspaceId || !Number.isInteger(miktar) || miktar <= 0) return null;
  if (!['PAKET_YENILEME', 'SATIN_ALMA', 'ELLE'].includes(tur)) {
    logger.error('[kredi] bilinmeyen yükleme türü, yükleme yapılmadı', { workspaceId, tur });
    return null;
  }

  await db.workspace.update({
    where: { id: workspaceId },
    data: { krediBakiyesi: { increment: miktar } },
  });
  const ws = await db.workspace.findUnique({ where: { id: workspaceId }, select: { krediBakiyesi: true } });
  const sonraki = ws?.krediBakiyesi ?? 0;
  const hareket = await db.krediHareketi.create({
    data: {
      workspaceId, tur, miktar, sonrakiBakiye: sonraki, paymentId,
      aciklama: temizAciklama(aciklama),
    },
  });
  logger.info('[kredi] yüklendi', { workspaceId, tur, miktar, bakiye: sonraki });
  return { bakiye: sonraki, hareketId: hareket.id };
}

/**
 * Paketin aylık kredisini yükler; AYNI DÖNEMDE İKİNCİ KEZ YÜKLEMEZ.
 *
 * ⚠️⚠️ TEKRAR KORUMASI ŞART. Yükleyici günlük nöbetten çağrılıyor ve nöbet
 *    aynı gün birden çok kez koşabiliyor (yeniden başlatma, elle tetikleme).
 *    Korumasız hâlde her koşu müşteriye bir aylık kredi daha basardı.
 *    Koruma `krediYenilemeAt` ileri atılmadan yükleme yapılmamasıyla değil,
 *    DEFTERE bakılarak kuruluyor: tarih güncellemesi ile yükleme arasında
 *    süreç düşerse tarih ilerler, kredi hiç yüklenmez ve müşteri o ayı
 *    kaybederdi.
 *
 * @param {object} args
 * @param {string} args.workspaceId
 * @param {number} args.miktar     Paketin aylık kredisi.
 * @param {string} args.donemKey   Dönem kimliği (ör. "2026-10"); defterde aranan iz.
 */
export async function paketKredisiniYukle({
  workspaceId, miktar, donemKey, paketAdi = 'paket', db = prisma,
} = {}) {
  if (!workspaceId || !Number.isInteger(miktar) || miktar <= 0 || !donemKey) return null;
  const iz = `[${donemKey}]`;
  const varOlan = await db.krediHareketi.findFirst({
    where: { workspaceId, tur: 'PAKET_YENILEME', aciklama: { contains: iz } },
    select: { id: true },
  });
  if (varOlan) return { yuklendi: false, sebep: 'bu dönem zaten yüklendi' };

  const sonuc = await krediYukle({
    workspaceId, miktar, tur: 'PAKET_YENILEME',
    aciklama: `${paketAdi} aylık kredisi ${iz}`,
    db,
  });
  return sonuc ? { yuklendi: true, bakiye: sonuc.bakiye } : null;
}

/**
 * Cüzdan özeti: bakiye, son hareketler ve otomatik alım ayarı.
 * Panel ve `/api/billing/status` buradan okuyor.
 */
export async function krediDurumu(workspaceId, { hareketSiniri = 20, db = prisma } = {}) {
  if (!workspaceId) return null;
  const ws = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      krediBakiyesi: true, krediYenilemeAt: true,
      krediOtomatikAlim: true, krediOtomatikPaketId: true, krediOtomatikAylikTavan: true,
    },
  });
  if (!ws) return null;
  const hareketler = await db.krediHareketi.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'desc' },
    take: hareketSiniri,
    select: {
      id: true, tur: true, miktar: true, sonrakiBakiye: true,
      operation: true, aciklama: true, createdAt: true,
    },
  });
  return {
    bakiye: ws.krediBakiyesi,
    yenilemeAt: ws.krediYenilemeAt,
    otomatikAlim: {
      acik: ws.krediOtomatikAlim,
      paketId: ws.krediOtomatikPaketId,
      aylikTavan: ws.krediOtomatikAylikTavan,
    },
    hareketler,
  };
}

/**
 * Defter ile bakiye tutuyor mu?
 *
 * ⚠️ Operatör aracı (`scripts/kredi-mutabakat.mjs`) ve nöbetçi test bunu
 *    kullanıyor. Ayrışma SESSİZ OLMAMALI: bakiye defterden türüyor iddiası
 *    doğrulanamazsa kredi sistemi bir kara kutuya döner.
 */
export async function krediMutabakati(workspaceId, { db = prisma } = {}) {
  const ws = await db.workspace.findUnique({ where: { id: workspaceId }, select: { krediBakiyesi: true } });
  if (!ws) return null;
  const hareketler = await db.krediHareketi.findMany({ where: { workspaceId }, select: { miktar: true } });
  const defter = hareketler.reduce((a, h) => a + h.miktar, 0);
  return { bakiye: ws.krediBakiyesi, defter, tutuyor: ws.krediBakiyesi === defter, fark: ws.krediBakiyesi - defter };
}

export default {
  krediDus, krediIade, krediYukle, paketKredisiniYukle, krediDurumu, krediMutabakati,
};
