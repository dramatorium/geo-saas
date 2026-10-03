/**
 * KREDİ YÜKLEME VE YENİLEME — paketin kredisi cüzdana nereden, ne zaman girer.
 *
 * ⚠️⚠️ ÜÇ GİRİŞ KAPISI VAR, ÜÇÜ DE AYRI:
 *    1. `krediBasla`      — workspace açıldığında (kayıt). Ücretsiz kademenin
 *                           ömür boyu kredisi burada yükleniyor.
 *    2. `paketKredisiVer` — ödeme alındığında (abonelik ya da tek çekim).
 *    3. `aylikKredileriYenile` — günlük nöbet, dönemi gelen abonelikler için.
 *
 * ⚠️⚠️ ÜCRETSİZ KADEME DE YENİLENİYOR (2026-10-03 kullanıcı kararı:
 *    "ücretsizde ayda 1 yenilensin"). Önce `omurBoyuKredi` taşıyordu ve
 *    yenileyici o satırları hiç görmüyordu. Karar bilerek değiştirildi;
 *    bedelinin ölçümü `config/plans.js` FREE bloğunda (ücretsiz hesap başına
 *    ayda ~160 sağlayıcı çağrısı, eskiden ömür boyu bir kez).
 *    ⚠️ `omurBoyuKredi` DALI SİLİNMEDİ: bir kademe yine ömür boyu krediye
 *       çevrilmek istenirse tek alan değişikliğiyle geri geliyor.
 *
 * ⚠️⚠️ KREDİ DEVRETMİYOR, SIFIRLANMIYOR DA. Yenileme bakiyeyi EKLİYOR, yerine
 *    yazmıyor. İki seçenek de tartıldı:
 *      · sıfırlayıp yeniden yazmak → kullanılmayan kredi yanardı, müşteri
 *        "ödediğim şey eridi" der ve bu üründe dürüstlük satıyoruz;
 *      · sınırsız biriktirmek → bir yıl kullanmayan müşteri 13.200 kredilik
 *        bir yük biriktirir ve tek ayda yakabilir.
 *    Orta yol: biriktirme TAVANLI (`BIRIKME_KATI`), yani en fazla iki aylık
 *    kredi taşınabiliyor. Tavanın üstü yazılmıyor ve bu deftere not düşülüyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getPlanLimits, getPaketLimitleri, getAnyPackage } from '../../config/plans.js';
import { krediYukle, paketKredisiniYukle } from './krediCuzdani.js';

/** Bakiye en fazla bu kadar aylık kredi taşıyabilir (yenileme öncesi). */
const BIRIKME_KATI = 2;

/** `2026-10` biçiminde dönem anahtarı; defterdeki tekrar korumasının izi. */
export function krediDonemAnahtari(tarih = new Date()) {
  const d = tarih instanceof Date ? tarih : new Date(tarih);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Bir sonraki yenileme anı: bugünün bir ay sonrası.
 * ⚠️ AY TAŞMASI KIRPILIYOR, `planExpiry.js`teki kuralın aynısı: `setMonth(+1)`
 *    hedef ayda olmayan bir güne denk gelince İLERİ sarıyor ve müşteri
 *    ödemediği bir ayın kredisini alırdı (31 Oca + 1 ay = 3 Mar).
 */
export function sonrakiYenileme(simdi = new Date()) {
  const yeni = new Date(simdi.getTime());
  const hedefGun = yeni.getDate();
  yeni.setMonth(yeni.getMonth() + 1);
  if (yeni.getDate() !== hedefGun) yeni.setDate(0);
  return yeni;
}

/**
 * Yeni workspace'in açılış kredisi.
 *
 * ⚠️⚠️ KAYIT AKIŞINDA ÇAĞRILMAK ZORUNDA. Yüklenmezse ücretsiz kullanıcı
 *    kaydolduğu gün hiçbir ölçüm yapamaz: kurulum slotu açılır (kredisiz) ama
 *    hemen ardından koşan ilk ölçüm 10 kredi ister ve bakiye 0'dır.
 * ⚠️ TEKRAR GÜVENLİ: aynı workspace için ikinci çağrı yükleme yapmıyor
 *    (defterde o dönemin satırı aranıyor).
 */
export async function krediBasla(workspaceId, { plan = 'FREE', db = prisma } = {}) {
  const limitler = getPlanLimits(plan);
  const omurBoyu = Number.isInteger(limitler.omurBoyuKredi) ? limitler.omurBoyuKredi : 0;
  if (omurBoyu > 0) {
    /* ⚠️ `krediYenilemeAt` YAZILMIYOR: ömür boyu kredi ay başında yenilenmez.
       Dönem anahtarı 'omur-boyu' sabit, yani ikinci çağrı tekrar yüklemiyor. */
    return paketKredisiniYukle({
      workspaceId, miktar: omurBoyu, donemKey: 'omur-boyu', paketAdi: 'ücretsiz kademe', db,
    });
  }
  const aylik = Number.isInteger(limitler.aylikKredi) ? limitler.aylikKredi : 0;
  if (aylik <= 0) return null;
  const sonuc = await paketKredisiniYukle({
    workspaceId, miktar: aylik, donemKey: krediDonemAnahtari(), paketAdi: 'paket', db,
  });
  if (sonuc?.yuklendi) {
    await db.workspace.update({
      where: { id: workspaceId },
      data: { krediYenilemeAt: sonrakiYenileme() },
    });
  }
  return sonuc;
}

/**
 * Ödeme alındı: paketin kredisini yükler ve bir sonraki yenilemeyi kurar.
 *
 * @param {string} workspaceId
 * @param {object} args
 * @param {string} args.plan       Kademe (`PLAN_LIMITS` anahtarı).
 * @param {string} args.packageId  Satın alınan paket.
 * @param {number} [args.ayAdedi]  Tek çekimde kaç ay (abonelikte 1).
 * @param {string} [args.paymentId]
 */
export async function paketKredisiVer(workspaceId, {
  plan, packageId, ayAdedi = 1, paymentId = null,
} = {}, { db = prisma, simdi = new Date() } = {}) {
  const limitler = getPaketLimitleri(plan, packageId);
  const aylik = Number.isInteger(limitler.aylikKredi) ? limitler.aylikKredi : 0;
  if (aylik <= 0) {
    logger.warn('[kredi] paketin aylık kredisi tanımsız, yükleme yapılmadı', { workspaceId, packageId });
    return null;
  }
  /* ⚠️ TEK ÇEKİMDE TOPLAM PEŞİN VERİLİYOR (12 aylık paket = 12 × aylık kredi).
     Ay ay vermek denendi ve ELENDİ: tek çekim yolunda bize kimse haber
     vermiyor (`planExpiry.js` notundaki aynı sebep), yani ay başlarını
     yürütecek bir sinyal yok ve müşteri ödediği krediyi alamazdı. */
  const toplam = aylik * Math.max(1, Number(ayAdedi) || 1);
  const paket = getAnyPackage(packageId);
  const sonuc = await krediYukle({
    workspaceId,
    miktar: toplam,
    tur: 'PAKET_YENILEME',
    aciklama: `${paket?.name || packageId} kredisi [${krediDonemAnahtari(simdi)}]`,
    paymentId,
    db,
  });
  if (sonuc) {
    await db.workspace.update({
      where: { id: workspaceId },
      /* Tek çekimde yenileme YOK: süre bitince plan zaten düşüyor. */
      data: { krediYenilemeAt: ayAdedi > 1 ? null : sonrakiYenileme(simdi) },
    });
  }
  return sonuc;
}

/**
 * Günlük nöbet: dönemi gelmiş abonelikleri yeniler.
 *
 * ⚠️⚠️ YALNIZ `krediYenilemeAt` DOLU OLANLAR. Alan kayıt anında (`krediBasla`)
 *    ya da ödeme onayında yazılıyor; `omurBoyuKredi` taşıyan bir kademede boş
 *    kalır ve o satırlar hiç görünmez. 2026-10-03'ten beri ücretsiz kademe de
 *    aylık, yani bu yenileyici ücretsiz hesapları DA yeniliyor.
 * ⚠️ BİRİKME TAVANI: bakiyesi zaten iki aylık krediden fazlaysa yükleme
 *    yapılmıyor ama tarih yine ileri atılıyor (yoksa her gün yeniden denenir).
 *    Deftere not düşmüyoruz çünkü bakiye DEĞİŞMİYOR; defterin kuralı "bakiyeyi
 *    değiştiren her olay bir satır", değişmeyen olay satır üretmez.
 */
export async function aylikKredileriYenile({ simdi = new Date(), limit = 500, db = prisma } = {}) {
  const adaylar = await db.workspace.findMany({
    where: { krediYenilemeAt: { lte: simdi } },
    select: { id: true, plan: true, planPackageId: true, krediBakiyesi: true },
    take: limit,
  });
  let yuklenen = 0;
  let atlanan = 0;
  for (const ws of adaylar) {
    const limitler = ws.planPackageId
      ? getPaketLimitleri(ws.plan, ws.planPackageId)
      : getPlanLimits(ws.plan);
    const aylik = Number.isInteger(limitler.aylikKredi) ? limitler.aylikKredi : 0;
    if (aylik <= 0) {
      /* Aylık kredisi olmayan bir kademeye düşmüş (ör. `omurBoyuKredi` taşıyan
         bir kademeye): yenilemeyi kapat, yoksa her gün yeniden denenir.
         ⚠️ FREE ARTIK BU DALA DÜŞMÜYOR (2026-10-03): ücretsiz kademe de aylık
            kredi taşıyor, yani plan düşen müşteri de yenilenmeye devam ediyor. */
      // eslint-disable-next-line no-await-in-loop
      await db.workspace.update({ where: { id: ws.id }, data: { krediYenilemeAt: null } });
      atlanan += 1;
      continue;
    }
    if (ws.krediBakiyesi >= aylik * BIRIKME_KATI) {
      // eslint-disable-next-line no-await-in-loop
      await db.workspace.update({
        where: { id: ws.id }, data: { krediYenilemeAt: sonrakiYenileme(simdi) },
      });
      atlanan += 1;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const sonuc = await paketKredisiniYukle({
      workspaceId: ws.id,
      miktar: aylik,
      donemKey: krediDonemAnahtari(simdi),
      paketAdi: 'aylık paket',
      db,
    });
    // eslint-disable-next-line no-await-in-loop
    await db.workspace.update({
      where: { id: ws.id }, data: { krediYenilemeAt: sonrakiYenileme(simdi) },
    });
    if (sonuc?.yuklendi) yuklenen += 1; else atlanan += 1;
  }
  if (yuklenen || atlanan) {
    logger.info('[kredi] aylık yenileme turu', { aday: adaylar.length, yuklenen, atlanan });
  }
  return { aday: adaylar.length, yuklenen, atlanan };
}

export default {
  krediBasla, paketKredisiVer, aylikKredileriYenile, krediDonemAnahtari, sonrakiYenileme,
};
