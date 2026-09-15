/**
 * E-POSTA KABUĞU (2026-09-15).
 *
 * Bütün e-postaların ortak iskeleti: koyu şeritte logo, beyaz gövde, alt bilgi.
 * Şablonlar (`templates.js`) yalnız gövdeyi kuruyor; renk, yazı ve düzen
 * tek yerde duruyor ki bir e-posta diğerinden ayrı düşmesin.
 *
 * ⚠️⚠️ TABLO + SATIR İÇİ STİL, BİLEREK. Gmail `<style>` bloğunun çoğunu
 *    siliyor, Outlook masaüstü Word motoruyla çiziyor (flex/grid yok, `div`
 *    genişliği tutmuyor). Güvenilir tek düzen aracı iç içe tablo.
 * ⚠️⚠️ LOGO PNG, SVG DEĞİL. Gmail ve Outlook SVG göstermiyor. Dosya
 *    `landing/public/img/eposta/okami-logo-acik-v2.png` (3x: 252x96, gösterim 84x32).
 *    ⚠️ NEXT'TEN servis ediliyor, Express'ten DEĞİL (09-16 denetimi): Express
 *    (helmet) `Cross-Origin-Resource-Policy: same-origin` yazıyor; görseli
 *    doğrudan tarayıcıda çeken web posta istemcisi logoyu engelliyordu.
 *    ⚠️ Koyu zemin PNG'nin İÇİNDE (v2): renkleri tersine çeviren koyu modda
 *    şerit açık renge dönüyor ama logo kendi koyu kutusunu koruyor; şeffaf
 *    PNG'de beyaz "Okami" yazısı açık zeminde kayboluyordu.
 *    Adres MUTLAK olmak zorunda. `MAIL_ASSET_BASE_URL` yerel geliştirmede de
 *    canlı alan adını gösteriyor, çünkü e-posta istemcisi localhost'a erişemez.
 * ⚠️ Logo değişirse DOSYA ADINI DEĞİŞTİR (v2). E-posta istemcileri görseli kendi
 *    vekil sunucularında önbelleğe alıyor; aynı ada yazmak eski logoyu gösterir.
 * ⚠️ `<style>` yalnız telefon kırılımı için var. Silinse de e-posta bozulmuyor,
 *    yalnız dar ekranda iç boşluk büyük kalıyor.
 * ⚠️ Kullanıcı metni HER ZAMAN `escapeHtml`den geçiyor; yardımcılar ham metin
 *    alıyor, HTML almıyor. Gövdeye ham HTML yalnız bu dosyanın yardımcıları koyar.
 */

import env from '../../config/env.js';

export const MARKA = 'Okami';

const CANLI_ADRES = 'https://www.okamihub.com';

const RENK = {
  zemin: '#f3f2ef',
  kart: '#ffffff',
  koyu: '#1b1b1e',
  baslik: '#1b1b1e',
  metin: '#45454b',
  soluk: '#7a7a80',
  silik: '#a3a3a8',
  cizgi: '#e8e6e1',
  kutu: '#f7f6f3',
  /* Landing'in tek ana düğme rengi (mavi hap). */
  aksan: '#2f6ceb',
  /* Logonun altındaki ince şerit; landing'in ikinci aksanı. */
  serit: '#e8794a',
};

const YAZI = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function tabanAdres(deger, yedek) {
  const temiz = String(deger || '').trim().replace(/\/+$/, '');
  return temiz || yedek;
}

/** Bağlantıların tabanı (panel ve landing aynı alan adında). */
export function siteAdresi() {
  return tabanAdres(env.AUTH_PUBLIC_BASE_URL, CANLI_ADRES);
}

/** Görsellerin tabanı. Varsayılanı canlı alan adı; gerekçe dosya başında. */
export function logoAdresi() {
  return `${tabanAdres(env.MAIL_ASSET_BASE_URL, CANLI_ADRES)}/img/eposta/okami-logo-acik-v2.png`;
}

export function baslik(metin) {
  return `<h1 class="ok-baslik" style="margin:0 0 16px;font-family:${YAZI};font-size:26px;line-height:1.3;font-weight:700;letter-spacing:-0.2px;color:${RENK.baslik};">${escapeHtml(metin)}</h1>`;
}

/**
 * ⚠️ Tireli sözcükler (e-posta, alan adları) satır sonunda BÖLÜNMÜYOR: tarayıcı
 *    tireden kırıyordu ve "bu e-" / "postayı" iki satıra düşüyordu. U+2011
 *    (bölünmez tire) yerine `nowrap` seçildi; bazı istemci yazı tiplerinde o
 *    karakterin glifi yok, kutu olarak görünüyor.
 */
function tireliyiBolme(guvenliHtml) {
  /* ⚠️ Yalnız KISA ve noktasız sözcükler (e-posta, e-postayı). Uzun tireli alan
     adı bölünmez yapılınca dar ekranda mektup yatay taşıyordu (09-16 denetimi).
     Sondaki noktalama sayılmıyor: "e-postayı." de korunuyor. */
  return guvenliHtml.replace(/[^\s<>]+-[^\s<>]+/g, (sozcuk) => {
    const govde = sozcuk.replace(/[.,;:!?)]+$/, '');
    return govde.length <= 16 && !govde.includes('.') && !govde.includes('&')
      ? `<span style="white-space:nowrap;">${sozcuk}</span>`
      : sozcuk;
  });
}

export function paragraf(metin) {
  return `<p style="margin:0 0 16px;font-family:${YAZI};font-size:16px;line-height:1.65;color:${RENK.metin};">${tireliyiBolme(escapeHtml(metin))}</p>`;
}

/**
 * Düğme. ⚠️ Arka plan hem `bgcolor` hem `background` olarak yazılıyor: Outlook
 * `bgcolor`ı, diğerleri stili okuyor. Tıklanan alan bağlantının kendisi (iç
 * boşluk `a` üstünde), yoksa yalnız yazının üstü tıklanıyordu.
 */
export function dugme(metin, link) {
  if (!link) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 28px;">
  <tr>
    <td bgcolor="${RENK.aksan}" style="border-radius:999px;background:${RENK.aksan};">
      <a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 28px;font-family:${YAZI};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(metin)}</a>
    </td>
  </tr>
</table>`;
}

export function yedekBaglanti(link) {
  if (!link) return '';
  const l = escapeHtml(link);
  return `<p style="margin:0 0 24px;font-family:${YAZI};font-size:13px;line-height:1.6;color:${RENK.soluk};">Düğme çalışmazsa bu bağlantıyı tarayıcınıza yapıştırın:<br><a href="${l}" style="color:${RENK.aksan};text-decoration:underline;word-break:break-all;">${l}</a></p>`;
}

/** Açık gri kutu içinde numaralı adımlar. `liste`: [{ baslik, metin }] */
export function adimlar(liste) {
  const satirlar = liste.map((a, i) => `
      <tr>
        <td width="44" valign="top" style="padding:0 0 18px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td width="28" height="28" align="center" valign="middle" bgcolor="${RENK.koyu}" style="width:28px;height:28px;border-radius:999px;background:${RENK.koyu};font-family:${YAZI};font-size:13px;line-height:28px;font-weight:700;color:#ffffff;">${i + 1}</td>
          </tr></table>
        </td>
        <td valign="top" style="padding:4px 0 18px;font-family:${YAZI};">
          <div style="font-size:15px;line-height:1.4;font-weight:600;color:${RENK.baslik};">${escapeHtml(a.baslik)}</div>
          <div style="margin-top:4px;font-size:14px;line-height:1.6;color:${RENK.metin};">${escapeHtml(a.metin)}</div>
        </td>
      </tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${RENK.kutu}" style="margin:8px 0 28px;background:${RENK.kutu};border-radius:12px;">
  <tr><td style="padding:22px 22px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${satirlar}
    </table>
  </td></tr>
</table>`;
}

/**
 * Etiket/değer tablosu (ödeme özeti gibi). Boş değerli satır basılmıyor:
 * "Tarih: " yazıp yanını boş bırakmak eksik kayıt gibi okunuyor.
 */
export function detayTablosu(satirlar) {
  const dolu = satirlar.filter(([, deger]) => deger !== null && deger !== undefined && deger !== '');
  const govde = dolu.map(([etiket, deger], i) => {
    const ust = i ? `border-top:1px solid ${RENK.cizgi};` : '';
    return `
      <tr>
        <td style="padding:12px 0;${ust}font-family:${YAZI};font-size:14px;color:${RENK.soluk};">${escapeHtml(etiket)}</td>
        <td align="right" style="padding:12px 0;${ust}font-family:${YAZI};font-size:14px;font-weight:600;color:${RENK.baslik};text-align:right;">${escapeHtml(deger)}</td>
      </tr>`;
  }).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${RENK.kutu}" style="margin:8px 0 24px;background:${RENK.kutu};border-radius:12px;">
  <tr><td style="padding:6px 22px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${govde}
    </table>
  </td></tr>
</table>`;
}

/** Gövdenin en altında, ince çizgiyle ayrılmış küçük not. */
export function dipNot(metin) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
  <tr><td style="padding-top:20px;border-top:1px solid ${RENK.cizgi};font-family:${YAZI};font-size:13px;line-height:1.6;color:${RENK.soluk};">${escapeHtml(metin)}</td></tr>
</table>`;
}

export function imza() {
  return `<p style="margin:0 0 24px;font-family:${YAZI};font-size:16px;line-height:1.65;color:${RENK.metin};">${MARKA} ekibi</p>`;
}

/**
 * Kişisel mektubun kapanışı ve imzası (kurucu mektubu). İnce çizgiyle ayrılmış
 * ad / unvan / şirket bloğu; kurumsal imza gibi okunsun, düz paragraf gibi değil.
 */
export function mektupImzasi({ kapanis, ad, unvan, sirket }) {
  return `<p style="margin:8px 0 0;font-family:${YAZI};font-size:16px;line-height:1.65;color:${RENK.metin};">${escapeHtml(kapanis)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
  <tr>
    <td style="padding:16px 0 0;border-top:2px solid ${RENK.serit};font-family:${YAZI};">
      <div style="font-size:16px;line-height:1.5;font-weight:700;color:${RENK.baslik};">${escapeHtml(ad)}</div>
      <div style="font-size:14px;line-height:1.5;color:${RENK.soluk};">${escapeHtml(unvan)}</div>
      <div style="font-size:14px;line-height:1.5;color:${RENK.soluk};">${escapeHtml(sirket)}</div>
    </td>
  </tr>
</table>`;
}

const VARSAYILAN_NEDEN = 'Bu e-posta Okami hesabınızla ilgili bir bilgilendirmedir.';

/**
 * Tam HTML belgesi.
 *
 * @param {object} p
 * @param {string} p.sayfaBasligi  `<title>` (bazı istemciler önizlemede gösteriyor)
 * @param {string} [p.onBaslik]    Gelen kutusunda konunun yanında görünen gizli satır
 * @param {string} p.govde         Bu dosyanın yardımcılarıyla kurulmuş HTML
 * @param {string} [p.neden]       Alt bilgideki "bu e-postayı neden aldınız" cümlesi
 */
export function kabuk({ sayfaBasligi, onBaslik = '', govde, neden = VARSAYILAN_NEDEN }) {
  const site = siteAdresi();
  const altBag = (yol, metin) => `<a href="${escapeHtml(site + yol)}" style="color:${RENK.soluk};text-decoration:underline;">${metin}</a>`;
  /* ⚠️ `<!--[if mso]>` 600 px sarmalı SİLİNMESİN: Outlook 2007-2016 (Windows)
     `max-width` okumuyor ve kart okuma bölmesinin tamamına yayılıyor; 2019 yalnız
     tabloda kısmen okuyor. Yeni Outlook'ta etkisiz ama zararsız. */
  /* ⚠️ Ön başlığın arkasındaki görünmez dolgu, istemcinin önizlemeye gövdeden
     ("Düğme çalışmazsa...") metin çekmesini engelliyor. */
  const dolgu = '&#847;&zwnj;&nbsp;'.repeat(60);
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(sayfaBasligi)}</title>
<style>
@media only screen and (max-width:620px) {
  .ok-dis { padding:20px 10px !important; }
  .ok-ust { padding:20px 24px !important; }
  .ok-ic { padding:32px 24px 28px !important; }
  .ok-baslik { font-size:23px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background:${RENK.zemin};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${RENK.zemin};">${escapeHtml(onBaslik)}${dolgu}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${RENK.zemin}" style="background:${RENK.zemin};">
  <tr>
    <td align="center" class="ok-dis" style="padding:40px 16px;">
      <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
        <tr>
          <td class="ok-ust" bgcolor="${RENK.koyu}" style="background:${RENK.koyu};padding:24px 40px;border-radius:14px 14px 0 0;">
            <a href="${escapeHtml(site)}" style="text-decoration:none;"><img src="${escapeHtml(logoAdresi())}" width="84" height="32" alt="Okami" style="display:block;width:84px;height:32px;border:0;outline:none;font-family:${YAZI};font-size:20px;font-weight:700;color:#ffffff;"></a>
          </td>
        </tr>
        <tr>
          <td bgcolor="${RENK.serit}" style="background:${RENK.serit};height:3px;line-height:3px;font-size:3px;">&nbsp;</td>
        </tr>
        <tr>
          <td class="ok-ic" bgcolor="${RENK.kart}" style="background:${RENK.kart};padding:40px 40px 36px;border-radius:0 0 14px 14px;">
${govde}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:28px 24px 0;font-family:${YAZI};font-size:12px;line-height:1.7;color:${RENK.soluk};">
            ${altBag('/sss', 'Yardım merkezi')}&nbsp;&nbsp;·&nbsp;&nbsp;${altBag('/profil', 'Hesabım')}&nbsp;&nbsp;·&nbsp;&nbsp;${altBag('/gizlilik', 'Gizlilik')}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:10px 24px 0;font-family:${YAZI};font-size:12px;line-height:1.7;color:${RENK.soluk};">${escapeHtml(neden)}</td>
        </tr>
        <tr>
          <td align="center" style="padding:6px 24px 8px;font-family:${YAZI};font-size:12px;line-height:1.7;color:${RENK.silik};">${MARKA} · <a href="${escapeHtml(site)}" style="color:${RENK.silik};text-decoration:none;">okamihub.com</a></td>
        </tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr>
</table>
</body>
</html>`;
}

/** Düz metin sürümünün ortak kapanışı. */
export function metinKapanisi() {
  return ['', `${MARKA} ekibi`, '', `${MARKA} · ${siteAdresi()}`, `Yardım merkezi: ${siteAdresi()}/sss`].join('\n');
}

export default { kabuk, baslik, paragraf, dugme, yedekBaglanti, adimlar, detayTablosu, dipNot, imza, mektupImzasi, metinKapanisi, escapeHtml, siteAdresi, logoAdresi, MARKA };
