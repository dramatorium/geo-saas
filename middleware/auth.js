/**
 * Middleware — Kimlik doğrulama & RBAC (JWT).
 *
 *  - authenticate           : Bearer JWT + oturum sürümü + e-posta doğrulanmış olmalı
 *  - authenticateOnboarding : aynısı, ama e-postası HENÜZ doğrulanmamış kullanıcıyı da geçirir
 *  - checkRole(roles)       : rol yetkilendirme (ADMIN / CLIENT)
 *  - requireTenantAccess    : CLIENT yalnız kendi tenant'ına; ADMIN hepsine
 */

import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { AppError } from './errorHandler.js';
import prisma from '../services/db/prisma.js';
import { baglamEkle } from '../services/observability/izlem.js';

const JWT_SECRET = env.JWT_SECRET;
const JWT_TTL = env.JWT_TTL;

/** Bir kullanıcı için imzalı token üretir. */
export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      workspaceId: user.workspaceId || null,
      email: user.email,
      sessionVersion: Number.isInteger(user.sessionVersion) ? user.sessionVersion : 0,
    },
    JWT_SECRET,
    { expiresIn: JWT_TTL }
  );
}

/* ——— E-POSTA DOĞRULAMA KAPISI ———
   ⚠️⚠️ VARSAYILAN SIKI, GEVŞEK OLAN OPT-IN. Yeni bir rota eklerken hiçbir şey
      yapmazsan kapalı tarafta kalır; yanlışlıkla açık bırakmak için niyet
      gerekir. Ters kurgu (varsayılan açık + tek tek kapatma) bir rotayı unutunca
      sessizce güvenlik açığı bırakırdı.

   ⚠️⚠️ `authenticateOnboarding` KAPRİS DEĞİL, ÖLÇÜLMÜŞ KUSURUN KARŞILIĞI:
      `register` bilerek otomatik giriş yaptırıyor ("doğrulama NON-BLOCKING"
      diye kendi notu var) ama kapı global olduğu için 08-10'da canlıda ölçüldü:
      taze kayıt olan kullanıcı HİÇBİR uca giremiyordu — `/api/auth/me` bile 403.
      Yani kayıt→ödeme→kurulum sihirbazının tamamı, e-posta bağlantısına
      tıklanana kadar kilitliydi; kullanıcı "ödeme ekranına gidilmiyor" diye
      bunu görüyordu.

   ⚠️⚠️ 08-14'TE KAPSAM GENİŞLETİLDİ: ARTIK PANELİN TAMAMI GEVŞEK.
      Önce yalnız sihirbaz uçları açılmıştı ve sonuç TUTARSIZDI: kullanıcı
      kaydolup ÖDEME YAPIP sitesini kurup taramasını başlatabiliyor, ama
      sonucu göremiyordu. Ödemesi geçmiş, planı PRO olmuş bir kullanıcı
      bomboş bir panelle ve "Önce e-postanı doğrula" duvarıyla karşılaştı
      (08-14, ekran görüntüsüyle bildirildi). Doğrulama kapısı orada bir
      şey KORUMUYOR, yalnız parasını ödemiş kullanıcıyı ürününden ediyordu.
      Gevşek olanlar:
        routes/dashboard.js  (tamamı — portföy, overview, bildirim, operations)
        routes/tenants.js    (tamamı — liste, detay, tarama, sorgular)
        routes/insights.js   (tamamı — panel sekmelerinin veri kaynağı)
        routes/edge.js       (edge anahtar yönetimi — Kurulum sekmesi)
        routes/billing.js    (status + checkout)
        GET /api/auth/me     (topbar kimliği)
        routes/studio.js     (tamamı — Content Studio ekranı)
        routes/gsc.js        (YALNIZ `GET /:tenantId/status` — Kurulum kartı)
        POST /api/auth/logout (oturum kapatma — gerekçe hemen aşağıda)

   ⚠️ `POST /api/auth/logout` 08-28'de bu listeye EKLENDİ. Uç ne gevşek ne sıkı
      listede yazılıydı, yani sıkı olması kayıtlı bir karar DEĞİLDİ; ölçüldü ve
      doğrulanmamış kullanıcıda 403 dönüyordu. Panel yanıtı okumadığı için
      çıkış SESSİZCE başarısız oluyor, tarayıcı deposu temizlenip ekranda çıkış
      yapılmış görünüyor ama sunucudaki refresh token (30 gün) ayakta kalıyordu.
      Politikanın kendi ölçütü ("hesabın KONTROLÜNÜ değiştiren işlem") çıkışta
      ters yönde çalışıyor: çıkış erişimi AZALTIR.

   ⚠️ `routes/gsc.js` 08-17'de bu listeye EKLENDİ. Uç 08-15'te bilinçli
      gevşetilmişti (gerekçesi o dosyanın kendi yorumunda) ama merkezi listeye
      işlenmemişti. Liste bu politikanın TEK doğru kaynağı olduğu için, kapsam
      daraltma turu yapan biri gsc/status'u sıkı kapıya alır ve taze
      kullanıcının Kurulum ekranındaki GSC kartı yeniden sessizce bozulur
      (o dosyanın notuna göre daha önce canlıda tek oturumda 9 kez 403
      üretmiş). Aynı yorum bloğunda bu ikinci kez oluyor.

   ⚠️ `routes/studio.js` 08-17'de bu listeye EKLENDİ. Kod zaten gevşek kapıyı
      kullanıyordu ama liste güncellenmemişti; liste bu politikanın TEK doğru
      kaynağı, güncel değilse daraltma yapan biri Studio'yu göremez.
      Gerekçesi diğerleriyle aynı: Studio panelin bir SEKMESİ, doğrulanmamış
      kullanıcı da panelini görebilmeli. Sahiplik kapısı (`requireTenantAccess`)
      32 rotanın hepsinde ayrıca duruyor, yani hesap-arası sızıntı yok.
      ⚠️ AÇIK SORU (ürün kararı): bu gevşek kapının arkasında sır BASAN
         (`POST /installations`) ve müşterinin canlı sitesine YAZAN
         (`/deliver`, `/rollback`) uçlar da var. Aynı dosyanın sıkı taraf
         ölçütü "hesabın KONTROLÜNÜ değiştiren her işlem"; bu üçü o tarife
         yakın. Doğrulanmamış hesabın canlı siteye yazmasını istemiyorsan
         yalnız o üçünü sıkı `authenticate`e al.

   ⚠️⚠️ SIKI KALANLAR ve NEDEN: hesabın KONTROLÜNÜ değiştiren her işlem
      doğrulanmış e-posta ister, çünkü doğrulanmamış adres bir başkasının
      adresi olabilir:
        POST   /api/auth/change-password · /2fa/* · /invite · /logout-all
        /api/admin/*  (ayrıca ADMIN rolü)
      Doğrulama ayrıca panelde kalıcı kırmızı şeritle hatırlatılıyor.

   ⚠️⚠️ `DELETE /api/auth/me` 08-18'DE BU LİSTEDEN ÇIKARILDI (kullanıcı kararı)
      ve sebebi kuralın kendisinde: "doğrulanmamış adres başkasının adresi
      olabilir" gerekçesi SİLMEDE TERS YÖNDE çalışıyor.
        · Doğrulanmamış hesap kendi kendine kaydolmuş bir hesaptır; içinde
          yalnız KENDİ verisi vardır, başkasınınki değil.
        · Başkasının adresiyle açılmış doğrulanmamış bir hesabın silinebilmesi,
          o adresin GERÇEK SAHİBİNİ serbest bırakır (adres dolu olduğu için
          kayıt olamıyordu, 409 alıyordu).
        · Sıkı kapı bu ucu koruyan şey DEĞİLDİ: asıl kapı PAROLA.
          `deleteOwnAccount` gövdedeki parolayı `bcrypt.compare` ile
          doğruluyor, yanlışsa 401. Ayrıca son ADMIN silinemiyor ve paylaşılan
          workspace'te yalnız kullanıcı satırı gidiyor.
        · Tek gerçek etkisi, hesabını açıp doğrulamamış kullanıcıyı kendi
          verisiyle kilitli bırakmaktı. KVKK açısından da savunulur değil.
      ⚠️ Başka bir ucu bu gerekçeyle gevşetirken dikkat: burada gevşetmeyi
         mümkün kılan şey PAROLA KAPISININ VARLIĞI. Parola istemeyen bir uç
         için aynı akıl yürütme geçerli olmaz.

   ⚠️ `req.user.emailVerified` bilerek dolduruluyor: gevşek uçlarda denetleyici
      "doğrulanmamış" durumunu görebilsin (gerekirse daraltabilsin) diye. */
function kimlikDogrula({ dogrulanmamisIzin = false } = {}) {
  return async function kapi(req, res, next) {
    return authenticateGovde(req, res, next, dogrulanmamisIzin);
  };
}

/** E-postası doğrulanmamış kullanıcıyı da geçirir — yalnız kayıt-sonrası sihirbaz uçlarında. */
export const authenticateOnboarding = kimlikDogrula({ dogrulanmamisIzin: true });

export async function authenticate(req, res, next) {
  return authenticateGovde(req, res, next, false);
}

async function authenticateGovde(req, res, next, dogrulanmamisIzin) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return next(new AppError('Kimlik doğrulama gerekli (Bearer token).', 401));
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(new AppError('Geçersiz veya süresi dolmuş token.', 401));
  }
  if (!payload?.sub || !Number.isInteger(payload.sessionVersion)) {
    return next(new AppError('Oturum artık geçerli değil. Tekrar giriş yapın.', 401));
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        workspaceId: true,
        emailVerifiedAt: true,
        sessionVersion: true,
      },
    });
    if (!user || user.sessionVersion !== payload.sessionVersion) {
      return next(new AppError('Oturum artık geçerli değil. Tekrar giriş yapın.', 401));
    }
    if (!user.emailVerifiedAt && !dogrulanmamisIzin) {
      return next(new AppError('E-posta adresinizi doğrulamanız gerekiyor.', 403, { code: 'EMAIL_NOT_VERIFIED' }));
    }

    req.user = {
      ...payload,
      role: user.role,
      workspaceId: user.workspaceId || null,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
    };
    /* ⚠️ İZLEM BAĞLAMI BURADA ZENGİNLEŞİYOR (08-21). Kimlik doğrulanmadan
       önce kim olduğumuzu bilmiyoruz; bu satırdan sonraki HER log satırı ve
       kuyruğa giren HER iş `workspaceId`/`userId` taşıyor.
       ⚠️ E-POSTA BİLEREK KONMUYOR: bağlam her log satırına basılıyor ve
          kişisel veriyi loglara yaymanın karşılığı yok; kimlik yeterli. */
    baglamEkle({ userId: user.id || payload?.sub, workspaceId: user.workspaceId, rol: user.role });
    return next();
  } catch (err) {
    return next(err);
  }
}

export function checkRole(roles) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Kimlik doğrulama gerekli.', 401));
    if (!roles.includes(req.user.role)) {
      return next(new AppError('Bu işlem için yetkiniz yok.', 403));
    }
    return next();
  };
}

/**
 * Workspace-aware erişim: CLIENT yalnız KENDİ workspace'ine bağlı tenant'lara
 * erişir; ADMIN tüm workspace'leri görür (global destek/yönetim).
 */
export function requireTenantAccess(getTenantId = (req) => req.params.id) {
  return async (req, res, next) => {
    try {
      const ref = String(getTenantId(req) || '');
      // URL ham CUID yerine slug gösterebilir → id VEYA slug ile çöz. OR yerine 2 sorgu
      // (fakePrisma uyumu; id PK + slug unique → her ikisi de indeksli/hızlı).
      let tenant = ref ? await prisma.tenant.findUnique({ where: { id: ref }, select: { id: true, workspaceId: true } }) : null;
      if (!tenant && ref) tenant = await prisma.tenant.findFirst({ where: { slug: ref }, select: { id: true, workspaceId: true } });
      if (!tenant) return next(new AppError('Tenant bulunamadı.', 404));
      // Yetki: ADMIN global; CLIENT yalnız KENDİ workspace'i.
      if (req.user?.role !== 'ADMIN'
        && !(req.user?.workspaceId && tenant.workspaceId === req.user.workspaceId)) {
        return next(new AppError('Bu tenant verisine erişiminiz yok.', 403));
      }
      // slug → GERÇEK id: handler'lar ve alt-sorgular gerçek id kullansın (şeffaf rewrite).
      req.params.id = tenant.id;
      req.params.tenantId = tenant.id;
      req.tenantId = tenant.id;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { signToken, authenticate, checkRole, requireTenantAccess };
