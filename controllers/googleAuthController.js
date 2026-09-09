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
import { yasakliMi, yasakHatasi } from '../services/auth/hesapYasagi.js';
import { ipYasakliMi } from '../services/auth/ipYasagi.js';
import { recordAudit, countRecentAuthFailures } from '../services/audit/auditLog.js';
import {
  isGoogleLoginConfigured,
  buildLoginConsentUrl,
  exchangeCodeForGoogleProfile,
} from '../services/auth/googleAuth.js';
import { googleHesabiCoz, googleBagiUygula } from '../services/auth/googleHesap.js';
import { ikiAsamaliDogrula } from '../services/auth/ikiAsamali.js';
import {
  nonceUret, nonceOzeti, cerezAdi, jtiUret, cerezOku, cerezYaz as cerezYazOrtak,
  cerezSil as cerezSilOrtak, nonceEslesiyorMu,
} from '../services/auth/oauthState.js';
import prisma from '../services/db/prisma.js';

/** State JWT ömrü. Kullanıcı onay ekranında bu kadar oyalanabilir. */
const STATE_TTL = '10m';
/** Biletin ömrü: panelin sayfayı açıp takas etmesi saniyeler sürüyor. */
const BILET_TTL_SN = 120;
const BILET_ONEK = 'google:bilet:';
const IKI_ASAMA_ONEK = 'google:2fa:';
/* Kullanıcı authenticator uygulamasını açıp kodu yazacak; 120 sn dar. */
const IKI_ASAMA_TTL_SN = 300;
/* ⚠️⚠️ KİLİT EŞİKLERİ PAROLA YOLUYLA AYNI KAYNAKTAN. Gerekçe ve iki kilidin
   farkı `controllers/authController.js`te uzun uzun yazılı; burada tekrarlanmıyor
   ki ikisi ayrışmasın. Sayılar `config/env.js` üzerinden ortak. */
const KILIT_PENCERE_MS = (Number(env.AUTH_LOCK_WINDOW_MIN) || 15) * 60 * 1000;
const KILIT_EPOSTA_MAX = Number(env.AUTH_LOCK_EMAIL_MAX) || 5;
const KILIT_IP_MAX = Number(env.AUTH_LOCK_IP_MAX) || 20;
const KILIT_SERT_MAX = Number(env.AUTH_HARD_LOCK_MAX) || 15;
const CEREZ_ADI = 'okami_google_bilet';
/* ⚠️⚠️ STATE ÇEREZİ: `state` JWT'sini İSTEYEN TARAYICIYA BAĞLIYOR. Saldırı
   modeli ve tasarım gerekçesi `services/auth/oauthState.js` başlığında; aynı
   açık Search Console akışında da vardı, o yüzden mekanizma ortak.
   ⚠️ Tek kullanımlık: callback çerezi HER HÂLDE siliyor, yani aynı state ikinci
      kez oynatılamıyor (eski hâlinde 10 dakika boyunca sınırsız tekrar
      edilebilirdi). */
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

function cerezYaz(res, deger) {
  cerezYazOrtak(res, { ad: CEREZ_ADI, yol: CEREZ_YOLU, deger, saniye: BILET_TTL_SN });
}
function cerezSil(res) {
  cerezSilOrtak(res, { ad: CEREZ_ADI, yol: CEREZ_YOLU });
}
/* ⚠️ Çerez adı state'in `jti`sine bağlı: iki sekmede aynı anda başlatılan iki
   giriş birbirinin çerezini ezmiyor. Gerekçe `oauthState.js` → `cerezAdi`. */
function stateCereziYaz(res, jti, deger) {
  cerezYazOrtak(res, { ad: cerezAdi(STATE_CEREZ_ADI, jti), yol: STATE_CEREZ_YOLU, deger, saniye: 600 });
}
function stateCereziniSil(res, jti) {
  cerezSilOrtak(res, { ad: cerezAdi(STATE_CEREZ_ADI, jti), yol: STATE_CEREZ_YOLU });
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
  const nonce = nonceUret();
  const jti = jtiUret();
  const state = jwt.sign(
    { purpose: 'google-login', nonce: nonceOzeti(nonce), jti },
    env.JWT_SECRET,
    { expiresIn: STATE_TTL },
  );
  stateCereziYaz(res, jti, nonce);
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
  /* ⚠️ Çerez adı state'ten çözülüyor, o yüzden state ÖNCE doğrulanıyor; ama
     imzası geçersiz bir state'ten ad türetmemek için `jti` yalnız doğrulama
     BAŞARILI olunca kullanılıyor. */
  let claims = null;
  try {
    claims = jwt.verify(String(req.query?.state || ''), env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.redirect(302, girisAdresi('state'));
  }
  const stateNonce = cerezOku(req, cerezAdi(STATE_CEREZ_ADI, claims?.jti));
  stateCereziniSil(res, claims?.jti);
  try {
    if (claims?.purpose !== 'google-login') return res.redirect(302, girisAdresi('state'));
    /* Bu tarayıcı bu akışı gerçekten başlattı mı? Gerekçe `oauthState.js`te. */
    if (!nonceEslesiyorMu(claims.nonce, stateNonce)) {
      logger.warn('[google] state bu tarayıcıya ait değil, giriş reddedildi', { ip: req.ip });
      return res.redirect(302, girisAdresi('state'));
    }
  } catch {
    return res.redirect(302, girisAdresi('state'));
  }

  /* ⚠️ AĞ KAPISI GOOGLE YOLUNDA DA VAR: kayıt ve giriş parola yolunda kapalı
     olup Google düğmesinin açık kalması, yasağı tek tıkla geçilir hâle
     getirirdi. Burada `throw` değil yönlendirme kullanılıyor (uç tarayıcıdan
     geliyor ve gövde değil adres okunuyor); kodun metni panelde. */
  const agYasagi = await ipYasakliMi(req.ip);
  if (agYasagi) return res.redirect(302, girisAdresi('ag-yasagi'));

  const profil = await exchangeCodeForGoogleProfile(String(req.query?.code || ''), requestFn ? { requestFn } : {});
  if (!profil.ok) {
    /* ⚠️ Sağlayıcı metni adrese KONMUYOR, yalnız kısa bir kod. Ayrıntı log'da. */
    logger.warn('[google] profil alınamadı', { kod: profil.kod, detay: profil.detay || '' });
    return res.redirect(302, girisAdresi(profil.kod === 'GOOGLE_EPOSTA_DOGRULANMAMIS' ? 'dogrulanmamis' : 'profil'));
  }

  let cozum;
  try {
    /* ⚠️⚠️ `bagiKur:false`: hesap ÇÖZÜLÜYOR ama Google kimliğinin hesaba
       BAĞLANMASI yazılmıyor. Gerekçe `services/auth/googleHesap.js`te: 2FA
       kapısından önce yazmak, ikinci adımda takılan saldırganın kimliğini bile
       kurbanın hesabına kalıcı olarak bağlıyordu. Yazım TOTP yoksa hemen
       aşağıda, varsa ikinci adımdan sonra yapılıyor. */
    cozum = await googleHesabiCoz(profil, { bagiKur: false });
  } catch (err) {
    if (err?.kod === 'GOOGLE_BASKA_HESABA_BAGLI') return res.redirect(302, girisAdresi('baska-hesap'));
    throw err;
  }

  const { user, yeni, baglandi, parolaIptal } = cozum;

  /* ⚠️⚠️ YASAK KAPISI 2FA BİLETİNDEN ÖNCE. Sonra koysaydık yasaklı hesap için
     bilet basılır, kullanıcı kod ekranına düşer ve ancak doğru kodu girdikten
     sonra reddedilirdi; ayrıca `googleBagiUygula` çalışıp yasaklı hesaba yeni
     bir Google kimliği YAZILABİLİRDİ.
     ⚠️ Burada `throw` değil YÖNLENDİRME var, çünkü bu uç tarayıcıdan geliyor
        ve gövde değil adres okunuyor; kodun metin karşılığı panelde
        (`GOOGLE_HATA_METNI.yasakli`). Bu yüzden gerekçe metni burada
        gösterilemiyor, parola yolunda gösteriliyor. */
  if (yasakliMi(user)) {
    await recordAudit({ action: 'login_banned', userId: user.id, workspaceId: user.workspaceId,
      ip: req.ip, targetType: 'email', targetId: user.email, meta: { google: true } });
    return res.redirect(302, girisAdresi('yasakli'));
  }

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
    await cacheSet(anahtar, {
      asama: '2fa', userId: user.id, yeni, parolaIptal, ad: user.name || '',
      /* Ertelenen bağlama ikinci adımdan sonra uygulanacak; hangi Google
         kimliğinin bağlanacağı bilette duruyor. Bilet `HttpOnly` çerezle
         veriliyor ve 120 sn yaşıyor. */
      bagBekliyor: Boolean(cozum.bagBekliyor), googleSub: profil.sub, baglandi,
    }, BILET_TTL_SN);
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

  /* TOTP yok: ertelenen bağlama burada uygulanıyor, oturum ondan sonra açılıyor
     (aksi hâlde `sessionVersion` artışı yeni token'ı anında geçersizlerdi). */
  let sonKullanici = user;
  if (cozum.bagBekliyor) {
    const uygulandi = await googleBagiUygula(user.id, profil.sub);
    sonKullanici = uygulandi.user;
  }
  const token = signToken(sonKullanici);
  const { rawToken: refreshToken } = await issueRefreshToken(sonKullanici.id);

  await cacheSet(anahtar, {
    token, refreshToken, role: sonKullanici.role, workspaceId: sonKullanici.workspaceId, yeni, parolaIptal,
    /* Google zaten adı verdi; sihirbaz fatura formunu bununla dolduruyor.
       Aynı bilgiyi ikinci kez sormamak kayıt akışının da kuralı. */
    ad: sonKullanici.name || '',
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
    const ikiAsamaAnahtari = `${IKI_ASAMA_ONEK}${dogrulamaBileti}`;
    await cacheSet(ikiAsamaAnahtari, {
      userId: veri.userId, yeni: veri.yeni, parolaIptal: veri.parolaIptal, ad: veri.ad || '',
      bagBekliyor: veri.bagBekliyor, googleSub: veri.googleSub, baglandi: veri.baglandi,
    }, IKI_ASAMA_TTL_SN);
    /* ⚠️⚠️ YAZMA GERİ OKUNARAK DOĞRULANIYOR (08-20 denetim bulgusu). `cacheSet`
       hatayı YUTUYOR ve her hâlde `undefined` dönüyor; bu dosyada aynı tuzak
       iki yerde zaten biliniyor ve orada geri okunuyordu, yeni dal o korumayı
       almamıştı. Sonuç: Redis kesintisinde panel bir bilet alır, kullanıcı
       DOĞRU kodu girer ve sunucu "Doğrulama süresi doldu" der — bilet süresi
       dolmadı, hiç yazılmadı. Arıza yanlış katmanda aranır. */
    if (!(await cacheGet(ikiAsamaAnahtari))) {
      logger.error('[google] 2FA doğrulama bileti saklanamadı');
      throw new AppError('Giriş oturumu açılamadı. Birkaç saniye sonra tekrar deneyin.', 503, { code: 'GOOGLE_TICKET_STORE_FAILED' });
    }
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
      totpEnabled: true, totpSecret: true, totpBackupCodes: true, bannedAt: true, banReason: true },
  });
  if (!user) throw new AppError('Kullanıcı bulunamadı.', 404);
  /* ⚠️ İkinci adım AYRI bir uç ve kendi `select`iyle okuyor; kapıyı yalnız
     geri dönüşe koymak yetmez. Bilet basıldıktan SONRA yasaklanan hesap tam
     buradan girerdi. */
  if (yasakliMi(user)) {
    await recordAudit({ action: 'login_banned', userId: user.id, workspaceId: user.workspaceId,
      ip: req.ip, targetType: 'email', targetId: user.email, meta: { google: true, ikiAsamali: true } });
    throw yasakHatasi(user);
  }

  /* ⚠️⚠️ HESAP KİLİDİ BURADA DA VAR (08-20 denetim bulgusu). Bu uç kod DENEMESİ
     kabul eden tek Google ucu ve eklendiğinde parola yolundaki kilidin hiçbiri
     yoktu: tek fren `authLimiter` (10/dk, IP) idi, yani tur başına iki istekle
     ~5 tahmin/dk. TOTP penceresi `window:1` olduğu için herhangi bir anda üç
     kod geçerli; IP başına günde ~%2, IP döndürülünce gün mertebesi. Parola
     yolunda aynı saldırgan 15 dakikada sert kilide çarpıyordu.
     ⚠️ AUDIT ADI `login_2fa_failed`: kilit sayacı (`AUTH_FAIL_ACTIONS`) bu adı
        sayıyor. Eski ad (`google_2fa_failed`) listede olmadığı için başarısız
        denemeler sayaca HİÇ girmiyordu, yani kilit körelmiş olurdu. */
  const fails = await countRecentAuthFailures({ email: user.email, ip: req.ip, withinMs: KILIT_PENCERE_MS });
  const sertKilit = fails.byEmailIp >= KILIT_SERT_MAX || fails.byIp >= KILIT_IP_MAX;
  if (sertKilit) {
    await recordAudit({ action: 'login_locked', userId: user.id, ip: req.ip,
      targetType: 'email', targetId: user.email,
      meta: { byEmail: fails.byEmail, byIp: fails.byIp, byEmailIp: fails.byEmailIp, sert: true, google: true } });
    throw new AppError('Çok fazla başarısız giriş denemesi. Lütfen birkaç dakika sonra tekrar deneyin.', 429, {
      code: 'TOO_MANY_ATTEMPTS',
    });
  }

  const sonuc = await ikiAsamaliDogrula(user, {
    totpToken: req.body?.totpToken,
    backupCode: req.body?.backupCode,
  });

  /* Yumuşak kilit: yalnız YANLIŞ kodu reddediyor. Sert yapılamaz, çünkü
     e-postanın tüm IP'ler boyunca sayımı meşru sahibi kilitlemenin aracına
     dönüşürdü (08-17'de ölçüldü; gerekçe authController'da yazılı). */
  if (!sonuc.ok && fails.byEmail >= KILIT_EPOSTA_MAX) {
    await recordAudit({ action: 'login_locked', userId: user.id, ip: req.ip,
      targetType: 'email', targetId: user.email,
      meta: { byEmail: fails.byEmail, byIp: fails.byIp, google: true } });
    throw new AppError('Çok fazla başarısız giriş denemesi. Lütfen birkaç dakika sonra tekrar deneyin.', 429, {
      code: 'TOO_MANY_ATTEMPTS',
    });
  }
  if (!sonuc.ok) {
    await recordAudit({ action: 'login_2fa_failed', userId: user.id, ip: req.ip,
      targetType: 'email', targetId: user.email, meta: { google: true } });
    throw new AppError('Geçersiz 2FA kodu.', 401, { code: 'INVALID_2FA' });
  }

  /* ⚠️ ERTELENEN BAĞLAMA ANCAK BURADA UYGULANIYOR: kod doğrulanmadan Google
     kimliği hesaba yazılmıyor (gerekçe `googleHesap.js` → `bagiKur`). */
  let sonKullanici = user;
  if (veri.bagBekliyor && veri.googleSub) {
    const uygulandi = await googleBagiUygula(user.id, veri.googleSub);
    sonKullanici = { ...user, ...uygulandi.user };
  }

  const token = signToken(sonKullanici);
  const { rawToken: refreshToken } = await issueRefreshToken(sonKullanici.id);
  /* ⚠️ AKSİYON AYRIMI PAROLA YOLUYLA AYNI: "bu hesaba bir Google kimliği
     BAĞLANDI" olayı, tam da ertelenen yazımın izlenmesi gereken olayı ve
     TOTP'li hesaplarda kaydı hiç yoktu. */
  await recordAudit({
    action: veri.yeni ? 'google_signup' : (veri.baglandi ? 'google_link' : 'google_login'),
    userId: sonKullanici.id, workspaceId: sonKullanici.workspaceId,
    ip: req.ip, targetType: 'email', targetId: sonKullanici.email,
    meta: { ikiAsamali: true, parolaIptal: Boolean(veri.parolaIptal) },
  });

  return res.status(200).json({
    error: false, token, refreshToken, role: sonKullanici.role, workspaceId: sonKullanici.workspaceId,
    yeni: Boolean(veri.yeni), parolaIptal: Boolean(veri.parolaIptal), ad: veri.ad || '',
  });
}

export default { googleStart, googleCallback, googleExchange, googleIkiAsamali };
