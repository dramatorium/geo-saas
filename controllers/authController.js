/**
 * Auth Controller — login + (admin) kullanıcı oluşturma.
 */

import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import { AUTH_TOKEN_TYPES, consumeAuthToken, issueAuthToken } from '../services/authTokens.js';
import { sendEmail } from '../services/mailer.js';
import logger from '../services/logger.js';

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

function authLink(path, rawToken) {
  const base = env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '');
  const route = path === '/reset-password' ? 'reset-password' : 'verify-email';
  return `${base}/app.html#/${route}?token=${encodeURIComponent(rawToken)}`;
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
    throw new AppError('Geçersiz kimlik bilgileri.', 401);
  }
  if (!user.emailVerifiedAt) {
    throw new AppError(
      'E-posta adresinizi doğrulamanız gerekiyor. Yeni doğrulama bağlantısı isteyebilirsiniz.',
      403,
      { code: 'EMAIL_NOT_VERIFIED' }
    );
  }

  const token = signToken(user);
  logger.info('[auth] login', { userId: user.id, role: user.role });
  res.status(200).json({ error: false, token, role: user.role, workspaceId: user.workspaceId });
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

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('Bu email zaten kayıtlı.', 409);

  const hash = await bcrypt.hash(password, 10);
  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName,
          plan: 'FREE',
          credits: env.SIGNUP_STARTER_CREDITS,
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
      credits: created.workspace.credits,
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
  const hash = await bcrypt.hash(password, 10);
  await prisma.user.update({
    where: { id: token.userId },
    data: { password: hash, sessionVersion: { increment: 1 } },
  });

  res.status(200).json({ error: false, reset: true });
}

/** POST /api/auth/users  { email, password, role, tenantId }  — ADMIN only */
export async function createUser(req, res) {
  const { email, password, role, workspaceId } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 8) {
    throw new AppError('email ve en az 8 karakter password gerekli.', 400);
  }
  const validRole = role === 'ADMIN' || role === 'CLIENT' ? role : 'CLIENT';
  const hash = await bcrypt.hash(password, 10);

  try {
    const user = await prisma.user.create({
      data: {
        email: email.trim().toLowerCase(),
        password: hash,
        role: validRole,
        workspaceId: workspaceId || null,
        emailVerifiedAt: new Date(),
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
