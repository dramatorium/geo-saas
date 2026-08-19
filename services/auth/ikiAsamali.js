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
  if (!user?.totpEnabled) return { ok: true };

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
