/**
 * Test bootstrap — loaded via `node --test --import ./test/setup.js`.
 *
 * Runs BEFORE any test file's import graph is evaluated, so it can:
 *   1. Pin a deterministic test environment (config/env.js reads these; dotenv
 *      does not override already-set vars, so these win over a local .env).
 *   2. Install the in-memory fake Prisma on `globalThis.__geoPrisma__` so the
 *      app's Prisma singleton (services/db/prisma.js) transparently uses it —
 *      no real database connection is ever opened.
 *
 * Tests import the app's prisma singleton normally and call `prisma.__reset()`
 * / `prisma.__seed()` (added by the fake) for per-test isolation.
 */

import { createFakePrisma } from './helpers/fakePrisma.js';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.LOG_LEVEL = 'error'; // keep winston quiet during tests
process.env.JWT_SECRET = 'test-jwt-secret-please-change-32chars';
process.env.JWT_TTL = '1h';
// Testlerde bcrypt maliyetini düşük tut (prod 12; cost 12 her hash'i ~4x yavaşlatır).
process.env.BCRYPT_COST = '10';
process.env.HEALTH_CHECK_TOKEN = 'test-health-check-token-please-change';
process.env.AUTH_PUBLIC_BASE_URL = 'http://localhost:3000';
// Sahte-e-posta API katmanını testte KAPAT → register testleri ağsız kalsın
// (API katmanı email-guard biriminde enjekte fetchFn ile ayrıca test edilir).
process.env.EMAIL_DISPOSABLE_API = 'false';
process.env.IYZICO_API_KEY = 'test-iyzico-api-key';
process.env.IYZICO_SECRET = 'test-iyzico-secret';
process.env.IYZICO_MERCHANT_ID = 'test-merchant-id';
process.env.IYZICO_SEO_GIRIS_PLAN_REFERENCE = 'test-seo-giris';
process.env.IYZICO_SEO_LISTE_PLAN_REFERENCE = 'test-seo-liste';
process.env.IYZICO_AI_GIRIS_PLAN_REFERENCE = 'test-ai-giris';
process.env.IYZICO_AI_LISTE_PLAN_REFERENCE = 'test-ai-liste';
process.env.IYZICO_KURUMSAL_GIRIS_PLAN_REFERENCE = 'test-kurumsal-giris';
process.env.IYZICO_KURUMSAL_LISTE_PLAN_REFERENCE = 'test-kurumsal-liste';

// Blank out any secrets a local .env carries. We assign '' (not delete) because
// config/env.js calls dotenv.config(), which would repopulate a deleted key
// from the .env file — but it never overrides a key already present in
// process.env. An empty value reads as "missing" in env.js, so the mailer uses
// its safe log fallback and citation engines stay unavailable (no live LLM
// calls, no "fake score" surprises). This keeps the suite hermetic.
for (const key of [
  'MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM',
  'GEMINI_API_KEY', 'OPENAI_API_KEY', 'PERPLEXITY_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_PLACES_API_KEY',
  'SERPAPI_KEY', 'RENDER_SERVICE_URL',
]) {
  process.env[key] = '';
}
process.env.CITATION_ENGINES = 'auto';

/* Sır şifreleme anahtarı (services/crypto/secretBox.js).
   ⚠️ BOŞ BIRAKILAMAZ, yukarıdaki listeden bilerek AYRI: bu anahtar bir DIŞ
      SERVİSE erişim vermiyor, yalnız yerel AES-256-GCM anahtarını türetiyor.
      Boş kalırsa `isEncryptionConfigured()` false döner ve connector kurulumu
      (services/connectors/installations.js) sırrı düz saklamak yerine bilerek
      REDDEDER — yani şifreleme yolunu test eden her senaryo, gerçek bir hatayı
      değil eksik test yapılandırmasını ölçerdi. Değer testlere özgü ve sahte. */
process.env.GSC_TOKEN_ENC_KEY = 'test-secret-box-key-please-change-32chars';

globalThis.__geoPrisma__ = createFakePrisma();
