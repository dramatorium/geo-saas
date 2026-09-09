/**
 * HESAP YASAĞI: kuralın TEK yeri.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA. Yasak BEŞ kapıda okunuyor (her istekte
 *    `middleware/auth.js`, parola girişi, oturum yenileme ve iki Google ucu).
 *    Kuralı her kapıya elle yazmak, bu depoda daha önce ölçülmüş bir hataya
 *    açık kapı bırakırdı: 2FA kapısı Google akışına eklenmemişti ve TOTP'yi
 *    açmış kullanıcı "Google ile devam et" diyerek ikinci adımı atlıyordu
 *    (`controllers/googleAuthController.js` kendi notunda anlatıyor). Aynı
 *    hatanın yasak sürümü daha pahalı olurdu: yasakladığın hesap Google'la
 *    girmeye devam ederdi.
 *
 * ⚠️⚠️ TEK ALAN, İKİ DEĞİL. Yasağın kaynağı yalnız `bannedAt`; dolu ise
 *    yasaklı. Ayrı bir `banned` bayrağı tutulsaydı ikisi ayrı düşebilir ve
 *    "yasaklı mı" sorusunun iki cevabı olurdu.
 *
 * ⚠️ YASAK SİLME DEĞİL. Silme (`deleteUser`) geri alınamaz ve workspace'i de
 *    götürür; yasak geri alınabilir, veriye hiç dokunmaz. İkisi ayrı işler,
 *    biri diğerinin yerine geçmiyor.
 *
 * ⚠️ SEBEP KULLANICIYA GÖSTERİLİYOR: mesaj yasak gerekçesini içeriyor, çünkü
 *    "giremiyorum, neden bilmiyorum" duvarı destek yükü üretiyor. Operatörün
 *    iç notu buraya değil denetim kaydına (`AuditLog.meta.not`) yazılıyor.
 */

import { AppError } from '../../middleware/errorHandler.js';

/** Kullanıcıya gösterilen gerekçenin üst sınırı (admin ucu da bunu kesiyor). */
export const SEBEP_UZUNLUK = 200;

/**
 * Yasak kapılarının `select`ine eklenmesi gereken alanlar.
 *
 * ⚠️ TEK LİSTE, KOPYALAMA YOK: bir kapı `bannedAt`i seçmeyi unutursa alan
 *    `undefined` gelir ve `yasakliMi` sessizce `false` döner, yani yasak o
 *    kapıda çalışmaz. Bunu yaymamak için listeyi buradan al.
 */
export const YASAK_ALANLARI = Object.freeze({ bannedAt: true, banReason: true });

/** Hesap yasaklı mı. Tek ölçüt: `bannedAt` dolu. */
export function yasakliMi(user) {
  return Boolean(user?.bannedAt);
}

/** Kullanıcıya gösterilecek metin (gerekçe varsa onu da içerir). */
export function yasakMetni(user) {
  const sebep = String(user?.banReason || '').trim();
  return sebep
    ? `Bu hesap yönetici tarafından askıya alındı. Gerekçe: ${sebep}`
    : 'Bu hesap yönetici tarafından askıya alındı.';
}

/**
 * Kapıların fırlatacağı hata. Beş kapı da AYNI gövdeyi dönsün diye burada.
 *
 * ⚠️ 403, 401 DEĞİL: 401 "kimliğini doğrula" demek ve panelin oturum yenileme
 *    döngüsünü tetikliyor; yasaklı kullanıcı sonsuza kadar yenilemeye
 *    çalışırdı. 403 "kimliğin doğru ama bu sana kapalı" demek.
 */
export function yasakHatasi(user) {
  return new AppError(yasakMetni(user), 403, {
    code: 'ACCOUNT_BANNED',
    bannedAt: user?.bannedAt || null,
  });
}
