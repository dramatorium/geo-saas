/**
 * SENTETİK KİTLE: alıcı personalarının taslağa tepkisi.
 *
 * ⚠️⚠️⚠️ BU BİR ÖLÇÜM DEĞİL, SİMÜLASYON. Bir modelin "fiyat-odaklı alıcı buna
 *    ne der" sorusuna verdiği cevap, gerçek alıcıların ne yaptığının ÖLÇÜSÜ
 *    DEĞİLDİR. Bu depoda gerçek ölçüm demek, motorlarda görünürlük taraması ve
 *    GSC/GA verisi demek; bu modül onların yerine geçmiyor ve geçemez.
 *    ⚠️ Bu yüzden çıktı SAYI ÜRETMİYOR: yüzde yok, dönüşüm tahmini yok,
 *       "müşterilerin %73'ü" yok. Böyle bir sayı, uydurulmuş bir ölçüm olurdu
 *       ve bu ürünün karşı durduğu tek şey o. Çıktı yalnız ENDİŞE LİSTESİ.
 *
 * ⚠️⚠️ İKİNCİ BİR İNCELEME BORU HATTI KURULMADI. Bu modül kendi başına bir akış
 *    değil: `services/agents/munazara.js`in beklediği `elestir` sözleşmesini
 *    üretiyor, yani sentetik kitle kırmızı takımın YANINDA İKİNCİ BİR
 *    ELEŞTİRMEN olarak aynı münazaraya giriyor. Şüpheler aynı kapıdan geçiyor,
 *    aynı insan beyanına takılıyor. Ayrı bir "kitle raporu onayı" akışı,
 *    kullanıcının iki ayrı yerde aynı işi yapması demek olurdu.
 *
 * ⚠️ PERSONA LİSTESİ BURADA TANIMLANMIYOR: `services/citation/personas.js`
 *    zaten beş alıcı personası tutuyor ve sorgu kapsaması onun üzerinden
 *    ölçülüyor. İkinci bir liste, aynı kavramın iki tanımı olurdu.
 */

import { PERSONAS } from '../citation/personas.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';

/** Persona başına en fazla endişe (kayıt ve onay kuyruğu şişmesin). */
export const ENDISE_TAVANI = 3;

/**
 * ⚠️⚠️ SAYI İDDİASI SÜZGECİ. Model, istenmese de "müşterilerin çoğu", "%40'ı"
 *    gibi bir nicelik uydurmaya eğilimli. Böyle bir cümle panelde ölçüm gibi
 *    okunur. Yüzde ve oran içeren endişe metinleri REDDEDİLİYOR, kırpılmıyor:
 *    yarısı kesilmiş bir iddia da iddiadır.
 */
export const SAYI_IDDIASI = /%\s*\d|[\d.,]+\s*(?:yüzde|oran|kat daha|müşteriden|kişiden)|\byüzde\s+\d/i;

/** Persona için eleştirmen istemi. Taslak güvenilmeyen blok içinde. */
export function personaIstemi(persona, { metin, nonce = null }) {
  const blok = guvenilmeyenBlok(metin, { etiket: 'TASLAK', nonce });
  return {
    nonce: blok.nonce,
    istem: [
      `Sen ${persona.label} bir alıcısın: ${persona.desc}.`,
      'Bu metni okuyunca SENİ TEREDDÜTE DÜŞÜREN ya da ikna etmeyen ne varsa onu söyle.',
      '',
      sinirKurali(['TASLAK']),
      '',
      blok.blok,
      '',
      'Kurallar:',
      '- Yalnız metinde GÖRDÜĞÜN şey üzerinden konuş; eksik bilgiyi "eksik" diye söyle, doldurma.',
      '- SAYI, YÜZDE ya da oran VERME. Kaç kişinin ne yapacağını bilmiyorsun.',
      '- Tereddüdün yoksa boş liste döndür.',
    ].join('\n'),
  };
}

/**
 * Model yanıtını endişe listesine çevirir.
 *
 * @returns {Array<{baslik, alinti, gerekce}>} `munazara.supheleriAyikla` ile
 *   AYNI şekil: sentetik kitle aynı münazaraya ikinci eleştirmen olarak giriyor.
 */
export function endiseleriAyikla(persona, yanit) {
  const ham = Array.isArray(yanit?.endiseler) ? yanit.endiseler
    : (Array.isArray(yanit) ? yanit : []);
  const cikti = [];
  let sayiIddiasi = 0;

  for (const e of ham) {
    if (cikti.length >= ENDISE_TAVANI) break;
    const metin = typeof e?.baslik === 'string' ? e.baslik.trim()
      : (typeof e === 'string' ? e.trim() : '');
    if (!metin) continue;
    const gerekce = typeof e?.gerekce === 'string' ? e.gerekce.trim() : '';
    if (SAYI_IDDIASI.test(metin) || SAYI_IDDIASI.test(gerekce)) { sayiIddiasi += 1; continue; }

    cikti.push({
      /* ⚠️ BAŞLIK PERSONA ADIYLA DAMGALANIYOR: onay kuyruğunda "bu şüpheyi kim
         yükseltti" sorusunun cevabı görünür olmalı; deterministik bir kusurla
         karışmamalı. */
      baslik: `[${persona.label} · simülasyon] ${metin}`.slice(0, 200),
      alinti: typeof e?.alinti === 'string' ? e.alinti.trim().slice(0, 300) : null,
      gerekce: gerekce.slice(0, 500) || null,
    });
  }
  return { endiseler: cikti, sayiIddiasi };
}

/**
 * Münazaraya takılabilir bir `elestir` fonksiyonu üretir.
 *
 * @param {(p:{persona:object, istem:string}) => Promise<any>} cagir
 *   Modeli çağıran fonksiyon (enjekte: testler ağsız koşuyor).
 * @param {{personalar?:Array}} [o]
 */
export function kitleElestirmeni(cagir, { personalar = PERSONAS } = {}) {
  if (typeof cagir !== 'function') throw new Error('kitleElestirmeni: cagir fonksiyon olmalı');

  return async function elestir({ metin }) {
    const supheler = [];
    let sayiIddiasi = 0;
    let olculemeyen = 0;

    for (const persona of personalar) {
      const { istem } = personaIstemi(persona, { metin });
      let yanit = null;
      try {
        yanit = await cagir({ persona, istem });
      } catch {
        /* ⚠️ BİR PERSONA DÜŞERSE DİĞERLERİ SÜRÜYOR ama sessizce "endişe yok"
           sayılmıyor: sayı dışarı veriliyor ve münazara raporunda görünüyor. */
        olculemeyen += 1;
        continue;
      }
      const { endiseler, sayiIddiasi: red } = endiseleriAyikla(persona, yanit);
      sayiIddiasi += red;
      supheler.push(...endiseler);
    }

    return { supheler, kaynak: 'sentetik-kitle', olculemeyenPersona: olculemeyen, reddedilenSayiIddiasi: sayiIddiasi };
  };
}

export default { kitleElestirmeni, personaIstemi, endiseleriAyikla, SAYI_IDDIASI, ENDISE_TAVANI };
