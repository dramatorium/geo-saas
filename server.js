/**
 * Server Entry Point
 *
 * Boots the Express application:
 *   1. Validates configuration (throws on invalid env).
 *   2. Installs process-level error guards.
 *   3. Wires JSON parsing, static /public serving, and the API router.
 *   4. Appends the 404 + global error handlers LAST in the stack.
 *   5. Binds to PORT and logs a successful boot.
 */

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

import env, { reportConfig } from './config/env.js';
import apiRouter from './routes/api.js';
import edgeRouter from './routes/edge.js';
import tenantsRouter from './routes/tenants.js';
import dashboardRouter from './routes/dashboard.js';
import authRouter from './routes/auth.js';
import healthRouter from './routes/health.js';
import insightsRouter from './routes/insights.js';
import billingRouter from './routes/billing.js';
import adminRouter from './routes/admin.js';
import gscRouter from './routes/gsc.js';
import {
  errorHandler,
  notFoundHandler,
  registerProcessGuards,
} from './middleware/errorHandler.js';
import securityHeaders from './middleware/securityHeaders.js';
import { initSentry } from './services/observability/sentry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Configuration validation already ran on import; report the result.
reportConfig();

// 1b. Hata izleme (Sentry) — DSN yoksa no-op.
initSentry('api');

// 2. Catch errors that escape Express entirely.
registerProcessGuards();

const app = express();

// Caddy reverse-proxy'sinin (1 hop) arkasındayız: gerçek istemci IP'sini
// X-Forwarded-For'dan al. Yoksa req.ip = Caddy IP olur → IP-tabanlı rate limit
// (login/audit brute-force) tüm istekleri tek anahtara toplar (bozuk/bypass).
app.set('trust proxy', 1);

// Güvenlik başlıkları (helmet) — clickjacking/nosniff/HSTS vb. EN ÖNCE uygula.
app.use(securityHeaders);

// 3. Core middleware.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Public landing / free-scan lead magnet at root; dashboard lives at /app.html.
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/verify-email', (req, res) => {
  const token = typeof req.query?.token === 'string' ? req.query.token : '';
  res.redirect(302, `/app.html#/verify-email${token ? `?token=${encodeURIComponent(token)}` : ''}`);
});
app.get('/reset-password', (req, res) => {
  const token = typeof req.query?.token === 'string' ? req.query.token : '';
  res.redirect(302, `/app.html#/reset-password${token ? `?token=${encodeURIComponent(token)}` : ''}`);
});
// Temiz/paylaşılabilir URL'ler -> SPA hash route'larına yönlendir (yasal + rehber).
app.get('/sozlesme', (_req, res) => res.redirect(302, '/app.html#/sozlesme'));
app.get('/rehber', (_req, res) => res.redirect(302, '/app.html#/rehber'));
app.use(express.static(path.join(__dirname, 'public')));

// API routes (specific mounts first, generic /api last).
app.use('/api/v1/health', healthRouter);
app.use('/api/v1/insights', insightsRouter);
app.use('/api/v1/billing', billingRouter);
app.use('/api/v1/gsc', gscRouter);
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);
app.use('/api/edge', edgeRouter);
app.use('/api/v1/edge', edgeRouter);
app.use('/api/tenants', tenantsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api', apiRouter);

// 4. Terminal handlers — must be registered last.
app.use(notFoundHandler);
app.use(errorHandler);

// 5. Bind and listen.
const server = app.listen(env.PORT, () => {
  /* eslint-disable no-console */
  console.log('────────────────────────────────────────────');
  console.log(` GEO SaaS server booted successfully`);
  console.log(`   Environment : ${env.NODE_ENV}`);
  console.log(`   Listening   : http://localhost:${env.PORT}`);
  console.log(`   Dashboard   : http://localhost:${env.PORT}/app.html`);
  console.log(`   API base    : http://localhost:${env.PORT}/api`);
  console.log('────────────────────────────────────────────');
  /* eslint-enable no-console */
});

// Graceful shutdown.
['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => {
    /* eslint-disable-next-line no-console */
    console.log(`\n[${signal}] Shutting down gracefully...`);
    server.close(() => process.exit(0));
  });
});

export default app;
