/**
 * Auth Controller — login + (admin) kullanıcı oluşturma.
 */

import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import { AUTH_TOKEN_TYPES, consumeAuthToken, issueAuthToken } from '../services/authTokens.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeUserRefreshTokens,
  revokeRefreshFamily,
  hashRefreshToken,
} from '../services/auth/refreshTokens.js';
import { sendEmail } from '../services/mailer.js';
import { issueWorkspaceInvite, findValidInvite, claimInvite } from '../services/auth/workspaceInvites.js';
import { validateRegistrationEmail } from '../services/auth/emailGuard.js';
import { isDomainBlocked } from '../services/auth/junkCleanup.js';
import { recordAudit } from '../services/audit/auditLog.js';
import logger from '../services/logger.js';

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

function authLink(path, rawToken) {
  const base = env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '');
  const route = path === '/reset-password' ? '/reset-password' : '/verify-email';
  return `${base}${route}?token=${encodeURIComponent(rawToken)}`;
}

function devTokenPayload(payload) {
  return env.NODE_ENV === 'production' ? {} : payload;
}

/** POST /api/auth/login  { email, password } */
export async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    throw new AppError('email ve password gerekli.', 400);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    await recordAudit({ action: 'login_failed', userId: user?.id || null, ip: req.ip, meta: { email } });
    throw new AppError('Geçersiz kimlik bilgileri.', 401);
  }
  if (!user.emailVerifiedAt) {
    throw new AppError(
      'E-posta adresinizi doğrulamanız gerekiyor. Yeni doğrulama bağlantısı isteyebilirsiniz.',
      403,
      { code: 'EMAIL_NOT_VERIFIED' }
    );
  }

  // Şeffaf maliyet yükseltme: eski düşük-cost hash'i doğru parolayla girişte
  // yeniden hash'le (mevcut kullanıcılar BCRYPT_COST'a taşınsın). Hata girişi bozmaz.
  try {
    if (bcrypt.getRounds(user.password) < env.BCRYPT_COST) {
      const rehashed = await bcrypt.hash(password, env.BCRYPT_COST);
      await prisma.user.update({ where: { id: user.id }, data: { password: rehashed } });
    }
  } catch { /* rehash başarısızsa giriş yine de devam eder */ }

  const token = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);
  await recordAudit({ action: 'login', userId: user.id, workspaceId: user.workspaceId, ip: req.ip, meta: { role: user.role } });
  logger.info('[auth] login', { userId: user.id, role: user.role });
  res.status(200).json({ error: false, token, refreshToken, role: user.role, workspaceId: user.workspaceId });
}

/** POST /api/auth/refresh { refreshToken } — access token'ı yeniler (rotasyonlu). */
export async function refresh(req, res) {
  const { rawToken, userId } = await rotateRefreshToken(req.body?.refreshToken);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, workspaceId: true, email: true, sessionVersion: true, emailVerifiedAt: true },
  });
  if (!user) throw new AppError('Oturum geçersiz.', 401, { code: 'REFRESH_INVALID' });
  if (!user.emailVerifiedAt) throw new AppError('E-posta doğrulanmamış.', 403, { code: 'EMAIL_NOT_VERIFIED' });
  const token = signToken(user);
  res.status(200).json({ error: false, token, refreshToken: rawToken, role: user.role, workspaceId: user.workspaceId });
}

/** POST /api/auth/logout { refreshToken? } — bu cihazın oturumunu kapatır (aile iptali). */
export async function logout(req, res) {
  const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
  if (raw) {
    const rec = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(raw) },
      select: { userId: true, family: true },
    });
    // Yalnız sahibinin ailesini iptal et (başka kullanıcının token'ı sızdırılamasın).
    if (rec && rec.userId === req.user?.sub) await revokeRefreshFamily(rec.family);
  }
  res.status(200).json({ error: false, loggedOut: true });
}

/**
 * DELETE /api/auth/me — kullanıcı KENDİ hesabını siler (self-servis, KVKK "beni unut").
 * Parola re-auth zorunlu (ele geçen oturum nuke etmesin). Son ADMIN silinemez (kilitlenme).
 * Tek kullanıcıysa workspace'i + TÜM tenant verisini siler (KVKK); paylaşılan workspace'te
 * yalnız kullanıcı silinir (diğerlerinin verisi korunur). AuthToken/RefreshToken cascade.
 */
export async function deleteOwnAccount(req, res) {
  const userId = req.user?.sub;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, password: true, role: true, workspaceId: true },
  });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (!password || !(await bcrypt.compare(password, user.password))) {
    throw new AppError('Hesabı silmek için mevcut parolanız gerekli.', 401, { code: 'PASSWORD_REQUIRED' });
  }
  if (user.role === 'ADMIN') {
    const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
    if (adminCount <= 1) throw new AppError('Son ADMIN hesabı silinemez.', 400);
  }

  let workspaceDeleted = false;
  await prisma.$transaction(async (tx) => {
    const otherUsers = user.workspaceId
      ? await tx.user.count({ where: { workspaceId: user.workspaceId, id: { not: userId } } })
      : 0;
    await tx.user.delete({ where: { id: userId } }); // AuthToken + RefreshToken cascade
    if (user.workspaceId && otherUsers === 0) {
      // Tek kullanıcı → tüm workspace verisini sil. Tenant.workspace SetNull olduğu için
      // tenant'lar AÇIKÇA silinir (→ metrik/rakip/crawl/edge-key cascade); sonra workspace
      // (→ Payment/Usage/Job cascade). Paylaşılan workspace'te bu blok atlanır.
      await tx.tenant.deleteMany({ where: { workspaceId: user.workspaceId } });
      await tx.workspace.delete({ where: { id: user.workspaceId } });
      workspaceDeleted = true;
    }
  });
  await recordAudit({ action: 'account_delete', userId, ip: req.ip, targetType: 'user', targetId: userId, meta: { workspaceDeleted } });
  logger.warn('[auth] kullanıcı kendi hesabını sildi', { userId, email: user.email, workspaceDeleted });
  res.status(200).json({ error: false, deleted: true, workspaceDeleted });
}

/** POST /api/auth/logout-all — TÜM oturumları kapatır (sessionVersion bump → access da düşer + tüm refresh iptal). */
export async function logoutAll(req, res) {
  const userId = req.user?.sub;
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  const revoked = await revokeUserRefreshTokens(userId);
  await recordAudit({ action: 'logout_all', userId, ip: req.ip, meta: { revoked } });
  logger.info('[auth] logout-all', { userId, revoked });
  res.status(200).json({ error: false, loggedOutAll: true });
}

/** GET /api/auth/me — oturum açan kullanıcının profili (profil sekmesi). */
export async function getMe(req, res) {
  const userId = req.user?.sub;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, role: true, emailVerifiedAt: true, createdAt: true, workspaceId: true,
      workspace: { select: { name: true, plan: true } },
    },
  });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  res.status(200).json({ error: false, user });
}

/**
 * POST /api/auth/change-password { currentPassword, newPassword }
 * Mevcut parolayla re-auth → yeni parolayı BCRYPT_COST ile hashler, sessionVersion
 * bump + tüm refresh iptal (DİĞER oturumlar düşer); bu oturuma taze access+refresh döner.
 */
export async function changePassword(req, res) {
  const userId = req.user?.sub;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!validatePassword(newPassword)) throw new AppError('Yeni parola en az 8 karakter olmalı.', 400);

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, password: true } });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (!currentPassword || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new AppError('Mevcut parola hatalı.', 401, { code: 'PASSWORD_REQUIRED' });
  }
  if (await bcrypt.compare(newPassword, user.password)) {
    throw new AppError('Yeni parola mevcut paroladan farklı olmalı.', 400);
  }

  const hashed = await bcrypt.hash(newPassword, env.BCRYPT_COST);
  await prisma.user.update({ where: { id: userId }, data: { password: hashed, sessionVersion: { increment: 1 } } });
  await revokeUserRefreshTokens(userId); // diğer tüm oturumlar düşer

  // Bu oturumu canlı tut: bumped sessionVersion ile taze access + yeni refresh.
  const updated = await prisma.user.findUnique({ where: { id: userId } });
  const token = signToken(updated);
  const { rawToken: refreshToken } = await issueRefreshToken(userId);
  await recordAudit({ action: 'password_change', userId, ip: req.ip });
  logger.info('[auth] parola değişti', { userId });
  res.status(200).json({ error: false, changed: true, token, refreshToken });
}

/** POST /api/auth/invite — kendi workspace'ine ekip üyesi/müşteri daveti üretir (JWT). */
export async function createWorkspaceInvite(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Davet için bir workspace gerekli (global ADMIN davet edemez).', 400);
  const email = normalizeEmail(req.body?.email) || null;
  const { rawToken, expiresAt } = await issueWorkspaceInvite({ workspaceId, invitedById: req.user?.sub, email });
  const base = env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '');
  const link = `${base}/davet?token=${encodeURIComponent(rawToken)}`;
  logger.info('[auth] workspace daveti oluşturuldu', { workspaceId, invitedBy: req.user?.sub });
  res.status(201).json({ error: false, token: rawToken, link, expiresAt });
}

/**
 * POST /api/auth/accept-invite { token, email, password } — daveti kabul eder,
 * mevcut workspace'e CLIENT olarak katılır (yeni workspace açılmaz). Public + authLimiter.
 */
export async function acceptWorkspaceInvite(req, res) {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body || {};
  if (!email || !validatePassword(password)) throw new AppError('email ve en az 8 karakter password gerekli.', 400);

  const invite = await findValidInvite(token);
  if (!invite) throw new AppError('Davet geçersiz veya süresi dolmuş.', 400, { code: 'INVITE_INVALID' });
  if (invite.email && invite.email !== email) throw new AppError('Bu davet farklı bir e-posta adresi için oluşturulmuş.', 400);

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('Bu email zaten kayıtlı.', 409);

  // Daveti ATOMİK sahiplen (tek-kullanım); kullanıcı OLUŞTURMADAN önce → race kapalı.
  const claimed = await claimInvite(invite.id);
  if (!claimed) throw new AppError('Davet az önce kullanıldı.', 409, { code: 'INVITE_USED' });

  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  const user = await prisma.user.create({
    data: { email, password: hash, role: 'CLIENT', workspaceId: invite.workspaceId, emailVerifiedAt: new Date() },
  });

  const tokenJwt = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);
  logger.info('[auth] davet kabul edildi', { userId: user.id, workspaceId: invite.workspaceId });
  res.status(201).json({ error: false, token: tokenJwt, refreshToken, role: user.role, workspaceId: user.workspaceId });
}

/** POST /api/auth/register { email, password, workspaceName? } */
export async function register(req, res) {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body || {};
  const workspaceName =
    typeof req.body?.workspaceName === 'string' && req.body.workspaceName.trim()
      ? req.body.workspaceName.trim().slice(0, 120)
      : `${email || 'Yeni'} Workspace`;

  if (!email || !validatePassword(password)) {
    throw new AppError('email ve en az 8 karakter password gerekli.', 400);
  }

  // Sahte/geçici e-posta savunması: format + disposable domain + (ops.) API + MX.
  // E-posta DOĞRULAMA akışının üstüne ek katman (junk hesap + free-kredi suistimali).
  const useApi = env.EMAIL_DISPOSABLE_API === 'true';
  // Cache (Redis) yalnız API açıkken: aynı domaini tekrar sorma → ücretsiz API rate-limit'ini
  // her kayıtta yeme. DİNAMİK import (statik import paylaşılan ioredis'i modül-yüklemede açar →
  // testlerde alt-süreç asılır; burada yalnız prod/API-açık yolunda yüklenir).
  let emailCache;
  if (useApi) {
    const { cacheGet, cacheSet } = await import('../services/cache/redisCache.js');
    emailCache = { get: (k) => cacheGet(k), set: (k, v) => cacheSet(k, v, 7 * 24 * 3600) };
  }
  const emailCheck = await validateRegistrationEmail(email, {
    blockDisposable: env.BLOCK_DISPOSABLE_EMAILS === 'true',
    extraBlocked: env.EXTRA_BLOCKED_EMAIL_DOMAINS ? env.EXTRA_BLOCKED_EMAIL_DOMAINS.split(',') : [],
    requireMx: env.REQUIRE_EMAIL_MX === 'true',
    useApi,
    apiUrl: env.EMAIL_DISPOSABLE_API_URL || undefined,
    cache: emailCache,
    // Otomatik büyüyen kara liste (junk-cleanup silinen disposable domainleri ekler).
    blockedDomainCheck: (d) => isDomainBlocked(d, prisma),
  });
  if (!emailCheck.ok) throw new AppError(emailCheck.message, 400, { code: emailCheck.code });

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('Bu email zaten kayıtlı.', 409);

  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName,
          plan: 'FREE',
        },
      });
      const user = await tx.user.create({
        data: {
          email,
          password: hash,
          // Self-serve kullanıcı workspace-SCOPED olmalı. 'ADMIN' rolü global
          // süper-yöneticidir (tüm workspace'leri görür) ve yalnız platform
          // operatörüne (seed) aittir; aksi halde kayıt olan herkes diğer
          // workspace'lerin sitelerini görür (multi-tenant sızıntı).
          role: 'CLIENT',
          workspaceId: workspace.id,
        },
      });
      const issued = await issueAuthToken(
        user.id,
        AUTH_TOKEN_TYPES.VERIFY_EMAIL,
        env.AUTH_VERIFY_TOKEN_TTL_MINUTES,
        tx
      );
      return { workspace, user, verificationToken: issued.rawToken };
    });
  } catch (err) {
    if (err.code === 'P2002') throw new AppError('Bu email zaten kayıtlı.', 409);
    throw err;
  }

  const verificationLink = authLink('/verify-email', created.verificationToken);
  const verificationEmail = await sendEmail({
    to: email,
    subject: 'GEO SaaS email doğrulama',
    purpose: 'verify-email',
    link: verificationLink,
    text: 'GEO SaaS hesabınızı doğrulamak için bağlantıyı kullanın.',
  });

  res.status(201).json({
    error: false,
    workspace: {
      id: created.workspace.id,
      name: created.workspace.name,
      plan: created.workspace.plan,
    },
    user: {
      id: created.user.id,
      email: created.user.email,
      role: created.user.role,
      workspaceId: created.user.workspaceId,
      emailVerifiedAt: created.user.emailVerifiedAt,
    },
    verificationEmailSent: verificationEmail.delivered,
    emailDelivery: {
      sent: verificationEmail.delivered,
      configured: verificationEmail.configured,
      provider: verificationEmail.provider,
      fallback: verificationEmail.fallback || null,
    },
    ...devTokenPayload({ verificationLink }),
  });
}

/** POST /api/auth/verify-email { token } */
export async function verifyEmail(req, res) {
  const token = await consumeAuthToken(req.body?.token, AUTH_TOKEN_TYPES.VERIFY_EMAIL);
  const user = await prisma.user.update({
    where: { id: token.userId },
    data: { emailVerifiedAt: new Date() },
    select: { id: true, email: true, emailVerifiedAt: true },
  });
  res.status(200).json({ error: false, verified: true, user });
}

/** POST /api/auth/resend-verification { email } */
export async function resendVerification(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!email) throw new AppError('email gerekli.', 400);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true },
  });
  let verificationLink = null;
  let verificationEmail = null;
  if (user && !user.emailVerifiedAt) {
    const issued = await issueAuthToken(
      user.id,
      AUTH_TOKEN_TYPES.VERIFY_EMAIL,
      env.AUTH_VERIFY_TOKEN_TTL_MINUTES
    );
    verificationLink = authLink('/verify-email', issued.rawToken);
    verificationEmail = await sendEmail({
      to: user.email,
      subject: 'GEO SaaS email doğrulama',
      purpose: 'verify-email',
      link: verificationLink,
      text: 'GEO SaaS hesabınızı doğrulamak için bağlantıyı kullanın.',
    });
  }

  res.status(200).json({
    error: false,
    message: 'Bu e-posta doğrulanmamış bir hesaba aitse doğrulama bağlantısı gönderildi.',
    ...devTokenPayload({
      ...(verificationLink ? { verificationLink } : {}),
      emailDelivery: verificationEmail
        ? {
          sent: verificationEmail.delivered,
          configured: verificationEmail.configured,
          provider: verificationEmail.provider,
          fallback: verificationEmail.fallback || null,
        }
        : null,
    }),
  });
}

/** POST /api/auth/forgot-password { email } */
export async function forgotPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!email) throw new AppError('email gerekli.', 400);

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  let resetLink = null;
  let resetEmail = null;
  if (user) {
    const issued = await issueAuthToken(
      user.id,
      AUTH_TOKEN_TYPES.RESET_PASSWORD,
      env.AUTH_RESET_TOKEN_TTL_MINUTES
    );
    resetLink = authLink('/reset-password', issued.rawToken);
    resetEmail = await sendEmail({
      to: user.email,
      subject: 'GEO SaaS şifre sıfırlama',
      purpose: 'reset-password',
      link: resetLink,
      text: 'GEO SaaS şifrenizi sıfırlamak için bağlantıyı kullanın.',
    });
  }

  res.status(200).json({
    error: false,
    message: 'Bu email kayıtlıysa şifre sıfırlama bağlantısı oluşturuldu.',
    ...devTokenPayload({
      ...(resetLink ? { resetLink } : {}),
      emailDelivery: resetEmail
        ? {
          sent: resetEmail.delivered,
          configured: resetEmail.configured,
          provider: resetEmail.provider,
          fallback: resetEmail.fallback || null,
        }
        : null,
    }),
  });
}

/** POST /api/auth/reset-password { token, password } */
export async function resetPassword(req, res) {
  const { password } = req.body || {};
  if (!validatePassword(password)) {
    throw new AppError('En az 8 karakter password gerekli.', 400);
  }

  const token = await consumeAuthToken(req.body?.token, AUTH_TOKEN_TYPES.RESET_PASSWORD);
  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  await prisma.user.update({
    where: { id: token.userId },
    data: { password: hash, sessionVersion: { increment: 1 } },
  });
  // sessionVersion bump access JWT'leri düşürür; refresh token'ları da iptal et.
  await revokeUserRefreshTokens(token.userId);

  res.status(200).json({ error: false, reset: true });
}

/** POST /api/auth/users  { email, password, role, tenantId }  — ADMIN only */
export async function createUser(req, res) {
  const { email, password, role, workspaceId } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 8) {
    throw new AppError('email ve en az 8 karakter password gerekli.', 400);
  }
  const validRole = role === 'ADMIN' || role === 'CLIENT' ? role : 'CLIENT';
  const hash = await bcrypt.hash(password, env.BCRYPT_COST);

  try {
    const user = await prisma.user.create({
      data: {
        email: email.trim().toLowerCase(),
        password: hash,
        role: validRole,
        workspaceId: workspaceId || null,
      },
    });
    res.status(201).json({
      error: false,
      user: { id: user.id, email: user.email, role: user.role, workspaceId: user.workspaceId },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('Bu email zaten kayıtlı.', 409);
    }
    throw err;
  }
}

export default {
  login,
  register,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  createUser,
};
