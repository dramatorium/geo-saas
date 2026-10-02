/**
 * Google profilinden hesap çözümü: BUL, BAĞLA ya da OLUŞTUR.
 *
 * Bu dosyanın tamamı tek bir güvenlik sorusunun cevabı:
 * "Google'ın doğruladığı bir e-posta, bizde ZATEN parolayla kayıtlıysa ne olur?"
 *
 * ⚠️⚠️ NAİF CEVAP ("bağla, kullanıcı aynı kişi") PRE-HIJACKING SALDIRISINA AÇIK.
 *    Saldırgan kurbanın e-postasıyla ÖNCEDEN parolalı bir hesap açar (posta
 *    kutusuna erişemediği için doğrulayamaz, ama hesap durur). Kurban aylar
 *    sonra "Google ile devam et" der; Google e-postayı doğruladığı için biz
 *    onu SALDIRGANIN hesabına bağlarız. Kurban kendi verisini o hesaba girer;
 *    saldırgan parolayı bildiği için erişimini korur ve her şeyi okur.
 *
 * ⚠️⚠️ ÇÖZÜM "HER BAĞLAMADA PAROLAYI SİL" DEĞİL. O kural, hesabını normal
 *    açmış, e-postasını doğrulamış ve bir gün Google'la girmeyi denemiş MEŞRU
 *    kullanıcının parolasını da yok ederdi; kimse istemediği hâlde parola
 *    sıfırlamaya zorlanırdı.
 *
 * KULLANILAN AYIRT EDİCİ: `emailVerifiedAt`. Bizim kayıtlarımızda doluysa,
 * o posta kutusunun kontrolü BİZE de gösterilmiş demektir (doğrulama linkine
 * ancak kutuya erişen tıklayabilir). Yani:
 *   · `emailVerifiedAt` DOLU  → hesap gerçekten o kişinin. Bağla, parolayı KORU.
 *   · `emailVerifiedAt` BOŞ   → hesabı kimin açtığı BELİRSİZ; squat
 *                               olabilir. Bağla ama parolayı GEÇERSİZ KIL,
 *                               `sessionVersion`ı artır ve tüm refresh
 *                               token'ları iptal et. Squat eden varsa erişimi
 *                               o anda kopar; meşru kullanıcı yalnız parolasını
 *                               yeniden kurar (posta kutusu zaten onda).
 *
 * ⚠️ Eşleştirme ÖNCE `googleSub` ile: e-posta değişebilir, `sub` değişmez.
 *    Yalnız e-postaya bakılsaydı Google adresini değiştiren kullanıcı ikinci
 *    bir hesap açardı ve eski verisi erişilemez kalırdı.
 */

import prisma from '../db/prisma.js';
import { revokeUserRefreshTokens } from './refreshTokens.js';
import { krediBasla } from '../billing/krediYenileme.js';

/** Kullanıcı yanıtlarında dönen alanlar (parola ve sırlar YOK). */
export const GOOGLE_USER_SELECT = Object.freeze({
  id: true,
  email: true,
  role: true,
  workspaceId: true,
  name: true,
  emailVerifiedAt: true,
  sessionVersion: true,
  totpEnabled: true,
  /* ⚠️ Yasak alanları BURADA da seçiliyor: Google akışı kullanıcıyı bu
     select'le okuyor ve alan gelmezse `yasakliMi` sessizce `false` döner,
     yani yasaklı hesap Google'la girmeye devam ederdi. */
  bannedAt: true,
  banReason: true,
});

/** İsimden makul bir workspace adı (kişi adı yoksa e-postanın yerel kısmı). */
function workspaceAdi(name, email) {
  const ad = String(name || '').trim();
  if (ad) return ad.slice(0, 120);
  return String(email || '').split('@')[0].slice(0, 120) || 'Workspace';
}

/**
 * Ertelenmiş bağlama yazımını uygular (bkz. `bagiKur:false` gerekçesi).
 *
 * ⚠️ `googleHesabiCoz`un 2. dalıyla BİREBİR aynı yazım; ikizlenmemesi için
 *    tek yerde duruyor ve o dal da bunu çağırıyor.
 * @returns {Promise<{user:object, parolaIptal:boolean}>}
 */
export async function googleBagiUygula(userId, sub, { db = prisma } = {}) {
  const mevcut = await db.user.findUnique({
    where: { id: userId }, select: { id: true, emailVerifiedAt: true, googleSub: true },
  });
  if (!mevcut) throw new Error('googleBagiUygula: kullanıcı bulunamadı');
  /* Bu arada başka bir Google hesabı bağlanmışsa üstüne yazmıyoruz; aynı
     gerekçe `googleHesabiCoz`un 2. dalında yazılı. */
  if (mevcut.googleSub && mevcut.googleSub !== sub) {
    const err = new Error('Bu e-posta başka bir Google hesabına bağlı.');
    err.kod = 'GOOGLE_BASKA_HESABA_BAGLI';
    throw err;
  }
  const dogrulanmisti = Boolean(mevcut.emailVerifiedAt);
  const user = await db.user.update({
    where: { id: userId },
    data: {
      googleSub: sub,
      ...(dogrulanmisti ? {} : { emailVerifiedAt: new Date() }),
      ...(dogrulanmisti ? {} : { password: null, sessionVersion: { increment: 1 } }),
    },
    select: GOOGLE_USER_SELECT,
  });
  if (!dogrulanmisti) await revokeUserRefreshTokens(userId, { db });
  return { user, parolaIptal: !dogrulanmisti };
}

/**
 * Google profilinden hesabı çözer.
 *
 * @param {{sub:string, email:string, name?:string}} profile `normalizeGoogleProfile` çıktısı
 * @returns {Promise<{user:object, yeni:boolean, baglandi:boolean, parolaIptal:boolean}>}
 */
export async function googleHesabiCoz(profile, { db = prisma, bagiKur = true } = {}) {
  const sub = String(profile?.sub || '');
  const email = String(profile?.email || '').toLowerCase();
  if (!sub || !email) throw new Error('googleHesabiCoz: sub ve email zorunlu');

  /* 1) Daha önce bağlanmış mı? En güvenilir eşleşme bu. */
  const subIle = await db.user.findUnique({ where: { googleSub: sub }, select: GOOGLE_USER_SELECT });
  if (subIle) return { user: subIle, yeni: false, baglandi: false, parolaIptal: false };

  /* 2) Aynı e-postayla parolalı hesap var mı? */
  const epostaIle = await db.user.findUnique({
    where: { email },
    select: { ...GOOGLE_USER_SELECT, googleSub: true },
  });

  if (epostaIle) {
    /* ⚠️ Başka bir Google hesabı bu e-postaya zaten bağlıysa (sub farklı),
       üstüne yazmıyoruz: iki ayrı Google kimliğinin aynı hesabı ele geçirme
       yarışına girmesi anlamsız ve tehlikeli. Bu, Google e-postaların benzersiz
       olması nedeniyle beklenmeyen bir hâl; sessizce bağlamak yerine reddedip
       kullanıcıyı parolayla girişe yönlendiriyoruz. */
    if (epostaIle.googleSub && epostaIle.googleSub !== sub) {
      const err = new Error('Bu e-posta başka bir Google hesabına bağlı.');
      err.kod = 'GOOGLE_BASKA_HESABA_BAGLI';
      throw err;
    }

    const dogrulanmisti = Boolean(epostaIle.emailVerifiedAt);
    /* ⚠️⚠️ BAĞLAMA YAZIMI ERTELENEBİLİR (`bagiKur:false`, 08-20 denetim
       bulgusu). Kapı şuydu: `googleHesabiCoz` 2FA kapısından ÖNCE koşuyor ve
       kalıcı yazıyor. Kurbanın Google hesabını ele geçiren saldırgan ikinci
       adımda takılsa bile — yani oturum HİÇ açılmasa bile — kurbanın hesabına
       saldırganın Google kimliği KALICI olarak bağlanmış oluyordu. Kurban
       bundan sonra kendi Google hesabını bağlayamıyor
       (`GOOGLE_BASKA_HESABA_BAGLI`) ve TOTP'yi kapattığı gün saldırgan
       doğrudan giriyordu.
       Çağıran, kullanıcının TOTP'si varsa yazımı `googleBagiUygula` ile
       İKİNCİ ADIMDAN SONRA yapıyor. */
    if (!bagiKur) {
      return {
        user: epostaIle, yeni: false, baglandi: true,
        parolaIptal: !dogrulanmisti, bagBekliyor: true,
      };
    }
    const data = {
      googleSub: sub,
      /* Google e-postayı doğruladı; bizde doğrulanmamışsa artık doğrulanmıştır.
         Bu, kullanıcının doğrulama e-postasını beklemesini de bitiriyor. */
      ...(dogrulanmisti ? {} : { emailVerifiedAt: new Date() }),
      /* Pre-hijacking savunması: yalnız DOĞRULANMAMIŞ hesapta. */
      ...(dogrulanmisti ? {} : { password: null, sessionVersion: { increment: 1 } }),
    };
    const guncel = await db.user.update({ where: { id: epostaIle.id }, data, select: GOOGLE_USER_SELECT });

    if (!dogrulanmisti) {
      /* ⚠️ `sessionVersion` artışı access JWT'leri anında geçersizler ama
         refresh token'lar AYRI tabloda; ikisi birlikte iptal edilmezse
         saldırgan refresh ile yeni access alır ve savunma delinir. */
      await revokeUserRefreshTokens(epostaIle.id, { db });
    }
    return { user: guncel, yeni: false, baglandi: true, parolaIptal: !dogrulanmisti };
  }

  /* 3) Yeni hesap. `register` ile AYNI şekil: FREE workspace + CLIENT rolü.
     ⚠️ `role: 'CLIENT'` — `ADMIN` global süper-yöneticidir ve yalnız platform
        operatörüne aittir; buraya ADMIN yazmak her Google kullanıcısına tüm
        workspace'leri açardı (`controllers/authController.js` register'daki
        aynı gerekçe).
     ⚠️ PAROLA YAZILMIYOR (`null`): kullanıcı parola belirlemedi. İsterse
        "şifremi unuttum" akışıyla kurar, o akış posta kutusu sahipliğini zaten
        doğruluyor.
     ⚠️ `emailVerifiedAt` DOLU: Google doğruladı, ikinci bir doğrulama
        e-postası göndermek kullanıcıyı bilerek oyalamak olurdu. */
  const created = await db.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: workspaceAdi(profile.name, email),
        plan: 'FREE',
        /* Segmentasyon: bu hesabın nereden geldiği kayıtlı kalsın. Normal
           kayıtta toplanan alanlar (sektör, site, "nereden duydunuz") Google
           akışında SORULMUYOR; sihirbaz site ve sektörü zaten topluyor. */
        signupMeta: { provider: 'google' },
      },
    });
    /* Açılış kredisi: gerekçesi `controllers/authController.js` kayıt akışında.
       İki kayıt yolu da yüklemek zorunda, yoksa Google ile gelen kullanıcı
       kredisiz kalır. */
    await krediBasla(workspace.id, { plan: 'FREE', db: tx });
    const user = await tx.user.create({
      data: {
        email,
        password: null,
        googleSub: sub,
        name: String(profile.name || '').trim().slice(0, 120) || null,
        emailVerifiedAt: new Date(),
        role: 'CLIENT',
        workspaceId: workspace.id,
      },
      select: GOOGLE_USER_SELECT,
    });
    return user;
  });

  return { user: created, yeni: true, baglandi: false, parolaIptal: false };
}

export default { googleHesabiCoz, GOOGLE_USER_SELECT };
