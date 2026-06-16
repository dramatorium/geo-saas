/**
 * Middleware — Kimlik doğrulama & RBAC (JWT).
 *
 *  - authenticate         : Bearer JWT + güncel kullanıcı oturum sürümünü doğrular
 *  - checkRole(roles)     : rol yetkilendirme (ADMIN / CLIENT)
 *  - requireTenantAccess  : CLIENT yalnız kendi tenant'ına; ADMIN hepsine
 */

import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { AppError } from './errorHandler.js';
import prisma from '../services/db/prisma.js';

const JWT_SECRET = env.JWT_SECRET;
const JWT_TTL = env.JWT_TTL;

/** Bir kullanıcı için imzalı token üretir. */
export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      workspaceId: user.workspaceId || null,
      email: user.email,
      sessionVersion: Number.isInteger(user.sessionVersion) ? user.sessionVersion : 0,
    },
    JWT_SECRET,
    { expiresIn: JWT_TTL }
  );
}

export async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return next(new AppError('Kimlik doğrulama gerekli (Bearer token).', 401));
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(new AppError('Geçersiz veya süresi dolmuş token.', 401));
  }
  if (!payload?.sub || !Number.isInteger(payload.sessionVersion)) {
    return next(new AppError('Oturum artık geçerli değil. Tekrar giriş yapın.', 401));
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        workspaceId: true,
        emailVerifiedAt: true,
        sessionVersion: true,
      },
    });
    if (!user || user.sessionVersion !== payload.sessionVersion) {
      return next(new AppError('Oturum artık geçerli değil. Tekrar giriş yapın.', 401));
    }
    if (!user.emailVerifiedAt) {
      return next(new AppError('E-posta adresinizi doğrulamanız gerekiyor.', 403, { code: 'EMAIL_NOT_VERIFIED' }));
    }

    req.user = {
      ...payload,
      role: user.role,
      workspaceId: user.workspaceId || null,
      email: user.email,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function checkRole(roles) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Kimlik doğrulama gerekli.', 401));
    if (!roles.includes(req.user.role)) {
      return next(new AppError('Bu işlem için yetkiniz yok.', 403));
    }
    return next();
  };
}

/**
 * Workspace-aware erişim: CLIENT yalnız KENDİ workspace'ine bağlı tenant'lara
 * erişir; ADMIN tüm workspace'leri görür (global destek/yönetim).
 */
export function requireTenantAccess(getTenantId = (req) => req.params.id) {
  return async (req, res, next) => {
    try {
      const ref = String(getTenantId(req) || '');
      // URL ham CUID yerine slug gösterebilir → id VEYA slug ile çöz. OR yerine 2 sorgu
      // (fakePrisma uyumu; id PK + slug unique → her ikisi de indeksli/hızlı).
      let tenant = ref ? await prisma.tenant.findUnique({ where: { id: ref }, select: { id: true, workspaceId: true } }) : null;
      if (!tenant && ref) tenant = await prisma.tenant.findFirst({ where: { slug: ref }, select: { id: true, workspaceId: true } });
      if (!tenant) return next(new AppError('Tenant bulunamadı.', 404));
      // Yetki: ADMIN global; CLIENT yalnız KENDİ workspace'i.
      if (req.user?.role !== 'ADMIN'
        && !(req.user?.workspaceId && tenant.workspaceId === req.user.workspaceId)) {
        return next(new AppError('Bu tenant verisine erişiminiz yok.', 403));
      }
      // slug → GERÇEK id: handler'lar ve alt-sorgular gerçek id kullansın (şeffaf rewrite).
      req.params.id = tenant.id;
      req.params.tenantId = tenant.id;
      req.tenantId = tenant.id;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { signToken, authenticate, checkRole, requireTenantAccess };
