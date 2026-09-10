/**
 * SİTE KUSURLARI: hazırlık değil ARIZA tespiti.
 *
 * ⚠️⚠️ NEDEN AYRI MODÜL (2026-09-10, kullanıcı: "yazılım insanların
 *    websitesini de incelemeli, kusurları da fark etmeli"). Var olan
 *    `onPageAudit` HAZIRLIK ölçüyor: title uzunluğu uygun mu, alt metin oranı
 *    ne. Bu modül farklı bir soru soruyor: sayfada BOZUK bir şey var mı.
 *    İkisini aynı listeye katmak "başlık 8 karakter kısa" ile "sayfa noindex,
 *    hiçbir yerde görünmüyorsun" bulgularını aynı ağırlıkta gösterirdi.
 *
 * ⚠️⚠️ HER KONTROL YANLIŞ-POZİTİFE KARŞI DARALTILDI ve gerekçesi kendi
 *    yanında yazılı. Bir denetim aracının en pahalı hatası olmayan bir kusuru
 *    bildirmek: müşteri bir kez boşa uğraşırsa raporun tamamına güvenmiyor.
 *
 * ⚠️ SAF: ağsız, DB'siz, aynı HTML üzerinde koşuyor (ek ağ maliyeti YOK).
 *    Ağ gerektiren kusurlar (kırık link, redirect zinciri) BURAYA GİRMEZ;
 *    onlar `technicalCrawl.js`in işi ve kiracıya özel, sınırlı taramayla
 *    yapılıyor. İkinci bir crawl yazma.
 *
 * ⚠️ SKOR ÜRETMİYOR, LİSTE ÜRETİYOR. "Kusur skoru" uydurmak, ağırlıkları
 *    ölçülmemiş bir sayı doğururdu; sayılabilir olan şey kusurun KENDİSİ.
 */

import * as cheerio from 'cheerio';

/** Bulgu seviyeleri: engel (görünürlüğü kesiyor) · uyari · bilgi. */
const ENGEL = 'engel';
const UYARI = 'uyari';

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();

/**
 * @param {string} html
 * @param {{url?:string}} [opts]
 * @returns {{applicable:boolean, kusurlar:Array<{kod:string,seviye:string,baslik:string,detay:string,duzeltme:string|null}>,
 *   sayim:{engel:number,uyari:number}, source:string}}
 */
export function analyzeSiteDefects(html, { url = '' } = {}) {
  const ham = String(html || '');
  if (!ham.trim()) {
    return { applicable: false, kusurlar: [], sayim: { engel: 0, uyari: 0 }, source: 'html-yok' };
  }
  const $ = cheerio.load(ham);
  const kusurlar = [];
  const ekle = (kod, seviye, baslik, detay, duzeltme = null) =>
    kusurlar.push({ kod, seviye, baslik, detay, duzeltme });

  /* ——— 1) noindex ———
     ⚠️ EN AĞIR KUSUR ve listede ilk sırada olmalı: sayfa noindex ise diğer
        her şey (şema, içerik, hız) boşa gidiyor. Yalnız `robots`/`googlebot`
        meta'sına bakılıyor; `noarchive`/`nosnippet` DEĞİL, onlar meşru
        tercihler ve kusur değil. */
  const robotsMeta = $('meta[name="robots"], meta[name="googlebot"]')
    .toArray()
    .map((el) => clean($(el).attr('content')).toLowerCase())
    .join(' ');
  if (/\bnoindex\b/.test(robotsMeta)) {
    ekle('noindex', ENGEL, 'Sayfa dizine eklenmeye kapalı',
      'Sayfada `noindex` var; arama motorları ve cevap motorları bu sayfayı dizine almıyor.',
      'Yayında olması gereken bir sayfaysa `noindex` etiketini kaldırın.');
  }

  /* ——— 2) karakter kümesi ———
     ⚠️ TÜRKÇE İÇİN KRİTİK: charset bildirilmezse tarayıcı tahmin ediyor ve
        ş/ğ/ı/İ bozuk çıkıyor (mojibake). Motor da bozuk metni okuyor.
     ⚠️ Sunucu başlığında da bildirilebilir; bu yüzden bulgu `uyari`, engel
        DEĞİL: HTML'de olmaması tek başına kesin arıza kanıtı değil. */
  const charsetVar =
    $('meta[charset]').length > 0 ||
    $('meta[http-equiv="Content-Type"]').toArray().some((el) => /charset=/i.test(clean($(el).attr('content'))));
  if (!charsetVar) {
    ekle('charset', UYARI, 'Karakter kümesi bildirilmemiş',
      'Sayfada `<meta charset>` yok. Sunucu başlığı da bildirmiyorsa Türkçe karakterler bozuk görünür.',
      '`<head>` içine ilk satır olarak `<meta charset="utf-8">` ekleyin.');
  }

  /* ——— 3) karışık içerik (mixed content) ———
     ⚠️ YALNIZ KAYNAK YÜKLEMELERİ sayılıyor (img/script/iframe/stylesheet).
        `href` ile http bir SAYFAYA bağlanmak karışık içerik DEĞİL, tarayıcı
        onu engellemiyor; onu da saymak yanlış pozitif üretirdi.
     ⚠️ Protokolsüz (`//ornek.com`) adresler de kusur DEĞİL: sayfanın
        protokolünü miras alıyorlar. */
  const httpsSayfa = /^https:\/\//i.test(url);
  if (httpsSayfa) {
    const kaynaklar = [
      ...$('img[src], script[src], iframe[src]').toArray().map((el) => $(el).attr('src')),
      ...$('link[rel="stylesheet"][href]').toArray().map((el) => $(el).attr('href')),
    ].filter((v) => /^http:\/\//i.test(clean(v)));
    if (kaynaklar.length) {
      ekle('karisikIcerik', ENGEL, 'Karışık içerik (http kaynak)',
        `HTTPS sayfada ${kaynaklar.length} kaynak http:// ile yükleniyor; tarayıcı bunları engelliyor (görsel/betik sessizce çalışmıyor).`,
        'Bu adresleri https:// yapın ya da protokolsüz (//) bırakın.');
    }
  }

  /* ——— 4) ölü bağlantılar ———
     ⚠️ `href="#"` ve `javascript:` tıklanabilir görünüp hiçbir yere
        gitmiyor. `#bolum` gibi GERÇEK çapalar kusur DEĞİL, o yüzden desen
        tam `#` ya da boş. */
  const oluler = $('a[href]').toArray().filter((el) => {
    const h = clean($(el).attr('href'));
    return h === '#' || h === '' || /^javascript:/i.test(h);
  });
  if (oluler.length) {
    ekle('oluBaglanti', UYARI, 'Hiçbir yere gitmeyen bağlantı',
      `${oluler.length} bağlantının hedefi yok (\`#\`, boş ya da \`javascript:\`). Kullanıcı tıklıyor, sayfa değişmiyor; motor da bu bağlantıyı takip edemiyor.`,
      'Gerçek bir adrese bağlayın; yalnız betik çalıştıracaksa `<button>` kullanın.');
  }

  /* ——— 5) çifte etiket ———
     ⚠️ İkisi de çakışan sinyal: motor hangisini okuyacağını seçiyor ve
        seçimi bizim elimizde değil. */
  const titleSayi = $('title').length;
  const descSayi = $('meta[name="description"]').length;
  if (titleSayi > 1 || descSayi > 1) {
    const parca = [];
    if (titleSayi > 1) parca.push(`${titleSayi} adet <title>`);
    if (descSayi > 1) parca.push(`${descSayi} adet meta description`);
    ekle('cifteEtiket', UYARI, 'Aynı etiket birden fazla kez',
      `Sayfada ${parca.join(' ve ')} var. Çakışan sinyalde hangisinin okunacağı motorun kararı.`,
      'Her sayfada tek başlık ve tek açıklama bırakın.');
  }

  /* ——— 6) eski/sunum amaçlı işaretleme ———
     ⚠️ ÖLÇÜT SUNUM ETİKETLERİ, "tasarım eski görünüyor" DEĞİL: görünüm bir
        zevk yargısı, bu etiketler ise standarttan kalkmış olgular. Tabloyu
        SAYMIYORUM (veri tablosu meşru); yalnız tablo üzerindeki SUNUM
        nitelikleri (bgcolor/cellpadding/align) sayılıyor, onlar düzen amaçlı
        kullanımın işareti. */
  const eskiEtiket = $('font, center, marquee, blink, big, tt, strike').length;
  const sunumNiteligi = $('[bgcolor], [cellpadding], [cellspacing], table[align], td[width], table[border]').length;
  if (eskiEtiket + sunumNiteligi > 0) {
    ekle('eskiIsaretleme', UYARI, 'Standarttan kalkmış işaretleme',
      /* ⚠️ SAYI ÖĞE SAYISI, NİTELİK SAYISI DEĞİL: bir öğe hem `bgcolor` hem
         `cellpadding` taşıyorsa bir kez sayılıyor (cheerio tekil öğe
         döndürüyor). Metin de "öğe" diyor; "3 nitelik" yazmak ölçtüğümüzden
         farklı bir şey iddia etmek olurdu. */
      `${eskiEtiket} eski etiket (font/center/marquee...) ve ${sunumNiteligi} sunum nitelikli öğe (bgcolor/cellpadding...) bulundu. Bu kalıp mobil uyumu ve içerik çıkarımını zorlaştırıyor.`,
      'Düzeni CSS ile kurun; içeriği anlamlı etiketlere (h1-h6, p, ul, table+th) taşıyın.');
  }

  /* ——— 7) Flash / eklenti kalıntısı ——— */
  const flash = $('object[type*="flash"], embed[type*="flash"], object param[value$=".swf"], embed[src$=".swf"]').length;
  if (flash) {
    ekle('flash', UYARI, 'Flash içerik kalıntısı',
      `${flash} Flash öğesi var. Flash 2020'de tüm tarayıcılardan kalktı; bu alan ziyaretçide boş görünüyor.`,
      'Flash içeriği HTML5 video ya da görselle değiştirin.');
  }

  /* ——— 8) etiketsiz form alanı ———
     ⚠️ `type=hidden/submit/button/image` ELENİYOR: onların etiketi olmaz.
        `aria-label`, `title`, `placeholder` ve sarmalayan `<label>` kabul
        ediliyor; yalnız hiçbiri yoksa kusur. */
  const alanlar = $('input, select, textarea').toArray().filter((el) => {
    const t = clean($(el).attr('type')).toLowerCase();
    return !['hidden', 'submit', 'button', 'image', 'reset'].includes(t);
  });
  const etiketsiz = alanlar.filter((el) => {
    const $el = $(el);
    const id = clean($el.attr('id'));
    if (id && $(`label[for="${id}"]`).length) return false;
    if ($el.closest('label').length) return false;
    return !clean($el.attr('aria-label')) && !clean($el.attr('title')) && !clean($el.attr('placeholder'));
  });
  if (etiketsiz.length) {
    ekle('etiketsizForm', UYARI, 'Etiketsiz form alanı',
      `${etiketsiz.length} form alanının etiketi yok. Ekran okuyucu alanın ne istediğini söyleyemiyor.`,
      'Her alana `<label for>` bağlayın ya da en azından `aria-label` verin.');
  }

  const sayim = {
    engel: kusurlar.filter((k) => k.seviye === ENGEL).length,
    uyari: kusurlar.filter((k) => k.seviye === UYARI).length,
  };
  /* Engeller önce: operatör listeyi yukarıdan okuyor. */
  kusurlar.sort((a, b) => (a.seviye === ENGEL ? -1 : 0) - (b.seviye === ENGEL ? -1 : 0));
  return { applicable: true, kusurlar, sayim, source: 'html' };
}

export default { analyzeSiteDefects };
