/**
 * AJAN PERFORMANSI — öneri kabulü, koşum sonucu ve maliyet (okuma modeli).
 *
 * ⚠️⚠️ KÜÇÜK ÖRNEKLEMDE ORAN GÖSTERİLMİYOR. İki koşumun biri düştüğünde
 *    "%50 başarısızlık" yazmak, olmayan bir örüntü uydurmaktır ve kullanıcı
 *    çalışan bir otomasyonu kapatır. Eşiğin altında oran `null` dönüyor ve
 *    "yetersiz veri" deniyor.
 *
 * ⚠️⚠️ `DEGRADED` NE BAŞARI NE BAŞARISIZLIK. Ayrı kova. Başarısızlığa katmak
 *    ürünü olduğundan kötü, başarıya katmak olduğundan iyi gösterirdi; ikisi
 *    de yalan. Bu ayrım deponun her yerinde aynı.
 *
 * ⚠️⚠️ ÖLÇÜLEMEYEN MALİYET 0 SAYILMIYOR, AYRI SAYILIYOR. Fiyat tablosu eksikken
 *    koşan işler `maliyetMikroUsd: null` yazıyor; onları toplama katmak
 *    faturayı sistematik olarak düşük gösterirdi.
 *
 * ⚠️⚠️ KORELASYON NEDENSELLİK OLARAK SUNULMUYOR. Bu modül "şu ajan çalıştı, şu
 *    kadar onay aldı" der; "şu ajan görünürlüğü artırdı" DEMEZ. Etki ölçümü
 *    ayrı bir katmanın (`impactService`) işi ve orada baseline var.
 */

import prisma from '../db/prisma.js';
import { ONAY } from '../agents/onay.js';

/** Oran hesaplamak için gereken en az örnek. Altında `null`. */
export const EN_AZ_ORNEK = 5;
/** Bakılan pencere (gün). */
export const PENCERE_GUN = 30;

/** Oranı yalnız yeterli örnekte veriyor. */
export function oran(pay, toplam, enAz = EN_AZ_ORNEK) {
  if (!Number.isFinite(pay) || !Number.isFinite(toplam) || toplam < enAz) return null;
  return Number((pay / toplam).toFixed(3));
}

/**
 * Ajan performansı özeti.
 *
 * @returns {{pencereGun, ajanlar:Array, onayOzeti:object, not:string}}
 */
export async function ajanPerformansi({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  if (!workspaceId) throw new Error('ajanPerformansi: workspaceId zorunlu');
  const baslangic = new Date(simdi - PENCERE_GUN * 24 * 3600 * 1000);

  const [kosumlar, onaylar] = await Promise.all([
    db.agentRun.findMany({ where: { workspaceId, createdAt: { gte: baslangic } } }),
    db.ajanOnayi.findMany({ where: { workspaceId, createdAt: { gte: baslangic } } }),
  ]);

  const harita = new Map();
  const al = (ad) => {
    if (!harita.has(ad)) {
      harita.set(ad, {
        ajanAdi: ad,
        kosum: 0, tamamlanan: 0, eksik: 0, basarisiz: 0,
        maliyetMikroUsd: 0, olculemeyenMaliyet: 0,
        onerilen: 0, onaylanan: 0, reddedilen: 0, suresiDolan: 0,
      });
    }
    return harita.get(ad);
  };

  for (const k of kosumlar) {
    const a = al(k.ajanAdi || 'bilinmiyor');
    a.kosum += 1;
    if (k.durum === 'COMPLETED') a.tamamlanan += 1;
    else if (k.durum === 'DEGRADED') a.eksik += 1;
    else if (k.durum === 'FAILED') a.basarisiz += 1;
    if (Number.isFinite(k.maliyetMikroUsd)) a.maliyetMikroUsd += k.maliyetMikroUsd;
    else a.olculemeyenMaliyet += 1;
  }

  for (const o of onaylar) {
    const a = al(o.ajanAdi || 'bilinmiyor');
    a.onerilen += 1;
    if (o.durum === ONAY.ONAYLANDI) a.onaylanan += 1;
    else if (o.durum === ONAY.REDDEDILDI) a.reddedilen += 1;
    else if (o.durum === ONAY.SURESI_DOLDU) a.suresiDolan += 1;
  }

  const ajanlar = [...harita.values()].map((a) => ({
    ...a,
    /* Karar verilmiş öneriler üzerinden: bekleyen bir öneri "reddedilmiş"
       sayılamaz, henüz kararı yok. */
    kabulOrani: oran(a.onaylanan, a.onaylanan + a.reddedilen + a.suresiDolan),
    basarisizlikOrani: oran(a.basarisiz, a.kosum),
    eksikOrani: oran(a.eksik, a.kosum),
    /* ⚠️ Ortalama maliyet, ölçülebilen koşum sayısına bölünüyor; toplam koşuma
       bölmek ölçülemeyenleri "bedava" saymak olurdu. */
    ortalamaMaliyetMikroUsd: (a.kosum - a.olculemeyenMaliyet) > 0
      ? Math.round(a.maliyetMikroUsd / (a.kosum - a.olculemeyenMaliyet))
      : null,
  })).sort((x, y) => y.kosum - x.kosum);

  const toplamOnay = onaylar.length;
  const kararVerilen = onaylar.filter((o) => o.durum !== ONAY.BEKLIYOR).length;

  return {
    pencereGun: PENCERE_GUN,
    ajanlar,
    onayOzeti: {
      toplam: toplamOnay,
      bekleyen: toplamOnay - kararVerilen,
      kabulOrani: oran(onaylar.filter((o) => o.durum === ONAY.ONAYLANDI).length, kararVerilen),
    },
    /* ⚠️ Sınır AÇIKÇA yazılı: bu sayfa ne yapıldığını sayar, ne işe yaradığını
       DEĞİL. Etki ölçümü ayrı ve baseline gerektiriyor. */
    not: `Son ${PENCERE_GUN} gün. Bu sayılar otomasyonun NE YAPTIĞINI gösterir, `
      + 'ne işe yaradığını değil; görünürlük etkisi ayrı ölçülüyor. '
      + `${EN_AZ_ORNEK} örneğin altında oran gösterilmez.`,
  };
}

export default { ajanPerformansi, oran, EN_AZ_ORNEK, PENCERE_GUN };
