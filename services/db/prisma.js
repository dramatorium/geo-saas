/**
 * Prisma Client Singleton.
 *
 * Tüm uygulama (API + worker süreçleri) tek bir bağlantı havuzu üzerinden
 * konuşur. Geliştirmede hot-reload sırasında çoklu istemci açılmasını önler.
 */

import { PrismaClient } from '@prisma/client';
import env from '../../config/env.js';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__geoPrisma__ ||
  new PrismaClient({ log: ['warn', 'error'] });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.__geoPrisma__ = prisma;
}

export default prisma;
