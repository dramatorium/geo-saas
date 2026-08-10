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
import { authenticate, authenticateOnboarding, checkRole, requireTenantAccess, signToken } from '../middleware/auth.js';
import { AUTH_TOKEN_TYPES, issueAuthToken, consumeAuthToken } from '../services/authTokens.js';
import {
  register,
  login,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  deleteOwnAccount,
} from '../controllers/authController.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
import bcrypt from 'bcryptjs';
import env from '../config/env.js';

beforeEach(() => prisma.__reset());

function tokenFromLink(link) {
  const m = /token=([^&]+)/.exec(link || '');
  return m ? decodeURIComponent(m[1]) : null;
}

// Tüm kayıt alanları zorunlu → testlerde tam-geçerli gövde + override.
const REG = (o = {}) => ({ email: 'a@b.co', password: 'password123', name: 'Test User', workspaceName: 'Acme', sector: 'e-ticaret', website: 'https://x.com', phone: '+90 555 11 22', heardFrom: 'Google / arama', ...o });

async function registerAndVerify(email, password = 'password123') {
  const reg = mockRes();
  await register(mockReq({ body: REG({ email, password }) }), reg);
  await verifyEmail(mockReq({ body: { token: tokenFromLink(reg.body.verificationLink) } }), mockRes());
  return reg;
}

// ───────────── middleware ─────────────

test('authenticate accepts a valid Bearer token and sets req.user', async () => {
  const user = {
    id: 'u1',
    role: 'CLIENT',
    workspaceId: 'ws1',
    email: 'a@b.co',
    emailVerifiedAt: new Date(),
    sessionVersion: 0,
  };
  prisma.__seed('user', [user]);
  const token = signToken(user);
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

test('authenticate rejects a token belonging to an unverified user', async () => {
  const user = {
    id: 'unverified',
    role: 'CLIENT',
    workspaceId: 'ws1',
    email: 'unverified@b.co',
    emailVerifiedAt: null,
    sessionVersion: 0,
  };
  prisma.__seed('user', [user]);
  const token = signToken(user);
  const err = await runMiddleware(
    authenticate,
    mockReq({ headers: { authorization: `Bearer ${token}` } }),
    mockRes(),
  );
  assert.equal(err.statusCode, 403);
  assert.equal(err.details?.code, 'EMAIL_NOT_VERIFIED');
});

/* Kayıt→ödeme→kurulum sihirbazının yaşadığı yer. 08-10'da canlıda ölçülen kusur:
   global e-posta kapısı taze kayıt olan kullanıcıyı HER uçtan atıyordu, ödeme
   adımı dahil. Bu iki test o gevşetmeyi ve sınırını kilitliyor. */
test('authenticateOnboarding lets an unverified user through and flags them', async () => {
  const user = {
    id: 'unverified-onboard',
    role: 'CLIENT',
    workspaceId: 'ws1',
    email: 'yeni@b.co',
    emailVerifiedAt: null,
    sessionVersion: 0,
  };
  prisma.__seed('user', [user]);
  const req = mockReq({ headers: { authorization: `Bearer ${signToken(user)}` } });
  const err = await runMiddleware(authenticateOnboarding, req, mockRes());
  assert.equal(err, undefined);
  assert.equal(req.user.sub, 'unverified-onboard');
  assert.equal(req.user.emailVerified, false);
});

test('authenticateOnboarding still rejects a stale session', async () => {
  const user = {
    id: 'eski-oturum',
    role: 'CLIENT',
    workspaceId: 'ws1',
    email: 'eski@b.co',
    emailVerifiedAt: null,
    sessionVersion: 0,
  };
  const token = signToken(user);
  prisma.__seed('user', [{ ...user, sessionVersion: 1 }]);
  const err = await runMiddleware(
    authenticateOnboarding,
    mockReq({ headers: { authorization: `Bearer ${token}` } }),
    mockRes(),
  );
  assert.equal(err.statusCode, 401);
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

test('requireTenantAccess: slug ile çözer + req.params.id\'yi GERÇEK id\'ye yazar', async () => {
  prisma.__seed('tenant', [{ id: 't9', slug: 'acme-com', workspaceId: 'wsA' }]);
  const mw = requireTenantAccess((req) => req.params.id);
  // URL slug taşıyor:
  const req = mockReq({ params: { id: 'acme-com' }, user: { role: 'CLIENT', workspaceId: 'wsA' } });
  const err = await runMiddleware(mw, req, mockRes());
  assert.equal(err, undefined);                 // erişim verildi
  assert.equal(req.params.id, 't9');            // slug → gerçek id rewrite
  assert.equal(req.params.tenantId, 't9');
  // başka workspace slug ile bile giremez:
  const intruder = await runMiddleware(mw, mockReq({ params: { id: 'acme-com' }, user: { role: 'CLIENT', workspaceId: 'wsB' } }), mockRes());
  assert.equal(intruder.statusCode, 403);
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

test('register creates a FREE workspace + CLIENT admin without customer credits', async () => {
  const res = mockRes();
  await register(mockReq({ body: REG({ email: 'New@Geo.co' }) }), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.workspace.plan, 'FREE');
  assert.equal('credits' in res.body.workspace, false);
  assert.equal(res.body.user.role, 'CLIENT'); // not global ADMIN (no tenant leak)
  assert.equal(res.body.user.email, 'new@geo.co'); // normalized
});

test('register: ek kayıt alanlarını saklar (name/phone User; sector/website/heardFrom signupMeta)', async () => {
  const res = mockRes();
  await register(mockReq({ body: {
    email: 'ek@geo.co', password: 'password123', workspaceName: 'Acme',
    name: 'Ali Veli', phone: '+90 555 11 22', sector: 'e-ticaret', website: 'https://x.com', heardFrom: 'Google / arama',
  } }), res);
  assert.equal(res.statusCode, 201);
  const user = await prisma.user.findUnique({ where: { email: 'ek@geo.co' } });
  assert.equal(user.name, 'Ali Veli');
  assert.equal(user.phone, '+90 555 11 22');
  const ws = await prisma.workspace.findUnique({ where: { id: user.workspaceId } });
  assert.equal(ws.signupMeta.sector, 'e-ticaret');
  assert.equal(ws.signupMeta.website, 'https://x.com');
  assert.equal(ws.signupMeta.heardFrom, 'Google / arama');
});

test('register: hesap adımı minimal — ad soyad zorunlu, şirket/site/sektör opsiyonel (onboarding\'de gelir)', async () => {
  // ad soyad yoksa → reddet
  await assert.rejects(
    () => register(mockReq({ body: { email: 'min@geo.co', password: 'password123' } }), mockRes()),
    (e) => e.statusCode === 400 && e.details?.code === 'FIELDS_REQUIRED',
  );
  // ad soyad + email + şifre yeterli (şirket/site/sektör onboarding sihirbazında toplanır) → başarılı + otomatik giriş
  const ok = mockRes();
  await register(mockReq({ body: { email: 'min2@geo.co', password: 'password123', name: 'Ada Lovelace' } }), ok);
  assert.equal(ok.statusCode, 201);
  assert.ok(ok.body.token);
});

test('register rejects weak password and duplicate email', async () => {
  await assert.rejects(
    () => register(mockReq({ body: { email: 'x@y.co', password: 'short' } }), mockRes()),
    (e) => e.statusCode === 400,
  );
  await register(mockReq({ body: REG({ email: 'dup@y.co' }) }), mockRes());
  await assert.rejects(
    () => register(mockReq({ body: REG({ email: 'dup@y.co' }) }), mockRes()),
    (e) => e.statusCode === 409,
  );
});

test('login is non-blocking for unverified email and rejects wrong credentials', async () => {
  const reg = mockRes();
  await register(mockReq({ body: REG({ email: 'login@y.co' }) }), reg);
  // register = onboarding birleşik akışı: otomatik giriş (token döner), e-posta doğrulanmamış.
  assert.ok(reg.body.token, 'register should auto-login (return token)');
  assert.equal(reg.body.user.emailVerifiedAt, null);

  // Doğrulama NON-BLOCKING: doğrulanmamış kullanıcı yine girebilir, emailVerified:false bayrağıyla.
  const pending = mockRes();
  await login(mockReq({ body: { email: 'login@y.co', password: 'password123' } }), pending);
  assert.equal(pending.statusCode, 200);
  assert.ok(pending.body.token);
  assert.equal(pending.body.emailVerified, false);

  await verifyEmail(
    mockReq({ body: { token: tokenFromLink(reg.body.verificationLink) } }),
    mockRes(),
  );

  const ok = mockRes();
  await login(mockReq({ body: { email: 'login@y.co', password: 'password123' } }), ok);
  assert.equal(ok.statusCode, 200);
  assert.ok(ok.body.token);
  assert.equal(ok.body.emailVerified, true);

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
  await register(mockReq({ body: REG({ email: 'verify@y.co' }) }), reg);
  const token = tokenFromLink(reg.body.verificationLink);
  assert.ok(token, 'dev response should expose verification link');

  const res = mockRes();
  await verifyEmail(mockReq({ body: { token } }), res);
  assert.equal(res.body.verified, true);
  const user = await prisma.user.findUnique({ where: { email: 'verify@y.co' } });
  assert.ok(user.emailVerifiedAt);
});

test('resend verification is neutral and creates a usable token only for an unverified user', async () => {
  await register(mockReq({ body: REG({ email: 'resend@y.co' }) }), mockRes());

  const existing = mockRes();
  await resendVerification(mockReq({ body: { email: 'resend@y.co' } }), existing);
  const token = tokenFromLink(existing.body.verificationLink);
  assert.ok(token);

  const unknown = mockRes();
  await resendVerification(mockReq({ body: { email: 'unknown@y.co' } }), unknown);
  assert.equal(unknown.body.message, existing.body.message);
  assert.equal(unknown.body.verificationLink, undefined);

  await verifyEmail(mockReq({ body: { token } }), mockRes());
  const user = await prisma.user.findUnique({ where: { email: 'resend@y.co' } });
  assert.ok(user.emailVerifiedAt);
});

test('password reset lets the new password log in and invalidates existing JWTs', async () => {
  await registerAndVerify('reset@y.co');

  const initialLogin = mockRes();
  await login(mockReq({ body: { email: 'reset@y.co', password: 'password123' } }), initialLogin);
  const oldToken = initialLogin.body.token;

  const forgot = mockRes();
  await forgotPassword(mockReq({ body: { email: 'reset@y.co' } }), forgot);
  const token = tokenFromLink(forgot.body.resetLink);
  assert.ok(token);

  await resetPassword(mockReq({ body: { token, password: 'brandnew123' } }), mockRes());

  const authError = await runMiddleware(
    authenticate,
    mockReq({ headers: { authorization: `Bearer ${oldToken}` } }),
    mockRes(),
  );
  assert.equal(authError.statusCode, 401);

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

// ───────────── bcrypt cost (#5 sertleştirme) ─────────────

test('yeni parola hash\'i yapılandırılmış BCRYPT_COST ile üretilir', async () => {
  await registerAndVerify('cost@geo.co', 'password123');
  const user = await prisma.user.findUnique({ where: { email: 'cost@geo.co' } });
  assert.equal(bcrypt.getRounds(user.password), env.BCRYPT_COST); // testte 10
});

test('login: düşük-cost hash girişte BCRYPT_COST\'a yeniden hash\'lenir (şeffaf yükseltme)', async () => {
  // Eski cost-8 hash (test cost 10'dan düşük) ile doğrulanmış kullanıcı.
  const legacyHash = bcrypt.hashSync('password123', 8);
  prisma.__seed('user', [{
    id: 'u-legacy', email: 'legacy@geo.co', password: legacyHash,
    role: 'CLIENT', workspaceId: 'ws1', emailVerifiedAt: new Date(), sessionVersion: 0,
  }]);
  assert.equal(bcrypt.getRounds(legacyHash), 8);

  const res = mockRes();
  await login(mockReq({ body: { email: 'legacy@geo.co', password: 'password123' } }), res);
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token); // giriş başarılı

  // Stored hash artık BCRYPT_COST'a (testte 10) yükseltilmiş.
  const user = await prisma.user.findUnique({ where: { id: 'u-legacy' } });
  assert.equal(bcrypt.getRounds(user.password), env.BCRYPT_COST);
  // Yine de aynı parola doğrular.
  assert.ok(bcrypt.compareSync('password123', user.password));
});

// ───────────── kendi hesabını silme (#16, KVKK self-servis) ─────────────

function seedUserWithPw(over = {}) {
  prisma.__seed('user', [{
    id: 'self1', email: 'self@x.co', password: bcrypt.hashSync('password123', 10),
    role: 'CLIENT', workspaceId: 'ws-self', emailVerifiedAt: new Date(), sessionVersion: 0, ...over,
  }]);
}

test('deleteOwnAccount: yanlış/eksik parola → 401', async () => {
  seedUserWithPw();
  await assert.rejects(
    () => deleteOwnAccount(mockReq({ user: { sub: 'self1' }, body: { password: 'yanlış' } }), mockRes()),
    (e) => e.statusCode === 401,
  );
  await assert.rejects(
    () => deleteOwnAccount(mockReq({ user: { sub: 'self1' }, body: {} }), mockRes()),
    (e) => e.statusCode === 401,
  );
  assert.ok(await prisma.user.findUnique({ where: { id: 'self1' } })); // silinmedi
});

test('deleteOwnAccount: tek kullanıcı → user + workspace + tenant verisi silinir (KVKK)', async () => {
  seedUserWithPw();
  prisma.__seed('workspace', [{ id: 'ws-self', name: 'W', plan: 'FREE' }]);
  prisma.__seed('tenant', [{ id: 'tn-self', workspaceId: 'ws-self', name: 'Site', url: 'https://s.com' }]);

  const res = mockRes();
  await deleteOwnAccount(mockReq({ user: { sub: 'self1' }, body: { password: 'password123' } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.workspaceDeleted, true);
  assert.equal(await prisma.user.findUnique({ where: { id: 'self1' } }), null);
  assert.equal(await prisma.workspace.findUnique({ where: { id: 'ws-self' } }), null);
  assert.equal(prisma.tenant.rows.length, 0); // tenant'lar açıkça silindi
});

test('deleteOwnAccount: paylaşılan workspace → yalnız kullanıcı silinir, workspace+veri kalır', async () => {
  seedUserWithPw();
  prisma.__seed('user', [{ id: 'other', email: 'o@x.co', password: 'x', role: 'CLIENT', workspaceId: 'ws-self', sessionVersion: 0 }]);
  prisma.__seed('workspace', [{ id: 'ws-self', name: 'W', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: 'tn-self', workspaceId: 'ws-self', name: 'Site', url: 'https://s.com' }]);

  const res = mockRes();
  await deleteOwnAccount(mockReq({ user: { sub: 'self1' }, body: { password: 'password123' } }), res);
  assert.equal(res.body.workspaceDeleted, false);
  assert.equal(await prisma.user.findUnique({ where: { id: 'self1' } }), null); // sadece self gitti
  assert.ok(await prisma.workspace.findUnique({ where: { id: 'ws-self' } })); // workspace kaldı
  assert.ok(await prisma.user.findUnique({ where: { id: 'other' } })); // diğer kullanıcı kaldı
  assert.equal(prisma.tenant.rows.length, 1); // paylaşılan veri korundu
});

test('deleteOwnAccount: son ADMIN kendini silemez → 400', async () => {
  seedUserWithPw({ id: 'admin1', role: 'ADMIN', workspaceId: null });
  await assert.rejects(
    () => deleteOwnAccount(mockReq({ user: { sub: 'admin1' }, body: { password: 'password123' } }), mockRes()),
    (e) => e.statusCode === 400 && /son admin/i.test(e.message),
  );
  assert.ok(await prisma.user.findUnique({ where: { id: 'admin1' } }));
});
