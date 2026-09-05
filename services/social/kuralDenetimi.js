/**
 * SOSYAL TASLAK KURAL DENETİMİ — deterministik, LLM'e sorulmuyor.
 *
 * ⚠️⚠️ DENETİM BİR LLM'E SORULMUYOR ve bu, `services/brand/validator.js`teki
 *    doktrinin aynısı: uyduran sistemin kendi uydurmasını denetlemesi bir
 *    kontrol değildir. Karakter sayısı, bağlantı sayısı, öz-tanıtım oranı ve
 *    açıklama varlığı MEKANİK olarak ölçülebilir; ölçülüyor.
 *
 * ⚠️⚠️ BULGU "ENGEL" VE "UYARI" DİYE AYRI. Engel onayı durdurur, uyarı
 *    durdurmaz. İkisini birleştirmek ya her uyarıda kullanıcıyı bloklardı ya da
 *    gerçek kural ihlalini geçirirdi.
 *
 * ⚠️ BU DENETİM PLATFORM KURALLARININ TAMAMI DEĞİL ve bunu söylüyor. Reddit'in
 *    subreddit'e özel kuralları, HN'in editoryal yargısı burada ölçülemez;
 *    "kural denetiminden geçti" demek "yayınlanabilir" demek DEĞİL. Son karar
 *    her zaman insanın.
 */

import { platformAl } from './platformlar.js';

export const ONEM = Object.freeze({ ENGEL: 'ENGEL', UYARI: 'UYARI' });

/** Metindeki mutlak bağlantılar. */
export function baglantilariCikar(metin) {
  const m = String(metin || '').match(/https?:\/\/[^\s<>"')\]]+/gi);
  return m ? m.map((u) => u.replace(/[.,;:]+$/, '')) : [];
}

function alanAdi(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return null; }
}

function bulgu(kod, onem, mesaj, olcum = null) {
  return { kod, onem, mesaj, olcum };
}

/**
 * Taslağı platform kurallarına göre denetler.
 *
 * @param {{platform:string, metin:string, aciklama?:string, kendiAlanAdi?:string}} p
 * @returns {{gecti:boolean, engeller:Array, uyarilar:Array, kuralSurumu:number, not:string}}
 */
export function kurallariDenetle({ platform, metin = '', aciklama = null, kendiAlanAdi = null } = {}) {
  const p = platformAl(platform);
  const bulgular = [];
  const govde = String(metin || '');

  if (!govde.trim()) {
    bulgular.push(bulgu('BOS_METIN', ONEM.ENGEL, 'Gönderi metni boş.'));
  }

  if (Number.isInteger(p.enFazlaKarakter) && govde.length > p.enFazlaKarakter) {
    bulgular.push(bulgu(
      'UZUNLUK', ONEM.ENGEL,
      `${p.etiket} en fazla ${p.enFazlaKarakter} karakter kabul ediyor.`,
      { uzunluk: govde.length, tavan: p.enFazlaKarakter }
    ));
  }

  const baglantilar = baglantilariCikar(govde);
  if (Number.isInteger(p.enFazlaBaglanti) && baglantilar.length > p.enFazlaBaglanti) {
    bulgular.push(bulgu(
      'BAGLANTI_SAYISI', ONEM.ENGEL,
      `${p.etiket} gönderisinde en fazla ${p.enFazlaBaglanti} bağlantı olmalı.`,
      { sayi: baglantilar.length, tavan: p.enFazlaBaglanti }
    ));
  }

  /* ⚠️⚠️ ÖZ-TANITIM ORANI: Reddit ve HN'de gönderilerin çoğunluğunun kendi
     siteni işaret etmesi ban sebebi. Ölçüm ancak KENDİ ALAN ADI bilinirse
     yapılabilir; bilinmiyorsa "geçti" DEMİYORUZ, "ölçemedik" diyoruz. */
  if (p.ozTanitimTavani !== null) {
    if (!kendiAlanAdi) {
      bulgular.push(bulgu(
        'OZ_TANITIM_OLCULEMEDI', ONEM.UYARI,
        'Markanın alan adı bilinmediği için öz-tanıtım oranı ölçülemedi.'
      ));
    } else if (baglantilar.length) {
      const kendi = baglantilar.filter((u) => {
        const a = alanAdi(u);
        return a && (a === kendiAlanAdi || a.endsWith(`.${kendiAlanAdi}`));
      }).length;
      const oran = kendi / baglantilar.length;
      if (oran > p.ozTanitimTavani) {
        bulgular.push(bulgu(
          'OZ_TANITIM', ONEM.ENGEL,
          `${p.etiket} topluluk kuralları kendi sitenize yönlendiren gönderi oranını sınırlıyor.`,
          { oran: Number(oran.toFixed(2)), tavan: p.ozTanitimTavani }
        ));
      }
    }
  }

  /* ⚠️ AÇIKLAMA YÜKÜMLÜLÜĞÜ: markayla ilişkiyi gizlemek hem topluluk kuralı
     ihlali hem tüketici yanıltması. Bu bir UYARI değil ENGEL. */
  if (p.aciklamaZorunlu && !String(aciklama || '').trim()) {
    bulgular.push(bulgu('ACIKLAMA_EKSIK', ONEM.ENGEL, p.aciklamaMetni || 'Markayla ilişkinizi belirtmelisiniz.'));
  }

  const engeller = bulgular.filter((b) => b.onem === ONEM.ENGEL);
  return {
    gecti: engeller.length === 0,
    engeller,
    uyarilar: bulgular.filter((b) => b.onem === ONEM.UYARI),
    kuralSurumu: p.kuralSurumu,
    /* ⚠️ SINIR AÇIKÇA YAZILI: bu denetim platform kurallarının tamamı değil. */
    not: 'Bu denetim yalnız mekanik olarak ölçülebilen kuralları kapsar; '
      + 'topluluğa özel kurallar ve editoryal yargı ölçülemez. Son karar sizindir.',
  };
}

export default { kurallariDenetle, baglantilariCikar, ONEM };
