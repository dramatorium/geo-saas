/**
 * Injektör dağıtım durumu + "nudge" ihtiyacı (saf).
 *
 * Gözlem: çoğu tenant onboarding sonrası injektörü canlıya KURMUYOR (AI-crawl 0) →
 * proof döngüsü daha girişte tıkalı. Bu helper, tenant'ın boost run'larından dağıtım
 * durumunu çıkarır ve kullanıcıyı dürtmek (panel + e-posta) gerekip gerekmediğini söyler.
 *
 * Durumlar:
 *   live           → DEPLOYED/VERIFIED boost var (injektör canlı) → nudge yok
 *   no_assets      → hiç boost yok (onboarding sürüyor olabilir) → nudge yok
 *   pending_install→ varlık üretildi ama daha yeni (eşik altı) → nudge yok (sabırlı ol)
 *   not_deployed   → varlık hazır, eşik aşıldı, hâlâ canlı değil → NUDGE
 *   deploy_failed  → son dağıtım doğrulaması başarısız → NUDGE (sebep verifyNote)
 */

const NUDGE_AFTER_DAYS = 1;

export function computeDeployNudge(boostRuns = [], { now = Date.now(), nudgeAfterDays = NUDGE_AFTER_DAYS } = {}) {
  const runs = Array.isArray(boostRuns) ? boostRuns : [];
  if (runs.some((r) => r?.status === 'DEPLOYED' || r?.status === 'VERIFIED')) {
    return { needed: false, status: 'live', reason: null };
  }
  if (!runs.length) return { needed: false, status: 'no_assets', reason: null };

  const failed = runs.find((r) => r?.status === 'FAILED');
  if (failed) {
    return { needed: true, status: 'deploy_failed', reason: failed.verifyNote || 'Injector canlıda doğrulanamadı.' };
  }

  const generated = runs.filter((r) => r?.status === 'GENERATED');
  if (generated.length) {
    const oldest = generated.reduce((min, r) => {
      const t = new Date(r.createdAt).getTime();
      return Number.isFinite(t) ? Math.min(min, t) : min;
    }, Infinity);
    const ageDays = Number.isFinite(oldest) ? (now - oldest) / 86_400_000 : 0;
    if (ageDays >= nudgeAfterDays) {
      return { needed: true, status: 'not_deployed', reason: 'Varlıklar hazır ama injector henüz canlı değil.', ageDays: Math.floor(ageDays) };
    }
    return { needed: false, status: 'pending_install', reason: null };
  }
  return { needed: false, status: 'unknown', reason: null };
}

export default { computeDeployNudge };
