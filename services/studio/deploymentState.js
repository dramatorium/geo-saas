/**
 * DEPLOYMENT durum makinesi — bir revision'ın BİR HEDEFE teslimi.
 *
 *   PENDING → DELIVERED → LIVE → VERIFIED
 *   (+ FAILED · ROLLED_BACK · CANCELLED)
 *
 * ⚠️⚠️ DURUM ADI HEDEFİ TAŞIMAZ. `DELIVERED_TO_WP` gibi bir değer bilerek
 *    yoktur. Hedefin WordPress mi Edge mi manuel mi olduğu
 *    `ContentDeployment.connectorType` alanındadır. Durum adına hedef gömmek,
 *    her yeni connector'da (Shopify, Webflow) durum tablosunu çoğaltmak ve her
 *    tüketiciyi (panel, rapor, e-posta) yeniden yazmak demekti.
 *
 * HER GEÇİŞİN GERÇEK BİR KANITI OLMAK ZORUNDA — sırayla:
 *
 *   PENDING   : APPROVED + validation PASSED bir revision için kayıt açıldı.
 *   DELIVERED : Connector'dan GEÇERLİ MAKBUZ geldi (imza + manifestHash eşleşti).
 *               ⚠️ MAKBUZ BURADA DURUR. Makbuz "aldım, uyguladım" DİYEN bir
 *               beyandır; bunun canlıda göründüğünün ölçümü DEĞİLDİR. Eklenti
 *               yazıyı kaydedip cache yüzünden hiç yayınlamamış olabilir.
 *   LIVE      : Canlı çıktı BAĞIMSIZ olarak çekildi ve alanlar eşleşti
 *               (DeploymentVerification kind='LIVE_OUTPUT', passed=true).
 *   VERIFIED  : Baseline VE aynı motor setiyle tamamlanmış takip ölçümü var
 *               (DeploymentVerification kind='IMPACT', passed=true).
 *               ⚠️ VERIFIED "işe yaradı" DEMEK DEĞİL, "ölçüldü" demek. Etkinin
 *               yönü ve büyüklüğü `impact`/`impactState` alanlarında ayrı durur;
 *               görünürlük artışı NEDENSELLİK garantisi olarak sunulmaz.
 *
 * ROLLBACK: geri alma ESKİ KAYDI DÜZENLEMEZ. Yeni bir ContentDeployment açılır
 * (`rollbackOfId` eskiyi işaret eder) ve eski kayıt ROLLED_BACK'e taşınır.
 * Böylece "ne zaman neyi geri aldık" izi silinmez.
 *
 * CANCELLED: yalnız PENDING'ten. Bir şey TESLİM EDİLDİKTEN sonra "iptal"
 * edilemez; o noktadan sonra doğru fiil rollback'tir.
 */

import { createStateMachine } from './stateMachine.js';

export const DEPLOYMENT_STATES = Object.freeze([
  'PENDING',
  'DELIVERED',
  'LIVE',
  'VERIFIED',
  'FAILED',
  'ROLLED_BACK',
  'CANCELLED',
]);

export const deploymentMachine = createStateMachine({
  name: 'deployment',
  initial: 'PENDING',
  states: DEPLOYMENT_STATES,
  transitions: {
    PENDING: ['DELIVERED', 'FAILED', 'CANCELLED'],
    DELIVERED: ['LIVE', 'FAILED', 'ROLLED_BACK'],
    LIVE: ['VERIFIED', 'FAILED', 'ROLLED_BACK'],
    VERIFIED: ['ROLLED_BACK'],
    FAILED: [],
    ROLLED_BACK: [],
    CANCELLED: [],
  },
});

/** Canlı çıktı doğrulaması bu duruma kadar gelmiş bir kayıt için anlamlı mı? */
export function acceptsLiveVerification(state) {
  return state === 'DELIVERED';
}

/** Etki ölçümü bu duruma kadar gelmiş bir kayıt için anlamlı mı? */
export function acceptsImpactVerification(state) {
  return state === 'LIVE';
}

/** Geri alınabilir mi? Teslim edilmiş her şey geri alınabilir. */
export function isRollbackable(state) {
  return state === 'DELIVERED' || state === 'LIVE' || state === 'VERIFIED';
}

/**
 * ETKİ DURUMU deployment durumundan AYRI hesaplanır.
 *
 * ⚠️ "LIVE olduysa etki de vardır" YANLIŞ. Baseline yoksa (dağıtım anında
 *    görünürlük fotoğrafı çekilememişse) sonuç ASLA ölçülemez; sonradan uydurmak
 *    imkânsızdır. O durumda dürüst cevap UNMEASURED'dır.
 *
 * @param {object} input
 * @param {boolean} input.hasBaseline       Dağıtım anında "önce" ölçümü alındı mı?
 * @param {boolean} input.hasFollowUp       Aynı motor setiyle tamamlanmış takip ölçümü var mı?
 * @param {boolean} [input.engineSetMatches=true] Takip ölçümü baseline ile AYNI motor setinde mi?
 * @returns {{ state:'UNMEASURED'|'PENDING'|'MEASURED', reason:string|null }}
 */
export function computeImpactState({ hasBaseline, hasFollowUp, engineSetMatches = true } = {}) {
  if (!hasBaseline) {
    return { state: 'UNMEASURED', reason: 'Dağıtım anında baseline ölçümü yok; etki geriye dönük hesaplanamaz.' };
  }
  if (!hasFollowUp) {
    return { state: 'PENDING', reason: 'Baseline var, takip ölçümü henüz tamamlanmadı.' };
  }
  if (!engineSetMatches) {
    // Bu depoda bir kez ölçülen tuzak: motor seti değişince skor "düştü" görünür
    // ama düşen şey kapsam. Kıyaslanamaz iki ölçümü etki diye sunmuyoruz.
    return { state: 'UNMEASURED', reason: 'Takip ölçümü baseline ile aynı motor setinde değil; kıyaslanamaz.' };
  }
  return { state: 'MEASURED', reason: null };
}

export default {
  DEPLOYMENT_STATES,
  deploymentMachine,
  acceptsLiveVerification,
  acceptsImpactVerification,
  isRollbackable,
  computeImpactState,
};
