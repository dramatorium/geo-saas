/**
 * HESAP YASAĞI: kapıların hepsi gerçekten kapalı mı.
 *
 * ⚠️⚠️ NEDEN BU KADAR ÇOK KAPI. Oturum BEŞ yerden doğuyor ya da uzuyor:
 *    her istekteki `authenticate`, parola girişi, oturum yenileme ve iki
 *    Google ucu. Bu depoda tam bu sınıftan ölçülmüş bir hata var: 2FA kapısı
 *    Google akışına eklenmemişti ve TOTP'li kullanıcı "Google ile devam et"
 *    diyerek ikinci adımı atlıyordu. Yasağın aynı şekilde delinmesi daha
 *    pahalı olurdu, o yüzden her kapı ayrı ayrı sınanıyor.
 *
 * ⚠️ Google uçları KAYNAKTAN sınanıyor, çağrılarak değil: o akış OAuth state,
 *    çerez ve önbellek bileti istiyor ve buradaki soru "kapı var mı",
 *    "OAuth doğru mu" değil. Kapının davranışı (403 + kod) parola yolunda
 *    çağrılarak ölçülüyor; ikisi aynı yardımcıyı kullanıyor.
 */

import { after, before, beforeEach, test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';
import { login, refresh } from '../controllers/authController.js';
import { banUser, unbanUser } from '../controllers/adminController.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { yasakliMi, yasakMetni, YASAK_ALANLARI } from '../services/auth/hesapYasagi.js';
import { issueRefreshToken } from '../services/auth/refreshTokens.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

const ADMIN = 'admin-1';
const KURBAN = 'user-1';
const PAROLA = 'DogruParola123!';
let hash;

before(async () => { hash = await bcrypt.hash(PAROLA, 4); });

beforeEach(() => { prisma.__reset(); });
after(() => { connection.disconnect(); cacheConnection.disconnect(); });

function kullanicilar({ banned = null, reason = null } = {}) {
  prisma.__seed('user', [
    { id: ADMIN, email: 'admin@okamihub.com', role: 'ADMIN', password: hash, sessionVersion: 0, emailVerifiedAt: new Date() },
    { id: KURBAN, email: 'kurban@firma.com', role: 'CLIENT', password: hash, sessionVersion: 0,
      emailVerifiedAt: new Date(), workspaceId: 'ws-1', bannedAt: banned, banReason: reason },
  ]);
}

describe('kural', () => {
  test('tek ölçüt `bannedAt`', () => {
    assert.equal(yasakliMi({ bannedAt: new Date() }), true);
    assert.equal(yasakliMi({ bannedAt: null }), false);
    assert.equal(yasakliMi({}), false);
    assert.equal(yasakliMi(null), false);
    /* ⚠️ Alan HİÇ seçilmemişse (`undefined`) de `false`: bu yüzden kapıların
       `select`i ayrıca sınanıyor, yoksa yasak sessizce çalışmaz. */
    assert.equal(yasakliMi({ bannedAt: undefined }), false);
  });

  test('gerekçe varsa metne giriyor, yoksa genel metin', () => {
    assert.match(yasakMetni({ banReason: 'spam' }), /spam/);
    assert.doesNotMatch(yasakMetni({ banReason: '' }), /Gerekçe/);
  });
});

describe('giriş kapısı', () => {
  test('yasaklı hesap DOĞRU parolayla giremiyor (403, token yok)', async () => {
    kullanicilar({ banned: new Date(), reason: 'kötüye kullanım' });
    const res = mockRes();
    await assert.rejects(
      login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA } }), res),
      (err) => err.statusCode === 403 && err.details?.code === 'ACCOUNT_BANNED'
        && /kötüye kullanım/.test(err.message),
    );
    assert.equal(res.body, undefined, 'yasaklı hesaba token dönmüş');
  });

  test('yasak kapısı PAROLADAN SONRA: yanlış parolada yasak sızmıyor', async () => {
    /* ⚠️ Bu iddia hesap sayımını (enumeration) koruyor: yanlış parolayla
       gelen biri "askıya alındı" cevabını görürse hesabın VAR olduğunu
       öğrenir. Kapı sırası değişirse burası kırmızıya döner. */
    kullanicilar({ banned: new Date(), reason: 'kötüye kullanım' });
    await assert.rejects(
      login(mockReq({ body: { email: 'kurban@firma.com', password: 'yanlis' } }), mockRes()),
      (err) => err.statusCode === 401 && /geçersiz kimlik/i.test(err.message),
    );
  });

  test('yasaksız hesap normal giriyor (kapı fazla kapatmıyor)', async () => {
    kullanicilar();
    const res = mockRes();
    await login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA } }), res);
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.token, 'temiz hesaba token verilmedi');
  });
});

describe('her istekteki kapı', () => {
  test('geçerli token + yasaklı hesap → 403 ACCOUNT_BANNED', async () => {
    kullanicilar({ banned: new Date(), reason: 'ödeme geri çekildi' });
    const token = signToken({ id: KURBAN, role: 'CLIENT', workspaceId: 'ws-1', email: 'kurban@firma.com', sessionVersion: 0 });
    const err = await runMiddleware(authenticate,
      mockReq({ headers: { authorization: `Bearer ${token}` } }), mockRes());
    assert.ok(err, 'yasaklı hesap kapıdan geçti');
    assert.equal(err.statusCode, 403);
    assert.equal(err.details?.code, 'ACCOUNT_BANNED');
  });

  test('yasaksız hesap geçiyor', async () => {
    kullanicilar();
    const token = signToken({ id: KURBAN, role: 'CLIENT', workspaceId: 'ws-1', email: 'kurban@firma.com', sessionVersion: 0 });
    const err = await runMiddleware(authenticate,
      mockReq({ headers: { authorization: `Bearer ${token}` } }), mockRes());
    assert.equal(err, undefined, `temiz hesap kapıdan geçemedi: ${err && err.message}`);
  });
});

describe('oturum yenileme kapısı', () => {
  test('yasaklı hesap yeni access token alamıyor', async () => {
    kullanicilar({ banned: new Date() });
    const { rawToken } = await issueRefreshToken(KURBAN);
    await assert.rejects(
      refresh(mockReq({ body: { refreshToken: rawToken } }), mockRes()),
      (err) => err.statusCode === 403 && err.details?.code === 'ACCOUNT_BANNED',
    );
  });
});

describe('admin ucu', () => {
  test('ban: alanları yazıyor, oturum sürümünü artırıyor, refresh iptal ediyor', async () => {
    kullanicilar();
    await issueRefreshToken(KURBAN);
    const res = mockRes();
    await banUser(mockReq({ params: { userId: KURBAN }, body: { reason: 'spam' }, user: { sub: ADMIN } }), res);

    assert.equal(res.statusCode, 200);
    const kayit = await prisma.user.findUnique({ where: { id: KURBAN } });
    assert.ok(kayit.bannedAt, '`bannedAt` yazılmadı');
    assert.equal(kayit.banReason, 'spam');
    assert.equal(kayit.bannedById, ADMIN);
    assert.equal(kayit.sessionVersion, 1, 'oturum sürümü artmadı: eldeki access token yaşamaya devam eder');
    const canli = await prisma.refreshToken.count({ where: { userId: KURBAN, revokedAt: null } });
    assert.equal(canli, 0, 'refresh token iptal edilmedi: kullanıcı yenileyip devam eder');
  });

  test('ban: denetim kaydı yazılıyor', async () => {
    kullanicilar();
    await banUser(mockReq({ params: { userId: KURBAN }, body: {}, user: { sub: ADMIN } }), mockRes());
    const kayitlar = await prisma.auditLog.findMany({ where: { action: 'admin_user_ban' } });
    assert.equal(kayitlar.length, 1, 'yasak denetim kaydına girmedi');
    assert.equal(kayitlar[0].targetId, KURBAN);
  });

  test('ban: kendi hesabını askıya alamaz', async () => {
    kullanicilar();
    await assert.rejects(
      banUser(mockReq({ params: { userId: ADMIN }, body: {}, user: { sub: ADMIN } }), mockRes()),
      (err) => err.statusCode === 400 && /kendi hesab/i.test(err.message),
    );
  });

  test('ban: iki aktif ADMIN varken diğeri askıya alınabiliyor (kapı fazla kapatmıyor)', async () => {
    prisma.__seed('user', [
      { id: ADMIN, email: 'a@okamihub.com', role: 'ADMIN', sessionVersion: 0 },
      { id: 'admin-2', email: 'b@okamihub.com', role: 'ADMIN', sessionVersion: 0 },
    ]);
    const res = mockRes();
    await banUser(mockReq({ params: { userId: 'admin-2' }, body: {}, user: { sub: ADMIN } }), res);
    assert.equal(res.statusCode, 200);
  });

  test('ban: son aktif ADMIN askıya alınamaz (ikinci savunma hattı)', async () => {
    /* ⚠️⚠️ BU ŞEKİL ÜRETİMDE ULAŞILMAZ, BİLEREK SINANIYOR. Tek ADMIN varsa
       o ADMIN eylemi yapan kişidir ve bir üstteki "kendi hesabını askıya
       alamazsın" kapısı zaten devreye girer. Buradaki çağrı, eylemi yapanı
       BAŞKA bir id yaparak ikinci hattı doğrudan yokluyor.
       ⚠️ Guard neden duruyor: `deleteUser`da aynısı var ve ikisi de kendi
          kapısının gevşetildiği (ya da bir servisin denetleyiciyi doğrudan
          çağırdığı) günü karşılıyor. Sildiğinde hiçbir test kırılmaz, bu
          yüzden burada yazılı. */
    prisma.__seed('user', [
      { id: 'tek-admin', email: 'a@okamihub.com', role: 'ADMIN', sessionVersion: 0 },
    ]);
    await assert.rejects(
      banUser(mockReq({ params: { userId: 'tek-admin' }, body: {}, user: { sub: 'baska-biri' } }), mockRes()),
      (err) => err.statusCode === 400 && /son aktif ADMIN/i.test(err.message),
    );
  });

  test('ban: zaten askıdaki hesap 409', async () => {
    kullanicilar({ banned: new Date() });
    await assert.rejects(
      banUser(mockReq({ params: { userId: KURBAN }, body: {}, user: { sub: ADMIN } }), mockRes()),
      (err) => err.statusCode === 409,
    );
  });

  test('unban: alanları temizliyor ama oturum sürümünü GERİ ALMIYOR', async () => {
    kullanicilar();
    await banUser(mockReq({ params: { userId: KURBAN }, body: { reason: 'spam' }, user: { sub: ADMIN } }), mockRes());
    const res = mockRes();
    await unbanUser(mockReq({ params: { userId: KURBAN }, user: { sub: ADMIN } }), res);

    assert.equal(res.statusCode, 200);
    const kayit = await prisma.user.findUnique({ where: { id: KURBAN } });
    assert.equal(kayit.bannedAt, null);
    assert.equal(kayit.banReason, null);
    /* ⚠️ Eski oturumlar canlanmamalı: yasak süresince çalınmış olabilecek bir
       token da canlanırdı. Kullanıcı yeniden giriş yapıyor. */
    assert.equal(kayit.sessionVersion, 1, 'oturum sürümü geri alınmış: eski token`lar canlandı');
  });

  test('unban: askıda olmayan hesap 409', async () => {
    kullanicilar();
    await assert.rejects(
      unbanUser(mockReq({ params: { userId: KURBAN }, user: { sub: ADMIN } }), mockRes()),
      (err) => err.statusCode === 409,
    );
  });

  test('ban sonrası giriş kapalı, unban sonrası açık (uçtan uca)', async () => {
    kullanicilar();
    await banUser(mockReq({ params: { userId: KURBAN }, body: { reason: 'test' }, user: { sub: ADMIN } }), mockRes());
    await assert.rejects(
      login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA } }), mockRes()),
      (err) => err.details?.code === 'ACCOUNT_BANNED',
    );
    await unbanUser(mockReq({ params: { userId: KURBAN }, user: { sub: ADMIN } }), mockRes());
    const res = mockRes();
    await login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA } }), res);
    assert.ok(res.body.token, 'askı kalktıktan sonra giriş açılmadı');
  });
});

describe('Google kapıları (kaynak)', () => {
  const google = readFileSync('controllers/googleAuthController.js', 'utf8');
  const hesap = readFileSync('services/auth/googleHesap.js', 'utf8');

  test('iki Google ucunda da yasak kapısı var', () => {
    const kapilar = google.match(/yasakliMi\(/g) || [];
    assert.equal(kapilar.length, 2,
      `Google akışında ${kapilar.length} yasak kapısı var, 2 olmalı (geri dönüş + iki adımlı uç)`);
  });

  test('Google `select`leri yasak alanlarını okuyor', () => {
    /* Alan seçilmezse `yasakliMi` `undefined` görür ve sessizce `false` döner:
       kapı yerinde durur ama hiçbir şey yapmaz. */
    assert.match(hesap, /bannedAt: true/, 'GOOGLE_USER_SELECT `bannedAt` okumuyor');
    assert.match(google, /totpBackupCodes: true, bannedAt: true/, 'iki adımlı uç `bannedAt` okumuyor');
  });
});

describe('kapı listesi (kaynak)', () => {
  test('her istekteki kapı yasak alanlarını tek listeden alıyor', () => {
    const mw = readFileSync('middleware/auth.js', 'utf8');
    assert.match(mw, /\.\.\.YASAK_ALANLARI/,
      'middleware `select`i yasak alanlarını okumuyor: kapı sessizce çalışmaz');
    assert.match(mw, /yasakliMi\(user\)/, 'her istekteki yasak kapısı yok');
    /* Liste gerçekten iki alanı taşıyor mu (boş nesne de yayılabilir). */
    assert.deepEqual(Object.keys(YASAK_ALANLARI).sort(), ['banReason', 'bannedAt']);
  });
});
