/**
 * INFLUENCER KAMPANYASI — TAKİP MODU. Gerçek erişim, sözleşme ve ödeme YOK.
 *
 * ⚠️⚠️⚠️ BU MODÜL KİMSEYE ULAŞMIYOR, SÖZLEŞME YAPMIYOR, ÖDEME YAPMIYOR.
 *    Görev tanımı: "Gerçek outreach, sözleşme veya ödeme ayrı açık onay
 *    gerektirir. İlk sürüm draft-only ve kampanya takip modunda çalışabilir."
 *    Bu dosyada ağ çağrısı, e-posta gönderimi ve ödeme yolu YOK; nöbetçi
 *    kilitliyor.
 *
 * ⚠️⚠️ CREATOR VERİTABANI YOK ve UYDURULMUYOR. Takipçi sayısı, etkileşim oranı
 *    ve "sahte takipçi riski" gibi sayılar ancak bir veri sağlayıcısından
 *    gelebilir; sağlayıcı yokken bunları üretmek, uydurma metrikle satın alma
 *    kararı verdirmek olurdu. Creator kayıtları KULLANICININ girdiği bilgi ve
 *    her alan `kaynak: 'KULLANICI_GIRDI'` taşıyor.
 *
 * ⚠️ YASAL YÜKÜMLÜLÜK KAYITTA: reklam/işbirliği açıklaması Türkiye'de zorunlu
 *    ve unutulması müşteriye ceza getirir. Alan boş bırakılamıyor.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const DURUMLAR = Object.freeze({
  TASLAK: 'TASLAK',
  KISA_LISTE: 'KISA_LISTE',
  ONAYLI: 'ONAYLI',
  YURUTULUYOR: 'YURUTULUYOR',
  TAMAMLANDI: 'TAMAMLANDI',
  IPTAL: 'IPTAL',
});

const GECISLER = Object.freeze({
  TASLAK: ['KISA_LISTE', 'IPTAL'],
  KISA_LISTE: ['ONAYLI', 'TASLAK', 'IPTAL'],
  ONAYLI: ['YURUTULUYOR', 'IPTAL'],
  YURUTULUYOR: ['TAMAMLANDI', 'IPTAL'],
  TAMAMLANDI: [],
  IPTAL: [],
});

/** Reklam açıklaması olmadan kampanya yürütülemez. */
export const ACIKLAMA_SECENEKLERI = Object.freeze(['#işbirliği', '#reklam', 'Sponsorlu', 'Ücretli işbirliği']);

/** Kampanya oluşturur (taslak). */
export async function kampanyaAc({
  tenantId, ad, hedef = null, butceMikroUsd = null, platform = null,
  reklamAciklamasi = null, db = prisma,
} = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  if (typeof ad !== 'string' || !ad.trim()) throw new AppError('Kampanya adı gerekli.', 400);
  if (butceMikroUsd !== null && (!Number.isInteger(butceMikroUsd) || butceMikroUsd < 0)) {
    throw new AppError('Bütçe negatif olmayan bir tam sayı olmalı (mikro-USD).', 400);
  }
  return db.influencerKampanyasi.create({
    data: {
      tenantId,
      ad: ad.trim().slice(0, 200),
      hedef: hedef ? String(hedef).slice(0, 1000) : null,
      butceMikroUsd,
      platform: platform ? String(platform).slice(0, 40) : null,
      reklamAciklamasi: reklamAciklamasi ? String(reklamAciklamasi).slice(0, 100) : null,
      durum: DURUMLAR.TASLAK,
    },
  });
}

/**
 * Kampanyaya creator ekler.
 *
 * ⚠️⚠️ HER ALAN KULLANICININ GİRDİSİ. Takipçi sayısı gibi bir sayıyı biz
 *    ölçmedik ve doğrulamadık; kayıt bunu söylüyor.
 */
export async function creatorEkle({
  tenantId, kampanyaId, ad, profilAdresi = null, notlar = null, db = prisma,
} = {}) {
  const k = await db.influencerKampanyasi.findFirst({ where: { id: kampanyaId, tenantId } });
  if (!k) throw new AppError('Kampanya bulunamadı.', 404);
  if (typeof ad !== 'string' || !ad.trim()) throw new AppError('Creator adı gerekli.', 400);
  return db.influencerCreator.create({
    data: {
      kampanyaId,
      tenantId,
      ad: ad.trim().slice(0, 200),
      profilAdresi: profilAdresi ? String(profilAdresi).slice(0, 500) : null,
      notlar: notlar ? String(notlar).slice(0, 2000) : null,
      /* ⚠️ Sabit: bu satırdaki hiçbir bilgi bizim ölçümümüz değil. */
      kaynak: 'KULLANICI_GIRDI',
    },
  });
}

/**
 * Kampanya durumunu değiştirir.
 *
 * ⚠️⚠️ `YURUTULUYOR`A GEÇMEK REKLAM AÇIKLAMASI İSTİYOR. Türkiye'de ücretli
 *    işbirliğinin açıkça belirtilmesi zorunlu; unutulması müşteriye ceza
 *    getirir. Bunu "uyarı" seviyesinde bırakmak, cezayı müşteriye yıkmak olurdu.
 *
 * ⚠️⚠️ BU GEÇİŞ HİÇBİR ŞEY GÖNDERMİYOR. "Yürütülüyor" demek, kullanıcının
 *    kampanyayı kendi kanallarıyla yürüttüğünü KAYDETMEK demek; biz kimseye
 *    ulaşmıyoruz.
 */
export async function durumDegistir({ tenantId, kampanyaId, yeniDurum, db = prisma } = {}) {
  const k = await db.influencerKampanyasi.findFirst({ where: { id: kampanyaId, tenantId } });
  if (!k) throw new AppError('Kampanya bulunamadı.', 404);

  const izinli = GECISLER[k.durum] || [];
  if (!izinli.includes(yeniDurum)) {
    throw new AppError(`Bu geçiş yapılamaz: ${k.durum} -> ${yeniDurum}`, 409, { code: 'CAMPAIGN_BAD_TRANSITION' });
  }
  if (yeniDurum === DURUMLAR.YURUTULUYOR && !String(k.reklamAciklamasi || '').trim()) {
    throw new AppError(
      'Ücretli işbirliğinin nasıl belirtileceğini yazmadan kampanya yürütülemez (yasal zorunluluk).',
      409,
      { code: 'CAMPAIGN_DISCLOSURE_REQUIRED', secenekler: ACIKLAMA_SECENEKLERI }
    );
  }

  const { count } = await db.influencerKampanyasi.updateMany({
    where: { id: kampanyaId, tenantId, durum: k.durum },
    data: { durum: yeniDurum },
  });
  if (!count) throw new AppError('Kampanyanın durumu bu arada değişmiş olabilir.', 409);
  return db.influencerKampanyasi.findFirst({ where: { id: kampanyaId, tenantId } });
}

/** Panel özeti. */
export async function kampanyaOzeti({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const kampanyalar = await db.influencerKampanyasi.findMany({
    where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 100,
  });
  const creatorlar = await db.influencerCreator.findMany({ where: { tenantId }, take: 500 });
  const sayac = new Map();
  for (const c of creatorlar) sayac.set(c.kampanyaId, (sayac.get(c.kampanyaId) || 0) + 1);

  return {
    /* ⚠️ Panelin sessizce "bağlı" sanmaması için sınır burada da yazılı. */
    mod: 'TAKIP',
    not: 'Bu ekran kampanyalarınızı TAKİP eder. Erişim, sözleşme ve ödeme sizin '
      + 'kanallarınızdan yürür; bu ürün kimseye ulaşmaz ve ödeme yapmaz.',
    kampanyalar: kampanyalar.map((k) => ({
      id: k.id, ad: k.ad, durum: k.durum, platform: k.platform,
      butceMikroUsd: k.butceMikroUsd,
      reklamAciklamasi: k.reklamAciklamasi,
      creatorSayisi: sayac.get(k.id) || 0,
      olusturuldu: k.createdAt,
    })),
  };
}

export default { kampanyaAc, creatorEkle, durumDegistir, kampanyaOzeti, DURUMLAR, ACIKLAMA_SECENEKLERI };
