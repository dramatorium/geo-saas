/**
 * EKLENTİ MAKBUZU: uygulamanın SONUCU sunucuya dönüyor.
 *
 * ⚠️⚠️ NEDEN VAR. WordPress kanalı ÇEKME kanalı: sunucu yazmıyor, eklenti
 *    kendi sayfasını üretirken listeyi çekip uyguluyor. Eklenti her değişiklik
 *    için sebep üretiyordu (`eslesmedi`, `zaten_var`, `eksik_alan`, `bicim`)
 *    ama o sebepler HİÇBİR YERE GİTMİYORDU: sunucu bir satırın gerçekten
 *    uygulanıp uygulanmadığını bilmiyor, kullanıcı da "uygula" dedikten sonra
 *    sitesinde neden bir şey değişmediğini göremiyordu.
 *
 * ⚠️⚠️ SUNUCU KENDİ BAŞINA "UYGULANDI" DEMİYOR, EKLENTİ SÖYLÜYOR. Bu, çekme
 *    kanalının doğal sonucu ve defterin baştan beri yazılı olan sınırı.
 *    Makbuz o sınırı kapatan tek dürüst yol.
 *
 * ⚠️⚠️ MAKBUZ KAPILARI ATLAMIYOR. Durum geçişi `durumGecir` üzerinden gidiyor,
 *    yani kademe 2 onayı, kanal kapısı ve durum makinesi aynen koşuyor. Eklenti
 *    "uyguladım" dese bile onaysız bir kademe 2 satırı UYGULANDI olamıyor;
 *    o durumda satır olduğu gibi kalıyor ve sebep kaydediliyor.
 *
 * ⚠️ MAKBUZ BİR İDDİA, ÖLÇÜM DEĞİL. "Eklenti uyguladığını söyledi" ile
 *    "canlı sayfada gördük" ayrı şeyler; ikincisi `canliDogrulamaKosumu`nun
 *    işi ve `DOGRULANDI` yalnız oradan geliyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import { canonicalUrlKey } from '../studio/urlKey.js';
import { durumGecir, DURUM } from './degisiklik.js';

/** Tek makbuzda bildirilebilecek en fazla satır. */
export const EN_FAZLA_SATIR = 200;

/**
 * Eklentinin bildirebileceği sonuçlar.
 *
 * ⚠️ Liste KAPALI: tanınmayan bir sonuç sessizce "uygulandı" sayılamaz.
 *    Eklentideki sebep kodlarıyla birebir aynı olmak zorunda ve bir nöbetçi
 *    ikisini karşılaştırıyor.
 */
export const SONUCLAR = Object.freeze({
  uygulandi: 'uygulandi',
  eslesmedi: 'eslesmedi',
  zaten_var: 'zaten_var',
  eksik_alan: 'eksik_alan',
  bicim: 'bicim',
});

/** Uygulanmadı sonuçlarının kullanıcıya görünen cümlesi. */
const SEBEP_METNI = Object.freeze({
  eslesmedi: 'Sayfada beklenen metin bulunamadı; sayfa bu düzeltme ölçüldükten sonra değişmiş olabilir.',
  zaten_var: 'Düzeltme sayfada zaten vardı; eklenti ikinci kez uygulamadı.',
  eksik_alan: 'Değişiklik kaydında önce/sonra metni eksik; eklenti uygulayamadı.',
  bicim: 'Değişiklik kaydı eklentinin beklediği biçimde değil.',
});

/**
 * Bir makbuzu işler.
 *
 * @param {{tenantId, sayfaUrl, sonuclar:Array<{id,sonuc}>, db?}} p
 * @returns {{islenen, uygulandi, atlandi, bilinmeyen, kapiyaTakilan}}
 */
export async function makbuzIsle({ tenantId, sayfaUrl, sonuclar, db = prisma } = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  if (typeof sayfaUrl !== 'string' || !sayfaUrl.trim()) {
    throw new AppError('Sayfa adresi zorunlu.', 400);
  }
  if (!Array.isArray(sonuclar)) throw new AppError('Sonuç listesi zorunlu.', 400);
  if (sonuclar.length > EN_FAZLA_SATIR) {
    throw new AppError(`Tek makbuzda en fazla ${EN_FAZLA_SATIR} satır bildirilebilir.`, 400);
  }

  const anahtar = canonicalUrlKey(sayfaUrl.trim());
  /* ⚠️⚠️ SATIRLAR KİRACI VE SAYFA KAPSAMINDA OKUNUYOR. Eklenti yalnız kendi
     sayfasının satırlarını bildirebilir; başka bir sayfanın kimliğini
     göndermek hiçbir şeyi değiştirmiyor. */
  const idler = sonuclar.map((s) => String(s?.id || '')).filter(Boolean);
  const satirlar = idler.length
    ? await db.sayfaDegisikligi.findMany({
      where: {
        tenantId,
        id: { in: idler },
        OR: [
          { sayfaUrl: sayfaUrl.trim() },
          ...(anahtar ? [{ sayfaUrlKey: anahtar }] : []),
        ],
      },
    })
    : [];
  const haritа = new Map(satirlar.map((s) => [s.id, s]));

  let uygulandi = 0;
  let atlandi = 0;
  let bilinmeyen = 0;
  let kapiyaTakilan = 0;

  for (const kayit of sonuclar) {
    const id = String(kayit?.id || '');
    const sonuc = String(kayit?.sonuc || '');
    const satir = haritа.get(id);
    if (!satir) {
      /* ⚠️ Başka kiracının ya da başka sayfanın satırı da burada "bilinmeyen"
         oluyor ve bu doğru: varlığını doğrulamak bile bilgi sızdırırdı. */
      bilinmeyen += 1;
      continue;
    }
    if (!Object.hasOwn(SONUCLAR, sonuc)) {
      bilinmeyen += 1;
      continue;
    }

    if (sonuc === SONUCLAR.uygulandi) {
      try {
        /* ⚠️⚠️ `durumGecir` ÜZERİNDEN: kademe 2 onayı, kanal kapısı ve durum
           makinesi aynen koşuyor. Eklenti "uyguladım" dese bile onaysız bir
           kademe 2 satırı UYGULANDI olamıyor. */
        await durumGecir({
          tenantId,
          degisiklikId: id,
          yeniDurum: DURUM.UYGULANDI,
          /* Eklenti gövdeye yazdığını bildiriyor, yani o kanalda gövde
             yazımı AÇIK; kanal kapısına bunu söylüyoruz. */
          govdeAcik: true,
          db,
        });
        uygulandi += 1;
      } catch (err) {
        /* ⚠️ Kapıya takılan satır SESSİZ KALMIYOR: eklenti uyguladığını
           söylüyor ama defter kabul etmiyorsa bu bir tutarsızlık ve
           görünmesi gerekiyor. */
        kapiyaTakilan += 1;
        logger.warn('[makbuz] eklenti uyguladı dedi ama kapı geçilmedi', {
          tenantId, degisiklikId: id, error: err?.message,
        });
      }
      continue;
    }

    /* ⚠️⚠️ UYGULANMAYAN SATIR `BASARISIZ` YAPILMIYOR. `zaten_var` bir arıza
       değil (düzeltme zaten sayfada) ve `eslesmedi` de geri dönülemez bir
       başarısızlık değil (sayfa değişmiş olabilir, yeniden ölçülür). Durum
       olduğu gibi bırakılıp SEBEP yazılıyor; kullanıcı "uygula dedim, neden
       değişmedi" sorusunun cevabını görüyor. */
    await db.sayfaDegisikligi.updateMany({
      where: { id, tenantId },
      data: { hataMesaji: SEBEP_METNI[sonuc] || null },
    });
    atlandi += 1;
  }

  return { islenen: sonuclar.length, uygulandi, atlandi, bilinmeyen, kapiyaTakilan };
}

export default { makbuzIsle, SONUCLAR, EN_FAZLA_SATIR };
