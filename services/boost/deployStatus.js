/**
 * Injektör dağıtım durumu + "nudge" ihtiyacı (saf).
 *
 * Gözlem: çoğu tenant onboarding sonrası injektörü canlıya KURMUYOR (AI-crawl 0) →
 * doğrulama döngüsü daha girişte tıkalı. Bu helper, tenant'ın boost run'larından dağıtım
 * durumunu çıkarır ve kullanıcıyı dürtmek (panel + e-posta) gerekip gerekmediğini söyler.
 *
 * Durumlar:
 *   live           → DEPLOYED/VERIFIED boost var (injektör canlı) → nudge yok
 *   no_assets      → hiç boost yok (onboarding sürüyor olabilir) → nudge yok
 *   pending_install→ varlık üretildi ama daha yeni (eşik altı) → nudge yok (sabırlı ol)
 *   not_deployed   → varlık hazır, eşik aşıldı, hâlâ canlı değil → NUDGE
 *   deploy_failed  → son dağıtım doğrulaması başarısız → NUDGE (sebep verifyNote)
 *
 * ⚠️⚠️ `needed` BOOLEAN'I "CANLI MI" DEMEK DEĞİL, "kullanıcıyı dürtelim mi" demek.
 *    Beş durumdan ÜÇÜ `needed:false` üretiyor (live · no_assets · pending_install)
 *    ve bunları tek bir boolean'a indirgeyen tüketici "hiç varlık yok"u "canlı"
 *    diye okur. 08-14'te panelde tam olarak bu ölçüldü: hiçbir şey kurmamış
 *    kullanıcıya "Injector: Kurulu · canlı" yazıyordu. Doğru okuma HER ZAMAN
 *    `status` dizesi üzerinden.
 * ⚠️ Boolean'ın ANLAMI DEĞİŞMEDİ (bilerek): `needed`i "canlı değil" diye yeniden
 *    tanımlamak e-posta dürtme akışını (services/growth/pilotEmail.js) sessizce
 *    bozardı, orada niyet gerçekten "dürtelim mi".
 * ⚠️ API yüzeyleri `status`u DIŞARI VERİYOR (08-14'te doğrulandı, ikisi de):
 *      GET /api/dashboard/portfolio → satır başına `deployStatus` (dashboardController)
 *      GET /api/tenants/:id         → `tenant.deployNudge` nesnesinin tamamı
 *    Yeni bir tüketici eklerken dizeyi taşı; boolean'ı yeniden türetme.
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

/**
 * Doğrulama döngüsü ilerleme checklist'i (B1): kullanıcıyı sonuca götüren 4 adım.
 * site eklendi → ilk tarama → injector canlı → sonuç (önce/sonra) doğrulandı.
 */
export function buildVerificationLoopProgress({ hasScan, deployStatus, hasResult } = {}) {
  const steps = [
    { key: 'added', label: 'Site eklendi', done: true },
    { key: 'scanned', label: 'İlk AI taraması', done: Boolean(hasScan) },
    { key: 'deployed', label: 'Injector canlı', done: deployStatus === 'live' },
    { key: 'verified', label: 'Sonuç doğrulandı (önce/sonra)', done: Boolean(hasResult) },
  ];
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, percent: Math.round((done / steps.length) * 100) };
}

export default { computeDeployNudge, buildVerificationLoopProgress };
