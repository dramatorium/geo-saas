/**
 * İÇ BAĞLANTI DÖNÜŞTÜRÜCÜSÜ: motorun ZATEN ÖLÇTÜĞÜ fırsatı sayfaya yazar.
 *
 * ⚠️⚠️ NEDEN BU İLK DÖNÜŞTÜRÜCÜ (ölçüldü, 2026-09-06): C++ site graph motoru
 *    `internalLinkOpportunities` alanını üretiyor ve `siteGraphService.js:308`
 *    onu `AnalysisRun.metrics` içine YAZIYOR, ama depoda o alanı OKUYAN TEK BİR
 *    YER YOKTU (grep ile ölçüldü: yalnız yazan satır ve sözleşme testi geçiyor).
 *    Yani "hangi sayfa hangisine bağlanmalı" sorusunun cevabı hesaplanıp
 *    kullanılmıyordu; eksik olan tek şey onu sayfaya yazmaktı.
 *
 * ⚠️⚠️ ÇAPA METNİ UYDURULMUYOR. Bağlantı metni sayfada ZATEN GEÇEN bir
 *    ifadeden, sayfanın kendi yazımıyla KESİLİP alınıyor (`metin.slice`),
 *    aday ifadeden kopyalanmıyor. Aradaki fark büyük/küçük harf ve satır sonu:
 *    adayı yazmak, sayfada geçmeyen bir ifadeyi geçiyormuş gibi göstermek,
 *    yani olmayan bir vaat yaratmak olurdu. Aday sayfada bulunamıyorsa fırsat
 *    ATLANIYOR.
 *
 * ⚠️⚠️ AYNI HEDEFE İKİNCİ BAĞLANTI YOK. Sayfada o hedefe zaten bir bağlantı
 *    varsa (bizim eklediğimiz ya da müşterinin kendi yazdığı) fırsat atlanıyor.
 *    İkinci bağlantı ne SEO ne GEO tarafında ek değer üretiyor, üstelik aynı
 *    koşum iki kez dönerse sayfa bağlantı çöplüğüne dönerdi.
 *
 * ⚠️⚠️ SAYFA BAŞINA TAVAN VAR. Aşırı iç bağlantı bir spam sinyali; motorun
 *    ürettiği ondan fazla fırsatın hepsini basmak sayfayı düzeltmez, bozar.
 *    Tavanı aşan fırsatlar SESSİZCE YUTULMUYOR, sebebiyle sayılıyor.
 *
 * ⚠️ SAF VE AĞSIZ. Veritabanı okuması burada YOK: fırsat listesi ve hedef
 *    sayfa bilgisi dışarıdan enjekte ediliyor. Bu, deponun her yerindeki
 *    "modül mock'u değil bağımlılık enjeksiyonu" desenine uyuyor ve bu modülün
 *    şemadan bağımsız kalmasını sağlıyor.
 *
 * ⚠️ BAĞLANTI VERİSİ OLMAYAN KOŞUMDAN ÜRETİM YAPILMAZ. `siteGraphService`
 *    `linkDataAvailable` false olduğunda `internalLinkOpportunities` alanına
 *    bilerek `null` yazıyor: kenarsız bir grafikte "zaten bağlı" süzgeci hiç
 *    çalışamadığı için her çift sahte bir fırsat gibi görünüyor. O yüzden
 *    `firsatlar` null geldiğinde burada da hiçbir şey üretilmiyor.
 */

import { canonicalUrlKey } from '../studio/urlKey.js';
import { TURLER } from './risk.js';
import { belgeAyristir, guvenliMetinDugumleri, metinSarmalaDegisikligi } from './govde.js';

/**
 * Sayfa başına eklenebilecek en fazla iç bağlantı.
 *
 * ⚠️ 3 SEÇİLDİ: motor tek sayfa için onlarca fırsat üretebiliyor (golden
 *    fixture'da 5 sayfalık sitede 11 fırsat var). Üçten fazlası, insanın
 *    yazmayacağı bir yoğunluk.
 */
export const SAYFA_BASI_TAVAN = 3;

/** Çapa metninin kabul edilebilir uzunluk aralığı (karakter). */
export const EN_AZ_CAPA = 4;
export const EN_FAZLA_CAPA = 60;

/**
 * İçine bağlantı SOKULMAYACAK atalar.
 *
 * ⚠️⚠️ `a` ve `button` YAPISAL ZORUNLULUK: `<a>` içine `<a>` koymak geçersiz
 *    HTML ve tarayıcı belgeyi yeniden kurgulayarak düzeltiyor, yani sayfanın
 *    yapısı bizim beklediğimizden farklı çıkıyor.
 * ⚠️ Başlık etiketleri (h1..h6) DIŞARIDA: başlığa bağlantı koymak hem görsel
 *    olarak yanlış hem de başlığın anlamsal ağırlığını bölüyor.
 * ⚠️ `nav` dışarıda: menü zaten bağlantı listesi, oraya cümle içi bağlantı
 *    eklemek anlamsız.
 * ⚠️ `code`/`pre`/`kbd`/`samp` dışarıda: kod örneğinin içine bağlantı sokmak
 *    örneği bozar.
 * ⚠️ `script`/`style`/`textarea`/`title` burada YOK çünkü çekirdek
 *    (`govde.js` HAM_METIN_ETIKETLERI) onları zaten koşulsuz kapatıyor; bu
 *    liste onların YERİNE değil ÜSTÜNE geçiyor.
 */
export const YASAK_ATALAR = Object.freeze([
  'a', 'button', 'nav', 'code', 'pre', 'kbd', 'samp', 'var',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'label', 'select', 'option', 'figcaption', 'abbr',
]);

/** Fırsatın neden atlandığı. */
export const ATLAMA_SEBEBI = Object.freeze({
  FIRSAT_VERISI_YOK: 'FIRSAT_VERISI_YOK',
  BOS_KAYNAK: 'BOS_KAYNAK',
  BASKA_SAYFANIN_FIRSATI: 'BASKA_SAYFANIN_FIRSATI',
  HEDEF_BELGE_YOK: 'HEDEF_BELGE_YOK',
  HEDEF_ADRESI_YOK: 'HEDEF_ADRESI_YOK',
  KENDINE_BAGLANTI: 'KENDINE_BAGLANTI',
  HEDEFE_ZATEN_BAGLI: 'HEDEFE_ZATEN_BAGLI',
  CAPA_ADAYI_YOK: 'CAPA_ADAYI_YOK',
  CAPA_METNI_SAYFADA_YOK: 'CAPA_METNI_SAYFADA_YOK',
  METIN_DUGUMU_KULLANILDI: 'METIN_DUGUMU_KULLANILDI',
  TAVAN_DOLDU: 'TAVAN_DOLDU',
});

/**
 * Harf/rakam sınırı denetimi (Türkçe harfler dâhil).
 *
 * ⚠️⚠️ `\p{M}` ŞART (09-06 denetim bulgusu, ÖLÇÜLDÜ). Birleşen işaretler
 *    (`U+0327` gibi) harf sayılmıyordu ve NFD biçiminde servis edilen metinde
 *    kelime sınırı DELİNİYORDU: "boyaçatılım" (ç = c + birleşen sedil)
 *    içinde "atılım" ifadesi kelime başı sanılıyor ve çapa KELİMENİN
 *    ORTASINDAN kesiliyordu. Sonuç, müşterinin cümlesinin bozulması:
 *      boyaç<a href="...">atılım</a> alaninda ...
 *    Aynı cümle NFC iken kapı doğru çalışıyordu, yani hata yalnız NFD
 *    kaynaklarda (macOS'tan gelen içerik, bazı CMS'ler) ortaya çıkıyordu.
 *    Uzunluk değişmediği için iki sağlık kapısı da `SAGLIKLI` diyordu.
 */
const HARF_YA_DA_RAKAM = /[\p{L}\p{N}\p{M}_]/u;

/**
 * Bir konumdaki KOD NOKTASINI okur (kod birimini değil).
 *
 * ⚠️⚠️ `kucuk[i]` TEK KOD BİRİMİ döndürüyor ve astral harflerde (`𝐀` gibi)
 *    bu bir VEKİL yarısı; vekil yarısı `\p{L}` ile eşleşmediği için sınır
 *    kapısı açılıyor ve çapa yine kelimenin ortasından kesiliyordu (ölçüldü:
 *    `𝐀yalıtım` -> `𝐀<a>yalıtım</a>`).
 *
 * ⚠️ Uzunluk hizası BOZULMUYOR: yalnız OKUMA kod noktası bazlı, kesme
 *    (`slice`) hâlâ kod birimi indeksiyle yapılıyor. `kucultHizali` disiplini
 *    aynen geçerli.
 */
function kodNoktasi(metin, i) {
  if (i < 0 || i >= metin.length) return '';
  const kod = metin.codePointAt(i);
  return kod === undefined ? '' : String.fromCodePoint(kod);
}

/** Soldaki komşu kod noktası (vekil çiftinin BAŞINI bulur). */
function solKomsu(metin, bas) {
  if (bas <= 0) return '';
  const oncekiBirim = metin.charCodeAt(bas - 1);
  /* Düşük vekil ise bir karakter daha geri gidip çifti birlikte oku. */
  if (oncekiBirim >= 0xdc00 && oncekiBirim <= 0xdfff && bas >= 2) {
    return kodNoktasi(metin, bas - 2);
  }
  return kodNoktasi(metin, bas - 1);
}

/**
 * Uzunluğu KORUYAN küçük harfe çevirme.
 *
 * ⚠️⚠️ NEDEN ELDE YAZILDI: düz `toLowerCase()` `'İ'` harfini iki kod birimine
 *    açıyor (`i` + birleşen nokta) ve dizedeki tüm konumlar kayıyor; biz o
 *    konumlarla sayfadan metin kesiyoruz, yani kayma doğrudan yanlış çapa
 *    demek. Türkçe yerelinde `'İ'` tek karaktere iniyor ama `'ß'` gibi başka
 *    harflerde sürpriz kalabilir; uzunluğu değiştiren her karakter OLDUĞU GİBİ
 *    bırakılıyor, böylece hizalama matematiksel olarak garanti.
 *
 * ⚠️ TÜRKÇE YEREL BİLEREK: `'İZOLASYON'` → `'izolasyon'`, `'I'` → `'ı'`.
 *    Varsayılan yerel bu ikisini yanlış eşler ve Türkçe içerik bu ürünün ana
 *    girdisi, yani bu istisna değil kural.
 */
export function kucultHizali(metin) {
  let cikti = '';
  for (const karakter of String(metin || '')) {
    const kucuk = karakter.toLocaleLowerCase('tr');
    cikti += kucuk.length === karakter.length ? kucuk : karakter;
  }
  return cikti;
}

function desenKacisi(parca) {
  return parca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Aday ifadeden arama deseni kurar.
 *
 * ⚠️ İfadedeki boşluklar `\s+` oluyor: gerçek HTML'de bir cümle satır sonuyla
 *    bölünmüş olabilir ("Çatı\n  yalıtımı") ve düz `indexOf` bunu hiç bulamaz.
 *    Eşleşen parça sayfadan OLDUĞU GİBİ kesildiği için çapa yine sayfanın
 *    kendi metni kalıyor.
 */
function capaDeseni(kucukAday) {
  const parcalar = String(kucukAday || '').split(/\s+/).filter(Boolean).map(desenKacisi);
  if (!parcalar.length) return null;
  /* ⚠️ `g` bayrağı ŞART: bir metin düğümünde ifadenin İLK geçişi kelime sınırı
     denetimine takılabilir ("mantolamasız" içindeki "mantolama") ve o düğümü
     tümden atlamak, aynı paragraftaki geçerli ikinci geçişi kaybetmek olurdu. */
  return new RegExp(parcalar.join('\\s+'), 'gu');
}

/**
 * Bağlantı hedefinin karşılaştırma anahtarı.
 *
 * ⚠️ `canonicalUrlKey` YENİDEN YAZILMIYOR, mevcut tekillik tanımı kullanılıyor:
 *    "https://a/x" ile "https://a/x/" aynı sayfa ve bu deponun her yerinde öyle.
 * ⚠️ Göreli adres, sayfa adresi verilmişse ona göre çözülüyor; verilmemişse ham
 *    hâliyle karşılaştırılıyor (yanlış eşleştirmektense eşleştirmemek).
 */
export function baglantiAnahtari(adres, sayfaAdresi = null) {
  const ham = String(adres || '').trim();
  if (!ham) return null;
  if (ham.startsWith('#')) return null;
  if (/^(mailto|tel|sms|javascript|data):/i.test(ham)) return null;

  let mutlak = ham;
  if (sayfaAdresi) {
    try { mutlak = new URL(ham, sayfaAdresi).href; } catch { mutlak = ham; }
  }
  const anahtar = canonicalUrlKey(mutlak);
  if (anahtar) return anahtar;
  const kirpilmis = ham.replace(/\/+$/, '');
  return (kirpilmis || ham).toLowerCase();
}

/** Hedef belge kaydını verir (düz nesne ya da Map kabul ediliyor). */
function belgeAl(belgeler, kimlik) {
  if (!belgeler || !kimlik) return null;
  if (typeof belgeler.get === 'function') return belgeler.get(kimlik) || null;
  return Object.prototype.hasOwnProperty.call(belgeler, kimlik) ? belgeler[kimlik] : null;
}

/**
 * Hedef belgenin çapa adaylarını sıraya koyar.
 *
 * ⚠️ UZUNDAN KISAYA: "çatı yalıtımı" ile "yalıtım" ikisi de sayfada geçiyorsa
 *    uzun olan daha belirleyici bir çapa. Kısa olanı seçmek, bağlantıyı
 *    konuyla daha zayıf bağlı bir kelimeye asmak olurdu.
 */
export function capaAdaylari(belge) {
  const ham = [
    ...(Array.isArray(belge?.capaAdaylari) ? belge.capaAdaylari : []),
    belge?.baslik,
  ];
  const gorulen = new Set();
  const liste = [];
  for (const aday of ham) {
    const temiz = String(aday || '').replace(/\s+/g, ' ').trim();
    if (temiz.length < EN_AZ_CAPA || temiz.length > EN_FAZLA_CAPA) continue;
    const anahtar = kucultHizali(temiz);
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    liste.push(temiz);
  }
  return liste.sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
}

/**
 * Sayfada bir aday ifadeyi taşıyan İLK uygun metin düğümünü bulur.
 *
 * ⚠️⚠️ ÇAPA SAYFADAN KESİLİYOR (`metin.slice`), adaydan kopyalanmıyor. Aradaki
 *    fark büyük/küçük harf ve satır sonu: sayfada "Yalıtımı" yazıyorsa çapa da
 *    "Yalıtımı" olur. Adayı yazsaydık sayfada geçmeyen bir ifade üretirdik.
 *
 * ⚠️ KELİME SINIRI ARANIYOR: "yalıtım" ifadesi "yalıtımsız" kelimesinin içinde
 *    de geçer; kelimenin ortasını bağlantıya çevirmek metni bozar.
 */
export function capaBul(dugumler, adaylar, kullanilanDugumler) {
  /* ⚠️ "İfade sayfada yok" ile "ifade var ama o düğümü bu koşumda zaten
     kullandık" FARKLI TEŞHİSLER. İkisini tek sebebe indirmek, kullanıcıya
     sayfasında var olan bir ifadeyi "yok" diye raporlamak olurdu. */
  let kullanilmisaDenkGeldi = false;
  for (const aday of adaylar) {
    const desen = capaDeseni(kucultHizali(aday));
    if (!desen) continue;
    for (const kayit of dugumler) {
      const kucuk = kucultHizali(kayit.metin);
      for (const eslesme of kucuk.matchAll(desen)) {
        if (eslesme.index === undefined) continue;
        const bas = eslesme.index;
        const son = bas + eslesme[0].length;
        const oncekiKarakter = solKomsu(kucuk, bas);
        const sonrakiKarakter = kodNoktasi(kucuk, son);
        if (oncekiKarakter && HARF_YA_DA_RAKAM.test(oncekiKarakter)) continue;
        if (sonrakiKarakter && HARF_YA_DA_RAKAM.test(sonrakiKarakter)) continue;
        const capa = kayit.metin.slice(bas, son);
        if (!capa.trim()) continue;
        if (kullanilanDugumler.has(kayit.dugum)) { kullanilmisaDenkGeldi = true; break; }
        return { kayit, baslangic: bas, capa, aday, engel: null };
      }
    }
  }
  return kullanilmisaDenkGeldi ? { engel: 'DUGUM_KULLANILDI' } : null;
}

function sayiyiYaz(deger, basamak = 2) {
  return Number.isFinite(deger) ? Number(deger).toFixed(basamak) : null;
}

/**
 * Fırsatın gerekçesini ÖLÇÜLEN alanlardan kurar.
 *
 * ⚠️ Yalnız gerçekten gelen alanlar yazılıyor. Olmayan bir sayıyı "0.00" diye
 *    basmak, ölçmediğimiz bir şeyi ölçmüş gibi göstermek olurdu.
 */
function gerekceKur({ firsat, hedefBelge, aday }) {
  const hedefAd = String(hedefBelge?.baslik || hedefBelge?.adres || firsat.toDocumentId);
  const olculen = [];
  const oncelik = sayiyiYaz(firsat.priority);
  if (oncelik) olculen.push(`öncelik ${oncelik}`);
  const benzerlik = sayiyiYaz(firsat.topicSimilarity);
  if (benzerlik) olculen.push(`konu benzerliği ${benzerlik}`);
  if (Array.isArray(firsat.sharedTopicIds) && firsat.sharedTopicIds.length) {
    olculen.push(`ortak konu: ${firsat.sharedTopicIds.join(', ')}`);
  }
  const olcum = olculen.length ? ` (${olculen.join(', ')})` : '';
  return `Site yapısı ölçümü bu sayfadan "${hedefAd}" sayfasına bağlantı fırsatı buldu${olcum}. `
    + `Çapa metni, sayfada geçen "${aday}" ifadesinden alındı.`;
}

/**
 * Sayfadaki mevcut bağlantı hedeflerini toplar.
 *
 * ⚠️ Yasak ata altındaki bağlantılar da SAYILIYOR: menüdeki bir bağlantı, o
 *    hedefin sayfada zaten bağlı olduğu anlamına gelir; oraya cümle içinden
 *    ikinci bir bağlantı atmak yine ikinci bağlantıdır.
 */
export function mevcutBaglantiHedefleri($, sayfaAdresi = null) {
  const hedefler = new Set();
  $('a[href]').each((_, el) => {
    const anahtar = baglantiAnahtari($(el).attr('href'), sayfaAdresi);
    if (anahtar) hedefler.add(anahtar);
  });
  return hedefler;
}

/**
 * İç bağlantı değişikliklerini üretir (uygulamaz).
 *
 * @param {object} p
 * @param {string} p.html sayfanın HTML'i
 * @param {string} p.sayfaKimligi bu sayfanın belge kimliği (fromDocumentId)
 * @param {string|null} [p.sayfaAdresi] göreli adresleri çözmek için taban
 * @param {Array<object>|null} p.firsatlar `internalLinkOpportunities`
 * @param {object|Map} p.belgeler documentId -> {adres, baslik, capaAdaylari}
 * @param {number} [p.tavan]
 * @param {Array<string>} [p.yasakAtalar]
 * @returns {{degisiklikler:Array, atlanan:Array, sayac:object}}
 */
export function icBaglantiDegisiklikleri({
  html,
  sayfaKimligi,
  sayfaAdresi = null,
  firsatlar = [],
  belgeler = {},
  tavan = SAYFA_BASI_TAVAN,
  yasakAtalar = YASAK_ATALAR,
} = {}) {
  const atlanan = [];
  const degisiklikler = [];
  const bos = (sebep) => ({
    degisiklikler,
    atlanan,
    sayac: { firsat: 0, uretilen: 0, atlanan: atlanan.length, baskaSayfa: 0, hamEslesmeyen: 0, tavan },
    sebep,
  });

  if (typeof html !== 'string' || !html.trim()) return bos(ATLAMA_SEBEBI.BOS_KAYNAK);
  /* ⚠️ `null` fırsat listesi "ölçemedik" demek, "fırsat yok" demek değil. */
  if (!Array.isArray(firsatlar)) return bos(ATLAMA_SEBEBI.FIRSAT_VERISI_YOK);

  const { $, kaynak } = belgeAyristir(html);
  const dugumler = guvenliMetinDugumleri($, { yasakAtalar, kaynak });
  const bagliHedefler = mevcutBaglantiHedefleri($, sayfaAdresi);
  const kendiAnahtari = sayfaAdresi ? baglantiAnahtari(sayfaAdresi, sayfaAdresi) : null;

  /* ⚠️ Aynı metin düğümüne İKİNCİ değişiklik üretilmiyor: ilk uygulama düğümü
     üçe böldüğü için ikincisinin `oncesi` alanı artık tutmaz ve uygulama
     sırasında sessizce "eşleşmedi" diye düşerdi. Üretmemek, üretip kaybetmekten
     dürüst. */
  const kullanilanDugumler = new Set();

  /* ⚠️ ÖNCELİĞE GÖRE SIRALI: tavan dolduğunda elde kalanlar en zayıf fırsatlar
     olmalı. Eşitlikte kimliğe göre sıralama, aynı girdinin her koşumda aynı
     çıktıyı vermesi için (kararlılık, bu depoda motor tarafında da kural). */
  const sirali = firsatlar
    .filter((f) => f && typeof f === 'object')
    .slice()
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0)
      || String(a.toDocumentId || '').localeCompare(String(b.toDocumentId || '')));

  let sayilanFirsat = 0;
  let baskaSayfa = 0;

  for (const firsat of sirali) {
    /* ⚠️ Başka sayfanın fırsatı BU SAYFANIN atlananı DEĞİL; `atlanan` listesine
       yazmak `firsat = uretilen + atlanan` eşitliğini bozardı ve o eşitlik
       raporun tutarlılık ölçüsü. Ayrı sayılıyor: yanlış `sayfaKimligi` ile
       çağrıldığında bu sayı hemen görünsün. */
    if (firsat.fromDocumentId !== sayfaKimligi) {
      baskaSayfa += 1;
      continue;
    }
    sayilanFirsat += 1;

    /* ⚠️⚠️ TAVAN KAPISI. Tavan dolduğunda kalan fırsatlar SESSİZCE
       DÜŞMÜYOR, sebebiyle sayılıyor: "12 fırsat bulundu, 3'ü uygulandı, 9'u
       tavan yüzünden bekliyor" cümlesi kurulabilsin. */
    if (degisiklikler.length >= tavan) {
      atlanan.push({ hedef: firsat.toDocumentId ?? null, sebep: ATLAMA_SEBEBI.TAVAN_DOLDU });
      continue;
    }

    if (!firsat.toDocumentId || firsat.toDocumentId === sayfaKimligi) {
      atlanan.push({ hedef: firsat.toDocumentId ?? null, sebep: ATLAMA_SEBEBI.KENDINE_BAGLANTI });
      continue;
    }

    const hedefBelge = belgeAl(belgeler, firsat.toDocumentId);
    if (!hedefBelge) {
      atlanan.push({ hedef: firsat.toDocumentId, sebep: ATLAMA_SEBEBI.HEDEF_BELGE_YOK });
      continue;
    }

    /* ⚠️ ADRES UYDURULMUYOR: hedef sayfanın adresi yoksa bağlantı da yok.
       Kimlikten bir adres türetmek, var olmayan bir sayfaya bağlantı basmaktı. */
    const adres = String(hedefBelge.adres || '').trim();
    if (!adres) {
      atlanan.push({ hedef: firsat.toDocumentId, sebep: ATLAMA_SEBEBI.HEDEF_ADRESI_YOK });
      continue;
    }

    const hedefAnahtar = baglantiAnahtari(adres, sayfaAdresi);
    if (!hedefAnahtar || (kendiAnahtari && hedefAnahtar === kendiAnahtari)) {
      atlanan.push({ hedef: firsat.toDocumentId, sebep: ATLAMA_SEBEBI.KENDINE_BAGLANTI });
      continue;
    }

    /* ⚠️⚠️ İKİNCİ BAĞLANTI KAPISI. Küme hem sayfadaki mevcut bağlantılarla
       tohumlandı hem de bu koşumda eklediklerimizle büyüyor; ikisini ayırmak,
       tek koşumda aynı hedefe iki bağlantı basmak demekti. */
    if (bagliHedefler.has(hedefAnahtar)) {
      atlanan.push({ hedef: firsat.toDocumentId, sebep: ATLAMA_SEBEBI.HEDEFE_ZATEN_BAGLI });
      continue;
    }

    const adaylar = capaAdaylari(hedefBelge);
    if (!adaylar.length) {
      atlanan.push({ hedef: firsat.toDocumentId, sebep: ATLAMA_SEBEBI.CAPA_ADAYI_YOK });
      continue;
    }

    const bulgu = capaBul(dugumler, adaylar, kullanilanDugumler);
    if (!bulgu || bulgu.engel) {
      atlanan.push({
        hedef: firsat.toDocumentId,
        sebep: bulgu?.engel === 'DUGUM_KULLANILDI'
          ? ATLAMA_SEBEBI.METIN_DUGUMU_KULLANILDI
          : ATLAMA_SEBEBI.CAPA_METNI_SAYFADA_YOK,
      });
      continue;
    }

    /* ⚠️ Uygulama anında ikinci bir savunma: aynı adrese bağlantı o an
       varsa değişiklik uygulanmıyor. Üretim anındaki kapı sayfanın O ANKİ
       hâline bakıyor; değişiklik listesi saatler sonra uygulanabilir. */
    const yoksaSecici = /^[^"'\\\]]+$/.test(adres) ? [`a[href="${adres}"]`] : [];

    const degisiklik = metinSarmalaDegisikligi({
      $,
      /* ⚠️ HAM KAYNAK GEÇİLİYOR: `oncesi`/`sonrasi` alanları cheerio'nun
         yeniden ürettiği dizeden değil, müşterinin HTML'inden birebir
         kesilsin. Dize tabanlı kanal (WordPress) yalnız bunu eşleştirebiliyor. */
      kaynak,
      dugum: bulgu.kayit.dugum,
      baslangic: bulgu.baslangic,
      capa: bulgu.capa,
      etiket: 'a',
      oznitelikler: { href: adres },
      tur: TURLER.IC_BAGLANTI.kod,
      hedef: 'govde',
      gerekce: gerekceKur({ firsat, hedefBelge, aday: bulgu.aday }),
      id: `ic-baglanti:${hedefAnahtar}`,
      yasakAtalar,
      yoksaSecici,
    });

    degisiklikler.push(degisiklik);
    bagliHedefler.add(hedefAnahtar);
    kullanilanDugumler.add(bulgu.kayit.dugum);
  }

  return {
    degisiklikler,
    atlanan,
    sayac: {
      firsat: sayilanFirsat,
      uretilen: degisiklikler.length,
      atlanan: atlanan.length,
      baskaSayfa,
      /* ⚠️ Ham parçası çıkarılamayanlar AYRICA sayılıyor: bunlar DOM tarafında
         uygulanabilir ama dize tabanlı kanalda (WordPress) uygulanamaz. Tek bir
         "üretildi" sayısı, o kanaldaki müşteriye olmayan bir sonuç gösterirdi. */
      hamEslesmeyen: degisiklikler.filter((d) => d.hamEslesme === false).length,
      tavan,
    },
    sebep: null,
  };
}

export default {
  SAYFA_BASI_TAVAN,
  EN_AZ_CAPA,
  EN_FAZLA_CAPA,
  YASAK_ATALAR,
  ATLAMA_SEBEBI,
  kucultHizali,
  baglantiAnahtari,
  capaAdaylari,
  capaBul,
  mevcutBaglantiHedefleri,
  icBaglantiDegisiklikleri,
};
