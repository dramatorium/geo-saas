/**
 * SÜRÜ ZEKASI: üretici ile kırmızı takımın münazarası.
 *
 * ⚠️⚠️⚠️ MEVCUT DOKTRİNİ BOZMUYOR: "DOĞRULAMA BİR LLM'E SORULMUYOR."
 *    `services/brand/validator.js` dosya başında yazan bu kural bu depoda
 *    ürünün kendisi: uyduran sistemin kendi uydurmasını denetlemesi bir kontrol
 *    değildir. Bu yüzden münazara, doğrulayıcının YERİNE geçmiyor, ÜSTÜNE
 *    biniyor ve yetkileri kesin biçimde ayrık:
 *
 *      DETERMİNİSTİK DOĞRULAYICI  →  BAĞLAYICI. Reddederse konu kapanır.
 *      KIRMIZI TAKIM (LLM)        →  YALNIZ ŞÜPHE YÜKSELTİR. Hiçbir şeyi
 *                                    TEMİZE ÇIKARAMAZ, hiçbir kusuru
 *                                    DÜŞÜREMEZ, "geçti" diyemez.
 *
 * ⚠️⚠️ TEK YÖNLÜ KAPI: kırmızı takım yalnız KÖTÜLEŞTİREBİLİR. Bir eleştirmenin
 *    "bence sorun yok" demesine izin vermek, ikinci bir LLM'i doğruluk kaynağı
 *    yapmak olurdu ve tam olarak kaçındığımız şey bu. Bu kural nöbetçiyle
 *    kilitli.
 *
 * ⚠️⚠️ ÇÖZÜLMEYEN MÜNAZARA İNSANA GİDER, MODELE DEĞİL. Turlar bitip şüpheler
 *    hâlâ duruyorsa sonuç `COZULMEDI` ve `insanaGitmeli: true`. Üçüncü bir
 *    modele "hakemlik" yaptırmak, uydurma zincirine bir halka daha eklemekten
 *    başka bir şey değil.
 *
 * ⚠️ MODEL ÇIKTISI VERİ, TALİMAT DEĞİL. Kırmızı takımın metni hiçbir yerde
 *    shell, SQL, HTML ya da araç çağrısına dönüşmüyor; yalnız kayda yazılıyor
 *    ve insana gösteriliyor.
 */

import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';

export const SONUCLAR = Object.freeze({
  /* Deterministik doğrulayıcı reddetti: münazara açılmadı, gerek de yok. */
  DETERMINISTIK_RET: 'DETERMINISTIK_RET',
  /* Kırmızı takım şüphe bulamadı ve deterministik katman da temiz. */
  TEMIZ: 'TEMIZ',
  /* Şüphe(ler) var, insan kararı gerekiyor. */
  COZULMEDI: 'COZULMEDI',
  /* Kırmızı takım çalıştırılamadı. ⚠️ "TEMİZ" DEĞİL. */
  OLCULEMEDI: 'OLCULEMEDI',
});

/** En fazla tur. Her tur bir LLM çağrısı, yani para. */
export const TUR_TAVANI = 3;
/** Tek turda kabul edilen en fazla şüphe (kayıt şişmesin). */
export const SUPHE_TAVANI = 12;

/**
 * Kırmızı takım için istem gövdesi.
 *
 * ⚠️ İNCELENEN METİN GÜVENİLMEYEN BLOK İÇİNDE: içerik taslağı kullanıcıdan ya
 *    da bir web sayfasından gelmiş olabilir ve içindeki cümleler talimat gibi
 *    okunmamalı.
 */
export function kirmiziTakimIstemi({ metin, olgular = [], nonce = null }) {
  const blok = guvenilmeyenBlok(metin, { etiket: 'TASLAK', nonce });
  const olguBlok = guvenilmeyenBlok(
    olgular.map((o) => `${o.alan}: ${typeof o.deger === 'string' ? o.deger : JSON.stringify(o.deger)}`).join('\n'),
    { etiket: 'PROFIL', nonce: blok.nonce }
  );

  return {
    nonce: blok.nonce,
    istem: [
      'Görevin bu taslağı ÇÜRÜTMEYE çalışmak. Onaylamak senin işin değil.',
      '',
      sinirKurali(['TASLAK', 'PROFIL']),
      '',
      blok.blok,
      '',
      olguBlok.blok,
      '',
      'Yalnız aşağıdakileri ara ve her biri için taslaktan ALINTI ver:',
      '- Profilde karşılığı olmayan somut iddia (sayı, tarih, fiyat, yüzde, sertifika).',
      '- Doğrulanamayacak üstünlük iddiası.',
      '- Müşteriyi yanıltabilecek belirsizlik.',
      '',
      'Şüphen yoksa boş liste döndür. "Sorun yok", "onaylıyorum" gibi bir hüküm VERME:',
      'bu metnin geçip geçmeyeceğine sen karar vermiyorsun.',
    ].join('\n'),
  };
}

/**
 * Kırmızı takım yanıtını şüphe listesine çevirir.
 *
 * ⚠️⚠️ YALNIZ ŞÜPHE OKUNUYOR. Yanıtın "temiz", "onaylandı", "geçti" gibi bir
 *    alanı varsa YOK SAYILIYOR: eleştirmenin temize çıkarma yetkisi yok.
 */
export function supheleriAyikla(yanit) {
  const ham = Array.isArray(yanit?.supheler) ? yanit.supheler
    : (Array.isArray(yanit) ? yanit : []);
  const supheler = [];
  for (const s of ham) {
    if (supheler.length >= SUPHE_TAVANI) break;
    const baslik = typeof s?.baslik === 'string' ? s.baslik.trim().slice(0, 200) : '';
    if (!baslik) continue;
    supheler.push({
      baslik,
      alinti: typeof s?.alinti === 'string' ? s.alinti.trim().slice(0, 300) : null,
      gerekce: typeof s?.gerekce === 'string' ? s.gerekce.trim().slice(0, 500) : null,
    });
  }
  return supheler;
}

/**
 * Münazarayı yürütür.
 *
 * @param {object} p
 * @param {() => Promise<{passed:boolean, issues:Array}>} p.dogrula
 *   Deterministik doğrulayıcı. BAĞLAYICI.
 * @param {(girdi:{tur:number, supheler:Array}) => Promise<{metin:string, olgular?:Array}>} p.uret
 *   Üretici: ilk turda taslağı verir, sonraki turlarda şüphelere göre düzeltir.
 * @param {(girdi:{metin:string, olgular:Array}) => Promise<any>} p.elestir
 *   Kırmızı takım. Yanıtı VERİ olarak okunuyor.
 * @param {number} [p.tur]
 */
export async function munazaraYurut({ dogrula, uret, elestir, tur = 2 } = {}) {
  if (typeof dogrula !== 'function' || typeof uret !== 'function' || typeof elestir !== 'function') {
    throw new Error('munazaraYurut: dogrula, uret ve elestir fonksiyon olmalı');
  }
  const turSayisi = Math.max(1, Math.min(TUR_TAVANI, Number(tur) || 1));

  const turlar = [];
  let supheler = [];
  let sonMetin = null;
  let olculemedi = false;

  for (let i = 1; i <= turSayisi; i += 1) {
    const uretim = await uret({ tur: i, supheler });
    sonMetin = uretim?.metin ?? null;
    const olgular = Array.isArray(uretim?.olgular) ? uretim.olgular : [];

    /* ⚠️⚠️ DETERMİNİSTİK KATMAN HER TURDA VE MÜNAZARADAN ÖNCE. Reddederse
       münazara devam etmiyor: eleştirmen bir LLM ve onun "aslında sorun yok"
       demesi hiçbir şeyi değiştirmeyecek, yalnız para yakacak. */
    const dogrulama = await dogrula({ tur: i, metin: sonMetin, olgular });
    if (dogrulama?.passed === false) {
      turlar.push({ tur: i, asama: 'dogrulama', gecti: false, kusurlar: dogrulama.issues || [] });
      return {
        sonuc: SONUCLAR.DETERMINISTIK_RET,
        insanaGitmeli: true,
        metin: sonMetin,
        supheler: [],
        kusurlar: dogrulama.issues || [],
        turlar,
      };
    }

    let yanit = null;
    try {
      yanit = await elestir({ metin: sonMetin, olgular });
    } catch {
      /* ⚠️⚠️ ELEŞTİRMEN ÇALIŞMADIYSA SONUÇ "TEMİZ" DEĞİL "ÖLÇÜLEMEDİ".
         Kırmızı takımın sessizliğini onay saymak, bu depoda tekrar tekrar
         düzeltilen hata sınıfının aynısı: eksik ölçümü tam sonuç göstermek. */
      olculemedi = true;
      turlar.push({ tur: i, asama: 'elestiri', olculemedi: true });
      break;
    }

    supheler = supheleriAyikla(yanit);
    turlar.push({ tur: i, asama: 'elestiri', supheSayisi: supheler.length, supheler });
    if (!supheler.length) break;
  }

  if (olculemedi) {
    return { sonuc: SONUCLAR.OLCULEMEDI, insanaGitmeli: true, metin: sonMetin, supheler, kusurlar: [], turlar };
  }
  if (supheler.length) {
    /* ⚠️ ÜÇÜNCÜ BİR MODELE HAKEMLİK YAPTIRILMIYOR: uydurma zincirine bir halka
       daha eklemek olurdu. Çözülmeyen münazara insana gider. */
    return { sonuc: SONUCLAR.COZULMEDI, insanaGitmeli: true, metin: sonMetin, supheler, kusurlar: [], turlar };
  }
  return { sonuc: SONUCLAR.TEMIZ, insanaGitmeli: false, metin: sonMetin, supheler: [], kusurlar: [], turlar };
}

export default { munazaraYurut, kirmiziTakimIstemi, supheleriAyikla, SONUCLAR, TUR_TAVANI };
