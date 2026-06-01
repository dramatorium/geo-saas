/**
 * Middleware — Kimlik doğrulama & RBAC (JWT).
 *
 *  - authenticate         : Bearer JWT doğrular, req.user = { sub, role, tenantId, email }
 *  - checkRole(roles)     : rol yetkilendirme (ADMIN / CLIENT)
 *  - requireTenantAccess  : CLIENT yalnız kendi tenant'ına; ADMIN hepsine
 */

import jwt from 'jsonwebtoken';
import { AppError } from './errorHandler.js';
import prisma from '../services/db/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-secret-change-me';
const JWT_TTL = process.env.JWT_TTL || '12h';

/** Bir kullanıcı için imzalı token üretir. */
export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, workspaceId: user.workspaceId || null, email: user.email },
    JWT_SECRET,
    { expiresIn: JWT_TTL }
  );
}

export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return next(new AppError('Kimlik doğrulama gerekli (Bearer token).', 401));
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return next(new AppError('Geçersiz veya süresi dolmuş token.', 401));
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
      if (req.user?.role === 'ADMIN') return next();
      const tenantId = getTenantId(req);
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { workspaceId: true },
      });
      if (!tenant) return next(new AppError('Tenant bulunamadı.', 404));
      if (req.user?.workspaceId && tenant.workspaceId === req.user.workspaceId) return next();
      return next(new AppError('Bu tenant verisine erişiminiz yok.', 403));
    } catch (err) {
      return next(err);
    }
  };
}

export default { signToken, authenticate, checkRole, requireTenantAccess };
