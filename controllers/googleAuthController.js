/**
 * Google ile kaydol/giriş — HTTP katmanı.
 *
 *   GET  /api/auth/google           → Google onay ekranına yönlendirir
 *   GET  /api/auth/google/callback  → Google'ın döndüğü yer (public)
 *   POST /api/auth/google/exchange  → paneldeki tek kullanımlık bilet takası
 *
 * ⚠️⚠️ TOKEN ADRESTE TAŞINMIYOR VE BU KARARIN ÖLÇÜLMÜŞ BİR GEREKÇESİ VAR.
 *    `services/payments/tesekkurJetonu.js` başlığı, adreste jeton taşımanın
 *    kapatılamayan üç sızıntı yolunu belgeliyor: gtag sayfanın TAM adresini
 *    `page_location` olarak Google'a gönderiyor, ters vekil erişim kaydı istek
 *    satırını ham yazıyor, ve tarayıcı geçmişi/Referer. Orada taşınan şey bir
 *    makbuz jetonuydu; burada taşınacak olan OTURUMUN KENDİSİ. Bu yüzden
 *    callback adrese hiçbir sır koymuyor:
 *      1. oturum bir kez kullanılabilir BİLETE bağlanıyor (Redis, 120 sn),
 *      2. bilet `HttpOnly` + `Secure` + `SameSite=Lax` çerezle veriliyor,
 *      3. panel `?google=1` işaretini görüp bileti POST ile takas ediyor,
 *      4. takas çerezi siliyor.
 *    Adreste yalnız `google=1` var; o da sır değil, bir tetikleyici.
 *
 * ⚠️ ÇEREZ YOLU DAR (`/api/auth/google/exchange`): panelin geri kalanı ve
 *    `/api/*` uçlarının tamamı bu çerezi hiç görmüyor. Uygulama Bearer JWT
 *    kullanıyor ve `Allow-Credentials` göndermiyor; bu tek çerez o kuralın
 *    istisnası değil, ondan tamamen ayrı bir yolda yaşıyor.
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import logger from '../services/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import { issueRefreshToken } from '../services/auth/refreshTokens.js';
import { recordAudit } from '../services/audit/auditLog.js';
import {
  isGoogleLoginConfigured,
  buildLoginConsentUrl,
  exchangeCodeForGoogleProfile,
} from '../services/auth/googleAuth.js';
import { googleHesabiCoz } from '../services/auth/googleHesap.js';
import { ikiAsamaliDogrula } from '../services/auth/ikiAsamali.js';
import prisma from '../services/db/prisma.js';

/** State JWT ömrü. Kullanıcı onay ekranında bu kadar oyalanabilir. */
const STATE_TTL = '10m';
/** Biletin ömrü: panelin sayfayı açıp takas etmesi saniyeler sürüyor. */
const BILET_TTL_SN = 120;
const BILET_ONEK = 'google:bilet:';
const IKI_ASAMA_ONEK = 'google:2fa:';
/* Kullanıcı authenticator uygulamasını açıp kodu yazacak; 120 sn dar. */
const IKI_ASAMA_TTL_SN = 300;
const CEREZ_ADI = 'okami_google_bilet';
/* ⚠️⚠️ STATE ÇEREZİ: `state` JWT'sini İSTEYEN TARAYICIYA BAĞLIYOR.
   Bu olmadan state yalnız kendi imzasıyla doğrulanıyordu, yani SALDIRGANIN
   ürettiği bir state kurbanın tarayıcısında da geçerliydi. Saldırı (ölçüldü,
   08-20 denetimi): saldırgan kendi Google hesabıyla bir `state`+`code` çifti
   üretir, kurbanı `/api/auth/google/callback?state=…&code=…` adresine düşürür,
   sunucu SALDIRGANIN hesabına oturum açar ve bileti kurbanın tarayıcısına
   yazar. Kurban artık saldırganın workspace'inde çalışıyor ve fatura formuna
   girdiği TCKN, adres, telefon saldırganın hesabına düşüyor.
   ⚠️ Çerezde nonce'un KENDİSİ, state'te SHA-256'sı duruyor: çerez okunsa bile
      state üretilemez, state okunsa bile çerez üretilemez.
   ⚠️ Tek kullanımlık: callback çerezi siliyor, yani aynı state ikinci kez
      oynatılamıyor (eski hâlinde 10 dakika boyunca sınırsız tekrar edilebilirdi). */
const STATE_CEREZ_ADI = 'okami_google_state';
const STATE_CEREZ_YOLU = '/api/auth/google/callback';
const CEREZ_YOLU = '/api/auth/google/exchange';

/**
 * Cache modülü DİNAMİK import ediliyor.
 *
 * ⚠️⚠️ STATİK IMPORT TEST SÜRECİNİ ASIYOR. `services/cache/redisCache.js`
 *    `queue/connection.js`i çekiyor, o da modül yüklenirken IORedis bağlantısı
 *    açıyor; controller'ı import eden her test dosyasının alt-süreci bitmiyor.
 *    Depo bu tuzağı `services/insights/actionWriter.js` ve `authController`
 *    notlarında zaten belgelemiş, çözümü de aynı: dinamik import.
 */
async function cacheModulu(enjekte) {
  /* ⚠️ `enjekte` yalnız testlerden geliyor (dördüncü parametre). Express
     handler'a hep üç argüman veriyor, yani üretimde her zaman `undefined`.
     Depo bu deseni zaten kullanıyor: `exchangeCodeForGoogleProfile(code,
     { requestFn })`, `ikiAsamaliDogrula(user, girdi, { db })`. */
  return enjekte || import('../services/cache/redisCache.js');
}

/** Hata dalında kullanıcıyı geri göndereceğimiz ekran. */
function girisAdresi(kod) {
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/login?google_hata=${encodeURIComponent(kod)}`;
}

/** İstek başlığından tek bir çerezi okur (yeni bağımlılık almamak için elle). */
function cerezOku(req, ad) {
  const ham = req.headers?.cookie;
  if (typeof ham !== 'string' || !ham) return '';
  for (const parca of ham.split(';')) {
    const esit = parca.indexOf('=');
    if (esit === -1) continue;
    if (parca.slice(0, esit).trim() === ad) return decodeURIComponent(parca.slice(esit + 1).trim());
  }
  return '';
}

function cerezYaz(res, deger) {
  /* ⚠️ `Secure` yalnız üretimde: yerelde `http://localhost` üzerinden çalışan
     geliştirme akışında tarayıcı `Secure` çerezi hiç saklamaz ve giriş sessizce
     kırılırdı. Üretimde HTTPS zorunlu (Caddy), yani koşul gerçek bir taviz
     değil, ortam farkı. */
  const parcalar = [
    `${CEREZ_ADI}=${encodeURIComponent(deger)}`,
    `Path=${CEREZ_YOLU}`,
    `Max-Age=${BILET_TTL_SN}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (env.NODE_ENV === 'production') parcalar.push('Secure');
  res.append('Set-Cookie', parcalar.join('; '));
}

function stateCereziYaz(res, deger) {
  const parcalar = [
    `${STATE_CEREZ_ADI}=${encodeURIComponent(deger)}`,
    `Path=${STATE_CEREZ_YOLU}`,
    'Max-Age=600',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (env.NODE_ENV === 'production') parcalar.push('Secure');
  res.append('Set-Cookie', parcalar.join('; '));
}

function stateCereziniSil(res) {
  res.append('Set-Cookie', `${STATE_CEREZ_ADI}=; Path=${STATE_CEREZ_YOLU}; Max-Age=0; HttpOnly; SameSite=Lax`);
}

/** Nonce'un state'e giren hâli. Çerezde ham değer, state'te bu duruyor. */
function nonceOzeti(ham) {
  return crypto.createHash('sha256').update(String(ham)).digest('base64url');
}

function cerezSil(res) {
  res.append('Set-Cookie', `${CEREZ_ADI}=; Path=${CEREZ_YOLU}; Max-Age=0; HttpOnly; SameSite=Lax`);
}

/** GET /api/auth/google — Google onay ekranına yönlendir. */
export async function googleStart(req, res) {
  if (!isGoogleLoginConfigured()) {
    throw new AppError('Google ile giriş yapılandırılmamış.', 503, { code: 'GOOGLE_AUTH_UNCONFIGURED' });
  }
  /* ⚠️ STATE CSRF İÇİN VE İÇİNDE `nonce` VAR: `purpose` olmadan GSC akışının
     state'i buraya, buranınki oraya geçerdi (iki akış aynı JWT sırrını
     kullanıyor). `nonce` ise aynı state'in ikinci kez kullanılmasını
     anlamsızlaştırıyor; kod zaten tek kullanımlık ama state'in de tekrar
     oynatılabilir görünmemesi gerekiyor. */
  const nonce = crypto.randomBytes(32).toString('base64url');
  const state = jwt.sign(
    { purpose: 'google-login', nonce: nonceOzeti(nonce) },
    env.JWT_SECRET,
    { expiresIn: STATE_TTL },
  );
  stateCereziYaz(res, nonce);
  const loginHint = typeof req.query?.email === 'string' ? req.query.email.slice(0, 200) : null;
  return res.redirect(302, buildLoginConsentUrl({ state, loginHint }));
}

/** GET /api/auth/google/callback — Google buraya döner (public). */
export async function googleCallback(req, res, _next, { cache, requestFn } = {}) {
  if (!isGoogleLoginConfigured()) return res.redirect(302, girisAdresi('kapali'));

  /* Kullanıcı onay ekranında "iptal" derse Google `error=access_denied` yollar;
     bu bir arıza değil, sessizce giriş ekranına dönülüyor. */
  if (req.query?.error) return res.redirect(302, girisAdresi('iptal'));

  /* ⚠️⚠️ ÇEREZ ÖNCE OKUNUP HER HÂLDE SİLİNİYOR: başarısız denemede de tek
     kullanımlık kalsın, yoksa saldırgan aynı çerezle tekrar deneyebilirdi. */
  const stateNonce = cerezOku(req, STATE_CEREZ_ADI);
  stateCereziniSil(res);
  try {
    const claims = jwt.verify(String(req.query?.state || ''), env.JWT_SECRET, { algorithms: ['HS256'] });
    if (claims?.purpose !== 'google-login') return res.redirect(302, girisAdresi('state'));
    /* Bu tarayıcı bu akışı gerçekten başlattı mı? Gerekçe `STATE_CEREZ_ADI`de. */
    const beklenen = Buffer.from(String(claims.nonce || ''));
    const gelen = Buffer.from(nonceOzeti(stateNonce));
    if (!stateNonce || beklenen.length !== gelen.length || !crypto.timingSafeEqual(beklenen, gelen)) {
      logger.warn('[google] state bu tarayıcıya ait değil, giriş reddedildi', { ip: req.ip });
      return res.redirect(302, girisAdresi('state'));
    }
  } catch {
    return res.redirect(302, girisAdresi('state'));
  }

  const profil = await exchangeCodeForGoogleProfile(String(req.query?.code || ''), requestFn ? { requestFn } : {});
  if (!profil.ok) {
    /* ⚠️ Sağlayıcı metni adrese KONMUYOR, yalnız kısa bir kod. Ayrıntı log'da. */
    logger.warn('[google] profil alınamadı', { kod: profil.kod, detay: profil.detay || '' });
    return res.redirect(302, girisAdresi(profil.kod === 'GOOGLE_EPOSTA_DOGRULANMAMIS' ? 'dogrulanmamis' : 'profil'));
  }

  let cozum;
  try {
    cozum = await googleHesabiCoz(profil);
  } catch (err) {
    if (err?.kod === 'GOOGLE_BASKA_HESABA_BAGLI') return res.redirect(302, girisAdresi('baska-hesap'));
    throw err;
  }

  const { user, yeni, baglandi, parolaIptal } = cozum;

  /* ⚠️⚠️ 2FA GOOGLE AKIŞINDA DA ZORUNLU (08-20 denetim bulgusu). Bu kapı
     yokken `totpEnabled` yalnız `select` ediliyor, hiç okunmuyordu: TOTP'yi
     AÇMIŞ bir kullanıcı "Google ile devam et" diyerek ikinci adımı tamamen
     atlayabiliyordu. Google hesabı ele geçmiş bir saldırgan doğrudan
     giriyordu, oysa TOTP tam olarak o senaryo için açılmıştı.
     ⚠️ Burada token ÜRETİLMİYOR: bilete yalnız "şu kullanıcı ikinci adımı
        bekliyor" yazılıyor. Oturum ancak `googleIkiAsamali` kodu doğrulayınca
        açılıyor, yani bilet çalınsa bile kod olmadan işe yaramıyor. */
  const { cacheGet, cacheSet } = await cacheModulu(cache);
  const bilet = crypto.randomBytes(32).toString('base64url');
  const anahtar = `${BILET_ONEK}${bilet}`;

  if (user.totpEnabled) {
    await cacheSet(anahtar, { asama: '2fa', userId: user.id, yeni, parolaIptal, ad: user.name || '' }, BILET_TTL_SN);
    if (!(await cacheGet(anahtar))) {
      logger.error('[google] bilet saklanamadı, giriş açılmadı');
      return res.redirect(302, girisAdresi('bilet'));
    }
    await recordAudit({
      action: 'google_2fa_bekliyor', userId: user.id, workspaceId: user.workspaceId,
      ip: req.ip, targetType: 'email', targetId: user.email,
    });
    cerezYaz(res, bilet);
    const kok = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
    return res.redirect(302, `${kok}${yeni ? '/kurulum' : '/dashboard'}?google=1`);
  }

  const token = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);

  await cacheSet(anahtar, {
    token, refreshToken, role: user.role, workspaceId: user.workspaceId, yeni, parolaIptal,
    /* Google zaten adı verdi; sihirbaz fatura formunu bununla dolduruyor.
       Aynı bilgiyi ikinci kez sormamak kayıt akışının da kuralı. */
    ad: user.name || '',
  }, BILET_TTL_SN);
  /* ⚠️⚠️ YAZMA GERİ OKUNARAK DOĞRULANIYOR, DÖNÜŞ DEĞERİNE BAKILMIYOR.
     `cacheSet` hatayı YUTUYOR ve her hâlde `undefined` dönüyor (o modül bir
     ÖNBELLEK için yazıldı, orada yutmak doğru). Burada yutulan hata sessiz bir
     giriş arızasına dönüşürdü: kullanıcı panele düşer, bilet yoktur, ekranda
     sebepsiz bir hata görür. Bir fazladan Redis turu, giriş yolunda ucuz.
     ⚠️⚠️ FAIL-CLOSED: Redis yoksa giriş AÇILMIYOR. Bileti atlayıp token'ı
        adrese koymak, tam da kaçındığımız sızıntıyı "çalışsın" diye geri
        getirirdi. */
  if (!(await cacheGet(anahtar))) {
    logger.error('[google] bilet saklanamadı, giriş açılmadı');
    return res.redirect(302, girisAdresi('bilet'));
  }

  await recordAudit({
    action: yeni ? 'google_signup' : (baglandi ? 'google_link' : 'google_login'),
    userId: user.id,
    workspaceId: user.workspaceId,
    ip: req.ip,
    targetType: 'email',
    targetId: user.email,
    meta: { parolaIptal },
  });

  cerezYaz(res, bilet);
  const base = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  /* Yeni hesap doğrudan kurulum sihirbazına; mevcut hesap panele. */
  return res.redirect(302, `${base}${yeni ? '/kurulum' : '/dashboard'}?google=1`);
}

/** POST /api/auth/google/exchange — bileti gerçek oturuma çevirir. */
export async function googleExchange(req, res, _next, { cache } = {}) {
  const bilet = cerezOku(req, CEREZ_ADI);
  cerezSil(res);
  if (!bilet) throw new AppError('Google giriş bileti bulunamadı.', 400, { code: 'GOOGLE_TICKET_MISSING' });

  const { cacheGet, cacheDel, cacheSet } = await cacheModulu(cache);
  /* ⚠️ `cacheGet` JSON'u KENDİSİ çözüyor; burada ikinci bir `JSON.parse`
     nesneyi değil dizeyi bekler ve her seferinde patlardı. */
  const veri = await cacheGet(`${BILET_ONEK}${bilet}`);
  /* ⚠️ TEK KULLANIM: okur okumaz siliniyor. Yarış penceresi teorik olarak açık
     (`GET` + `DEL` atomik değil) ama bileti ele geçirmek `HttpOnly` çerezi
     okumayı gerektiriyor; o erişim varsa zaten oturumun kendisi alınabilir. */
  await cacheDel(`${BILET_ONEK}${bilet}`);
  /* ⚠️⚠️ İKİNCİ ADIM BEKLEYEN BİLET: token YOK, `asama:'2fa'` var. İstemciye
     kısa ömürlü bir DOĞRULAMA BİLETİ dönüyor; oturum ancak
     `POST /api/auth/google/2fa` kodu doğrulayınca açılıyor. Bu bilet tek
     başına yetki taşımıyor, yalnız "hangi kullanıcı ikinci adımı bekliyor"
     diyor ve kod olmadan hiçbir işe yaramıyor. */
  if (veri && veri.asama === '2fa') {
    const dogrulamaBileti = crypto.randomBytes(32).toString('base64url');
    await cacheSet(`${IKI_ASAMA_ONEK}${dogrulamaBileti}`, {
      userId: veri.userId, yeni: veri.yeni, parolaIptal: veri.parolaIptal, ad: veri.ad || '',
    }, IKI_ASAMA_TTL_SN);
    return res.status(200).json({ error: false, totpRequired: true, dogrulamaBileti });
  }
  if (!veri?.token) {
    throw new AppError('Google giriş bileti geçersiz ya da süresi dolmuş.', 400, { code: 'GOOGLE_TICKET_INVALID' });
  }

  return res.status(200).json({
    error: false,
    token: veri.token,
    refreshToken: veri.refreshToken,
    role: veri.role,
    workspaceId: veri.workspaceId,
    yeni: Boolean(veri.yeni),
    ad: typeof veri.ad === 'string' ? veri.ad : '',
    /* Panel bunu görürse kullanıcıya "parolan sıfırlandı" diyecek; sessizce
       geçmek, kullanıcının bir daha parolayla giremeyeceğini gizlemek olurdu. */
    parolaIptal: Boolean(veri.parolaIptal),
  });
}

/**
 * POST /api/auth/google/2fa — Google akışının ikinci adımı.
 *
 * ⚠️ Doğrulama `services/auth/ikiAsamali.js`te, parola girişiyle AYNI kod.
 *    Kopyalamak bu depodaki en pahalı hata sınıfını (elle ikiz) kimlik koduna
 *    sokardı; yedek kodun tek kullanımlığını sağlayan koşullu güncelleme de
 *    orada duruyor.
 * ⚠️ Bilet okur okumaz siliniyor: yanlış kod girildiğinde kullanıcı akışa
 *    baştan başlıyor. Bu bilerek sert; bilet 5 dakikalık ve deneme sayacı
 *    tutmak yerine tek denemede kesmek daha basit ve daha güvenli.
 */
export async function googleIkiAsamali(req, res, _next, { cache } = {}) {
  const bilet = typeof req.body?.dogrulamaBileti === 'string' ? req.body.dogrulamaBileti : '';
  if (!bilet) throw new AppError('Doğrulama bileti eksik.', 400, { code: 'GOOGLE_2FA_TICKET_MISSING' });

  const { cacheGet, cacheDel } = await cacheModulu(cache);
  const anahtar = `${IKI_ASAMA_ONEK}${bilet}`;
  const veri = await cacheGet(anahtar);
  await cacheDel(anahtar);
  if (!veri?.userId) {
    throw new AppError('Doğrulama süresi doldu, yeniden giriş yap.', 400, { code: 'GOOGLE_2FA_EXPIRED' });
  }

  const user = await prisma.user.findUnique({
    where: { id: veri.userId },
    select: { id: true, email: true, role: true, workspaceId: true, sessionVersion: true,
      totpEnabled: true, totpSecret: true, totpBackupCodes: true },
  });
  if (!user) throw new AppError('Kullanıcı bulunamadı.', 404);

  const sonuc = await ikiAsamaliDogrula(user, {
    totpToken: req.body?.totpToken,
    backupCode: req.body?.backupCode,
  });
  if (!sonuc.ok) {
    await recordAudit({ action: 'google_2fa_failed', userId: user.id, ip: req.ip,
      targetType: 'email', targetId: user.email });
    throw new AppError('Geçersiz 2FA kodu.', 401, { code: 'INVALID_2FA' });
  }

  const token = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);
  await recordAudit({ action: 'google_login', userId: user.id, workspaceId: user.workspaceId,
    ip: req.ip, targetType: 'email', targetId: user.email, meta: { ikiAsamali: true } });

  return res.status(200).json({
    error: false, token, refreshToken, role: user.role, workspaceId: user.workspaceId,
    yeni: Boolean(veri.yeni), parolaIptal: Boolean(veri.parolaIptal), ad: veri.ad || '',
  });
}

export default { googleStart, googleCallback, googleExchange, googleIkiAsamali };
