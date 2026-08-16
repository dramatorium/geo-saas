/**
 * Küçük, saf, ağsız durum makinesi çekirdeği.
 *
 * Okami Studio'da ÜÇ AYRI yaşam döngüsü var ve bunlar bilerek birbirine
 * karıştırılmıyor:
 *
 *   revision   : içerik önerisinin olgunluğu   (DRAFT → … → SUPERSEDED)
 *   validation : marka/güvenlik denetimi       (PENDING → PASSED | FAILED)
 *   deployment : BİR HEDEFE teslimin durumu    (PENDING → … → VERIFIED)
 *
 * ⚠️⚠️ ÜÇÜ TEK ALANA İNDİRGENEMEZ. Bunu tek bir `status` kolonuna toplamak
 *    ürünün en tehlikeli yalanını üretir: "revision onaylandı" ile "canlıda
 *    göründü" ile "görünürlüğü artırdı" aynı şey sanılır. Bu depoda aynı hata
 *    bir kez ölçüldü (services/boost/deployStatus.js başlığındaki not: beş
 *    durumu tek boolean'a indirgeyen tüketici "hiç varlık yok"u "canlı" diye
 *    okuyordu). Bu yüzden geçiş tabloları AYRI dosyalarda ve her biri kendi
 *    adını taşıyor.
 *
 * Bu modül YALNIZ geçişin meşru olup olmadığını söyler. "Bu geçişe hakkın var
 * mı" (validation PASSED mi, makbuz geçerli mi, canlı çıktı eşleşti mi) sorusu
 * servis katmanının guard'larına aittir; durum tablosu onu bilemez.
 */

import { AppError } from '../../middleware/errorHandler.js';

/**
 * @param {object} spec
 * @param {string} spec.name          İnsan-okur makine adı (hata mesajlarında).
 * @param {string[]} spec.states      İzin verilen tüm durumlar.
 * @param {Record<string,string[]>} spec.transitions  from → izin verilen to listesi.
 * @param {string} spec.initial       Başlangıç durumu.
 */
export function createStateMachine({ name, states, transitions, initial }) {
  const stateSet = new Set(states);

  if (!stateSet.has(initial)) {
    throw new Error(`${name}: initial "${initial}" states listesinde yok`);
  }
  // Tablo tutarlılığı süreç AÇILIRKEN doğrulanır: yanlış yazılmış bir durum adı
  // testte değil, ilk import'ta patlasın.
  for (const [from, targets] of Object.entries(transitions)) {
    if (!stateSet.has(from)) throw new Error(`${name}: bilinmeyen kaynak durum "${from}"`);
    for (const to of targets) {
      if (!stateSet.has(to)) throw new Error(`${name}: bilinmeyen hedef durum "${from}" → "${to}"`);
    }
  }

  const frozen = Object.freeze(transitions);

  /** Geçiş meşru mu? Aynı duruma geçiş (no-op) MEŞRU DEĞİLDİR — idempotency'yi
   *  servis katmanı "zaten o durumda, yeni iş yapma" diye ayrıca ele alır. */
  function canTransition(from, to) {
    if (!stateSet.has(from) || !stateSet.has(to)) return false;
    return (frozen[from] || []).includes(to);
  }

  /** Geçiş meşru değilse 409 ile düşer. */
  function assertTransition(from, to) {
    if (!stateSet.has(from)) {
      throw new AppError(`${name}: bilinmeyen durum "${from}".`, 500);
    }
    if (!stateSet.has(to)) {
      throw new AppError(`${name}: bilinmeyen hedef durum "${to}".`, 500);
    }
    if (!canTransition(from, to)) {
      const allowed = (frozen[from] || []).join(', ') || 'yok (uç durum)';
      throw new AppError(
        `${name}: "${from}" durumundan "${to}" durumuna geçilemez. İzin verilen: ${allowed}.`,
        409
      );
    }
    return true;
  }

  /** Bu durumdan çıkış yok mu? */
  function isTerminal(state) {
    return stateSet.has(state) && (frozen[state] || []).length === 0;
  }

  function nextStates(state) {
    return [...(frozen[state] || [])];
  }

  function isState(value) {
    return stateSet.has(value);
  }

  return Object.freeze({
    name,
    initial,
    states: Object.freeze([...states]),
    transitions: frozen,
    canTransition,
    assertTransition,
    isTerminal,
    nextStates,
    isState,
  });
}

export default { createStateMachine };
