/**
 * Authentication & RBAC.
 *   - middleware/auth.js     : authenticate, checkRole, requireTenantAccess
 *   - services/authTokens.js : single-use, expiring verify/reset tokens
 *   - controllers/authController.js : register / login / verify / reset flows
 *
 * Runs against the in-memory fake Prisma; the mailer uses its safe log fallback
 * (no SMTP configured in test/setup.js), so signup never blocks on email.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { authenticate, checkRole, requireTenantAccess, signToken } from '../middleware/auth.js';
import { AUTH_TOKEN_TYPES, issueAuthToken, consumeAuthToken } from '../services/authTokens.js';
import { register, login, verifyEmail, forgotPassword, resetPassword } from '../controllers/authController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

beforeEach(() => prisma.__reset());

function tokenFromLink(link) {
  const m = /token=([^&]+)/.exec(link || '');
  return m ? decodeURIComponent(m[1]) : null;
}

// ───────────── middleware ─────────────

test('authenticate accepts a valid Bearer token and sets req.user', async () => {
  const token = signToken({ id: 'u1', role: 'CLIENT', workspaceId: 'ws1', email: 'a@b.co' });
  const req = mockReq({ headers: { authorization: `Bearer ${token}` } });
  const err = await runMiddleware(authenticate, req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.user.sub, 'u1');
});

test('authenticate rejects missing and malformed tokens with 401', async () => {
  const noHeader = await runMiddleware(authenticate, mockReq({ headers: {} }), mockRes());
  assert.equal(noHeader.statusCode, 401);
  const bad = await runMiddleware(authenticate, mockReq({ headers: { authorization: 'Bearer garbage' } }), mockRes());
  assert.equal(bad.statusCode, 401);
});

test('checkRole enforces allowed roles', async () => {
  const ok = await runMiddleware(checkRole(['ADMIN']), mockReq({ user: { role: 'ADMIN' } }), mockRes());
  assert.equal(ok, undefined);
  const denied = await runMiddleware(checkRole(['ADMIN']), mockReq({ user: { role: 'CLIENT' } }), mockRes());
  assert.equal(denied.statusCode, 403);
});

test('requireTenantAccess: ADMIN sees everything; CLIENT only its own workspace', async () => {
  prisma.__seed('tenant', [{ id: 't1', workspaceId: 'wsA' }]);
  const mw = requireTenantAccess((req) => req.params.id);

  const admin = await runMiddleware(mw, mockReq({ params: { id: 't1' }, user: { role: 'ADMIN' } }), mockRes());
  assert.equal(admin, undefined);

  const owner = await runMiddleware(mw, mockReq({ params: { id: 't1' }, user: { role: 'CLIENT', workspaceId: 'wsA' } }), mockRes());
  assert.equal(owner, undefined);

  const intruder = await runMiddleware(mw, mockReq({ params: { id: 't1' }, user: { role: 'CLIENT', workspaceId: 'wsB' } }), mockRes());
  assert.equal(intruder.statusCode, 403);

  const missing = await runMiddleware(mw, mockReq({ params: { id: 'nope' }, user: { role: 'CLIENT', workspaceId: 'wsA' } }), mockRes());
  assert.equal(missing.statusCode, 404);
});

// ───────────── auth tokens ─────────────

test('auth token is single-use', async () => {
  const { rawToken } = await issueAuthToken('u1', AUTH_TOKEN_TYPES.VERIFY_EMAIL, 60);
  const record = await consumeAuthToken(rawToken, AUTH_TOKEN_TYPES.VERIFY_EMAIL);
  assert.equal(record.userId, 'u1');
  await assert.rejects(() => consumeAuthToken(rawToken, AUTH_TOKEN_TYPES.VERIFY_EMAIL), /kullanılmış/);
});

test('expired auth token is rejected', async () => {
  const { rawToken } = await issueAuthToken('u1', AUTH_TOKEN_TYPES.RESET_PASSWORD, -1);
  await assert.rejects(() => consumeAuthToken(rawToken, AUTH_TOKEN_TYPES.RESET_PASSWORD), /süresi dolmuş/);
});

test('wrong token type is rejected', async () => {
  const { rawToken } = await issueAuthToken('u1', AUTH_TOKEN_TYPES.VERIFY_EMAIL, 60);
  await assert.rejects(() => consumeAuthToken(rawToken, AUTH_TOKEN_TYPES.RESET_PASSWORD), /Geçersiz token/);
});

// ───────────── register / login flow ─────────────

test('register creates a FREE workspace + CLIENT admin with starter credits', async () => {
  const res = mockRes();
  await register(mockReq({ body: { email: 'New@Geo.co', password: 'password123' } }), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.workspace.plan, 'FREE');
  assert.equal(res.body.workspace.credits, 20);
  assert.equal(res.body.user.role, 'CLIENT'); // not global ADMIN (no tenant leak)
  assert.equal(res.body.user.email, 'new@geo.co'); // normalized
});

test('register rejects weak password and duplicate email', async () => {
  await assert.rejects(
    () => register(mockReq({ body: { email: 'x@y.co', password: 'short' } }), mockRes()),
    (e) => e.statusCode === 400,
  );
  await register(mockReq({ body: { email: 'dup@y.co', password: 'password123' } }), mockRes());
  await assert.rejects(
    () => register(mockReq({ body: { email: 'dup@y.co', password: 'password123' } }), mockRes()),
    (e) => e.statusCode === 409,
  );
});

test('login succeeds with correct creds and fails with wrong ones', async () => {
  await register(mockReq({ body: { email: 'login@y.co', password: 'password123' } }), mockRes());

  const ok = mockRes();
  await login(mockReq({ body: { email: 'login@y.co', password: 'password123' } }), ok);
  assert.equal(ok.statusCode, 200);
  assert.ok(ok.body.token);

  await assert.rejects(
    () => login(mockReq({ body: { email: 'login@y.co', password: 'wrong' } }), mockRes()),
    (e) => e.statusCode === 401,
  );
  await assert.rejects(
    () => login(mockReq({ body: { email: 'ghost@y.co', password: 'password123' } }), mockRes()),
    (e) => e.statusCode === 401,
  );
});

test('email verification flow: register -> verify marks emailVerifiedAt', async () => {
  const reg = mockRes();
  await register(mockReq({ body: { email: 'verify@y.co', password: 'password123' } }), reg);
  const token = tokenFromLink(reg.body.verificationLink);
  assert.ok(token, 'dev response should expose verification link');

  const res = mockRes();
  await verifyEmail(mockReq({ body: { token } }), res);
  assert.equal(res.body.verified, true);
  const user = await prisma.user.findUnique({ where: { email: 'verify@y.co' } });
  assert.ok(user.emailVerifiedAt);
});

test('password reset flow: forgot -> reset lets the new password log in', async () => {
  await register(mockReq({ body: { email: 'reset@y.co', password: 'password123' } }), mockRes());

  const forgot = mockRes();
  await forgotPassword(mockReq({ body: { email: 'reset@y.co' } }), forgot);
  const token = tokenFromLink(forgot.body.resetLink);
  assert.ok(token);

  await resetPassword(mockReq({ body: { token, password: 'brandnew123' } }), mockRes());

  const ok = mockRes();
  await login(mockReq({ body: { email: 'reset@y.co', password: 'brandnew123' } }), ok);
  assert.equal(ok.statusCode, 200);
});

test('forgot-password does not reveal whether an email exists', async () => {
  const res = mockRes();
  await forgotPassword(mockReq({ body: { email: 'nobody@y.co' } }), res);
  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /kayıtlıysa/); // neutral message
  assert.equal(res.body.resetLink, undefined); // no token for a non-user
});
