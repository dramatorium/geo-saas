/**
 * KOŞUM ÖNCESİ MALİYET TAHMİNİ.
 *
 * ⚠️⚠️ TAHMİN GEÇMİŞTEN, TABLODAN DEĞİL. Bir ajanın ne kadar tutacağını
 *    manifestteki TAVANDAN okumak yanıltıcı olurdu: tavan kaçak döngüyü kesmek
 *    için konmuş, tipik maliyetin iki büyüklük üstünde. Kullanıcıya tavanı
 *    "tahmin" diye göstermek, her işi olduğundan pahalı gösterip otomasyonu
 *    kullanılmaz yapardı.
 *
 * ⚠️⚠️ GEÇMİŞ YOKSA TAHMİN "0" DEĞİL "BİLİNMİYOR". Bu deponun her yerinde aynı
 *    kural: ölçemediğimiz şeyi sıfır göstermek, olmayan bir güvence verir.
 *    Geçmişi olmayan ajan için yalnız TAVAN bildiriliyor ve bunun bir tavan
 *    olduğu açıkça söyleniyor.
 *
 * ⚠️⚠️ MALİYETİ ÖLÇÜLEMEYEN KOŞUMLAR ÖRNEKLEME GİRMİYOR ama SAYILIYOR. Fiyat
 *    tablosu eksikken koşan bir iş `maliyetMikroUsd: null` yazıyor; onu 0
 *    sayarak ortalamaya katmak, tahmini SİSTEMATİK OLARAK AŞAĞI çekerdi ve
 *    kullanıcı ucuz sandığı bir işi başlatırdı.
 *
 * ⚠️ İKİNCİ MUHASEBE YOK: kaynak `AgentRun.maliyetMikroUsd`, o da `LlmCall`dan
 *    toplanıp yazılmış tek sayı.
 */

import prisma from '../db/prisma.js';
import { manifestAl } from './manifest.js';

export const KAYNAKLAR = Object.freeze({
  GECMIS: 'GECMIS',
  BILINMIYOR: 'BILINMIYOR',
});

/** Tahmin için gereken en az örnek. Altında "bilinmiyor" deniyor. */
export const EN_AZ_ORNEK = 3;
/** Tahminde bakılan en fazla geçmiş koşum (eski fiyatlar bugünü temsil etmez). */
export const ORNEK_TAVANI = 50;

/** Yüzdelik (0-1). Küçük örnekte de kararlı: en yakın alt indeks. */
export function yuzdelik(sirali, oran) {
  if (!sirali.length) return null;
  const i = Math.min(sirali.length - 1, Math.max(0, Math.ceil(oran * sirali.length) - 1));
  return sirali[i];
}

/**
 * Bir ajanın bu çalışma alanındaki tipik maliyetini tahmin eder.
 *
 * @returns {{tahminMikroUsd:number|null, ustSinirMikroUsd:number|null,
 *            kaynak:string, ornekSayisi:number, olculemeyenKosum:number,
 *            tavanMikroUsd:number, not:string|null}}
 */
export async function maliyetTahmini({ ajanAdi, workspaceId = null, db = prisma } = {}) {
  const manifest = manifestAl(ajanAdi);
  const tavan = manifest.enFazlaMaliyetMikroUsd;

  /* ⚠️ KAPSAM: tahmin bu çalışma alanının kendi geçmişinden. Başka hesabın
     koşumları farklı site, farklı içerik uzunluğu ve farklı fiyat demek. */
  const nerede = { ajanAdi, durum: { in: ['COMPLETED', 'DEGRADED'] } };
  if (workspaceId) nerede.workspaceId = workspaceId;

  const kosumlar = await db.agentRun.findMany({
    where: nerede,
    orderBy: { createdAt: 'desc' },
    take: ORNEK_TAVANI,
  });

  const olculen = [];
  let olculemeyen = 0;
  for (const k of kosumlar) {
    if (Number.isFinite(k.maliyetMikroUsd)) olculen.push(k.maliyetMikroUsd);
    else olculemeyen += 1;
  }

  if (olculen.length < EN_AZ_ORNEK) {
    return {
      tahminMikroUsd: null,
      ustSinirMikroUsd: null,
      kaynak: KAYNAKLAR.BILINMIYOR,
      ornekSayisi: olculen.length,
      olculemeyenKosum: olculemeyen,
      tavanMikroUsd: tavan,
      not: olculemeyen
        ? 'Bu işin maliyeti henüz ölçülemedi (fiyat listesi eksik olabilir). Aşağıdaki sayı bir tavan, tahmin değil.'
        : 'Bu iş yeterince çalışmadı; henüz bir tahmin verilemiyor. Aşağıdaki sayı bir tavan.',
    };
  }

  const sirali = [...olculen].sort((a, b) => a - b);
  return {
    /* Ortanca: birkaç pahalı koşum ortalamayı bozar, ortanca bozmaz. */
    tahminMikroUsd: yuzdelik(sirali, 0.5),
    /* p80: "bu kadara kadar çıkabilir". En yüksek değeri vermek tek bir
       aykırı koşumu norm gibi gösterirdi. */
    ustSinirMikroUsd: yuzdelik(sirali, 0.8),
    kaynak: KAYNAKLAR.GECMIS,
    ornekSayisi: olculen.length,
    olculemeyenKosum: olculemeyen,
    tavanMikroUsd: tavan,
    not: olculemeyen
      ? `${olculemeyen} koşumun maliyeti ölçülemediği için tahmine katılmadı; gerçek maliyet daha yüksek olabilir.`
      : null,
  };
}

export default { maliyetTahmini, yuzdelik, KAYNAKLAR, EN_AZ_ORNEK };
