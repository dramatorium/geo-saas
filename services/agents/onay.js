/**
 * AJAN ONAYI: dış dünyaya çıkan koşumun insan yetkisi.
 *
 * ⚠️⚠️ KAPI KOŞUMUN İÇİNDE, ÇAĞIRANDA DEĞİL. Onay kontrolünü çağırana bırakmak
 *    ("ajanı çağırmadan önce onayı sen kontrol et") bu depoda tekrar eden bir
 *    hata sınıfı: kapı üretenin İÇİNDE olmazsa yeni bir çağıran onu atlar ve
 *    kimse fark etmez. `services/scheduler/otonomAdimlar.js` başındaki not tam
 *    olarak bu dersi anlatıyor. Bu yüzden `ajaniKosur` onayı KENDİ soruyor.
 *
 * ⚠️⚠️ ÜÇ ŞART BİRLİKTE ARANIR, biri bile yetmez:
 *      1. `durum === ONAYLANDI`          (karar verilmiş)
 *      2. `kullanildiAn === null`        (TEK KULLANIMLIK; yoksa bir onay
 *                                         sınırsız koşum yetkilendirir)
 *      3. `sonKullanma > now`            (SÜRESİ DOLMAMIŞ; süresiz onay,
 *                                         ayakta duran bir izindir)
 *    Ayrıca ajan adı ve kiracı EŞLEŞMELİ: bir kiracı için verilen onay başka
 *    kiracıda, bir ajan için verilen onay başka ajanda kullanılamaz.
 *
 * ⚠️⚠️ TÜKETİM YARIŞA KAPALI. İki koşum aynı onayı aynı anda kullanmaya
 *    çalışırsa ikisi de "geçerli" görür ve ikisi de yayınlar. Tüketim bu yüzden
 *    KOŞULLU bir `updateMany` ile yapılıyor (`kullanildiAn: null` şartı
 *    where'de); yalnız bir tanesi `count: 1` alır, öteki kapıdan döner.
 *    ⚠️ `findFirst` + `update` YAZMAK BU YARIŞI AÇAR; iki adım arasında
 *       başkası tüketebilir. Tek adımlı koşullu yazım şart.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

/** Onay durumları (şemadaki `OnayDurumu` ile birebir). */
export const ONAY = Object.freeze({
  BEKLIYOR: 'BEKLIYOR',
  ONAYLANDI: 'ONAYLANDI',
  REDDEDILDI: 'REDDEDILDI',
  SURESI_DOLDU: 'SURESI_DOLDU',
});

/** Varsayılan geçerlilik penceresi: 7 gün. */
export const VARSAYILAN_GECERLILIK_MS = 7 * 24 * 60 * 60 * 1000;

/** Reddin makine-okur sebepleri (kapı bunları döndürür). */
export const RET_SEBEPLERI = Object.freeze({
  YOK: 'onay_yok',
  KARAR_BEKLIYOR: 'onay_bekliyor',
  REDDEDILDI: 'onay_reddedildi',
  SURESI_DOLDU: 'onay_suresi_doldu',
  KULLANILMIS: 'onay_kullanilmis',
  ESLESMIYOR: 'onay_eslesmiyor',
  ERKEN: 'planlanan_an_gelmedi',
});

/**
 * Onay talebi açar (görev tanımındaki PROPOSED).
 *
 * ⚠️ `tahminiMaliyetMikroUsd` adı gereği TAHMİN. Gerçek harcama koşum bitince
 *    `AgentRun`da; ikisini aynı alana yazmak "tahmin ettik = harcadık" yalanı
 *    üretirdi.
 */
export async function onayTalebiAc({
  ajanAdi,
  ajanSurumu,
  tenantId = null,
  workspaceId = null,
  ozet,
  gerekce = null,
  onerilenDegisiklik = null,
  riskNotu = null,
  tahminiMaliyetMikroUsd = null,
  planlananAn = null,
  gecerlilikMs = VARSAYILAN_GECERLILIK_MS,
  simdi = Date.now(),
  db = prisma,
} = {}) {
  if (!ajanAdi || !Number.isInteger(ajanSurumu)) {
    throw new AppError('Onay talebi için ajan adı ve sürümü gerekli.', 400);
  }
  if (!ozet || !String(ozet).trim()) {
    /* ⚠️ ÖZETSİZ ONAY OLMAZ: insan neyi onayladığını okuyamıyorsa o onay
       bilgilendirilmiş bir karar değil, yalnız bir tıklama. */
    throw new AppError('Onay talebi özetsiz açılamaz (kullanıcı neyi onayladığını görmeli).', 400);
  }
  return db.ajanOnayi.create({
    data: {
      ajanAdi,
      ajanSurumu,
      tenantId,
      workspaceId,
      durum: ONAY.BEKLIYOR,
      ozet: String(ozet).slice(0, 500),
      gerekce: gerekce ? String(gerekce).slice(0, 4000) : null,
      onerilenDegisiklik: onerilenDegisiklik ?? undefined,
      riskNotu: riskNotu ? String(riskNotu).slice(0, 2000) : null,
      tahminiMaliyetMikroUsd: Number.isInteger(tahminiMaliyetMikroUsd) ? tahminiMaliyetMikroUsd : null,
      planlananAn: planlananAn ? new Date(planlananAn) : null,
      sonKullanma: new Date(simdi + gecerlilikMs),
    },
  });
}

/**
 * Karar yazımının SAHİPLİK kapsamı.
 *
 * ⚠️⚠️ BU FONKSİYON BİR IDOR DÜZELTMESİ (09-04, kiracı izolasyon nöbetçisinin
 *    bulgusu). İlk yazımda `onayla`/`reddet` YALNIZ `id` ile yazıyordu ve
 *    `onayId` çağırandan (yarın bir HTTP rotasından) geliyor. Nöbetçinin kendi
 *    başlığında yazan cümle tam da buydu: "Tek satıra kilitlemek SAHİPLİK
 *    doğrulaması değildir; kiracı-kapsamlı bir modelde 'hangi satır' sorusunun
 *    cevabı `tenantId`dir, `id` değil." Kapsamsız hâliyle A kiracısının
 *    kullanıcısı B kiracısının onayını ONAYLAYABİLİRDİ.
 *
 * ⚠️ KAPSAMSIZ ÇAĞRI FIRLATIYOR, sessizce global yazmıyor. İsteğe bağlı bir
 *    kapsam parametresi, unutulduğu anda deliği geri getirirdi.
 */
function kapsamZorunlu({ workspaceId = null, tenantId = null } = {}) {
  if (!workspaceId && !tenantId) {
    throw new AppError('Onay kararı kapsamsız yazılamaz (workspaceId ya da tenantId gerekli).', 400, {
      code: 'APPROVAL_SCOPE_REQUIRED',
    });
  }
  const kapsam = {};
  if (workspaceId) kapsam.workspaceId = workspaceId;
  if (tenantId) kapsam.tenantId = tenantId;
  return kapsam;
}

/** İnsan kararı: onayla. Kapsam ZORUNLU (bkz. `kapsamZorunlu`). */
export async function onayla(onayId, {
  karariVerenId, workspaceId = null, tenantId = null, simdi = Date.now(), db = prisma,
} = {}) {
  const kapsam = kapsamZorunlu({ workspaceId, tenantId });
  const { count } = await db.ajanOnayi.updateMany({
    where: { id: onayId, durum: ONAY.BEKLIYOR, ...kapsam },
    data: { durum: ONAY.ONAYLANDI, karariVerenId: karariVerenId || null, kararAni: new Date(simdi) },
  });
  if (!count) throw new AppError('Onay talebi karar bekleyen durumda değil.', 409, { code: 'APPROVAL_NOT_PENDING' });
  /* ⚠️ KAPSAM AÇIKÇA YAZILIYOR, `...kapsam` YAYILIMIYLA DEĞİL. Yayılım
     çalışırdı ama `test/kiraci-izolasyon-invariant.test.js` çağrının METNİNE
     bakıyor ve yayılmış bir kapsamı GÖREMİYOR; nöbetçiyi kör bırakıp istisna
     yazmaktansa kapsamı okunur yapmak daha iyi. Prisma `undefined` alanı
     yok sayıyor, yani davranış birebir aynı. */
  return db.ajanOnayi.findFirst({
    where: { id: onayId, workspaceId: kapsam.workspaceId ?? undefined, tenantId: kapsam.tenantId ?? undefined },
  });
}

/** İnsan kararı: reddet. Kapsam ZORUNLU. */
export async function reddet(onayId, {
  karariVerenId, gerekce = null, workspaceId = null, tenantId = null, simdi = Date.now(), db = prisma,
} = {}) {
  const kapsam = kapsamZorunlu({ workspaceId, tenantId });
  const { count } = await db.ajanOnayi.updateMany({
    where: { id: onayId, durum: ONAY.BEKLIYOR, ...kapsam },
    data: {
      durum: ONAY.REDDEDILDI,
      karariVerenId: karariVerenId || null,
      kararAni: new Date(simdi),
      redGerekcesi: gerekce ? String(gerekce).slice(0, 2000) : null,
    },
  });
  if (!count) throw new AppError('Onay talebi karar bekleyen durumda değil.', 409, { code: 'APPROVAL_NOT_PENDING' });
  /* ⚠️ KAPSAM AÇIKÇA YAZILIYOR, `...kapsam` YAYILIMIYLA DEĞİL. Yayılım
     çalışırdı ama `test/kiraci-izolasyon-invariant.test.js` çağrının METNİNE
     bakıyor ve yayılmış bir kapsamı GÖREMİYOR; nöbetçiyi kör bırakıp istisna
     yazmaktansa kapsamı okunur yapmak daha iyi. Prisma `undefined` alanı
     yok sayıyor, yani davranış birebir aynı. */
  return db.ajanOnayi.findFirst({
    where: { id: onayId, workspaceId: kapsam.workspaceId ?? undefined, tenantId: kapsam.tenantId ?? undefined },
  });
}

/**
 * Onayı TÜKETİR. Geçerliyse `{ tamam: true }`, değilse makine-okur sebep.
 *
 * ⚠️ TEK ADIMLI KOŞULLU YAZIM (bkz. dosya başı): `updateMany` where'i üç şartı
 *    da taşıyor, böylece iki eşzamanlı koşumdan yalnız biri tüketebiliyor.
 *    Sebebi ayrıştırmak için (neden geçmedi) kayıt AYRICA okunuyor, ama karar
 *    o okumaya DAYANMIYOR.
 */
export async function onayiTuket({
  onayId,
  ajanAdi,
  tenantId = null,
  kosumId = null,
  simdi = Date.now(),
  db = prisma,
} = {}) {
  if (!onayId) return { tamam: false, sebep: RET_SEBEPLERI.YOK };

  const an = new Date(simdi);
  const { count } = await db.ajanOnayi.updateMany({
    where: {
      id: onayId,
      ajanAdi,
      tenantId,
      durum: ONAY.ONAYLANDI,
      kullanildiAn: null,
      sonKullanma: { gt: an },
    },
    data: { kullanildiAn: an, kosumId },
  });
  if (count === 1) return { tamam: true };

  // Geçmediyse NEDEN geçmedi: kullanıcıya ve loga anlamlı sebep dönsün.
  const kayit = await db.ajanOnayi.findUnique({ where: { id: onayId } });
  if (!kayit) return { tamam: false, sebep: RET_SEBEPLERI.YOK };
  if (kayit.ajanAdi !== ajanAdi || (kayit.tenantId ?? null) !== (tenantId ?? null)) {
    return { tamam: false, sebep: RET_SEBEPLERI.ESLESMIYOR };
  }
  if (kayit.durum === ONAY.BEKLIYOR) return { tamam: false, sebep: RET_SEBEPLERI.KARAR_BEKLIYOR };
  if (kayit.durum === ONAY.REDDEDILDI) return { tamam: false, sebep: RET_SEBEPLERI.REDDEDILDI };
  if (kayit.kullanildiAn) return { tamam: false, sebep: RET_SEBEPLERI.KULLANILMIS };
  if (new Date(kayit.sonKullanma) <= an) return { tamam: false, sebep: RET_SEBEPLERI.SURESI_DOLDU };
  return { tamam: false, sebep: RET_SEBEPLERI.ESLESMIYOR };
}

/**
 * Planlanan an gelmiş mi (görev tanımındaki SCHEDULED).
 *
 * ⚠️ TÜKETİMDEN AYRI SORULUYOR: zamanı gelmemiş bir onayı TÜKETMEK onu yakardı
 *    (tek kullanımlık), yani zamanlanmış iş bir daha hiç koşamazdı.
 */
export function planlananAnGeldi(onay, simdi = Date.now()) {
  if (!onay?.planlananAn) return true;
  return new Date(onay.planlananAn).getTime() <= simdi;
}

/** Süresi dolmuş bekleyen talepleri kapatır (nöbet çağırır). */
export async function suresiDolanlariKapat({ simdi = Date.now(), db = prisma } = {}) {
  const { count } = await db.ajanOnayi.updateMany({
    where: { durum: ONAY.BEKLIYOR, sonKullanma: { lte: new Date(simdi) } },
    data: { durum: ONAY.SURESI_DOLDU },
  });
  return count;
}

export default {
  ONAY, RET_SEBEPLERI, VARSAYILAN_GECERLILIK_MS,
  onayTalebiAc, onayla, reddet, onayiTuket, planlananAnGeldi, suresiDolanlariKapat,
};
