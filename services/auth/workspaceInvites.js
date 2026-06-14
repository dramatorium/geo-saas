/**
 * Workspace davetleri (C1): ekip üyesi/müşteri davet token'ı. Ham token saklanmaz;
 * yalnız SHA-256 hash tutulur (sızıntıda DB'den ham token çıkarılamaz). Tek-kullanımlık
 * (acceptedAt) + süreli (expiresAt). Davet edilen rol ASLA ADMIN olamaz (global
 * süper-yönetici yalnız platform operatörüdür → çok-tenant sızıntısını önler).
 */

import crypto from 'crypto';
import prisma from '../db/prisma.js';

const TOKEN_BYTES = 24;
const DEFAULT_TTL_DAYS = 7;

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function safeRole(role) {
  return role === 'ADMIN' ? 'CLIENT' : (role || 'CLIENT');
}

/** Davet oluşturur; ham token (yalnız burada görünür) döner. */
export async function issueWorkspaceInvite({ workspaceId, role = 'CLIENT', invitedById = null, email = null, ttlDays = DEFAULT_TTL_DAYS, now = Date.now() } = {}) {
  if (!workspaceId) throw new Error('issueWorkspaceInvite: workspaceId gerekli');
  const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(now + ttlDays * 24 * 60 * 60 * 1000);
  const invite = await prisma.workspaceInvite.create({
    data: { workspaceId, role: safeRole(role), invitedById, email: email || null, tokenHash: hashToken(rawToken), expiresAt },
  });
  return { rawToken, id: invite.id, expiresAt: invite.expiresAt };
}

/** Geçerli (süresi dolmamış, kullanılmamış) daveti döndürür (MUTASYON YOK). null = geçersiz. */
export async function findValidInvite(rawToken, { now = Date.now() } = {}) {
  const t = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!t) return null;
  const invite = await prisma.workspaceInvite.findUnique({ where: { tokenHash: hashToken(t) } });
  if (!invite || invite.acceptedAt) return null;
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < now) return null;
  return { id: invite.id, workspaceId: invite.workspaceId, role: safeRole(invite.role), email: invite.email || null };
}

/**
 * Daveti ATOMİK olarak sahiplenir (tek-kullanım garantisi). `acceptedAt: null`
 * koşullu updateMany → yalnız ilk istek count===1 alır; eşzamanlı ikinci istek
 * 0 alır (TOCTOU kapalı). @returns {Promise<boolean>} sahiplenildi mi.
 */
export async function claimInvite(id, { now = Date.now() } = {}) {
  const res = await prisma.workspaceInvite.updateMany({
    where: { id, acceptedAt: null }, data: { acceptedAt: new Date(now) },
  });
  return res.count === 1;
}

export default { issueWorkspaceInvite, findValidInvite, claimInvite };
