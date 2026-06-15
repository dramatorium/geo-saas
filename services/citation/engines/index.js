/**
 * Citation Engine Registry + çoklu motor orkestrasyonu.
 *
 * Etkin motorlar = anahtarı olan (isAvailable) VE CITATION_ENGINES izin listesine
 * uyan motorlar. Anahtarı olmayan motor sessizce atlanır (sahte skor üretilmez).
 *
 * runBrandScan(): bir markayı tüm etkin motorlarda sorgular, her çalıştırmayı
 * detectBrand ile değerlendirir, motor-kırılımlı sonuç döndürür. Bir motor hata
 * verirse o motor 'error' ile işaretlenir; diğerleri etkilenmez (graceful degrade).
 */

import env from '../../../config/env.js';
import logger from '../../logger.js';
import { detectBrand } from '../detect.js';
import { checkAnswerFactuality } from '../factCheck.js';
import { confidenceFromRuns } from '../confidence.js';
import { sanitizeSources } from '../sourceGap.js';
import { withRetry } from '../../withRetry.js';
import gemini from './gemini.js';
import openai from './openai.js';
import perplexity from './perplexity.js';
import claude from './claude.js';
import aiOverview from './aiOverview.js';
import aiMode from './aiMode.js';
import copilot from './copilot.js';
import grok from './grok.js';

// Kayıtlı tüm motorlar (öncelik sırası: gemini birincil). claude = Anthropic
// (web_search; anahtar yoksa atlanır). ai_overview = Google AI Overviews (SerpApi).
// ai_mode = Google AI Mode (SerpApi, ayrı konuşma yüzeyi). grok = xAI (canlı arama).
export const ALL_ENGINES = [gemini, openai, perplexity, claude, aiOverview, aiMode, copilot, grok];

/** CITATION_ENGINES + anahtar durumuna göre etkin motorları döndürür. */
export function getEnabledEngines() {
  const setting = String(env.CITATION_ENGINES || 'auto').trim().toLowerCase();
  const allow =
    setting && setting !== 'auto'
      ? new Set(setting.split(',').map((s) => s.trim()).filter(Boolean))
      : null;
  return ALL_ENGINES.filter((e) => e.isAvailable() && (!allow || allow.has(e.id)));
}

/**
 * Bir markayı etkin motorlarda tarar.
 * @param {object} args
 * @param {object} args.brand           detectBrand marka nesnesi
 * @param {string[]} args.queries       Türkçe sorgular
 * @param {number} [args.runsPerQuery]  her sorgunun motor başına tekrarı (vars. 1)
 * @param {object[]} [args.engines]     override (vars. getEnabledEngines())
 * @returns {Promise<{enabledEngineIds:string[], runs:object[], byEngine:object}>}
 */
export async function runBrandScan({ brand, queries, runsPerQuery = 1, engines, factSet = null } = {}) {
  const active = engines || getEnabledEngines();
  const runs = [];
  const byEngine = {};

  for (const engine of active) {
    const stat = { label: engine.label, totalRuns: 0, cited: 0, mentioned: 0, visible: 0 };
    const engineRuns = [];
    try {
      for (const query of queries) {
        for (let i = 0; i < runsPerQuery; i += 1) {
          // Dayanıklılık: geçici hatada (429/5xx/timeout) üstel backoff'la 2 kez daha dene
          // → daha az "incomplete" metrik. Kalıcı hatada (kötü anahtar) hemen düşer.
          const { answer, sources } = await withRetry(
            () => engine.runQuery(query, { locale: 'tr' }),
            { retries: 2, baseDelayMs: 400 },
          );
          const storedSources = sanitizeSources(sources);
          const r = detectBrand({ answer, sources: storedSources, brand });
          const visible = Boolean(r.mentioned || r.cited);
          // D1 — olgusal doğruluk: yanıttaki iddiaları tenant gerçekleriyle kıyasla.
          const factFlags = factSet ? checkAnswerFactuality(answer, factSet, { mentioned: r.mentioned }) : [];
          stat.totalRuns += 1;
          if (r.cited) stat.cited += 1;
          if (r.mentioned) stat.mentioned += 1;
          if (visible) stat.visible += 1;
          engineRuns.push({
            engineId: engine.id,
            engineLabel: engine.label,
            query,
            cited: r.cited,
            mentioned: r.mentioned,
            visible,
            competitorsFound: r.competitorsFound,
            position: r.position ?? null,   // C2 — yanıttaki sıra (rakiplere göre)
            sentiment: r.sentiment ?? null, // C2 — marka çevresi duygusu (heuristik)
            competitorSentiment: Array.isArray(r.competitorSentiment) ? r.competitorSentiment : [], // G1
            factFlags,                      // D1 — olgusal tutarsızlık bayrakları
            sources: storedSources,
          });
        }
      }
      runs.push(...engineRuns);
    } catch (err) {
      // Bir motor yarıda kesildiyse kısmi cevaplarını genel skora katma.
      // Aksi halde ilk başarılı cevap %100, kalan 429/503 ise yanıltıcı skor üretir.
      stat.totalRuns = 0;
      stat.cited = 0;
      stat.mentioned = 0;
      stat.visible = 0;
      stat.error = err.message;
      logger.warn('[citation] motor hatası -> atlandı (diğerleri devam)', {
        engine: engine.id,
        error: err.message,
      });
    }
    stat.citationRate = stat.totalRuns ? stat.cited / stat.totalRuns : 0;
    stat.mentionRate = stat.totalRuns ? stat.mentioned / stat.totalRuns : 0;
    stat.visibilityRate = stat.totalRuns ? stat.visible / stat.totalRuns : 0;
    stat.score = Math.round(stat.visibilityRate * 100);
    // Motor başına Wilson %95 güven aralığı (skor bandı) — non-determinizm görünür.
    stat.confidence = confidenceFromRuns(stat.visible, stat.totalRuns);
    byEngine[engine.id] = stat;
  }

  return { enabledEngineIds: active.map((e) => e.id), runs, byEngine };
}

export default { getEnabledEngines, runBrandScan, ALL_ENGINES };
