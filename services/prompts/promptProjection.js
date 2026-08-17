/**
 * Prompt bazında ölçüm projeksiyonu.
 *
 * NEDEN VAR. `CitationMetric` yalnız toplam `score` ve `selfMentions Json`
 * taşıyor; koşular JSON'un içinde. Prompt bazında görünürlük geçmişi, uplift
 * penceresi ve örneklem sayımı SQL'den okunamıyordu. Fırsat skoru da uplift
 * ölçümü de bunu ister.
 *
 * ⚠️⚠️ BU TABLO TÜRETİLMİŞ, KAYNAK DEĞİL. Doğruluk kaynağı hâlâ JSON. Buradan
 *    okunan her şey JSON'dan yeniden kurulabilir. Üç pratik sonucu var:
 *      · Geri doldurma parça parça koşabilir; yarıda kalması özelliği bozmaz,
 *        yalnız geçmişi kısaltır.
 *      · Şema değişse bile ölçüm kaybolmaz.
 *      · Yeniden oynatma güvenli: `@@unique([metricId, promptId])` sayesinde
 *        aynı metrik iki kez projekte edilince satır ÇOĞALMAZ, üzerine yazılır
 *        (değişmez 12).
 *
 * ⚠️⚠️ KISMİ TARAMA KURALI BURADA DA GEÇERLİ. `totalRuns` yalnız TAMAMLANAN
 *    motorların koşularını sayar. Yarım kalan motorun koşularını paydaya
 *    katsaydık görünürlük yapay olarak düşerdi ve uplift ölçümü o taramadan
 *    sonra sahte bir "düşüş" gösterirdi. Tamamlanan motor listesi çağırandan
 *    geliyor (`completedEngineIds`), burada yeniden hesaplanmıyor: aynı iş
 *    kuralı iki yerde tanımlanmasın.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { promptHash, promptHaritasi } from './promptRegistry.js';

/**
 * Koşuları prompt bazında toplar.
 *
 * @param {Array} runs `compactCitationRuns` çıktısı
 * @param {string[]|null} completedEngineIds tamamlanan motorlar; `null` ise
 *   filtre uygulanmaz (geri doldurma yolu: eski metriklerde bu bilgi yok)
 * @returns {Map<string, object>} hash -> toplam
 */
export function promptBazindaTopla(runs, completedEngineIds = null) {
  const tamamlanan = Array.isArray(completedEngineIds) && completedEngineIds.length
    ? new Set(completedEngineIds)
    : null;

  const toplam = new Map();
  for (const run of Array.isArray(runs) ? runs : []) {
    const metin = String(run?.query || '').trim();
    if (!metin) continue;
    /* ⚠️ Tamamlanmayan motorun koşusu HİÇ sayılmıyor: ne payda ne pay. */
    if (tamamlanan && run?.engine && !tamamlanan.has(run.engine)) continue;

    const hash = promptHash(metin);
    let kayit = toplam.get(hash);
    if (!kayit) {
      kayit = {
        textHash: hash,
        text: metin,
        totalRuns: 0,
        visibleRuns: 0,
        mentionedRuns: 0,
        citedRuns: 0,
        competitorHits: {},
        engineIds: new Set(),
      };
      toplam.set(hash, kayit);
    }

    kayit.totalRuns += 1;
    if (run.visible || run.mentioned || run.cited) kayit.visibleRuns += 1;
    if (run.mentioned) kayit.mentionedRuns += 1;
    if (run.cited) kayit.citedRuns += 1;
    if (run.engine) kayit.engineIds.add(run.engine);

    for (const ham of Array.isArray(run.competitors) ? run.competitors : []) {
      const ad = String(ham || '').trim();
      if (!ad) continue;
      kayit.competitorHits[ad] = (kayit.competitorHits[ad] || 0) + 1;
    }
  }
  return toplam;
}

/**
 * Bir metriği prompt satırlarına projekte eder.
 *
 * ⚠️ PROMPT SATIRI YOKSA O KOŞU ATLANIR, HATA ATILMAZ. Tarama hattı kanonik
 *    diziden koşuyor; bir prompt henüz `TrackedPrompt` olarak kaydedilmemiş
 *    olabilir (geri doldurma sırası gelmemiş, ya da kategori sorgusu gibi
 *    listede olmayan bir sorgu ölçülmüş). Bu yol ÖLÇÜMÜ BOZMAMALI: projeksiyon
 *    ikincil bir okuma kolaylığı, taramanın başarı koşulu değil.
 *
 * @returns {{yazilan:number, atlanan:number}}
 */
export async function metrigiProjekteEt(metric, {
  completedEngineIds = null,
  db = prisma,
} = {}) {
  if (!metric?.id || !metric?.tenantId) return { yazilan: 0, atlanan: 0 };

  const runs = Array.isArray(metric?.selfMentions?.runs) ? metric.selfMentions.runs : [];
  if (!runs.length) return { yazilan: 0, atlanan: 0 };

  const harita = await promptHaritasi(metric.tenantId, { db });
  const toplamlar = promptBazindaTopla(runs, completedEngineIds);

  let yazilan = 0;
  let atlanan = 0;
  for (const kayit of toplamlar.values()) {
    const prompt = harita.get(kayit.textHash);
    if (!prompt) { atlanan += 1; continue; }

    const govde = {
      tenantId: metric.tenantId,
      totalRuns: kayit.totalRuns,
      visibleRuns: kayit.visibleRuns,
      mentionedRuns: kayit.mentionedRuns,
      citedRuns: kayit.citedRuns,
      competitorHits: kayit.competitorHits,
      engineIds: [...kayit.engineIds].sort(),
      scannedAt: metric.scannedAt || new Date(),
    };

    /* ⚠️ UPSERT, CREATE DEĞİL. DLQ'dan yeniden oynatma ya da geri doldurmanın
       aynı metriği ikinci kez işlemesi satır çoğaltmamalı (değişmez 12). */
    await db.promptMeasurement.upsert({
      where: { metricId_promptId: { metricId: metric.id, promptId: prompt.id } },
      create: { metricId: metric.id, promptId: prompt.id, ...govde },
      update: govde,
    });
    yazilan += 1;
  }

  if (atlanan) {
    logger.info('[prompts] projeksiyonda eşleşmeyen sorgu atlandı', {
      tenantId: metric.tenantId, metricId: metric.id, atlanan,
    });
  }
  return { yazilan, atlanan };
}

export default { promptBazindaTopla, metrigiProjekteEt };
