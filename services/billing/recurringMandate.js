/**
 * KENDİ YÜRÜTTÜĞÜMÜZ YİNELENEN ÇEKİMİN YAŞAM DÖNGÜSÜ.
 *
 * ⚠️⚠️ NEDEN VAR. iyzico'nun hazır abonelik ürünü banka kartını reddediyor
 *    ("Bu işlemde banka kartı ile ödeme yapılamaz"), çünkü sonraki çekimleri
 *    3DS'siz yapıyor ve Türkiye'de banka kartı her işlemde 3DS istiyor. Kart
 *    şemalarının tanıdığı çıkış: ilk ödeme müşteri ekranın başındayken 3DS ile
 *    geçer, kart saklanır, sonraki çekimler "yinelenen, tüccar başlattı"
 *    işaretiyle muafiyet alır. Banka kartlı müşteri bugün hiçbir şey satın
 *    alamıyor; bu motor onun yolu.
 *
 * ⚠️⚠️ BU DOSYADA SAĞLAYICI ÇAĞRISI YOK, BİLEREK. Burası yalnız durum makinesi:
 *    kimin ne zaman çekileceği, dönemin nasıl kapılacağı, başarısızlıkta ne
 *    olacağı. Para hareketi ayrı bir katmanda ve ayrı bir bayrağın arkasında.
 *    Karar mantığını çağrı yapan koddan ayırmak, çift çekim kapısını sağlayıcı
 *    olmadan ölçebilmek için şart.
 *
 * ⚠️⚠️ YENİ BİR PLAN KAYNAĞI DEĞİL. Başarılı çekim, tek çekimle AYNI yolu
 *    kullanıyor (`tekCekimSuresiniUzat`): plan + süre + paket yazılıyor,
 *    `planSource` `ONE_TIME` kalıyor. Bunun bilinçli ve değerli bir sonucu var:
 *    çekim motoru bozulup susarsa müşterinin erişimi kendiliğinden sona erer.
 *    Ayrı bir "yinelenen" plan kaynağı açsaydık, çekim durduğu hâlde erişimi
 *    açık kalan müşteriler oluşurdu.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { getAnyPackage } from '../../config/plans.js';
import { TERMINAL_ABONELIK_DURUMLARI } from './planLimits.js';
import { AppError } from '../../middleware/errorHandler.js';

/**
 * Ödeme, ödenmiş dönemin bitişinden KAÇ GÜN ÖNCE denenir.
 *
 * ⚠️ SIFIR DEĞİL, ÇÜNKÜ TEKRAR DENEMEYE YER LAZIM. Bitiş günü çekseydik ve
 *    çekim başarısız olsaydı, müşteri daha ilk tekrar denemeden erişimini
 *    kaybederdi. Erken çekmek müşteriye bir şey kaybettirmiyor:
 *    `tekCekimSuresiniUzat` yeni süreyi MEVCUT BİTİŞİN üstüne ekliyor.
 */
export const ODEME_ONCESI_GUN = 3;

/**
 * Başarısız çekimin tekrar deneme takvimi (gün).
 *
 * ⚠️ SONLU: dizi bitince yetki düşüyor. Sonsuz denemek, kartı kapanmış
 *    müşteriye aylarca çekim denemesi göndermek olurdu; bankalar bunu
 *    kötüye kullanım sayıyor.
 */
export const TEKRAR_TAKVIMI = Object.freeze([1, 3, 5]);

/** Bu sayıya ulaşan üst üste başarısızlıkta yetki SYSTEM tarafından düşer. */
export const AZAMI_BASARISIZLIK = TEKRAR_TAKVIMI.length + 1;

function gunEkle(tarih, gun) {
  return new Date(tarih.getTime() + gun * 24 * 60 * 60 * 1000);
}

/**
 * Ödenmiş bitiş tarihinden sonraki çekim anını türetir.
 *
 * ⚠️ HER SEFERİNDE GERÇEK BİTİŞTEN TÜRETİLİYOR, bir öncekine gün eklenerek
 *    değil. Böylece kayma birikemiyor: bir dönem tekrar denemelerle gecikse
 *    bile sonraki dönem yine ödenmiş sürenin sonuna oturuyor.
 */
export function sonrakiCekimAni(planPaidUntil) {
  if (!(planPaidUntil instanceof Date)) return null;
  return gunEkle(planPaidUntil, -ODEME_ONCESI_GUN);
}

/**
 * Yinelenen çekim yetkisi oluşturur.
 *
 * ⚠️⚠️ İKİ MOTOR AYNI ANDA ÇALIŞAMAZ. Aktif iyzico aboneliği olan workspace'e
 *    yetki açılmıyor: ikisi birden olsaydı hangisinin planı verdiği
 *    belirsizleşir, iptal akışı sessizce delinir ve müşteriden İKİ KEZ para
 *    çekilirdi. Aynı kapının tersi `createOneTimeCheckout`ta duruyor.
 *
 * ⚠️⚠️ TUTAR ONAY ANINDA DONDURULUYOR. Çekim anında katalogdan okusaydık, bir
 *    zam müşterinin onaylamadığı tutarı sessizce çekerdi. Fiyat değişimi yeni
 *    onay ister.
 */
export async function yetkiOlustur(
  { workspaceId, storedCardId, packageId, consentIp = null },
  { db = prisma, simdi = null } = {},
) {
  const an = simdi instanceof Date ? simdi : new Date();
  if (!workspaceId) throw new AppError('Workspace bulunamadı.', 403);

  const paket = getAnyPackage(packageId);
  if (!paket) throw new AppError('Paket katalogda yok.', 400, { packageId });
  /* Yinelenen çekim AYLIK tek çekim paketini tekrarlıyor: tutarı bizde duruyor
     ve sağlayıcıda plan tanımı gerektirmiyor. Abonelik paketi verilirse
     sağlayıcı planına düşerdi ve bu motorun var olma sebebi ortadan kalkardı. */
  if (paket.billingType !== 'ONE_TIME') {
    throw new AppError('Yinelenen çekim yalnız tek çekim paketiyle kurulur.', 400, { packageId });
  }
  if (Number(paket.ayAdedi) !== 1) {
    throw new AppError('Yinelenen çekim yalnız aylık paketle kurulur.', 400, { packageId });
  }

  const abonelik = await db.billingSubscription.findUnique({ where: { workspaceId } });
  if (abonelik && !TERMINAL_ABONELIK_DURUMLARI.includes(String(abonelik.status || '').toUpperCase())) {
    throw new AppError('Bu workspace için aktif bir abonelik var; yinelenen çekim kurulamaz.', 409);
  }

  const mevcut = await db.recurringMandate.findUnique({ where: { workspaceId } });
  if (mevcut && mevcut.status !== 'CANCELED' && mevcut.status !== 'EXPIRED') {
    throw new AppError('Bu workspace için zaten bir yinelenen çekim yetkisi var.', 409);
  }

  const kart = await db.storedCard.findUnique({ where: { id: storedCardId } });
  if (!kart || kart.workspaceId !== workspaceId) {
    throw new AppError('Saklı kart bulunamadı.', 404, { storedCardId });
  }
  if (kart.deletedAt) throw new AppError('Saklı kart silinmiş.', 409, { storedCardId });

  const ws = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, planPaidUntil: true },
  });
  if (!ws) throw new AppError('Workspace bulunamadı.', 404);

  /* Ödenmiş süre yoksa ilk çekim hemen; varsa bitişten `ODEME_ONCESI_GUN` önce. */
  const bitis = ws.planPaidUntil instanceof Date && ws.planPaidUntil.getTime() > an.getTime()
    ? ws.planPaidUntil
    : null;
  const nextChargeAt = bitis ? sonrakiCekimAni(bitis) : an;

  const veri = {
    workspaceId,
    storedCardId,
    packageId: paket.id,
    plan: paket.plan,
    amountTRY: paket.priceTRY,
    status: 'ACTIVE',
    consentAt: an,
    consentIp,
    nextChargeAt,
    failureCount: 0,
    lastFailureAt: null,
    lastFailureCode: null,
    canceledAt: null,
    canceledBy: null,
  };

  const yetki = mevcut
    ? await db.recurringMandate.update({ where: { workspaceId }, data: veri })
    : await db.recurringMandate.create({ data: veri });

  logger.info('[yinelenen] yetki kuruldu', {
    workspaceId, packageId: paket.id, amountTRY: paket.priceTRY, nextChargeAt,
  });
  return yetki;
}

/**
 * Yetkiyi durdurur.
 *
 * ⚠️ ERİŞİMİ ANINDA KESMİYOR. Müşteri ödediği ayı sonuna kadar kullanır;
 *    `planPaidUntil` dolduğunda süre bitirici zaten FREE'ye çekiyor. İptalde
 *    planı hemen düşürseydik, parasını almış olduğumuz günleri geri alırdık.
 *
 * @param {'CUSTOMER'|'OPERATOR'|'SYSTEM'} by
 */
export async function yetkiIptal(workspaceId, { by = 'CUSTOMER' } = {}, { db = prisma, simdi = null } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const yetki = await db.recurringMandate.findUnique({ where: { workspaceId } });
  if (!yetki) throw new AppError('Yinelenen çekim yetkisi bulunamadı.', 404);
  /* İdempotent: ikinci iptal hiçbir şey değiştirmiyor ve hata da vermiyor. */
  if (yetki.status === 'CANCELED') return yetki;

  const guncel = await db.recurringMandate.update({
    where: { workspaceId },
    data: { status: 'CANCELED', canceledAt: an, canceledBy: by },
  });
  logger.info('[yinelenen] yetki iptal edildi', { workspaceId, by });
  return guncel;
}

/**
 * Çekim vakti gelmiş yetkiler.
 *
 * ⚠️ `PAST_DUE` DE DAHİL: tekrar deneme takvimindeki yetkiler de buradan
 *    çıkıyor, ayrı bir sorgu değil. Ayırsaydık tekrar deneme yolu ayrı bir
 *    zamanlayıcıya bağlı kalır ve biri kurulmayı unutulunca sessizce ölürdü.
 */
export async function vaktiGelenYetkiler({ db = prisma, simdi = null, limit = 100 } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  return db.recurringMandate.findMany({
    where: { status: { in: ['ACTIVE', 'PAST_DUE'] }, nextChargeAt: { lte: an } },
    take: limit,
  });
}

/**
 * Dönemi kapar. ÇİFT ÇEKİMİ ENGELLEYEN ANA MEKANİZMA.
 *
 * ⚠️⚠️ SATIR SAĞLAYICI ÇAĞRISINDAN ÖNCE AÇILIYOR. Sıra tersine dönerse (önce
 *    çek, sonra kaydet) çakışan iki koşu müşteriden İKİ KEZ para çeker.
 *    Kapıyı uygulama değil VERİTABANI tutuyor:
 *    `@@unique([mandateId, periodStart])`. İkinci koşu P2002 alıp `null`
 *    dönüyor ve o tur hiçbir şey yapmıyor.
 *
 * ⚠️ ZATEN BAŞARILI dönem için `null` dönüyor: tekrar denenmemeli.
 * ⚠️ BAŞARISIZ dönem için MEVCUT satırı döndürüyor: tekrar deneme aynı satırı
 *    kullanır, yeni dönem açmaz.
 * ⚠️⚠️ `CLAIMED` KALMIŞ dönem için de `null` dönüyor. Bu bilinçli ve önemli:
 *    kapılmış ama sonuçlanmamış bir satır, sağlayıcı çağrısının ortasında
 *    sürecin öldüğü anlamına gelir ve o çekimin gerçekleşip gerçekleşmediğini
 *    BİLMİYORUZ. Körlemesine tekrar denemek çift çekim riski taşır. Sonucu
 *    sağlayıcıya sorup çözmek çekim katmanının işi; burada varsayılan
 *    DOKUNMA. Az çekmek, iki kez çekmekten iyidir.
 *
 * @returns {Promise<{charge:object, yeni:boolean}|null>}
 */
export async function donemKap(yetki, { db = prisma } = {}) {
  const periodStart = yetki.nextChargeAt;

  const mevcut = await db.recurringCharge.findFirst({
    where: { mandateId: yetki.id, periodStart },
  });
  if (mevcut) {
    if (mevcut.status === 'SUCCEEDED') return null;
    if (mevcut.status === 'CLAIMED') return null;
    if (mevcut.status === 'ABANDONED') return null;
    return { charge: mevcut, yeni: false };
  }

  try {
    const charge = await db.recurringCharge.create({
      data: { mandateId: yetki.id, periodStart, status: 'CLAIMED', attemptCount: 0 },
    });
    return { charge, yeni: true };
  } catch (hata) {
    /* Başka bir koşu aynı anda kaptı. Yarışı kaybetmek hata değil; o tur
       hiçbir şey yapmadan çekiliyoruz. */
    if (hata?.code === 'P2002') return null;
    throw hata;
  }
}

export default {
  ODEME_ONCESI_GUN,
  TEKRAR_TAKVIMI,
  AZAMI_BASARISIZLIK,
  sonrakiCekimAni,
  yetkiOlustur,
  yetkiIptal,
  vaktiGelenYetkiler,
  donemKap,
};
