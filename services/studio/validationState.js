/**
 * VALIDATION durum makinesi — marka gerçeği + güvenlik denetimi.
 *
 *   PENDING → PASSED
 *   PENDING → FAILED
 *
 * ⚠️ YENİDEN DOĞRULAMA (PASSED → PENDING, FAILED → PENDING) BİLEREK AÇIK.
 *    Marka Profili değişince (telefon güncellendi, yeni yasaklı ifade eklendi)
 *    eski "PASSED" damgası artık bir şey ifade etmiyor. Kapıyı kapatsaydık iki
 *    kötü seçenek kalırdı: ya eski damgaya güvenip yanlış içeriği onaylardık,
 *    ya da her profil düzenlemesinde revision'ları silmek zorunda kalırdık.
 *
 * ⚠️ FAILED → PASSED DOĞRUDAN GEÇİLEMEZ. Başarısız bir doğrulamayı "düzeldi"
 *    diye damgalamak, denetimi yeniden ÇALIŞTIRMADAN geçmek demek olurdu.
 *    Yol her zaman FAILED → PENDING → (denetim koşar) → PASSED.
 *
 * İDEMPOTENCY: doğrulamayı aynı içerik üstünde tekrar koşturmak aynı sonucu
 * verir (validator saf: aynı taslak + aynı profil → aynı issue listesi) ve
 * `validationAttempts` sayacını artırır. Sayaç otomatik düzeltme döngüsünün
 * üst sınırını beslediği için (services/brand/autoFix.js) tekrar koşumların
 * sonsuza gitmesini bu sayaç engeller.
 */

import { createStateMachine } from './stateMachine.js';

export const VALIDATION_STATES = Object.freeze(['PENDING', 'PASSED', 'FAILED']);

export const validationMachine = createStateMachine({
  name: 'validation',
  initial: 'PENDING',
  states: VALIDATION_STATES,
  transitions: {
    PENDING: ['PASSED', 'FAILED'],
    PASSED: ['PENDING'],
    FAILED: ['PENDING'],
  },
});

/** Bu doğrulama durumu onaya izin veriyor mu? Tek doğru cevap: yalnız PASSED. */
export function allowsApproval(validationState) {
  return validationState === 'PASSED';
}

export default { VALIDATION_STATES, validationMachine, allowsApproval };
