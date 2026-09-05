/**
 * AJAN CÜZDANI: otonom harcamanın tavanı ve durdurma anahtarı.
 *
 * ⚠️⚠️ İKİNCİ MUHASEBE DEFTERİ AÇILMADI. Harcama `LlmCall`da duruyor ve toplama
 *    `komutaOzeti.harcamaOzeti` ile ZATEN yapılıyor; burası onu okuyor, kendi
 *    kopyasını tutmuyor. Ajan başına ayrı bir maliyet tablosu, aynı parayı iki
 *    yerde saymak ve iki sayının er ya da geç ayrışması demek olurdu.
 *
 * ⚠️⚠️ BU BİR ÖDEME SİSTEMİ DEĞİL. Gerçek para hareketi, kart, dış ödeme kanalı
 *    YOK. Sınırladığı şey BİZİM sağlayıcıya ödediğimiz LLM maliyeti. Ürünün
 *    hiçbir yerinde makineler arası ödeme varmış gibi sunulamaz.
 *
 * ⚠️⚠️ KAPI ÖNCEDEN, TAVAN SONRADAN. Tek bir çağrının maliyeti ancak yanıt
 *    döndükten sonra biliniyor, yani "bu koşum tavanı aşacak mı" sorusu
 *    ÖNCEDEN cevaplanamaz. Bu kapının cevapladığı soru farklı ve gerçek:
 *    "bu çalışma alanı zaten tavanı doldurmuş mu". Kaçak döngüyü (retry
 *    fırtınası, adım tekrarı) ikinci koşumda durduruyor, ilkini değil.
 *    ⚠️ Bunu "harcama garantisi" diye yazmak abartı olurdu.
 */

import prisma from '../db/prisma.js';
import { harcamaOzeti } from './komutaOzeti.js';
import { AppError } from '../../middleware/errorHandler.js';
import env from '../../config/env.js';

export const BILINMEYEN_MALIYET = Object.freeze({ UYAR: 'UYAR', DURDUR: 'DURDUR' });

export const RET_SEBEPLERI = Object.freeze({
  GENEL_DURDURMA: 'GENEL_DURDURMA',
  CUZDAN_DURDURULDU: 'CUZDAN_DURDURULDU',
  GUNLUK_TAVAN: 'GUNLUK_TAVAN',
  AYLIK_TAVAN: 'AYLIK_TAVAN',
  OLCULEMEYEN_MALIYET: 'OLCULEMEYEN_MALIYET',
});

function gunBasi(simdi) {
  const d = new Date(simdi);
  d.setHours(0, 0, 0, 0);
  return d;
}

function ayBasi(simdi) {
  const d = new Date(simdi);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d;
}

/** Çalışma alanının cüzdanını getirir (yoksa `null`; tavansız sayılır). */
export async function cuzdanAl(workspaceId, { db = prisma } = {}) {
  if (!workspaceId) throw new AppError('workspaceId zorunlu.', 400);
  return db.agentWallet.findUnique({ where: { workspaceId } });
}

/**
 * Cüzdan ayarlarını yazar (insan kararı).
 *
 * ⚠️ Durdurma anahtarını AÇMAK ve KAPATMAK ayrı damgalanıyor: kim, ne zaman,
 *    hangi gerekçeyle durdurdu sorusu bir olay sonrası ilk sorulacak şey.
 */
export async function cuzdanAyarla({
  workspaceId, gunlukTavanMikroUsd, aylikTavanMikroUsd,
  durduruldu, durdurmaGerekcesi = null, durduranId = null,
  bilinmeyenMaliyet, db = prisma,
} = {}) {
  if (!workspaceId) throw new AppError('workspaceId zorunlu.', 400);

  const veri = {};
  for (const [alan, deger] of [['gunlukTavanMikroUsd', gunlukTavanMikroUsd], ['aylikTavanMikroUsd', aylikTavanMikroUsd]]) {
    if (deger === undefined) continue;
    if (deger === null) { veri[alan] = null; continue; }
    /* ⚠️ NEGATİF VE KESİRLİ TAVAN REDDEDİLİYOR: `-1` sessizce "her koşum
       engellensin"e, `0.5` ise yuvarlanarak 0'a dönüşür ve ikisi de kullanıcının
       kastetmediği bir davranış üretirdi. */
    if (!Number.isInteger(deger) || deger < 0) {
      throw new AppError(`${alan} negatif olmayan bir tam sayı olmalı (mikro-USD).`, 400);
    }
    veri[alan] = deger;
  }

  if (bilinmeyenMaliyet !== undefined) {
    if (!Object.values(BILINMEYEN_MALIYET).includes(bilinmeyenMaliyet)) {
      throw new AppError("bilinmeyenMaliyet 'UYAR' ya da 'DURDUR' olmalı.", 400);
    }
    veri.bilinmeyenMaliyet = bilinmeyenMaliyet;
  }

  if (durduruldu !== undefined) {
    if (typeof durduruldu !== 'boolean') {
      throw new AppError('durduruldu true ya da false olmalı.', 400);
    }
    veri.durduruldu = durduruldu;
    veri.durdurmaGerekcesi = durduruldu ? (durdurmaGerekcesi || null) : null;
    veri.durduranId = durduruldu ? durduranId : null;
    veri.durdurmaAni = durduruldu ? new Date() : null;
  }

  const mevcut = await db.agentWallet.findUnique({ where: { workspaceId } });
  if (mevcut) {
    await db.agentWallet.updateMany({ where: { id: mevcut.id, workspaceId }, data: veri });
    return db.agentWallet.findUnique({ where: { workspaceId } });
  }
  return db.agentWallet.create({ data: { workspaceId, ...veri } });
}

/**
 * Koşum ÖNCESİ bütçe kapısı.
 *
 * @returns {{gecti:boolean, sebep:string|null, kesin:boolean, gunluk:object, aylik:object, cuzdan:object|null}}
 *   `kesin: false` = harcama toplamı EKSİK ölçülmüş (fiyatı bilinmeyen çağrı
 *   var). "Tavanı aşmadı" ile "tavanı ölçemedik" aynı şey değil; çağıran
 *   ikisini ayırt edebilsin diye ayrı alan.
 */
export async function butceKapisi({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  /* ⚠️⚠️ GENEL DURDURMA HER ŞEYDEN ÖNCE ve cüzdan okunmadan bakılıyor:
     veritabanı erişilemezken bile durdurabilmek gerekiyor. */
  if (String(env.AJANLAR_DURDURULDU || '').toLowerCase() === 'true') {
    return {
      gecti: false, sebep: RET_SEBEPLERI.GENEL_DURDURMA, kesin: true,
      gunluk: null, aylik: null, cuzdan: null,
    };
  }

  if (!workspaceId) {
    /* Çalışma alanı bilinmiyorsa tavan uygulanamaz. Sessizce geçirmek yerine
       bunu açıkça söylüyoruz: `kesin: false`. */
    return { gecti: true, sebep: null, kesin: false, gunluk: null, aylik: null, cuzdan: null };
  }

  const cuzdan = await cuzdanAl(workspaceId, { db });
  if (cuzdan?.durduruldu) {
    return {
      gecti: false, sebep: RET_SEBEPLERI.CUZDAN_DURDURULDU, kesin: true,
      gunluk: null, aylik: null, cuzdan,
    };
  }

  const [gunluk, aylik] = await Promise.all([
    harcamaOzeti({ workspaceId, baslangic: gunBasi(simdi), db }),
    harcamaOzeti({ workspaceId, baslangic: ayBasi(simdi), db }),
  ]);

  const eksik = gunluk.olculemeyenCagri + aylik.olculemeyenCagri;
  const kesin = eksik === 0;

  if (!kesin && cuzdan?.bilinmeyenMaliyet === BILINMEYEN_MALIYET.DURDUR) {
    return { gecti: false, sebep: RET_SEBEPLERI.OLCULEMEYEN_MALIYET, kesin, gunluk, aylik, cuzdan };
  }

  /* ⚠️ `>=` DEĞİL `>`: tavana TAM oturan harcama henüz aşım değil. `>=` olsaydı
     tavanı 0 yapan bir kullanıcı ile tavanı hiç koymayan kullanıcı arasındaki
     fark kaybolurdu. Tavan 0 = "hiç harcama yok" ve ilk çağrıdan sonra kapanır. */
  if (Number.isInteger(cuzdan?.gunlukTavanMikroUsd) && gunluk.mikroUsd > cuzdan.gunlukTavanMikroUsd) {
    return { gecti: false, sebep: RET_SEBEPLERI.GUNLUK_TAVAN, kesin, gunluk, aylik, cuzdan };
  }
  if (Number.isInteger(cuzdan?.aylikTavanMikroUsd) && aylik.mikroUsd > cuzdan.aylikTavanMikroUsd) {
    return { gecti: false, sebep: RET_SEBEPLERI.AYLIK_TAVAN, kesin, gunluk, aylik, cuzdan };
  }

  return { gecti: true, sebep: null, kesin, gunluk, aylik, cuzdan };
}

/** Panel için okunur özet. Tavan yoksa `null` dönüyor, 0 DEĞİL. */
export async function cuzdanOzeti({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  const kapi = await butceKapisi({ workspaceId, simdi, db });
  const kalan = (tavan, harcanan) =>
    (Number.isInteger(tavan) ? Math.max(0, tavan - harcanan) : null);

  return {
    durduruldu: Boolean(kapi.cuzdan?.durduruldu) || kapi.sebep === RET_SEBEPLERI.GENEL_DURDURMA,
    genelDurdurma: kapi.sebep === RET_SEBEPLERI.GENEL_DURDURMA,
    gerekce: kapi.cuzdan?.durdurmaGerekcesi || null,
    bilinmeyenMaliyet: kapi.cuzdan?.bilinmeyenMaliyet || BILINMEYEN_MALIYET.UYAR,
    /* ⚠️ EKSİK ÖLÇÜM PANELE DE ÇIKIYOR: rakamın altında "bu sayı eksik" notu
       olmadan gösterilen bir bütçe, olmayan bir güvence verir. */
    olcumKesin: kapi.kesin,
    gunluk: kapi.gunluk && {
      tavan: kapi.cuzdan?.gunlukTavanMikroUsd ?? null,
      harcanan: kapi.gunluk.mikroUsd,
      kalan: kalan(kapi.cuzdan?.gunlukTavanMikroUsd, kapi.gunluk.mikroUsd),
      olculemeyenCagri: kapi.gunluk.olculemeyenCagri,
    },
    aylik: kapi.aylik && {
      tavan: kapi.cuzdan?.aylikTavanMikroUsd ?? null,
      harcanan: kapi.aylik.mikroUsd,
      kalan: kalan(kapi.cuzdan?.aylikTavanMikroUsd, kapi.aylik.mikroUsd),
      olculemeyenCagri: kapi.aylik.olculemeyenCagri,
    },
  };
}

export default { cuzdanAl, cuzdanAyarla, butceKapisi, cuzdanOzeti, RET_SEBEPLERI, BILINMEYEN_MALIYET };
