/**
 * Refresh token rotasyonu + reuse-tespiti (fake DB). Güvenlik #3: kısa access
 * JWT'yi yenileyen rotasyonlu refresh token; rotated token reuse = hırsızlık →
 * aile iptal + sessionVersion bump. services/auth/refreshTokens.js.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeUserRefreshTokens,
  revokeRefreshFamily,
  hashRefreshToken,
} from '../services/auth/refreshTokens.js';

const U = 'user_refresh_1';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('user', [{ id: U, email: 'r@x.com', role: 'CLIENT', sessionVersion: 0, emailVerifiedAt: new Date() }]);
});

test('issueRefreshToken: hash saklanır (ham değil), aile + expiry yazılır', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  assert.ok(rawToken && family);
  const rows = prisma.refreshToken.rows;
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].tokenHash, rawToken); // ham saklanmaz
  assert.equal(rows[0].tokenHash, hashRefreshToken(rawToken));
  assert.equal(rows[0].userId, U);
  assert.ok(rows[0].expiresAt > new Date());
});

test('rotateRefreshToken: geçerli token → yeni token, eski rotated, aynı aile', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  const out = await rotateRefreshToken(rawToken);

  assert.equal(out.userId, U);
  assert.equal(out.family, family);
  assert.notEqual(out.rawToken, rawToken); // yeni ham token
  // Eski satır rotated; yeni satır aktif.
  const old = prisma.refreshToken.rows.find((r) => r.tokenHash === hashRefreshToken(rawToken));
  assert.ok(old.rotatedAt);
  const fresh = prisma.refreshToken.rows.find((r) => r.tokenHash === hashRefreshToken(out.rawToken));
  assert.ok(fresh && !fresh.rotatedAt && !fresh.revokedAt);
  assert.equal(fresh.family, family);
});

test('rotateRefreshToken: rotated token REUSE → hırsızlık (aile iptal + sessionVersion bump + 401)', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  await rotateRefreshToken(rawToken); // 1. kullanım (artık rotated)

  await assert.rejects(
    () => rotateRefreshToken(rawToken), // aynı ham token tekrar
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_REUSE',
  );

  // Ailenin tüm satırları iptal edilmiş olmalı (eski + reuse'da üretilen yeni).
  const familyRows = prisma.refreshToken.rows.filter((r) => r.family === family);
  assert.ok(familyRows.length >= 2);
  assert.ok(familyRows.every((r) => r.revokedAt));
  // Access JWT'leri de düşsün diye sessionVersion artmış olmalı.
  const user = await prisma.user.findUnique({ where: { id: U } });
  assert.equal(user.sessionVersion, 1);
});

test('rotateRefreshToken: süresi dolmuş → 401 REFRESH_EXPIRED', async () => {
  const { rawToken } = await issueRefreshToken(U);
  // Satırı geçmişe çek.
  const row = prisma.refreshToken.rows[0];
  row.expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () => rotateRefreshToken(rawToken),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_EXPIRED',
  );
});

test('rotateRefreshToken: iptal edilmiş → 401 REFRESH_REVOKED', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  await revokeRefreshFamily(family);
  await assert.rejects(
    () => rotateRefreshToken(rawToken),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_REVOKED',
  );
});

test('rotateRefreshToken: bilinmeyen token → 401 REFRESH_INVALID', async () => {
  await assert.rejects(
    () => rotateRefreshToken('bilinmeyen-token'),
    (err) => err.statusCode === 401 && err.details?.code === 'REFRESH_INVALID',
  );
});

test('revokeUserRefreshTokens: kullanıcının tüm aktif token\'larını iptal eder', async () => {
  await issueRefreshToken(U);
  await issueRefreshToken(U); // iki ayrı aile (iki cihaz)
  const count = await revokeUserRefreshTokens(U);
  assert.equal(count, 2);
  assert.ok(prisma.refreshToken.rows.every((r) => r.revokedAt));
  // İptal sonrası hiçbiri rotate edilemez.
  const active = prisma.refreshToken.rows[0];
  await assert.rejects(() => rotateRefreshToken('x'), (e) => e.statusCode === 401);
});

/* ────────────────────────────────────────────────────────────────────────
   ATOMİK ROTATE GUARD'IN YARIŞI

   ⚠️⚠️ NEDEN EKLENDİ (2026-08-28 mutasyon kampanyası). Yukarıdaki yedi test
      mutlu yol + SIRALI hata dallarını kapsıyordu; guard'ın var oluş sebebi olan
      EŞZAMANLI çağrı hiç sınanmamıştı. Ölçülen mutasyon:
        services/auth/refreshTokens.js:98
        -  if (rotated.count !== 1) throw ...
        +  if (false) throw ...
      Süit 3246/3246 YEŞİL kaldı.

   ⚠️⚠️ NEDEN AĞIR: aynı ham token'la gelen iki eşzamanlı istek `findUnique`ta
      İKİSİ DE `rotatedAt: null` görüyor; koşullu `updateMany` yalnız birinde
      `count: 1` dönüyor. Guard düşerse KAYBEDEN koşu da `issueRefreshToken`
      çağırıyor ve tek sızmış token AYNI ailede İKİ canlı oturuma çatallanıyor.
      Bu, hırsızlık savunmasının tamamını sessizce deliyor: reuse-tespiti
      "rotated bir token TEKRAR geldi" varsayımına dayanıyor, ama çatallanmada
      hırsızın elinde HİÇ kullanılmamış, taze bir token oluyor.

   ⚠️ AYNI HATA SINIFI bu depoda bir kez daha çıktı: "tek yedek kod iki oturum
      açabiliyordu" (services/auth/ikiAsamali.js, oku-değiştir-yaz). Desen
      `test/ariza-idempotency.test.js`ten alındı.

   ⚠️ DÜZENEK NOTU: `test/helpers/fakePrisma.js` `findUnique`ta satırı KLONLUYOR,
      yani iki koşu gerçekten kendi anlık görüntüsüyle ilerliyor ve yarış gerçek
      Postgres'teki gibi kuruluyor. Klonlama kalkarsa ikinci koşu REUSE dalına
      düşer ve bu test yanlış şeyi ölçmeye başlar.
   ──────────────────────────────────────────────────────────────────────── */

test('⚠️⚠️ EŞZAMANLI iki yenileme: TAM OLARAK biri kazanıyor, aile ÇATALLANMIYOR', async () => {
  const { rawToken, family } = await issueRefreshToken(U);

  const sonuclar = await Promise.allSettled([
    rotateRefreshToken(rawToken),
    rotateRefreshToken(rawToken),
  ]);

  const kazanan = sonuclar.filter((s) => s.status === 'fulfilled');
  const kaybeden = sonuclar.filter((s) => s.status === 'rejected');

  assert.equal(kazanan.length, 1,
    `eşzamanlı yenileme ${kazanan.length} kez başarılı oldu; tek sızmış token birden çok oturuma çatallanıyor`);
  assert.equal(kaybeden.length, 1);
  assert.equal(kaybeden[0].reason.statusCode, 401);
  assert.equal(kaybeden[0].reason.details?.code, 'REFRESH_INVALID',
    'yarışı kaybeden koşu 401 REFRESH_INVALID almalı (guard`ın kendi kodu)');

  /* ⚠️ ASIL ÖLÇÜM BURADA: 401 dönmesi yetmez, YENİ SATIR ÜRETİLMEMİŞ olmalı.
     Guard düşerse kaybeden koşu da `issueRefreshToken` çağırır ve ailede
     ikinci bir canlı satır doğar. */
  const aile = prisma.refreshToken.rows.filter((r) => r.family === family);
  assert.equal(aile.length, 2, `ailede ${aile.length} satır var; beklenen 2 (eski rotated + TEK yeni)`);

  const canli = aile.filter((r) => !r.rotatedAt && !r.revokedAt);
  assert.equal(canli.length, 1, `ailede ${canli.length} canlı token var; tek sızmış token iki oturuma çatalladı`);
  assert.equal(canli[0].tokenHash, hashRefreshToken(kazanan[0].value.rawToken),
    'hayatta kalan satır kazananın döndürdüğü token değil');

  const eski = aile.find((r) => r.tokenHash === hashRefreshToken(rawToken));
  assert.ok(eski.rotatedAt, 'eski satır rotated damgası almamış');

  /* ⚠️ Yarış HIRSIZLIK DEĞİL: aynı istemcinin iki isteği olabilir (ağ tekrarı,
     iki sekme). Aileyi iptal edip kullanıcıyı atmıyoruz. */
  const user = await prisma.user.findUnique({ where: { id: U } });
  assert.equal(user.sessionVersion, 0, 'yarış hırsızlık sayıldı ve kullanıcı oturumları düşürüldü');
});

test('⚠️⚠️ yarıştan sonra REUSE tespiti hâlâ çalışıyor (savunma delinmedi)', async () => {
  const { rawToken, family } = await issueRefreshToken(U);
  await Promise.allSettled([rotateRefreshToken(rawToken), rotateRefreshToken(rawToken)]);

  /* Sızmış ham token üçüncü kez geliyor: artık rotated, yani hırsızlık yanıtı. */
  await assert.rejects(
    () => rotateRefreshToken(rawToken),
    (err) => {
      assert.equal(err.statusCode, 401);
      assert.equal(err.details?.code, 'REFRESH_REUSE', 'yarış sonrası reuse tespiti susmuş');
      return true;
    },
  );

  const aile = prisma.refreshToken.rows.filter((r) => r.family === family);
  assert.ok(aile.every((r) => r.revokedAt), 'hırsızlık yanıtında ailenin tamamı iptal edilmedi');
  const user = await prisma.user.findUnique({ where: { id: U } });
  assert.equal(user.sessionVersion, 1, 'access JWT`leri düşüren sessionVersion artışı yok');
});
