/**
 * İki adımlı doğrulama (TOTP + yedek kod) — TEK UYGULAMA.
 *
 * ⚠️⚠️ NEDEN AYRI MODÜL. Bu mantık 08-20'ye kadar yalnız `authController.login`
 *    içindeydi ve Google ile giriş eklenirken ORAYA HİÇ BAKILMADI: `totpEnabled`
 *    Google akışında `select` ediliyor ama okunmuyordu, yani TOTP açık bir
 *    kullanıcı "Google ile devam et" diyerek ikinci adımı TAMAMEN atlayabiliyordu.
 *    Kopyalayarak çözmek bu depodaki en pahalı hata sınıfını (elle ikiz, sonra
 *    biri güncellenir öteki kalır) kimlik koduna sokmak olurdu.
 *
 * ⚠️ İÇİNDE AUDIT VE HATA FIRLATMA YOK, bilerek. İki çağıran farklı şey
 *    yazıyor (`login_2fa_failed` e-posta ekseninde kilit sayacını besliyor,
 *    Google yolu kendi aksiyonunu yazıyor) ve farklı hata yüzeyleri var
 *    (biri JSON, öteki yönlendirme). Modül yalnız "geçti mi" sorusuna cevap
 *    veriyor; ne yapılacağı çağıranın kararı.
 */

import { verifyTotp, consumeBackupCode } from './totp.js';
import { decryptSecret, isEncryptionConfigured } from '../crypto/secretBox.js';
import prisma from '../db/prisma.js';
import logger from '../logger.js';

/**
 * @param {object} user `{ id, totpEnabled, totpSecret, totpBackupCodes }`
 * @param {{totpToken?:string, backupCode?:string}} girdi
 * @returns {Promise<{ok:boolean, kodIstendi?:boolean}>}
 *   `kodIstendi:true` → kullanıcı henüz kod göndermedi, oturum AÇILMAMALI.
 */
export async function ikiAsamaliDogrula(user, girdi = {}, { db = prisma } = {}) {
  /* ⚠️⚠️ ALAN EKSİKSE FIRLATIYOR, "kapalı" SAYMIYOR (08-20 denetim bulgusu).
     Eski satır `if (!user?.totpEnabled) return { ok: true }` idi ve çağıran
     `totpEnabled`i `select` etmeyi unutursa değer `undefined` olup fonksiyon
     KOD SORMADAN geçiriyordu. Ölçüldü: `googleAuthController`ın select'inden
     alan düşürülünce `POST /google/2fa` hiçbir kod olmadan token üretiyor ve
     tüm süit yeşil kalıyordu — çünkü `test/helpers/fakePrisma.js` `select`i
     hiç uygulamıyor, yani bu sınıfın tamamı testte görünmez.
     Bu, deponun 4 numaralı tekrar eden hata sınıfı (eksik alan → `undefined`)
     ve düzeltilen açığın kendisi de o sınıftandı. Kimlik kodunda varsayılan
     yön AÇIK olamaz. */
  if (!user || typeof user !== 'object' || !('totpEnabled' in user)) {
    throw new Error('ikiAsamaliDogrula: `totpEnabled` seçilmemiş — çağıranın select`ine ekle (fail-open riski).');
  }
  if (user.totpEnabled !== true) return { ok: true };
  /* Bayrak açıkken sır ya da yedek kod alanları eksikse doğrulama YAPILAMAZ;
     sessizce reddetmek yerine sebebi söylüyoruz (yine kapalı taraf). */
  if (!('totpSecret' in user) || !('totpBackupCodes' in user)) {
    throw new Error('ikiAsamaliDogrula: `totpSecret`/`totpBackupCodes` seçilmemiş — doğrulama yapılamaz.');
  }

  const totpToken = typeof girdi.totpToken === 'string' ? girdi.totpToken : '';
  const backupCode = typeof girdi.backupCode === 'string' ? girdi.backupCode : '';
  if (!totpToken && !backupCode) return { ok: false, kodIstendi: true };

  let ok = false;
  if (totpToken && isEncryptionConfigured() && user.totpSecret) {
    /* ⚠️⚠️ ÇÖZME HATASI İZ BIRAKIYOR (08-17 düzeltmesi, buraya taşındı).
       Sessiz `catch` varken `GSC_TOKEN_ENC_KEY` rotasyonu TÜM 2FA
       kullanıcılarını kilitliyordu ve arıza "kullanıcı kodu yanlış giriyor"
       gibi görünüyordu. Kullanıcıya dönen mesaj değişmiyor (bilgi
       sızdırmamak için), yalnız sebep loga düşüyor. */
    try {
      ok = verifyTotp(decryptSecret(user.totpSecret), totpToken);
    } catch (cozmeHatasi) {
      ok = false;
      logger.warn('[auth] TOTP sırrı çözülemedi (şifreleme anahtarı değişmiş olabilir)', {
        userId: user.id,
        error: cozmeHatasi?.message,
      });
    }
  }

  if (!ok && backupCode) {
    const consumed = consumeBackupCode(backupCode, user.totpBackupCodes);
    if (consumed.ok) {
      /* ⚠️⚠️ KOŞULLU GÜNCELLEME (08-17 düzeltmesi, buraya taşındı). Oku-değiştir-yaz
         desenindeyken aynı yedek kodla İKİ EŞZAMANLI giriş ölçülmüştü ve ikisi
         de başarılı oluyordu, yani TEK kod İKİ oturum açıyordu. Beklenen ESKİ
         dizi koşula konuyor; yarışı kaybeden `count === 0` alıp kodu
         tüketilmemiş sayıyor. */
      const yazim = await db.user.updateMany({
        where: { id: user.id, totpBackupCodes: { equals: user.totpBackupCodes } },
        data: { totpBackupCodes: consumed.hashes },
      });
      ok = yazim.count === 1;
    }
  }

  return { ok };
}

export default { ikiAsamaliDogrula };
