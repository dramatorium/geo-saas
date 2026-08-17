/**
 * Junk-hesap otomatik temizliği + domain bloklama (güvenlik sertleştirme — Option B).
 *
 * YÜKSEK-KESİNLİK junk kriteri (yanlış-pozitif ~imkansız): doğrulanmamış
 * (`emailVerifiedAt = null`) + tek-kullanımlık (disposable) domain + grace süresinden
 * eski + ADMIN DEĞİL. Meşru kullanıcı dakikalar içinde doğrular → 7+ gün doğrulanmamış
 * + temp-mail domain = kesin çöp.
 *
 * ⚠️⚠️ ESKİ GEREKÇE ARTIK GEÇERSİZ (08-17'de düzeltildi). Burada şu yazıyordu:
 *    "Doğrulanmamış hesap zaten login olamaz → tenant/aktivite yok → silmesi
 *    güvenli". 08-10 ve 08-14 gevşek-kapı kararlarından sonra bu cümlenin ÜÇ
 *    AYAĞI DA yanlış: `authenticateOnboarding` doğrulanmamış kullanıcıyı
 *    geçiriyor ve o kullanıcı SİTE EKLEYEBİLİYOR, ÖDEME YAPABİLİYOR, TARAMA
 *    BAŞLATABİLİYOR. Ölçüldü: PRO planlı, 3 tenant'lı bir workspace plan ve
 *    abonelik hiç sorulmadan tenant'larıyla birlikte siliniyordu; workspace
 *    cascade'i Payment ve kullanım satırlarını da götürüyor.
 *
 * ⚠️ BUGÜNKÜ KURAL: kullanıcı kaydı yine siliniyor, ama DEĞER TAŞIYAN workspace
 *    (ödeme var / tenant var / ücretli plan) KORUNUYOR. Yanlış silmenin bedeli,
 *    fazladan duran boş bir workspace'ten kat kat ağır.
 *
 * Silinen hesabın domaini `BlockedEmailDomain`'e eklenir → tekrar kayıt engellenir
 * (offline 121k liste + API'nin kaçırdığı yeni temp-mail'i KALICI yakalar). Her şey loglanır.
 *
 * db + isDisposable enjekte edilebilir → test Prisma'sız/ağsız.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { isDisposableEmail, emailDomain } from './emailGuard.js';

/** Domain otomatik kara listede mi (register guard'ı çağırır). Defansif: model yoksa false. */
export async function isDomainBlocked(domain, db = prisma) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d || !db?.blockedEmailDomain?.findUnique) return false;
  try {
    return Boolean(await db.blockedEmailDomain.findUnique({ where: { domain: d } }));
  } catch { return false; }
}

/** Domaini kara listeye ekler (idempotent upsert). Defansif. */
export async function blockEmailDomain(domain, { reason = null, source = 'junk-cleanup', db = prisma } = {}) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d || !db?.blockedEmailDomain?.upsert) return false;
  try {
    await db.blockedEmailDomain.upsert({ where: { domain: d }, update: {}, create: { domain: d, reason, source } });
    return true;
  } catch (err) {
    logger.warn('[junk-cleanup] domain bloklanamadı', { domain: d, error: err.message });
    return false;
  }
}

/**
 * @param {object} [opts] { olderThanDays=7, now, db, isDisposable }
 * @returns {Promise<{scanned:number, deleted:number, blockedDomains:string[]}>}
 */
export async function cleanupJunkAccounts({
  olderThanDays = 7, now = Date.now(), db = prisma, isDisposable = isDisposableEmail,
} = {}) {
  const days = Number(olderThanDays);
  const graceDays = Number.isFinite(days) && days >= 1 ? days : 7;
  const cutoff = new Date(now - graceDays * 24 * 60 * 60 * 1000);

  // Aday: doğrulanmamış + grace'ten eski + ADMIN değil (silmeden önce disposable filtresi).
  const candidates = await db.user.findMany({
    where: { emailVerifiedAt: null, createdAt: { lt: cutoff }, role: { not: 'ADMIN' } },
    select: { id: true, email: true, workspaceId: true },
  });

  let deleted = 0;
  const blockedDomains = [];
  for (const u of (Array.isArray(candidates) ? candidates : [])) {
    if (!isDisposable(u.email)) continue; // YALNIZ disposable-domain → güvenli (meşru sızmaz)
    const domain = emailDomain(u.email);
    try {
      await db.$transaction(async (tx) => {
        const otherUsers = u.workspaceId
          ? await tx.user.count({ where: { workspaceId: u.workspaceId, id: { not: u.id } } })
          : 0;

        /* ⚠️⚠️ DEĞER TAŞIYAN WORKSPACE SİLİNMEZ (08-17 hata düzeltmesi).
           Bu dosyanın başlığı silmenin güvenli olduğunu şu gerekçeyle savunuyordu:
           "doğrulanmamış hesap zaten login olamaz → tenant/aktivite yok".
           08-10 ve 08-14 gevşek-kapı kararlarından sonra bu cümlenin ÜÇ AYAĞI DA
           yanlış: `authenticateOnboarding` doğrulanmamış kullanıcıyı geçiriyor ve
           o kullanıcı site ekleyebiliyor, ÖDEME yapabiliyor, tarama başlatabiliyor.
           Ölçüldü: PRO planlı, 3 tenant'lı bir workspace, plan/abonelik hiç
           sorulmadan tenant'larıyla birlikte siliniyordu. Workspace cascade'i
           Payment ve kullanım satırlarını da götürüyor.
           ⚠️ Kullanıcı kaydı yine siliniyor (disposable + doğrulanmamış), yalnız
              DEĞER TAŞIYAN workspace ve tenant'lar korunuyor: yanlış silmenin
              bedeli, fazladan duran boş bir workspace'ten kat kat ağır. */
        const odeme = u.workspaceId ? await tx.payment.count({ where: { workspaceId: u.workspaceId } }) : 0;
        const tenantSayisi = u.workspaceId ? await tx.tenant.count({ where: { workspaceId: u.workspaceId } }) : 0;
        const ws = u.workspaceId ? await tx.workspace.findUnique({ where: { id: u.workspaceId }, select: { plan: true } }) : null;
        const ucretliPlan = Boolean(ws?.plan && ws.plan !== 'FREE');
        const degerVar = odeme > 0 || tenantSayisi > 0 || ucretliPlan;
        await tx.user.delete({ where: { id: u.id } }); // AuthToken + RefreshToken cascade
        // Tek üye + DEĞER YOK → workspace + tenant'ları sil; aksi hâlde yalnız user.
        if (u.workspaceId && otherUsers === 0 && !degerVar) {
          await tx.tenant.deleteMany({ where: { workspaceId: u.workspaceId } });
          await tx.workspace.delete({ where: { id: u.workspaceId } });
        }
      });
      deleted += 1;
      if (domain && await blockEmailDomain(domain, { reason: 'junk-account (doğrulanmamış + disposable)', source: 'junk-cleanup', db })) {
        blockedDomains.push(domain);
      }
    } catch (err) {
      logger.warn('[junk-cleanup] hesap silinemedi, atlandı', { userId: u.id, error: err.message });
    }
  }
  if (deleted) {
    logger.warn('[junk-cleanup] junk hesaplar silindi + domainler bloklandı', {
      scanned: candidates.length, deleted, blockedDomains,
    });
  }
  return { scanned: Array.isArray(candidates) ? candidates.length : 0, deleted, blockedDomains };
}

export default { cleanupJunkAccounts, isDomainBlocked, blockEmailDomain };
