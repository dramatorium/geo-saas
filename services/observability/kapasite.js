/**
 * KAPASİTE MODELİ — "kaç müşteri taşır?" sorusunun cevabı tahmin olmasın.
 *
 * ⚠️⚠️ MODEL SABİTLERİ İÇERİ AKTARILIYOR, KOPYALANMIYOR. Sorgu tavanı, tekrar
 *    sayısı ve motor listesi ürünün kendi modüllerinden okunuyor; biri
 *    değişince model KENDİLİĞİNDEN güncelleniyor. Elle kopyalansaydı model
 *    sessizce eskiyip yanlış kapasite sayısı üretirdi ve bu, kapasite
 *    modelinin en tehlikeli arıza biçimi: kimse yanlış olduğunu fark etmez.
 *
 * ⚠️⚠️ SÜRELER ÜRETİMDEN GELİYOR, VARSAYILMIYOR. Bir taramanın ne kadar
 *    sürdüğü sağlayıcı gecikmesine bağlı ve tahmin edilemez; `JobQueueTracker`
 *    içindeki gerçek süreler okunuyor.
 *
 * ⚠️ MODEL BİR ÜST SINIR VERİR, GARANTİ DEĞİL. Sağlayıcı yavaşlaması, kota
 *    bitmesi ve yeniden denemeler gerçek hızı DÜŞÜRÜR. Rakamlar "en iyi hâlde
 *    bu kadar" diye okunmalı.
 */

import prisma from '../db/prisma.js';
import { ALL_ENGINES } from '../citation/engines/index.js';
import { VARSAYILAN_TEKRAR } from '../queue/processors/citationScannerProcessor.js';

/** Bir taramada sorulan en fazla sorgu (`buildCategoryQueries` tavanı). */
export const SORGU_TAVANI = 5;

/**
 * Atıf kuyruğunun eş zamanlılığı (`services/queue/worker.js`).
 * ⚠️ Bu sayı ÜRÜNÜN FRENİ: aynı anda en fazla bu kadar tarama koşuyor.
 */
export const ATIF_ESZAMANLILIK = 2;

/**
 * Bir taramanın sağlayıcı maliyeti ve ŞERİT yapısı.
 *
 * ⚠️⚠️ ŞERİT KAVRAMI BURADA KRİTİK. Tarama sağlayıcı bazında paralel, şerit
 *    İÇİ sıralı (`runBrandScan`). Yani taramanın süresi motor sayısına değil,
 *    EN KALABALIK ŞERİDE bağlı. Bugün `ai_overview`, `ai_mode` ve `copilot`
 *    üçü de SerpApi: o şerit tek başına diğerlerinin üç katı çağrı taşıyor ve
 *    taramanın süresini o belirliyor. Motor eklerken sorulacak soru "kaç motor
 *    oldu" değil, "hangi şeride bindi".
 */
export function taramaMaliyeti({ motorlar = ALL_ENGINES, sorgu = SORGU_TAVANI, tekrar = VARSAYILAN_TEKRAR } = {}) {
  const motorBasina = sorgu * tekrar;
  const seritler = {};
  for (const m of motorlar) {
    const s = m.provider || m.id;
    seritler[s] = (seritler[s] || 0) + 1;
  }
  const seritCagrilari = Object.fromEntries(
    Object.entries(seritler).map(([s, adet]) => [s, adet * motorBasina]),
  );
  const enUzunSerit = Object.entries(seritCagrilari).sort((a, b) => b[1] - a[1])[0] || [null, 0];

  return {
    sorgu,
    tekrar,
    motorSayisi: motorlar.length,
    /** Toplam sağlayıcı çağrısı: sorgu × tekrar × motor. */
    saglayiciCagrisi: motorBasina * motorlar.length,
    motorBasinaCagri: motorBasina,
    seritler: seritCagrilari,
    /** Süreyi belirleyen şerit (en çok sıralı çağrı taşıyan). */
    darBogazSerit: enUzunSerit[0],
    darBogazCagri: enUzunSerit[1],
  };
}

/** Üretimden gerçek tarama sürelerini okur (saniye). */
export async function olculenSureler({ gun = 30, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - gun * 24 * 3600 * 1000);
  const isler = await db.jobQueueTracker.findMany({
    where: { jobType: 'CITATION_SCAN', status: 'COMPLETED', createdAt: { gte: sinir } },
    select: { createdAt: true, updatedAt: true },
  });
  const sureler = isler
    .map((i) => (new Date(i.updatedAt).getTime() - new Date(i.createdAt).getTime()) / 1000)
    .filter((s) => Number.isFinite(s) && s > 0)
    .sort((a, b) => a - b);
  if (!sureler.length) return { ornek: 0, medyan: null, p95: null, enUzun: null };
  const q = (p) => {
    const i = (sureler.length - 1) * p;
    const alt = Math.floor(i);
    const ust = Math.ceil(i);
    return alt === ust ? sureler[alt] : sureler[alt] + (sureler[ust] - sureler[alt]) * (i - alt);
  };
  return {
    ornek: sureler.length,
    medyan: Math.round(q(0.5)),
    p95: Math.round(q(0.95)),
    enUzun: Math.round(sureler[sureler.length - 1]),
  };
}

/**
 * Günlük tarama tavanı: eş zamanlılık ve süreye göre.
 *
 * ⚠️ İKİ SAYI VERİLİYOR (iyimser/kötümser), tek sayı DEĞİL. Medyanla hesaplanan
 *    tavan "her şey yolunda giderse", p95'le hesaplanan "sağlayıcı yavaşken".
 *    Aradaki fark 4 kata çıkabiliyor; tek sayı vermek o belirsizliği gizlerdi.
 */
export function gunlukTavan({ sureSn, eszamanlilik = ATIF_ESZAMANLILIK }) {
  if (!sureSn || sureSn <= 0) return null;
  return Math.floor((86400 / sureSn) * eszamanlilik);
}

/**
 * Tam kapasite raporu.
 *
 * @param {object} o
 * @param {number} [o.tenant]  Kaç tenant senaryosu (varsayılan: üretimdeki aktif sayı)
 * @param {boolean} [o.ayniGun] Hepsi AYNI GÜN nöbete girerse (kullanıcının sorduğu senaryo)
 */
export async function kapasiteRaporu({ tenant = null, gun = 30, now = Date.now(), db = prisma } = {}) {
  const maliyet = taramaMaliyeti();
  const sure = await olculenSureler({ gun, now, db });
  const aktifTenant = tenant ?? await db.tenant.count({ where: { isActive: true } });

  const tavanIyimser = gunlukTavan({ sureSn: sure.medyan });
  const tavanKotumser = gunlukTavan({ sureSn: sure.p95 });

  /* ⚠️⚠️ KULLANICININ SORDUĞU SENARYO: "1.000 tenant aynı gün haftalık nöbete
     girerse ne olur?" Nöbet bugün tüm aktif tenant'ları TEK TURDA kuyruğa
     alıyor, yani yük güne yayılmıyor. */
  const ayniGunBirikme = (n, tavan) => (tavan ? Math.round((n / tavan) * 10) / 10 : null);

  return {
    olcumPenceresiGun: gun,
    taramaBasina: {
      ...maliyet,
      /* ⚠️ Şerit dar boğazı ayrıca vurgulanıyor: motor eklemenin süreye etkisi
         motor SAYISINA değil, hangi şeride bindiğine bağlı. */
      not: maliyet.darBogazSerit
        ? `Süreyi '${maliyet.darBogazSerit}' şeridi belirliyor (${maliyet.darBogazCagri} sıralı çağrı).`
        : null,
    },
    olculenSure: sure,
    gunlukTavan: {
      iyimser: tavanIyimser,   // medyan süreyle
      kotumser: tavanKotumser, // p95 süreyle
      eszamanlilik: ATIF_ESZAMANLILIK,
    },
    senaryo: {
      aktifTenant,
      /* Her tenant HAFTADA bir taranıyorsa haftalık toplam iş. */
      haftalikIs: aktifTenant,
      ayniGunBirikmeGun: {
        iyimser: ayniGunBirikme(aktifTenant, tavanIyimser),
        kotumser: ayniGunBirikme(aktifTenant, tavanKotumser),
      },
      binTenant: {
        haftalikIs: 1000,
        birikmeGun: {
          iyimser: ayniGunBirikme(1000, tavanIyimser),
          kotumser: ayniGunBirikme(1000, tavanKotumser),
        },
        darBogazSeritCagrisi: 1000 * maliyet.darBogazCagri,
        toplamSaglayiciCagrisi: 1000 * maliyet.saglayiciCagrisi,
      },
    },
  };
}

export default { taramaMaliyeti, olculenSureler, gunlukTavan, kapasiteRaporu, SORGU_TAVANI, ATIF_ESZAMANLILIK };
