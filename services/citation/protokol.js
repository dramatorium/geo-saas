/**
 * ÖLÇÜM PROTOKOLÜ KÜNYESİ — bir skorun hangi koşullarda üretildiğini kaydeder.
 *
 * ⚠️⚠️ NEDEN VAR. Bu ürünün sattığı şey bir sayı: "AI görünürlüğünüz %38".
 *    O sayı YALNIZ üretildiği koşullarla birlikte anlamlı. Bugün kayıtta motor
 *    seti, tekrar sayısı ve güven aralığı var (iyi), ama şunlar YOKTU:
 *      · hangi MODEL cevapladı (`gpt-4o-search-preview` mi, sonraki sürüm mü)
 *      · hangi ALGILAYICI sürümü "anıldı/atıf verildi" dedi
 *      · hangi SORGU SETİ sürümü soruldu
 *      · skorun kendisi hangi FORMÜLLE hesaplandı
 *    Bunlar env'den okunuyor ve ölçümle birlikte saklanmıyordu; yani
 *    `OPENAI_MODEL` değiştiği gün bütün geçmiş skorlar sessizce kıyaslanamaz
 *    hâle geliyor ve NE ZAMAN değiştiğinin kaydı hiçbir yerde yok.
 *
 * ⚠️⚠️ BU DEPO O TUZAĞI BİR KEZ YAŞADI. 2026-06-17'de skor %38'den %20'ye
 *    düştü ve gerçek gerileme sanıldı; sebep OpenAI kotasının bitmesiyle motor
 *    setinin daralmasıydı. Kayıt o gün "tam ölçüm" diyordu. Motor seti alanı o
 *    olaydan sonra eklendi; bu dosya aynı dersin bir katman derinidir.
 *
 * ⚠️ KÜNYE ÖLÇÜM ANINDA TOPLANIYOR, YAZMA ANINDA DEĞİL. Motorlar model adını
 *    her çağrıda env'den okuyor; künyeyi sonradan yeniden türetmek, tarama
 *    sırasında değişen bir ayarı kaçırır ve YANLIŞ künye üretir. `runBrandScan`
 *    künyeyi gerçekten kullandığı motorlardan topluyor.
 *
 * ⚠️ SÜRÜM SABİTLERİNİ DEĞİŞTİREN, DEĞERİ ARTIRMAK ZORUNDA. Formülü ya da
 *    algılayıcıyı değiştirip sabiti bırakmak, iki farklı şeyi aynı ada koymak
 *    demek; geçmiş veri o an yorumlanamaz olur ama kimse fark etmez.
 */

import { ALGILAYICI_SURUMU } from './detect.js';

/** Künye şemasının kendi sürümü. Alan eklenip çıkarıldıkça artar. */
export const PROTOKOL_SURUMU = 1;

/**
 * Skor formülünün sürümü.
 * v1 = görünür koşu / tamamlanan toplam koşu (yüzde), Wilson %95 bandıyla.
 * ⚠️ Formül değişirse burayı artır; yoksa iki farklı hesap aynı adla saklanır.
 */
export const SKOR_YONTEMI = 'gorunurluk-orani-v1';

export { ALGILAYICI_SURUMU };

/**
 * Motor listesinden künye toplar.
 *
 * ⚠️ `surum()` OLMAYAN motor SESSİZCE ATLANMIYOR, `{ model: null }` yazılıyor.
 *    Atlamak, künyeye bakan birinin "bu motor taramaya girmemiş" sanmasına yol
 *    açardı; oysa girmiş ama kimliğini bildirmemiştir. İkisi farklı şeyler.
 */
export function motorKunyeleri(motorlar = []) {
  const cikti = {};
  for (const m of Array.isArray(motorlar) ? motorlar : []) {
    if (!m?.id) continue;
    let k = null;
    try {
      k = typeof m.surum === 'function' ? m.surum() : null;
    } catch {
      k = null;
    }
    cikti[m.id] = k && typeof k === 'object'
      ? { saglayici: k.saglayici ?? null, model: k.model ?? null, ...(k.bolge ? { bolge: k.bolge } : {}) }
      : { saglayici: m.provider ?? null, model: null };
  }
  return cikti;
}

/**
 * Ölçüm künyesini kurar.
 *
 * @param {object}   o
 * @param {object}   [o.motorKunye]   `motorKunyeleri()` çıktısı.
 * @param {object}   [o.guven]        `confidenceFromRuns()` çıktısı (`method` alanı okunur).
 * @param {number}   [o.runsPerQuery] Sorgu başına tekrar.
 * @param {object}   [o.sorguSeti]    `{ surum, adet }`.
 * @returns {object} `CitationMetric.protokol` alanına yazılacak blok.
 */
export function olcumProtokolu({
  motorKunye = {},
  guven = null,
  runsPerQuery = null,
  sorguSeti = null,
} = {}) {
  return {
    surum: PROTOKOL_SURUMU,
    skorYontemi: SKOR_YONTEMI,
    algilayici: ALGILAYICI_SURUMU,
    /* Güven aralığı yöntemi zaten `confidence` içinde taşınıyor; künyede de
       bulunması, künyeye tek başına bakınca metodolojinin tamamının görünmesi
       içindir (rapor/denetim yüzeyi `selfMentions`ın tamamını okumuyor). */
    guvenYontemi: guven?.method ?? null,
    runsPerQuery: Number.isFinite(runsPerQuery) ? runsPerQuery : null,
    sorguSeti: sorguSeti && typeof sorguSeti === 'object'
      ? { surum: sorguSeti.surum ?? null, adet: sorguSeti.adet ?? null }
      : null,
    motorlar: motorKunye && typeof motorKunye === 'object' ? motorKunye : {},
  };
}

/**
 * İki künye KIYASLANABİLİR mi?
 *
 * ⚠️⚠️ "Skor düştü" paniğinde sorulacak İLK soru bu. Bu depoda ölçülmüş bir
 *    olay var: motor seti daraldığı için düşen skor gerçek gerileme sanıldı.
 *    Model ya da algılayıcı sürümü değiştiyse iki sayı YAN YANA KONULAMAZ.
 *
 * @returns {{kiyaslanabilir:boolean, sebepler:string[]}}
 */
export function kiyaslanabilirMi(a, b) {
  const sebepler = [];
  if (!a || !b) return { kiyaslanabilir: false, sebepler: ['künyelerden biri yok'] };
  if (a.skorYontemi !== b.skorYontemi) sebepler.push(`skor yöntemi değişti (${a.skorYontemi} → ${b.skorYontemi})`);
  if (a.algilayici !== b.algilayici) sebepler.push(`algılayıcı değişti (${a.algilayici} → ${b.algilayici})`);
  if (a.runsPerQuery !== b.runsPerQuery) sebepler.push(`tekrar sayısı değişti (${a.runsPerQuery} → ${b.runsPerQuery})`);

  const aMotor = a.motorlar || {};
  const bMotor = b.motorlar || {};
  /* ⚠️ ORTAK motorlarda model değişimi bakılıyor. Motor setinin kendisi
     değiştiyse onu `compareCommonEngines` zaten ele alıyor; burada aynı
     motorun ALTINDAKİ modelin değişmesi kolluyor, çünkü o değişim motor
     listesine hiç yansımıyor ve tamamen görünmez. */
  for (const id of Object.keys(aMotor)) {
    if (!bMotor[id]) continue;
    if ((aMotor[id].model ?? null) !== (bMotor[id].model ?? null)) {
      sebepler.push(`${id} modeli değişti (${aMotor[id].model} → ${bMotor[id].model})`);
    }
  }
  return { kiyaslanabilir: sebepler.length === 0, sebepler };
}

export default {
  PROTOKOL_SURUMU,
  SKOR_YONTEMI,
  ALGILAYICI_SURUMU,
  motorKunyeleri,
  olcumProtokolu,
  kiyaslanabilirMi,
};
