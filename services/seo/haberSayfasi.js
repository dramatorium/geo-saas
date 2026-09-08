/**
 * HABER / MAKALE SAYFA DENETİMİ — saf, ağsız, deterministik.
 *
 * ⚠️⚠️ NEDEN AYRI BİR DENETİM (2026-09-08 kullanıcı sorusu: "geo audit haber
 *    siteleri için de çalışıyor mu"). Ölçüldü: çalışıyor ama HABER OLARAK
 *    değil. Ana puanlayıcının üç KPI'ı (şema derinliği, okunabilirlik,
 *    pazarlama şişkinliği) site türünden bağımsız; sektör profillerinin
 *    16'sının hepsi işletme odaklı ve içlerinde `NewsArticle` YOK. Yani
 *    kusursuz haber işaretlemesi olan bir site bunun için hiç puan almıyordu.
 *
 * ⚠️⚠️ ÖLÇÜLEN ALANLAR KEYFİ DEĞİL. Bir yapay zekâ yanıtının bir haberi
 *    alıntılayıp alıntılamayacağına karar verirken baktığı şeyler:
 *      · YAZAR      — kime ait olduğu bilinmeyen metin atıf almıyor
 *      · YAYIN ANI  — haberde tazelik içeriğin kendisi kadar belirleyici
 *      · GÜNCELLEME — "hâlâ geçerli mi" sorusunun tek makine-okunur cevabı
 *      · YAYINCI    — kurumsal kaynak, kişisel blogdan ayrılıyor
 *      · BAŞLIK     — `headline` yoksa motor sayfa başlığını tahmin ediyor
 *
 * ⚠️⚠️ `urunSayfasi.js` İLE AYNI DÜRÜSTLÜK KURALI, bilerek kopyalanmadı ama
 *    aynı: alanlar YALNIZ yapılandırılmış veriden okunuyor. Sayfa metninden
 *    regex ile yakalanan bir tarih "yayın tarihi" sayılmıyor; yanlış tarih,
 *    yanlış tazelik demek ve bu depoda aynı karar fiyat için de verildi.
 *
 * ⚠️ "SORUN YOK" DEMİYORUZ, "BU SAYFADA HABER ŞEMASI YOK" DİYORUZ. Haber
 *    olmayan bir sayfayı "eksiksiz" saymak denetimi anlamsız kılardı.
 */

import { jsonLdBloklari } from './urunSayfasi.js';

/* ⚠️ AYRIŞTIRICI PAYLAŞILIYOR, KOPYALANMIYOR. `jsonLdBloklari` ve düzleştirme
   mantığı ürün denetiminde zaten var ve bozuk blok sayımı orada ölçülmüş bir
   karar; ikinci bir kopya er ya da geç ayrışırdı. */

/** İç içe `@graph` ve dizileri düzleştirir. */
function duzlestir(bloklar) {
  const cikti = [];
  const yigin = [...bloklar];
  let adim = 0;
  while (yigin.length && adim < 500) {
    adim += 1;
    const n = yigin.pop();
    if (!n || typeof n !== 'object') continue;
    if (Array.isArray(n)) { yigin.push(...n); continue; }
    cikti.push(n);
    if (Array.isArray(n['@graph'])) yigin.push(...n['@graph']);
  }
  return cikti;
}

function tipiVar(nesne, tipler) {
  const t = nesne?.['@type'];
  const liste = Array.isArray(t) ? t : [t];
  return liste.some((x) => tipler.includes(x));
}

/* ⚠️ ÜÇ TÜR DE KABUL EDİLİYOR. `NewsArticle` en güçlü sinyal ama `Article` ve
   `BlogPosting` de motorlar tarafından okunuyor; yalnız birini kabul etmek
   doğru işaretlenmiş siteleri haksız yere düşürürdü. Hangisi olduğu dönüşte
   yazılıyor, çünkü ikisi aynı şey değil. */
const HABER_TIPLERI = ['NewsArticle', 'Article', 'BlogPosting', 'ReportageNewsArticle'];

const BULGU = (kod, onem, mesaj, ayrinti = null) => ({ kod, onem, mesaj, ayrinti });

/** ISO 8601 tarih mi (yalnız biçim; takvim doğruluğu `Date`e bırakılıyor). */
function tarihGecerli(deger) {
  if (typeof deger !== 'string' || !deger.trim()) return false;
  const t = Date.parse(deger);
  return Number.isFinite(t);
}

/** Yazar adını çıkarır. Dizi, nesne ve düz dize biçimlerinin üçü de geliyor. */
function yazarAdi(yazar) {
  const ilk = Array.isArray(yazar) ? yazar[0] : yazar;
  if (!ilk) return null;
  if (typeof ilk === 'string') return ilk.trim() || null;
  if (typeof ilk === 'object') return (ilk.name && String(ilk.name).trim()) || null;
  return null;
}

/**
 * Bir haber/makale sayfasını denetler.
 *
 * @returns {{haberVar, tip, bulgular, haber, bozukSema, not}}
 */
export function haberSayfasiDenetle(html) {
  const { bloklar, bozuk } = jsonLdBloklari(html);
  const dugumler = duzlestir(bloklar);
  const haber = dugumler.find((n) => tipiVar(n, HABER_TIPLERI)) || null;
  const bulgular = [];

  if (bozuk) {
    /* ⚠️ Bozuk şema SESSİZ GEÇMİYOR: motor onu da okuyamıyor. */
    bulgular.push(BULGU('BOZUK_SEMA', 'engel', `${bozuk} JSON-LD bloğu ayrıştırılamadı.`));
  }

  if (!haber) {
    return {
      haberVar: false,
      tip: null,
      haber: null,
      bozukSema: bozuk,
      bulgular,
      not: 'Bu sayfada haber/makale şeması bulunmadı. Sayfa bir haber ya da yazıysa '
        + 'yapay zekâ motorları onu kaynak olarak okuyamıyor.',
    };
  }

  const ham = haber['@type'];
  const tip = Array.isArray(ham)
    ? (ham.find((x) => HABER_TIPLERI.includes(x)) || ham[0])
    : ham;

  /* ⚠️ `Article` KUSUR DEĞİL, ZAYIF SİNYAL. Haber sitesinde `NewsArticle`
     yazmak motora "bu bir haber" diyor; genel `Article` bunu söylemiyor.
     Uyarı seviyesinde, çünkü sayfa yine de okunuyor. */
  if (tip !== 'NewsArticle' && tip !== 'ReportageNewsArticle') {
    bulgular.push(BULGU('HABER_TIPI_GENEL', 'uyari',
      `Şema türü "${tip}". Haber sayfalarında NewsArticle daha güçlü sinyal.`));
  }

  if (!haber.headline || !String(haber.headline).trim()) {
    bulgular.push(BULGU('BASLIK_YOK', 'engel',
      'Şemada headline yok; motor başlığı sayfadan tahmin etmek zorunda kalıyor.'));
  }

  const yazar = yazarAdi(haber.author);
  if (!yazar) {
    /* ⚠️ ENGEL SEVİYESİ, bilerek: kime ait olduğu bilinmeyen metin atıf almıyor. */
    bulgular.push(BULGU('YAZAR_YOK', 'engel', 'Şemada yazar (author) yok.'));
  }

  if (!tarihGecerli(haber.datePublished)) {
    bulgular.push(BULGU('YAYIN_TARIHI_YOK', 'engel',
      haber.datePublished
        ? 'Yayın tarihi okunamıyor (ISO 8601 değil).'
        : 'Şemada yayın tarihi (datePublished) yok.'));
  }

  if (!tarihGecerli(haber.dateModified)) {
    /* ⚠️ UYARI, ENGEL DEĞİL: güncelleme tarihi olmayan bir haber yine de
       okunuyor, yalnız "hâlâ geçerli mi" sorusu cevapsız kalıyor. */
    bulgular.push(BULGU('GUNCELLEME_TARIHI_YOK', 'uyari',
      'Şemada güncelleme tarihi (dateModified) yok; içeriğin tazeliği doğrulanamıyor.'));
  }

  /* ⚠️ İKİ TARİH TUTARSIZSA SÖYLENİYOR. Güncelleme yayından ÖNCE olamaz; bu
     genelde şablon hatası ve motorun tazelik okumasını bozuyor. */
  if (tarihGecerli(haber.datePublished) && tarihGecerli(haber.dateModified)
    && Date.parse(haber.dateModified) < Date.parse(haber.datePublished)) {
    bulgular.push(BULGU('TARIH_TUTARSIZ', 'uyari',
      'Güncelleme tarihi yayın tarihinden önce; şablon hatası olabilir.'));
  }

  const yayinci = haber.publisher && typeof haber.publisher === 'object'
    ? (haber.publisher.name || null)
    : (typeof haber.publisher === 'string' ? haber.publisher : null);
  if (!yayinci) {
    bulgular.push(BULGU('YAYINCI_YOK', 'uyari',
      'Şemada yayıncı (publisher) yok; kurumsal kaynak kişisel yayından ayrılamıyor.'));
  }

  if (!haber.image) {
    bulgular.push(BULGU('GORSEL_YOK', 'uyari', 'Şemada görsel (image) yok.'));
  }

  return {
    haberVar: true,
    tip,
    /* ⚠️ ALANLAR YALNIZ ŞEMADAN. Sayfa metninden çıkarılan tarih ya da isim
       buraya GİRMİYOR; yanlış tarih, yanlış tazelik demek. */
    haber: {
      baslik: (haber.headline && String(haber.headline).trim()) || null,
      yazar,
      yayinTarihi: tarihGecerli(haber.datePublished) ? haber.datePublished : null,
      guncellemeTarihi: tarihGecerli(haber.dateModified) ? haber.dateModified : null,
      yayinci,
      bolum: (haber.articleSection && String(haber.articleSection).trim()) || null,
      kaynak: 'YAPILANDIRILMIS_VERI',
    },
    bozukSema: bozuk,
    bulgular,
    not: 'Yazar ve tarihler yalnız yapılandırılmış veriden okunur; sayfa metninden '
      + 'çıkarılan değerler kaynak sayılmaz.',
  };
}


/* ══════════════════════════════════════════════════════════════════════════
   ANA DENETİM ADAPTÖRÜ
   ⚠️⚠️ İKİNCİ BİR ÇÖZÜMLEYİCİ DEĞİL. Ana denetimin (`/api/audit`) sözleşmesi
      `analyzeX(html) -> {applicable, score, grade, signals, recommendations}`
      ve kardeşi `services/seo/commerceReadiness.js` bu şekli kullanıyor.
      Aşağıdaki fonksiyon HTML'i YENİDEN ÇÖZÜMLEMİYOR; yukarıdaki denetimin
      çıktısını o şekle çeviriyor. İki ayrı çözümleyici olsaydı biri
      güncellenip diğeri kalırdı, bu depoda ölçülmüş bir hata sınıfı.
   ⚠️ `applicable` KAPISI: haber şeması yoksa VE sayfada haber işareti yoksa
      modül "uygulanamaz" diyor. Hizmet sitesine "haber şeman yok" demek,
      olmayan bir kusuru rapora sokmak olurdu (aynı kural ticaret modülünde).
   ══════════════════════════════════════════════════════════════════════════ */

/** Ağırlıklar: bir yanıtın haberi alıntılamasında en belirleyici alanlar önde. */
const AGIRLIK = Object.freeze({
  haberSemasi: 0.30,
  yazar: 0.25,
  yayinTarihi: 0.20,
  guncellemeTarihi: 0.10,
  yayinci: 0.10,
  gorsel: 0.05,
});

/** Sayfa haber/makale bağlamında mı (şema yoksa bile). */
function haberBaglami(html) {
  const ham = String(html || '');
  return /"@type"\s*:\s*"(news)?article"|"@type"\s*:\s*"blogposting"/i.test(ham)
    || /<article[\s>]/i.test(ham)
    || /(property|name)=["']article:(published_time|author)["']/i.test(ham)
    || /rel=["']author["']/i.test(ham);
}

/**
 * Ana denetim için haber hazırlığı.
 * @param {string} html
 * @returns {{applicable:boolean, score?:number, grade?:string, signals?:object,
 *            recommendations?:string[], source:string}}
 */
export function analyzeNewsReadiness(html) {
  const d = haberSayfasiDenetle(html);
  if (!d.haberVar && !haberBaglami(html)) {
    return { applicable: false, source: 'news-readiness-2026' };
  }

  const h = d.haber || {};
  const signals = {
    haberSemasi: d.haberVar,
    /* ⚠️ `NewsArticle` AYRI SİNYAL: `Article` de kabul ediliyor ama motora
       "bu bir haber" demiyor. Puanı düşürmüyor, öneriyi tetikliyor. */
    haberTuruKesin: d.tip === 'NewsArticle' || d.tip === 'ReportageNewsArticle',
    yazar: Boolean(h.yazar),
    yayinTarihi: Boolean(h.yayinTarihi),
    guncellemeTarihi: Boolean(h.guncellemeTarihi),
    yayinci: Boolean(h.yayinci),
    gorsel: !d.bulgular.some((b) => b.kod === 'GORSEL_YOK') && d.haberVar,
    bozukSema: d.bozukSema || 0,
  };

  const recommendations = [];
  if (!signals.haberSemasi) {
    recommendations.push('Haber/yazı sayfalarına NewsArticle şeması ekleyin; yapay zekâ motorları kaynak gösterirken makine-okunur künyeye bakıyor.');
  } else if (!signals.haberTuruKesin) {
    recommendations.push(`Şema türü "${d.tip}"; haber sayfalarında NewsArticle daha güçlü sinyal.`);
  }
  if (!signals.yazar) recommendations.push('author (yazar) ekleyin; kime ait olduğu bilinmeyen metin alıntı almıyor.');
  if (!signals.yayinTarihi) recommendations.push('datePublished ekleyin (ISO 8601); haberde tazelik içerik kadar belirleyici.');
  if (!signals.guncellemeTarihi) recommendations.push('dateModified ekleyin; "hâlâ geçerli mi" sorusunun tek makine-okunur cevabı.');
  if (!signals.yayinci) recommendations.push('publisher (yayıncı + logo) ekleyin; kurumsal kaynak kişisel yayından böyle ayrılıyor.');
  if (!signals.gorsel && signals.haberSemasi) recommendations.push('image ekleyin; görselli kayıtlar yanıt yüzeylerinde daha çok yer buluyor.');
  if (signals.bozukSema) recommendations.push(`${signals.bozukSema} JSON-LD bloğu ayrıştırılamıyor; motor da okuyamıyor.`);

  const score = Math.round(
    Object.entries(AGIRLIK).reduce((s, [k, w]) => s + (signals[k] ? w : 0), 0) * 100,
  );
  return {
    applicable: true,
    score,
    grade: score >= 60 ? 'good' : score >= 30 ? 'warning' : 'critical',
    signals,
    /* Ayrıntılı bulgular da veriliyor: panel "neyi düzelteyim" diye soruyor. */
    bulgular: d.bulgular,
    recommendations,
    source: 'news-readiness-2026',
  };
}

export default { haberSayfasiDenetle, analyzeNewsReadiness };
