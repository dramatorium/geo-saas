/**
 * Telefon numarası: KULLANICININ YAZDIĞI biçim ile İYZİCO'NUN istediği biçim ayrı.
 *
 * ⚠️⚠️ ZORUNLU BİÇİM `0` İLE BAŞLAYAN TÜRK YAZIMI, `+90` DEĞİL. Eskiden sunucu
 *    doğrudan E.164 (`^\+[1-9]\d{9,14}$`) istiyordu ve istemci kullanıcının
 *    yazdığı `0555…` değerini gözünün önünde `+90555…` yapıyordu. İki sorun:
 *    Türkiye'de kimse telefonunu ülke koduyla yazmıyor (ölçülen davranış
 *    `0555 111 22 33`), ve alanın değerini kullanıcı adına değiştirmek onu
 *    yazdığı şeyin kabul edilmediğine ikna ediyordu.
 *    Artık dönüşüm SINIRDA yapılıyor: kullanıcı `0555…` yazıyor, veritabanına
 *    ve iyzico'ya E.164 gidiyor. iyzico `gsmNumber`ı ülke koduyla istiyor, o
 *    yüzden dönüşümü kaldırmak değil YERİNİ değiştirmek gerekiyordu.
 *
 * ⚠️⚠️ `+90` YALNIZ GERÇEK BİR TR ABONE DESENİNE UYUYORSA EKLENİYOR, ve bunun
 *    ölçülmüş bir gerekçesi var. Gevşek bir "10 hane" kuralı yabancı ulusal
 *    yazımları Türk numarasına çeviriyordu: `2025550123` (US), `07911 123456`
 *    (UK), `0170 1234567` (DE) üçü de +90 alıp geçiyordu. Sonuç yalnız yanlış
 *    fatura değil, 3-D Secure SMS'inin BAŞKASINA gitmesi. Alan kodu listesi bu
 *    yüzden var ve kapsamlı olmak zorunda.
 *    Yanlış tarafa düşmenin bedeli asimetrik: reddedilen numara düzeltilir,
 *    sessizce değiştirilen numara fark edilmez.
 *
 * ⚠️ `+` ile başlayan değere HİÇ dokunulmuyor: kullanıcı ülke kodunu kendisi
 *    yazmışsa doğrusunu o biliyor (yurt dışı numaraları bu yoldan geçiyor).
 *
 * ⚠️⚠️ BU DOSYA `panel/02-hesap.js` İLE İKİZ. Panel derlenmeden servis edildiği
 *    için ortak modül import edemiyor; alan kodu listesi ve abone kuralı iki
 *    yerde duruyor. `test/ikiz-senkronu.test.js` İKİZ 13 ikisinin ayrışmasını
 *    engelliyor. Listeyi burada değiştirirsen orada da değiştir.
 */

/* Türkiye alan kodları (sabit hat) + KKTC 392. Mobil ayrı ele alınıyor (5XX),
   kurumsal/ücretsiz/ödemeli üç ön ek de listede (0850 · 0800 · 0900). */
export const TR_ALAN_KODLARI = new Set(('212 216 222 224 226 228 232 236 242 246 248 252 256 258 262 264 266 272 274 276 282 284 286 288 '
  + '312 318 322 324 326 328 332 338 342 344 346 348 352 354 356 358 362 364 366 368 370 372 374 376 378 380 382 384 386 388 392 '
  + '412 414 416 422 424 426 428 432 434 436 438 442 446 452 454 456 458 462 464 466 472 474 476 478 482 484 486 488 '
  + '800 850 900').split(' '));

/** Ülke kodu OLMADAN yazılmış 10 hane gerçekten bir TR abone numarası mı? */
export function trAboneNumarasiMi(s) {
  if (!/^[0-9]{10}$/.test(s)) return false;
  if (s[0] === '5') return true;                 // mobil: tüm operatörler 5XX
  return TR_ALAN_KODLARI.has(s.slice(0, 3));
}

/** Ayırıcıları düşürür (`0555 111 22 33` → `05551112233`). Biçim değiştirmez. */
export function telefonuTemizle(ham) {
  return String(ham == null ? '' : ham).trim().replace(/[\s()./-]/g, '');
}

/**
 * Kullanıcının yazdığı telefonu iyzico'nun istediği E.164'e çevirir.
 *
 * Kabul edilen girdiler:
 *   `05551112233`   → `+905551112233`   (Türkiye'de standart yazım)
 *   `5551112233`    → `+905551112233`   (baştaki 0 unutulmuş)
 *   `905551112233`  → `+905551112233`
 *   `00905551112233`→ `+905551112233`   (uluslararası `00` öneki)
 *   `+905551112233` → `+905551112233`   (dokunulmuyor)
 *   `+447911123456` → `+447911123456`   (yurt dışı, dokunulmuyor)
 *
 * @returns {string} E.164 değer, çözülemiyorsa BOŞ DİZE (uydurma yok).
 */
export function telefonuE164eCevir(ham) {
  let s = telefonuTemizle(ham);
  if (!s) return '';
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (s.startsWith('+')) return /^\+[1-9][0-9]{9,14}$/.test(s) ? s : '';
  if (s.length === 11 && s[0] === '0' && trAboneNumarasiMi(s.slice(1))) return `+90${s.slice(1)}`;
  if (s.length === 12 && s.startsWith('90') && trAboneNumarasiMi(s.slice(2))) return `+${s}`;
  if (trAboneNumarasiMi(s)) return `+90${s}`;
  return '';
}

export default { TR_ALAN_KODLARI, trAboneNumarasiMi, telefonuTemizle, telefonuE164eCevir };
