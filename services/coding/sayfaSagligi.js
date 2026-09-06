/**
 * SAYFA SAĞLIĞI: "sayfa hâlâ çalışıyor mu" katmanı.
 *
 * ⚠️⚠️⚠️ NEDEN VAR. Bugüne kadar müşterinin sitesine yazdığımız her şey ETKİSİZ
 *    malzemeydi (JSON-LD, meta etiketi, llms.txt); yanlış olsalar bile sayfayı
 *    bozmuyorlardı, o yüzden "etiket yerinde mi" sorusu yeterliydi. KOD
 *    değişikliği bozar. `services/connectors/liveVerifier.js` bugün yalnız
 *    beklenen SEO alanlarını canlı sayfada arıyor; başlık ve açıklama yerinde
 *    olduğu sürece gövdesi silinmiş, betikleri düşmüş bir sayfa oradan
 *    "canlıda doğrulandı" damgası alır. Bu dosya o boşluğu kapatıyor.
 *
 * ⚠️⚠️ "ÖLÇEMEDİK" İLE "SAĞLIKLI" AYRI ŞEY, VE BU AYRIM ÜRÜNÜN KENDİSİ. Bir
 *    boyut ölçülemiyorsa sonuç DEGRADED olur, SAGLIKLI olmaz. En keskin örneği
 *    JS hatası: render servisi (`geo-render-service/server.js`) sayfayı gerçek
 *    Chromium'da açıyor ama bugün YALNIZ `{ html, status, finalUrl }`
 *    döndürüyor; `page.on('pageerror')` dinleyicisi YOK (2026-09-06'da dosya
 *    okunarak ölçüldü). Yani "sayfada JS hatası var mı" sorusunu bugün
 *    CEVAPLAYAMIYORUZ ve cevaplayabiliyormuş gibi davranmıyoruz.
 *
 * ⚠️⚠️ İÇERİK ERİMESİ SESSİZ GEÇMEZ. Gövde metni ciddi oranda azaldıysa bu bir
 *    BAŞARISIZLIKTIR; "beklenen etiket yerinde" demek yetmez. Bu iki ölçüm
 *    birlikte çalışır, biri diğerinin yerine geçmez.
 *
 * ⚠️ AĞ ÇAĞRISI BU DOSYADA YOK. HTML dışarıdan veriliyor. Yeni bir dış istek
 *    yolu açmak, `services/ssrfGuard.js` katmanının dışında ikinci bir SSRF
 *    yüzeyi açmak olurdu. Canlı sayfayı getiren işlev ENJEKTE ediliyor
 *    (`degisiklikDogrulaCanli`), burada tanımlı değil.
 *
 * ⚠️ BU MODÜL HİÇBİR YERE YAZMIYOR ve HİÇBİR ŞEY FIRLATMIYOR. Kuyruk işleri
 *    `attempts: 5` ile yeniden deneniyor; doğrulama katmanının fırlatması, işin
 *    başındaki yan etkileri (LLM çağrısı, alt iş kuyruğa alma) yeniden
 *    tetiklerdi. Ölçülemeyen her durum bir SONUÇ nesnesi olarak dönüyor.
 */

import * as cheerio from 'cheerio';

import { POLITIKA, KADEMELER, turKademesi } from './risk.js';
import { CALISTIRILABILIR_TIPLER } from './scriptRiski.js';

/**
 * Doğrulama sonucu.
 *
 * ⚠️⚠️ BOOLEAN YETMEZ, ÜÇ AYRI DURUM VAR. "true/false" bir doğrulamada
 *    "ölçtük ve iyi" ile "ölçemedik" aynı kutuya düşer; bu katmanın var olma
 *    sebebi tam olarak o ikisini ayırmak.
 */
export const DURUM = Object.freeze({
  /** Ölçüldü ve bozulma görülmedi. Tek otomatik ilerleme izni bu. */
  SAGLIKLI: 'SAGLIKLI',
  /** Ölçüldü ve bozulma görüldü. */
  BOZULDU: 'BOZULDU',
  /** Ölçülemedi ya da şüpheli. SAĞLIKLI DEĞİLDİR, otomatik ilerleme yoktur. */
  DEGRADED: 'DEGRADED',
});

/** Doğrulama derinlikleri. Değerler `risk.js` içindeki `canliDogrulama` ile aynı sözlük. */
export const DERINLIK = Object.freeze({
  ETIKET_YERINDE: 'ETIKET_YERINDE',
  SAYFA_CALISIYOR: 'SAYFA_CALISIYOR',
});

/**
 * Ağırlık sırası: en kötü durum kazanır.
 *
 * ⚠️ BOZULDU, DEGRADED'dan AĞIR. İkisi de otomatik ilerlemeyi durduruyor ama
 *    BOZULDU daha güçlü bir cümle ("ölçtük, kırık"); operatöre gösterilecek
 *    özet onu söylemeli.
 */
const AGIRLIK = Object.freeze({
  [DURUM.SAGLIKLI]: 0,
  [DURUM.DEGRADED]: 1,
  [DURUM.BOZULDU]: 2,
});

/**
 * Verilen durumların en kötüsü.
 *
 * ⚠️⚠️ TANINMAYAN BİR DURUM DEĞERİ "SAĞLIKLI" SAYILMIYOR, DEGRADED SAYILIYOR.
 *    İlk yazımda tanınmayan değer sessizce atlanıyordu ve mutasyon bunu
 *    gösterdi: bir boyut `'OLCULEMEDI'` gibi sözlük dışı bir değer taşıdığında
 *    genel sonuca HİÇ etki etmiyordu, yani "bilmiyoruz" bir kez daha "iyi"
 *    gibi okunuyordu. `null`/`undefined` hâlâ atlanıyor ama onun anlamı farklı:
 *    "bu kaynağın bu konuda görüşü yok" (ör. sığ doğrulamada sağlık ölçümü
 *    hiç çalışmadı).
 */
export function enKotuDurum(...durumlar) {
  let sonuc = DURUM.SAGLIKLI;
  for (const d of durumlar) {
    if (d === null || d === undefined || d === '') continue;
    const gecerli = Object.hasOwn(AGIRLIK, d) ? d : DURUM.DEGRADED;
    if (AGIRLIK[gecerli] > AGIRLIK[sonuc]) sonuc = gecerli;
  }
  return sonuc;
}

/**
 * "Sayfa çalışıyor mu" sorusunun ZORUNLU boyutları.
 *
 * ⚠️⚠️ BU LİSTE SÖZLEŞMEDİR: burada adı geçen bir boyut ölçülemezse sonuç
 *    SAGLIKLI olamaz. Listeye eklemek, ölçme yükümlülüğü eklemektir.
 */
export const ZORUNLU_BOYUTLAR = Object.freeze([
  'belgeYapisi', 'kritikOgeler', 'metinHacmi', 'betikler', 'jsHatalari',
]);

/**
 * Varsayılan kritik seçiciler.
 *
 * ⚠️ LİSTE BİLEREK DAR ve yalnız "kaybolursa sayfa kırıktır" diyebileceğimiz
 *    yapısal öğeleri içeriyor. Dışarıdan verilebilir (ör. bir e-ticaret
 *    sayfasında `#sepet`).
 *
 * ⚠️ `img` ve `a[href]` BİLEREK YOK: geç yükleme kütüphaneleri çalışma anında
 *    `img` öğelerini yer tutucularla değiştiriyor, dinamik menüler bağlantı
 *    sayısını oynatıyor; ikisi de bizim değişikliğimizle ilgisi olmayan sahte
 *    alarm üretirdi. Gerekirse çağıran ekler.
 */
export const VARSAYILAN_KRITIK_SECICILER = Object.freeze([
  'nav', 'main', 'h1', 'header', 'footer', 'form',
]);

/**
 * Eşikler.
 *
 * ⚠️⚠️ BU İKİ ORAN ÖLÇÜLMÜŞ DEĞİL, GEREKÇELİ BAŞLANGIÇ DEĞERİ. Elimizde
 *    yeterli canlı öncesi/sonrası çifti biriktiğinde yeniden ayarlanmalı;
 *    "ölçtük" diye sunmak yanlış olurdu.
 */
export const ESIKLER = Object.freeze({
  /* ⚠️ NEDEN %10 BAŞARISIZLIK: bu katmanın doğruladığı değişiklikler
     (öznitelik ekleme, betik erteleme, öğe taşıma) gövde metnini HİÇ
     silmemeli; beklenen tek oynama sayfanın kendi dinamik parçalarından gelir
     (saat, sayaç, dönen yorum) ve onlar sayfa metninin küçük bir dilimidir.
     Onda birlik bir düşüş artık dinamik oynamayla açıklanamaz, içerik
     erimesidir. */
  METIN_ERIME_ORANI: 0.10,
  /* ⚠️ NEDEN %5 UYARI BANDI: %5 ile %10 arası ne temiz ne felaket. Sessiz
     geçirirsek "etiket yerinde" deyip eriyen içeriği kaçırırız; doğrudan
     BOZULDU dersek dinamik sayfalarda her doğrulama kırmızıya döner ve
     ölçüm güvenilirliğini kaybeder. Bu bant DEGRADED. */
  METIN_UYARI_ORANI: 0.05,
  /* ⚠️ NEDEN 60 KARAKTERLİK MUTLAK TABAN: kısa sayfada tek bir dinamik dize
     oranı tek başına eşiğin üstüne çıkarır (200 karakterlik sayfada 25
     karakterlik tarih dizesi %12 eder). Tabanın altındaki düşüşte oran
     ölçümü ayırt edici değildir; o yüzden SAGLIKLI değil DEGRADED diyoruz,
     yani "ölçemedik" ile "sağlıklı" ayrımı burada da geçerli. */
  METIN_ASGARI_DUSUS: 60,
});

/**
 * Belge iskeletinin ham dizede aranan parçaları.
 *
 * ⚠️⚠️ HAM DİZEDE ARANIYOR, AYRIŞTIRICIYLA DEĞİL, VE SEBEBİ ÖLÇÜLDÜ
 *    (2026-09-06): `cheerio.load('<div>merhaba<script src="a.js"></script>')`
 *    çıktısı `<html><head></head><body>...</body></html>` oluyor, yani parse5
 *    eksik iskeleti SESSİZCE tamamlıyor. Ayrıştırıcıya sorarsak kırpılmış,
 *    yarıda kesilmiş her belge SAĞLAM görünür ve bu ölçüm hiçbir işe yaramaz.
 *
 * ⚠️ Kapanış etiketleri de listede: HTMLRewriter ya da tampon tabanlı bir
 *    yazma kanalı belgeyi ORTASINDAN kesebilir; böyle bir kesikte açılış
 *    etiketleri yerinde durur, kaybolan `</body></html>` olur.
 */
const ISKELET_PARCALARI = Object.freeze([
  { ad: 'html', desen: /<html[\s>]/i },
  { ad: 'head', desen: /<head[\s>]/i },
  { ad: 'body', desen: /<body[\s>]/i },
  { ad: '/body', desen: /<\/body\s*>/i },
  { ad: '/html', desen: /<\/html\s*>/i },
]);

/**
 * Çalıştırılabilir sayılan `script` türleri.
 *
 * ⚠️ JSON-LD (`application/ld+json`) ve şablon blokları VERİ, kod değil.
 *    Hepsini tek torbada saymak, şema eklediğimiz her sayfada "betik sayısı
 *    arttı" alarmı üretirdi; oysa oraya çalışan tek satır kod girmedi.
 */
/**
 * Çalışan betik türleri.
 *
 * ⚠️⚠️ TEK SÖZLÜK, İKİ TÜKETİCİ (09-06 denetim bulgusu). Bu liste kardeş
 *    dosyadan (`scriptRiski.js`) AYRIŞMIŞTI: orada `text/jsx`, `text/babel` ve
 *    `module/javascript` çalıştırılabilir sayılıp `defer` analizine giriyordu,
 *    burada ise "veri" sayılıp KAYBOLDUKLARI görülmüyordu. Ölçüldü:
 *    `type="text/babel"` bir betik tamamen silindiğinde sonuç `SAGLIKLI`,
 *    düz bir betik silindiğinde `BOZULDU`. Aynı sayfa, iki farklı gerçek.
 * ⚠️ İkinci bir liste yazmak yerine kardeşinden içe aktarılıyor; iki liste
 *    zamanla yeniden ayrışırdı.
 */
const CALISAN_BETIK_TURLERI = CALISTIRILABILIR_TIPLER;

/** Boşlukları tekleştirir; biçimlendirme farkı içerik farkı sayılmasın. */
function bosluksuz(deger) {
  return String(deger ?? '').replace(/\s+/g, ' ');
}

/** Gövde metnini çıkarır (betik/stil metni sayılmaz). */
export function govdeMetni(html) {
  const $ = cheerio.load(String(html || ''));
  /* ⚠️ Betik ve stil GÖVDESİ metin değil: `$('body').text()` onların içeriğini
     de veriyor (ölçüldü) ve minify edilmiş bir JS dosyası tek başına sayfanın
     "metin hacmini" ikiye katlıyordu. */
  $('script, style, noscript, template').remove();
  const kok = $('body').length ? $('body') : $.root();
  return bosluksuz(kok.text()).trim();
}

/** Belge iskeletinin hangi parçaları duruyor. */
export function belgeIskeleti(html) {
  const kaynak = String(html || '');
  const parcalar = {};
  for (const p of ISKELET_PARCALARI) parcalar[p.ad] = p.desen.test(kaynak);
  return parcalar;
}

/** Betik özeti: çalışan/veri ayrımı ve dış kaynak adresleri. */
export function betikOzeti(html) {
  const $ = cheerio.load(String(html || ''));
  let calisan = 0;
  let veri = 0;
  const kaynaklar = [];
  $('script').each((_, el) => {
    const tur = String($(el).attr('type') || '').trim().toLowerCase();
    const calistirilir = CALISAN_BETIK_TURLERI.has(tur);
    if (calistirilir) calisan += 1;
    else veri += 1;
    const src = String($(el).attr('src') || '').trim();
    if (src && calistirilir) kaynaklar.push(src);
  });
  return { calisan, veri, toplam: calisan + veri, kaynaklar };
}

/** Seçicilerin kaç kez eşleştiği. Okunamayan seçici `null` döner. */
export function seciciSayimi(html, seciciler) {
  const $ = cheerio.load(String(html || ''));
  const sayim = {};
  for (const s of seciciler) {
    try {
      sayim[s] = $(s).length;
    } catch {
      /* ⚠️ Geçersiz seçici SESSİZCE 0 sayılmıyor: 0 "öğe yok" demek, `null`
         "bakamadık" demek. İkisini karıştırmak, ölçülemeyen bir boyutu
         "sağlam" göstermek olurdu. */
      sayim[s] = null;
    }
  }
  return sayim;
}

/** Bir dizenin metinde kaç kez geçtiği (boşluk farkına duyarsız). */
function gecisSayisi(metin, aranan) {
  const igne = bosluksuz(aranan).trim();
  if (!igne) return 0;
  return bosluksuz(metin).split(igne).length - 1;
}

/**
 * Bulgu üretir.
 *
 * ⚠️⚠️ HER BULGU HANGİ BOYUTA AİT OLDUĞUNU TAŞIYOR. Genel durum iki kaynaktan
 *    besleniyor (boyut durumları ve bulgu şiddetleri) ve bu bilinçli bir
 *    yedek; ama iki yüzey birbirinden ayrışırsa yedek ölü koda döner. `boyutlar`
 *    alanı sayesinde "kötü durumdaki her boyut en az bir bulgu üretmek
 *    zorunda" kuralı sınanabiliyor. Boyuta bağlı olmayan sinyaller (HTTP durum
 *    kodu, bilinmeyen kademe) boş dizi taşır ve YALNIZ bulgu yüzeyinden
 *    etki eder.
 */
function bulgu(kod, siddet, mesaj, ek = null) {
  const { boyutlar = [], ...digerleri } = ek || {};
  return { kod, siddet, mesaj, boyutlar, ...digerleri };
}

/**
 * SAYFA SAĞLIĞI ÖLÇÜMÜ: değişiklikten önceki ve sonraki sayfayı karşılaştırır.
 *
 * @param {object} p
 * @param {string} p.oncekiHtml        Değişiklikten ÖNCEKİ sayfa.
 * @param {string} p.sonrakiHtml       Değişiklikten SONRAKİ sayfa.
 * @param {string[]} [p.kritikSeciciler] Varsayılan liste yerine kullanılacak seçiciler.
 * @param {string[]|null} [p.jsHatalari] Tarayıcıda oluşan JS hataları. `null`
 *        ise "ÖLÇÜLMEDİ" demektir ve sonuç SAGLIKLI olamaz. Boş dizi ise
 *        "ölçtük, hata yok" demektir; bu iki değeri karıştırmak, bu katmanın
 *        tek işini yok eder.
 * @param {number|null} [p.sonrakiDurumKodu] Varsa HTTP durum kodu.
 * @returns {{durum:string, boyutlar:object, bulgular:object[], ozet:string}}
 */
export function saglikOlc({
  oncekiHtml = null,
  sonrakiHtml = null,
  kritikSeciciler = null,
  jsHatalari = null,
  sonrakiDurumKodu = null,
} = {}) {
  const bulgular = [];
  /* ⚠️ BOŞ DİZİ "kontrol etme" DEMEK DEĞİL, varsayılana düşüyor: `[]` geçerek
     kritik öğe kapısını kapatabilmek, bir kapıyı çağrı yerinden devre dışı
     bırakmanın yolu olurdu. Kapsamı daraltmak isteyen çağıran, daraltılmış
     LİSTEYİ verir. */
  const seciciler = Array.isArray(kritikSeciciler) && kritikSeciciler.length
    ? kritikSeciciler.map(String)
    : VARSAYILAN_KRITIK_SECICILER;

  const oncekiVar = typeof oncekiHtml === 'string' && oncekiHtml.trim().length > 0;
  const sonrakiVar = typeof sonrakiHtml === 'string' && sonrakiHtml.trim().length > 0;

  /* ⚠️⚠️ SONRAKİ SAYFA YOKSA "BOZULDU" DEMİYORUZ, "ÖLÇEMEDİK" DİYORUZ. Ağ bu
     dosyada olmadığı için "sayfa gerçekten boş" ile "sayfayı getiremedik"
     ayrımını burada yapamayız; ikisi de otomatik ilerlemeyi durdurur ama
     operatöre yanlış sebep söylemek, kullanıcıya kendi sitesi hakkında yanlış
     bilgi vermek olurdu. */
  if (!sonrakiVar) {
    const b = [bulgu('SONRAKI_HTML_ALINAMADI', DURUM.DEGRADED,
      'Değişiklik sonrası sayfa içeriği elimizde yok; sağlık ölçülemedi.',
      { boyutlar: [...ZORUNLU_BOYUTLAR] })];
    return {
      durum: DURUM.DEGRADED,
      boyutlar: bosBoyutlar(),
      bulgular: b,
      ozet: 'Değişiklik sonrası sayfa ölçülemedi, sağlıklı denemez.',
    };
  }
  if (!oncekiVar) {
    /* ⚠️ Karşılaştırma katmanı ÖNCEKİ hâl olmadan çalışmaz: "nav kayboldu"
       diyebilmek için nav'ın önce var olduğunu bilmek gerekiyor. */
    bulgular.push(bulgu('ONCEKI_HTML_YOK', DURUM.DEGRADED,
      'Değişiklik öncesi sayfa elimizde yok; kayıp ve erime ölçülemedi.',
      { boyutlar: ['belgeYapisi', 'kritikOgeler', 'metinHacmi', 'betikler'] }));
  }

  /* 1) BELGE YAPISI. */
  const oncekiIskelet = oncekiVar ? belgeIskeleti(oncekiHtml) : null;
  const sonrakiIskelet = belgeIskeleti(sonrakiHtml);
  const kayipIskelet = [];
  if (oncekiIskelet) {
    for (const p of ISKELET_PARCALARI) {
      /* ⚠️ YALNIZ ÖNCEDEN VAR OLAN PARÇA ARANIYOR. HTML5'te `<head>` ve
         `<body>` yazılmadan da geçerli belge olur; hiç var olmamış bir parçayı
         "kayıp" saymak, sağlam sayfalarda sahte alarm üretirdi. */
      if (oncekiIskelet[p.ad] && !sonrakiIskelet[p.ad]) kayipIskelet.push(p.ad);
    }
  }
  const belgeYapisi = {
    durum: kayipIskelet.length ? DURUM.BOZULDU : (oncekiIskelet ? DURUM.SAGLIKLI : DURUM.DEGRADED),
    onceki: oncekiIskelet,
    sonraki: sonrakiIskelet,
    kayip: kayipIskelet,
  };
  if (kayipIskelet.length) {
    bulgular.push(bulgu('BELGE_YAPISI_BOZULDU', DURUM.BOZULDU,
      `Belge iskeleti eksildi: ${kayipIskelet.join(', ')}. Sayfa yarıda kesilmiş olabilir.`,
      { kayip: kayipIskelet, boyutlar: ['belgeYapisi'] }));
  }

  /* 2) KRİTİK ÖĞELER. */
  const oncekiSayim = oncekiVar ? seciciSayimi(oncekiHtml, seciciler) : null;
  const sonrakiSayim = seciciSayimi(sonrakiHtml, seciciler);
  const kayipOgeler = [];
  const azalanOgeler = [];
  const okunamayanSeciciler = [];
  for (const s of seciciler) {
    const sonra = sonrakiSayim[s];
    const once = oncekiSayim ? oncekiSayim[s] : null;
    if (sonra === null || (oncekiSayim && once === null)) {
      okunamayanSeciciler.push(s);
      continue;
    }
    if (once === null || once === undefined) continue; // öncesi bilinmiyor, iddia da yok
    /* ⚠️ ÖNCEDEN OLMAYAN ÖĞE KAYBOLAMAZ: formu olmayan bir sayfada "form yok"
       demek, kullanıcıya var olmayan bir sorunu düzelttirmek olurdu. */
    if (once === 0) continue;
    if (sonra === 0) kayipOgeler.push({ secici: s, onceki: once, sonraki: sonra });
    else if (sonra < once) azalanOgeler.push({ secici: s, onceki: once, sonraki: sonra });
  }
  const kritikOgeler = {
    durum: kayipOgeler.length
      ? DURUM.BOZULDU
      : (azalanOgeler.length || okunamayanSeciciler.length ? DURUM.DEGRADED
        : (oncekiSayim ? DURUM.SAGLIKLI : DURUM.DEGRADED)),
    seciciler,
    onceki: oncekiSayim,
    sonraki: sonrakiSayim,
    kayip: kayipOgeler,
    azalan: azalanOgeler,
    okunamayan: okunamayanSeciciler,
  };
  if (kayipOgeler.length) {
    bulgular.push(bulgu('KRITIK_OGE_KAYBI', DURUM.BOZULDU,
      `Kritik öğe kayboldu: ${kayipOgeler.map((k) => k.secici).join(', ')}.`,
      { kayip: kayipOgeler, boyutlar: ['kritikOgeler'] }));
  }
  if (azalanOgeler.length) {
    /* ⚠️ TAMAMEN KAYBOLMAK İLE AZALMAK AYRI. `h1` sayısının 3'ten 1'e inmesi
       kademe 1'deki başlık düzeltmesinin MEŞRU sonucu olabilir; BOZULDU demek
       doğru çalışan bir düzeltmeyi geri aldırırdı. Yine de sessiz geçmiyor:
       DEGRADED de otomatik ilerlemeyi durduruyor. */
    bulgular.push(bulgu('KRITIK_OGE_AZALDI', DURUM.DEGRADED,
      `Kritik öğe sayısı düştü: ${azalanOgeler.map((k) => `${k.secici} ${k.onceki}>${k.sonraki}`).join(', ')}.`,
      { azalan: azalanOgeler, boyutlar: ['kritikOgeler'] }));
  }
  if (okunamayanSeciciler.length) {
    bulgular.push(bulgu('SECICI_OKUNAMADI', DURUM.DEGRADED,
      `Seçici okunamadı, o öğeler ölçülemedi: ${okunamayanSeciciler.join(', ')}.`,
      { okunamayan: okunamayanSeciciler, boyutlar: ['kritikOgeler'] }));
  }

  /* 3) METİN HACMİ (içerik erimesi). */
  const oncekiMetin = oncekiVar ? govdeMetni(oncekiHtml) : null;
  const sonrakiMetin = govdeMetni(sonrakiHtml);
  const metinHacmi = {
    durum: oncekiMetin === null ? DURUM.DEGRADED : DURUM.SAGLIKLI,
    oncekiUzunluk: oncekiMetin === null ? null : oncekiMetin.length,
    sonrakiUzunluk: sonrakiMetin.length,
    dusus: null,
    dususOrani: null,
  };
  if (oncekiMetin !== null) {
    const dusus = oncekiMetin.length - sonrakiMetin.length;
    /* ⚠️ ARTIŞ CEZA DEĞİL: alt metni, aria etiketi, başlık eklemek gövde
       metnini büyütür ve bu istenen sonuçtur. Yalnız DÜŞÜŞ ölçülüyor. */
    const oran = oncekiMetin.length > 0 ? Math.max(0, dusus) / oncekiMetin.length : 0;
    metinHacmi.dusus = dusus;
    metinHacmi.dususOrani = Number(oran.toFixed(4));
    if (oran >= ESIKLER.METIN_ERIME_ORANI) {
      if (dusus < ESIKLER.METIN_ASGARI_DUSUS) {
        metinHacmi.durum = DURUM.DEGRADED;
        bulgular.push(bulgu('ICERIK_DUSUSU_AYIRT_EDILEMEDI', DURUM.DEGRADED,
          `Gövde metni %${Math.round(oran * 100)} azaldı ama düşüş yalnız ${dusus} karakter; kısa sayfada bu oran ayırt edici değil.`,
          { dusus, oran: metinHacmi.dususOrani, boyutlar: ['metinHacmi'] }));
      } else {
        metinHacmi.durum = DURUM.BOZULDU;
        bulgular.push(bulgu('ICERIK_ERIMESI', DURUM.BOZULDU,
          `Gövde metni %${Math.round(oran * 100)} azaldı (${oncekiMetin.length} > ${sonrakiMetin.length} karakter). İçerik eridi.`,
          { dusus, oran: metinHacmi.dususOrani, boyutlar: ['metinHacmi'] }));
      }
    } else if (oran >= ESIKLER.METIN_UYARI_ORANI) {
      metinHacmi.durum = DURUM.DEGRADED;
      bulgular.push(bulgu('ICERIK_AZALMASI_SUPHELI', DURUM.DEGRADED,
        `Gövde metni %${Math.round(oran * 100)} azaldı; erime eşiğinin altında ama temiz de değil.`,
        { dusus, oran: metinHacmi.dususOrani, boyutlar: ['metinHacmi'] }));
    }
  }

  /* 4) BETİKLER. */
  const oncekiBetik = oncekiVar ? betikOzeti(oncekiHtml) : null;
  const sonrakiBetik = betikOzeti(sonrakiHtml);
  const betikler = {
    durum: oncekiBetik ? DURUM.SAGLIKLI : DURUM.DEGRADED,
    onceki: oncekiBetik,
    sonraki: sonrakiBetik,
    kayipKaynaklar: [],
  };
  if (oncekiBetik) {
    /* ⚠️⚠️ SAYI TEK BAŞINA YETMİYOR: bir betik silinip yerine başkası eklenirse
       sayı AYNI kalır ve değişiklik görünmez. Kaynak adresleri de
       karşılaştırılıyor. */
    const sonrakiKume = new Set(sonrakiBetik.kaynaklar);
    betikler.kayipKaynaklar = oncekiBetik.kaynaklar.filter((k) => !sonrakiKume.has(k));
    if (betikler.kayipKaynaklar.length) {
      betikler.durum = DURUM.BOZULDU;
      bulgular.push(bulgu('BETIK_KAYNAGI_KAYBI', DURUM.BOZULDU,
        `Sayfadan betik dosyası düştü: ${betikler.kayipKaynaklar.join(', ')}.`,
        { kayipKaynaklar: betikler.kayipKaynaklar, boyutlar: ['betikler'] }));
    }
    if (sonrakiBetik.calisan < oncekiBetik.calisan) {
      betikler.durum = DURUM.BOZULDU;
      bulgular.push(bulgu('BETIK_KAYBI', DURUM.BOZULDU,
        `Çalışan betik sayısı düştü: ${oncekiBetik.calisan} > ${sonrakiBetik.calisan}.`,
        { onceki: oncekiBetik.calisan, sonraki: sonrakiBetik.calisan, boyutlar: ['betikler'] }));
    } else if (sonrakiBetik.calisan > oncekiBetik.calisan) {
      /* ⚠️ ARTIŞ DA SESSİZ GEÇMİYOR: bu katmanın doğruladığı hiçbir değişiklik
         sayfaya çalışan betik EKLEMİYOR; eklendiyse bizim değişikliğimiz
         dışında biri de o sayfaya yazıyor demektir. Bozulma değil, şüphe. */
      betikler.durum = enKotuDurum(betikler.durum, DURUM.DEGRADED);
      bulgular.push(bulgu('BETIK_ARTISI', DURUM.DEGRADED,
        `Çalışan betik sayısı arttı: ${oncekiBetik.calisan} > ${sonrakiBetik.calisan}. Sayfaya başka bir kaynak da yazıyor olabilir.`,
        { onceki: oncekiBetik.calisan, sonraki: sonrakiBetik.calisan, boyutlar: ['betikler'] }));
    }
  }

  /* 5) JS HATALARI. */
  const jsBoyutu = { durum: 'OLCULEMEDI', hatalar: null, not: null };
  if (Array.isArray(jsHatalari)) {
    jsBoyutu.hatalar = jsHatalari.map((h) => String(h));
    if (jsBoyutu.hatalar.length) {
      jsBoyutu.durum = DURUM.BOZULDU;
      bulgular.push(bulgu('JS_HATASI', DURUM.BOZULDU,
        `Sayfada JS hatası var: ${jsBoyutu.hatalar.slice(0, 3).join(' | ')}`,
        { hatalar: jsBoyutu.hatalar, boyutlar: ['jsHatalari'] }));
    } else {
      jsBoyutu.durum = DURUM.SAGLIKLI;
    }
  } else {
    /* ⚠️⚠️ BURASI ÜRÜNÜN KENDİSİ. Render servisi sayfayı gerçek Chromium'da
       açıyor ama `{ html, status, finalUrl }` dışında bir şey döndürmüyor;
       `pageerror` dinleyicisi yok (ölçüldü, 2026-09-06). "JS hatası görmedik"
       cümlesi ile "JS hatasına bakmadık" cümlesi aynı değil. İkincisini
       birincisi gibi raporlamak, müşteriye kırık sayfayı sağlam göstermek
       olurdu.
       YAPILACAK: render servisine `page.on('pageerror')` toplayıcısı eklenip
       `services/render/renderClient.js` bunu taşıdığında bu boyut gerçekten
       ölçülebilir hâle gelir. O güne kadar kademe 2 doğrulamaları en iyi
       ihtimalle DEGRADED döner ve bu bilinçli. */
    jsBoyutu.not = 'Render servisi JS hatası bildirmiyor (yalnız html/status/finalUrl); bu boyut ölçülmedi.';
    bulgular.push(bulgu('JS_HATASI_OLCULEMEDI', DURUM.DEGRADED, jsBoyutu.not, { boyutlar: ['jsHatalari'] }));
  }

  /* Ek sinyal: HTTP durum kodu. */
  if (Number.isFinite(sonrakiDurumKodu) && sonrakiDurumKodu >= 400) {
    /* ⚠️ DURUM KODU ZORUNLU BOYUT DEĞİL (bkz. ZORUNLU_BOYUTLAR): bu katmanın
       sözleşmesi belge düzeyinde ve HTTP kapısı teslim katmanında zaten var.
       Verilirse sonucu yalnız KÖTÜLEŞTİREBİLİR, verilmemesi ceza değildir.

       ⚠️⚠️ HATA KODU "BOZULDU" DEĞİL "DEGRADED" (bu depoda tekrar eden hata
       sınıfı): 5xx ya da zaman aşımı çoğu zaman "sayfayı ÖLÇEMEDİK" demek,
       "sayfa BOZULDU" demek değil. BOZULDU geri almayı tetikleyebilir ve
       ölçemediğimiz için sağlam bir sayfayı geri almak gerçek bir zarardır.
       Gelen belgede gerçekten bozulma varsa onu zaten diğer boyutlar
       BOZULDU olarak söylüyor; bu sinyal onların yerine geçmiyor. */
    bulgular.push(bulgu('SAYFA_DURUM_KODU_HATALI', DURUM.DEGRADED,
      `Sayfa ${sonrakiDurumKodu} döndü; bu hâliyle sağlıklı sayılamaz ama bozulduğu da ölçülmedi.`,
      { durumKodu: sonrakiDurumKodu }));
  }

  const boyutlar = { belgeYapisi, kritikOgeler, metinHacmi, betikler, jsHatalari: jsBoyutu };
  /* ⚠️ İki kaynak da genel duruma giriyor: boyut durumları RAPOR yüzeyi
     (operatör hangi boyutun kötü olduğunu görür), bulgular ise KARAR yüzeyi
     (boyuta bağlı olmayan sinyaller de burada, ör. HTTP durum kodu).
     ⚠️⚠️ ÖLÇÜLDÜ: bugün her kötü boyut aynı zamanda bir bulgu ürettiği için
     boyut durumlarını bu hesaptan çıkaran mutasyon davranışı DEĞİŞTİRMİYOR.
     Yine de duruyor, çünkü yarın bulgu üretmeyi unutan bir boyut eklenirse
     sonuç yine kararmalı. Yedeğin ölü koda dönmemesi için bulgular `boyutlar`
     alanıyla etiketli ve "kötü durumdaki her boyut en az bir bulgu üretir"
     kuralının nöbetçisi var (test/sayfa-sagligi.test.js).
     ⚠️⚠️ `'OLCULEMEDI'` burada ELLE DEGRADED'a çevrilmiyor: çevirmek ikinci
     bir eşleme tablosu demekti ve mutasyonda o tablonun silinmesi davranışı
     hiç değiştirmiyordu (ölü yedek). Tanımayı `enKotuDurum` yapıyor ve orası
     doğrudan sınanıyor. */
  const durum = enKotuDurum(
    ...ZORUNLU_BOYUTLAR.map((ad) => boyutlar[ad].durum),
    ...bulgular.map((b) => b.siddet),
  );

  return { durum, boyutlar, bulgular, ozet: saglikOzeti(durum, bulgular) };
}

/** Ölçüm hiç yapılamadığında dönen boş boyut tablosu. */
function bosBoyutlar() {
  return {
    belgeYapisi: { durum: DURUM.DEGRADED, onceki: null, sonraki: null, kayip: [] },
    kritikOgeler: { durum: DURUM.DEGRADED, seciciler: [], onceki: null, sonraki: null, kayip: [], azalan: [], okunamayan: [] },
    metinHacmi: { durum: DURUM.DEGRADED, oncekiUzunluk: null, sonrakiUzunluk: null, dusus: null, dususOrani: null },
    betikler: { durum: DURUM.DEGRADED, onceki: null, sonraki: null, kayipKaynaklar: [] },
    jsHatalari: { durum: 'OLCULEMEDI', hatalar: null, not: 'Sayfa alınamadığı için bakılmadı.' },
  };
}

function saglikOzeti(durum, bulgular) {
  if (durum === DURUM.SAGLIKLI) return 'Sayfa değişiklikten sonra da çalışıyor görünüyor.';
  const kotu = bulgular.filter((b) => b.siddet === DURUM.BOZULDU);
  if (kotu.length) return `Sayfa bozuldu: ${kotu[0].mesaj}`;
  const supheli = bulgular.filter((b) => b.siddet === DURUM.DEGRADED);
  return `Sağlıklı diyemiyoruz: ${supheli.length ? supheli[0].mesaj : 'ölçüm eksik.'}`;
}

/**
 * `degisiklik` nesnesinden "sonraki sayfada görünmesi beklenen" dizeleri çıkarır.
 *
 * ⚠️ İki yol var: çağıran açıkça `beklenen` verir (kesin yol) ya da yama
 *    çıktısındaki `diff` verilir ve eklenen satırlardan türetilir. İkinci yol
 *    kolaydır ama KIRILGANDIR: kanal (WordPress teması, Cloudflare Worker)
 *    satırı yeniden biçimlendirebilir, tırnak stilini değiştirebilir. Kırılma
 *    yönü bilinçli olarak "uygulanmamış sanmak" tarafında; ters yön, kırık bir
 *    değişikliği uygulanmış saymak olurdu.
 */
export function beklenenleriCoz(degisiklik) {
  if (!degisiklik || typeof degisiklik !== 'object') return [];
  const ham = degisiklik.beklenen;
  if (typeof ham === 'string' && ham.trim()) return [[ham.trim()]];
  if (Array.isArray(ham)) {
    /* ⚠️⚠️ İÇ İÇE DİZİ = "SEÇENEKLER" (09-06 denetim bulgusu). Dış dizi HEPSİ
       bulunmalı demek; iç dizi HERHANGİ BİRİ bulunmalı demek.
       Neden gerekti: aynı yazım kanala göre FARKLI biçimde görünüyor.
       WordPress eklentisi ham metni `substr_replace` ile basıyor
       (`<div class='kart' DATA-X=1 role="region">`), Worker ve cheerio ise
       yeniden serileştiriyor (`<div class="kart" data-x="1" role="region">`).
       Tek bir beklenen dize seçmek, DİĞER kanalda doğru uygulanmış bir
       değişikliği "uygulanmamış" saymak demekti; ölçüldü ve öznitelik yazan
       BÜTÜN türler (`GORSEL_LAZY`, `GORSEL_BOYUT`, `ALT_METIN`, ...) canlıda
       hiçbir zaman doğrulanamıyordu. `BOZULDU` bu üründe geri alma sinyali,
       yani doğru çalışan bir düzeltme geri alınabiliyordu.
       ⚠️ Seçenekler AYNI değişikliğin iki yazımı; farklı iki değişikliği
          "biri tutsun yeter" diye yan yana koymak GEVŞETME olurdu ve bu ayrım
          bir nöbetçiyle kilitli. */
    const gruplar = ham
      .map((x) => (Array.isArray(x)
        ? x.map((y) => String(y || '').trim()).filter(Boolean)
        : [String(x || '').trim()].filter(Boolean)))
      .filter((g) => g.length);
    if (gruplar.length) return gruplar;
  }
  if (typeof degisiklik.diff === 'string' && degisiklik.diff.trim()) {
    return degisiklik.diff.split('\n')
      .filter((s) => s.startsWith('+') && !s.startsWith('+++'))
      .map((s) => s.slice(1).trim())
      /* ⚠️ Çok kısa satır eleniyor: `+}` gibi bir satır sayfanın her yerinde
         geçer ve "uygulandı" ölçümünü anlamsızlaştırır. */
      .filter((s) => s.length >= 8)
      .map((s) => [s]);
  }
  return [];
}

/**
 * "Değişiklik gerçekten uygulanmış mı" ölçümü.
 *
 * ⚠️⚠️ VARLIK YETMEZ, ARTIŞ ARANIYOR. Beklenen dize hem öncekinde hem
 *    sonrakinde AYNI sayıda geçiyorsa değişikliğin uygulandığını söyleyemeyiz;
 *    "zaten oradaydı" ile "biz koyduk" ayrı şeyler. Bu durumda SAGLIKLI değil
 *    DEGRADED dönüyoruz.
 */
export function uygulamaOlc({ degisiklik = null, oncekiHtml = null, sonrakiHtml = null } = {}) {
  const bulgular = [];
  const beklenenler = beklenenleriCoz(degisiklik);
  const sonrakiVar = typeof sonrakiHtml === 'string' && sonrakiHtml.length > 0;
  const oncekiVar = typeof oncekiHtml === 'string' && oncekiHtml.length > 0;
  const sayfaAyni = oncekiVar && sonrakiVar && oncekiHtml === sonrakiHtml;

  if (!sonrakiVar) {
    return {
      durum: DURUM.DEGRADED,
      uygulandi: null,
      sayfaAyni,
      beklenenler,
      olcumler: [],
      bulgular: [bulgu('SONRAKI_HTML_ALINAMADI', DURUM.DEGRADED,
        'Değişiklik sonrası sayfa elimizde yok; uygulanıp uygulanmadığı ölçülemedi.')],
    };
  }
  if (!beklenenler.length) {
    /* ⚠️ Beklenti yoksa "uygulandı" da denemez. Sessizce başarılı saymak, hiç
       uygulanmamış bir değişikliği canlı damgalamak olurdu. */
    return {
      durum: DURUM.DEGRADED,
      uygulandi: null,
      sayfaAyni,
      beklenenler,
      olcumler: [],
      bulgular: [bulgu('BEKLENTI_YOK', DURUM.DEGRADED,
        'Değişiklikten ne beklendiği bildirilmedi; uygulanıp uygulanmadığı ölçülemedi.')],
    };
  }

  const olcumler = [];
  let hepsiArtti = true;
  for (const grup of beklenenler) {
    /* ⚠️ Grup içindeki seçenekler AYNI yazımın kanal biçimleri; EN İYİ
       sonuç alınıyor. Hiçbiri artmadıysa grup düşüyor. */
    const adaylar = grup.map((b) => ({
      beklenen: b,
      sonraki: gecisSayisi(sonrakiHtml, b),
      onceki: oncekiVar ? gecisSayisi(oncekiHtml, b) : null,
    }));
    const artan = adaylar.find((a) => a.sonraki > 0 && a.onceki !== null && a.sonraki > a.onceki);
    const gorunen = artan || adaylar.find((a) => a.sonraki > 0) || adaylar[0];

    const olcum = {
      beklenen: gorunen.beklenen,
      /* ⚠️ Seçenekler gizlenmiyor: hangi biçimlerin arandığı raporda kalsın. */
      secenekler: grup,
      onceki: gorunen.onceki,
      sonraki: gorunen.sonraki,
      durum: DURUM.SAGLIKLI,
    };
    if (artan) {
      olcumler.push(olcum);
      continue;
    }
    if (gorunen.sonraki === 0) {
      olcum.durum = DURUM.BOZULDU;
      hepsiArtti = false;
      bulgular.push(bulgu('DEGISIKLIK_UYGULANMAMIS', DURUM.BOZULDU,
        `Beklenen içerik sayfada yok: ${gorunen.beklenen.slice(0, 120)}`, { beklenen: gorunen.beklenen, secenekler: grup }));
    } else if (gorunen.onceki === null) {
      olcum.durum = DURUM.DEGRADED;
      hepsiArtti = false;
      bulgular.push(bulgu('ONCEKI_HTML_YOK', DURUM.DEGRADED,
        'Değişiklik öncesi sayfa elimizde yok; içerik zaten orada mıydı ayırt edilemedi.', { beklenen: gorunen.beklenen }));
    } else {
      olcum.durum = DURUM.DEGRADED;
      hepsiArtti = false;
      bulgular.push(bulgu('UYGULAMA_AYIRT_EDILEMEDI', DURUM.DEGRADED,
        `Beklenen içerik sayfada var ama öncesinde de vardı (${gorunen.onceki} > ${gorunen.sonraki}); bizim yazdığımızı söyleyemeyiz.`,
        { beklenen: gorunen.beklenen, onceki: gorunen.onceki, sonraki: gorunen.sonraki }));
    }
    olcumler.push(olcum);
  }

  const durum = enKotuDurum(...olcumler.map((o) => o.durum));
  return { durum, uygulandi: durum === DURUM.SAGLIKLI ? true : (hepsiArtti ? null : false), sayfaAyni, beklenenler, olcumler, bulgular };
}

/**
 * Kademeyi güvenli çözer.
 *
 * ⚠️⚠️ `Number(null)`, `Number('')` ve `Number(false)` SIFIR veriyor, sıfır da
 *    EN SIĞ kademe (yalnız ekleyen). Boş bir alanın sessizce "en sığ doğrulama"
 *    seçmesi, sayfayı bozabilecek bir değişikliğin etiket kontrolüyle geçmesi
 *    demekti. O yüzden tür açıkça denetleniyor.
 *
 * ⚠️ `POLITIKA[kademe]` doğrudan indekslenmiyor: `POLITIKA['toString']` gibi
 *    bir anahtar prototipten bir fonksiyon döndürüp doğru gibi görünürdü.
 */
function kademeCoz(kademe) {
  if (typeof kademe === 'number' && Number.isInteger(kademe) && KADEMELER.includes(kademe)) return kademe;
  if (typeof kademe === 'string' && /^\d+$/.test(kademe) && KADEMELER.includes(Number(kademe))) return Number(kademe);
  return null;
}

/**
 * DEĞİŞİKLİK DOĞRULAMASI: kademeye göre doğrulama derinliği.
 *
 * ⚠️⚠️ DERİNLİK BURADA KARAR VERİLMİYOR, `risk.js` OKUNUYOR. Kademe
 *    politikasının ikinci bir kopyasını buraya yazmak, iki tablonun zamanla
 *    ayrışması ve kademe 2'nin bir gün sessizce sığ doğrulamaya düşmesi
 *    demekti.
 *
 * ⚠️⚠️ KADEME 0 ve 1'DE TAM SAĞLIK ÖLÇÜMÜ ÇALIŞMIYOR ve bu bir eksik DEĞİL,
 *    sözleşme. `risk.js` o kademeler için "yanlış olsa bile sayfayı bozmaz"
 *    diyor; oraya JS hatası zorunluluğu koymak, kıramayacak bir değişikliği
 *    ölçemediğimiz bir boyut yüzünden sonsuza dek DEGRADED'da tutardı.
 *
 * ⚠️⚠️ BİLİNMEYEN KADEME EN DERİN ÖLÇÜME DÜŞÜYOR, en sığa değil. Ters yön,
 *    tanımsız bir girdiyle sayfa sağlığı sorusunu atlatmanın yolu olurdu.
 */
export function degisiklikDogrula({
  degisiklik = null,
  oncekiHtml = null,
  sonrakiHtml = null,
  kademe = null,
  kritikSeciciler = null,
  jsHatalari = null,
  sonrakiDurumKodu = null,
} = {}) {
  const bulgular = [];
  let cozulen = kademeCoz(kademe);

  if (cozulen === null && degisiklik && degisiklik.tur) {
    try {
      cozulen = turKademesi(degisiklik.tur);
    } catch {
      /* ⚠️ Bilinmeyen tür burada FIRLATMIYOR: doğrulama katmanının patlaması,
         kuyruk işini yeniden denetip iş başındaki yan etkileri tekrarlatırdı.
         Bilinmezlik bir SONUÇ olarak raporlanıyor. */
      cozulen = null;
    }
  }

  let derinlik;
  if (cozulen === null) {
    derinlik = DERINLIK.SAYFA_CALISIYOR;
    bulgular.push(bulgu('BILINMEYEN_KADEME', DURUM.DEGRADED,
      'Değişikliğin risk kademesi bilinmiyor; en derin ölçüm çalıştırıldı ve sonuç sağlıklı sayılmadı.'));
  } else {
    derinlik = POLITIKA[cozulen].canliDogrulama;
  }

  const uygulama = uygulamaOlc({ degisiklik, oncekiHtml, sonrakiHtml });
  bulgular.push(...uygulama.bulgular);

  let saglik = null;
  if (derinlik === DERINLIK.SAYFA_CALISIYOR) {
    saglik = saglikOlc({ oncekiHtml, sonrakiHtml, kritikSeciciler, jsHatalari, sonrakiDurumKodu });
    bulgular.push(...saglik.bulgular);
  }

  const durum = enKotuDurum(uygulama.durum, saglik ? saglik.durum : null, ...bulgular.map((b) => b.siddet));

  return {
    durum,
    derinlik,
    kademe: cozulen,
    uygulama,
    saglik,
    bulgular,
    ozet: dogrulamaOzeti({ durum, derinlik, uygulama, bulgular }),
  };
}

function dogrulamaOzeti({ durum, derinlik, uygulama, bulgular }) {
  if (durum === DURUM.SAGLIKLI) {
    return derinlik === DERINLIK.SAYFA_CALISIYOR
      ? 'Değişiklik canlıda görünüyor ve sayfa hâlâ çalışıyor.'
      : 'Değişiklik canlıda görünüyor.';
  }
  const kotu = bulgular.find((b) => b.siddet === DURUM.BOZULDU);
  if (kotu) {
    if (uygulama.sayfaAyni && kotu.kod === 'DEGISIKLIK_UYGULANMAMIS') {
      return 'Sayfa değişiklikten önceki hâliyle birebir aynı; değişiklik uygulanmamış.';
    }
    return kotu.mesaj;
  }
  const supheli = bulgular.find((b) => b.siddet === DURUM.DEGRADED);
  return `Sağlıklı diyemiyoruz: ${supheli ? supheli.mesaj : 'ölçüm eksik.'}`;
}

/**
 * ENJEKTE EDİLEBİLİR GETİRİCİ İLE DOĞRULAMA.
 *
 * ⚠️⚠️ GETİRİCİ ZORUNLU VE VARSAYILANI YOK. Buraya bir varsayılan istemci
 *    koymak, bu dosyaya ağ yolu açmak olurdu; `services/ssrfGuard.js` dışında
 *    ikinci bir dış istek yüzeyi istemiyoruz. Getirici verilmezse ağ
 *    DENENMİYOR, sonuç DEGRADED dönüyor.
 *
 * ⚠️⚠️ SAĞLAYICI HATASI YUTULMUYOR. Getirici (render servisi, safeGet) bir
 *    isteği reddederse hatanın KENDİ kodu ve mesajı sonuçta `saglayiciHatasi`
 *    olarak taşınıyor. Bu dosya kayıt tutmuyor (saf çekirdek); ÇAĞIRAN bu alanı
 *    olduğu gibi loglamak zorunda, yoksa arıza yanlış katmanda aranır.
 *
 * @param {object} p
 * @param {string} p.url Getiriciye verilecek adres.
 * @param {Function} p.getirici `(url) => string | { html, status, jsHatalari }`
 */
export async function degisiklikDogrulaCanli({
  url = null,
  getirici = null,
  degisiklik = null,
  oncekiHtml = null,
  kademe = null,
  kritikSeciciler = null,
} = {}) {
  if (typeof getirici !== 'function') {
    return {
      durum: DURUM.DEGRADED,
      derinlik: null,
      kademe: kademeCoz(kademe),
      uygulama: null,
      saglik: null,
      saglayiciHatasi: null,
      bulgular: [bulgu('GETIRICI_YOK', DURUM.DEGRADED,
        'Sayfayı getirecek işlev verilmedi; doğrulama yapılmadı.')],
      ozet: 'Sayfa getirilemediği için doğrulama yapılmadı.',
    };
  }

  let cevap;
  try {
    cevap = await getirici(url);
  } catch (err) {
    const saglayiciHatasi = {
      kod: err?.code ?? err?.errorCode ?? null,
      durumKodu: err?.status ?? err?.response?.status ?? null,
      mesaj: err?.message ? String(err.message) : 'bilinmeyen hata',
    };
    return {
      durum: DURUM.DEGRADED,
      derinlik: null,
      kademe: kademeCoz(kademe),
      uygulama: null,
      saglik: null,
      saglayiciHatasi,
      bulgular: [bulgu('SAYFA_ALINAMADI', DURUM.DEGRADED,
        `Sayfa getirilemedi (${saglayiciHatasi.kod || 'kod yok'}): ${saglayiciHatasi.mesaj}`, { saglayiciHatasi })],
      ozet: `Sayfa getirilemedi, doğrulama yapılamadı: ${saglayiciHatasi.mesaj}`,
    };
  }

  const nesne = cevap && typeof cevap === 'object';
  const sonrakiHtml = typeof cevap === 'string' ? cevap : (nesne && typeof cevap.html === 'string' ? cevap.html : null);
  const sonrakiDurumKodu = nesne && Number.isFinite(cevap.status) ? cevap.status : null;
  /* ⚠️ `jsHatalari` YOKSA `null` KALIYOR, boş diziye çevrilmiyor. Boş dizi
     "ölçtük, hata yok" demek; bugün render servisi bu alanı hiç göndermiyor ve
     onu boş diziye çevirmek, ölçmediğimiz bir şeyi temiz raporlamak olurdu. */
  const jsHatalari = nesne && Array.isArray(cevap.jsHatalari) ? cevap.jsHatalari : null;

  const sonuc = degisiklikDogrula({
    degisiklik, oncekiHtml, sonrakiHtml, kademe, kritikSeciciler, jsHatalari, sonrakiDurumKodu,
  });
  return { ...sonuc, saglayiciHatasi: null };
}

export default {
  DURUM,
  DERINLIK,
  ESIKLER,
  ZORUNLU_BOYUTLAR,
  VARSAYILAN_KRITIK_SECICILER,
  enKotuDurum,
  govdeMetni,
  belgeIskeleti,
  betikOzeti,
  seciciSayimi,
  beklenenleriCoz,
  uygulamaOlc,
  saglikOlc,
  degisiklikDogrula,
  degisiklikDogrulaCanli,
};
