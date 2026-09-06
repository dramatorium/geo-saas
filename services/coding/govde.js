/**
 * GÖVDE DÖNÜŞTÜRÜCÜ ÇEKİRDEĞİ: müşterinin sayfa GÖVDESİNİ değiştiren tek yol.
 *
 * ⚠️⚠️ BU DOSYA `yama.js`'İN KARDEŞİ DEĞİL, DEVAMI VE DAHA RİSKLİSİ.
 *    `yama.js` yalnız `<head>`'e satır ekliyor: yanlış olsa bile sayfa çalışır.
 *    Burası GÖVDEYE dokunuyor; yanlış bir dönüşüm müşterinin gördüğü metni
 *    bozar. Bu yüzden çekirdeğin tamamı üç soruya cevap vermek zorunda:
 *    "ne değişti", "neden değişti", "nasıl geri alınır".
 *
 * ⚠️⚠️ DÖNÜŞÜM DOM ÜZERİNDEN, STRING REPLACE İLE DEĞİL. Ham HTML üzerinde
 *    ifade arayıp `replace` yapan bir yaklaşım iki yerde kırılıyor:
 *      (1) ÖLÇÜLDÜ: `&amp;`/`&#39;` taşıyan metinde çözülmüş ifade ham kaynakta
 *          hiç geçmiyor, yani eşleşme kurulamıyor.
 *      (2) Eşleştiğinde de aynı harf dizisi bir öznitelik değerinde ya da bir
 *          `<script>` gövdesinde geçebiliyor ve yazım oraya düşüyor.
 *    cheerio ile metin DÜĞÜMÜ üzerinden çalışınca ikincisi yapısal olarak
 *    imkânsız hale geliyor ve HTML kaçışını serileştirici koruyor.
 *
 * ⚠️⚠️ HER DEĞİŞİKLİK TEK TEK İŞARETLİ. Toplu bir "sayfayı optimize et"
 *    çıktısı, bozulduğunda hangi adımın bozduğunu söyleyemez. `risk.js`
 *    politikası zaten kademe 0 dışında toplu uygulamayı yasaklıyor; bu dosya o
 *    sözleşmenin uygulayıcısı.
 *
 * ⚠️⚠️ `oncesi`/`sonrasi` HAM KAYNAKTAN KESİLİYOR, cheerio'nun yeniden ürettiği
 *    dizeden DEĞİL. Sebebi ölçüldü (2026-09-06): WordPress eklentisindeki gövde
 *    yazıcı (`wp-plugin/.../govde-yazici.php`) bu iki alanı `strpos` ile TAM
 *    METİN arıyor, DOM ayrıştırmıyor (nöbetçisi var). cheerio ise belgeyi
 *    normalize ediyor:
 *      kaynak: <div class='x' DATA-Y=1>   →  cheerio: <div class="x" data-y="1">
 *      kaynak: su &#39;a&#39; hizmeti      →  cheerio: su 'a' hizmeti
 *    Yani cheerio çıktısını `oncesi` diye vermek, o kanalda HİÇBİR ZAMAN
 *    eşleşmeyen ama "üretildi" görünen bir değişiklik listesi demekti. Ham
 *    parça `sourceCodeLocationInfo` ile parse5'ten alınıyor.
 *
 * ⚠️⚠️ HAM PARÇA ÇIKARILAMAZSA UYDURULMUYOR. Değişiklik yine üretiliyor (DOM
 *    tarafında uygulanabilir) ama `hamEslesme: false` damgasını taşıyor ve dize
 *    tabanlı kanallarda AÇIKÇA atlanıyor. Uygulanmamış bir değişikliği
 *    uygulanmış göstermek bu depodaki en ağır hata sınıfı.
 *
 * ⚠️ BU MODÜL HİÇBİR YERE YAZMIYOR: ağ yok, dosya sistemi yok, veritabanı yok.
 *    Girdi HTML dizesi, çıktı HTML dizesi. `test/kod-ajani.test.js` içindeki
 *    nöbetçi bunu `services/coding/` genelinde kilitliyor.
 */

import * as cheerio from 'cheerio';

import { TURLER, turKademesi, turPolitikasi, kanaldaUygulanabilir } from './risk.js';

/** Uygulanabilir işlem türleri. Çekirdek bunlardan başkasını bilmiyor. */
export const ISLEM = Object.freeze({
  /** Bir metin düğümünün bir aralığını yeni bir öğeyle sarmalar (iç bağlantı, vurgu). */
  METIN_SARMALA: 'METIN_SARMALA',
  /** Var olan bir öğeye öznitelik yazar (alt metni, lazy, defer). */
  OZNITELIK_YAZ: 'OZNITELIK_YAZ',
});

/**
 * Uygulanmayan değişikliğin sebepleri.
 *
 * ⚠️⚠️ "UYGULANMADI" SESSİZ GEÇMİYOR. Her atlama bir sebep kodu taşıyor;
 *    sebepsiz atlama, kullanıcının uygulandığını sanması demek olurdu ve bu
 *    depoda aynı sınıf hata (sessiz atlanan fırsat) daha önce ölçüldü.
 */
export const ATLAMA = Object.freeze({
  /* Liste elemanı bir değişiklik nesnesi değil (çağıranın sözleşme hatası). */
  BICIM_GECERSIZ: 'BICIM_GECERSIZ',
  KANALDA_UYGULANAMAZ: 'KANALDA_UYGULANAMAZ',
  KANAL_BILINMIYOR: 'KANAL_BILINMIYOR',
  HAM_ESLESME_YOK: 'HAM_ESLESME_YOK',
  INSAN_ONAYI_YOK: 'INSAN_ONAYI_YOK',
  ZATEN_UYGULANMIS: 'ZATEN_UYGULANMIS',
  ONKOSUL_BOZULDU: 'ONKOSUL_BOZULDU',
  SECICI_BULUNAMADI: 'SECICI_BULUNAMADI',
  ESLESMEDI: 'ESLESMEDI',
  METIN_KAYMIS: 'METIN_KAYMIS',
  YASAK_ATA: 'YASAK_ATA',
  BELGE_BOZULDU: 'BELGE_BOZULDU',
  BILINMEYEN_ISLEM: 'BILINMEYEN_ISLEM',
  BOS_KAYNAK: 'BOS_KAYNAK',
});

/** Ham parça çıkarılamadığında sebebi. */
export const HAM_SEBEP = Object.freeze({
  KONUM_YOK: 'KONUM_YOK',
  VARLIK_KACISI: 'VARLIK_KACISI',
  BENZERSIZ_DEGIL: 'BENZERSIZ_DEGIL',
  COK_BUYUK: 'COK_BUYUK',
  OZNITELIK_ZATEN_VAR: 'OZNITELIK_ZATEN_VAR',
});

/**
 * `oncesi` alanını DOM AYRIŞTIRMADAN, düz metin arayarak uygulayan kanallar.
 *
 * ⚠️⚠️ WordPress eklentisi bilerek bu sınıfta: orada ikinci bir HTML
 *    dönüştürücü YOK ve olmayacak (nöbetçi `DOMDocument`/`preg_replace`
 *    girerse kırmızıya dönüyor). Dönüşümün tek uygulaması burası; eklenti
 *    yalnız bizim hesapladığımız tam metni yerine koyuyor.
 */
export const DIZE_TABANLI_KANALLAR = Object.freeze(['WORDPRESS']);

/**
 * Metin düğümüne ASLA öğe sokulmayacak atalar.
 *
 * ⚠️⚠️ BU LİSTE ÇEKİRDEKTE VE ÇAĞIRAN TARAFINDAN GEVŞETİLEMİYOR. Bunların
 *    içeriği HTML değil HAM METİN: `<script>` içine `<a>` sokmak betiği bozar,
 *    `<title>` içine sokmak sekme başlığına ham etiket basar. Çağıranın verdiği
 *    `yasakAtalar` bu listeye EKLENİR, onun yerine geçmez.
 */
export const HAM_METIN_ETIKETLERI = Object.freeze([
  'script', 'style', 'textarea', 'title', 'noscript', 'template', 'xmp', 'iframe',
]);

/** Uygulanan değişikliği sayfada işaretleyen öznitelik. */
export const DAMGA_OZNITELIGI = 'data-okami-degisiklik';

/**
 * `oncesi` alanının en fazla uzunluğu.
 *
 * ⚠️ `yama.js` içindeki "büyük diff insan gözünden kaçar" kuralının gövde
 *    karşılığı. Bu sınırı aşan bir bağlam, artık bir değişiklik değil sayfanın
 *    bir bölümünün kopyası olur ve insan onayı anlamını yitirir.
 */
export const EN_FAZLA_HAM_BAGLAM = 4000;

/** Ham kaynakta bağlam ararken çıkılacak en fazla ata sayısı. */
const EN_FAZLA_BAGLAM_ATASI = 4;

/**
 * domhandler'da öğe düğümünün türü tek değil.
 *
 * ⚠️ ÖLÇÜLDÜ: `<script>` düğümünün `type` alanı `'script'`, `<style>`'ınki
 *    `'style'`. Yalnız `type === 'tag'` diye süzen bir sürüm bu ikisini öğe
 *    saymıyor ve `:nth-child` sıraları KAYIYOR, yani seçici yanlış öğeyi
 *    gösteriyor. CSS tarafı (css-select) ikisini de çocuk sayıyor.
 */
const OGE_TURLERI = new Set(['tag', 'script', 'style']);

function ogeMi(dugum) {
  return Boolean(dugum) && OGE_TURLERI.has(dugum.type);
}

function metinDugumuMu(dugum) {
  return Boolean(dugum) && dugum.type === 'text';
}

/**
 * Girdi tam bir belge mi, yoksa parça mı.
 *
 * ⚠️ AYRIM ŞART: `cheerio.load` varsayılan olarak parçayı `<html><head><body>`
 *    ile SARMALIYOR. Bir gövde parçasına bu sarmalayıcıyı eklemek, çıktının
 *    girdiden yapısal olarak farklı olması demek; dize tabanlı kanaldaki tam
 *    metin eşleşmesi de o gün çöker.
 */
export function belgeMi(html) {
  const kaynak = String(html || '');
  return /<html[\s>]/i.test(kaynak) || /<body[\s>]/i.test(kaynak);
}

/**
 * HTML'i ayrıştırır.
 *
 * ⚠️⚠️ `sourceCodeLocationInfo` AÇIK ve bu isteğe bağlı bir süs değil: ham
 *    kaynak parçasını kesebilmenin tek güvenilir yolu parse5'in konum bilgisi.
 *    Alternatifi (cheerio çıktısını ham kaynakta aramak) ölçüldü ve tırnak
 *    biçimi/öznitelik adı normalizasyonu yüzünden gerçek sayfalarda tutmuyor.
 */
export function belgeAyristir(html) {
  const kaynak = String(html || '');
  const belge = belgeMi(kaynak);
  return {
    $: cheerio.load(kaynak, { sourceCodeLocationInfo: true }, belge),
    belgeMi: belge,
    kaynak,
  };
}

/** Düğümün ham kaynaktaki aralığı; konum bilgisi yoksa `null`. */
export function hamAralik(dugum) {
  const konum = dugum?.sourceCodeLocation;
  if (!konum || !Number.isInteger(konum.startOffset) || !Number.isInteger(konum.endOffset)) return null;
  if (konum.endOffset <= konum.startOffset) return null;
  return { bas: konum.startOffset, son: konum.endOffset };
}

/**
 * Bir öğe için kökten başlayan `:nth-child` yolu üretir.
 *
 * ⚠️ NEDEN SINIF/KİMLİK KULLANILMIYOR: müşteri sitelerinde sınıf adları
 *    üretilmiş ve derleme başına değişiyor (`css-1x2y3z`). Konum yolu, sayfanın
 *    yapısı değişmediği sürece sabit; yapı değiştiyse zaten uygulamamak doğru.
 *
 * ⚠️ Yol BENZERSİZ OLMAYABİLİR (aynı yapı sayfada tekrarlanabilir). Bu yüzden
 *    seçici TEK BAŞINA yeterli sayılmıyor: uygulama sırasında metnin de birebir
 *    tutması ve damganın bulunmaması gerekiyor.
 */
export function dugumSecicisi(dugum) {
  const parcalar = [];
  let n = dugum;
  while (ogeMi(n)) {
    const ebeveyn = n.parent;
    const kardesler = ebeveyn && Array.isArray(ebeveyn.children)
      ? ebeveyn.children.filter(ogeMi)
      : [n];
    const sira = kardesler.indexOf(n) + 1;
    parcalar.unshift(`${n.name}:nth-child(${sira > 0 ? sira : 1})`);
    n = ogeMi(ebeveyn) ? ebeveyn : null;
  }
  /* ⚠️⚠️ PARÇA KİPİNDE ZİNCİR ÇAPASIZ (09-06 denetim bulgusu). Belge kipinde
     zincir `html:nth-child(1)`e kadar gidiyor ve benzersiz; parça kipinde
     (köksüz bir gövde) kök yok, yani aynı desen daha DERİNDE tekrarlarsa
     seçici BİRDEN ÇOK öğeyi tutuyor.
     ⚠️ `:scope > ` öneki denendi ve GERİ ALINDI: cheerio/css-select o
        bağlamda kökü beklendiği gibi çözmüyor ve çalışan seçicileri de
        bozdu (ölçüldü, altı test kırmızıya döndü).
     ⚠️ Seçilen çözüm: seçiciyi değiştirmek yerine UYGULAMA ANINDA belirsizliği
        reddetmek. Birden çok aday varsa hangisinin ölçüldüğünü bilmiyoruz ve
        tahmin etmek, müşterinin sayfasında bizim hiç bakmadığımız bir yeri
        değiştirmek demek. Kırılma yönü "uygulamamak" tarafında. */
  return parcalar.join(' > ');
}

/** Bir düğümün atalarında yasak etiket var mı; varsa etiket adını verir. */
export function yasakAtaVar(dugum, yasakAtalar = []) {
  const yasak = new Set([
    ...HAM_METIN_ETIKETLERI,
    ...yasakAtalar.map((e) => String(e).toLowerCase()),
  ]);
  let n = dugum?.parent || null;
  while (n) {
    if (ogeMi(n) && yasak.has(String(n.name).toLowerCase())) return String(n.name).toLowerCase();
    n = n.parent || null;
  }
  return null;
}

/** Dönüşümün başlayacağı kök: belge kipinde `<body>`, parça kipinde kök. */
export function govdeKoku($) {
  const body = $('body');
  if (body.length) return body[0];
  return $.root()[0];
}

/**
 * Dokunulabilir metin düğümlerini belge sırasında verir.
 *
 * Boşluktan ibaret düğümler ve yasak ata altındakiler dışarıda kalır.
 *
 * @returns {Array<{dugum:object, element:object, secici:string, metin:string, ham:string|null}>}
 */
export function guvenliMetinDugumleri($, { yasakAtalar = [], kaynak = null } = {}) {
  const sonuc = [];
  const kok = govdeKoku($);
  const yigin = [kok];
  /* ⚠️ Özyineleme yerine yığın: üretilmiş sayfalarda DOM 100+ seviye olabiliyor
     ve özyinelemeli sürüm yığın taşmasıyla düşüyordu. */
  while (yigin.length) {
    const n = yigin.pop();
    if (!n) continue;
    if (metinDugumuMu(n)) {
      const metin = String(n.data || '');
      if (!metin.trim()) continue;
      if (yasakAtaVar(n, yasakAtalar)) continue;
      if (!ogeMi(n.parent)) continue;
      const aralik = hamAralik(n);
      sonuc.push({
        dugum: n,
        element: n.parent,
        secici: dugumSecicisi(n.parent),
        metin,
        ham: kaynak && aralik ? kaynak.slice(aralik.bas, aralik.son) : null,
      });
      continue;
    }
    if (Array.isArray(n.children)) {
      for (let i = n.children.length - 1; i >= 0; i -= 1) yigin.push(n.children[i]);
    }
  }
  /* ⚠️ Çocuklar yığına TERS sırada konuyor; böylece pop sırası belge sırasına
     eşit oluyor. Sıra kararlılığı, aynı girdinin her koşumda aynı çıktıyı
     vermesi demek ve bu deponun motor tarafında da kural. */
  return sonuc;
}

/** Metin düğümünün aynı türden klonunu üretir (yeni düğüm için cheerio'nun kendi API'si). */
function metinKlonu($, dugum, veri) {
  const klon = $(dugum).clone();
  klon[0].data = veri;
  return klon[0];
}

/** Sarmalayıcı öğeyi kurar (öznitelikler + damga + kaçırılmış çapa metni). */
function sarmalayiciOge($, capa, etiket, oznitelikler, damga) {
  const $oge = $(`<${etiket}></${etiket}>`);
  for (const [ad, deger] of Object.entries(oznitelikler || {})) {
    if (deger === null || deger === undefined) continue;
    $oge.attr(ad, String(deger));
  }
  if (damga) $oge.attr(DAMGA_OZNITELIGI, damga);
  /* ⚠️ `.text()` KULLANILIYOR, `.html()` DEĞİL: çapa metni sayfadan geliyor ve
     içinde `<` geçebilir; `.html()` onu etiket olarak ayrıştırıp belgeyi
     bozardı. `.text()` serileştirmede kaçırıyor. */
  $oge.text(capa);
  /* ⚠️ YALNIZ İLK DÜĞÜM: `$('<br></br>')` gibi bir girdide parse5 İKİ öğe
     üretiyor (ölçüldü). Önizleme hepsini serileştirip uygulama yalnız ilkini
     eklerse, kullanıcının onayladığı ile uygulanan ayrışır. */
  return $oge[0];
}

/**
 * Sarmalama sonucunda oluşacak düğüm dizisini kurar.
 *
 * ⚠️ Hem ÖNİZLEME hem UYGULAMA aynı fonksiyondan geçiyor. İki ayrı kod yolu
 *    olsaydı önizleme ile gerçek sonuç ilk değişiklikte ayrışırdı ve kullanıcı
 *    onayladığından başka bir şey uygulanırdı.
 */
function sarmalayiciDugumler($, dugum, baslangic, capa, etiket, oznitelikler, damga) {
  const metin = String(dugum.data || '');
  const once = metin.slice(0, baslangic);
  const sonra = metin.slice(baslangic + capa.length);
  const parcalar = [];
  if (once) parcalar.push(metinKlonu($, dugum, once));
  parcalar.push(sarmalayiciOge($, capa, etiket, oznitelikler, damga));
  if (sonra) parcalar.push(metinKlonu($, dugum, sonra));
  return parcalar;
}

/** Ham metindeki HTML varlık (entity) aralıkları. */
function varlikAraliklari(ham) {
  const araliklar = [];
  for (const m of String(ham).matchAll(/&(?:#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);?/g)) {
    araliklar.push([m.index, m.index + m[0].length]);
  }
  return araliklar;
}

/**
 * Ham metin parçasında çapanın başlangıç konumunu bulur.
 *
 * ⚠️⚠️ İKİ YOL VAR ve ikisi de KENDİNİ DOĞRULUYOR:
 *    1. Ham parça çözülmüş metinle birebir aynıysa (varlık kaçışı yok) konumlar
 *       birebir örtüşür; en sık durum bu.
 *    2. Varlık kaçışı varsa konumlar kayar. O zaman çapa ham parçada ARANIYOR
 *       ve yalnız TEK bir yerde geçiyorsa kabul ediliyor. İkiden fazla geçişte
 *       hangisinin doğru olduğunu bilemeyiz ve tahmin etmek, bağlantıyı yanlış
 *       kelimeye asmak demek.
 *
 * ⚠️ Bulunan konum bir varlık dizisinin İÇİNE düşerse reddediliyor: `&amp;`
 *    içindeki "amp" çapa sanılıp kaçış dizisi ikiye bölünürdü.
 */
function hamCapaKonumu(hamMetin, cozulmusMetin, baslangic, capa) {
  if (hamMetin === cozulmusMetin) return baslangic;
  const ilk = hamMetin.indexOf(capa);
  if (ilk < 0) return -1;
  if (hamMetin.indexOf(capa, ilk + 1) >= 0) return -1;
  const son = ilk + capa.length;
  for (const [a, b] of varlikAraliklari(hamMetin)) {
    if (ilk < b && son > a) return -1;
  }
  return ilk;
}

/**
 * Ham kaynakta BENZERSİZ bir `oncesi`/`sonrasi` çifti kurar.
 *
 * ⚠️⚠️ BENZERSİZLİK ŞART. Dize tabanlı tüketici İLK eşleşmeyi değiştiriyor;
 *    `oncesi` sayfada iki kez geçiyorsa değişiklik yanlış yere, örneğin bir
 *    `<h1>` ya da var olan bir `<a>` içine uygulanabilirdi. O yüzden parça
 *    benzersiz olana kadar bağlam ATALARA doğru genişletiliyor: önce metin
 *    düğümü, sonra ebeveyni, sonra onun ebeveyni.
 *
 * @param {object} p
 * @param {string} p.kaynak ham HTML
 * @param {{bas:number,son:number}} p.aralik değiştirilecek kaynak aralığı
 * @param {string} p.yeniParca aralığın yerine gelecek ham HTML
 * @param {Array<{bas:number,son:number}>} p.baglamlar dardan genişe bağlam adayları
 */
function hamDegisimKur({ kaynak, aralik, yeniParca, baglamlar }) {
  for (const baglam of baglamlar) {
    if (!baglam) continue;
    if (baglam.bas > aralik.bas || baglam.son < aralik.son) continue;
    const oncesi = kaynak.slice(baglam.bas, baglam.son);
    if (oncesi.length > EN_FAZLA_HAM_BAGLAM) return { hamEslesme: false, hamSebep: HAM_SEBEP.COK_BUYUK };
    const ilk = kaynak.indexOf(oncesi);
    if (ilk >= 0 && kaynak.indexOf(oncesi, ilk + 1) >= 0) continue;
    const sonrasi = kaynak.slice(baglam.bas, aralik.bas) + yeniParca + kaynak.slice(aralik.son, baglam.son);
    return { hamEslesme: true, hamSebep: null, oncesi, sonrasi };
  }
  return { hamEslesme: false, hamSebep: HAM_SEBEP.BENZERSIZ_DEGIL };
}

/** Düğümden yukarı doğru bağlam adayları (dardan genişe). */
function baglamZinciri(dugum) {
  const zincir = [hamAralik(dugum)];
  let n = dugum?.parent || null;
  let adim = 0;
  while (ogeMi(n) && adim < EN_FAZLA_BAGLAM_ATASI) {
    zincir.push(hamAralik(n));
    n = n.parent || null;
    adim += 1;
  }
  return zincir.filter(Boolean);
}

/**
 * Bir metin aralığını sarmalayan değişiklik kaydı üretir.
 *
 * ⚠️⚠️ ÇAPA METNİ UYDURULMUYOR: `capa`, `dugum.data` içinde `baslangic`
 *    konumundan itibaren BİREBİR geçmek zorunda. Metni çağıranın verdiği hâliyle
 *    yazsaydık (büyük/küçük harf düzeltmesi bile) sayfada olmayan bir ifade
 *    üretilirdi.
 *
 * @returns {object} değişiklik kaydı
 */
export function metinSarmalaDegisikligi({
  $, kaynak = null, dugum, baslangic, capa, etiket = 'a', oznitelikler = {},
  tur, hedef = 'govde', gerekce = '', id = null, yasakAtalar = [], yoksaSecici = [],
}) {
  if (!metinDugumuMu(dugum)) throw new Error('metinSarmalaDegisikligi: metin düğümü bekleniyor');
  const metin = String(dugum.data || '');
  const iz = String(capa || '');
  if (!iz) throw new Error('metinSarmalaDegisikligi: çapa metni boş');
  if (metin.slice(baslangic, baslangic + iz.length) !== iz) {
    throw new Error('metinSarmalaDegisikligi: çapa metni düğümde bulunduğu yerde değil');
  }
  const kademe = turKademesi(tur);
  const damga = id ? String(id) : null;

  const parcalar = sarmalayiciDugumler($, dugum, baslangic, iz, etiket, oznitelikler, damga);
  const serilesmisOncesi = $.html(dugum);
  const serilesmisSonrasi = parcalar.map((n) => $.html(n)).join('');
  /* ⚠️ `beklenen`: uygulama sonrası sayfada GÖRÜNMESİ gereken dize. Kardeş
     doğrulama katmanı (`sayfaSagligi.beklenenleriCoz`) bu alanı okuyup canlıda
     "gerçekten uygulanmış mı" ölçüyor; alan olmadan o ölçüm "beklenti yok"
     deyip DEGRADED dönüyor, yani değişiklik hiçbir zaman doğrulanamıyordu. */
  const beklenen = $.html(sarmalayiciOge($, iz, etiket, oznitelikler, damga));

  /* Ham kaynak yolu: dize tabanlı kanalın kullanacağı, kaynakta birebir bulunan
     parça. Başarısız olursa cheerio çıktısına düşülüyor ama damga bunu
     saklamıyor. */
  let ham = { hamEslesme: false, hamSebep: HAM_SEBEP.KONUM_YOK };
  const aralik = hamAralik(dugum);
  if (kaynak && aralik) {
    const hamMetin = kaynak.slice(aralik.bas, aralik.son);
    const hamKonum = hamCapaKonumu(hamMetin, metin, baslangic, iz);
    if (hamKonum < 0) {
      ham = { hamEslesme: false, hamSebep: HAM_SEBEP.VARLIK_KACISI };
    } else {
      const ankraj = $.html(sarmalayiciOge($, iz, etiket, oznitelikler, damga));
      const yeniParca = hamMetin.slice(0, hamKonum) + ankraj + hamMetin.slice(hamKonum + iz.length);
      ham = hamDegisimKur({ kaynak, aralik, yeniParca, baglamlar: baglamZinciri(dugum) });
    }
  }

  return {
    id: damga,
    tur,
    kademe,
    hedef,
    islem: ISLEM.METIN_SARMALA,
    secici: dugumSecicisi(dugum.parent),
    /* ⚠️ `oncesi` geri almanın dayanağı: bu alan olmadan değişiklik geri
       alınamaz ve kademe politikası her kademede geri alınabilirlik istiyor. */
    oncesi: ham.hamEslesme ? ham.oncesi : serilesmisOncesi,
    sonrasi: ham.hamEslesme ? ham.sonrasi : serilesmisSonrasi,
    beklenen,
    hamEslesme: ham.hamEslesme,
    hamSebep: ham.hamSebep,
    gerekce: String(gerekce || ''),
    /* ⚠️ DOM tarafı `veri.metin` ile eşleşiyor, `oncesi` ile DEĞİL: `oncesi`
       artık ham kaynak parçası ve bağlam ataya kadar genişlemiş olabilir. */
    veri: { baslangic, capa: iz, etiket, oznitelikler, metin },
    yasakAtalar: [...yasakAtalar],
    yoksaSecici: [...yoksaSecici],
  };
}

/**
 * Bir öğeye öznitelik yazan değişiklik kaydı üretir.
 *
 * ⚠️ Ham yol YALNIZ EKSİK ÖZNİTELİK için açık. Var olan bir özniteliğin
 *    değerini dize düzeyinde değiştirmek, tırnak biçimi ve kaçış farkları
 *    yüzünden güvenilir değil; o durumda değişiklik DOM tarafında uygulanıyor
 *    ama dize tabanlı kanalda açıkça atlanıyor.
 */
/**
 * Serileştirilmiş bir öğeden YALNIZ AÇILIŞ ETİKETİNİ alır.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (09-06 denetim bulgusu, ÖLÇÜLDÜ). `beklenen` alanı
 *    `$(element).clone().empty()` serileştirmesinden kuruluyordu, yani
 *    KAPANIŞ ETİKETİNİ de içeriyordu: `<div class="kart" role="region"></div>`.
 *    Çocuklu hiçbir öğede bu dize sayfada BULUNMAZ ve canlı doğrulama
 *    "Beklenen içerik sayfada yok" deyip `BOZULDU` raporluyordu. `BOZULDU` bu
 *    üründe GERİ ALMA sinyali, yani doğru çalışan bir düzeltme geri
 *    alınabiliyordu. Öznitelik yazan bütün türler (`GORSEL_LAZY`,
 *    `GORSEL_BOYUT`, `ALT_METIN`, ...) canlıda hiçbir zaman doğrulanamıyordu.
 *
 * ⚠️ Tırnak içindeki `>` atlanıyor: öznitelik değerinde `>` geçebiliyor ve
 *    ilk `>` karakterini kesmek etiketi ortadan bölerdi.
 */
export function acilisEtiketi(serilesmis) {
  const m = String(serilesmis || '');
  let tirnak = null;
  for (let i = 0; i < m.length; i += 1) {
    const c = m[i];
    if (tirnak) {
      if (c === tirnak) tirnak = null;
    } else if (c === '"' || c === "'") {
      tirnak = c;
    } else if (c === '>') {
      return m.slice(0, i + 1);
    }
  }
  return m;
}

export function oznitelikDegisikligi({
  $, kaynak = null, element, ad, deger, tur, hedef = 'govde', gerekce = '', id = null,
}) {
  if (!ogeMi(element)) throw new Error('oznitelikDegisikligi: öğe bekleniyor');
  if (!ad) throw new Error('oznitelikDegisikligi: öznitelik adı boş');
  const kademe = turKademesi(tur);
  const oncekiDeger = $(element).attr(ad) ?? null;

  const klon = $(element).clone().empty();
  const serilesmisOncesi = $.html(klon);
  klon.attr(ad, String(deger ?? ''));
  const serilesmisSonrasi = $.html(klon);

  let ham = { hamEslesme: false, hamSebep: HAM_SEBEP.KONUM_YOK };
  const acilis = element?.sourceCodeLocation?.startTag;
  if (kaynak && acilis && Number.isInteger(acilis.startOffset)) {
    if (oncekiDeger !== null) {
      ham = { hamEslesme: false, hamSebep: HAM_SEBEP.OZNITELIK_ZATEN_VAR };
    } else {
      const aralik = { bas: acilis.startOffset, son: acilis.endOffset };
      const hamAcilis = kaynak.slice(aralik.bas, aralik.son);
      /* ⚠️ Kendiliğinden kapanan etiketde (`<img ... />`) öznitelik `/>`
         ÖNÜNE giriyor; sonuna eklemek `/` karakterini öznitelik değerine
         yapıştırırdı. */
      const kapanis = hamAcilis.endsWith('/>') ? 2 : 1;
      const govde = hamAcilis.slice(0, hamAcilis.length - kapanis);
      const yeniOznitelik = ` ${ad}="${String(deger ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
      const yeniParca = govde + yeniOznitelik + hamAcilis.slice(hamAcilis.length - kapanis);
      ham = hamDegisimKur({ kaynak, aralik, yeniParca, baglamlar: [aralik, hamAralik(element), hamAralik(element?.parent)].filter(Boolean) });
    }
  }

  return {
    id: id ? String(id) : null,
    tur,
    kademe,
    hedef,
    islem: ISLEM.OZNITELIK_YAZ,
    secici: dugumSecicisi(element),
    oncesi: ham.hamEslesme ? ham.oncesi : serilesmisOncesi,
    sonrasi: ham.hamEslesme ? ham.sonrasi : serilesmisSonrasi,
    /* ⚠️⚠️ BEKLENEN, GERÇEKTEN SAYFADA BULUNACAK DİZE OLMAK ZORUNDA.
       İki ayrı kırılma vardı ve ikisi de ölçüldü:
         1. `serilesmisSonrasi` KAPANIŞ etiketini de taşıyordu; çocuklu bir
            öğede o dize sayfada asla yok.
         2. Ham eşleşmeli yolda sayfaya HAM açılış etiketi yazılıyor
            (`<div class='kart' DATA-X=1 role="region">`) ama beklenen
            cheerio'nun normalleştirdiği biçimdi; WordPress kanalında hiçbir
            zaman eşleşmiyordu.
       Çözüm: ham eşleşme varsa BEKLENEN DE HAM, yoksa yalnız açılış etiketi. */
    beklenen: ham.hamEslesme
      /* ⚠️ İKİ SEÇENEK (iç içe dizi = "herhangi biri"): kanal ham metni
         yazıyorsa ilki, yeniden serileştiriyorsa ikincisi görünüyor. Tek
         biçim seçmek, diğer kanalda doğru uygulanmış bir değişikliği
         "uygulanmamış" saymak demekti. */
      ? [[ham.sonrasi, acilisEtiketi(serilesmisSonrasi)]]
      : [[acilisEtiketi(serilesmisSonrasi)]],
    hamEslesme: ham.hamEslesme,
    hamSebep: ham.hamSebep,
    gerekce: String(gerekce || ''),
    veri: { ad: String(ad), deger: String(deger ?? ''), oncekiDeger },
    yasakAtalar: [],
    yoksaSecici: [],
  };
}

/** Belgenin düz metnini verir (sağlık kıyası için). */
/**
 * Düz metin: geri alma kararını veren kapının okuduğu şey.
 *
 * ⚠️⚠️ BETİK/STİL GÖVDESİ METİN DEĞİL (09-06 denetim bulgusu). Bu fonksiyon
 *    onları sayıyordu, kardeşi (`sayfaSagligi.govdeMetni`) ise bilerek
 *    SİLİYOR ve yorumunda sebebini yazıyor: minify edilmiş bir JS dosyası tek
 *    başına sayfanın metin hacmini ikiye katlıyor. İki farklı tanım, geri
 *    alma kararını veren kapının kardeşinin yanlış diye ayıkladığı ölçüyü
 *    kullanması demekti; ölçüldü: görünür metni `<style>` içine sarmalayan bir
 *    dönüşüm buradan `SAGLIKLI` geçiyordu.
 */
function duzMetin(html) {
  try {
    const $ = cheerio.load(String(html || ''), null, belgeMi(html));
    $('script, style, noscript, template').remove();
    return $.root().text().replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

/**
 * Dönüşüm sonrası belge hâlâ sağlam mı.
 *
 * ⚠️⚠️ BU KAPI SESSİZ GEÇMEZ. Bu depoda aynı sınıf hata `validateDraft`
 *    katmanında yakalandı: dönüşüm "başarılı" dönüyor ama gövde boşalmış
 *    oluyordu. Yalnız EKLEME yaptığımız için metin KISALAMAZ; kısaldıysa bir
 *    şey yanlış düğümü vurmuş demektir ve o değişiklik geri alınır.
 *
 * ⚠️ Uzunluk eşiği %90: WordPress tarafındaki akla yatkınlık kapısıyla aynı
 *    eşik, iki taraf farklı karar vermesin.
 */
export function belgeSagligi(oncesiHtml, sonrasiHtml) {
  const gerekceler = [];
  const a = String(oncesiHtml || '');
  const b = String(sonrasiHtml || '');
  if (!b.trim()) gerekceler.push('BOS_CIKTI');
  if (b.length < a.length * 0.9) gerekceler.push('BELGE_KISALDI');
  if (/<\/body>/i.test(a) && !/<\/body>/i.test(b)) gerekceler.push('BODY_KAPANISI_YOK');
  /* ⚠️⚠️ ÖNCEKİ DÜZ METİN ÖNBELLEĞE ALINMIYOR, BİLEREK. Art arda uygulanan
     değişikliklerde bir adımın "sonrası" bir sonraki adımın "öncesi" oluyor,
     yani aynı belge iki kez ayrıştırılıyor ve bu bir hız kaybı. Önbellekli
     sürüm yazıldı ve GERİ ALINDI: mutasyon testinde önbelleğin bozuk (boş) bir
     değer taşıması, `METIN_KAYBI` kapısını ikinci değişiklikten itibaren
     SESSİZCE kapatıyordu. Sayfayı bozmaya karşı son kapının doğruluğu, çağıran
     tarafın taşıdığı bir değere bağlanamaz; sayfa başına tavan 3 olduğu için
     kazanılan süre de zaten küçük. */
  const metinA = duzMetin(a);
  const metinB = duzMetin(b);
  if (metinA && !metinB) gerekceler.push('GOVDE_BOSALDI');
  if (metinB.length < metinA.length) gerekceler.push('METIN_KAYBI');
  return { saglikli: gerekceler.length === 0, gerekceler };
}

/** Belgede bu kimlikle damgalanmış bir öğe var mı. */
function damgaVarMi($, id) {
  if (!id) return false;
  let bulundu = false;
  /* ⚠️ Öznitelik SEÇİCİSİYLE aranmıyor: kimlik içinde `"` ya da `]` geçerse
     seçici bozulur ve arama sessizce boş döner. Değer karşılaştırması güvenli. */
  $(`[${DAMGA_OZNITELIGI}]`).each((_, el) => {
    if ($(el).attr(DAMGA_OZNITELIGI) === String(id)) bulundu = true;
  });
  return bulundu;
}

/** `secici` ile eşleşen ve beklenen metni taşıyan ilk düğümü bulur. */
/**
 * Değişikliğin hedefi olan metin düğümü.
 *
 * ⚠️⚠️ BİRDEN ÇOK EŞLEŞME VARSA HİÇBİRİ SEÇİLMİYOR (09-06 denetim bulgusu).
 *    Eskiden İLK (seçici, metin) eşleşmesi dönüyordu. Parça kipinde seçici
 *    çapasız olduğu için aynı yapı sayfanın başka yerinde tekrarlarsa birden
 *    çok öğeyi tutuyor ve metin de birebir aynıysa yanlış öğe seçiliyordu;
 *    ölçüldü, asıl hedef dokunulmadan kalıyordu. Belirsizlikte tahmin etmek,
 *    müşterinin sayfasında bizim hiç bakmadığımız bir yeri değiştirmek demek.
 *
 * ⚠️ Kırılma yönü "uygulamamak" tarafında ve sebep kaydediliyor: sessizce
 *    yanlış yere yazmaktansa açıkça atlamak.
 */
function hedefMetinDugumu($, degisiklik) {
  const beklenen = String(degisiklik.veri?.metin ?? '');
  const adaylar = $(degisiklik.secici);
  const bulunanlar = [];
  for (let i = 0; i < adaylar.length; i += 1) {
    const el = adaylar[i];
    if (!Array.isArray(el.children)) continue;
    for (const cocuk of el.children) {
      if (metinDugumuMu(cocuk) && String(cocuk.data || '') === beklenen) {
        bulunanlar.push({ element: el, dugum: cocuk });
        break;
      }
    }
    if (bulunanlar.length > 1) return { belirsiz: bulunanlar.length };
  }
  if (!bulunanlar.length) return null;
  return bulunanlar[0];
}

function metinSarmalaUygula($, degisiklik) {
  const bulgu = hedefMetinDugumu($, degisiklik);
  if (bulgu?.belirsiz) {
    /* ⚠️ Birden çok öğe aynı seçiciyi ve aynı metni taşıyor: hangisinin
       ölçüldüğü bilinmiyor ve tahmin edilmiyor. */
    return { uygulandi: false, sebep: ATLAMA.ESLESMEDI, ayrinti: `${bulgu.belirsiz} aday` };
  }
  if (!bulgu) {
    /* Seçici hiç tutmadıysa "yapı değişmiş", tuttu ama metin tutmadıysa
       "içerik değişmiş". İkisi farklı teşhis, ayrı sebeple dönüyor. */
    return {
      uygulandi: false,
      sebep: $(degisiklik.secici).length ? ATLAMA.ESLESMEDI : ATLAMA.SECICI_BULUNAMADI,
    };
  }

  const yasak = yasakAtaVar(bulgu.dugum, degisiklik.yasakAtalar || []);
  if (yasak) return { uygulandi: false, sebep: ATLAMA.YASAK_ATA, ayrinti: yasak };

  const { baslangic, capa, etiket, oznitelikler } = degisiklik.veri || {};
  const metin = String(bulgu.dugum.data || '');
  if (metin.slice(baslangic, baslangic + String(capa || '').length) !== capa) {
    return { uygulandi: false, sebep: ATLAMA.METIN_KAYMIS };
  }

  const parcalar = sarmalayiciDugumler($, bulgu.dugum, baslangic, capa, etiket, oznitelikler, degisiklik.id);
  $(bulgu.dugum).replaceWith(parcalar);
  return { uygulandi: true, sebep: null };
}

function oznitelikUygula($, degisiklik) {
  const adaylar = $(degisiklik.secici);
  if (!adaylar.length) return { uygulandi: false, sebep: ATLAMA.SECICI_BULUNAMADI };
  /* ⚠️⚠️ BİRDEN FAZLA ADAY VARSA TAHMİN EDİLMİYOR (09-06 denetim bulgusu).
     `METIN_SARMALA` yolunda üç katman koruyor (tam metin eşitliği, damga,
     yasak ata) ama öznitelik yolunda TEK katman vardı: `eq(0)` + önceki değer
     karşılaştırması. Seçici birden çok öğeyi tutuyorsa hangisinin ölçüldüğünü
     bilmiyoruz ve yanlış öğeye yazmak, müşterinin sayfasında bizim hiç
     bakmadığımız bir yeri değiştirmek demek. */
  if (adaylar.length > 1) {
    return { uygulandi: false, sebep: ATLAMA.ESLESMEDI, ayrinti: `${adaylar.length} aday` };
  }
  const { ad, deger, oncekiDeger } = degisiklik.veri || {};
  const $el = adaylar.eq(0);
  const anlik = $el.attr(ad) ?? null;
  /* ⚠️ İDEMPOTANS BURADA DOĞAL: değer zaten yazılıysa dokunulmuyor. Damga
     özniteliği eklemeye gerek yok, çünkü öznitelik yazımı kendi kendini
     tanıyabiliyor; müşterinin öğesine fazladan bir damga basmak gereksiz
     gürültü olurdu. */
  if (anlik === String(deger ?? '')) return { uygulandi: false, sebep: ATLAMA.ZATEN_UYGULANMIS };
  /* ⚠️ Öznitelik aradan başkası tarafından değiştirildiyse üstüne yazmıyoruz:
     kullanıcının elle koyduğu değeri ezmek, geri alınamaz bir kayıp. */
  if (anlik !== (oncekiDeger ?? null)) return { uygulandi: false, sebep: ATLAMA.ESLESMEDI };
  $el.attr(ad, String(deger ?? ''));
  return { uygulandi: true, sebep: null };
}

/**
 * Değişiklik listesini SIRAYLA uygular.
 *
 * ⚠️⚠️ SIRAYLA VE TEK TEK: her adımdan sonra belge sağlığı ölçülüyor ve
 *    bozulduysa YALNIZ O ADIM geri alınıyor. Hepsini uygulayıp sonunda bakmak,
 *    "sayfa bozuldu ama hangisi bozdu bilmiyoruz" demek olurdu.
 *
 * ⚠️⚠️ HİÇBİR DEĞİŞİKLİK UYGULANMADIYSA GİRDİ AYNEN GERİ DÖNÜYOR. cheerio'nun
 *    yeniden serileştirmesi belgeyi normalize ediyor (`<!doctype html>` →
 *    `<!DOCTYPE html>`, satır sonu düşüyor); değişiklik yokken bu gürültüyü
 *    müşterinin sayfasına basmak, yaptığımızdan fazlasını yapmak olurdu.
 *
 * @param {object} p
 * @param {string} p.html
 * @param {Array<object>} p.degisiklikler
 * @param {string} [p.kanal] EDGE | WORDPRESS | MANUAL
 * @param {boolean} [p.insanOnayi] kademe 2 değişiklikler için zorunlu
 * @param {boolean|null} [p.govdeAcik] koşullu kanalda (WordPress) müşterinin gövde ayarı
 */
export function degisiklikleriUygula({
  html, degisiklikler = [], kanal = 'EDGE', insanOnayi = false, govdeAcik = null,
} = {}) {
  const kaynak = String(html || '');
  if (!kaynak.trim()) {
    return {
      oncesi: kaynak,
      sonrasi: kaynak,
      degisti: false,
      uygulanan: [],
      atlanan: (degisiklikler || []).map((d) => ({ id: d?.id ?? null, tur: d?.tur ?? null, sebep: ATLAMA.BOS_KAYNAK })),
    };
  }

  let { $ } = belgeAyristir(kaynak);
  /* ⚠️⚠️ İLK ADIMIN SAĞLIK KIYASI DA AYRIŞTIRILMIŞ HÂLLE YAPILIYOR (09-06
     denetim bulgusu). Eskiden `anlik = kaynak` idi, yani ilk adımda "ham HTML"
     ile "parse5'in yeniden ürettiği HTML" karşılaştırılıyordu ve bu iki dize
     karşılaştırılabilir değil. Ölçüldü: bozuk şablonun aynı özniteliği tekrar
     tekrar bastığı bir sayfada parse5 fazlalıkları düşürüyor, uzunluk 4559'dan
     183'e iniyor ve SAĞLAM bir sayfada hiçbir değişiklik uygulanmayıp sebep
     olarak "belge bozuldu" yazılıyordu; yanlış teşhis.
     ⚠️ "Hiç değişiklik yoksa girdiyi AYNEN döndür" davranışı bozulmuyor: onu
        `degisti` bayrağı koruyor, `anlik` değil. */
  let anlik = $.html();
  const uygulanan = [];
  const atlanan = [];
  const dizeTabanli = DIZE_TABANLI_KANALLAR.includes(kanal);

  for (const degisiklik of degisiklikler || []) {
    /* ⚠️⚠️ SEBEPSİZ ATLAMA YOK (09-06 denetim bulgusu). Nesne olmayan eleman
       `atlanan`a hiçbir kayıt bırakmadan geçiliyordu; dört bozuk girdi izsiz
       kayboluyordu ve bu dosyanın `ATLAMA` doktrini "her atlama bir sebep
       kodu taşır" diyor. Tetiklemesi bozuk bir çağıran gerektiriyor ama
       kuralın deliği kalmamalı: sessizce kaybolan girdi, çağıranın hatasını
       görünmez yapar. */
    if (!degisiklik || typeof degisiklik !== 'object') {
      /* ⚠️ Kayıt ŞEKLİ kardeşleriyle aynı (nesne): iki farklı şekil, raporu
         okuyan tarafta ikinci bir ayrıştırma gerektirirdi. */
      atlanan.push({ id: null, tur: null, sebep: ATLAMA.BICIM_GECERSIZ, ayrinti: typeof degisiklik });
      continue;
    }
    const kimlik = { id: degisiklik.id ?? null, tur: degisiklik.tur ?? null };

    /* ⚠️ KANAL KAPISI ÖNCE: bir kanal gövdeye yazamıyorsa o kanalda üretilen
       gövde değişikliğini "uygulandı" saymak, kullanıcıya olmayan bir sonuç
       göstermek olurdu. */
    const kanalDurumu = kanaldaUygulanabilir({
      tur: degisiklik.tur,
      hedef: degisiklik.hedef || 'govde',
      kanal,
      govdeAcik,
    });
    if (!kanalDurumu.uygulanabilir) {
      /* ⚠️⚠️ "BİLMİYORUZ" AYRI SEBEP KODUYLA DÖNÜYOR. `risk.js` koşullu kanalda
         (WordPress `apply_body`) üçüncü bir yanıt veriyor ve ikisini tek kovaya
         atmak, "müşteri kapatmış" ile "biz ölçemedik" cümlelerini birbirine
         karıştırırdı; bu depoda `null` ile `0` ayrımı her yerde korunuyor. */
      atlanan.push({
        ...kimlik,
        sebep: kanalDurumu.bilinmiyor ? ATLAMA.KANAL_BILINMIYOR : ATLAMA.KANALDA_UYGULANAMAZ,
        ayrinti: kanalDurumu.sebep,
      });
      continue;
    }

    /* ⚠️⚠️ DİZE TABANLI KANALDA HAM EŞLEŞME ŞART. O taraf `oncesi` alanını ham
       HTML'de düz metin olarak arıyor; ham parça çıkarılamamışsa değişiklik
       orada ASLA uygulanmaz. "Uygulandı" saymak yerine sebebiyle atlanıyor. */
    if (dizeTabanli && degisiklik.hamEslesme === false) {
      atlanan.push({ ...kimlik, sebep: ATLAMA.HAM_ESLESME_YOK, ayrinti: degisiklik.hamSebep ?? null });
      continue;
    }

    /* ⚠️⚠️ KADEME 2 İNSAN ONAYI OLMADAN UYGULANMIYOR ve bu kapı `risk.js`
       politikasından okunuyor, burada tekrar tanımlanmıyor. */
    if (turPolitikasi(degisiklik.tur).insanOnayi && insanOnayi !== true) {
      atlanan.push({ ...kimlik, sebep: ATLAMA.INSAN_ONAYI_YOK });
      continue;
    }

    /* ⚠️⚠️ İDEMPOTANSIN BİRİNCİ KAPISI VE EN ERKEN KAPI: aynı kimlikli damga
       sayfada varsa bu değişiklik zaten uygulanmış. Önkoşul kapısından ÖNCE
       bakılıyor, çünkü ikisi de aynı ikinci koşumda tetikleniyor ve "zaten
       uygulandı" ile "önkoşul bozuldu" farklı teşhisler; sırayı ters kurunca
       kullanıcı kendi eklediğimiz bağlantıyı engel sanıyordu.
       ⚠️ Yalnız metin karşılaştırmasına güvenen bir sürüm, sayfada AYNI
       metinden ikinci bir düğüm olduğunda (tekrarlanan paragraf, footer
       cümlesi) ikinci koşumda ONU da bağlantıya çeviriyordu. */
    if (damgaVarMi($, degisiklik.id)) {
      atlanan.push({ ...kimlik, sebep: ATLAMA.ZATEN_UYGULANMIS });
      continue;
    }

    const engel = (degisiklik.yoksaSecici || []).find((s) => {
      try { return $(s).length > 0; } catch { return false; }
    });
    if (engel) {
      atlanan.push({ ...kimlik, sebep: ATLAMA.ONKOSUL_BOZULDU, ayrinti: engel });
      continue;
    }

    let sonuc;
    if (degisiklik.islem === ISLEM.METIN_SARMALA) sonuc = metinSarmalaUygula($, degisiklik);
    else if (degisiklik.islem === ISLEM.OZNITELIK_YAZ) sonuc = oznitelikUygula($, degisiklik);
    else sonuc = { uygulandi: false, sebep: ATLAMA.BILINMEYEN_ISLEM };

    if (!sonuc.uygulandi) {
      atlanan.push({ ...kimlik, sebep: sonuc.sebep, ayrinti: sonuc.ayrinti ?? null });
      continue;
    }

    const yeni = $.html();
    const saglik = belgeSagligi(anlik, yeni);
    if (!saglik.saglikli) {
      /* ⚠️ GERİ ALMA: bozulan adımı iptal etmenin en güvenli yolu, belgeyi
         bozulmadan önceki dizeden yeniden ayrıştırmak. Ters işlem yazmak
         (öğeyi söküp metni birleştirmek) ikinci bir hata kaynağı olurdu. */
      $ = belgeAyristir(anlik).$;
      atlanan.push({ ...kimlik, sebep: ATLAMA.BELGE_BOZULDU, ayrinti: saglik.gerekceler.join(',') });
      continue;
    }
    anlik = yeni;
    uygulanan.push({
      ...kimlik,
      secici: degisiklik.secici,
      oncesi: degisiklik.oncesi,
      sonrasi: degisiklik.sonrasi,
      hamEslesme: degisiklik.hamEslesme ?? null,
    });
  }

  const degisti = uygulanan.length > 0;
  return {
    oncesi: kaynak,
    sonrasi: degisti ? anlik : kaynak,
    degisti,
    uygulanan,
    atlanan,
  };
}

export default {
  ISLEM,
  ATLAMA,
  HAM_SEBEP,
  HAM_METIN_ETIKETLERI,
  DIZE_TABANLI_KANALLAR,
  DAMGA_OZNITELIGI,
  EN_FAZLA_HAM_BAGLAM,
  TURLER,
  belgeMi,
  belgeAyristir,
  hamAralik,
  govdeKoku,
  dugumSecicisi,
  yasakAtaVar,
  guvenliMetinDugumleri,
  metinSarmalaDegisikligi,
  oznitelikDegisikligi,
  belgeSagligi,
  degisiklikleriUygula,
};
