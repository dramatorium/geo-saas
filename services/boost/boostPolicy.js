/**
 * Boost Cooldown & Stop-Loss politikası (saf — ağsız, test edilebilir).
 *
 * Aynı içerik boşluğunu (hedef sorgular) sonsuza dek yeniden boost etmeyi önler.
 * Karar, önceki boost'ların boostVerifier'dan gelen DOĞRULANMIŞ etkisine dayanır:
 *   - worse    → ENGELLE + rollback öner (strateji görünürlüğü düşürdü)
 *   - flat     → aynı stratejiyi UZUN cooldown'da tekrar etme (etkisiz)
 *   - (henüz)  → değerlendirme penceresinde BEKLE (önce sonucu gör)
 *   - improved → İZİN + başarılı stratejiyi BENZER sorgulara genişlet
 */

export const COOLDOWN_DAYS = 14;             // bir boost'u değerlendirip etkisini görmek için min bekleme
export const INEFFECTIVE_COOLDOWN_DAYS = 30; // etkisiz/kötüleşen strateji daha uzun beklesin
const DAY_MS = 86_400_000;

function normalizeQuery(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
}
function toQuerySet(queries) {
  return new Set((Array.isArray(queries) ? queries : []).map(normalizeQuery).filter(Boolean));
}
function overlapCount(queries, targetSet) {
  let n = 0;
  for (const q of toQuerySet(queries)) if (targetSet.has(q)) n += 1;
  return n;
}
function addDays(date, days) {
  return new Date(new Date(date).getTime() + days * DAY_MS).toISOString();
}
function validDate(value, fallback) {
  const date = new Date(value || fallback);
  return Number.isNaN(date.getTime()) ? new Date(fallback) : date;
}
function policyAnchor(run, verdict) {
  return validDate(
    verdict
      ? run?.impact?.measuredAt || run?.verifiedAt || run?.updatedAt || run?.deployedAt
      : run?.deployedAt,
    run?.createdAt
  );
}
function cleanList(value, max = 8) {
  return [...new Set((Array.isArray(value) ? value : [])
    .map((item) => String(item || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean))]
    .slice(0, max);
}
/** Anlamlı (uzun) ortak token sayısı — benzerlik için. */
function sharedTokens(a, b) {
  const tok = (s) => new Set(normalizeQuery(s).split(' ').filter((t) => t.length >= 4));
  const sa = tok(a);
  let n = 0;
  for (const t of tok(b)) if (sa.has(t)) n += 1;
  return n;
}

/**
 * Bu hedef sorgular için ŞİMDİ yeni bir boost üretilmeli mi?
 * @param {{targetQueries:string[], recentRuns:object[], now?:Date}} args
 *   recentRuns: son ~30g BoostRun'lar (createdAt, targetQueries, status, impact{verdict}).
 * @returns {{allow:boolean, reason:string, cooldownUntil?:string, suggestRollback?:string}}
 */
export function evaluateBoostPolicy({ targetQueries, recentRuns = [], now = new Date() } = {}) {
  const target = toQuerySet(targetQueries);
  if (!target.size) return { allow: true, reason: 'no_target_queries' };
  const runs = Array.isArray(recentRuns) ? recentRuns : [];
  const rolledBackIds = new Set(
    runs
      .filter((run) => run?.source === 'ROLLBACK' && run?.rolledBackFromId)
      .map((run) => run.rolledBackFromId)
  );

  const overlapping = runs
    .filter((r) => r && r.source !== 'ROLLBACK' && overlapCount(r.targetQueries, target) > 0)
    .map((run) => {
      const verdict = run?.impact?.verdict;
      return { run, verdict, anchor: policyAnchor(run, verdict) };
    })
    .sort((a, b) => b.anchor - a.anchor);

  if (!overlapping.length) return { allow: true, reason: 'no_recent_overlap' };

  const { run: last, verdict, anchor } = overlapping[0];
  const ageDays = (new Date(now).getTime() - anchor.getTime()) / DAY_MS;
  const matchedRunId = last.id;
  const avoidStrategy = {
    avoidKeywords: cleanList(last.context?.strategistKeywords),
    avoidFocusTopics: cleanList(last.context?.focusTopics),
  };

  // 1) Stop-loss: önceki boost görünürlüğü DÜŞÜRDÜ → engelle + rollback öner.
  if (verdict === 'worse' && ageDays < INEFFECTIVE_COOLDOWN_DAYS) {
    return {
      allow: false,
      reason: 'previous_worse',
      matchedRunId,
      ...(rolledBackIds.has(last.id) ? {} : { suggestRollback: last.id }),
      cooldownUntil: addDays(anchor, INEFFECTIVE_COOLDOWN_DAYS),
    };
  }
  // 2) Etkisiz strateji: anlamlı değişiklik yoktu → aynısını uzun süre tekrar etme.
  if (verdict === 'flat' && ageDays < INEFFECTIVE_COOLDOWN_DAYS) {
    return {
      allow: false,
      reason: 'previous_ineffective',
      matchedRunId,
      cooldownUntil: addDays(anchor, INEFFECTIVE_COOLDOWN_DAYS),
    };
  }
  // 3) Henüz değerlendirilmedi (impact yok) ve cooldown içinde → önce sonucu gör.
  if (!verdict && ageDays < COOLDOWN_DAYS) {
    return {
      allow: false,
      reason: 'awaiting_verification',
      matchedRunId,
      cooldownUntil: addDays(anchor, COOLDOWN_DAYS),
    };
  }
  // 4) İyileşti ya da cooldown doldu → izin.
  return {
    allow: true,
    reason: verdict === 'improved' ? 'previous_improved' : 'cooldown_elapsed',
    matchedRunId,
    ...(verdict === 'flat' || verdict === 'worse' ? avoidStrategy : {}),
  };
}

/**
 * Başarılı (VERIFIED/improved) stratejiyi BENZER, henüz boost edilmemiş tracked
 * sorgulara genişlet. Saf: benzerlik token-örtüşmesiyle ölçülür.
 * @returns {Array<{query:string, basedOnQuery:string, fromRunId:string}>}
 */
export function expansionCandidates({ verifiedRuns = [], trackedQueries = [], alreadyBoosted = [], maxCandidates = 5 } = {}) {
  const boosted = toQuerySet(alreadyBoosted);
  const tracked = (Array.isArray(trackedQueries) ? trackedQueries : []).filter(Boolean);
  const out = [];
  const seen = new Set();

  for (const run of Array.isArray(verifiedRuns) ? verifiedRuns : []) {
    if (!run || (run.impact && run.impact.verdict !== 'improved')) continue;
    const strategistKeywords = cleanList(run.context?.strategistKeywords);
    const focusTopics = cleanList(run.context?.focusTopics);
    for (const winQuery of Array.isArray(run.targetQueries) ? run.targetQueries : []) {
      for (const candidate of tracked) {
        const key = normalizeQuery(candidate);
        if (!key || seen.has(key) || boosted.has(key) || toQuerySet(run.targetQueries).has(key)) continue;
        if (sharedTokens(winQuery, candidate) >= 1) {
          seen.add(key);
          out.push({
            query: candidate,
            basedOnQuery: winQuery,
            fromRunId: run.id,
            strategistKeywords,
            focusTopics,
          });
          if (out.length >= maxCandidates) return out;
        }
      }
    }
  }
  return out;
}

export default { evaluateBoostPolicy, expansionCandidates };
