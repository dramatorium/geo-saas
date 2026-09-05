/**
 * KONU HARİTASI — bilgi katmanındaki parçaları anlamsal kümelere ayırır.
 *
 * ⚠️⚠️ İKİNCİ GÖMME MOTORU KURULMADI. Kümeler `KnowledgeChunk` satırlarındaki
 *    MEVCUT vektörlerden çıkıyor; yeni bir model çalıştırılmıyor, yeni bir
 *    tablo açılmıyor.
 *
 * ⚠️⚠️ KÜMELER "KONU" DEĞİL "BİRBİRİNE YAKIN METİNLER". Bir kümeye ad vermek
 *    (örn. "fiyatlandırma") bir yorumdur ve o yorumu model yapmıyor: küme
 *    etiketi, kümedeki EN MERKEZİ parçanın kendi başlığı. Uydurma bir konu
 *    adı, kullanıcının olmayan bir yapıya inanması demek olurdu.
 *
 * ⚠️⚠️ TEK ELEMANLI KÜME "KÜME" SAYILMIYOR. Her parçayı bir küme ilan etmek,
 *    "34 konunuz var" gibi anlamsız bir sayı üretirdi. Tek başına kalanlar
 *    ayrı listede ve "henüz bir kümeye girmedi" diye duruyor.
 */

import prisma from '../db/prisma.js';
import { kosinus } from './kosinus.js';

/** Aynı kümeye girme eşiği. */
export const KUME_ESIGI = 0.62;
/** Bir kümenin küme sayılması için gereken en az parça. */
export const EN_AZ_UYE = 2;
/** Kümelenecek en fazla parça (O(n²) karşılaştırma). */
export const PARCA_TAVANI = 400;

/**
 * Eşik tabanlı bağlı-bileşen kümelemesi.
 *
 * ⚠️ NEDEN k-means DEĞİL: k-means küme SAYISINI önceden bilmeyi gerektiriyor ve
 *    o sayı burada bilinmiyor. Yanlış bir k, olmayan konular uydurur ya da
 *    gerçek olanları birleştirir. Eşik tabanlı yaklaşım "kaç konu var"
 *    sorusunu VERİDEN çıkarıyor.
 * ⚠️ Rastgele başlangıç da yok: aynı girdi her zaman aynı kümeleri veriyor.
 */
export function kumele(parcalar, { esik = KUME_ESIGI } = {}) {
  const n = parcalar.length;
  const ebeveyn = Array.from({ length: n }, (_, i) => i);
  const bul = (i) => (ebeveyn[i] === i ? i : (ebeveyn[i] = bul(ebeveyn[i])));
  const birlestir = (a, b) => { const x = bul(a); const y = bul(b); if (x !== y) ebeveyn[y] = x; };

  const benzerlik = new Map();
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const s = kosinus(parcalar[i].gomme, parcalar[j].gomme);
      if (s === null) continue;
      benzerlik.set(`${i}:${j}`, s);
      if (s >= esik) birlestir(i, j);
    }
  }

  const gruplar = new Map();
  for (let i = 0; i < n; i += 1) {
    const k = bul(i);
    if (!gruplar.has(k)) gruplar.set(k, []);
    gruplar.get(k).push(i);
  }

  const kumeler = [];
  const tekBasina = [];
  for (const uyeler of gruplar.values()) {
    if (uyeler.length < EN_AZ_UYE) {
      tekBasina.push(parcalar[uyeler[0]]);
      continue;
    }
    /* MERKEZ = küme içindeki diğerlerine ortalama en yakın parça.
       ⚠️ Etiket ONUN başlığı; uydurulmuyor. */
    let merkez = uyeler[0];
    let enIyi = -Infinity;
    for (const i of uyeler) {
      let toplam = 0;
      let sayi = 0;
      for (const j of uyeler) {
        if (i === j) continue;
        const s = benzerlik.get(i < j ? `${i}:${j}` : `${j}:${i}`);
        if (s !== undefined) { toplam += s; sayi += 1; }
      }
      const ort = sayi ? toplam / sayi : -Infinity;
      /* ⚠️⚠️ EŞİTLİKTE KARARLI SEÇİM. İki üyeli bir kümede her ikisinin de tek
         karşılaştırması var, yani ortalamaları EŞİT; yalnız `>` kullanmak
         merkezi GİRDİ SIRASINA bağlı yapıyordu ve aynı veri farklı sırada
         farklı küme adı üretiyordu (ölçüldü). İkincil anahtar `kaynakId`. */
      const esit = ort === enIyi
        && String(parcalar[i].kaynakId) < String(parcalar[merkez].kaynakId);
      if (ort > enIyi || esit) { enIyi = ort; merkez = i; }
    }
    kumeler.push({
      /* ⚠️ Etiket bir KONU ADI değil, merkez parçanın kendi başlığı. */
      etiket: parcalar[merkez].baslik || parcalar[merkez].metin.slice(0, 60),
      merkezKaynak: parcalar[merkez].kaynak,
      uyeSayisi: uyeler.length,
      yogunluk: Number(enIyi.toFixed(3)),
      /* ⚠️ ÜYE SIRASI DA KARARLI. Etiketi sabitlemek yetmedi: üye listesi girdi
         sırasına bağlı kaldığında aynı veri iki farklı çıktı üretiyordu ve
         tüketici "harita değişti" diye okurdu. */
      uyeler: uyeler
        .map((i) => ({
          kaynak: parcalar[i].kaynak,
          kaynakId: parcalar[i].kaynakId,
          baslik: parcalar[i].baslik,
        }))
        .sort((a, b) => String(a.kaynakId).localeCompare(String(b.kaynakId), 'tr')),
    });
  }

  kumeler.sort((a, b) => b.uyeSayisi - a.uyeSayisi || a.etiket.localeCompare(b.etiket, 'tr'));
  return { kumeler, tekBasina };
}

/**
 * Kiracının konu haritasını çıkarır.
 *
 * ⚠️⚠️ İNDEKS YOKSA "KONU YOK" DEMİYORUZ. Bilgi katmanı kurulmamışsa bu bir
 *    bulgu değil, bir ön koşul eksikliği; ikisini karıştırmak kullanıcıya
 *    "içeriğiniz konusuz" demek olurdu.
 */
export async function konuHaritasi({ tenantId, esik = KUME_ESIGI, db = prisma } = {}) {
  if (!tenantId) throw new Error('konuHaritasi: tenantId zorunlu');

  const satirlar = await db.knowledgeChunk.findMany({ where: { tenantId }, take: PARCA_TAVANI });
  if (!satirlar.length) {
    return {
      indeksKuruldu: false,
      kumeler: [],
      tekBasina: [],
      not: 'Bilgi katmanı henüz kurulmadı; konu haritası çıkarılamadı. Bu, içeriğinizin konusuz olduğu anlamına GELMEZ.',
    };
  }

  /* ⚠️ FARKLI MODELLE GÖMÜLMÜŞ SATIR KÜMELEMEYE GİRMİYOR: iki ayrı uzayın
     benzerliği sayı üretir ama anlamsızdır. */
  const model = satirlar[0].gommeModeli;
  const uygun = satirlar.filter((s) => s.gommeModeli === model);
  const uzayDisi = satirlar.length - uygun.length;

  const { kumeler, tekBasina } = kumele(uygun, { esik });

  return {
    indeksKuruldu: true,
    parcaSayisi: uygun.length,
    uzayDisi,
    kumeler,
    /* ⚠️ Tek başına kalanlar GİZLENMİYOR: "hiçbir kümeye girmeyen içerik"
       başlı başına bir bulgudur (izole konu, iç bağlantı fırsatı). */
    tekBasina: tekBasina.map((p) => ({ kaynak: p.kaynak, kaynakId: p.kaynakId, baslik: p.baslik })),
    not: uzayDisi
      ? `${uzayDisi} parça farklı bir modelle gömülmüş; yeniden indekslenene kadar haritaya girmiyor.`
      : 'Kümeler metin yakınlığından çıkar; küme adı, kümenin merkezindeki içeriğin kendi başlığıdır, uydurulmuş bir konu adı değildir.',
  };
}

export default { konuHaritasi, kumele, KUME_ESIGI, EN_AZ_UYE };
