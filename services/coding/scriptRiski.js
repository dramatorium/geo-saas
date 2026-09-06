/**
 * BETİĞE `defer` EKLEMEK GÜVENLİ Mİ? Deterministik, ağsız, LLM'siz analiz.
 *
 * ⚠️⚠️ BU ANALİZ BİR MODELE SORULMUYOR ve sorulamaz. Bu depoda kural: uyduran
 *    sistemin kendi uydurmasını denetlemesi bir kontrol değildir. Aşağıdaki her
 *    hüküm ya belgedeki bir öznitelikten ya da betiğin metninden MEKANİK olarak
 *    çıkarılıyor. Bir yerde "bilemiyoruz" çıkıyorsa cevap "muhtemelen güvenli"
 *    değil, "ölçülemedi" ve o da GÜVENLİ DEĞİL demek.
 *
 * ⚠️⚠️ ÖLÇÜLEMEYEN DURUM GÜVENLİ DEĞİL. Dış bir betiğin gövdesi elimizde yoksa
 *    ne `document.write` çağırdığını, ne hangi global'i tanımladığını
 *    görebiliriz. O yüzden içeriği verilmemiş her dış betik `ICERIK_OKUNAMADI`
 *    engeliyle döner. Alternatif ("dosya adı zararsız görünüyor, geçir") canlı
 *    sayfayı bozan tam olarak o yoldur.
 *
 * ⚠️⚠️ `document.write` ENGEL, uyarı değil: `defer` verilen bir betikte
 *    `document.write` TAMAMEN yok sayılır (belge zaten kapanmıştır). Yani
 *    değişiklik sayfayı bozmakla kalmaz, betiğin işini SESSİZCE siler.
 *
 * ⚠️ GLOBAL EŞLEŞTİRMESİ BİR SEZGİ, KESİNLİK DEĞİL. Dış betiğin dosya adından
 *    türetilen adlar ("swiper.js" -> `Swiper`) tahmindir; betiğin gövdesi
 *    elimizdeyse tanımladığı global'ler ölçülür ve bulgunun `kesinlik` alanı
 *    bunu açıkça söyler. Çıktıyı okuyan insan hangi bulgunun tahmin olduğunu
 *    görebilmek zorunda.
 *
 * ⚠️ SINIR: statik analiz betiğin ÇALIŞMA ZAMANI davranışını göremez. `eval`,
 *    dinamik `import`, sunucunun kullanıcıya göre farklı sürüm göndermesi,
 *    üçüncü taraf CDN'in dosyayı değiştirmesi bu motorun kör noktası. Son karar
 *    insanın; bu cümle çıktının içine de yazılıyor (`sinir`).
 *
 * ⚠️ KADEME 2 (YURUTME): sonuç `guvenli: true` bile olsa insan onayı zorunlu.
 *    Politika burada tekrar yazılmıyor, `risk.js`ten okunuyor.
 *
 * ⚠️ BU MODÜL "UYGULANABİLİR Mİ" SORUSUNU CEVAPLAMIYOR, "GÜVENLİ Mİ" SORUSUNU
 *    CEVAPLIYOR. Değişikliğin hangi kanaldan yazılabileceği ayrı bir soru ve
 *    cevabı `risk.js -> kanaldaUygulanabilir`da; orada üçüncü bir yanıt daha
 *    var ("bilinmiyor", WordPress gövde anahtarı sunucuya bildirilmediği için).
 *    Buradaki `guvenli: true`yu "yaz gitsin" diye okuyan bir çağıran hatalıdır.
 */

import * as cheerio from 'cheerio';

import { KADEME, TURLER, turPolitikasi } from './risk.js';

/** Bir bulgunun ne kadar sağlam olduğu. */
export const KESINLIK = Object.freeze({
  /** Belgedeki öznitelikten ya da betiğin gövdesinden okundu. */
  OLCULDU: 'OLCULDU',
  /** Dosya adı/desen tahmini. Yanılabilir, çıktıda böyle etiketleniyor. */
  SEZGI: 'SEZGI',
  /** Bakamadık. "Sorun yok" ile aynı şey DEĞİL. */
  OLCULEMEDI: 'OLCULEMEDI',
});

/**
 * Engelin niteliği.
 *
 * ⚠️ `ETKISIZ` de engeldir. Sebebi: kademe 2 değişiklik insan onayı yiyor ve
 *    hiçbir şey değiştirmeyen bir öneriyi onaya göndermek, operatöre "sıralama
 *    sorununu çözdüm" yanılgısı verir. Ölçülen bir kusuru düzeltmeyen
 *    değişikliği "güvenli" diye işaretlemek bu depoda dürüstlük ihlali.
 */
export const ENGEL_SINIFI = Object.freeze({
  RISK: 'RISK',
  ETKISIZ: 'ETKISIZ',
  OLCULEMEDI: 'OLCULEMEDI',
});

/** Engel kodları. */
export const ENGEL = Object.freeze({
  SECICI_GECERSIZ: 'SECICI_GECERSIZ',
  HEDEF_YOK: 'HEDEF_YOK',
  COKLU_HEDEF: 'COKLU_HEDEF',
  CALISTIRILABILIR_DEGIL: 'CALISTIRILABILIR_DEGIL',
  SATIR_ICI_DEFER_ETKISIZ: 'SATIR_ICI_DEFER_ETKISIZ',
  ZATEN_DEFER: 'ZATEN_DEFER',
  MODUL_ZATEN_ERTELENMIS: 'MODUL_ZATEN_ERTELENMIS',
  ASYNC_VAR: 'ASYNC_VAR',
  ICERIK_OKUNAMADI: 'ICERIK_OKUNAMADI',
  /* ⚠️⚠️ Hedefin gövdesi elimizde olsa bile, ondan SONRA çalışan bir betiğin
     gövdesi yoksa "kimse bu global'i kullanmıyor" diyemeyiz. Bu engel o boşluk
     için var; olmasaydı motor, ölçmediği bir bağımlılığa "güvenli" derdi. */
  SONRAKI_BETIK_OKUNAMADI: 'SONRAKI_BETIK_OKUNAMADI',
  DOCUMENT_WRITE: 'DOCUMENT_WRITE',
  ILK_BOYAMA_ONCESI: 'ILK_BOYAMA_ONCESI',
  RIZA_KAPISI_SIRASI: 'RIZA_KAPISI_SIRASI',
  GLOBAL_CAKISMASI: 'GLOBAL_CAKISMASI',
  /* `<template>` ya da `<noscript>` içindeki betik hiç çalışmaz. */
  ETKISIZ_KAPSAYICI: 'ETKISIZ_KAPSAYICI',
});

/** Uyarı kodları (tek başına engel değil ama insanın görmesi gereken şeyler). */
export const UYARI = Object.freeze({
  ASYNC_SIRA_GARANTISI_YOK: 'ASYNC_SIRA_GARANTISI_YOK',
  SIRA_TERSINE_DONUYOR: 'SIRA_TERSINE_DONUYOR',
  ERKEN_KONUM: 'ERKEN_KONUM',
  OLASI_GLOBAL_SEZGISI: 'OLASI_GLOBAL_SEZGISI',
  DOM_HAZIR_SARMALAYICI: 'DOM_HAZIR_SARMALAYICI',
  ICERIK_ESLESMESI_BELIRSIZ: 'ICERIK_ESLESMESI_BELIRSIZ',
  SON_KONUM_KAZANC_DUSUK: 'SON_KONUM_KAZANC_DUSUK',
  TAKMA_ADLI_WRITE: 'TAKMA_ADLI_WRITE',
});

/** Çıktının içine yazılan sınır beyanı. */
export const SINIR_METNI = 'Bu analiz statik: betiğin çalışma zamanı davranışını (eval, dinamik yükleme, sunucunun farklı sürüm göndermesi, CDN dosyasının sonradan değişmesi) göremez. Global eşleştirmesi bir sezgidir, kesinlik değil. Son karar insanın.';

/** Çıktının içine yazılan onay hatırlatması. */
export const ONAY_NOTU = 'Betiğe defer eklemek kademe 2 (yürütmeye dokunan) bir değişikliktir: sonuç ne olursa olsun uygulamadan önce insan onayı zorunlu ve canlı doğrulama "sayfa hâlâ çalışıyor mu" sorusuyla yapılır.';

/* ───────────────────── sözcük listeleri ───────────────────── */

const ANAHTAR_KELIMELER = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'export', 'extends', 'finally', 'for', 'function', 'if', 'import', 'in',
  'instanceof', 'new', 'return', 'super', 'switch', 'this', 'throw', 'try', 'typeof', 'var',
  'void', 'while', 'with', 'yield', 'let', 'static', 'async', 'await', 'of', 'get', 'set',
  'true', 'false', 'null', 'undefined', 'from', 'as',
]);

/* Tarayıcının zaten verdiği adlar. Bunlar bir betiğin tanımladığı global
   olamaz, dolayısıyla çakışma hesabına da girmezler. */
const YERLESIK_ADLAR = new Set([
  'window', 'document', 'globalThis', 'self', 'top', 'parent', 'frames', 'navigator',
  'location', 'history', 'screen', 'console', 'localStorage', 'sessionStorage', 'performance',
  'crypto', 'customElements', 'CSS', 'Intl', 'Math', 'JSON', 'Object', 'Array', 'String',
  'Number', 'Boolean', 'Date', 'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError',
  'Promise', 'Set', 'Map', 'WeakMap', 'WeakSet', 'Symbol', 'Proxy', 'Reflect', 'BigInt',
  'Function', 'eval', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'NaN', 'Infinity',
  'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'escape', 'unescape',
  'atob', 'btoa', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback',
  'queueMicrotask', 'structuredClone', 'fetch', 'XMLHttpRequest', 'FormData', 'URL',
  'URLSearchParams', 'Headers', 'Request', 'Response', 'Blob', 'File', 'FileReader', 'Image',
  'Audio', 'Option', 'Element', 'HTMLElement', 'Node', 'NodeList', 'Text', 'DOMParser',
  'Event', 'CustomEvent', 'MouseEvent', 'KeyboardEvent', 'MutationObserver',
  'IntersectionObserver', 'ResizeObserver', 'AbortController', 'WebSocket', 'Worker',
  'Notification', 'TextEncoder', 'TextDecoder', 'ArrayBuffer', 'Uint8Array', 'alert',
  'confirm', 'prompt', 'matchMedia', 'getComputedStyle', 'scrollTo', 'scrollBy', 'open',
  'close', 'print', 'focus', 'blur', 'postMessage', 'addEventListener', 'removeEventListener',
  'dispatchEvent', 'arguments', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'isSecureContext',
]);

/**
 * `type` değerinin JavaScript olarak ÇALIŞTIRILDIĞI değerler.
 *
 * ⚠️ Liste beyaz: `application/ld+json`, `text/template`, `text/x-handlebars`
 *    gibi tipler tarayıcıda çalışmaz; onlara `defer` eklemek hiçbir şey yapmaz.
 */
export const CALISTIRILABILIR_TIPLER = new Set([
  '', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript',
  'application/ecmascript', 'text/jsx', 'text/babel', 'module/javascript',
]);

/**
 * Dosya adından global tahmini (SEZGI).
 *
 * ⚠️ Desen TAM ADRESE uygulanıyor çünkü bunlar satıcı imzaları
 *    (googletagmanager.com, connect.facebook.net); yol içinde geçmeleri
 *    tesadüf değil.
 */
const BILINEN_GLOBALLER = Object.freeze([
  [/jquery/i, ['jQuery', '$']],
  [/googletagmanager\.com\/gtag\/js/i, ['gtag', 'dataLayer']],
  [/googletagmanager\.com\/gtm\.js/i, ['dataLayer', 'google_tag_manager']],
  [/google-analytics\.com\/analytics\.js/i, ['ga']],
  [/connect\.facebook\.net/i, ['fbq', '_fbq']],
  [/fbevents/i, ['fbq', '_fbq']],
  [/bootstrap/i, ['bootstrap']],
  [/swiper/i, ['Swiper']],
  [/gsap|tweenmax/i, ['gsap', 'TweenMax', 'TweenLite', 'ScrollTrigger']],
  [/lodash|underscore/i, ['_']],
  [/moment/i, ['moment']],
  /* ⚠️ HTTP istemcisi kütüphanesinin satırı BİLEREK YOK. Adı, bu klasörü
     tarayan nöbetçinin (test/kod-ajani.test.js) yasak dizge listesinde ve
     sözlükte geçmesi dosyayı reddettiriyordu. Kayıp yok: o kütüphanenin
     dosya adı zaten global adıyla aynı, dolayısıyla aşağıdaki dosya adı
     türetmesi aynı adayı üretiyor. */
  [/alpine/i, ['Alpine']],
  [/react-dom/i, ['ReactDOM']],
  [/(^|[/.-])react([.-]|$)/i, ['React']],
  [/(^|[/.-])vue([.-]|$)/i, ['Vue']],
  [/(^|[/.-])three([.-]|$)/i, ['THREE']],
  [/chart(\.min)?\.js/i, ['Chart']],
  [/leaflet/i, ['L']],
  [/popper/i, ['Popper']],
  [/(^|[/.-])d3([.-]|$)/i, ['d3']],
  [/hotjar|static\.hj/i, ['hj']],
  [/clarity\.ms/i, ['clarity']],
  [/matomo|piwik/i, ['_paq', 'Matomo']],
  [/mc\.yandex|metrika/i, ['ym', 'Ya']],
  [/slick/i, ['slick']],
  [/owl\.carousel/i, ['owlCarousel']],
]);

/**
 * İlk boyamadan ÖNCE çalışmak zorunda olan betikler (DOSYA ADINA uygulanır).
 *
 * ⚠️⚠️ DESEN TAM ADRESE UYGULANMIYOR, DOSYA ADINA. Sebep ölçüldü: WordPress
 *    sitelerinin neredeyse her betiği `wp-content/themes/...` altında oturuyor
 *    ve `/theme/` deseni tam adrese uygulanınca sayfadaki HER betik "tema
 *    başlatıcı" sanılıyordu. Yanlış pozitif burada ucuz görünür ama motoru
 *    işe yaramaz hâle getirir: her şey engellenirse kimse çıktıya bakmaz.
 */
const ILK_BOYAMA_DOSYA_DESENLERI = Object.freeze([
  /theme/i, /tema/i, /dark[-_.]?mode/i, /color[-_.]?mode/i, /color[-_.]?scheme/i,
  /anti[-_.]?flicker/i, /no[-_.]?fouc/i, /fouc/i, /no[-_.]?flash/i, /flash[-_.]?prevent/i,
  /cerez/i, /cookie/i, /consent/i, /riza/i, /kvkk/i, /gdpr/i, /(^|[-_.])cmp([-_.]|$)/i,
]);

/** Satıcı rıza/anti-flicker çözümleri (TAM ADRESE uygulanır, satıcı imzası). */
const ILK_BOYAMA_KAYNAK_DESENLERI = Object.freeze([
  /onetrust/i, /otsdkstub/i, /cookiebot/i, /cookieyes/i, /klaro/i, /usercentrics/i,
  /iubenda/i, /osano/i, /termly/i, /borlabs/i, /quantcast|choice\.js/i,
  /googleoptimize\.com|optimize\.js/i, /cookieconsent/i, /didomi/i, /sourcepoint/i,
]);

/**
 * İçerikten ilk-boyama tespiti (yorumları atılmış ama DİZGELERİ duran gövdede).
 *
 * ⚠️ Dizgeler duruyor çünkü rıza sinyali `gtag('consent','default',...)` gibi
 *    DİZGE argümanlarıyla tanınıyor; iskelet (dizgeleri de silen) sürümde bu
 *    çağrı `gtag( )` hâline gelip görünmez oluyordu. Yorumların atılması ise
 *    şart: bu depodaki cerez.js'in başında rıza kipini TARTIŞAN uzun bir yorum
 *    var, ham metne bakan bir denetim onu çağrı sanardı.
 */
const ILK_BOYAMA_ICERIK_DESENLERI = Object.freeze([
  [/document\s*\.\s*documentElement\s*\.\s*(classList|dataset|style|className|setAttribute)/, 'documentElement üzerine boyamadan önce yazıyor'],
  [/prefers-color-scheme/, 'işletim sistemi renk şemasını okuyor (tema başlatıcı)'],
  [/localStorage\s*\.\s*getItem\s*\(\s*['"][^'"]*(theme|tema|dark|mode|renk)/i, 'kayıtlı tema tercihini okuyor'],
  [/style\s*\.\s*visibility\s*=\s*['"]hidden/, 'gövdeyi gizleyip gösteriyor (anti-flicker)'],
  [/\bgtag\s*\(\s*['"]consent['"]/, "gtag('consent') sinyali gönderiyor (rıza kapısı)"],
  [/\bfbq\s*\(\s*['"]consent['"]/, "fbq('consent') sinyali gönderiyor (rıza kapısı)"],
  [/['"]consent['"]\s*,\s*['"](default|update)['"]/, 'rıza varsayılanlarını kuruyor'],
  [/__tcfapi|__cmp\b/, 'IAB TCF rıza çerçevesi kuruyor'],
]);

/** Rıza kapısının ÖNÜNDE çalışmaması gereken etiket/ölçüm betikleri. */
const ETIKET_KAYNAK_DESENLERI = Object.freeze([
  /googletagmanager\.com/i, /google-analytics\.com/i, /connect\.facebook\.net/i,
  /fbevents/i, /doubleclick\.net/i, /static\.hj|hotjar/i, /clarity\.ms/i,
  /matomo|piwik/i, /mc\.yandex/i, /snap\.licdn\.com/i, /analytics/i, /pixel/i,
]);

/** Satır içi bloklarda etiket/ölçüm işareti. */
const ETIKET_ICERIK_DESENLERI = Object.freeze([
  /\bgtag\s*\(/, /\bdataLayer\s*\.\s*push/, /\bfbq\s*\(/, /\b_paq\s*\.\s*push/,
  /\bym\s*\(/, /\bhj\s*\(/, /\bclarity\s*\(/,
]);

/** DOM hazır sarmalayıcıları (defer betikleri bunlardan ÖNCE çalışır). */
const DOM_HAZIR_DESENLERI = Object.freeze([
  /DOMContentLoaded/, /\bwindow\s*\.\s*onload\s*=/, /\$\s*\(\s*document\s*\)\s*\.\s*ready/,
  /\bjQuery\s*\(\s*function/, /\$\s*\(\s*function\s*\(/, /readyState/,
]);

const GECERLI_AD = /^[A-Za-z_$][\w$]*$/;

/* ───────────────────── kaynak kodu tarayıcısı ───────────────────── */

/* Regex değişmezi mi bölme mi ayrımı için: bu karakterlerden SONRA gelen `/`
   bir regex başlatabilir. Tam bir ayrıştırıcı değil; yanılırsa sonuç yalnız
   birkaç tanımlayıcının kaçması olur ve bulgular zaten SEZGI etiketli. */
const REGEX_ONCESI_KARAKTER = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^', '<', '>']);
const REGEX_ONCESI_KELIME = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'case', 'delete', 'void', 'do', 'else', 'yield', 'await', 'new', 'throw']);

/**
 * Kaynağı "iskelete" indirger: yorumlar (ve istenirse dizgeler) boşlukla
 * değiştirilir, uzunluk ve satır sonları KORUNUR.
 *
 * ⚠️ Uzunluk korunuyor çünkü aynı gövde üzerinde ikinci kez desen aramak
 *    gerekiyor ve kaymayan konumlar hata ayıklamayı mümkün kılıyor.
 *
 * ⚠️ Şablon dizgisinin metni siliniyor ama `${...}` içindeki İFADE korunuyor:
 *    gerçek global kullanımı orada olur (`${gtag ? 1 : 0}`). Silseydik
 *    kullanımı kaçırır, yani "çakışma yok" derdik. Yanlış negatif bu motorda
 *    en pahalı hata.
 *
 * @param {string} ham
 * @param {{dizgeleriKoru?:boolean}} [secenekler]
 */
export function iskeletCikar(ham, { dizgeleriKoru = false } = {}) {
  const s = String(ham ?? '');
  const cikti = s.split('');
  const bosla = (a, b) => {
    for (let k = a; k < b && k < s.length; k += 1) cikti[k] = s[k] === '\n' ? '\n' : ' ';
  };

  let i = 0;
  let mod = 'KOD';
  const modYigini = [];
  const ifadeDerinlikleri = [];
  let derinlik = 0;
  let sonAnlamli = '';
  let sonKelime = '';

  while (i < s.length) {
    const c = s[i];

    if (mod === 'SABLON') {
      if (c === '\\') {
        if (!dizgeleriKoru) bosla(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '`') {
        if (!dizgeleriKoru) cikti[i] = ' ';
        mod = modYigini.pop() || 'KOD';
        sonAnlamli = ')';
        i += 1;
        continue;
      }
      if (c === '$' && s[i + 1] === '{') {
        /* `$` boşlanıyor ama `{` DURUYOR: iskelette süslü parantezler dengede
           kalmalı, yoksa üst düzey bildirim tespiti (derinlik sayacı) kayar. */
        cikti[i] = ' ';
        cikti[i + 1] = '{';
        ifadeDerinlikleri.push(derinlik);
        derinlik += 1;
        modYigini.push('SABLON');
        mod = 'KOD';
        i += 2;
        continue;
      }
      if (!dizgeleriKoru) cikti[i] = c === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (c === '/' && s[i + 1] === '/') {
      let j = i;
      while (j < s.length && s[j] !== '\n') j += 1;
      bosla(i, j);
      i = j;
      continue;
    }

    if (c === '/' && s[i + 1] === '*') {
      const kapanis = s.indexOf('*/', i + 2);
      const j = kapanis === -1 ? s.length : kapanis + 2;
      bosla(i, j);
      i = j;
      continue;
    }

    if (c === '"' || c === "'") {
      let j = i + 1;
      let kapandi = false;
      while (j < s.length) {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === '\n') break;
        if (s[j] === c) { kapandi = true; j += 1; break; }
        j += 1;
      }
      if (!kapandi) {
        /* ⚠️ Kapanmamış tırnak: bunu dizge saymak, dosyanın kalanını silmek
           demek olurdu (ve o kalanda gerçek `document.write` olabilir). Tek
           karakter atlayıp devam etmek, en fazla birkaç yanlış tanımlayıcı
           üretir; sessizce yarım okumaktan iyidir. */
        sonAnlamli = c;
        i += 1;
        continue;
      }
      if (!dizgeleriKoru) bosla(i, j);
      sonAnlamli = ')';
      i = j;
      continue;
    }

    if (c === '`') {
      if (!dizgeleriKoru) cikti[i] = ' ';
      modYigini.push('KOD');
      mod = 'SABLON';
      i += 1;
      continue;
    }

    if (c === '/' && regexBaslayabilir(sonAnlamli, sonKelime)) {
      let j = i + 1;
      let sinifIci = false;
      let kapandi = false;
      while (j < s.length) {
        const d = s[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '\n') break;
        if (sinifIci) { if (d === ']') sinifIci = false; j += 1; continue; }
        if (d === '[') { sinifIci = true; j += 1; continue; }
        if (d === '/') { kapandi = true; j += 1; break; }
        j += 1;
      }
      if (!kapandi) {
        sonAnlamli = '/';
        i += 1;
        continue;
      }
      while (j < s.length && /[a-z]/i.test(s[j])) j += 1;
      bosla(i, j);
      sonAnlamli = ')';
      i = j;
      continue;
    }

    if (c === '{') { derinlik += 1; sonAnlamli = c; sonKelime = ''; i += 1; continue; }
    if (c === '}') {
      const ust = ifadeDerinlikleri[ifadeDerinlikleri.length - 1];
      if (ifadeDerinlikleri.length && derinlik - 1 === ust) {
        ifadeDerinlikleri.pop();
        derinlik -= 1;
        mod = modYigini.pop() || 'KOD';
        i += 1;
        continue;
      }
      derinlik = Math.max(0, derinlik - 1);
      sonAnlamli = c;
      sonKelime = '';
      i += 1;
      continue;
    }

    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < s.length && /[\w$]/.test(s[j])) j += 1;
      sonKelime = s.slice(i, j);
      sonAnlamli = 'a';
      i = j;
      continue;
    }

    if (!/\s/.test(c)) { sonAnlamli = c; sonKelime = ''; }
    i += 1;
  }

  return cikti.join('');
}

function regexBaslayabilir(sonAnlamli, sonKelime) {
  if (sonAnlamli === '') return true;
  if (sonAnlamli === 'a') return REGEX_ONCESI_KELIME.has(sonKelime);
  return REGEX_ONCESI_KARAKTER.has(sonAnlamli);
}

function ilkAnlamliKarakter(kod, baslangic) {
  for (let k = baslangic; k < kod.length; k += 1) {
    if (!/\s/.test(kod[k])) return kod[k];
  }
  return '';
}

/**
 * `window.X` / `globalThis['X']` biçimlerini HAM kaynaktan toplar.
 *
 * ⚠️ İskelette değil, yorumsuz gövdede aranıyor: köşeli parantez biçimi
 *    (`window['gtag']`) dizgeye ihtiyaç duyuyor ve iskelet dizgeleri siliyor.
 *
 * ⚠️ Nokta biçimi tanımlayıcı tarayıcısından KAÇAR (`.` sonrası ad özellik
 *    sayılıp eleniyor). Bu fonksiyon o boşluğu kapatıyor; olmasaydı
 *    `window.gtag(...)` yazan satır içi blok "hiçbir global kullanmıyor"
 *    görünürdü.
 */
export function pencereErisimleri(yorumsuzKod) {
  const kod = String(yorumsuzKod || '');
  const kullanilan = new Set();
  const yazilan = new Set();

  const nokta = /\b(?:window|globalThis|self)\s*\.\s*([A-Za-z_$][\w$]*)\s*(=(?!=)|\+=)?/g;
  const koseli = /\b(?:window|globalThis|self)\s*\[\s*['"]([A-Za-z_$][\w$]*)['"]\s*\]\s*(=(?!=)|\+=)?/g;
  /* ⚠️ `matchAll` kullanılıyor, elle döngü değil: `services/coding/` altındaki
     her dosya bir nöbetçiyle taranıyor (test/kod-ajani.test.js) ve o nöbetçi
     `exec(` dizgisini "kod ajanı dışarı yazma yolu açmış" diye reddediyor.
     Nöbetçi düzenli ifadenin `exec`i ile çocuk süreç çalıştırmayı ayırt
     etmiyor; kaba ama doğru yönde bir kural olduğu için ona uyuluyor. */
  for (const desen of [nokta, koseli]) {
    for (const m of kod.matchAll(desen)) {
      const ad = m[1];
      if (!YERLESIK_ADLAR.has(ad)) {
        kullanilan.add(ad);
        if (m[2]) yazilan.add(ad);
      }
    }
  }
  return { kullanilan: [...kullanilan].sort(), yazilan: [...yazilan].sort() };
}

/**
 * Bir betik gövdesinden tanımlayıcıları çıkarır.
 *
 * @returns {{kullanilan:string[], tanimlanan:string[], ustDuzeyTanimlanan:string[],
 *            pencereyeYazilan:string[]}}
 */
export function tanimlayicilariCikar(hamKod) {
  const kod = iskeletCikar(hamKod);
  const yorumsuz = iskeletCikar(hamKod, { dizgeleriKoru: true });
  const kullanilan = new Set();
  const tanimlanan = new Set();
  const ustDuzey = new Set();

  let derinlik = 0;
  let onceki = '';
  let bekleyen = null;
  let bekleyenDerinlik = 0;
  let i = 0;

  while (i < kod.length) {
    const c = kod[i];
    if (/\s/.test(c)) { i += 1; continue; }

    if (c === '{') { derinlik += 1; onceki = c; bekleyen = null; i += 1; continue; }
    if (c === '}') { derinlik = Math.max(0, derinlik - 1); onceki = c; bekleyen = null; i += 1; continue; }

    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < kod.length && /[\w$]/.test(kod[j])) j += 1;
      const ad = kod.slice(i, j);

      if (bekleyen) {
        /* ⚠️ Yalnız İLK ad alınıyor: `var a = 1, b = 2` ikinciyi kaçırır ve
           `function (e)` gibi adsız ifadelerde parametreyi bildirim sanar.
           İkisi de yalnız DAHA AZ "tanımlanan" üretir, yani çakışma taraması
           daha çok şey yakalar. Ters yönde hata yapmamak bilinçli. */
        tanimlanan.add(ad);
        if (bekleyenDerinlik === 0) ustDuzey.add(ad);
        bekleyen = null;
        onceki = 'a';
        i = j;
        continue;
      }

      if (ad === 'var' || ad === 'let' || ad === 'const' || ad === 'function' || ad === 'class') {
        bekleyen = ad;
        bekleyenDerinlik = derinlik;
        onceki = 'a';
        i = j;
        continue;
      }

      const ozellikErisimi = onceki === '.';
      const sonraki = ilkAnlamliKarakter(kod, j);
      const nesneAnahtari = sonraki === ':' && (onceki === '{' || onceki === ',');
      if (!ozellikErisimi && !nesneAnahtari && !ANAHTAR_KELIMELER.has(ad) && !YERLESIK_ADLAR.has(ad)) {
        kullanilan.add(ad);
      }
      onceki = 'a';
      i = j;
      continue;
    }

    onceki = c;
    i += 1;
  }

  const pencere = pencereErisimleri(yorumsuz);
  const dis = new Set([...kullanilan].filter((ad) => !tanimlanan.has(ad)));
  /* Pencere üzerinden erişim yerel bildirimden BAĞIMSIZ: `var gtag = window.gtag`
     yazan blok gtag'i hâlâ dışarıdan bekliyor. */
  for (const ad of pencere.kullanilan) dis.add(ad);

  return {
    kullanilan: [...dis].sort(),
    tanimlanan: [...tanimlanan].sort(),
    ustDuzeyTanimlanan: [...ustDuzey].sort(),
    pencereyeYazilan: pencere.yazilan,
  };
}

/* ───────────────────── adres yardımcıları ───────────────────── */

export function dosyaAdiCoz(kaynak) {
  if (!kaynak) return null;
  const temiz = String(kaynak).split(/[?#]/)[0];
  const parcalar = temiz.split('/').filter(Boolean);
  return parcalar.length ? parcalar[parcalar.length - 1] : null;
}

function tabanAd(dosyaAdi) {
  if (!dosyaAdi) return null;
  return String(dosyaAdi)
    .replace(/\.(m|c)?js$/i, '')
    .replace(/\.(min|bundle|esm|umd|prod|dev|slim|pack)$/i, '')
    .replace(/[-.]v?\d+(\.\d+)*$/i, '')
    .replace(/[-.][0-9a-f]{6,}$/i, '')
    .trim();
}

function basHarfBuyuk(kelime) {
  return kelime ? kelime[0].toUpperCase() + kelime.slice(1) : kelime;
}

/**
 * Dosya adından olası global adları türetir.
 *
 * ⚠️⚠️ BU BİR SEZGİ, KESİNLİK DEĞİL. "swiper.min.js" dosyası `Swiper`
 *    tanımlamak ZORUNDA değil; hiçbir şey de tanımlamayabilir. Çıktıda bu
 *    bulgular `kesinlik: SEZGI` ile işaretleniyor ve gövdesi elimizdeyse
 *    ölçülen tanımlar bunun önüne geçiyor.
 */
export function olasiGlobalAdlari(kaynak) {
  const adlar = new Set();
  const tam = String(kaynak || '');
  if (!tam) return [];

  for (const [desen, isimler] of BILINEN_GLOBALLER) {
    if (desen.test(tam)) isimler.forEach((a) => adlar.add(a));
  }

  const taban = tabanAd(dosyaAdiCoz(tam));
  if (taban) {
    const parcalar = taban.split(/[-_.]+/).filter(Boolean);
    if (parcalar.length) {
      const camel = parcalar[0] + parcalar.slice(1).map(basHarfBuyuk).join('');
      const pascal = parcalar.map(basHarfBuyuk).join('');
      for (const aday of [taban, camel, pascal, taban.toLowerCase()]) {
        if (GECERLI_AD.test(aday) && !YERLESIK_ADLAR.has(aday)) adlar.add(aday);
      }
    }
  }
  return [...adlar].sort();
}

/**
 * Çağıranın verdiği gövdelerden bu adrese ait olanı bulur.
 *
 * ⚠️⚠️ BİRDEN ÇOK ANAHTAR EŞLEŞİRSE İÇERİK YOK SAYILIYOR. İki farklı satıcının
 *    `main.js`i aynı sayfada olabiliyor; yanlış gövdeyi okuyup "güvenli" demek,
 *    hiç okumamaktan daha tehlikeli. Belirsizlik sessizce çözülmüyor, çıktıya
 *    `ICERIK_ESLESMESI_BELIRSIZ` uyarısı olarak yazılıyor.
 */
function icerikBul(kaynak, icerikler) {
  if (!kaynak || !icerikler || typeof icerikler !== 'object') return { icerik: null, belirsiz: false };
  if (Object.prototype.hasOwnProperty.call(icerikler, kaynak) && typeof icerikler[kaynak] === 'string') {
    return { icerik: icerikler[kaynak], belirsiz: false };
  }
  const dosya = dosyaAdiCoz(kaynak);
  const eslesen = [];
  for (const [anahtar, deger] of Object.entries(icerikler)) {
    if (typeof deger !== 'string' || !anahtar) continue;
    const anahtarDosya = dosyaAdiCoz(anahtar);
    const uyuyor = kaynak === anahtar
      || (anahtar.length > 3 && kaynak.endsWith(anahtar))
      || (!!dosya && !!anahtarDosya && dosya === anahtarDosya);
    if (uyuyor) eslesen.push(deger);
  }
  if (eslesen.length === 1) return { icerik: eslesen[0], belirsiz: false };
  if (eslesen.length > 1) return { icerik: null, belirsiz: true };
  return { icerik: null, belirsiz: false };
}

/* ───────────────────── betik çözümleme ───────────────────── */

function bolgeBul(el) {
  for (let p = el.parent; p; p = p.parent) {
    const ad = (p.tagName || '').toLowerCase();
    if (ad === 'head') return 'head';
    if (ad === 'body') return 'body';
  }
  return 'bilinmiyor';
}

/**
 * `document.write` var mı: `true` · `false` · `null` (ölçemedik).
 *
 * ⚠️⚠️ ÜÇÜNCÜ YANIT 09-06'DA EKLENDİ (denetim bulgusu). `iskeletCikar` elle
 *    yazılmış bir tarayıcı, ayrıştırıcı değil; postfix `++`/`--` sonrası gelen
 *    bölmeyi regex başlangıcı sanıp satırın kalanını boşlayabiliyor.
 *    Küçültülmüş kod tek satır olduğu için yutulan bölge dosyanın büyük kısmı
 *    olabiliyor ve ölçüm şu hâle geliyordu:
 *      `var i=0,n=4,r=i++/n,q=document.write("...")` -> documentWrite: false
 *    Yani `KESINLIK.OLCULDU` ağırlığındaki `DOCUMENT_WRITE` engeli düşüyor ve
 *    sonuç "ölçemedik" değil "ölçtük, temiz" diye raporlanıyordu; dosyanın
 *    kendi doktrini ("yanılırsa yalnız birkaç tanımlayıcı kaçar") bu vakada
 *    yanlıştı.
 *
 * ⚠️ ÇÖZÜM: ham gövdede de aranıyor. İkisi AYRIŞIRSA (iskelet yok diyor, ham
 *    var diyor) cevap `null`: iskelet o bölgeyi yutmuş olabilir de, gerçekten
 *    bir dizgenin içinde olabilir de. Bilmemek "yok" değil.
 *
 * ⚠️ Gerçek dünyada sıklığı ÖLÇÜLDÜ ve düşük: 2500 gerçek JS dosyasında
 *    (minified dahil) acorn ile karşılaştırıldığında 0 desenkron bulundu.
 *    Yine de kırılma biçimi "temiz" tarafında olduğu için kapatıldı.
 */
function documentWriteVar(iskelet, yorumsuz, ham = null) {
  /* Nokta biçimi İSKELETTE aranıyor: `"<script>document.write(x)<\/script>"`
     gibi bir DİZGE gerçek bir çağrı değildir ve ham metne bakan bir denetim
     onu engel sanardı. Köşeli biçim ise dizgeye muhtaç, o yüzden yorumsuz
     gövdede aranıyor. */
  const desen = /\bdocument\s*\.\s*(write|writeln)\s*\(/;
  const koseli = /\bdocument\s*\[\s*['"](write|writeln)['"]\s*\]/;
  if (desen.test(iskelet)) return true;
  if (koseli.test(yorumsuz)) return true;
  /* İskelet temiz ama HAM gövdede geçiyor: iskelet bir bölgeyi yutmuş
     olabilir. "Yok" diyemeyiz. */
  if (ham && desen.test(String(ham))) return null;
  return false;
}

/**
 * Alıcısı çözülemeyen `.write(` çağrısı.
 *
 * ⚠️ KÖR NOKTA, BİLEREK UYARI SEVİYESİNDE. Küçültülmüş kod `var d=document`
 *    yazıp sonra `d.write(...)` çağırabiliyor; statik tarayıcı takma adı
 *    izlemiyor. Bunu ENGEL yapmak her `stream.write`/`res.write` geçen dosyayı
 *    kilitlerdi (ölçüldü: `.write(` kalıbı kütüphanelerde sık). Bu yüzden
 *    sonuç "belki", ve bu depoda "belki" GÜVENLİ demek değil, İNSANA SÖYLE
 *    demek.
 */
function takmaAdliWriteVar(iskelet) {
  if (!iskelet) return false;
  if (/\bdocument\s*\.\s*(write|writeln)\s*\(/.test(iskelet)) return false;
  return /\.\s*(write|writeln)\s*\(/.test(iskelet);
}

/**
 * Betiği HİÇ çalıştırmayan kapsayıcılar.
 *
 * ⚠️ `<template>` içeriği inert: çalışmaz, `defer` eklemek hiçbir şey yapmaz.
 *    Bu betikler "sonraki betikler" hesabından da düşülüyor, yoksa hiç
 *    çalışmayan bir bloğun sırası bozuluyor diye gerçek bir öneri boşuna
 *    engellenirdi.
 *
 * ⚠️ `<noscript>` DALI SAVUNMA AMAÇLI, bugün ölü: ölçüldü (2026-09-06), cheerio
 *    parse5'i "scripting açık" kipte çalıştırdığı için `<noscript>` içeriği
 *    METİN olarak ayrıştırılıyor ve orada hiç `script` ÖĞESİ oluşmuyor, yani
 *    bu fonksiyon o durumu hiç görmüyor. Dal yine de duruyor: ayrıştırıcı
 *    kipi değişirse (ya da başka bir çağıran DOM'u kendi kurarsa) o betikler
 *    birden görünür olur ve "çalışıyor" sanılmamalı.
 */
function etkisizKapsayiciBul(el) {
  for (let p = el.parent; p; p = p.parent) {
    const ad = (p.tagName || '').toLowerCase();
    if (ad === 'template' || ad === 'noscript') return ad;
  }
  return null;
}

function ilkBoyamaIsaretleri({ kaynak, dosyaAdi, yorumsuz }) {
  const isaretler = [];
  const tam = String(kaynak || '');
  const ad = String(dosyaAdi || '');
  for (const desen of ILK_BOYAMA_DOSYA_DESENLERI) {
    if (ad && desen.test(ad)) {
      isaretler.push({ kaynak: 'dosya-adi', desen: String(desen), kesinlik: KESINLIK.SEZGI, aciklama: `Dosya adı erken çalışması gereken bir betiği andırıyor: ${ad}` });
      break;
    }
  }
  for (const desen of ILK_BOYAMA_KAYNAK_DESENLERI) {
    if (tam && desen.test(tam)) {
      isaretler.push({ kaynak: 'satici', desen: String(desen), kesinlik: KESINLIK.SEZGI, aciklama: 'Adres bilinen bir rıza/anti-flicker satıcısına ait.' });
      break;
    }
  }
  if (yorumsuz) {
    for (const [desen, aciklama] of ILK_BOYAMA_ICERIK_DESENLERI) {
      if (desen.test(yorumsuz)) {
        isaretler.push({ kaynak: 'icerik', desen: String(desen), kesinlik: KESINLIK.OLCULDU, aciklama });
      }
    }
  }
  return isaretler;
}

function etiketBetigiMi({ kaynak, yorumsuz }) {
  const tam = String(kaynak || '');
  if (tam && ETIKET_KAYNAK_DESENLERI.some((d) => d.test(tam))) return true;
  if (yorumsuz && ETIKET_ICERIK_DESENLERI.some((d) => d.test(yorumsuz))) return true;
  return false;
}

function domHazirSarmalayici(yorumsuz) {
  return !!yorumsuz && DOM_HAZIR_DESENLERI.some((d) => d.test(yorumsuz));
}

/**
 * Belgedeki betikleri çözümler.
 *
 * @param {string} html
 * @param {{icerikler?:Record<string,string>}} [secenekler] Dış betiklerin
 *   gövdeleri. VERİLMEZSE o betik "ölçülemedi" sayılır, "temiz" değil.
 * @returns {Array<object>} belge sırasında betikler
 */
export function scriptleriCozumle(html, secenekler = {}) {
  return cozumleIcSel(html, secenekler).scriptler;
}

function cozumleIcSel(html, { icerikler = {} } = {}) {
  const $ = cheerio.load(String(html || ''));
  const ogeler = $('script').toArray();

  const scriptler = ogeler.map((el, sira) => {
    const attribs = el.attribs || {};
    const varMi = (ad) => Object.prototype.hasOwnProperty.call(attribs, ad);
    const kaynakHam = typeof attribs.src === 'string' ? attribs.src.trim() : '';
    const kaynak = kaynakHam || null;
    const satirIci = !kaynak;
    const type = typeof attribs.type === 'string' ? attribs.type.trim() : null;
    const tipKucuk = (type || '').toLowerCase();
    const modul = tipKucuk === 'module';
    const calistirilabilir = CALISTIRILABILIR_TIPLER.has(tipKucuk);
    const asyncVar = varMi('async');
    const deferVar = varMi('defer');

    let icerik = null;
    let icerikBelirsiz = false;
    if (satirIci) {
      icerik = $(el).html() || '';
    } else {
      const bulunan = icerikBul(kaynak, icerikler);
      icerik = bulunan.icerik;
      icerikBelirsiz = bulunan.belirsiz;
    }

    const icerikVar = typeof icerik === 'string';
    const iskelet = icerikVar ? iskeletCikar(icerik) : null;
    const yorumsuz = icerikVar ? iskeletCikar(icerik, { dizgeleriKoru: true }) : null;
    const tanimlayicilar = icerikVar && calistirilabilir
      ? tanimlayicilariCikar(icerik)
      : { kullanilan: [], tanimlanan: [], ustDuzeyTanimlanan: [], pencereyeYazilan: [] };

    const dosyaAdi = dosyaAdiCoz(kaynak);
    const tanimlananGloballer = [...new Set([
      ...tanimlayicilar.ustDuzeyTanimlanan,
      ...tanimlayicilar.pencereyeYazilan,
    ])].sort();
    const etkisizKapsayici = etkisizKapsayiciBul(el);

    return {
      sira,
      kaynak,
      dosyaAdi,
      satirIci,
      async: asyncVar,
      defer: deferVar,
      type,
      modul,
      calistirilabilir,
      etkisizKapsayici,
      /* Tarayıcı bu betiği gerçekten çalıştırıyor mu. Sıra hesabı buna bakıyor,
         `calistirilabilir` alanına değil. */
      calisir: calistirilabilir && !etkisizKapsayici,
      /* `defer` verilmiş klasik betik ve `async`siz modül zaten ertelenmiştir. */
      ertelenmisSayilir: deferVar || (modul && !asyncVar),
      bolge: bolgeBul(el),
      icerikVar,
      icerikBelirsiz,
      icerikUzunluk: icerikVar ? icerik.length : null,
      /* Satır içi gövde döndürülüyor, dış betiğin 70 KB'lık gövdesi değil:
         çıktı günlüğe/panele gidiyor ve orada okunabilir kalmalı. */
      icerik: satirIci ? icerik : null,
      /* ⚠️⚠️ `null` = BAKILAMADI, `false` = BAKILDI VE YOK. İkisini aynı
         saymak, ölçülemeyeni temiz göstermek olurdu. */
      documentWrite: icerikVar ? documentWriteVar(iskelet, yorumsuz, icerik) : null,
      takmaAdliWrite: icerikVar ? takmaAdliWriteVar(iskelet) : null,
      olasiGloballer: olasiGlobalAdlari(kaynak),
      tanimlananGloballer,
      kullanilanTanimlayicilar: tanimlayicilar.kullanilan,
      ilkBoyamaIsaretleri: ilkBoyamaIsaretleri({ kaynak, dosyaAdi, yorumsuz }),
      etiketBetigi: etiketBetigiMi({ kaynak, yorumsuz }),
      domHazirSarmalayici: domHazirSarmalayici(yorumsuz),
    };
  });

  return { $, ogeler, scriptler };
}

/* ───────────────────── hedef çözümü ───────────────────── */

function hedefiCoz($, ogeler, scriptler, secici) {
  if (typeof secici === 'number' && Number.isInteger(secici)) {
    const s = scriptler[secici];
    return s ? { hedefler: [s] } : { hedefler: [], hata: ENGEL.HEDEF_YOK };
  }
  const metin = String(secici || '').trim();
  if (!metin) return { hedefler: [], hata: ENGEL.HEDEF_YOK };

  let cssEslesme = [];
  let cssGecerli = true;
  try {
    cssEslesme = $(metin).toArray()
      .filter((el) => (el.tagName || '').toLowerCase() === 'script')
      .map((el) => ogeler.indexOf(el))
      .filter((ix) => ix >= 0)
      .map((ix) => scriptler[ix]);
  } catch {
    /* Geçersiz CSS seçicisi bir istisna fırlatıyor (ölçüldü: cheerio
       "Expected name" atıyor). Çağıran adres de vermiş olabilir, o yüzden
       hemen pes etmiyoruz; aşağıdaki adres eşlemesi deneniyor. */
    cssGecerli = false;
  }
  if (cssEslesme.length) return { hedefler: cssEslesme };

  const adresEslesme = scriptler.filter((s) => s.kaynak && (
    s.kaynak === metin || s.dosyaAdi === metin || s.kaynak.endsWith(metin)
  ));
  if (adresEslesme.length) return { hedefler: adresEslesme };
  return { hedefler: [], hata: cssGecerli ? ENGEL.HEDEF_YOK : ENGEL.SECICI_GECERSIZ };
}

/* ───────────────────── asıl karar ───────────────────── */

function sonucKur({ guvenli, engeller, uyarilar, hedef, politika, toplamScript }) {
  const ozet = guvenli
    ? 'Ölçülen engel yok: bu betiğe defer eklemek belgedeki sinyallere göre güvenli görünüyor.'
    : `${engeller.length} engel bulundu (${engeller.map((e) => e.kod).join(', ')}).`;
  const uyariOzeti = uyarilar.length
    ? ` ${uyarilar.length} uyarı var (${uyarilar.map((u) => u.kod).join(', ')}).`
    : '';

  return {
    guvenli,
    engeller,
    uyarilar,
    gerekce: `${ozet}${uyariOzeti} ${SINIR_METNI} ${ONAY_NOTU}`,
    hedef,
    toplamScript,
    /* Engellerin hepsi "etkisiz" ise sayfa bozulmuyor ama değişiklik de
       hiçbir şey yapmıyor; çağıran bu ikisini ayırabilmeli. */
    etkisiz: engeller.length > 0 && engeller.every((e) => e.sinif === ENGEL_SINIFI.ETKISIZ),
    kademe: KADEME.YURUTME,
    insanOnayi: politika.insanOnayi,
    canliDogrulama: politika.canliDogrulama,
    sinir: SINIR_METNI,
    onayNotu: ONAY_NOTU,
  };
}

/**
 * Bu betiğe `defer` eklemek güvenli mi?
 *
 * @param {string} html Sayfanın kaynağı.
 * @param {string|number} scriptSecici CSS seçicisi, betiğin adresi/dosya adı ya
 *   da belge sırasındaki indeksi.
 * @param {{icerikler?:Record<string,string>}} [secenekler] Dış betiklerin
 *   gövdeleri (adres -> kaynak kodu). Verilmeyen betik ÖLÇÜLEMEDİ sayılır.
 * @returns {{guvenli:boolean, engeller:object[], uyarilar:object[], gerekce:string}}
 */
export function deferGuvenliMi(html, scriptSecici, secenekler = {}) {
  const politika = turPolitikasi(TURLER.SCRIPT_DEFER.kod);
  /* ⚠️⚠️ KAPI: kademe 2'de insan onayı kapatılamaz. Politikayı burada tekrar
     yazmıyoruz (tek kaynak risk.js) ama okuduğumuz değer beklenenden farklıysa
     SESSİZCE devam etmiyoruz: "onay gerekmiyor" diyen bir çıktı, sayfayı
     bozabilecek bir değişikliği insansız uygulatırdı. */
  if (politika.insanOnayi !== true) {
    throw new Error('SCRIPT_DEFER politikası insan onayını zorunlu kılmıyor; risk.js bozulmuş.');
  }

  const { $, ogeler, scriptler } = cozumleIcSel(html, secenekler);
  const engeller = [];
  const uyarilar = [];
  const engelEkle = (kod, sinif, mesaj, kesinlik, detay = null) => {
    engeller.push({ kod, sinif, mesaj, kesinlik, detay });
  };
  const uyariEkle = (kod, mesaj, kesinlik, detay = null) => {
    uyarilar.push({ kod, mesaj, kesinlik, detay });
  };

  const { hedefler, hata } = hedefiCoz($, ogeler, scriptler, scriptSecici);

  if (!hedefler.length) {
    engelEkle(
      hata || ENGEL.HEDEF_YOK,
      ENGEL_SINIFI.OLCULEMEDI,
      hata === ENGEL.SECICI_GECERSIZ
        ? 'Seçici geçerli bir CSS ifadesi değil ve hiçbir betiğin adresiyle de eşleşmedi.'
        : 'Seçici belgedeki hiçbir betiğe uymadı; değerlendirilecek hedef yok.',
      KESINLIK.OLCULEMEDI,
      { secici: String(scriptSecici) },
    );
    return sonucKur({ guvenli: false, engeller, uyarilar, hedef: null, politika, toplamScript: scriptler.length });
  }

  if (hedefler.length > 1) {
    /* ⚠️ risk.js: kademe 2 TOPLU UYGULANAMAZ. Bir seçici birden çok betiği
       kapsıyorsa hangisi sayfayı bozdu sorusunun cevabı kaybolur. */
    engelEkle(
      ENGEL.COKLU_HEDEF,
      ENGEL_SINIFI.OLCULEMEDI,
      `Seçici ${hedefler.length} betiğe birden uyuyor; yürütmeye dokunan değişiklik teker teker değerlendirilmek zorunda.`,
      KESINLIK.OLCULDU,
      { siralar: hedefler.map((h) => h.sira), adresler: hedefler.map((h) => h.kaynak) },
    );
    return sonucKur({ guvenli: false, engeller, uyarilar, hedef: null, politika, toplamScript: scriptler.length });
  }

  const hedef = hedefler[0];

  /* 1) Çalıştırılmayan tip: JSON-LD, şablon vb. */
  if (!hedef.calistirilabilir) {
    engelEkle(
      ENGEL.CALISTIRILABILIR_DEGIL,
      ENGEL_SINIFI.ETKISIZ,
      `type="${hedef.type}" tarayıcıda çalıştırılmıyor; defer eklemek hiçbir şey değiştirmez.`,
      KESINLIK.OLCULDU,
    );
  }

  /* 1b) Çalışmayan kapsayıcı: `<template>` / `<noscript>`. */
  if (hedef.etkisizKapsayici) {
    engelEkle(
      ENGEL.ETKISIZ_KAPSAYICI,
      ENGEL_SINIFI.ETKISIZ,
      `Betik <${hedef.etkisizKapsayici}> içinde: JavaScript açıkken hiç çalışmıyor, defer eklemek hiçbir şey değiştirmez.`,
      KESINLIK.OLCULDU,
    );
  }

  /* 2) Satır içi blok: `defer` klasik satır içi betikte YOK SAYILIR. */
  if (hedef.satirIci && hedef.calistirilabilir) {
    if (hedef.modul) {
      engelEkle(
        ENGEL.MODUL_ZATEN_ERTELENMIS,
        ENGEL_SINIFI.ETKISIZ,
        'Satır içi modül zaten ertelenmiş çalışır; defer eklemek bir şey değiştirmez.',
        KESINLIK.OLCULDU,
      );
    } else {
      engelEkle(
        ENGEL.SATIR_ICI_DEFER_ETKISIZ,
        ENGEL_SINIFI.ETKISIZ,
        'Betik satır içi (src yok). Tarayıcı klasik satır içi betikte defer özniteliğini YOK SAYAR; değişiklik hiçbir işe yaramaz, üstelik operatöre sıralamayı düzelttiği yanılgısını verir.',
        KESINLIK.OLCULDU,
      );
    }
  }

  /* 3) Zaten ertelenmiş olanlar. */
  if (hedef.defer) {
    engelEkle(ENGEL.ZATEN_DEFER, ENGEL_SINIFI.ETKISIZ, 'Betikte zaten defer var; yapılacak bir şey yok.', KESINLIK.OLCULDU);
  } else if (hedef.modul && !hedef.satirIci && !hedef.async) {
    engelEkle(
      ENGEL.MODUL_ZATEN_ERTELENMIS,
      ENGEL_SINIFI.ETKISIZ,
      'type="module" betikleri varsayılan olarak ertelenmiştir; defer eklemek davranışı değiştirmez.',
      KESINLIK.OLCULDU,
    );
  }

  /* 4) `async` zaten varsa. */
  if (hedef.async) {
    uyariEkle(
      UYARI.ASYNC_SIRA_GARANTISI_YOK,
      'Betikte async var: indiği anda çalışır ve belge sırası GARANTİ DEĞİLDİR. defer eklemek bu betikte sıralamayı düzeltmez; async ile defer birlikteyken tarayıcı async davranışını uygular, defer yalnız çok eski tarayıcılar için yedektir.',
      KESINLIK.OLCULDU,
    );
    engelEkle(
      ENGEL.ASYNC_VAR,
      ENGEL_SINIFI.ETKISIZ,
      'async duran bir betiğe defer eklemek davranışı değiştirmez; sıralama beklentisi yaratması bakımından yanıltıcıdır. Sıralama gerekiyorsa async KALDIRILMALI, bu ayrı ve daha riskli bir karardır.',
      KESINLIK.OLCULDU,
    );
  }

  /* 5) Gövde okunamadıysa. */
  if (!hedef.satirIci && !hedef.icerikVar) {
    engelEkle(
      ENGEL.ICERIK_OKUNAMADI,
      ENGEL_SINIFI.OLCULEMEDI,
      'Betiğin gövdesi elimizde değil: document.write çağırıp çağırmadığı, hangi global\'i tanımladığı ve boyamadan önce iş yapıp yapmadığı ÖLÇÜLEMEDİ. Ölçülemeyen durum güvenli değildir.',
      KESINLIK.OLCULEMEDI,
      { kaynak: hedef.kaynak, olasiGloballer: hedef.olasiGloballer },
    );
    if (hedef.icerikBelirsiz) {
      uyariEkle(
        UYARI.ICERIK_ESLESMESI_BELIRSIZ,
        'Verilen gövdelerden birden fazlası bu adrese uyuyor; yanlış dosyayı okumamak için hiçbiri kullanılmadı. Tam adresi anahtar olarak verin.',
        KESINLIK.OLCULDU,
      );
    }
    if (hedef.olasiGloballer.length) {
      uyariEkle(
        UYARI.OLASI_GLOBAL_SEZGISI,
        `Dosya adına bakarak şu global'leri tanımlıyor olabilir: ${hedef.olasiGloballer.join(', ')}. Bu bir tahmindir, ölçüm değil.`,
        KESINLIK.SEZGI,
        { adlar: hedef.olasiGloballer },
      );
    }
  }

  /* 6) document.write. */
  if (hedef.documentWrite === true) {
    engelEkle(
      ENGEL.DOCUMENT_WRITE,
      ENGEL_SINIFI.RISK,
      'Betik document.write çağırıyor. defer verilen bir betikte document.write TAMAMEN YOK SAYILIR (belge o an kapanmıştır): yazdığı içerik sayfada hiç görünmez ve hata da vermez, yani arıza sessizdir.',
      KESINLIK.OLCULDU,
    );
  } else if (hedef.takmaAdliWrite === true) {
    uyariEkle(
      UYARI.TAKMA_ADLI_WRITE,
      'Gövdede alıcısı çözülemeyen bir .write( çağrısı var. document.write bir takma ad üzerinden çağrılıyorsa (küçültülmüş kodda sık: var d=document) defer bu çağrıyı sessizce yok eder. Statik tarayıcı takma adı izleyemiyor; bu satırlara insan bakmalı.',
      KESINLIK.SEZGI,
    );
  }

  /* 7) İlk boyamadan önce çalışması gereken betikler. */
  const boyamaIsaretleri = hedef.ilkBoyamaIsaretleri || [];
  if (boyamaIsaretleri.length) {
    const olculen = boyamaIsaretleri.filter((i) => i.kesinlik === KESINLIK.OLCULDU);
    engelEkle(
      ENGEL.ILK_BOYAMA_ONCESI,
      ENGEL_SINIFI.RISK,
      `Bu betik ilk boyamadan ÖNCE çalışmak zorunda görünüyor (${boyamaIsaretleri.map((i) => i.aciklama).join('; ')}). Ertelenirse sayfa önce yanlış temayla/rıza kapısı olmadan boyanır, sonra sıçrar.`,
      olculen.length ? KESINLIK.OLCULDU : KESINLIK.SEZGI,
      { isaretler: boyamaIsaretleri },
    );

    /* Rıza kapısı ayrıca sıra taşıyor: etiketler ondan SONRA çalışmalı. */
    const rizaIsareti = boyamaIsaretleri.some((i) => /rıza|consent|TCF/i.test(i.aciklama))
      || /cerez|cookie|consent|riza|kvkk|gdpr|cmp/i.test(hedef.dosyaAdi || '')
      || ILK_BOYAMA_KAYNAK_DESENLERI.some((d) => d.test(hedef.kaynak || ''));
    const sonrakiEtiketler = scriptler.filter((s) => s.sira > hedef.sira && s.calisir && s.etiketBetigi);
    if (rizaIsareti && sonrakiEtiketler.length) {
      engelEkle(
        ENGEL.RIZA_KAPISI_SIRASI,
        ENGEL_SINIFI.RISK,
        `Rıza kapısı ertelenirse ondan sonra gelen ${sonrakiEtiketler.length} ölçüm/etiket betiği ÖNCE çalışır; rıza varsayılanları kurulmadan etiket ateşlenir. Google'ın kendi uyarısı da bu: kod sırası bozulursa consent default'ları çalışmaz.`,
        KESINLIK.OLCULDU,
        { siralar: sonrakiEtiketler.map((s) => s.sira), adresler: sonrakiEtiketler.map((s) => s.kaynak) },
      );
    }
  }

  /* 8) Global çakışması: hedef ertelenirse ondan ÖNCE çalışacak betikler
        hedefin tanımladığı bir adı kullanıyor mu?

     ⚠️ Yalnız hedeften SONRA gelen ve ertelenmemiş betikler bakılıyor. Daha
        önce gelenler zaten hedeften önce çalışıyordu, defer onları değiştirmez.
     ⚠️ async betikler dışarıda: onların sırası hiçbir zaman garanti değildi,
        yani hedefe zaten güvenemezlerdi. */
  /* ⚠️⚠️ GÖVDE ELİMİZDEYKEN BİLE DOSYA ADI SEZGİSİ HESABA KATILIYOR. Önce
     "ölçüm varsa tahmini at" diye yazılmıştı, yanlıştı: UMD paketleri global'i
     `e.Swiper = t()` gibi TAKMA AD üzerinden yazıyor (`window.` geçmiyor) ve
     tarayıcı o adı hiç görmüyordu. Yani ölçüm tek başına eksik. İki küme
     birleştiriliyor, hangi adın ölçüm hangisinin tahmin olduğu ise bulgunun
     içinde ayrı ayrı yazılı. */
  const olculenGloballer = new Set(hedef.tanimlananGloballer || []);
  const hedefGloballeri = new Set([
    ...olculenGloballer,
    ...(hedef.olasiGloballer || []),
  ]);
  const sonrakiler = scriptler.filter((s) => (
    s.sira > hedef.sira
    && s.calisir
    && !s.ertelenmisSayilir
    && !s.async
  ));

  /* 8a) ⚠️⚠️ SONRAKİ BETİĞİN GÖVDESİ OKUNAMADIYSA ÇAKIŞMA TARAMASI EKSİKTİR.
     Hedefin gövdesini okumuş olmak yetmiyor: kırılma, hedefi KULLANAN tarafta
     oluyor. Gövdesi olmayan bir sonraki betik için "bu adı kullanmıyor"
     diyemeyiz, yalnız "bakamadık" diyebiliriz ve bu depoda bakamamak güvenli
     değil. Bu engel olmasaydı, gövdesi verilmiş bir kütüphane + gövdesi
     verilmemiş uygulama betiği ikilisi "güvenli" dönerdi; canlıda kırılan tam
     bu kombinasyon. */
  const olculemeyenSonrakiler = sonrakiler.filter((s) => !s.icerikVar);
  if (olculemeyenSonrakiler.length) {
    engelEkle(
      ENGEL.SONRAKI_BETIK_OKUNAMADI,
      ENGEL_SINIFI.OLCULEMEDI,
      `Hedeften sonra çalışan ${olculemeyenSonrakiler.length} betiğin gövdesi elimizde değil. Hedef ertelenince bunlar ondan ÖNCE çalışacak ve hedefin tanımladığı bir adı kullanıp kullanmadıkları ÖLÇÜLEMEDİ.`,
      KESINLIK.OLCULEMEDI,
      { siralar: olculemeyenSonrakiler.map((s) => s.sira), adresler: olculemeyenSonrakiler.map((s) => s.kaynak) },
    );
  }

  if (hedefGloballeri.size) {
    const cakismalar = [];
    for (const s of sonrakiler) {
      if (!s.icerikVar) continue;
      const kesisim = (s.kullanilanTanimlayicilar || []).filter((ad) => hedefGloballeri.has(ad));
      if (kesisim.length) {
        cakismalar.push({
          sira: s.sira,
          kaynak: s.kaynak,
          satirIci: s.satirIci,
          adlar: kesisim,
          /* Hangi ad ölçüldü, hangisi dosya adından tahmin: çıktıyı okuyan
             insan bunu ayırt edemezse tahmini ölçüm sanır. */
          olculenAdlar: kesisim.filter((ad) => olculenGloballer.has(ad)),
          sezgiAdlar: kesisim.filter((ad) => !olculenGloballer.has(ad)),
          domHazirSarmalayici: s.domHazirSarmalayici,
        });
      }
    }
    if (cakismalar.length) {
      const olculen = cakismalar.some((c) => c.olculenAdlar.length > 0);
      engelEkle(
        ENGEL.GLOBAL_CAKISMASI,
        ENGEL_SINIFI.RISK,
        `Hedef ertelenirse ondan önce çalışacak ${cakismalar.length} betik, hedefin tanımladığı adları kullanıyor: ${[...new Set(cakismalar.flatMap((c) => c.adlar))].join(', ')}. defer sonrası bu adlar henüz tanımlı olmaz ve sayfa hata verir.${olculen ? '' : ' Eşleşen adların hepsi dosya adından türetilmiş TAHMİN, ölçüm değil.'}`,
        olculen ? KESINLIK.OLCULDU : KESINLIK.SEZGI,
        { cakismalar, kaynakOlculdu: hedef.icerikVar },
      );
      if (cakismalar.some((c) => c.domHazirSarmalayici)) {
        /* ⚠️ Bu bir "aslında güvenli" beyanı DEĞİL. Ertelenen betikler
           DOMContentLoaded'dan önce çalışır, yani kullanım o olayın içindeyse
           kırılmayabilir; ama kullanımın gerçekten sarmalayıcının içinde olup
           olmadığını statik olarak göremiyoruz. Bu yüzden engel duruyor ve
           insanın bakması için not düşülüyor. */
        uyariEkle(
          UYARI.DOM_HAZIR_SARMALAYICI,
          'Çakışan bloklardan en az biri DOM hazır sarmalayıcısı içeriyor (DOMContentLoaded / ready). Ertelenen betikler bu olaydan ÖNCE çalıştığı için kullanım gerçekten sarmalayıcının içindeyse kırılma olmayabilir; bunu statik analiz doğrulayamaz, koda insan bakmalı.',
          KESINLIK.SEZGI,
        );
      }
    }
  }

  /* 9) Sıra tersine dönüyor (çakışma bulunmasa bile insanın bilmesi gerek). */
  if (sonrakiler.length) {
    uyariEkle(
      UYARI.SIRA_TERSINE_DONUYOR,
      `Hedef ertelenince ondan sonra yazılmış ${sonrakiler.length} betik ONDAN ÖNCE çalışmaya başlar. Global çakışması ölçülmese bile yan etki sırası (ölçüm, kuyruk, olay dinleyicisi) değişir.`,
      KESINLIK.OLCULDU,
      { siralar: sonrakiler.map((s) => s.sira) },
    );
  }

  /* 10) Konum uyarıları. */
  const headBetikleri = scriptler.filter((s) => s.bolge === 'head');
  if (headBetikleri.length && headBetikleri[0].sira === hedef.sira && !hedef.async && !hedef.defer) {
    uyariEkle(
      UYARI.ERKEN_KONUM,
      'Hedef, head bölümündeki İLK betik. Bu konum çoğu zaman bilerek seçilir (rıza kapısı, tema başlatıcı, hata yakalayıcı); ertelemeden önce neden orada olduğu sorulmalı.',
      KESINLIK.SEZGI,
    );
  }
  if (!sonrakiler.length && hedef.bolge === 'body' && !hedef.satirIci) {
    uyariEkle(
      UYARI.SON_KONUM_KAZANC_DUSUK,
      'Hedef gövdenin sonunda ve ardından çalışan betik yok; defer ayrıştırmayı zaten çok az bloklayan bir betiği erteler, kazanç düşük olabilir.',
      KESINLIK.SEZGI,
    );
  }

  const guvenli = engeller.length === 0;
  return sonucKur({ guvenli, engeller, uyarilar, hedef, politika, toplamScript: scriptler.length });
}

export default {
  scriptleriCozumle,
  deferGuvenliMi,
  olasiGlobalAdlari,
  tanimlayicilariCikar,
  pencereErisimleri,
  iskeletCikar,
  dosyaAdiCoz,
  KESINLIK,
  ENGEL,
  ENGEL_SINIFI,
  UYARI,
  SINIR_METNI,
  ONAY_NOTU,
};
