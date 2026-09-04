/**
 * STRATEJİ HAFIZASI: markanın kararlarını sürümlü ve kaynaklı tutar.
 *
 * ⚠️⚠️ `BrandProfile` İLE KARIŞTIRMA. Orası markanın DOĞRULANMIŞ GERÇEKLERİ
 *    (telefon, adres, hizmet, sertifika) ve üretimde kapalı-dünya kaynağı;
 *    `services/brand/validator.js` üretilen metni ona karşı denetliyor.
 *    Burası markanın KARARLARI (kime satıyoruz, ne diyoruz, hangi kanaldan).
 *    Gerçek yanlışsa YALAN olur; karar yanlışsa yalnız KÖTÜ KARAR. Bu yüzden
 *    doğrulama kapısı buraya uygulanmıyor, köken kaydı uygulanıyor.
 *
 * ⚠️⚠️ KİLİTLİ BELGEYİ MAKİNE YAZAMAZ. `BrandProfile.lockedFields` ile aynı
 *    kavram: kullanıcının kararı modelin önerisini yener. Kilit kontrolü
 *    YAZANIN İÇİNDE, çağıranda değil; çağırana bırakmak bu depoda tekrar eden
 *    bir hata sınıfı (bkz. `services/agents/onay.js` başındaki not).
 *
 * ⚠️⚠️ `BILINMIYOR` GERÇEK BİR DEĞER. Görev tanımı: "Bilinmeyen bir bilgiyi
 *    AI'ya uydurtma. Kullanıcıdan iste ya da bilinmiyor olarak işaretle."
 *    `DOGRULANMADI` ("henüz bakmadık") ile `BILINMIYOR` ("baktık, bulamadık")
 *    AYRI; birleştirmek eksik veriyi olumsuz bulguya çevirirdi.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const YAZAR = Object.freeze({
  KULLANICI: 'KULLANICI',
  MAKINE: 'MAKINE',
});

/** Bir belgeyi oluşturur ya da günceller. */
export async function belgeYaz({
  tenantId,
  tur,
  baslik,
  govde = null,
  kaynakUrl = null,
  kaynakAlindi = null,
  guven = 'BILINMIYOR',
  dogrulama = 'DOGRULANMADI',
  belgeId = null,
  yazan = YAZAR.KULLANICI,
  degistirenId = null,
  db = prisma,
} = {}) {
  if (!tenantId) throw new AppError('Strateji belgesi kapsamsız yazılamaz.', 400);
  if (!baslik || !String(baslik).trim()) throw new AppError('Strateji belgesi başlıksız olamaz.', 400);

  if (!belgeId) {
    return db.strategyDocument.create({
      data: {
        tenantId, tur, baslik: String(baslik).slice(0, 300),
        govde: govde ? String(govde) : null,
        kaynakUrl, kaynakAlindi: kaynakAlindi ? new Date(kaynakAlindi) : null,
        guven, dogrulama, surum: 1,
      },
    });
  }

  const mevcut = await db.strategyDocument.findFirst({ where: { id: belgeId, tenantId } });
  if (!mevcut) throw new AppError('Strateji belgesi bulunamadı.', 404);

  /* ⚠️⚠️ KİLİT KAPISI. Makine kilitli belgeyi yeniden yazamaz; kullanıcı
     yazabilir (kilidi koyan da o). Kapı burada, çünkü yazan her yol buradan
     geçiyor. */
  if (mevcut.kilitli && yazan === YAZAR.MAKINE) {
    throw new AppError('Bu strateji kaydı kilitli; otomatik değiştirilemez.', 409, {
      code: 'STRATEGY_LOCKED',
    });
  }

  /* Geçmiş sürüm ÖNCE yazılıyor: güncelleme patlarsa geçmiş kaybolmasın diye
     değil, tersi olursa "yeni sürüm var ama eskisi yok" hâli oluşurdu. */
  await db.strategyRevision.create({
    data: {
      tenantId, belgeId: mevcut.id, surum: mevcut.surum,
      baslik: mevcut.baslik, govde: mevcut.govde, degistirenId,
    },
  });

  return db.strategyDocument.update({
    where: { id: mevcut.id },
    data: {
      baslik: String(baslik).slice(0, 300),
      govde: govde ? String(govde) : null,
      kaynakUrl, kaynakAlindi: kaynakAlindi ? new Date(kaynakAlindi) : null,
      guven, dogrulama,
      surum: mevcut.surum + 1,
    },
  });
}

/** Kilidi açar/kapatır. Yalnız kullanıcı çağırır. */
export async function kilitAyarla({ tenantId, belgeId, kilitli, db = prisma } = {}) {
  const { count } = await db.strategyDocument.updateMany({
    where: { id: belgeId, tenantId },
    data: { kilitli: Boolean(kilitli) },
  });
  if (!count) throw new AppError('Strateji belgesi bulunamadı.', 404);
  return db.strategyDocument.findFirst({ where: { id: belgeId, tenantId } });
}

/**
 * İki belge arasında bağ önerir ya da kurar.
 *
 * ⚠️⚠️ MAKİNE `ONAYLI` BAĞ KURAMAZ. Modelin önerisi `ONERILEN` kalır ve ancak
 *    insan onaylar. Aksi hâlde model kendi uydurduğu ilişkiyi bir sonraki
 *    turda "kayıtlı gerçek" diye okurdu; bu, kapalı bir uydurma döngüsüdür.
 */
export async function bagYaz({
  tenantId, kaynakId, hedefId, tur = 'destekler',
  yazan = YAZAR.KULLANICI, kaynakKosumId = null, onaylayanId = null, db = prisma,
} = {}) {
  if (kaynakId === hedefId) throw new AppError('Bir kayıt kendine bağlanamaz.', 400);

  /* Her iki uç da AYNI kiracıya ait olmalı: kapsamsız bir bağ, başka hesabın
     belgesini bu grafiğe çekerdi. */
  const uclar = await db.strategyDocument.findMany({ where: { id: { in: [kaynakId, hedefId] }, tenantId } });
  if (uclar.length !== 2) throw new AppError('Bağlanacak kayıtlar bu hesapta bulunamadı.', 404);

  const durum = yazan === YAZAR.KULLANICI ? 'ONAYLI' : 'ONERILEN';
  return db.strategyLink.create({
    data: {
      tenantId, kaynakId, hedefId, tur, durum, kaynakKosumId,
      onaylayanId: durum === 'ONAYLI' ? onaylayanId : null,
      onaylandiAn: durum === 'ONAYLI' ? new Date() : null,
    },
  });
}

/** Önerilen bağı onaylar ya da reddeder (insan kararı). */
export async function bagKarari({ tenantId, bagId, onay, onaylayanId = null, db = prisma } = {}) {
  const { count } = await db.strategyLink.updateMany({
    where: { id: bagId, tenantId, durum: 'ONERILEN' },
    data: {
      durum: onay ? 'ONAYLI' : 'REDDEDILEN',
      onaylayanId: onay ? onaylayanId : null,
      onaylandiAn: onay ? new Date() : null,
    },
  });
  if (!count) throw new AppError('Öneri karar bekleyen durumda değil.', 409, { code: 'LINK_NOT_PENDING' });
  return db.strategyLink.findFirst({ where: { id: bagId, tenantId } });
}

export default { belgeYaz, kilitAyarla, bagYaz, bagKarari, YAZAR };
