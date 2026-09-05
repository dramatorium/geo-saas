/**
 * MÜŞTERİ YOLCULUĞU — deterministik çıkarım, LLM YOK.
 *
 * ⚠️⚠️ NEDEN MODELE SORULMUYOR. "Müşteriniz önce şunu, sonra şunu yapar" bir
 *    modelin üretebileceği en inandırıcı ve en denetlenemez cümledir. Oysa
 *    elimizde GERÇEK veri var: markanın izlediği sorgular ve o sorguların huni
 *    aşaması (`services/citation/queryFunnel.js`). Aşamalar oradan çıkıyor.
 *
 * ⚠️⚠️ BOŞ AŞAMA "YOLCULUK KOPUK" DEMEK DEĞİL, "BU AŞAMAYI İZLEMİYORSUNUZ"
 *    DEMEK. İkisini karıştırmak, kullanıcıya var olmayan bir sorun gösterirdi:
 *    sorgu izlemiyor olmak, müşterinin o aşamayı yaşamadığı anlamına gelmez.
 *
 * ⚠️ SAF: girdi sorgu listesi, çıktı aşama dağılımı. Veritabanı okuması
 *    `tenantYolculugu`da.
 */

import prisma from '../db/prisma.js';
import { classifyQueryFunnel, FUNNEL_STAGE_ORDER } from '../citation/queryFunnel.js';

/** Aşamaların görünür adı ve ne anlama geldiği. */
export const ASAMALAR = Object.freeze({
  discovery: { etiket: 'Keşif', aciklama: 'Sorunu yeni fark etti; marka aramıyor, çözüm arıyor.' },
  evaluation: { etiket: 'Değerlendirme', aciklama: 'Seçenekleri karşılaştırıyor; "en iyi", "hangisi" tipi sorular.' },
  decision: { etiket: 'Karar', aciklama: 'Satın almaya yakın; fiyat, randevu, iletişim arıyor.' },
});

/**
 * Sorguları huni aşamalarına dağıtır.
 *
 * @param {{sorgular:string[], markaAdi?:string, alanAdi?:string}} p
 */
export function yolculukDagilimi({
  sorgular = [], markaAdi = '', alanAdi = '',
  /* ⚠️ Enjekte edilebilir: aşağıdaki sözleşme denetimi ancak sınıflandırıcı
     bilinmeyen bir aşama döndürdüğünde çalışıyor ve bugünkü sınıflandırıcı
     bunu yapmıyor. Enjeksiyon olmadan o dal SINANAMAZ, yani ölü kod olurdu. */
  siniflandirFn = classifyQueryFunnel,
} = {}) {
  const dagilim = new Map(FUNNEL_STAGE_ORDER.map((a) => [a, []]));
  const bilinmeyenAsamalar = new Set();
  let siniflandirilamayan = 0;

  for (const q of sorgular) {
    if (typeof q !== 'string' || !q.trim()) continue;
    const asama = siniflandirFn(q, { brandName: markaAdi, domain: alanAdi });
    if (dagilim.has(asama)) { dagilim.get(asama).push(q); continue; }

    /* ⚠️⚠️ SÖZLEŞME DENETİMİ, ÖLÜ KOD DEĞİL. Bugünkü sınıflandırıcı hep üç
       aşamadan birini döndürüyor (ölçüldü), yani bu dal BUGÜN çalışmıyor. Ama
       şemadaki `PromptFunnelStage` ALTI değer taşıyor ve sınıflandırıcı bir gün
       genişlerse, bilinmeyen bir aşamayı sessizce `discovery`ye atmak dağılımı
       bozar ve kullanıcı yanlış aşamaya içerik üretir. Burada yapılan şey
       "sessizce at" değil, "sayıp SÖYLE". */
    siniflandirilamayan += 1;
    bilinmeyenAsamalar.add(String(asama));
  }

  const asamalar = FUNNEL_STAGE_ORDER.map((a) => ({
    asama: a,
    etiket: ASAMALAR[a].etiket,
    aciklama: ASAMALAR[a].aciklama,
    sorgular: dagilim.get(a),
    sorguSayisi: dagilim.get(a).length,
    /* ⚠️ "BOŞLUK" DEĞİL "İZLENMİYOR": sorgu izlememek, müşterinin o aşamayı
       yaşamadığı anlamına gelmez. */
    izleniyor: dagilim.get(a).length > 0,
  }));

  return {
    asamalar,
    siniflandirilamayan,
    /* ⚠️ Hangi bilinmeyen aşama görüldü: sayı tek başına düzeltilemez, ad
       düzeltilebilir. */
    bilinmeyenAsamalar: [...bilinmeyenAsamalar],
    izlenmeyenAsamalar: asamalar.filter((a) => !a.izleniyor).map((a) => a.etiket),
    toplamSorgu: sorgular.filter((q) => typeof q === 'string' && q.trim()).length,
  };
}

/** Kiracının yolculuğunu çıkarır. */
export async function tenantYolculugu(tenantId, { db = prisma } = {}) {
  if (!tenantId) throw new Error('tenantYolculugu: tenantId zorunlu');
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return null;

  const sorgular = Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : [];
  if (!sorgular.length) {
    /* ⚠️ SORGU YOKSA UYDURMA YOLCULUK ÜRETİLMİYOR. Şablon bir yolculuk
       göstermek ("önce keşfeder, sonra karşılaştırır") her marka için aynı ve
       hiçbir marka için doğru olurdu. */
    return {
      olculdu: false,
      asamalar: [],
      not: 'İzlenen sorgu yok; yolculuk gerçek veriden çıkarılamadı. Şablon bir yolculuk göstermiyoruz.',
    };
  }

  let alanAdi = '';
  try { alanAdi = new URL(tenant.url).hostname.replace(/^www\./, ''); } catch { alanAdi = ''; }

  const d = yolculukDagilimi({ sorgular, markaAdi: tenant.name, alanAdi });
  return {
    olculdu: true,
    ...d,
    not: d.izlenmeyenAsamalar.length
      ? `Şu aşamalarda izlenen sorgunuz yok: ${d.izlenmeyenAsamalar.join(', ')}. `
        + 'Bu, müşterinin o aşamayı yaşamadığı anlamına gelmez; yalnız ölçmediğiniz anlamına gelir.'
      : 'Üç aşamada da izlenen sorgunuz var.',
  };
}

export default { tenantYolculugu, yolculukDagilimi, ASAMALAR };
