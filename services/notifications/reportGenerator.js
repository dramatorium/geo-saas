/**
 * Report Generator — otonom Türkçe yönetici özeti (Gemini).
 *
 * Son 7 günün CitationMetric + ComparisonMetric + AnomalyLog verisini toplar,
 * Gemini'ye katı bir sistem promptuyla gönderir ve 3 cümlelik Türkçe özeti
 * WeeklyReport'a kaydeder. Gemini hata verirse şablon özete düşer.
 */

import prisma from '../db/prisma.js';
import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import { NOBET_ADIMLARI, adimAtlamaRaporu, otonomAdimKapisi } from '../scheduler/nobetKapisi.js';
import logger from '../logger.js';

const SYSTEM_PROMPT =
  'Sen kurumsal bir SEO/GEO asistanısın. Bu verilere bakarak yöneticiye 3 cümlelik, profesyonel bir Türkçe özet yaz. ' +
  'Eğer "contentGap.semanticSimilarity" düşükse (içerik örtüşmesi az), rakiplerle ortak konularda içerik boşluğu olduğunu ve ' +
  'otonom yeniden-optimizasyon yapıldığını mutlaka belirt. ' +
  'Eğer "citationByEngine" birden fazla motor içeriyorsa (ör. Gemini, ChatGPT, Perplexity), hangi AI motorunda daha görünür/zayıf olunduğunu kısaca belirt.';

/**
 * Haftalık Türkçe yönetici özeti üretir (1 LLM çağrısı) ve WeeklyReport'a yazar.
 *
 * ⚠️⚠️ PLAN KAPISI BU FONKSİYONUN İÇİNDE (08-14). Önceki tur kapıyı çağırana
 *    (nöbet döngüsüne) koymuştu; bu depoda kural kapının ÜRETENİN İÇİNDE olması,
 *    ki yeni bir çağıran (ikinci cron, elle tetikleme, admin ucu) onu atlayamasın.
 *    Ölçülen sebep: bu satır her aktif tenant için, HER HAFTA, FREE dahil
 *    `generate()` çağırıyordu.
 * ⚠️ Reddedilen çağrı ŞABLON ÖZET DE YAZMIYOR: FREE'de o hafta yeni ölçüm
 *    olmadığı için "bu hafta 0 tarama yapıldı" satırı ürün değil gürültü olurdu.
 * ⚠️ FIRLATMIYOR, `{atlandi:true,…}` DÖNÜYOR: nöbet turu bir tenant yüzünden
 *    düşmemeli ve "sessiz duruş" özetine yazılabilmeli (`adimAtlamaRaporu`).
 * @param {string} tenantId
 * @param {{kapiFn?: Function}} [opts] kapı yalnız test seam'i; VARSAYILAN gerçek kapı.
 * @returns {Promise<object|null>} WeeklyReport satırı · atlama raporu · null (hata)
 */
export async function generateWeeklyReport(tenantId, { kapiFn = otonomAdimKapisi } = {}) {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [tenant, metrics, comparisons, anomalies] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.citationMetric.findMany({
        where: { tenantId, scannedAt: { gte: since } },
        orderBy: { scannedAt: 'asc' },
      }),
      prisma.comparisonMetric.findMany({
        where: { tenantId, scannedAt: { gte: since } },
        orderBy: { scannedAt: 'asc' },
      }),
      prisma.anomalyLog.findMany({
        where: { tenantId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!tenant) throw new Error(`reportGenerator: tenant bulunamadı (${tenantId})`);

    /* Kapı, LLM çağrısından ÖNCE. Yukarıdaki dört okuma ucuz DB sorgusu (sağlayıcı
       parası değil) ve tenant satırı kapının ihtiyacı olan `workspaceId`i zaten
       taşıyor, yani kapı için ikinci bir sorgu açmıyoruz. */
    const kapi = await kapiFn(tenant, { adim: NOBET_ADIMLARI.HAFTALIK_RAPOR });
    if (!kapi.izinli) {
      logger.info('[report] haftalık rapor atlandı (plan)', { tenantId, sebep: kapi.sebep });
      return adimAtlamaRaporu(kapi);
    }

    // İçerik-boşluğu (cosine), duygu ve öne çıkan varlıklar — onboarding/heartbeat günceller.
    const entities = Array.isArray(tenant.extractedEntities) ? tenant.extractedEntities : [];
    const contentGap = {
      semanticSimilarity: tenant.semanticSimilarityScore, // 0..1 (düşük = içerik boşluğu)
      sentiment: tenant.sentimentScore, // -1..+1
      topEntities: entities.slice(0, 8),
    };

    // Çoklu motor atıf kırılımı (en güncel taramadan): { "Gemini": 40, "ChatGPT": 20, ... }
    const latestMetric = metrics[metrics.length - 1];
    const byEngineRaw = latestMetric?.selfMentions?.byEngine || null;
    const citationByEngine =
      byEngineRaw && typeof byEngineRaw === 'object'
        ? Object.fromEntries(
            Object.values(byEngineRaw)
              .filter((e) => e && e.label)
              .map((e) => [e.label, e.score])
          )
        : null;

    const snapshot = {
      tenant: { name: tenant.name, businessType: tenant.businessType },
      contentGap,
      citationScores: metrics.map((m) => ({ score: m.score, at: m.scannedAt })),
      citationByEngine, // motor bazında görünürlük (çoklu motor)
      comparisons: comparisons.map((c) => ({
        clientScore: c.clientScore,
        competitorAverage: c.competitorAverage,
        visibilityGap: c.visibilityGap,
        at: c.scannedAt,
      })),
      anomalies: anomalies.map((a) => ({ severity: a.severity, description: a.description, at: a.createdAt })),
    };

    let summaryText = '';
    try {
      const prompt = `${SYSTEM_PROMPT}\n\nVERİ (JSON):\n${JSON.stringify(snapshot)}`;
      const { answer } = await generate(prompt, { locale: 'tr', grounding: false, kunye: promptKunyesi('haftalik-rapor') });
      summaryText = (answer || '').trim().slice(0, 800);
    } catch (err) {
      logger.warn('[report] Gemini özeti başarısız, şablon kullanılıyor', { tenantId, error: err.message });
    }

    if (!summaryText) {
      const last = metrics[metrics.length - 1];
      const simPct =
        typeof contentGap.semanticSimilarity === 'number'
          ? Math.round(contentGap.semanticSimilarity * 100)
          : null;
      const contentSentence =
        simPct !== null
          ? ` Rakiplerle içerik örtüşmeniz %${simPct}${simPct < 45 ? ' — ortak konularda içerik boşluğu var, otonom yeniden-optimizasyon tetiklendi.' : '.'}`
          : '';
      const engineSentence =
        citationByEngine && Object.keys(citationByEngine).length > 1
          ? ` Motor bazında görünürlük: ${Object.entries(citationByEngine)
              .map(([k, v]) => `${k} %${v}`)
              .join(', ')}.`
          : '';
      summaryText =
        `Bu hafta ${metrics.length} tarama yapıldı${last ? `, güncel AI görünürlük skoru %${last.score}` : ''}.` +
        contentSentence +
        engineSentence +
        ` ${anomalies.length ? `${anomalies.length} anomali tespit edildi ve gerekli aksiyonlar otonom alındı.` : 'Önemli bir anomali tespit edilmedi.'}`;
    }

    const report = await prisma.weeklyReport.create({
      data: { tenantId, summaryText, metricsSnapshot: snapshot },
    });
    logger.info('[report] haftalık rapor üretildi', { tenantId, reportId: report.id });
    return report;
  } catch (err) {
    logger.error('[report] generateWeeklyReport hata', { tenantId, error: err.message, stack: err.stack });
    return null;
  }
}

export default { generateWeeklyReport };
