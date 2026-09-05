/**
 * PROGRAMATİK SEO GÜVENLİK DENETİMİ — ince içerik ve kalıp kopyası.
 *
 * ⚠️⚠️ NEDEN "GÜVENLİK": şablonla üretilen sayfalar hızlı ölçeklenir ve yanlış
 *    yapıldığında sitenin TAMAMINI cezalandırır. Bu yüzden burada üretilen şey
 *    bir öneri değil, bir FREN: risk yüksekse şablon sayfa üretimi
 *    önerilmemeli.
 *
 * ⚠️⚠️ "KOPYA" İDDİASI KELİME ÖRTÜŞMESİNE DAYANIYOR, ANLAMA DEĞİL. İki sayfa
 *    aynı kelimeleri kullanıyor diye aynı ŞEYİ anlatmıyor olabilir. Bu yüzden
 *    çıktı "kopya" değil "kalıp örtüşmesi" diyor ve oranı veriyor; hükmü
 *    kullanıcı veriyor.
 *
 * ⚠️ SAF VE AĞSIZ: sayfaları çeken katman ayrı.
 */

/** Ölçüm için kelimelere ayırır (Türkçe küçük harf, noktalama atılır). */
export function kelimeler(metin) {
  return String(metin || '')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((k) => k.length > 2);
}

/**
 * İnce içerik eşiği.
 *
 * ⚠️ SAYI TEK BAŞINA HÜKÜM DEĞİL: 120 kelimenin altı "ince" sayılıyor ama bu
 *    bir sinyal, kesin bir kural değil ve çıktı bunu söylüyor.
 */
export const INCE_ESIGI = 120;
/** Kalıp örtüşmesi eşiği (0-1). */
export const ORTUSME_ESIGI = 0.8;

/** İki metnin kelime kümesi örtüşmesi (Jaccard). */
export function ortusme(a, b) {
  const ka = new Set(kelimeler(a));
  const kb = new Set(kelimeler(b));
  if (!ka.size || !kb.size) return null;
  let kesisim = 0;
  for (const k of ka) if (kb.has(k)) kesisim += 1;
  const birlesim = ka.size + kb.size - kesisim;
  return birlesim ? Number((kesisim / birlesim).toFixed(3)) : null;
}

/**
 * Şablon sayfa kümesini denetler.
 *
 * @param {{sayfalar: Array<{url, metin}>}} p
 * @returns {{incelenen, inceSayfalar, ortusenCiftler, riskSeviyesi, uretimeUygun, not}}
 */
export function sablonRiski({ sayfalar = [] } = {}) {
  const gecerli = sayfalar.filter((s) => s?.url && typeof s.metin === 'string');
  if (gecerli.length < 2) {
    /* ⚠️ TEK SAYFADAN ŞABLON RİSKİ ÖLÇÜLEMEZ. "Risk yok" demek yerine
       ölçülemediğini söylüyoruz. */
    return {
      incelenen: gecerli.length,
      inceSayfalar: [],
      ortusenCiftler: [],
      riskSeviyesi: 'OLCULEMEDI',
      uretimeUygun: null,
      not: 'Kalıp riski en az iki sayfa gerektirir; tek sayfadan ölçülemez.',
    };
  }

  const inceSayfalar = gecerli
    .map((s) => ({ url: s.url, kelimeSayisi: kelimeler(s.metin).length }))
    .filter((s) => s.kelimeSayisi < INCE_ESIGI);

  /* ⚠️ ÇİFT SAYISI TAVANLI: 200 sayfa 19.900 çift demek ve bu, istek yolunda
     saniyeler sürerdi. Tavan aşılırsa örneklem alınıyor ve SÖYLENİYOR. */
  const TAVAN = 60;
  const orneklendi = gecerli.length > TAVAN;
  const kume = orneklendi ? gecerli.slice(0, TAVAN) : gecerli;

  const ortusenCiftler = [];
  for (let i = 0; i < kume.length; i += 1) {
    for (let j = i + 1; j < kume.length; j += 1) {
      const o = ortusme(kume[i].metin, kume[j].metin);
      if (o !== null && o >= ORTUSME_ESIGI) {
        ortusenCiftler.push({ a: kume[i].url, b: kume[j].url, oran: o });
      }
    }
  }
  ortusenCiftler.sort((x, y) => y.oran - x.oran);

  const inceOrani = inceSayfalar.length / gecerli.length;
  const ortusmeOrani = ortusenCiftler.length / Math.max(1, (kume.length * (kume.length - 1)) / 2);

  let riskSeviyesi = 'DUSUK';
  if (inceOrani > 0.5 || ortusmeOrani > 0.3) riskSeviyesi = 'YUKSEK';
  else if (inceOrani > 0.2 || ortusmeOrani > 0.1) riskSeviyesi = 'ORTA';

  return {
    incelenen: gecerli.length,
    orneklendi,
    inceSayfalar: inceSayfalar.slice(0, 50),
    ortusenCiftler: ortusenCiftler.slice(0, 50),
    riskSeviyesi,
    /* ⚠️⚠️ BU BİR FREN: risk yüksekken şablon sayfa üretimi önerilmiyor.
       Şablonla üretilen sayfalar yanlış yapıldığında sitenin TAMAMINI
       cezalandırır. */
    uretimeUygun: riskSeviyesi !== 'YUKSEK',
    not: 'Örtüşme kelime düzeyinde ölçülür, anlam düzeyinde değil: aynı kelimeleri kullanan iki sayfa '
      + 'farklı şeyler anlatıyor olabilir. Karar sizindir.'
      + (orneklendi ? ` Sayfa sayısı yüksek olduğu için ilk ${TAVAN} sayfa karşılaştırıldı.` : ''),
  };
}

export default { sablonRiski, ortusme, kelimeler, INCE_ESIGI, ORTUSME_ESIGI };
