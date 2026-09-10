/**
 * TEKNİK SAĞLIK: aktarım başlıkları + sayfa ağırlığı.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10). Genel denetim sayfanın İÇERİĞİNİ ölçüyordu
 *    ama sayfanın NASIL TESLİM EDİLDİĞİNİ hiç görmüyordu. Oysa `fetchHtml`
 *    yanıtı zaten elinde: başlıklar, durum kodu, son adres ve bayt sayısı
 *    ATILIYORDU. Bu modül o bilgiyi kullanıyor, yani EK AĞ İSTEĞİ YOK.
 *
 * ⚠️⚠️ İDDİA SINIRI: burada "site yavaş" DENMEZ. Gerçek hız ölçümü tarayıcı
 *    gerektiriyor (LCP/CLS); elimizdeki şey HTML'in baytı ve engelleyici
 *    kaynak sayısı. Bulgular o yüzden "şu kadar bayt", "şu kadar engelleyici
 *    betik" diyor; puan ya da "yavaş" yargısı vermiyor. Ölçtüğümüzle
 *    çıkardığımız sonucu ayırmak bu depodaki kural.
 *
 * ⚠️ SAF: girdi olarak başlık nesnesi + HTML alıyor, kendi isteğini atmıyor.
 */

import * as cheerio from 'cheerio';

const ENGEL = 'engel';
const UYARI = 'uyari';
const BILGI = 'bilgi';

/** HTML bayt eşiği: üstünde ilk boyama gecikmesi ölçülebilir hâle geliyor. */
export const HTML_BAYT_UYARI = 250 * 1024;

/** `<head>` içinde engelleyici betik eşiği. */
export const ENGELLEYICI_ESIK = 3;

const clean = (v) => String(v || '').trim();

/** Başlık adları harf durumundan bağımsız okunuyor (vekil sunucular değiştirebiliyor). */
function baslikOku(headers, ad) {
  if (!headers) return '';
  const hedef = ad.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === hedef) return clean(Array.isArray(v) ? v.join(', ') : v);
  }
  return '';
}

/**
 * @param {object} args
 * @param {string} args.html
 * @param {object} [args.headers] yanıt başlıkları
 * @param {string} [args.url] istenen adres
 * @param {string} [args.finalUrl] yönlendirmelerden sonra ulaşılan adres
 * @param {number} [args.bayt] HTML boyutu
 */
export function analyzeTeknikSaglik({ html = '', headers = null, url = '', finalUrl = '', bayt = null } = {}) {
  const ham = String(html || '');
  if (!ham.trim()) {
    return { applicable: false, bulgular: [], olculenler: {}, source: 'html-yok' };
  }
  const $ = cheerio.load(ham);
  const bulgular = [];
  const ekle = (kod, seviye, baslik, detay, duzeltme = null) =>
    bulgular.push({ kod, seviye, baslik, detay, duzeltme });

  const httpsSayfa = /^https:\/\//i.test(finalUrl || url);
  const contentType = baslikOku(headers, 'content-type');
  const encoding = baslikOku(headers, 'content-encoding');
  const hsts = baslikOku(headers, 'strict-transport-security');
  const nosniff = baslikOku(headers, 'x-content-type-options');
  const cache = baslikOku(headers, 'cache-control');
  const basliklarVar = Boolean(headers && Object.keys(headers).length);

  /* ——— 1) HTTPS ———
     ⚠️ Son adrese bakılıyor, istenen adrese DEĞİL: http istenip https'e
        yönlenen site doğru davranıyor ve kusurlu sayılmamalı. */
  if (!httpsSayfa) {
    ekle('https', ENGEL, 'Site HTTPS değil',
      'Sayfa http üzerinden sunuluyor. Tarayıcılar "güvenli değil" uyarısı gösteriyor, bazı motorlar da http sayfaları düşük değerlendiriyor.',
      'Sertifika kurup tüm trafiği https\'e yönlendirin.');
  } else if (basliklarVar && !hsts) {
    /* ⚠️ HSTS eksikliği UYARI, engel değil: site https çalışıyor, yalnız
       ilk isteğin http'ye düşme riski var. */
    ekle('hsts', UYARI, 'HSTS başlığı yok',
      'HTTPS çalışıyor ama `Strict-Transport-Security` gönderilmiyor; ilk istek http\'ye düşebiliyor.',
      'Sunucuya `Strict-Transport-Security: max-age=31536000` ekleyin.');
  }

  /* ——— 2) Sıkıştırma ———
     ⚠️ Yalnız başlık okunabildiyse konuşuluyor. Başlık yoksa "sıkıştırma yok"
        DEMİYORUZ; ölçemediğimiz şeyi kusur ilan etmek yanlış olurdu. */
  if (basliklarVar) {
    if (!encoding) {
      ekle('sikistirma', UYARI, 'HTML sıkıştırılmadan gönderiliyor',
        '`Content-Encoding` yok; HTML gzip/brotli olmadan iniyor. Aynı sayfa 3-5 kat daha fazla bayt demek.',
        'Sunucuda gzip ya da brotli sıkıştırmayı açın.');
    } else {
      ekle('sikistirma', BILGI, 'Sıkıştırma açık', `HTML \`${encoding}\` ile gönderiliyor.`);
    }
  }

  /* ——— 3) Karakter kümesi: SUNUCU BAŞLIĞI ———
     ⚠️⚠️ BU KONTROL `siteKusurlari`NDAKİNİ TAMAMLIYOR, TEKRARLAMIYOR: orada
        yalnız HTML'e bakılıyor ve "sunucu da bildirmiyorsa" diye kaydı
        düşülüyordu. Başlık artık elimizde, yani kesin konuşulabiliyor. */
  if (basliklarVar && contentType && !/charset=/i.test(contentType)) {
    ekle('charsetBaslik', UYARI, 'Sunucu karakter kümesi bildirmiyor',
      `\`Content-Type: ${contentType}\` içinde charset yok. HTML'de de yoksa Türkçe karakterler bozuk görünür.`,
      'Sunucu yapılandırmasına `charset=utf-8` ekleyin.');
  }

  /* ——— 4) MIME sniffing ——— */
  if (basliklarVar && !nosniff) {
    ekle('nosniff', BILGI, '`X-Content-Type-Options` yok',
      'Tarayıcı içerik türünü tahmin edebiliyor; `nosniff` bunu kapatır.',
      'Sunucuya `X-Content-Type-Options: nosniff` ekleyin.');
  }

  /* ——— 5) HTML ağırlığı ———
     ⚠️ "Yavaş" DENMİYOR: bayt sayısı söyleniyor. Gerçek hız yargısı tarayıcı
        ölçümü ister (LCP), o bu modülün işi değil. */
  const gercekBayt = Number.isFinite(bayt) ? bayt : Buffer.byteLength(ham, 'utf8');
  if (gercekBayt > HTML_BAYT_UYARI) {
    ekle('htmlAgirligi', UYARI, 'HTML beklenenden büyük',
      `Yalnız HTML ${Math.round(gercekBayt / 1024)} KB. Bu boyut genellikle sayfaya gömülü içerik ya da satır içi betik/stil anlamına geliyor.`,
      'Satır içi betik ve stilleri ayrı dosyalara alın; sayfaya gömülü veriyi azaltın.');
  }

  /* ——— 6) Engelleyici betikler ———
     ⚠️ `defer`/`async`/`type=module` taşıyanlar SAYILMIYOR: onlar boyamayı
        engellemiyor. JSON-LD (`type=application/ld+json`) de sayılmıyor,
        o veri değil kod bile değil. */
  const engelleyici = $('head script[src]').toArray().filter((el) => {
    const $el = $(el);
    const tip = clean($el.attr('type')).toLowerCase();
    if (tip.includes('json')) return false;
    if (tip === 'module') return false;
    return $el.attr('defer') === undefined && $el.attr('async') === undefined;
  }).length;
  if (engelleyici > ENGELLEYICI_ESIK) {
    ekle('engelleyiciBetik', UYARI, 'Boyamayı engelleyen betik',
      `\`<head>\` içinde ${engelleyici} betik \`defer\`/\`async\` olmadan yükleniyor; tarayıcı hepsini indirip çalıştırana kadar sayfayı boyamıyor.`,
      'Bu betiklere `defer` ekleyin ya da gövdenin sonuna taşıyın.');
  }

  /* ——— 7) Yönlendirme ———
     ⚠️ Yönlendirme KUSUR DEĞİL (http->https doğru davranış); yalnız bilgi
        olarak raporlanıyor, çünkü canonical uyuşmazlığını teşhis ederken
        gereken şey bu. */
  if (finalUrl && url && finalUrl !== url) {
    ekle('yonlendirme', BILGI, 'İstek yönlendirildi',
      `İstenen adres \`${url}\`, ulaşılan adres \`${finalUrl}\`.`);
  }

  /* ——— 8) İçerik JavaScript'e bağlı mı (SEZGİSEL) ———
     ⚠️⚠️ BU BİR SEZGİ, ÖLÇÜM DEĞİL ve metni de öyle diyor. Kesin cevap
        sayfayı render etmeyi gerektiriyor; genel denetim uçtan uca render
        çalıştırmıyor (maliyet + kimlik doğrulamasız uç). Eşik dar tutuldu:
        gövde metni 400 karakterin ALTINDA ve en az 5 betik varsa. Tek başına
        "az metin" yeterli değil, çünkü meşru olarak kısa sayfalar var. */
  const govdeMetni = clean($('body').text()).replace(/\s+/g, ' ');
  const betikSayisi = $('script').length;
  if (govdeMetni.length < 400 && betikSayisi >= 5) {
    ekle('jsBagimli', UYARI, 'İçerik JavaScript ile geliyor olabilir',
      `Ham HTML'de yalnız ${govdeMetni.length} karakter metin var ama ${betikSayisi} betik yükleniyor. Cevap motorlarının çoğu JavaScript çalıştırmıyor; bu durumda sayfayı boş görürler.`,
      'Önemli metni sunucu tarafında basın (SSR) ya da statik olarak üretin.');
  }

  return {
    applicable: true,
    bulgular,
    olculenler: {
      https: httpsSayfa,
      htmlBayt: gercekBayt,
      engelleyiciBetik: engelleyici,
      govdeMetniKarakter: govdeMetni.length,
      betikSayisi,
      contentEncoding: encoding || null,
      hsts: basliklarVar ? Boolean(hsts) : null,
      finalUrl: finalUrl || null,
      basliklarOkundu: basliklarVar,
    },
    source: basliklarVar ? 'baslik+html' : 'html',
  };
}

export default { analyzeTeknikSaglik, HTML_BAYT_UYARI, ENGELLEYICI_ESIK };
