/**
 * KOMUTA MERKEZİ ÖZETİ: panelin tek çağrıda okuduğu ajan durumu.
 *
 * ⚠️⚠️ HER SORGU WORKSPACE KAPSAMLI. Bu dosyadaki hiçbir okuma kapsamsız
 *    olamaz: panel ucu kullanıcının kendi hesabını gösteriyor, "bütün
 *    kiracıların ajan koşumları" gibi bir görünüm operatöre bile buradan
 *    verilmiyor (o `services/observability/teshis.js` işi, ADMIN korumalı).
 *
 * ⚠️⚠️ "TESLİM EDİLDİ", "CANLIDA" VE "FAYDA SAĞLADI" AYRI KALIYOR. Bu özet
 *    yalnız KOŞUM durumunu ve HARCAMAYI taşıyor; bir koşumun COMPLETED olması
 *    "işe yaradı" demek DEĞİL ve panel de öyle yazmayacak. Etki ölçümü ayrı
 *    eksende (`ImpactState`, `services/studio/impactService.js`).
 *
 * ⚠️⚠️ MALİYET "ÖLÇÜLEN" VE "ÖLÇÜLEMEYEN" DİYE İKİYE AYRILIYOR. Fiyat tablosu
 *    tanımlı olmayan bir model kullanıldıysa o çağrının maliyeti `null`;
 *    onları 0 sayıp toplama katmak "bugün 0,002 dolar harcadık" gibi GÜVEN
 *    VEREN ama YANLIŞ bir sayı üretirdi. Panel iki sayıyı da görüyor ve
 *    ölçülemeyen varsa toplamı "en az" diye yazacak.
 */

import prisma from '../db/prisma.js';
import { AJANLAR } from './manifest.js';
import { ONAY } from './onay.js';

/** Panelde gösterilecek en fazla satır (liste şişmesin). */
export const LISTE_TAVANI = 20;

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

/**
 * Bir zaman aralığındaki LLM harcamasını böler.
 *
 * @returns {{mikroUsd:number, cagri:number, olculemeyenCagri:number}}
 */
export async function harcamaOzeti({ workspaceId, baslangic, db = prisma }) {
  const satirlar = await db.llmCall.findMany({
    where: { workspaceId, createdAt: { gte: baslangic } },
  });
  let mikroUsd = 0;
  let olculemeyenCagri = 0;
  for (const s of satirlar) {
    if (Number.isFinite(s.maliyetMikroUsd)) mikroUsd += s.maliyetMikroUsd;
    else olculemeyenCagri += 1;
  }
  return { mikroUsd, cagri: satirlar.length, olculemeyenCagri };
}

/**
 * Komuta merkezi özeti.
 *
 * ⚠️ MANİFEST LİSTESİ DE DÖNÜYOR ama yalnız GÖSTERİLEBİLİR alanlarla.
 *    `izinliAraclar` müşteriye gitmiyor: hangi ajanın hangi iç aracı
 *    çağırabildiği bir iç güvenlik ayrıntısı, panelde işi yok.
 */
export async function komutaOzeti({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  if (!workspaceId) {
    /* ⚠️ KAPSAMSIZ ÇAĞRI FIRLATIYOR. Sessizce boş dönmek, bir rota hatasında
       "hiç ajanınız yok" diye yanlış bir ekran çizerdi. */
    throw new Error('komutaOzeti: workspaceId zorunlu');
  }

  const [bekleyenOnaylar, sonKosumlar, bugun, buAy] = await Promise.all([
    db.ajanOnayi.findMany({
      where: { workspaceId, durum: ONAY.BEKLIYOR },
      orderBy: { createdAt: 'desc' },
      take: LISTE_TAVANI,
    }),
    db.agentRun.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: LISTE_TAVANI,
    }),
    harcamaOzeti({ workspaceId, baslangic: gunBasi(simdi), db }),
    harcamaOzeti({ workspaceId, baslangic: ayBasi(simdi), db }),
  ]);

  return {
    ajanlar: Object.values(AJANLAR).map((m) => ({
      ad: m.ad,
      surum: m.surum,
      amac: m.amac,
      onayGerekir: m.onayGerekir,
      disIslem: m.disIslem,
      enFazlaCagri: m.enFazlaCagri,
      enFazlaMaliyetMikroUsd: m.enFazlaMaliyetMikroUsd,
    })),
    bekleyenOnaylar: bekleyenOnaylar.map((o) => ({
      id: o.id,
      ajanAdi: o.ajanAdi,
      ozet: o.ozet,
      gerekce: o.gerekce,
      riskNotu: o.riskNotu,
      tahminiMaliyetMikroUsd: o.tahminiMaliyetMikroUsd,
      planlananAn: o.planlananAn,
      sonKullanma: o.sonKullanma,
      olusturuldu: o.createdAt,
    })),
    sonKosumlar: sonKosumlar.map((k) => ({
      id: k.id,
      ajanAdi: k.ajanAdi,
      ajanSurumu: k.ajanSurumu,
      durum: k.durum,
      maliyetMikroUsd: k.maliyetMikroUsd,
      butceOlculemedi: k.butceOlculemedi,
      butceAsildi: k.butceAsildi,
      cagriSayisi: k.cagriSayisi,
      hataKodu: k.hataKodu,
      baslangic: k.baslangic,
      bitis: k.bitis,
    })),
    maliyet: {
      bugun,
      buAy,
      /* ⚠️ PANELE AÇIKÇA SÖYLENİYOR: ölçülemeyen çağrı varsa gösterilen toplam
         "en az" değeridir. Bu bayrağı kaldırıp tek sayı göstermek, eksik bir
         toplamı kesin gibi sunmak olurdu. */
      eksikOlcum: bugun.olculemeyenCagri > 0 || buAy.olculemeyenCagri > 0,
    },
  };
}

export default { komutaOzeti, harcamaOzeti, LISTE_TAVANI };
