/**
 * VEKTÖREL BİLGİ KATMANI — strateji grafiğine bağ ÖNERİSİ.
 *
 * ⚠️⚠️ İKİNCİ BİR GRAF KURULMADI. `StrategyDocument`/`StrategyLink` grafiği
 *    zaten var ve makine önerisini `ONERILEN` durumda kabul ediyor. Vektörel
 *    katman o grafiğin YERİNE geçmiyor, ona aday üretiyor. Ayrı bir "vektör
 *    grafiği" tablosu, aynı ilişki için iki doğruluk kaynağı demek olurdu.
 *
 * ⚠️⚠️⚠️ KOSİNÜS BENZERLİĞİ ÇELİŞKİ TESPİT EDEMEZ, BU BİR SINIR.
 *    "Fiyatla rekabet ediyoruz" ile "Fiyatla rekabet etmiyoruz" arasındaki
 *    kosinüs ÇOK YÜKSEK: ikisi de aynı konuyu, aynı kelimelerle konuşuyor.
 *    Bu yüzden burada üretilen bağ YALNIZ `destekler` olabilir, yani "bu ikisi
 *    aynı şeyden bahsediyor". `karsi` (çelişki) bağı ÜRETİLMİYOR; üretilseydi,
 *    modelin göremeyeceği bir ayrımı gördüğünü iddia etmiş olurduk ve kullanıcı
 *    bir çelişkiyi bulduğumuzu sanardı.
 *
 * ⚠️ ÖNERİ HER ZAMAN `ONERILEN`: `bagYaz` `YAZAR.MAKINE` ile çağrılıyor, yani
 *    onay kapısı korunuyor. Makine kendi önerisini "kayıtlı gerçek" diye
 *    okuyamaz.
 */

import prisma from '../db/prisma.js';
import { kosinus } from './kosinus.js';
import { bagYaz, YAZAR } from '../strategy/hafiza.js';
import logger from '../logger.js';

/**
 * Öneri eşiği. ⚠️ Aramanın eşiğinden (0.35) belirgin biçimde YÜKSEK: arama
 * "ilgili olabilir" listesi üretiyor, bu ise kullanıcının önüne KARAR olarak
 * çıkacak bir öneri. Yanlış öneri, doğru öneriyi de değersizleştirir.
 */
export const ONERI_ESIGI = 0.72;

/** Tek koşumda açılacak en fazla öneri. Kullanıcıyı kuyruk altında bırakmamak için. */
export const ONERI_TAVANI = 10;

/**
 * Strateji belgeleri arasında anlamsal yakınlığa dayalı bağ önerir.
 *
 * @returns {{aday:number, onerilen:number, atlanan:number, oneriler:Array}}
 */
export async function bagOnerileriUret({ tenantId, esik = ONERI_ESIGI, tavan = ONERI_TAVANI, db = prisma } = {}) {
  if (!tenantId) throw new Error('bagOnerileriUret: tenantId zorunlu');

  const parcalar = await db.knowledgeChunk.findMany({ where: { tenantId, kaynak: 'STRATEJI' } });
  if (parcalar.length < 2) return { aday: 0, onerilen: 0, atlanan: 0, oneriler: [] };

  /* ⚠️ Farklı modelle gömülmüş satır karşılaştırmaya girmiyor: iki ayrı uzayın
     kosinüsü sayı üretir ama o sayı anlamsızdır. */
  const model = parcalar[0].gommeModeli;
  const uygun = parcalar.filter((p) => p.gommeModeli === model);

  const mevcutBaglar = await db.strategyLink.findMany({ where: { tenantId } });
  /* ⚠️⚠️ REDDEDİLEN ÖNERİ YENİDEN AÇILMIYOR. Kullanıcı bir kez "hayır" dediyse,
     her tazelemede aynı öneriyi tekrar önüne koymak kararını yok saymaktır ve
     onay kuyruğunu kullanılamaz hâle getirir. Yön de önemsiz: A-B reddedildiyse
     B-A da açılmıyor. */
  const kapali = new Set();
  for (const b of mevcutBaglar) {
    kapali.add(`${b.kaynakId}|${b.hedefId}`);
    kapali.add(`${b.hedefId}|${b.kaynakId}`);
  }

  const adaylar = [];
  for (let i = 0; i < uygun.length; i += 1) {
    for (let j = i + 1; j < uygun.length; j += 1) {
      const puan = kosinus(uygun[i].gomme, uygun[j].gomme);
      if (puan === null || puan < esik) continue;
      adaylar.push({ a: uygun[i], b: uygun[j], puan });
    }
  }
  adaylar.sort((x, y) => (y.puan - x.puan) || String(x.a.id).localeCompare(String(y.a.id)));

  const oneriler = [];
  let atlanan = 0;
  for (const aday of adaylar) {
    if (oneriler.length >= tavan) break;
    const kaynakId = aday.a.kaynakId;
    const hedefId = aday.b.kaynakId;
    if (kaynakId === hedefId) { atlanan += 1; continue; }
    if (kapali.has(`${kaynakId}|${hedefId}`)) { atlanan += 1; continue; }

    try {
      const bag = await bagYaz({
        tenantId, kaynakId, hedefId, tur: 'destekler', yazan: YAZAR.MAKINE, db,
      });
      kapali.add(`${kaynakId}|${hedefId}`);
      kapali.add(`${hedefId}|${kaynakId}`);
      oneriler.push({ bagId: bag.id, kaynakId, hedefId, benzerlik: Number(aday.puan.toFixed(4)) });
    } catch (err) {
      /* Belge silinmiş ya da yarış: öneri atlanır, koşum düşmez. */
      atlanan += 1;
      logger.warn('[bilgi] bağ önerisi yazılamadı', { tenantId, kaynakId, hedefId, error: err.message });
    }
  }

  return { aday: adaylar.length, onerilen: oneriler.length, atlanan, oneriler };
}

export default { bagOnerileriUret, ONERI_ESIGI, ONERI_TAVANI };
