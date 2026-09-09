/**
 * SÜRELİ IP (AĞ) YASAĞI.
 *
 * ⚠️⚠️ NEDEN VAR. Hesap askısı tek başına eksikti: askıya alınan kişi aynı
 *    ağdan yeni bir hesap açıp devam edebiliyordu (kullanıcı 2026-09-09'da
 *    sordu). Yasak SÜRELİ seçildi, çünkü Türkiye'de mobil operatörler CGNAT
 *    kullanıyor ve ofis ağında tek IP tüm şirket demek; kalıcı yasak hedefi
 *    tutmazken masum müşteriyi süresiz dışarıda bırakırdı.
 *
 * ⚠️⚠️ EN KRİTİK İDDİA "PAYLAŞIMLI IP ATLANIYOR". O kontrol düşerse tek bir
 *    ofis ya da operatör IP'si yüzünden ödeme yapan müşteriler günlerce
 *    dışarıda kalır ve bunu ancak şikayet gelince öğreniriz.
 */

import { after, before, beforeEach, test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';
import { login, register } from '../controllers/authController.js';
import { banUser, getBannedIps, deleteBannedIp } from '../controllers/adminController.js';
import {
  ipGecerliMi, ipYasakliMi, hesabinIpleri, ipPaylasimliMi, ipleriYasakla, VARSAYILAN_GUN,
} from '../services/auth/ipYasagi.js';
import { mockReq, mockRes } from './helpers/http.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

const ADMIN = 'admin-1';
const KURBAN = 'user-1';
const PAROLA = 'DogruParola123!';
const IP = '203.0.113.44';
const GUN_MS = 24 * 60 * 60 * 1000;
let hash;

before(async () => { hash = await bcrypt.hash(PAROLA, 4); });
beforeEach(() => { prisma.__reset(); });
after(() => { connection.disconnect(); cacheConnection.disconnect(); });

function kullanicilar(ek = []) {
  prisma.__seed('user', [
    { id: ADMIN, email: 'admin@okamihub.com', role: 'ADMIN', password: hash, sessionVersion: 0, emailVerifiedAt: new Date(), bannedAt: null },
    { id: KURBAN, email: 'kurban@firma.com', role: 'CLIENT', password: hash, sessionVersion: 0, emailVerifiedAt: new Date(), workspaceId: 'ws-1', bannedAt: null },
    ...ek,
  ]);
}

function yasak(ip, { gun = 7 } = {}) {
  prisma.__seed('bannedIp', [{
    id: 'ban-1', ip, reason: 'test', expiresAt: new Date(Date.now() + gun * GUN_MS),
    userId: KURBAN, createdById: ADMIN, createdAt: new Date(), updatedAt: new Date(),
  }]);
}

describe('kural', () => {
  test('yerel adresler asla yasaklanmıyor', () => {
    /* ⚠️ Sağlık kontrolü ve iç servisler oradan geliyor; `127.0.0.1`i
       yasaklamak kendi izleme uçlarımızı kapatırdı. */
    assert.equal(ipGecerliMi('127.0.0.1'), false);
    assert.equal(ipGecerliMi('::1'), false);
    assert.equal(ipGecerliMi('::ffff:127.0.0.1'), false);
    assert.equal(ipGecerliMi(''), false);
    assert.equal(ipGecerliMi(IP), true);
  });

  test('süresi dolmuş yasak GEÇERSİZ (kendiliğinden açılıyor)', async () => {
    prisma.__seed('bannedIp', [{
      id: 'eski', ip: IP, expiresAt: new Date(Date.now() - GUN_MS),
      createdAt: new Date(), updatedAt: new Date(),
    }]);
    assert.equal(await ipYasakliMi(IP), null, 'süresi dolmuş yasak hâlâ kapatıyor');
  });

  test('geçerli yasak kaydı dönüyor', async () => {
    yasak(IP);
    const k = await ipYasakliMi(IP);
    assert.ok(k, 'geçerli yasak okunamadı');
    assert.equal(k.ip, IP);
  });
});

describe('ön kapı', () => {
  test('yasaklı ağdan KAYIT kapalı', async () => {
    yasak(IP);
    await assert.rejects(
      register(mockReq({ body: { email: 'yeni@firma.com', password: PAROLA, name: 'Yeni Kişi' }, ip: IP }), mockRes()),
      (err) => err.statusCode === 403 && err.details?.code === 'IP_BANNED',
    );
  });

  test('yasaklı ağdan GİRİŞ kapalı (doğru parolayla bile)', async () => {
    kullanicilar();
    yasak(IP);
    await assert.rejects(
      login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA }, ip: IP }), mockRes()),
      (err) => err.statusCode === 403 && err.details?.code === 'IP_BANNED',
    );
  });

  test('BAŞKA ağdan giriş açık (yasak IP`ye özel)', async () => {
    kullanicilar();
    yasak(IP);
    const res = mockRes();
    await login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA }, ip: '198.51.100.9' }), res);
    assert.ok(res.body?.token, 'yasaksız ağdan giriş açılmadı');
  });

  test('süresi dolmuş yasak kapıyı kapatmıyor', async () => {
    kullanicilar();
    prisma.__seed('bannedIp', [{
      id: 'eski', ip: IP, expiresAt: new Date(Date.now() - GUN_MS),
      createdAt: new Date(), updatedAt: new Date(),
    }]);
    const res = mockRes();
    await login(mockReq({ body: { email: 'kurban@firma.com', password: PAROLA }, ip: IP }), res);
    assert.ok(res.body?.token, 'süresi dolmuş yasak girişi hâlâ kapatıyor');
  });
});

describe('IP toplama', () => {
  test('hesabın son IP`leri: tekil, yeniden eskiye, tavanlı', async () => {
    const t = Date.now();
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: '203.0.113.1', createdAt: new Date(t - 1000) },
      { id: 'a2', action: 'login', userId: KURBAN, ip: '203.0.113.2', createdAt: new Date(t - 2000) },
      { id: 'a3', action: 'login', userId: KURBAN, ip: '203.0.113.1', createdAt: new Date(t - 3000) },
      { id: 'a4', action: 'login', userId: KURBAN, ip: '127.0.0.1', createdAt: new Date(t - 4000) },
    ]);
    const ipler = await hesabinIpleri(KURBAN);
    assert.deepEqual(ipler, ['203.0.113.1', '203.0.113.2'], 'tekilleştirme ya da sıra bozuk');
  });

  test('pencere dışındaki IP alınmıyor', async () => {
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date(Date.now() - 400 * GUN_MS) },
    ]);
    assert.deepEqual(await hesabinIpleri(KURBAN), []);
  });
});

describe('paylaşımlı IP koruması', () => {
  test('başka AKTİF kullanıcı da kullandıysa paylaşımlı', async () => {
    kullanicilar([{ id: 'komsu', email: 'komsu@ofis.com', role: 'CLIENT', bannedAt: null }]);
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date() },
      { id: 'a2', action: 'login', userId: 'komsu', ip: IP, createdAt: new Date() },
    ]);
    assert.equal(await ipPaylasimliMi(IP, KURBAN), true);
  });

  test('diğer kullanıcı ZATEN YASAKLIYSA paylaşımlı sayılmıyor', async () => {
    /* Aynı kişinin ikinci hesabı ya da aynı ağdaki ikinci kötüye kullanım,
       IP'yi "korunacak meşru biri var" göstermemeli. */
    kullanicilar([{ id: 'ikinci', email: 'ikinci@firma.com', role: 'CLIENT', bannedAt: new Date() }]);
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date() },
      { id: 'a2', action: 'login', userId: 'ikinci', ip: IP, createdAt: new Date() },
    ]);
    assert.equal(await ipPaylasimliMi(IP, KURBAN), false);
  });

  test('yasaklama paylaşımlı IP`yi ATLIYOR', async () => {
    kullanicilar([{ id: 'komsu', email: 'komsu@ofis.com', role: 'CLIENT', bannedAt: null }]);
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date() },
      { id: 'a2', action: 'login', userId: 'komsu', ip: IP, createdAt: new Date() },
    ]);
    const sonuc = await ipleriYasakla([IP], { userId: KURBAN, adminId: ADMIN });
    assert.deepEqual(sonuc.yasaklanan, [], 'paylaşımlı IP yasaklandı: ofis/CGNAT kazası');
    assert.deepEqual(sonuc.atlanan, [IP]);
    assert.equal(await prisma.bannedIp.count({}), 0);
  });

  test('aynı IP ikinci kez yasaklanınca KOPYA satır değil, süre uzuyor', async () => {
    kullanicilar();
    await ipleriYasakla([IP], { userId: KURBAN, adminId: ADMIN, gun: 1 });
    const ilk = await prisma.bannedIp.findFirst({ where: { ip: IP } });
    await ipleriYasakla([IP], { userId: KURBAN, adminId: ADMIN, gun: 30 });
    assert.equal(await prisma.bannedIp.count({}), 1, 'kopya satır üretildi');
    const son = await prisma.bannedIp.findFirst({ where: { ip: IP } });
    assert.ok(new Date(son.expiresAt) > new Date(ilk.expiresAt), 'süre uzamadı');
  });
});

describe('admin akışı', () => {
  test('hesap askıya alınınca IP`leri de kapanıyor', async () => {
    kullanicilar();
    prisma.__seed('auditLog', [
      { id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date() },
    ]);
    const res = mockRes();
    await banUser(mockReq({ params: { userId: KURBAN }, body: { reason: 'spam' }, user: { sub: ADMIN } }), res);
    assert.deepEqual(res.body.ipBan.yasaklanan, [IP]);
    const kayit = await prisma.bannedIp.findFirst({ where: { ip: IP } });
    assert.ok(kayit, 'IP yasağı yazılmadı');
    const gunFarki = Math.round((new Date(kayit.expiresAt) - Date.now()) / GUN_MS);
    assert.equal(gunFarki, VARSAYILAN_GUN, `varsayılan süre ${VARSAYILAN_GUN} gün olmalı`);
  });

  test('`banIps: false` ile ağa dokunulmuyor', async () => {
    kullanicilar();
    prisma.__seed('auditLog', [{ id: 'a1', action: 'login', userId: KURBAN, ip: IP, createdAt: new Date() }]);
    await banUser(mockReq({ params: { userId: KURBAN }, body: { banIps: false }, user: { sub: ADMIN } }), mockRes());
    assert.equal(await prisma.bannedIp.count({}), 0, 'banIps:false olduğu hâlde IP kapatıldı');
  });

  test('liste yalnız GEÇERLİ yasakları veriyor', async () => {
    prisma.__seed('bannedIp', [
      { id: 'canli', ip: IP, expiresAt: new Date(Date.now() + GUN_MS), createdAt: new Date(), updatedAt: new Date() },
      { id: 'olu', ip: '198.51.100.1', expiresAt: new Date(Date.now() - GUN_MS), createdAt: new Date(), updatedAt: new Date() },
    ]);
    const res = mockRes();
    await getBannedIps(mockReq({ user: { sub: ADMIN } }), res);
    assert.equal(res.body.ips.length, 1, 'süresi dolmuş yasak listede: "hâlâ kapalı" yanılgısı');
    assert.equal(res.body.ips[0].ip, IP);
  });

  test('yasak kaldırılabiliyor (yanlış hedef vurulduğunda dönüş yolu)', async () => {
    yasak(IP);
    const res = mockRes();
    await deleteBannedIp(mockReq({ params: { id: 'ban-1' }, user: { sub: ADMIN } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(await ipYasakliMi(IP), null, 'yasak kaldırıldığı hâlde kapı kapalı');
    const kayitlar = await prisma.auditLog.findMany({ where: { action: 'admin_ip_unban' } });
    assert.equal(kayitlar.length, 1, 'kaldırma denetim kaydına girmedi');
  });
});

describe('Google kapısı (kaynak)', () => {
  test('Google geri dönüşünde ağ kapısı var', () => {
    const google = readFileSync('controllers/googleAuthController.js', 'utf8');
    assert.match(google, /ipYasakliMi\(req\.ip\)/,
      'Google yolunda ağ kapısı yok: yasak tek tıkla geçilir');
    assert.match(google, /girisAdresi\('ag-yasagi'\)/, 'ağ yasağı kodu yönlendirmeye konmamış');
    const panel = readFileSync('panel/09-yonlendirme.js', 'utf8');
    assert.match(panel, /'ag-yasagi':/, 'panelde kodun metin karşılığı yok: kullanıcı genel hata görür');
  });
});
