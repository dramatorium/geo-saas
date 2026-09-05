/**
 * SOSYAL GÖNDERİ TASLAKLARI — durum makinesi ve insan kapısı.
 *
 * ⚠️⚠️ BU MODÜL HİÇBİR ŞEY YAYINLAMIYOR. Yayın fonksiyonu YOK, çağıranı YOK ve
 *    bu bilerek: Reddit ve Hacker News'e otomatik gönderim topluluk kurallarını
 *    ihlal ediyor; X ve LinkedIn için ise OAuth uygulaması yok. Görev tanımının
 *    değişmez maddesi: "Çalışmayan bir entegrasyonu aktifmiş gibi gösterme."
 *
 * ⚠️⚠️ `ELLE_YAYINLANDI` DURUMU BİR ÖLÇÜM DEĞİL, KULLANICININ BEYANI. Gönderiyi
 *    biz görmüyoruz; kullanıcı "paylaştım" diyor. Bunu "yayınlandı" diye
 *    doğrulanmış gibi sunmak, bu depoda tekrar tekrar düzeltilen hata sınıfının
 *    aynısı olurdu.
 *
 * ⚠️⚠️ KURAL DENETİMİNDEN GEÇMEYEN TASLAK ONAYLANAMIYOR. Denetim mekanik ve
 *    dar (bkz. `kuralDenetimi.js` sınır notu) ama geçemeyen bir taslağı
 *    onaylatmak, bilinen bir ihlali bilerek geçirmek demek.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { platformAl, PLATFORM_ADLARI, yayinlanabilirMi } from './platformlar.js';
import { kurallariDenetle } from './kuralDenetimi.js';

export const DURUMLAR = Object.freeze({
  TASLAK: 'TASLAK',
  INCELEME_BEKLIYOR: 'INCELEME_BEKLIYOR',
  ONAYLI: 'ONAYLI',
  ELLE_YAYINLANDI: 'ELLE_YAYINLANDI',
  REDDEDILDI: 'REDDEDILDI',
});

/** İzinli geçişler. Geri dönüş bilerek dar. */
const GECISLER = Object.freeze({
  TASLAK: ['INCELEME_BEKLIYOR', 'REDDEDILDI'],
  INCELEME_BEKLIYOR: ['ONAYLI', 'REDDEDILDI', 'TASLAK'],
  ONAYLI: ['ELLE_YAYINLANDI', 'REDDEDILDI'],
  ELLE_YAYINLANDI: [],
  REDDEDILDI: [],
});

const METIN_TAVANI = 80000;

/** Taslak oluşturur ve kural denetiminden geçirir. */
export async function taslakYaz({
  tenantId, platform, metin, baslik = null, hedef = null, aciklama = null,
  kendiAlanAdi = null, db = prisma,
} = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  if (!PLATFORM_ADLARI.includes(platform)) throw new AppError('Bilinmeyen platform.', 400);
  if (typeof metin !== 'string' || !metin.trim()) throw new AppError('Gönderi metni boş olamaz.', 400);
  if (metin.length > METIN_TAVANI) throw new AppError('Gönderi metni çok uzun.', 400);

  const rapor = kurallariDenetle({ platform, metin, aciklama, kendiAlanAdi });
  return db.sosyalGonderi.create({
    data: {
      tenantId, platform, metin, baslik, hedef, aciklama,
      durum: DURUMLAR.TASLAK,
      kuralRaporu: rapor,
      kuralSurumu: rapor.kuralSurumu,
    },
  });
}

/** Kayıtlı taslağı yeniden denetler (kural sürümü değişmiş olabilir). */
export async function yenidenDenetle({ tenantId, gonderiId, kendiAlanAdi = null, db = prisma } = {}) {
  const g = await db.sosyalGonderi.findFirst({ where: { id: gonderiId, tenantId } });
  if (!g) throw new AppError('Gönderi bulunamadı.', 404);
  const rapor = kurallariDenetle({
    platform: g.platform, metin: g.metin, aciklama: g.aciklama, kendiAlanAdi,
  });
  await db.sosyalGonderi.updateMany({
    where: { id: gonderiId, tenantId },
    data: { kuralRaporu: rapor, kuralSurumu: rapor.kuralSurumu },
  });
  return rapor;
}

/**
 * Durum geçişi.
 *
 * ⚠️⚠️ ONAY İKİ KAPIDAN GEÇİYOR: geçiş izinli olmalı VE kural denetimi geçmiş
 *    olmalı. İkincisi olmadan, bilinen bir kural ihlali onaylanabilirdi.
 */
export async function durumDegistir({
  tenantId, gonderiId, yeniDurum, kullaniciId = null, yayinAdresi = null, db = prisma,
} = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const g = await db.sosyalGonderi.findFirst({ where: { id: gonderiId, tenantId } });
  if (!g) throw new AppError('Gönderi bulunamadı.', 404);

  const izinli = GECISLER[g.durum] || [];
  if (!izinli.includes(yeniDurum)) {
    throw new AppError(`Bu geçiş yapılamaz: ${g.durum} -> ${yeniDurum}`, 409, { code: 'SOCIAL_BAD_TRANSITION' });
  }

  if (yeniDurum === DURUMLAR.ONAYLI && g.kuralRaporu?.gecti !== true) {
    throw new AppError(
      'Kural denetiminden geçmeyen bir gönderi onaylanamaz. Önce bulguları giderin.',
      409,
      { code: 'SOCIAL_RULES_FAILED', engeller: g.kuralRaporu?.engeller || [] }
    );
  }

  const veri = { durum: yeniDurum };
  if (yeniDurum === DURUMLAR.ONAYLI) {
    veri.onaylayanId = kullaniciId;
    veri.onaylandiAn = new Date();
  }
  if (yeniDurum === DURUMLAR.ELLE_YAYINLANDI) {
    /* ⚠️⚠️ ADRES ZORUNLU. Adressiz bir "paylaştım" beyanı doğrulanamaz ve
       hiçbir işe yaramaz; sonuç takibi de o adrese dayanıyor. */
    if (!String(yayinAdresi || '').trim()) {
      throw new AppError('Paylaştığınız gönderinin adresini girin.', 400, { code: 'SOCIAL_URL_REQUIRED' });
    }
    veri.yayinAdresi = String(yayinAdresi).slice(0, 500);
    veri.elleYayinAni = new Date();
    veri.beyanEdenId = kullaniciId;
  }

  const { count } = await db.sosyalGonderi.updateMany({
    where: { id: gonderiId, tenantId, durum: g.durum },
    data: veri,
  });
  if (!count) throw new AppError('Gönderinin durumu bu arada değişmiş olabilir.', 409);
  return db.sosyalGonderi.findFirst({ where: { id: gonderiId, tenantId } });
}

/**
 * Panelin göstereceği özet.
 *
 * ⚠️ Her platformun `yayinlanabilir` alanı GERÇEK durumu söylüyor: bugün
 *    hepsinde `false`, çünkü hiçbir bağlantı doğrulanmış değil.
 */
export async function gonderiOzeti({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new AppError('tenantId zorunlu.', 400);
  const gonderiler = await db.sosyalGonderi.findMany({
    where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 100,
  });
  return {
    platformlar: PLATFORM_ADLARI.map((ad) => {
      const p = platformAl(ad);
      return {
        ad, etiket: p.etiket,
        baglanti: p.baglanti,
        yayinlanabilir: yayinlanabilirMi(ad),
        /* ⚠️ "Neden gönderemiyoruz" kullanıcıya söyleniyor; sessiz bir `false`
           kullanıcıya arıza gibi görünürdü. */
        neden: yayinlanabilirMi(ad)
          ? null
          : (p.otomatikYayin ? 'Bu platform henüz bağlanmadı; şimdilik siz paylaşıyorsunuz.' : p.otomatikYayinGerekcesi),
      };
    }),
    gonderiler: gonderiler.map((g) => ({
      id: g.id, platform: g.platform, durum: g.durum, baslik: g.baslik, hedef: g.hedef,
      kuralGecti: g.kuralRaporu?.gecti ?? null,
      engelSayisi: (g.kuralRaporu?.engeller || []).length,
      yayinAdresi: g.yayinAdresi, elleYayinAni: g.elleYayinAni,
      olusturuldu: g.createdAt,
    })),
  };
}

export default { taslakYaz, yenidenDenetle, durumDegistir, gonderiOzeti, DURUMLAR };
