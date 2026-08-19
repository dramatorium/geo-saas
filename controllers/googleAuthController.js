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

/** State JWT ömrü. Kullanıcı onay ekranında bu kadar oyalanabilir. */
const STATE_TTL = '10m';
/** Biletin ömrü: panelin sayfayı açıp takas etmesi saniyeler sürüyor. */
const BILET_TTL_SN = 120;
const BILET_ONEK = 'google:bilet:';
const CEREZ_ADI = 'okami_google_bilet';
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
async function cacheModulu() {
  return import('../services/cache/redisCache.js');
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
  const state = jwt.sign(
    { purpose: 'google-login', nonce: crypto.randomBytes(12).toString('base64url') },
    env.JWT_SECRET,
    { expiresIn: STATE_TTL },
  );
  const loginHint = typeof req.query?.email === 'string' ? req.query.email.slice(0, 200) : null;
  return res.redirect(302, buildLoginConsentUrl({ state, loginHint }));
}

/** GET /api/auth/google/callback — Google buraya döner (public). */
export async function googleCallback(req, res) {
  if (!isGoogleLoginConfigured()) return res.redirect(302, girisAdresi('kapali'));

  /* Kullanıcı onay ekranında "iptal" derse Google `error=access_denied` yollar;
     bu bir arıza değil, sessizce giriş ekranına dönülüyor. */
  if (req.query?.error) return res.redirect(302, girisAdresi('iptal'));

  try {
    const claims = jwt.verify(String(req.query?.state || ''), env.JWT_SECRET, { algorithms: ['HS256'] });
    if (claims?.purpose !== 'google-login') return res.redirect(302, girisAdresi('state'));
  } catch {
    return res.redirect(302, girisAdresi('state'));
  }

  const profil = await exchangeCodeForGoogleProfile(String(req.query?.code || ''));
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
  const token = signToken(user);
  const { rawToken: refreshToken } = await issueRefreshToken(user.id);

  const { cacheGet, cacheSet } = await cacheModulu();
  const bilet = crypto.randomBytes(32).toString('base64url');
  const anahtar = `${BILET_ONEK}${bilet}`;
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
export async function googleExchange(req, res) {
  const bilet = cerezOku(req, CEREZ_ADI);
  cerezSil(res);
  if (!bilet) throw new AppError('Google giriş bileti bulunamadı.', 400, { code: 'GOOGLE_TICKET_MISSING' });

  const { cacheGet, cacheDel } = await cacheModulu();
  /* ⚠️ `cacheGet` JSON'u KENDİSİ çözüyor; burada ikinci bir `JSON.parse`
     nesneyi değil dizeyi bekler ve her seferinde patlardı. */
  const veri = await cacheGet(`${BILET_ONEK}${bilet}`);
  /* ⚠️ TEK KULLANIM: okur okumaz siliniyor. Yarış penceresi teorik olarak açık
     (`GET` + `DEL` atomik değil) ama bileti ele geçirmek `HttpOnly` çerezi
     okumayı gerektiriyor; o erişim varsa zaten oturumun kendisi alınabilir. */
  await cacheDel(`${BILET_ONEK}${bilet}`);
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

export default { googleStart, googleCallback, googleExchange };
