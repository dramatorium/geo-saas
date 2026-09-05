/**
 * KOD DEĞİŞİKLİĞİ RİSK KADEMELERİ: bu dosyanın tamamı bir GÜVENLİK SÖZLEŞMESİ.
 *
 * ⚠️⚠️⚠️ BU İŞ ÖNCEKİ HER ŞEYDEN FARKLI RİSKLİ. Bugüne kadar müşterinin sitesine
 *    yazdığımız her şey ETKİSİZ malzemeydi: JSON-LD, meta etiketi, llms.txt.
 *    Yanlış olsalar bile sayfayı BOZMUYORLAR. Kod değişikliği bozar. Bu yüzden
 *    doğrulama "hızlandı mı" değil, önce "SAYFA HÂLÂ ÇALIŞIYOR MU" sorusunu
 *    sormak zorunda.
 *
 * ⚠️⚠️ KADEMELER KOZMETİK DEĞİL, KAPI. Her kademenin onay ve geri alma
 *    politikası farklı ve bu politika koda gömülü; "kullanıcı ayarından
 *    kapatılabilir" bir şey değil.
 *
 * ⚠️ KANALLAR EŞİT GÜÇTE DEĞİL. Bir değişikliğin uygulanabilirliği yalnız
 *    riskine değil, hangi kanaldan yazılacağına da bağlı:
 *      · Cloudflare Worker  → HTMLRewriter, HER öğeye dokunabilir (gövde dahil)
 *      · WordPress eklentisi → `wp_head` + başlık HER ZAMAN; gövde ise 1.15.0
 *                              ile geldi ama VARSAYILAN KAPALI, müşteriye bağlı
 *      · Manuel               → otomatik yazma yok, kullanıcı elle uygular
 *    Bir kademe "uygulanabilir" demek, o kanalda uygulanabilir demek DEĞİLDİR.
 *    Ayrıntı ve üçüncü yanıt ("bilinmiyor") için `KANAL_GUCU` başlığına bak.
 */

/**
 * Risk kademeleri.
 *
 * ⚠️ Sayılar sıralı ve anlamlı: büyük numara daha çok şeyi bozabilir.
 */
export const KADEME = Object.freeze({
  /**
   * 0: YALNIZ EKLEYEN, KIRAMAZ.
   * Var olan hiçbir şeyi değiştirmiyor, yalnız ekliyor. Yanlış olsa bile sayfa
   * çalışmaya devam eder (en kötü ihtimalle işe yaramaz bir satır kalır).
   * Örnek: `preconnect`, LCP `preload`, `font-display`, eksik `alt` eklemek.
   */
  EKLEYEN: 0,
  /**
   * 1: DÜŞÜK, ÖĞE BAZINDA GERİ ALINABİLİR.
   * Var olan bir öğenin özniteliğini değiştiriyor ama öğeyi taşımıyor,
   * silmiyor, çalışma sırasını bozmuyor. Yanlışsa o ÖĞE bozulur, sayfa değil.
   * Örnek: `loading="lazy"`, `decoding="async"`, `width`/`height`, `<div>`→`<nav>`.
   */
  OGE: 1,
  /**
   * 2: GERÇEK RİSK, SAYFAYI BOZABİLİR.
   * Çalışma sırasını, betik yürütmesini ya da belge yapısını değiştiriyor.
   * Yanlışsa SAYFA ÇALIŞMAZ.
   * Örnek: script'lere `defer`, kullanılmayan CSS'i atmak, DOM'da öğe taşımak.
   */
  YURUTME: 2,
});

/** Geçerli kademeler. */
export const KADEMELER = Object.freeze([KADEME.EKLEYEN, KADEME.OGE, KADEME.YURUTME]);

/**
 * Kademe politikaları.
 *
 * ⚠️⚠️ `insanOnayi` KADEME 2'DE ZORUNLU ve bu kapatılamaz. Görev tanımının
 *    değişmez maddesi dış dünyaya çıkan işlemde açık insan yetkisi istiyor;
 *    sayfayı bozabilecek bir değişiklik bunun en keskin hâli.
 *
 * ⚠️ `topluUygulanabilir` yalnız kademe 0'da true: bir batch içinde kırk
 *    değişiklik basıp sayfa bozulduğunda hangisinin bozduğunu bulmak,
 *    kırılamayan değişikliklerde gereksiz; kırılabilenlerde ise ŞART.
 */
export const POLITIKA = Object.freeze({
  [KADEME.EKLEYEN]: Object.freeze({
    ad: 'Yalnız ekleyen',
    aciklama: 'Var olan hiçbir şeyi değiştirmez; yanlış olsa bile sayfayı bozmaz.',
    insanOnayi: false,
    topluUygulanabilir: true,
    /* ⚠️ Kademe 0 bile geri alınabilir olmak ZORUNDA: "bozmaz" demek
       "kalıcı olsun" demek değil. */
    geriAlinabilir: true,
    canliDogrulama: 'ETIKET_YERINDE',
  }),
  [KADEME.OGE]: Object.freeze({
    ad: 'Öğe bazında',
    aciklama: 'Bir öğenin özniteliğini değiştirir; yanlışsa o öğe bozulur, sayfa değil.',
    insanOnayi: false,
    /* ⚠️ TOPLU UYGULANMIYOR: yanlış giden öğeyi tek tek geri alabilmek için
       her değişiklik ayrı işaretli olmalı. */
    topluUygulanabilir: false,
    geriAlinabilir: true,
    canliDogrulama: 'ETIKET_YERINDE',
  }),
  [KADEME.YURUTME]: Object.freeze({
    ad: 'Yürütmeye dokunan',
    aciklama: 'Betik sırasını ya da belge yapısını değiştirir; yanlışsa sayfa çalışmaz.',
    /* ⚠️⚠️ KAPATILAMAZ. */
    insanOnayi: true,
    topluUygulanabilir: false,
    geriAlinabilir: true,
    /* ⚠️⚠️ "ETİKET YERİNDE" YETMEZ. Sayfanın hâlâ çalıştığı sorulmalı:
       JS hatası var mı, kritik öğeler duruyor mu. */
    canliDogrulama: 'SAYFA_CALISIYOR',
  }),
});

/**
 * Değişiklik türleri ve sabit kademeleri.
 *
 * ⚠️⚠️ HER TÜR NESNESİ AYRI AYRI DONDURULUYOR, YALNIZ DIŞ NESNE DEĞİL.
 *    `Object.freeze` SIĞ: dış tabloyu dondurmak iç nesneleri korumuyordu ve
 *    tek bir `TURLER.SCRIPT_DEFER.kademe = 0` ataması hem insan onayını
 *    kaldırıyor hem türü toplu uygulanabilir yapıyordu. Ölçüldü (2026-09-06):
 *    müdahaleden sonra `turKademesi('SCRIPT_DEFER')` 0, `insanOnayi` false.
 *    Bu dosyanın kendi başlığı "kademeler kapı, kullanıcı ayarından
 *    kapatılabilir bir şey değil" diyor; sığ dondurma o cümleyi yalanlıyordu.
 */
export const TURLER = Object.freeze(Object.fromEntries(Object.entries({
  IC_BAGLANTI: { kod: 'IC_BAGLANTI', kademe: KADEME.EKLEYEN, ad: 'İç bağlantı ekleme' },
  ALT_METIN: { kod: 'ALT_METIN', kademe: KADEME.EKLEYEN, ad: 'Görsel alt metni' },
  PRECONNECT: { kod: 'PRECONNECT', kademe: KADEME.EKLEYEN, ad: 'Bağlantı ön ısıtma' },
  LCP_PRELOAD: { kod: 'LCP_PRELOAD', kademe: KADEME.EKLEYEN, ad: 'İlk görselin ön yüklenmesi' },

  GORSEL_LAZY: { kod: 'GORSEL_LAZY', kademe: KADEME.OGE, ad: 'Görselin geç yüklenmesi' },
  GORSEL_BOYUT: { kod: 'GORSEL_BOYUT', kademe: KADEME.OGE, ad: 'Görsel en/boy bilgisi' },
  ANLAMLI_ETIKET: { kod: 'ANLAMLI_ETIKET', kademe: KADEME.OGE, ad: 'Anlamlı HTML etiketi' },
  BASLIK_HIYERARSISI: { kod: 'BASLIK_HIYERARSISI', kademe: KADEME.OGE, ad: 'Başlık düzeyi' },
  DIL_ETIKETI: { kod: 'DIL_ETIKETI', kademe: KADEME.OGE, ad: 'Sayfa dili' },
  BOZUK_ISARETLEME: { kod: 'BOZUK_ISARETLEME', kademe: KADEME.OGE, ad: 'Bozuk işaretleme onarımı' },

  SCRIPT_DEFER: { kod: 'SCRIPT_DEFER', kademe: KADEME.YURUTME, ad: 'Betiğin ertelenmesi' },
  OGE_TASIMA: { kod: 'OGE_TASIMA', kademe: KADEME.YURUTME, ad: 'Öğenin taşınması' },
}).map(([k, v]) => [k, Object.freeze(v)])));

/**
 * Bir türün kademesini verir; bilinmeyen tür sessizce geçmez.
 *
 * ⚠️⚠️ `Object.hasOwn` KULLANILIYOR, DÜZ `TURLER[tur]` DEĞİL. Nesne düz sözlük
 *    olduğu için `TURLER['constructor']` prototipten DOLU bir değer dönüyordu;
 *    o değerin `kademe` alanı yok, yani fonksiyon `undefined` döndürüp
 *    sessizce geçiyordu. Kademesi tanımsız bir değişiklik ise onay kapısını
 *    hiç görmez. Kendi nöbetçisi yakaladı; dışarıdan gelen bir tür adı
 *    (istek gövdesi, kuyruk işi) bu yola girebiliyor.
 */
export function turKademesi(tur) {
  const t = typeof tur === 'string' && Object.hasOwn(TURLER, tur) ? TURLER[tur] : null;
  if (!t) throw new Error(`Bilinmeyen değişiklik türü: ${tur}`);
  /* ⚠️⚠️ DÖNEN KADEME DE DOĞRULANIYOR. Tabloda bulunmak yetmiyor: kademesi
     sözlük dışı bir tür (elle eklenmiş, yanlış yazılmış ya da bozulmuş)
     `POLITIKA[undefined]` üretiyordu ve o da `undefined`. Politikası olmayan
     bir değişiklik, onay kapısını "kapı yok" diye geçerdi. */
  if (!KADEMELER.includes(t.kademe)) {
    throw new Error(`Geçersiz kademe (${t.kademe}) taşıyan tür: ${tur}`);
  }
  return t.kademe;
}

/**
 * Bir türün politikası.
 *
 * ⚠️⚠️ ÜÇÜNCÜ ARAMA DA `Object.hasOwn` İLE KAPALI. Tür ve kanal aramaları
 *    kapatılmıştı ama BU açık kalmıştı ve prototip alanı buradan da dolu
 *    dönüyordu: `POLITIKA['constructor']` → `Object` (truthy), `.insanOnayi`
 *    → `undefined` (falsy), yani onay kapısı AÇILIYORDU. Denetçi ölçtü.
 *    Aynı sınıfın üç kapısı vardı; ikisini kapatıp üçüncüsünü bırakmak,
 *    hiçbirini kapatmamakla neredeyse aynı şey.
 */
export function turPolitikasi(tur) {
  const kademe = turKademesi(tur);
  if (!Object.hasOwn(POLITIKA, kademe)) {
    throw new Error(`Kademenin politikası yok: ${kademe}`);
  }
  return POLITIKA[kademe];
}

/**
 * Kanalların yazma gücü.
 *
 * ⚠️⚠️ ÖLÇÜLDÜ, VARSAYILMADI (2026-08-29 ölçümü, 2026-09-06'da YENİLENDİ):
 *    · `workers/geo-inject-worker.js` HTMLRewriter kullanıyor → gövdeye
 *      dokunabilir.
 *    · `wp-plugin/.../includes/govde-yazici.php` 1.15.0'da eklendi: eklenti
 *      artık `ob_start` ile tüm belgeyi tamponlayabiliyor. ⚠️ AMA VARSAYILAN
 *      KAPALI (`apply_body = '0'`), yani gövde gücü KOŞULLU.
 *    · Manuel/Edge → otomatik yazma yok.
 *
 * ⚠️⚠️ ESKİ ÖLÇÜM BURADA YANLIŞA DÖNMÜŞTÜ. Bu dosya 2026-08-29'da "eklenti
 *    gövdeye yazamıyor" diyordu ve o gün doğruydu; aynı gün içinde gövde
 *    yazıcısı yazılınca sözleşme sessizce yalancı hâle geldi. Bu depoda dört
 *    kez yakalanan "kod pakette var ≠ kod çağrılıyor" sınıfının tersi:
 *    ÖLÇÜM PAKETTE VAR AMA ARTIK GEÇERLİ DEĞİL. Kanal yeteneği değiştiğinde
 *    burası da değişmek zorunda ve bir nöbetçi bunu eklenti sürümüne bağlıyor.
 */
export const KANAL_GUCU = Object.freeze({
  EDGE: Object.freeze({ head: true, govde: true, govdeKosullu: false, kosul: null, not: null }),
  WORDPRESS: Object.freeze({
    head: true,
    /* ⚠️⚠️ VARSAYILAN DEĞER `false` ve bu bilerek: eklenti YETENEĞE sahip ama
       müşteri açmadıkça gövdeye yazmıyor. Yeteneği "açık" saymak, sunucunun
       uyguladığını sandığı bir değişikliğin hiç uygulanmaması demekti. */
    govde: false,
    govdeKosullu: true,
    kosul: 'apply_body',
    not: 'Eklentide gövde yazımı var (1.15.0+) ama varsayılan KAPALI; müşteri WordPress panelinden açmadan gövdeye yazılmıyor.',
  }),
  MANUAL: Object.freeze({
    head: false,
    govde: false,
    govdeKosullu: false,
    kosul: null,
    not: 'Bu kanalda otomatik yazma yok; değişiklikler dışa aktarılıp elle uygulanır.',
  }),
});

/**
 * Bu değişiklik bu kanaldan uygulanabilir mi.
 *
 * ⚠️⚠️ "UYGULANAMAZ" BİR HATA DEĞİL, BİR DURUM ve sebebi söyleniyor. Sessizce
 *    atlamak, kullanıcının uygulandığını sanması demek olurdu.
 *
 * ⚠️⚠️ ÜÇÜNCÜ BİR YANIT VAR: BİLİNMİYOR. WordPress eklentisi `apply_body`
 *    ayarını sunucuya BİLDİRMİYOR (ölçüldü: eklentinin sunucuya gönderdiği
 *    hiçbir gövdede bu alan yok). Yani kanalın gövdeye yazıp yazamayacağını
 *    çağıran söylemedikçe BİLMİYORUZ ve bilmemek "evet" değildir. Bu üründeki
 *    ölçüm dürüstlüğü doktrininin aynısı: `null` ≠ `0`, "ölçemedik" ≠ "yok".
 *
 * @param {{tur:string, hedef:'head'|'govde', kanal:string, govdeAcik?:boolean|null}} p
 *        `govdeAcik`: koşullu kanallarda müşterinin ayarı. `null`/verilmezse
 *        cevap `bilinmiyor: true` döner.
 * @returns {{uygulanabilir:boolean, bilinmiyor:boolean, sebep:string|null}}
 */
export function kanaldaUygulanabilir({ tur, hedef, kanal, govdeAcik = null } = {}) {
  turKademesi(tur);
  /* ⚠️ Tür aramasındaki prototip açığının aynısı burada da vardı. */
  const g = typeof kanal === 'string' && Object.hasOwn(KANAL_GUCU, kanal) ? KANAL_GUCU[kanal] : null;
  if (!g) return { uygulanabilir: false, bilinmiyor: false, sebep: `Bilinmeyen kanal: ${kanal}` };
  if (hedef !== 'head' && hedef !== 'govde') {
    return { uygulanabilir: false, bilinmiyor: false, sebep: `Bilinmeyen hedef: ${hedef}` };
  }

  /* ⚠️ KOŞULLU KANAL YOLU. Yalnız gövde için geçerli; `head` yazımı eklentide
     kurulumdan beri var ve ayara bağlı değil. */
  if (hedef === 'govde' && g.govdeKosullu) {
    if (govdeAcik === true) return { uygulanabilir: true, bilinmiyor: false, sebep: null };
    if (govdeAcik === false) {
      return { uygulanabilir: false, bilinmiyor: false, sebep: `${kanal} kanalında gövde yazımı kapalı (${g.kosul}).` };
    }
    return {
      uygulanabilir: false,
      bilinmiyor: true,
      sebep: `${kanal} kanalında gövde yazımının açık olup olmadığını bilmiyoruz (${g.kosul} sunucuya bildirilmiyor).`,
    };
  }

  if (g[hedef]) return { uygulanabilir: true, bilinmiyor: false, sebep: null };
  return { uygulanabilir: false, bilinmiyor: false, sebep: g.not || `${kanal} kanalı ${hedef} bölümüne yazamıyor.` };
}

export default { KADEME, KADEMELER, POLITIKA, TURLER, turKademesi, turPolitikasi, KANAL_GUCU, kanaldaUygulanabilir };
