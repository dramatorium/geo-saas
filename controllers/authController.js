/**
 * Auth Controller — login + (admin) kullanıcı oluşturma.
 */

import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import logger from '../services/logger.js';

/** POST /api/auth/login  { email, password } */
export async function login(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    throw new AppError('email ve password gerekli.', 400);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new AppError('Geçersiz kimlik bilgileri.', 401);
  }

  const token = signToken(user);
  logger.info('[auth] login', { userId: user.id, role: user.role });
  res.status(200).json({ error: false, token, role: user.role, workspaceId: user.workspaceId });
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

export default { login, createUser };
