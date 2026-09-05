/**
 * EN KÜÇÜK UYGULANABİLİR YAMA — deterministik, ağsız, LLM'siz.
 *
 * ⚠️⚠️ MODEL YAMA YAZMIYOR. Eksik canonical, eksik `lang`, eksik viewport ve
 *    eksik meta açıklama MEKANİK olarak tespit edilip MEKANİK olarak
 *    ekleniyor. Bir modele "bu HTML'i düzelt" demek, kontrol edilemeyen bir
 *    diff üretir ve bu depoda model çıktısının doğrudan HTML olamayacağı zaten
 *    değişmez bir kural.
 *
 * ⚠️⚠️ JSON-LD YAMASI BURADA YOK, BİLEREK. Şema üretimi ve HTML'e gömme yolu
 *    `boostEngine` + injektör zincirinde ZATEN var ve orada geçmişte bir
 *    stored-XSS düzeltildi (`escapeJsonLdForHtml`). İkinci bir gömme yolu
 *    açmak, o düzeltmenin kopyalanmamış hâlini üretmek olurdu.
 *
 * ⚠️⚠️ YAMA İDEMPOTENT. Aynı yama iki kez uygulanırsa ikinci sefer HİÇBİR ŞEY
 *    değiştirmiyor; aksi hâlde her koşumda ikinci bir canonical etiketi eklenir
 *    ve düzeltme, düzelttiğinden daha büyük bir soruna dönerdi.
 *
 * ⚠️ BU MODÜL HİÇBİR YERE YAZMIYOR. Dosya sistemine, git'e, GitHub'a dokunmuyor;
 *    yalnız "öncesi/sonrası" üretiyor. Uygulama açık insan yetkisiyle olur.
 */

import { yolIzinli, EN_FAZLA_SATIR, EN_FAZLA_DOSYA } from './kapsam.js';

export const YAMA_TURLERI = Object.freeze({
  CANONICAL: 'CANONICAL',
  HTML_LANG: 'HTML_LANG',
  VIEWPORT: 'VIEWPORT',
  META_ACIKLAMA: 'META_ACIKLAMA',
});

function html(deger) {
  return String(deger ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** `<head>` açılışından hemen sonrasına ekler. `<head>` yoksa `null`. */
function headeEkle(kaynak, satir) {
  const m = kaynak.match(/<head\b[^>]*>/i);
  if (!m) return null;
  const i = m.index + m[0].length;
  const girinti = '\n  ';
  return kaynak.slice(0, i) + girinti + satir + kaynak.slice(i);
}

/** Birleşik diff (unified). Yalnız GÖSTERİM için; uygulama `sonrasi` ile yapılır. */
export function birlesikDiff(yol, oncesi, sonrasi) {
  const a = oncesi.split('\n');
  const b = sonrasi.split('\n');
  /* ⚠️ Tam bir diff algoritması DEĞİL: bu üretici yalnız EKLEME yapıyor, yani
     ortak önek/sonek bulmak yeterli ve sonuç birebir doğru. Genel amaçlı bir
     diff yazmak, sınanmamış bir algoritma eklemek olurdu. */
  let bas = 0;
  while (bas < a.length && bas < b.length && a[bas] === b[bas]) bas += 1;
  let son = 0;
  while (son < a.length - bas && son < b.length - bas
    && a[a.length - 1 - son] === b[b.length - 1 - son]) son += 1;

  const eklenen = b.slice(bas, b.length - son);
  const silinen = a.slice(bas, a.length - son);
  const satirlar = [
    `--- a/${yol}`,
    `+++ b/${yol}`,
    `@@ -${bas + 1},${silinen.length} +${bas + 1},${eklenen.length} @@`,
    ...silinen.map((s) => `-${s}`),
    ...eklenen.map((s) => `+${s}`),
  ];
  return { diff: satirlar.join('\n'), degisenSatir: eklenen.length + silinen.length };
}

/**
 * Tek bir bulgu için yama üretir.
 *
 * @returns {{uygulandi:boolean, sebep:string|null, tur:string, yol:string,
 *            oncesi:string, sonrasi:string, diff:string|null, degisenSatir:number}}
 */
export function yamaUret({ tur, yol, kaynak, deger = null }) {
  const kapsam = yolIzinli(yol);
  if (!kapsam.izinli) {
    return { uygulandi: false, sebep: kapsam.sebep, tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
  }
  if (typeof kaynak !== 'string' || !kaynak.trim()) {
    return { uygulandi: false, sebep: 'BOS_KAYNAK', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
  }

  let sonrasi = null;

  if (tur === YAMA_TURLERI.CANONICAL) {
    /* ⚠️ İDEMPOTENT: canonical zaten varsa dokunulmuyor. */
    if (/<link[^>]+rel=["']?canonical/i.test(kaynak)) {
      return { uygulandi: false, sebep: 'ZATEN_VAR', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    if (!deger) {
      /* ⚠️ ADRES UYDURULMUYOR: yanlış bir canonical, doğru sayfayı arama
         motorlarından silebilir. Değer yoksa yama üretilmiyor. */
      return { uygulandi: false, sebep: 'DEGER_YOK', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    sonrasi = headeEkle(kaynak, `<link rel="canonical" href="${html(deger)}">`);
  }

  if (tur === YAMA_TURLERI.VIEWPORT) {
    if (/<meta[^>]+name=["']?viewport/i.test(kaynak)) {
      return { uygulandi: false, sebep: 'ZATEN_VAR', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    sonrasi = headeEkle(kaynak, '<meta name="viewport" content="width=device-width, initial-scale=1">');
  }

  if (tur === YAMA_TURLERI.META_ACIKLAMA) {
    if (/<meta[^>]+name=["']?description/i.test(kaynak)) {
      return { uygulandi: false, sebep: 'ZATEN_VAR', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    /* ⚠️⚠️ AÇIKLAMA METNİ BURADA ÜRETİLMİYOR. Değer, doğrulanmış marka
       verisinden üreten mevcut katmandan (`services/seo/metaTags.js`) gelmek
       zorunda; burada bir cümle uydurmak, sayfanın vaadini uydurmak olurdu. */
    if (!deger) {
      return { uygulandi: false, sebep: 'DEGER_YOK', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    sonrasi = headeEkle(kaynak, `<meta name="description" content="${html(deger)}">`);
  }

  if (tur === YAMA_TURLERI.HTML_LANG) {
    const m = kaynak.match(/<html\b([^>]*)>/i);
    if (!m) {
      return { uygulandi: false, sebep: 'HTML_ETIKETI_YOK', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    if (/\blang\s*=/i.test(m[1])) {
      return { uygulandi: false, sebep: 'ZATEN_VAR', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
    }
    const dil = deger || 'tr';
    sonrasi = kaynak.slice(0, m.index) + `<html${m[1]} lang="${html(dil)}">` + kaynak.slice(m.index + m[0].length);
  }

  if (sonrasi === null) {
    return { uygulandi: false, sebep: 'HEAD_YOK_YA_DA_BILINMEYEN_TUR', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir: 0 };
  }

  const { diff, degisenSatir } = birlesikDiff(kapsam.yol, kaynak, sonrasi);
  if (degisenSatir > EN_FAZLA_SATIR) {
    /* ⚠️ Büyük diff insan gözünden kaçar; bu üretici yalnız küçük ekleme
       yapmalı ve tavanı aşan bir sonuç bir HATA belirtisidir. */
    return { uygulandi: false, sebep: 'COK_BUYUK', tur, yol: kapsam.yol, oncesi: kaynak, sonrasi: kaynak, diff: null, degisenSatir };
  }

  return { uygulandi: true, sebep: null, tur, yol: kapsam.yol, oncesi: kaynak, sonrasi, diff, degisenSatir };
}

/**
 * Bir sayfa için birden çok yamayı SIRAYLA uygular.
 *
 * ⚠️ Sırayla: her yama bir öncekinin çıktısı üzerine biniyor, yoksa iki yama
 *    aynı `<head>` konumuna yazıp birbirini eziyordu.
 */
export function yamalariUygula({ yol, kaynak, istekler = [] }) {
  let govde = kaynak;
  const sonuclar = [];
  for (const istek of istekler.slice(0, EN_FAZLA_DOSYA * 4)) {
    const r = yamaUret({ ...istek, yol, kaynak: govde });
    sonuclar.push(r);
    if (r.uygulandi) govde = r.sonrasi;
  }
  const uygulanan = sonuclar.filter((r) => r.uygulandi);
  return {
    yol,
    oncesi: kaynak,
    sonrasi: govde,
    degisti: govde !== kaynak,
    uygulanan: uygulanan.length,
    sonuclar,
    diff: govde === kaynak ? null : birlesikDiff(yol, kaynak, govde).diff,
  };
}

export default { yamaUret, yamalariUygula, birlesikDiff, YAMA_TURLERI };
