/**
 * Prompt omurgası geri doldurma (aşama A).
 *
 * ⚠️⚠️ NEDEN MIGRATION İÇİNDE DEĞİL. Mevcut her tenantın promptlarını üretmek ve
 *    geçmiş `CitationMetric` satırlarını prompt bazında projekte etmek uzun
 *    sürer. Migration içinde koşsaydı deploy sırasında tablo kilitlenir ve
 *    CI'nın "migrate deploy" adımı üretimi durdururdu. Burada, parça parça ve
 *    idempotent koşuyor.
 *
 * ⚠️ YARIDA KALMASI ÖZELLİĞİ BOZMAZ. Projeksiyon türetilmiş veridir; eksik
 *    kalan kısım yalnız geçmişi kısaltır, ölçümü bozmaz. Bu yüzden iş bir hata
 *    aldığında TÜM turu iptal etmiyor, o tenantı atlayıp devam ediyor.
 *
 * ⚠️ SIRA ÖNEMLİ: önce prompt satırları, sonra projeksiyon. Ters sırada
 *    projeksiyon hiçbir prompt bulamaz ve her koşuyu "eşleşmedi" diye atlar.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { syncTenantPrompts } from '../prompts/promptRegistry.js';
import { metrigiProjekteEt } from '../prompts/promptProjection.js';

/**
 * Tenant başına geriye dönük projekte edilecek metrik sayısı.
 *
 * ⚠️ SAYI BAZLI, YAŞ BAZLI DEĞİL. Yaş eşiği, seyrek tarayan bir tenantın tüm
 *    geçmişini siler ve uplift penceresi kurulamaz hâle gelir. Aynı gerekçe
 *    `services/maintenance/retention.js` → `pruneAnalysisRunsKeepLatest`.
 */
export const GERI_DOLDURMA_METRIK_SAYISI = 40;

/** Tek turda işlenecek tenant sayısı (uzun kilit tutmamak için). */
export const TUR_BASINA_TENANT = 25;

/**
 * Bir tenantı geri doldurur.
 *
 * @returns {{promptlar:object, projeksiyon:{yazilan:number, atlanan:number}}}
 */
export async function tenantiGeriDoldur(tenantId, { db = prisma, metrikSayisi = GERI_DOLDURMA_METRIK_SAYISI } = {}) {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, trackedQueries: true },
  });
  if (!tenant) return { promptlar: null, projeksiyon: { yazilan: 0, atlanan: 0 } };

  /* ⚠️ Köken SYNTHETIC ve ayrıntı "backfill": bu promptların gerçekte
     onboarding/queryGenerator tarafından üretildiğini biliyoruz, ama hangi
     turda üretildiklerini bilmiyoruz. Uydurmak yerine kökeni işaretliyoruz. */
  const promptlar = await syncTenantPrompts(tenantId, tenant.trackedQueries || [], {
    provenance: 'SYNTHETIC',
    sourceDetail: 'backfill',
    db,
  });

  const metrikler = await db.citationMetric.findMany({
    where: { tenantId },
    orderBy: { scannedAt: 'desc' },
    take: metrikSayisi,
    select: { id: true, tenantId: true, scannedAt: true, selfMentions: true },
  });

  let yazilan = 0;
  let atlanan = 0;
  for (const metric of metrikler) {
    /* ⚠️ `completedEngineIds` GEÇMİŞTE KAYITLI DEĞİL, o yüzden `null` geçiyoruz
       ve filtre uygulanmıyor. Eski metriklerde hangi motorun tamamladığı
       bilinmiyor; filtre uygulasaydık geçmişin tamamı sıfırlanırdı. Yeni
       taramalar bu bilgiyi taşıyor, yani ileriye dönük kayıt doğru. */
    const sonuc = await metrigiProjekteEt(metric, { completedEngineIds: null, db });
    yazilan += sonuc.yazilan;
    atlanan += sonuc.atlanan;
  }

  return { promptlar, projeksiyon: { yazilan, atlanan } };
}

/**
 * Prompt satırı hiç olmayan tenantlardan bir tur işler.
 *
 * ⚠️⚠️ FİLTRE SORGUDA, DÖNGÜDE DEĞİL (2026-08-28 düzeltmesi). Yorum "ikinci tur
 *    zaten doldurulmuş tenantı görmez (`_count` filtresi)" diyordu ama `findMany`
 *    FİLTRESİZDİ: her tur AYNI 25 en eski aktif tenant'ı çekiyor ve doldurulmuş
 *    olanları döngü içinde `continue` ile atlıyordu. Sonuç: 26+ tenant'lı bir
 *    kurulumda 26. tenant HİÇBİR turda doldurulmuyor, tur boyunca hiçbir iş
 *    yapılmıyor ve nöbet "tamamlandı" diyordu.
 *    ⚠️ Bugün ÜRETİMDE ÇAĞIRANI YOK, yani ölçülmüş bir müşteri etkisi yok;
 *       cron'a bağlandığı gün sessizce kırılacaktı. Yorumun iddia ettiği
 *       davranış artık gerçekten kuruluyor.
 *    ⚠️ İlişki alanının adı `Tenant.trackedPrompts` (ters yönü
 *       `TrackedPrompt.tenant`), `prisma/schema.prisma`dan doğrulandı. Satır
 *       numarası yazılmadı: bu depoda nöbetçileri/yorumları satır numarasına
 *       bağlamak tekrar eden bir eskime kaynağı.
 * ⚠️ DÖNGÜDEKİ SAYIM SİLİNMEDİ, İKİNCİ KAPI OLARAK DURUYOR: sorgu ile işleme
 *    arasında (aynı tur uzun sürerken bir tarama promptları yazarsa) satır
 *    açılabilir. `syncTenantPrompts` zaten upsert semantiğinde, yani çift işleme
 *    satır ÇOĞALTMIYOR; sayım yalnız gereksiz projeksiyon turunu kesiyor.
 */
export async function promptOmurgasiniGeriDoldur({ db = prisma, turBasina = TUR_BASINA_TENANT } = {}) {
  const adaylar = await db.tenant.findMany({
    where: { isActive: true, trackedPrompts: { none: {} } },
    select: { id: true },
    take: turBasina,
    orderBy: { createdAt: 'asc' },
  });

  let islenen = 0;
  let toplamYazilan = 0;
  for (const { id } of adaylar) {
    try {
      const mevcut = await db.trackedPrompt.count({ where: { tenantId: id } });
      if (mevcut > 0) continue;
      const sonuc = await tenantiGeriDoldur(id, { db });
      islenen += 1;
      toplamYazilan += sonuc.projeksiyon.yazilan;
    } catch (err) {
      /* ⚠️ TÜM TURU İPTAL ETMİYORUZ. Bir tenantın bozuk JSON'u yüzünden diğer
         24 tenant geri doldurulamaz kalmamalı; türetilmiş veride kısmi başarı
         kabul edilebilir bir sonuçtur. */
      logger.warn('[prompt-backfill] tenant atlandı', { tenantId: id, error: err && err.message });
    }
  }

  if (islenen) {
    logger.info('[prompt-backfill] tur tamamlandı', { islenen, toplamYazilan });
  }
  return { islenen, toplamYazilan };
}

export default { tenantiGeriDoldur, promptOmurgasiniGeriDoldur };
