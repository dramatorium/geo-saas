/**
 * VEKTÖREL BİLGİ KATMANI — indeks tazeleme.
 *
 * ⚠️⚠️ İKİNCİ BİR GÖMME MOTORU KURULMADI. Vektörler `geo-semantic-service`ten
 *    geliyor; o servis `paraphrase-multilingual-MiniLM-L12-v2`i ZATEN yüklü
 *    tutuyor ve bugüne kadar kosinüsü hesaplayıp vektörü ATIYORDU. Q'nun işi
 *    yeni bir model çalıştırmak değil, var olan çıktıyı saklamaktı.
 *
 * ⚠️⚠️ DEĞİŞMEYEN METİN YENİDEN GÖMÜLMÜYOR (`metinOzeti` karşılaştırması).
 *    Tazeleme sık çalışan bir iş; her koşuda her parçayı yeniden gömmek CPU ve
 *    gecikme yakar, üstelik sonucu birebir aynı olur.
 *
 * ⚠️⚠️ KISMİ BAŞARI "TAMAM" DİYE RAPOR EDİLMİYOR. Gömme servisi düşerse ya da
 *    bir toplu istek başarısız olursa `durum: 'DEGRADED'` dönüyor ve VAR OLAN
 *    SATIRLAR SİLİNMİYOR. Bu deponun tekrar tekrar düzelttiği hata sınıfı,
 *    eksik ölçümü tam sonuç gibi göstermek.
 */

import prisma from '../db/prisma.js';
import { gommeUret, GOMME_TOPLU_TAVANI } from '../analytics/pythonBridge.js';
import { parcalariCikar, metinOzeti } from './kaynaklar.js';
import logger from '../logger.js';

export const DURUMLAR = Object.freeze({ TAMAM: 'TAMAM', DEGRADED: 'DEGRADED', BOS: 'BOS' });

/** Tek koşumda gömülecek en fazla parça (maliyet tavanı). */
export const KOSUM_TAVANI = 256;

/**
 * Kiracının bilgi indeksini tazeler.
 *
 * @param {{tenantId:string, db?:object, gomFn?:Function}} p
 *   `gomFn` enjekte edilebilir: testler Python servisi olmadan koşuyor ve
 *   üretimde de tek gömme kaynağı korunuyor.
 */
export async function indeksiTazele({ tenantId, db = prisma, gomFn = gommeUret } = {}) {
  if (!tenantId) throw new Error('indeksiTazele: tenantId zorunlu');

  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return { durum: DURUMLAR.BOS, eklenen: 0, guncellenen: 0, silinen: 0, atlanan: 0, parca: 0, not: 'kiracı yok' };

  const [stratejiBelgeleri, icerikTaslaklari, markaProfili] = await Promise.all([
    db.strategyDocument.findMany({ where: { tenantId } }),
    db.contentDraft.findMany({ where: { tenantId } }),
    db.brandProfile.findUnique({ where: { tenantId } }),
  ]);

  const parcalar = parcalariCikar({ tenant, stratejiBelgeleri, icerikTaslaklari, markaProfili });
  const mevcutlar = await db.knowledgeChunk.findMany({ where: { tenantId } });
  const mevcutHarita = new Map(mevcutlar.map((c) => [`${c.kaynak}:${c.kaynakId}`, c]));

  /* ⚠️ KAYNAĞI KAYBOLAN SATIR SİLİNİYOR. Silinen bir strateji belgesinin
     vektörü indekste kalırsa, arama artık var olmayan bir bilgiyi döndürür ve
     bu, "yanlış bilgiyle karar" için doğrudan bir yol. */
  const canliAnahtarlar = new Set(parcalar.map((p) => `${p.kaynak}:${p.kaynakId}`));
  const olecekler = mevcutlar.filter((c) => !canliAnahtarlar.has(`${c.kaynak}:${c.kaynakId}`));

  const gerekenler = [];
  let atlanan = 0;
  for (const p of parcalar) {
    const ozet = metinOzeti(p.metin);
    const mevcut = mevcutHarita.get(`${p.kaynak}:${p.kaynakId}`);
    if (mevcut && mevcut.metinOzeti === ozet) { atlanan += 1; continue; }
    gerekenler.push({ ...p, ozet, mevcutId: mevcut?.id || null });
  }

  /* ⚠️ TAVAN AŞILIRSA KOŞUM DEGRADED. Sessizce ilk N'i gömmek, indeksin
     eksik olduğunu gizlerdi; çağıran tekrar çağırarak ilerleyebilir. */
  const asildi = gerekenler.length > KOSUM_TAVANI;
  const islenecek = asildi ? gerekenler.slice(0, KOSUM_TAVANI) : gerekenler;

  let eklenen = 0;
  let guncellenen = 0;
  let degrade = asildi;
  let hata = asildi ? `bu koşumda en fazla ${KOSUM_TAVANI} parça gömülüyor` : null;

  for (let i = 0; i < islenecek.length; i += GOMME_TOPLU_TAVANI) {
    const dilim = islenecek.slice(i, i + GOMME_TOPLU_TAVANI);
    const sonuc = await gomFn(dilim.map((d) => d.metin), { temizleHtml: false });

    if (!sonuc || sonuc.degrade || !Array.isArray(sonuc.vektorler)) {
      degrade = true;
      hata = hata || sonuc?.hata || 'gömme servisi yanıt vermedi';
      logger.warn('[bilgi] gömme dilimi başarısız', { tenantId, dilim: dilim.length, hata });
      break;
    }
    if (sonuc.vektorler.length !== dilim.length) {
      /* ⚠️ Hizasız yanıt SESSİZCE eşleştirilmiyor: yanlış metne yanlış vektör
         yazmak, aramayı gürültü üreten ama hata vermeyen bir şeye çevirirdi. */
      degrade = true;
      hata = 'gömme yanıtı istekle aynı sayıda vektör taşımıyor';
      logger.error('[bilgi] gömme hizası bozuk', { tenantId, istenen: dilim.length, gelen: sonuc.vektorler.length });
      break;
    }

    for (let j = 0; j < dilim.length; j += 1) {
      const d = dilim[j];
      const veri = {
        baslik: d.baslik,
        metin: d.metin,
        metinOzeti: d.ozet,
        gomme: sonuc.vektorler[j],
        gommeModeli: sonuc.model || 'bilinmiyor',
        gommeBoyutu: sonuc.boyut || sonuc.vektorler[j].length,
      };
      if (d.mevcutId) {
        await db.knowledgeChunk.updateMany({ where: { id: d.mevcutId, tenantId }, data: veri });
        guncellenen += 1;
      } else {
        await db.knowledgeChunk.create({
          data: { tenantId, kaynak: d.kaynak, kaynakId: d.kaynakId, ...veri },
        });
        eklenen += 1;
      }
    }
  }

  /* ⚠️⚠️ DEGRADE KOŞUMDA SİLME YAPILMIYOR. Gömme servisi kapalıyken kaynakları
     silmek, geçici bir arıza yüzünden kalıcı veri kaybı olurdu. */
  let silinen = 0;
  if (!degrade && olecekler.length) {
    const sonuc = await db.knowledgeChunk.deleteMany({
      where: { tenantId, id: { in: olecekler.map((c) => c.id) } },
    });
    silinen = sonuc?.count ?? olecekler.length;
  }

  return {
    durum: degrade ? DURUMLAR.DEGRADED : (parcalar.length ? DURUMLAR.TAMAM : DURUMLAR.BOS),
    parca: parcalar.length,
    eklenen,
    guncellenen,
    silinen,
    atlanan,
    bekleyen: Math.max(0, gerekenler.length - eklenen - guncellenen),
    hata,
  };
}

export default { indeksiTazele, DURUMLAR, KOSUM_TAVANI };
