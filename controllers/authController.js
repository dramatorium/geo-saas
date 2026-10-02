/**
 * Auth Controller — login + (admin) kullanıcı oluşturma.
 */

import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import { AUTH_TOKEN_TYPES, consumeAuthToken, issueAuthToken } from '../services/authTokens.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeUserRefreshTokens,
  revokeRefreshFamily,
  hashRefreshToken,
} from '../services/auth/refreshTokens.js';
import { sendEmail } from '../services/mailer.js';
import { issueWorkspaceInvite, findValidInvite, claimInvite } from '../services/auth/workspaceInvites.js';
import { validateRegistrationEmail } from '../services/auth/emailGuard.js';
import { isDomainBlocked } from '../services/auth/junkCleanup.js';
import { recordAudit, countRecentAuthFailures } from '../services/audit/auditLog.js';
import { ikiAsamaliDogrula } from '../services/auth/ikiAsamali.js';
import { yasakliMi, yasakHatasi } from '../services/auth/hesapYasagi.js';
import { ipKapisi } from '../services/auth/ipYasagi.js';
/* Paket adı için katalog. Panelde iç kademe (PRO) yerine satılan paketin adı
   gösteriliyor; gerekçe `kunyeliWorkspace` üstünde. */
import { getBillingPackage } from '../config/plans.js';
import { encryptSecret, decryptSecret, isEncryptionConfigured } from '../services/crypto/secretBox.js';
import { generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, consumeBackupCode } from '../services/auth/totp.js';
import QRCode from 'qrcode';
import logger from '../services/logger.js';
import { metaOlayiIlet, OLAYLAR, donusumKimligi } from '../services/attribution/metaCapi.js';
import { krediBasla } from '../services/billing/krediYenileme.js';

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

function authLink(path, rawToken) {
  const base = env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '');
  const route = path === '/reset-password' ? '/reset-password' : '/verify-email';
  return `${base}${route}?token=${encodeURIComponent(rawToken)}`;
}

function devTokenPayload(payload) {
  return env.NODE_ENV === 'production' ? {} : payload;
}

// Hesap-bazlı brute-force kilidi (#3) — IP-bazlı authLimiter'a EK katman (authLimiter
// IP-bazlı + fail-open; e-posta başına sayaç yoktu). Eşikler env ile ayarlanabilir
// (default'lu → prod .env'e eklemek GEREKMEZ).
const AUTH_LOCK_WINDOW_MS = (Number(env.AUTH_LOCK_WINDOW_MIN) || 15) * 60 * 1000;
const AUTH_LOCK_EMAIL_MAX = Number(env.AUTH_LOCK_EMAIL_MAX) || 5;  // pencerede aynı e-posta için maks başarısız
const AUTH_LOCK_IP_MAX = Number(env.AUTH_LOCK_IP_MAX) || 20;       // pencerede aynı IP için maks başarısız
/**
 * SERT kilit eşiği: (e-posta, IP) çifti için, doğru parolayı DA reddettiren sayı.
 *
 * ⚠️⚠️ YUMUŞAK EŞİKTEN (5) BİLEREK YÜKSEK. 5'te sert kilitleseydik, parolasını
 *    beş kez yanlış yazıp altıncıda hatırlayan GERÇEK KULLANICI 15 dakika
 *    dışarıda kalırdı; bu sık görülen ve tamamen masum bir davranış.
 *    15 ise insan davranışı değil: o noktaya gelen taraf tahmin ediyordur.
 * ⚠️ `login_locked` satırları da sayıldığı için saldırgan bu eşiğe hızla
 *    ulaşıyor ve her denemesi pencereyi uzatıyor; yani sert kilit pratikte
 *    sürekli açık kalıyor. Meşru sahibi etkilemiyor çünkü sayaç İKİLİYE bağlı.
 */
const AUTH_HARD_LOCK_MAX = Number(env.AUTH_HARD_LOCK_MAX) || 15;

/**
 * Bu hesapta parola KURULU mu?
 *
 * ⚠️⚠️ `User.password` 08-19'da nullable oldu (Google ile giriş). `null` iki
 *    anlama geliyor ve ikisi de "parolayla giriş yapılamaz" demek:
 *      · kullanıcı hesabı Google ile açtı, hiç parola belirlemedi
 *      · doğrulanmamış hesap Google'a bağlanırken parola pre-hijacking
 *        savunması olarak geçersiz kılındı (`services/auth/googleHesap.js`)
 * ⚠️ `bcrypt.compare(x, null)` DAVRANIŞINA GÜVENİLMİYOR: kütüphane sürümüne
 *    göre fırlatabiliyor ya da reddedebiliyor. Kapı açıkça burada.
 */
function parolaKurulmusMu(user) {
  return typeof user?.password === 'string' && user.password.length > 0;
}

/**
 * Parola isteyen bir işlem, parolası olmayan hesapta çağrıldı.
 *
 * ⚠️ ÇIKIŞ YOLU GÖSTERİLİYOR: "şifremi unuttum" akışı Google-only hesapta da
 *    çalışıyor (posta kutusu sahipliğini doğruluyor ve parolayı kuruyor), yani
 *    kullanıcı kilitli kalmıyor. Bu, hesap silme (KVKK) yolunun da açık
 *    kalmasını sağlıyor: önce parola kurulur, sonra silinir.
 */
function parolaKurulmamisHatasi() {
  return new AppError(
    'Bu hesapta parola kurulu değil (Google ile açılmış). Önce "Şifremi unuttum" ile bir parola belirleyin.',
    409,
    { code: 'PASSWORD_NOT_SET' },
  );
}

/** POST /api/auth/login  { email, password } */
export async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    throw new AppError('email ve password gerekli.', 400);
  }

  // Hesap-bazlı brute-force kilidi (#3): parola DOĞRULAMADAN ÖNCE, aynı e-posta veya
  // IP için penceredeki başarısız denemeleri say (kaynak: login_failed/2fa_failed audit).
  // Eşik aşılırsa 429. authLimiter (IP, fail-open) yetmiyordu; bu, e-posta hedefli
  // deneme + Redis düşse bile çalışan DB-temelli ikinci katman. Sayım hatası = fail-open
  // (kullanılabilirlik > katılık; recordAudit zaten asla fırlatmaz).
  /* ⚠️⚠️ AĞ KAPISI EN ÖNDE, PAROLADAN DA KİLİT SAYIMINDAN DA ÖNCE. Yasak
     KİŞİYE değil AĞA konuyor, yani burada gizlenecek bir hesap bilgisi yok
     ve mesaj hesabın varlığını sızdırmıyor (hesap yasağı tam tersi sırada,
     gerekçesi orada yazılı). Önde olmasının kazancı: yasaklı ağdan gelen
     denemeler `bcrypt` de çalıştırmıyor, kilit sayacını da kirletmiyor. */
  await ipKapisi(req);

  const fails = await countRecentAuthFailures({ email, ip: req.ip, withinMs: AUTH_LOCK_WINDOW_MS });

  /* ⚠️⚠️ İKİ AYRI KİLİT VAR VE FARKLARI KRİTİK (08-18 hata düzeltmesi).
   *
   * SERT KİLİT: doğru parolayı DA reddeder. Kaba kuvveti gerçekten durduran
   *   tek şey bu. Dayanağı (e-posta, IP) çifti ve saf IP sayacı, yani
   *   SALDIRGANIN kaynağına bağlı; hesabın meşru sahibinin IP'si bu satırları
   *   yazmadığı için sahip asla kilitlenmiyor.
   *   ⚠️ Eşiği yumuşaktan YÜKSEK (15 vs 5), çünkü aynı IP'den gelen ilk birkaç
   *      başarısızlık genellikle kullanıcının kendi yazım hatasıdır. Beşte sert
   *      kilitlemek, parolasını hatırlayan masum kullanıcıyı 15 dakika dışarıda
   *      bırakırdı; bunu ölçen nöbetçi `test/auth-lockout.test.js`te duruyor.
   *
   * YUMUŞAK KİLİT: yalnız yanlış parolayı reddeder. Dayanağı e-postanın TÜM
   *   IP'ler boyunca sayımı. Sert yapılamaz, çünkü 08-17'de ölçülen kusur tam
   *   oradaydı: saldırgan 5 ayrı IP'den 5 yanlış deneme yapınca hesabın MEŞRU
   *   SAHİBİ doğru parolayla 429 alıyordu ve 15 dakikada bir tekrarlanınca
   *   kilit süresiz sürüyordu (günde ~480 istek). Kilit, korumak istediği
   *   hesabı kilitlemenin aracı oluyordu.
   *
   * ⚠️⚠️ ESKİ SÜRÜMDE YALNIZ YUMUŞAK KİLİT VARDI ve 08-18'de ölçülen sonuç
   *    şuydu: saldırgan yanlış denemelerde 429 yiyor ama DOĞRU tahmini bulduğu
   *    anda 200 + geçerli JWT alıyordu. Saldırganın umursadığı tek istek zaten
   *    oydu, yani kilit hiçbir şeyi durdurmuyordu. Ölçüm: 40 yanlış denemeden
   *    sonra doğru parola HTTP 200. Bu bir hesap ele geçirme yoluydu.
   *
   * ⚠️ `bcrypt.compare` sert kilitte KOŞMUYOR: hem işi var olmayan bir
   *    doğrulamaya harcamamak için, hem de kilitli durumda zamanlama sinyali
   *    üretmemek için (yanıt süresi parolanın doğruluğuna bağlı kalmasın).
   */
  const sertKilit = fails.byEmailIp >= AUTH_HARD_LOCK_MAX || fails.byIp >= AUTH_LOCK_IP_MAX;
  if (sertKilit) {
    /* ⚠️⚠️ `targetType`/`targetId` BURADA DA ŞART (08-28 düzeltmesi). Kilit
       sayacı (`countRecentAuthFailures`) e-postayı YALNIZ bu kolondan
       okuyabiliyor; `meta.email` geriye uyum için duruyor ama `Json?` kolonuna
       `where` yazılamıyor. Bu alanlar olmadan sert kilitteki denemeler
       e-posta eksenli sayaçlara (`byEmail`, `byEmailIp`) HİÇ girmiyordu: 15
       dakikalık pencere ilerledikçe ilk denemeler düşüyor ve e-posta ekseni
       saldırı sürerken kendini sıfırlıyordu. Ayrıca hedefe göre süzülen adli
       inceleme sert kilit olaylarını hiç görmüyordu.
       ⚠️ Yumuşak dal (aşağıda) bunu zaten doğru yapıyor ve oradaki yorum kuralı
          yazıyor; iki dal AYNI alanları yazmak zorunda. */
    await recordAudit({
      action: 'login_locked',
      ip: req.ip,
      targetType: 'email',
      targetId: email,
      meta: { email, byEmail: fails.byEmail, byIp: fails.byIp, byEmailIp: fails.byEmailIp, sert: true },
    });
    throw new AppError('Çok fazla başarısız giriş denemesi. Lütfen birkaç dakika sonra tekrar deneyin.', 429, {
      code: 'TOO_MANY_ATTEMPTS',
    });
  }

  const kilitli = fails.byEmail >= AUTH_LOCK_EMAIL_MAX;

  const user = await prisma.user.findUnique({ where: { email } });
  /* ⚠️ Parolası olmayan hesap (Google-only) parolayla GİREMEZ. Mesaj bilerek
     genel kalıyor: "bu hesap Google ile açılmış" demek hesabın varlığını ve
     sağlayıcısını sızdırır. Giriş ekranında Google düğmesi zaten duruyor. */
  const parolaDogru = Boolean(user) && parolaKurulmusMu(user)
    && await bcrypt.compare(password, user.password);

  if (kilitli && !parolaDogru) {
    /* ⚠️ `targetType`/`targetId` ŞART: kilit sayacı e-postayı BURADAN okuyor
       (`countRecentAuthFailures`). `meta.email` geriye uyum için duruyor ama
       `Json?` kolonuna `where` yazılamadığı için sayımda kullanılamıyor.
       Bu satır düşerse kilit e-posta ekseninde SESSİZCE körelir. */
    await recordAudit({ action: 'login_locked', ip: req.ip, targetType: 'email', targetId: email,
      meta: { email, byEmail: fails.byEmail, byIp: fails.byIp } });
    throw new AppError('Çok fazla başarısız giriş denemesi. Lütfen birkaç dakika sonra tekrar deneyin.', 429, {
      code: 'TOO_MANY_ATTEMPTS',
    });
  }

  if (!parolaDogru) {
    await recordAudit({ action: 'login_failed', userId: user?.id || null, ip: req.ip,
      targetType: 'email', targetId: email, meta: { email } });
    throw new AppError('Geçersiz kimlik bilgileri.', 401);
  }

  /* ⚠️⚠️ YASAK KAPISI PAROLADAN SONRA, ÖNCE DEĞİL. Önce baksaydık yanlış
     parolayla gelen biri "bu hesap askıya alındı" cevabından hesabın VAR
     olduğunu öğrenirdi; hesabın varlığı bu depoda bilerek gizleniyor
     (Google-only hesapta mesajın genel tutulması aynı gerekçe). Parolayı
     bilen kişi hesabın sahibi sayılıyor ve gerekçeyi görmeyi hak ediyor.
     ⚠️ 2FA'DAN ÖNCE: yasaklı hesaba "şimdi de kodunu gir" dedirtmenin anlamı
        yok, sonunda yine reddedilecek. */
  if (yasakliMi(user)) {
    await recordAudit({ action: 'login_banned', userId: user.id, workspaceId: user.workspaceId,
      ip: req.ip, targetType: 'email', targetId: email });
    throw yasakHatasi(user);
  }
  // E-posta doğrulama NON-BLOCKING (register=onboarding akışı): doğrulanmamış kullanıcı
  // girebilir; panelde "e-postanı doğrula" nag'i gösterilir (verifyPending). Disposable-email
  // savunması register'da. Login yanıtı emailVerified bayrağını taşır.

  /* 2FA (#4): etkinse parola doğru olsa bile TOTP veya yedek-kod iste.
     ⚠️⚠️ MANTIK `services/auth/ikiAsamali.js`E TAŞINDI (08-20). Buradayken
        Google ile giriş eklenirken kimse bakmadı ve o akış 2FA'yı TAMAMEN
        atlıyordu: `totpEnabled` seçiliyor ama okunmuyordu. Kopyalamak yerine
        tek uygulamaya bağlandı; audit ve hata yüzeyi burada kaldı çünkü iki
        çağıran farklı şey yazıyor. */
  if (user.totpEnabled) {
    const sonuc = await ikiAsamaliDogrula(user, {
      totpToken: req.body?.totpToken,
      backupCode: req.body?.backupCode,
    });
    if (sonuc.kodIstendi) {
      // Token yok → istemciye "2FA kodu gir" sinyali (henüz oturum AÇILMAZ).
      return res.status(200).json({ error: false, totpRequired: true });
    }
    if (!sonuc.ok) {
      /* ⚠️ Bu satır ESKİDEN e-postayı HİÇ yazmıyordu, yani `login_2fa_failed`
         sayaca yalnız IP ekseninde giriyordu: parolayı bilip 2FA'da takılan
         saldırgan e-posta kilidini hiç tetiklemiyordu. */
      await recordAudit({ action: 'login_2fa_failed', userId: user.id, ip: req.ip,
        targetType: 'email', targetId: email });
      throw new AppError('Geçersiz 2FA kodu.', 401, { code: 'INVALID_2FA' });
    }
  }

  // Şeffaf maliyet yükseltme: eski düşük-cost hash'i doğru parolayla girişte
  // yeniden hash'le (mevcut kullanıcılar BCRYPT_COST'a taşınsın). Hata girişi bozmaz.
  try {
    if (parolaKurulmusMu(user) && bcrypt.getRounds(user.password) < env.BCRYPT_COST) {
      const rehashed = await bcrypt.hash(password, env.BCRYPT_COST);
      await prisma.user.update({ where: { id: user.id }, data: { password: rehashed } });
    }
  } catch { /* rehash başarısızsa giriş yine de devam eder */ }

  const token = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);
  await recordAudit({ action: 'login', userId: user.id, workspaceId: user.workspaceId, ip: req.ip, meta: { role: user.role } });
  logger.info('[auth] login', { userId: user.id, role: user.role });
  res.status(200).json({ error: false, token, refreshToken, role: user.role, workspaceId: user.workspaceId, emailVerified: Boolean(user.emailVerifiedAt) });
}

/** POST /api/auth/refresh { refreshToken } — access token'ı yeniler (rotasyonlu). */
export async function refresh(req, res) {
  const { rawToken, userId } = await rotateRefreshToken(req.body?.refreshToken);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, workspaceId: true, email: true, sessionVersion: true, emailVerifiedAt: true,
      bannedAt: true, banReason: true },
  });
  if (!user) throw new AppError('Oturum geçersiz.', 401, { code: 'REFRESH_INVALID' });
  /* ⚠️ Yenileme de yasağa bakıyor: yasak koyulurken refresh token'lar iptal
     ediliyor ama bu satır o adımın atlandığı hâlde de yeni access token
     üretilmesini engelliyor (tek kural, `services/auth/hesapYasagi.js`). */
  if (yasakliMi(user)) throw yasakHatasi(user);
  // E-posta doğrulama NON-BLOCKING: doğrulanmamış oturum da yenilenir (nag panelde).
  const token = signToken(user);
  res.status(200).json({ error: false, token, refreshToken: rawToken, role: user.role, workspaceId: user.workspaceId });
}

/** POST /api/auth/logout { refreshToken? } — bu cihazın oturumunu kapatır (aile iptali). */
export async function logout(req, res) {
  const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
  if (raw) {
    const rec = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(raw) },
      select: { userId: true, family: true },
    });
    // Yalnız sahibinin ailesini iptal et (başka kullanıcının token'ı sızdırılamasın).
    if (rec && rec.userId === req.user?.sub) await revokeRefreshFamily(rec.family);
  }
  res.status(200).json({ error: false, loggedOut: true });
}

/**
 * DELETE /api/auth/me — kullanıcı KENDİ hesabını siler (self-servis, KVKK "beni unut").
 * Parola re-auth zorunlu (ele geçen oturum nuke etmesin). Son ADMIN silinemez (kilitlenme).
 * Tek kullanıcıysa workspace'i + TÜM tenant verisini siler (KVKK); paylaşılan workspace'te
 * yalnız kullanıcı silinir (diğerlerinin verisi korunur). AuthToken/RefreshToken cascade.
 */
export async function deleteOwnAccount(req, res) {
  const userId = req.user?.sub;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, password: true, role: true, workspaceId: true },
  });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (!parolaKurulmusMu(user)) throw parolaKurulmamisHatasi();
  if (!password || !(await bcrypt.compare(password, user.password))) {
    throw new AppError('Hesabı silmek için mevcut parolanız gerekli.', 401, { code: 'PASSWORD_REQUIRED' });
  }
  let workspaceDeleted = false;
  await prisma.$transaction(async (tx) => {
    // Son-ADMIN kontrolü TX İÇİNDE: iki admin eşzamanlı self-delete ederse ikisi de dışarıda
    // "adminCount>1" görüp 0 admin bırakabilirdi; tx-içi sayım + throw=rollback bunu kapatır.
    if (user.role === 'ADMIN') {
      const adminCount = await tx.user.count({ where: { role: 'ADMIN' } });
      if (adminCount <= 1) throw new AppError('Son ADMIN hesabı silinemez.', 400);
    }
    const otherUsers = user.workspaceId
      ? await tx.user.count({ where: { workspaceId: user.workspaceId, id: { not: userId } } })
      : 0;
    await tx.user.delete({ where: { id: userId } }); // AuthToken + RefreshToken cascade
    if (user.workspaceId && otherUsers === 0) {
      // Tek kullanıcı → tüm workspace verisini sil. Tenant.workspace SetNull olduğu için
      // tenant'lar AÇIKÇA silinir (→ metrik/rakip/crawl/edge-key cascade); sonra workspace
      // (→ Payment/Usage/Job cascade). Paylaşılan workspace'te bu blok atlanır.
      await tx.tenant.deleteMany({ where: { workspaceId: user.workspaceId } });
      await tx.workspace.delete({ where: { id: user.workspaceId } });
      workspaceDeleted = true;
    }
  });
  await recordAudit({ action: 'account_delete', userId, ip: req.ip, targetType: 'user', targetId: userId, meta: { workspaceDeleted } });
  logger.warn('[auth] kullanıcı kendi hesabını sildi', { userId, email: user.email, workspaceDeleted });
  res.status(200).json({ error: false, deleted: true, workspaceDeleted });
}

/** POST /api/auth/logout-all — TÜM oturumları kapatır (sessionVersion bump → access da düşer + tüm refresh iptal). */
export async function logoutAll(req, res) {
  const userId = req.user?.sub;
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  const revoked = await revokeUserRefreshTokens(userId);
  await recordAudit({ action: 'logout_all', userId, ip: req.ip, meta: { revoked } });
  logger.info('[auth] logout-all', { userId, revoked });
  res.status(200).json({ error: false, loggedOutAll: true });
}

/** GET /api/auth/me — oturum açan kullanıcının profili (profil sekmesi). */
export async function getMe(req, res) {
  const userId = req.user?.sub;
  // PATCH /me ile AYNI şekil (PROFILE_SELECT): avatarUrl/notificationPrefs/white-label markası da
  // dönsün — aksi halde sayfa yenilenince kayıtlı tercihler varsayılana dönmüş görünür.
  const user = await prisma.user.findUnique({ where: { id: userId }, select: PROFILE_SELECT });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  res.status(200).json({ error: false, user: kunyeliKullanici(user) });
}

const PROFILE_SELECT = {
  id: true, email: true, role: true, emailVerifiedAt: true, createdAt: true, workspaceId: true,
  totpEnabled: true, name: true, phone: true, username: true, bio: true, avatarUrl: true, notificationPrefs: true,
  workspace: {
    select: {
      name: true,
      plan: true,
      brandName: true,
      brandLogoUrl: true,
      /* Abonelik paketini de çekiyoruz; gerekçe `kunyeliWorkspace` üstünde. */
      billingSubscription: { select: { packageId: true, status: true } },
    },
  },
};

/* ——— PANELE PLAN DEĞİL PAKET ADI GİT ———
   ⚠️⚠️ KULLANICI BİLDİRİMİ (08-15): profil çipinde "PRO" yazıyordu ve
      "burada pro kısmı gözükmemeli" dedi. Haklı, çünkü ürünün iki ayrı plan
      kavramı var ve panel yanlış olanı basıyordu:
        · `Workspace.plan` = İÇ KADEME (FREE / PRO / AGENCY). Yetki tavanı.
        · `BILLING_PACKAGES` = SATILAN PAKET (SEO Paketi, Yapay Zeka
          Danışmanlığı, SEO + AI SEO Paketi Pro).
      Müşteri "SEO + AI SEO Paketi" satın alıyor, "PRO" diye bir şey satın
      almıyor. Üstelik üç paketin ikisi de kademe olarak PRO, yani kod
      müşterinin hangi paketi aldığını SÖYLEMİYOR bile; sadece iç bir
      uygulama ayrıntısını sızdırıyor.
   ⚠️ Ham `billingSubscription` panele GÖNDERİLMİYOR: panelin ihtiyacı olan tek
      şey görünen ad. Abonelik ayrıntısı (referans kodları, tarihler) zaten
      `/api/v1/billing/status` işi.
   ⚠️ AKTİF DEĞİLSE AD YOK: iptal edilmiş ya da ödemesi düşmüş bir aboneliğin
      adını basmak, sahip olunmayan bir hakkı ilan etmek olurdu. */
export function kunyeliWorkspace(workspace) {
  if (!workspace) return workspace;
  const { billingSubscription, ...kalan } = workspace;
  const aktif = billingSubscription && billingSubscription.status === 'ACTIVE';
  const paket = aktif ? getBillingPackage(billingSubscription.packageId) : null;
  return { ...kalan, paketAdi: paket ? paket.name : null };
}

function kunyeliKullanici(user) {
  if (!user) return user;
  return { ...user, workspace: kunyeliWorkspace(user.workspace) };
}

// Bildirim tercihi anahtarları (settings ekranındaki 4 toggle ile birebir). productUpdates
// varsayılan KAPALI; diğerleri açık (mevcut e-posta davranışını korur). updateMe + sender gate kullanır.
const NOTIF_KEYS = ['weeklyReport', 'anomalyAlerts', 'boostVerified', 'productUpdates'];
const NOTIF_DEFAULTS = { weeklyReport: true, anomalyAlerts: true, boostVerified: true, productUpdates: false };

/** http(s) URL doğrula + ≤500 kırp; boş → null. brandLogoUrl/avatarUrl ortak kuralı. */
function normalizeImageUrl(raw, label) {
  const v = raw == null ? '' : String(raw).trim();
  if (!v) return null;
  let ok = false;
  try { const u = new URL(v); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch { ok = false; }
  if (!ok) throw new AppError(`${label} geçerli bir http(s) URL olmalı.`, 400);
  return v.slice(0, 500);
}

/**
 * PATCH /api/auth/me { name?, username?, bio? } — kendi profilini günceller.
 * E-posta HARİÇ (değişimi re-verify gerektirir → ayrı akış). Yalnız GÖNDERİLEN
 * alanlar güncellenir (kısmi). username benzersiz + handle formatı; boş string →
 * null (handle'ı kaldırır). Çakışma 409 (önce findFirst, ayrıca P2002 race guard).
 */
export async function updateMe(req, res) {
  const userId = req.user?.sub;
  if (!userId) throw new AppError('Oturum geçersiz.', 401);
  const body = req.body || {};
  const data = {};

  if (body.name !== undefined) {
    const name = String(body.name || '').replace(/\s+/g, ' ').trim();
    if (name.length > 120) throw new AppError('Ad en fazla 120 karakter olabilir.', 400);
    data.name = name || null;
  }
  if (body.bio !== undefined) {
    const bio = String(body.bio || '').trim();
    if (bio.length > 160) throw new AppError('Biyografi en fazla 160 karakter olabilir.', 400);
    data.bio = bio || null;
  }
  if (body.username !== undefined) {
    const handle = String(body.username || '').trim().toLowerCase();
    if (handle) {
      if (!/^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(handle)) { // tam 3-30 (eski desen 1 karaktere izin veriyordu; mesaj "3-30" der)
        throw new AppError('Kullanıcı adı 3-30 karakter olmalı; harf/rakam ve . _ - içerebilir.', 400);
      }
      const taken = await prisma.user.findFirst({ where: { username: handle }, select: { id: true } });
      if (taken && taken.id !== userId) throw new AppError('Bu kullanıcı adı alınmış.', 409);
      data.username = handle;
    } else {
      data.username = null;
    }
  }

  if (body.avatarUrl !== undefined) {
    data.avatarUrl = normalizeImageUrl(body.avatarUrl, 'Görsel adresi');
  }
  if (body.notificationPrefs !== undefined) {
    const p = body.notificationPrefs;
    if (p === null) {
      // null = varsayılanlara dön. Json? kolonuna düz JS null yazmak Prisma'da DbNull/JsonNull
      // sentineli ister (yoksa PrismaClientValidationError = 500) → açık varsayılan nesne yazılır.
      data.notificationPrefs = { ...NOTIF_DEFAULTS };
    } else if (p && typeof p === 'object' && !Array.isArray(p)) {
      // KISMİ gönderim: yalnız gönderilen anahtar değişir; kalanlar SAKLI değerden (yoksa varsayılan).
      // (Eski kod eksik anahtarları varsayılana eziyordu → kullanıcının önceki tercihi sessizce kayboluyordu.)
      const me = await prisma.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
      const cur = me && me.notificationPrefs && typeof me.notificationPrefs === 'object' ? me.notificationPrefs : {};
      const out = {};
      for (const k of NOTIF_KEYS) out[k] = k in p ? p[k] === true : (k in cur ? cur[k] === true : NOTIF_DEFAULTS[k]);
      data.notificationPrefs = out;
    } else {
      throw new AppError('notificationPrefs bir nesne olmalı.', 400);
    }
  }

  if (!Object.keys(data).length) throw new AppError('Güncellenecek bir alan gönderilmedi.', 400);

  let user;
  try {
    user = await prisma.user.update({ where: { id: userId }, data, select: PROFILE_SELECT });
  } catch (err) {
    if (err.code === 'P2002') throw new AppError('Bu kullanıcı adı alınmış.', 409); // benzersizlik yarışı
    throw err;
  }
  await recordAudit({ action: 'profile_update', userId, ip: req.ip, meta: { fields: Object.keys(data) } });
  /* ⚠️ `getMe` ile AYNI ŞEKİL DÖNMEK ZORUNDA (PROFILE_SELECT'in kendi notu).
     Panel bu yanıtı doğrudan `store`a yazıyor; `paketAdi` burada eklenmezse
     profil kaydeden kullanıcının çipindeki paket adı kayboluyordu. */
  res.status(200).json({ error: false, user: kunyeliKullanici(user) });
}

/**
 * PATCH /api/auth/workspace/brand { brandName?, brandLogoUrl? } — AGENCY planındaki
 * kullanıcı kendi workspace'inin white-label markasını self-servis ayarlar (admin gerekmez).
 * brandLogoUrl http(s) URL (dosya yükleme değil — kodtabanı brandLogoUrl URL desenini izler).
 * Yalnız GÖNDERİLEN alan güncellenir (kısmi PATCH — updateMe deseni); boş string ilgili
 * alanı temizler (null). AGENCY değilse 403.
 */
export async function updateMyWorkspaceBrand(req, res) {
  const userId = req.user?.sub;
  if (!userId) throw new AppError('Oturum geçersiz.', 401);
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { workspaceId: true } });
  if (!me?.workspaceId) throw new AppError('Bağlı bir workspace bulunamadı.', 404);
  const ws = await prisma.workspace.findUnique({ where: { id: me.workspaceId }, select: { plan: true } });
  if (ws?.plan !== 'AGENCY') throw new AppError('White-label yalnızca AGENCY planında kullanılabilir.', 403, { code: 'PLAN_REQUIRED' });

  const data = {};
  if (req.body?.brandName !== undefined) {
    const rawName = req.body.brandName;
    data.brandName = rawName == null || String(rawName).trim() === '' ? null : String(rawName).trim().slice(0, 80);
  }
  if (req.body?.brandLogoUrl !== undefined) {
    data.brandLogoUrl = normalizeImageUrl(req.body.brandLogoUrl, 'Logo adresi');
  }
  if (!Object.keys(data).length) throw new AppError('Güncellenecek bir alan gönderilmedi.', 400);

  const updated = await prisma.workspace.update({ where: { id: me.workspaceId }, data, select: { brandName: true, brandLogoUrl: true } });
  await recordAudit({ action: 'workspace_brand_update', userId, workspaceId: me.workspaceId, ip: req.ip });
  res.status(200).json({ error: false, brandName: updated.brandName, brandLogoUrl: updated.brandLogoUrl });
}

/**
 * POST /api/auth/change-password { currentPassword, newPassword }
 * Mevcut parolayla re-auth → yeni parolayı BCRYPT_COST ile hashler, sessionVersion
 * bump + tüm refresh iptal (DİĞER oturumlar düşer); bu oturuma taze access+refresh döner.
 */
export async function changePassword(req, res) {
  const userId = req.user?.sub;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!validatePassword(newPassword)) throw new AppError('Yeni parola en az 8 karakter olmalı.', 400);

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, password: true } });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (!parolaKurulmusMu(user)) throw parolaKurulmamisHatasi();
  if (!currentPassword || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new AppError('Mevcut parola hatalı.', 401, { code: 'PASSWORD_REQUIRED' });
  }
  if (await bcrypt.compare(newPassword, user.password)) {
    throw new AppError('Yeni parola mevcut paroladan farklı olmalı.', 400);
  }

  const hashed = await bcrypt.hash(newPassword, env.BCRYPT_COST);
  await prisma.user.update({ where: { id: userId }, data: { password: hashed, sessionVersion: { increment: 1 } } });
  await revokeUserRefreshTokens(userId); // diğer tüm oturumlar düşer

  // Bu oturumu canlı tut: bumped sessionVersion ile taze access + yeni refresh.
  const updated = await prisma.user.findUnique({ where: { id: userId } });
  const token = signToken(updated);
  const { rawToken: refreshToken } = await issueRefreshToken(userId);
  await recordAudit({ action: 'password_change', userId, ip: req.ip });
  logger.info('[auth] parola değişti', { userId });
  res.status(200).json({ error: false, changed: true, token, refreshToken });
}

/** POST /api/auth/2fa/setup (JWT) — TOTP secret üret + ŞİFRELİ sakla (henüz ENABLE değil), QR döndür. */
export async function setup2fa(req, res) {
  if (!isEncryptionConfigured()) throw new AppError('Sır şifreleme yapılandırılmamış; 2FA kurulamaz.', 503);
  const userId = req.user?.sub;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, totpEnabled: true } });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (user.totpEnabled) throw new AppError('2FA zaten etkin. Önce devre dışı bırakın.', 400);
  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: encryptSecret(secret) } });
  const otpauthUrl = buildOtpAuthUrl(secret, user.email);
  const qr = await QRCode.toDataURL(otpauthUrl);
  // secret + QR yalnız kurulum sırasında döner (authenticator'a eklemek için).
  res.status(200).json({ error: false, secret, otpauthUrl, qr });
}

/** POST /api/auth/2fa/enable (JWT) { token } — kodu doğrula → ENABLE + yedek kodlar (BİR KEZ gösterilir). */
export async function enable2fa(req, res) {
  const userId = req.user?.sub;
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, totpSecret: true, totpEnabled: true } });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (user.totpEnabled) throw new AppError('2FA zaten etkin.', 400);
  if (!user.totpSecret || !isEncryptionConfigured()) throw new AppError('Önce 2FA kurulumunu başlatın.', 400);
  if (!verifyTotp(decryptSecret(user.totpSecret), token)) {
    throw new AppError('Kod doğrulanamadı. Authenticator uygulamanızdaki 6 haneli kodu girin.', 400, { code: 'INVALID_2FA' });
  }
  const { codes, hashes } = generateBackupCodes(10);
  await prisma.user.update({ where: { id: userId }, data: { totpEnabled: true, totpBackupCodes: hashes } });
  await recordAudit({ action: '2fa_enabled', userId, ip: req.ip });
  res.status(200).json({ error: false, enabled: true, backupCodes: codes });
}

/** POST /api/auth/2fa/disable (JWT) { password } — parola re-auth → 2FA kapat + secret/kodları temizle. */
export async function disable2fa(req, res) {
  const userId = req.user?.sub;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, password: true } });
  if (!user) throw new AppError('Oturum geçersiz.', 401);
  if (!parolaKurulmusMu(user)) throw parolaKurulmamisHatasi();
  if (!(await bcrypt.compare(password, user.password))) {
    throw new AppError('2FA kapatmak için mevcut parolanız gerekli.', 401, { code: 'PASSWORD_REQUIRED' });
  }
  await prisma.user.update({ where: { id: userId }, data: { totpEnabled: false, totpSecret: null, totpBackupCodes: [] } });
  await recordAudit({ action: '2fa_disabled', userId, ip: req.ip });
  res.status(200).json({ error: false, disabled: true });
}

/**
 * POST /api/auth/invite { email } — kendi workspace'ine ekip üyesi daveti gönderir (JWT).
 *
 * ⚠️⚠️⚠️ JETON ÇAĞIRANA DÖNMÜYOR, DAVET EDİLEN ADRESE POSTALANIYOR
 *    (2026-08-28 güvenlik düzeltmesi). Eskiden yanıt ham `token` ve `link`
 *    taşıyordu ve panel linki ekranda gösteriyordu ("e-posta gönderimi henüz
 *    yok, linki siz iletin"). Bu, HESAP ÖN-ELE GEÇİRME açığıydı:
 *      1. saldırgan kendi hesabını açıp doğruluyor,
 *      2. KURBANIN adresine pinli bir davet üretiyor ve jetonu ELİNE ALIYOR,
 *      3. daveti kendisi kabul ediyor; kurbanın adresine ait satır saldırganın
 *         bildiği bir parolayla ve saldırganın `workspaceId`'sinde açılıyor,
 *      4. kurban artık kaydolamıyor (409) ve hesabı devraldığında saldırganın
 *         workspace'inin İÇİNDE kalıyor: eklediği her site ve rapor
 *         workspace kapsamlı uçlardan saldırgana görünüyor, kullanımı
 *         saldırganın kotasından düşüyor, workspace'ten çıkış ucu YOK.
 *    ⚠️ E-POSTA PİNİ BU SALDIRIYI DURDURMUYOR: pini de saldırgan koyuyor.
 *       Durduran tek şey jetonun yalnız davet edilen posta kutusuna ulaşması.
 *    ⚠️ Bu yüzden `email` ARTIK ZORUNLU: pinsiz davet, adresi kabul anında
 *       yazdıran bir açık çek demekti.
 *    ⚠️ Üretimde yanıt jeton/link TAŞIMIYOR. Geliştirmede `devTokenPayload`
 *       ile dönüyor (testler ve yerel akış için); o yardımcı prod'da boş nesne
 *       veriyor. Nöbetçi: `test/workspace-invite.test.js`.
 */
export async function createWorkspaceInvite(req, res) {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId) throw new AppError('Davet için bir workspace gerekli (global ADMIN davet edemez).', 400);
  const email = normalizeEmail(req.body?.email);
  if (!email) throw new AppError('Davet edilecek e-posta adresi gerekli.', 400, { code: 'FIELDS_REQUIRED' });
  const { rawToken, expiresAt } = await issueWorkspaceInvite({ workspaceId, invitedById: req.user?.sub, email });
  const base = env.AUTH_PUBLIC_BASE_URL.replace(/\/$/, '');
  const link = `${base}/davet?token=${encodeURIComponent(rawToken)}`;

  const davetPostasi = await sendEmail({
    to: email,
    subject: 'Okami · Ekip daveti',
    purpose: 'workspace-invite',
    link,
    text: 'Bir Okami hesabı sizi kendi çalışma alanına davet etti.',
  });

  logger.info('[auth] workspace daveti gönderildi', {
    workspaceId,
    invitedBy: req.user?.sub,
    delivered: davetPostasi.delivered,
  });
  res.status(201).json({
    error: false,
    expiresAt,
    /* ⚠️ Çağıran gönderimin gerçekten olup olmadığını GÖRMELİ: SMTP kapalıysa
       panel "davet gönderildi" diye yalan söylememeli. */
    davetGonderildi: davetPostasi.delivered,
    emailDelivery: {
      sent: davetPostasi.delivered,
      configured: davetPostasi.configured,
      provider: davetPostasi.provider,
      fallback: davetPostasi.fallback || null,
    },
    ...devTokenPayload({ token: rawToken, link }),
  });
}

/**
 * POST /api/auth/accept-invite { token, email, password } — daveti kabul eder,
 * mevcut workspace'e CLIENT olarak katılır (yeni workspace açılmaz). Public + authLimiter.
 */
export async function acceptWorkspaceInvite(req, res) {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body || {};
  if (!email || !validatePassword(password)) throw new AppError('email ve en az 8 karakter password gerekli.', 400);

  const invite = await findValidInvite(token);
  if (!invite) throw new AppError('Davet geçersiz veya süresi dolmuş.', 400, { code: 'INVITE_INVALID' });
  /* ⚠️⚠️ PİN ZORUNLU, "varsa kontrol et" DEĞİL. Pinsiz davet, kabul anında
     adresi yazdıran bir açık çekti: saldırgan kendi workspace'ine pinsiz davet
     üretip kurbanın adresini yazabiliyordu. `createWorkspaceInvite` artık
     pinsiz davet üretmiyor, ama veritabanında ESKİ pinsiz davetler durabilir;
     bu satır onları da reddediyor (fail-closed). */
  if (!invite.email) throw new AppError('Davet geçersiz veya süresi dolmuş.', 400, { code: 'INVITE_INVALID' });
  if (invite.email !== email) throw new AppError('Bu davet farklı bir e-posta adresi için oluşturulmuş.', 400);

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('Bu email zaten kayıtlı.', 409);

  // Daveti ATOMİK sahiplen (tek-kullanım); kullanıcı OLUŞTURMADAN önce → race kapalı.
  const claimed = await claimInvite(invite.id);
  if (!claimed) throw new AppError('Davet az önce kullanıldı.', 409, { code: 'INVITE_USED' });

  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  let user;
  try {
    /* ⚠️⚠️ `emailVerifiedAt` YAZILIYOR ve bunun dayanağı ARTIK GERÇEK.
       Bayrağın anlamı tek: "bu posta kutusunun kontrolü BİZE gösterildi".
       Davet jetonu 2026-08-28'den beri çağırana DÖNMÜYOR, yalnız davet edilen
       adrese postalanıyor (gerekçenin tamamı `createWorkspaceInvite` başında).
       Yani jetonu elinde tutan kişi o kutunun sahibidir ve kabul etmesi
       doğrulama bağlantısına tıklamakla aynı şeyi gösteriyor.
       ⚠️⚠️ BU SATIR `createWorkspaceInvite`İN JETONU GİZLİ TUTMASINA BAĞLI.
          Orada jeton yanıta geri konursa buradaki dayanak çöker ve hesap
          ön-ele geçirme açığı aynen geri gelir: saldırgan kurbanın adresine
          "doğrulanmış" bir satır açar, `services/auth/googleHesap.js` o bayrağa
          bakıp ön-ele geçirme savunmasını atlar (parola silinmez,
          `sessionVersion` artmaz, refresh token'lar iptal edilmez).
          İkisi tek nöbetçide birlikte kolleniyor: `test/workspace-invite.test.js`.
       ⚠️ AYRI BİR DOĞRULAMA POSTASI GÖNDERİLMİYOR, bilerek. Denendi ve YANLIŞTI:
          o posta davet edilen adrese gider, tıklanınca `verifyEmail` jetonun
          userId'sine bakıp satırı doğrular; yani satırı kim açtıysa onu
          doğrulamış olur. Sahipliği gösteren şey davetin kendisi. */
    user = await prisma.user.create({
      data: { email, password: hash, role: 'CLIENT', workspaceId: invite.workspaceId, emailVerifiedAt: new Date() },
    });
  } catch (err) {
    // findUnique ↔ create arası e-posta yarışı: register'daki desenle 409 (500 + yanmış davet yerine net hata).
    if (err.code === 'P2002') throw new AppError('Bu email zaten kayıtlı.', 409);
    throw err;
  }

  const tokenJwt = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);
  logger.info('[auth] davet kabul edildi', { userId: user.id, workspaceId: invite.workspaceId });
  res.status(201).json({ error: false, token: tokenJwt, refreshToken, role: user.role, workspaceId: user.workspaceId });
}

/** POST /api/auth/register { email, password, workspaceName? } */
export async function register(req, res) {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body || {};
  const clip = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const fullName = clip(req.body?.name, 120);
  const workspaceName = clip(req.body?.workspaceName, 120);
  const sector = clip(req.body?.sector, 120);
  const website = clip(req.body?.website, 300);
  const phone = clip(req.body?.phone, 30);
  const heardFrom = clip(req.body?.heardFrom, 60);

  /* ⚠️⚠️ AĞ KAPISI KAYITTA DA VAR ve asıl işi burada. Hesap askısının tek
     başına açığı buydu: askıya alınan kişi aynı ağdan yeni bir hesap açıp
     devam edebiliyordu. Kapı doğrulamadan ÖNCE, çünkü yasaklı ağdan gelen
     isteğe e-posta/MX/disposable sorgularını çalıştırmanın anlamı yok. */
  await ipKapisi(req);

  if (!email || !validatePassword(password)) {
    throw new AppError('email ve en az 8 karakter password gerekli.', 400);
  }
  // register = onboarding birleşik akışı: hesap adımı minimal (ad soyad + e-posta + şifre).
  // Şirket/site/sektör onboarding sihirbazının sonraki adımlarında toplanır → burada zorunlu DEĞİL.
  if (!fullName) {
    throw new AppError('Ad soyad gerekli.', 400, { code: 'FIELDS_REQUIRED' });
  }
  // Yalnız DOLU alanlar — aksi halde aşağıdaki Object.keys() guard'ı ölü kalır (hep 3 key: {sector:null,...}).
  const signupMeta = Object.fromEntries(Object.entries({ sector, website, heardFrom }).filter(([, v]) => v != null));

  // Sahte/geçici e-posta savunması: format + disposable domain + (ops.) API + MX.
  // E-posta DOĞRULAMA akışının üstüne ek katman (junk hesap + free-kredi suistimali).
  const useApi = env.EMAIL_DISPOSABLE_API === 'true';
  // Cache (Redis) yalnız API açıkken: aynı domaini tekrar sorma → ücretsiz API rate-limit'ini
  // her kayıtta yeme. DİNAMİK import (statik import paylaşılan ioredis'i modül-yüklemede açar →
  // testlerde alt-süreç asılır; burada yalnız prod/API-açık yolunda yüklenir).
  let emailCache;
  if (useApi) {
    const { cacheGet, cacheSet } = await import('../services/cache/redisCache.js');
    emailCache = { get: (k) => cacheGet(k), set: (k, v) => cacheSet(k, v, 7 * 24 * 3600) };
  }
  const emailCheck = await validateRegistrationEmail(email, {
    blockDisposable: env.BLOCK_DISPOSABLE_EMAILS === 'true',
    extraBlocked: env.EXTRA_BLOCKED_EMAIL_DOMAINS ? env.EXTRA_BLOCKED_EMAIL_DOMAINS.split(',') : [],
    requireMx: env.REQUIRE_EMAIL_MX === 'true',
    useApi,
    apiUrl: env.EMAIL_DISPOSABLE_API_URL || undefined,
    cache: emailCache,
    // Otomatik büyüyen kara liste (junk-cleanup silinen disposable domainleri ekler).
    blockedDomainCheck: (d) => isDomainBlocked(d, prisma),
  });
  if (!emailCheck.ok) throw new AppError(emailCheck.message, 400, { code: emailCheck.code });

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('Bu email zaten kayıtlı.', 409);

  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName || fullName,
          plan: 'FREE',
          ...(Object.keys(signupMeta).length ? { signupMeta } : {}),
        },
      });
      /* ⚠️⚠️ AÇILIŞ KREDİSİ AYNI İŞLEMDE (2026-10-02). Yüklenmezse yeni
         kullanıcı kaydolduğu gün hiçbir ölçüm yapamaz: kurulum slotu açılır
         (kredisiz) ama hemen ardından koşan ilk ölçüm 10 kredi ister ve bakiye
         0'dır. Kayıt işleminin DIŞINA alınamaz: işlem geri alınırsa kredi
         yüklenmiş ama workspace yok olurdu. */
      await krediBasla(workspace.id, { plan: 'FREE', db: tx });
      const user = await tx.user.create({
        data: {
          email,
          password: hash,
          name: fullName,
          phone,
          // Self-serve kullanıcı workspace-SCOPED olmalı. 'ADMIN' rolü global
          // süper-yöneticidir (tüm workspace'leri görür) ve yalnız platform
          // operatörüne (seed) aittir; aksi halde kayıt olan herkes diğer
          // workspace'lerin sitelerini görür (multi-tenant sızıntı).
          role: 'CLIENT',
          workspaceId: workspace.id,
        },
      });
      const issued = await issueAuthToken(
        user.id,
        AUTH_TOKEN_TYPES.VERIFY_EMAIL,
        env.AUTH_VERIFY_TOKEN_TTL_MINUTES,
        tx
      );
      return { workspace, user, verificationToken: issued.rawToken };
    });
  } catch (err) {
    if (err.code === 'P2002') throw new AppError('Bu email zaten kayıtlı.', 409);
    throw err;
  }

  // Otomatik giriş (register = onboarding birleşik akışı): sihirbazın onboard adımları auth
  // ister. E-posta doğrulaması NON-BLOCKING — token döner, doğrulama e-postası yine gider,
  // panelde nag gösterilir. Disposable-email savunması yukarıda korunur.
  const token = signToken(created.user);
  const { rawToken: refreshToken } = await issueRefreshToken(created.user.id);

  const verificationLink = authLink('/verify-email', created.verificationToken);
  const verificationEmail = await sendEmail({
    to: email,
    subject: 'Okami · E-posta doğrulama',
    purpose: 'verify-email',
    link: verificationLink,
    text: 'Okami hesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın. Tek tıklama yeterli.',
  });

  /* ——— META DÖNÜŞÜMÜ (CompleteRegistration) ———
     ⚠️⚠️ TARAYICI İKİZİ YOK, BİLEREK. Kayıt başarılı olunca akış doğrudan
        panele geçiyor ve panele piksel KOYULMUYOR: ürünün içinde gezinen
        müşteriyi reklam ağına raporlamak, ölçüm satan bir ürünün duruşuyla
        çelişir ve panelin her ekranı bir "PageView" üretirdi. Sunucu kanalı
        zaten `_fbp`/`_fbc` çerezlerini bu isteğin başlığından okuyor, yani
        reklamdan gelen kaydın atfı kaybolmuyor.
     ⚠️ `event_id` sunucudan üretiliyor (`kayit:<kullanıcı kimliği>`) ve tekil:
        aynı kullanıcı ikinci kez kayıt olamıyor (`email` benzersiz), yani
        aynı kimlik iki kez gitmiyor. İleride tarayıcı kanalı eklenirse AYNI
        dizgeyi üretmek ZORUNDA.
     ⚠️ `await` YOK, `.catch` VAR: kayıt yanıtı Meta'nın gecikmesine
        bağlanamaz; `catch`siz reddedilen söz süreci düşürebiliyor.
     ⚠️ E-POSTA GUARD'INDAN SONRA (bu satıra ulaşan kayıt geçerli): geçici
        adresle açılan hesap reklam hesabına dönüşüm yazmıyor. */
  metaOlayiIlet({
    req,
    olay: OLAYLAR.KAYIT,
    olayKimligi: donusumKimligi('kayit', created.user.id),
    eposta: created.user.email,
    disKimlik: created.user.id,
  }).catch(() => {});

  res.status(201).json({
    error: false,
    token,
    refreshToken,
    role: created.user.role,
    workspace: {
      id: created.workspace.id,
      name: created.workspace.name,
      plan: created.workspace.plan,
    },
    user: {
      id: created.user.id,
      email: created.user.email,
      role: created.user.role,
      workspaceId: created.user.workspaceId,
      emailVerifiedAt: created.user.emailVerifiedAt,
    },
    verificationEmailSent: verificationEmail.delivered,
    emailDelivery: {
      sent: verificationEmail.delivered,
      configured: verificationEmail.configured,
      provider: verificationEmail.provider,
      fallback: verificationEmail.fallback || null,
    },
    ...devTokenPayload({ verificationLink }),
  });
}

/** POST /api/auth/verify-email { token } */
export async function verifyEmail(req, res) {
  const token = await consumeAuthToken(req.body?.token, AUTH_TOKEN_TYPES.VERIFY_EMAIL);
  const user = await prisma.user.update({
    where: { id: token.userId },
    data: { emailVerifiedAt: new Date() },
    select: { id: true, email: true, emailVerifiedAt: true },
  });
  res.status(200).json({ error: false, verified: true, user });
}

/** POST /api/auth/resend-verification { email } */
export async function resendVerification(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!email) throw new AppError('email gerekli.', 400);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true },
  });
  let verificationLink = null;
  let verificationEmail = null;
  if (user && !user.emailVerifiedAt) {
    const issued = await issueAuthToken(
      user.id,
      AUTH_TOKEN_TYPES.VERIFY_EMAIL,
      env.AUTH_VERIFY_TOKEN_TTL_MINUTES
    );
    verificationLink = authLink('/verify-email', issued.rawToken);
    verificationEmail = await sendEmail({
      to: user.email,
      subject: 'Okami · E-posta doğrulama',
      purpose: 'verify-email',
      link: verificationLink,
      text: 'Okami hesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın. Tek tıklama yeterli.',
    });
  }

  res.status(200).json({
    error: false,
    message: 'Bu e-posta doğrulanmamış bir hesaba aitse doğrulama bağlantısı gönderildi.',
    ...devTokenPayload({
      ...(verificationLink ? { verificationLink } : {}),
      emailDelivery: verificationEmail
        ? {
          sent: verificationEmail.delivered,
          configured: verificationEmail.configured,
          provider: verificationEmail.provider,
          fallback: verificationEmail.fallback || null,
        }
        : null,
    }),
  });
}

/** POST /api/auth/forgot-password { email } */
export async function forgotPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!email) throw new AppError('email gerekli.', 400);

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  let resetLink = null;
  let resetEmail = null;
  if (user) {
    const issued = await issueAuthToken(
      user.id,
      AUTH_TOKEN_TYPES.RESET_PASSWORD,
      env.AUTH_RESET_TOKEN_TTL_MINUTES
    );
    resetLink = authLink('/reset-password', issued.rawToken);
    resetEmail = await sendEmail({
      to: user.email,
      subject: 'Okami · Şifre sıfırlama',
      purpose: 'reset-password',
      link: resetLink,
      text: 'Okami şifrenizi sıfırlamak için bağlantıyı kullanın.',
    });
  }

  res.status(200).json({
    error: false,
    message: 'Bu email kayıtlıysa şifre sıfırlama bağlantısı oluşturuldu.',
    ...devTokenPayload({
      ...(resetLink ? { resetLink } : {}),
      emailDelivery: resetEmail
        ? {
          sent: resetEmail.delivered,
          configured: resetEmail.configured,
          provider: resetEmail.provider,
          fallback: resetEmail.fallback || null,
        }
        : null,
    }),
  });
}

/** POST /api/auth/reset-password { token, password } */
export async function resetPassword(req, res) {
  const { password } = req.body || {};
  if (!validatePassword(password)) {
    throw new AppError('En az 8 karakter password gerekli.', 400);
  }

  const token = await consumeAuthToken(req.body?.token, AUTH_TOKEN_TYPES.RESET_PASSWORD);
  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  await prisma.user.update({
    where: { id: token.userId },
    data: { password: hash, sessionVersion: { increment: 1 } },
  });
  // sessionVersion bump access JWT'leri düşürür; refresh token'ları da iptal et.
  await revokeUserRefreshTokens(token.userId);

  res.status(200).json({ error: false, reset: true });
}

/** POST /api/auth/users  { email, password, role, tenantId }  — ADMIN only */
export async function createUser(req, res) {
  const { email, password, role, workspaceId } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 8) {
    throw new AppError('email ve en az 8 karakter password gerekli.', 400);
  }
  const validRole = role === 'ADMIN' || role === 'CLIENT' ? role : 'CLIENT';
  const hash = await bcrypt.hash(password, env.BCRYPT_COST);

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

export default {
  login,
  register,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  createUser,
};
