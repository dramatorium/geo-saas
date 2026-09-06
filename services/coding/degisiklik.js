/**
 * SAYFA DEĞİŞİKLİĞİ DEFTERİ, tek tek geri alınabilir kod değişikliği kaydı.
 *
 * ⚠️⚠️ BU MODÜL MÜŞTERİNİN SİTESİNE YAZMIYOR. Bu klasörde ağ ve dosya yazımı
 *    nöbetçiyle kapalı (bkz. `test/kod-ajani.test.js`); burada olan tek şey
 *    DEFTER TUTMAK. Canlı yazımı kanal katmanı yapıyor (Cloudflare Worker,
 *    WordPress eklentisi ya da müşterinin eli). Deftere "uygulandı" yazmak,
 *    "canlıda doğrulandı" demek DEĞİL; ikisi ayrı durum ve bilerek ayrı.
 *
 * ⚠️⚠️ DEFTERİN VAROLUŞ SEBEBİ GERİ ALMAK. Bir değişikliği geri alabilmek için
 *    üç şeyin kalıcı olması gerekiyor: nerede olduğu (`secici`), önceki hâli
 *    (`oncesi`) ve hangi kanaldan yazıldığı (`kanal`). `oncesi` yoksa geri alma
 *    bir tahmine dönüşür; o yüzden böyle bir satır geri alınamaz sayılıyor ve
 *    bu, tıklandığı an değil KAYIT AÇILDIĞI an söyleniyor.
 *
 * ⚠️⚠️ KAPILAR KODA GÖMÜLÜ, AYARDAN AÇILMIYOR:
 *      1. Her sorgu `tenantId` kapsamında; çapraz kiracıya erişim yok.
 *      2. Kademe 2 (sayfayı bozabilen) onaysız UYGULANDI'ya geçemiyor.
 *      3. Kademe 0 dışında TOPLU uygulama yok.
 *      4. Terminal durumdan (GERI_ALINDI, REDDEDILDI) çıkış yok.
 *      5. Uygulanamayan değişiklik BASARISIZ değil; sebebi yazılı, durumu yerinde.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { canonicalUrlKey } from '../studio/urlKey.js';
import { degisiklikIcerigiDenetle } from './degisiklikDenetimi.js';
import {
  KADEME, POLITIKA, TURLER, turKademesi, KANAL_GUCU, kanaldaUygulanabilir,
} from './risk.js';

/** Değişikliğin yaşam döngüsü (Prisma `DegisiklikDurumu` ile birebir). */
export const DURUM = Object.freeze({
  ONERILDI: 'ONERILDI',
  ONAYLI: 'ONAYLI',
  UYGULANDI: 'UYGULANDI',
  DOGRULANDI: 'DOGRULANDI',
  GERI_ALINDI: 'GERI_ALINDI',
  BASARISIZ: 'BASARISIZ',
  REDDEDILDI: 'REDDEDILDI',
});

/**
 * İzinli geçişler.
 *
 * ⚠️⚠️ `ONERILDI -> UYGULANDI` LİSTEDE VE BU DOĞRU: kademe 0 ve 1 insan onayı
 *    istemiyor, o kademelerde ayrı bir onay adımı zorunlu kılmak kullanıcıyı
 *    anlamsız tıklamaya boğar ve gerçek onayın (kademe 2) değerini düşürürdü.
 *    Kademe 2'yi bu yoldan geçirmeyen şey durum tablosu değil, `uygulamaKapisi`.
 *
 * ⚠️⚠️ `BASARISIZ -> UYGULANDI` YOK, `BASARISIZ -> ONAYLI` VAR. Başarısız bir
 *    yazımı doğrudan "uygulandı" yapmak, hiç denenmemiş ikinci denemeyi başarılı
 *    saymak olurdu; tekrar denemek isteyen ONAYLI'ya döner ve kapılardan yeniden
 *    geçer.
 *
 * ⚠️ `GERI_ALINDI` bu tabloda hiçbir durumdan ERİŞİLEBİLİR DEĞİL: geri alma
 *    `geriAl()` üzerinden yapılıyor, çünkü `oncesi` kapısı orada. Tabloya
 *    eklemek, `durumGecir` ile o kapıyı atlamak demekti.
 */
export const GECISLER = Object.freeze({
  ONERILDI: Object.freeze([DURUM.ONAYLI, DURUM.UYGULANDI, DURUM.REDDEDILDI, DURUM.BASARISIZ]),
  ONAYLI: Object.freeze([DURUM.UYGULANDI, DURUM.REDDEDILDI, DURUM.BASARISIZ]),
  UYGULANDI: Object.freeze([DURUM.DOGRULANDI, DURUM.BASARISIZ]),
  DOGRULANDI: Object.freeze([]),
  GERI_ALINDI: Object.freeze([]),
  BASARISIZ: Object.freeze([DURUM.ONAYLI, DURUM.REDDEDILDI]),
  REDDEDILDI: Object.freeze([]),
});

/** Geri alınabilmesi için satırın canlıda uygulanmış olması gerekiyor. */
const UYGULANMIS_DURUMLAR = Object.freeze([DURUM.UYGULANDI, DURUM.DOGRULANDI]);

/** Geçerli hedefler. Kanalın yazma gücü bu ayrıma bağlı. */
export const HEDEFLER = Object.freeze(['head', 'govde']);

/** Tek çağrıda işlenebilecek en fazla satır. Daha büyüğü insan gözünden kaçar. */
export const EN_FAZLA_TOPLU = 50;

/** Bir metin alanının en fazla uzunluğu (satır sınırsız büyümesin). */
export const EN_FAZLA_METIN = 100000;

/** Listeleme tavanı. */
const LISTE_TAVANI = 200;

function metin(deger, tavan = EN_FAZLA_METIN) {
  if (deger === null || deger === undefined) return null;
  const s = String(deger);
  return s.length > tavan ? s.slice(0, tavan) : s;
}

/**
 * Tür sözlükte GERÇEKTEN tanımlı mı.
 *
 * ⚠️⚠️ `TURLER[tur]` DEĞİL, `Object.hasOwn`. Düz sözlükte `TURLER['constructor']`
 *    prototipten dolu döner; tür adı istek gövdesinden ya da kuyruk işinden
 *    geldiği için bu, kademesi tanımsız bir "tür"ün onay kapısına kadar
 *    ilerlemesi demekti. Aynı düzeltme `risk.js` içinde de yapıldı.
 */
function turTanimli(tur) {
  return typeof tur === 'string' && Object.hasOwn(TURLER, tur);
}

/**
 * Satırın GERÇEK risk kademesi.
 *
 * ⚠️⚠️ TÜRÜN KADEMESİ İLE KOLONUN BÜYÜĞÜ ALINIYOR, biri seçilmiyor. Sebep:
 *    iki kaynak da tek başına gevşetilebilir. Kolon bir göç betiğiyle ya da
 *    eski bir sürümle yanlış yazılmış olabilir; tür sözlüğü ise yarın bir türü
 *    daha düşük kademeye taşıyabilir. Büyüğü almak, iki yoldan hiçbirinin
 *    kademe 2 kapısını AŞAĞI çekememesi demek.
 *
 * ⚠️ Tanınmayan tür EN RİSKLİ sayılıyor ve hata fırlatılmıyor: sözlükten
 *    kaldırılmış bir türü taşıyan eski satır yüzünden panelin 500 vermesi,
 *    o satırı okunamaz yapardı; okunamayan satır da geri alınamaz.
 */
export function kademeCoz(satir) {
  let turKademe = KADEME.YURUTME;
  if (turTanimli(satir?.tur)) turKademe = turKademesi(satir.tur);
  const kolon = Number.isInteger(satir?.kademe) ? satir.kademe : KADEME.YURUTME;
  const sonuc = Math.max(turKademe, kolon);
  return POLITIKA[sonuc] ? sonuc : KADEME.YURUTME;
}

/** Satırın politikası (kademeden). */
function politikaCoz(satir) {
  return POLITIKA[kademeCoz(satir)];
}

/**
 * Bu satır bugün bu kanaldan yazılabilir mi.
 *
 * ⚠️⚠️ SATIRDA SAKLANMIYOR, HER OKUMADA HESAPLANIYOR. Kanalın gücü bugünkü
 *    kodun bir özelliği ve gerçekten değişiyor: eklentinin gövde yazıcısı
 *    1.15.0 ile geldi ve `risk.js` içindeki ölçüm aynı gün güncellendi. Satıra
 *    yazılsaydı defter o gün yalan söylemeye başlar ve kimse fark etmezdi.
 *
 * ⚠️⚠️ ÜÇÜNCÜ YANIT KORUNUYOR: `bilinmiyor`. WordPress eklentisi gövde yazımı
 *    ayarını sunucuya bildirmiyor; çağıran söylemedikçe bilmiyoruz ve bilmemek
 *    "evet" değil. `govdeAcik` bu yüzden yukarıdan geçiriliyor, burada
 *    varsayılmıyor.
 */
function kanalDurumu(satir, govdeAcik = null) {
  if (!satir || !turTanimli(satir.tur)) {
    return { uygulanabilir: false, bilinmiyor: false, sebep: `Tanınmayan değişiklik türü: ${satir?.tur}` };
  }
  return kanaldaUygulanabilir({
    tur: satir.tur, hedef: satir.hedef, kanal: satir.kanal, govdeAcik,
  });
}

/**
 * Bu satır geri alınabilir mi (saf; veritabanına bakmıyor).
 *
 * ⚠️⚠️ SIRA ÖNEMLİ: önce `oncesi`, sonra durum. `oncesi` eksikliği KALICI bir
 *    kusur, durum ise geçici. Kullanıcı "bu değişiklik geri alınamaz" cümlesini
 *    uygulamadan ÖNCE görmeli; uygulandıktan sonra söylemek, geri alma
 *    düğmesine basıldığı anda kötü haber vermek olurdu.
 *
 * ⚠️⚠️ SESSİZ BAŞARI YOK. `oncesi` boşken "geri aldık" deyip hiçbir şey
 *    yapmamak, bu depoda tekrar tekrar düzeltilen hata sınıfının kendisi:
 *    yapılmamış işi yapılmış göstermek.
 */
export function geriAlinabilirMi(satir) {
  if (!satir) return { geriAlinabilir: false, sebep: 'Kayıt bulunamadı.' };
  if (!String(satir.oncesi ?? '').trim()) {
    return {
      geriAlinabilir: false,
      sebep: 'Bu değişikliğin önceki hâli kaydedilmedi, bu yüzden otomatik geri alınamaz. '
        + 'Sayfadaki eski içeriği elinizle geri koymanız gerekiyor.',
    };
  }
  if (!UYGULANMIS_DURUMLAR.includes(satir.durum)) {
    return {
      geriAlinabilir: false,
      sebep: satir.durum === DURUM.GERI_ALINDI
        ? 'Bu değişiklik zaten geri alındı.'
        : 'Bu değişiklik sitede uygulanmış durumda değil, geri alınacak bir şey yok.',
    };
  }
  return { geriAlinabilir: true, sebep: null };
}

/**
 * Satırı panelin okuyabileceği hâle getirir.
 *
 * ⚠️ Ham satır alanları KORUNUYOR, üzerine hesaplananlar ekleniyor: çağıran
 *    `oncesi`/`sonrasi` gibi alanlara hâlâ doğrudan ulaşabilsin.
 */
function zenginlestir(satir, govdeAcik = null) {
  if (!satir) return null;
  const kademe = kademeCoz(satir);
  const politika = POLITIKA[kademe];
  const kanal = kanalDurumu(satir, govdeAcik);
  const geri = geriAlinabilirMi(satir);
  return {
    ...satir,
    etkinKademe: kademe,
    kademeAdi: politika.ad,
    kademeAciklamasi: politika.aciklama,
    insanOnayiGerekli: politika.insanOnayi,
    topluUygulanabilir: politika.topluUygulanabilir,
    /* Hangi ölçümün yapılması gerektiği; ⚠️ ölçümü BU MODÜL yapmıyor. */
    dogrulamaTuru: politika.canliDogrulama,
    kanalYazabilir: kanal.uygulanabilir,
    /* ⚠️ "Hayır" ile "bilmiyoruz" AYRI alan: ikisini tek boolean'a indirmek,
       ölçemediğimiz bir şeyi ölçmüş gibi göstermek olurdu. */
    kanalBilinmiyor: kanal.bilinmiyor === true,
    kanalSebebi: kanal.sebep,
    geriAlinabilir: geri.geriAlinabilir,
    geriAlinamamaSebebi: geri.sebep,
  };
}

/** Kiracı kapsamında tek satır okur; yoksa 404. */
async function satirGetir({ tenantId, degisiklikId, db }) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  if (!degisiklikId) throw new AppError('Değişiklik kimliği zorunlu.', 400);
  /* ⚠️⚠️ `tenantId` BURADA, `id` YETMEZ. Kimlik istekten geliyor; tek satıra
     kilitlemek "doğru satır" demek değil, "tek satır" demek. Bu süzgeç
     kalkarsa başka bir müşterinin sayfası geri alınabilir. */
  const satir = await db.sayfaDegisikligi.findFirst({ where: { id: degisiklikId, tenantId } });
  if (!satir) throw new AppError('Değişiklik bulunamadı.', 404);
  return satir;
}

/**
 * Yeni bir değişiklik kaydı açar (durum: ONERILDI).
 *
 * ⚠️⚠️ `kademe` ÇAĞIRANDAN ALINMIYOR, türden türetiliyor. Kabul edilseydi
 *    `SCRIPT_DEFER` için 0 geçen bir çağrı, sayfayı bozabilen bir değişikliği
 *    onaysız uygulanabilir yapardı. Kademe bir parametre değil, bir sonuç.
 *
 * ⚠️⚠️ DURUM DA ÇAĞIRANDAN ALINMIYOR. "Zaten uygulandı" diye açılan bir kayıt
 *    bütün merdiveni (onay, kanal denetimi, uygulama damgası) atlardı.
 *
 * ⚠️ BUGÜN UYGULANAMAYAN DEĞİŞİKLİK DE KAYDEDİLİYOR. Yazma anında kanal
 *    denetimi yapıp reddetseydik MANUEL kanal hiç kullanılamazdı (o kanal
 *    tanımı gereği hiçbir yere otomatik yazmıyor, müşteri elle uyguluyor) ve
 *    "eklentiniz gövdeye yazamıyor" bilgisi hiç görünmezdi.
 */
export async function degisiklikYaz({
  tenantId,
  sayfaUrl,
  tur,
  hedef,
  kanal,
  secici = null,
  oncesi = null,
  sonrasi = null,
  gerekce = null,
  db = prisma,
} = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  if (typeof sayfaUrl !== 'string' || !sayfaUrl.trim()) {
    throw new AppError('Sayfa adresi zorunlu.', 400);
  }
  if (!turTanimli(tur)) {
    throw new AppError(`Tanınmayan değişiklik türü: ${tur}`, 400, { kod: 'BILINMEYEN_TUR' });
  }
  if (!HEDEFLER.includes(hedef)) {
    throw new AppError(`Tanınmayan hedef: ${hedef}`, 400, { kod: 'BILINMEYEN_HEDEF' });
  }
  if (!(typeof kanal === 'string' && Object.hasOwn(KANAL_GUCU, kanal))) {
    throw new AppError(`Tanınmayan kanal: ${kanal}`, 400, { kod: 'BILINMEYEN_KANAL' });
  }

  /* ⚠️ Yalnız boşluktan oluşan `oncesi` NULL'a çevriliyor. Sebep ölçülebilir:
     "boş" tanımı iki yerde (saf yardımcıda `trim`, özet sorgusunda SQL) aynı
     olsun. Gerçek içerik taşıyan metin AYNEN korunuyor, çünkü baştaki/sondaki
     boşluk geri yazarken önemli olabilir. */
  /* ⚠️⚠️ İÇERİK DENETİMİ BURADA, ÇÜNKÜ BURASI TEK YAZMA KAPISI. Uçta yapmak,
     yarın eklenen ikinci bir üreticinin (kuyruk işi, iç servis) kapıyı
     atlaması demekti. Denetim `tur` ile İÇERİĞİ karşılaştırıyor: `tur` eskiden
     yalnız kademe etiketini seçiyordu ve `sonrasi`nın o türle ilgisi olup
     olmadığına hiçbir katman bakmıyordu (ölçüldü: `ALT_METIN` etiketiyle
     `<script>` deftere girip müşterinin canlı sayfasına çıkıyordu). */
  degisiklikIcerigiDenetle({ tur, oncesi, sonrasi });

  const oncesiTemiz = String(oncesi ?? '').trim() ? metin(oncesi) : null;

  const temizUrl = metin(sayfaUrl.trim(), 2048);
  const veri = {
    tenantId,
    sayfaUrl: temizUrl,
    /* ⚠️⚠️ NORMALLEŞTİRİLMİŞ ANAHTAR DA YAZILIYOR ve arama BUNDAN yapılıyor.
       Eklenti sayfayı `https://www.x.com/urun/` diye bildirirken defterde
       `https://x.com/urun` yazıyor olabiliyor (www, sondaki eğik çizgi, yüzde
       kodlama, NFC/NFD). Ham metin eşleştirmek bu farkların her birinde SESSİZ
       sıfır sonuç veriyordu: değişiklik uygulanmıyor ve hiçbir yerde uyarı
       çıkmıyor.
       ⚠️ Ayrıştırılamayan adres için `null`: uydurmak, yanlış sayfaya
          uygulamaktan daha kötü. O satır bu yoldan bulunamaz ve bulunmaması
          doğru olan. */
    sayfaUrlKey: canonicalUrlKey(temizUrl),
    tur,
    kademe: turKademesi(tur),
    hedef,
    kanal,
    secici: metin(secici, 2048),
    oncesi: oncesiTemiz,
    sonrasi: metin(sonrasi),
    gerekce: metin(gerekce),
    durum: DURUM.ONERILDI,
  };

  /* ⚠️⚠️ TEKİLLEŞTİRME, ÇÜNKÜ KUYRUK İŞLERİ YENİDEN DENENİYOR (attempts: 5).
     Öneriyi yazdıktan sonra patlayan bir iş, yeniden denendiğinde aynı öneriyi
     ikinci kez yazardı ve panelde aynı düzeltme iki kez görünürdü.
     ⚠️ Yalnız AÇIK öneriler (ONERILDI/ONAYLI) tekilleştiriliyor: uygulanmış ya
        da geri alınmış bir değişikliğin aynısı yeniden önerilebilmeli, yoksa
        geri alınan bir düzeltme bir daha hiç önerilemezdi.
     ⚠️ Bu OKU-SONRA-YAZ, veritabanı kısıtı DEĞİL: aynı anda koşan iki iş yine
        iki satır yazabilir. Kısıt (`@@unique([tenantId, sayfaUrl, tur, secici])`)
        bilerek konmadı; aynı seçicide ikinci bir düzeltmeyi (önce geç yükleme,
        sonra en/boy) kalıcı olarak imkânsız kılardı. */
  /* ⚠️⚠️ ANAHTAR `hedef` VE `kanal` DA TAŞIMAK ZORUNDA (09-06 denetim bulgusu,
     ölçüldü). Eskiden yoktu ve sonuç sessiz yutmaydı: aynı düzeltme önce
     `EDGE` için yazılıyor, sonra `WORDPRESS` için istendiğinde var olan EDGE
     satırı geri dönüyordu. Çağıran bunu başarı sayıp "yazdım" diyordu; edge
     ucu WordPress kanalında SIFIR satır servis ediyordu. Kullanıcı "N düzeltme
     yazıldı" görüyor, sitesinde hiçbir şey değişmiyordu. Aynısı `head` için
     açılmış bir satırın `govde` isteğini yutmasında da geçerliydi. */
  const acikAyni = await db.sayfaDegisikligi.findFirst({
    where: {
      tenantId,
      sayfaUrl: veri.sayfaUrl,
      tur,
      hedef,
      kanal,
      secici: veri.secici,
      sonrasi: veri.sonrasi,
      durum: { in: [DURUM.ONERILDI, DURUM.ONAYLI] },
    },
  });
  /* ⚠️ TEKİLLEŞTİRİLEN SATIR AYIRT EDİLEBİLİR DÖNÜYOR: çağıran onu "yeni
     yazdım" saymasın. `icBaglantiKosumu` bunu sayıyordu ve rakam şişiyordu. */
  if (acikAyni) return { ...zenginlestir(acikAyni), yeni: false };

  const satir = await db.sayfaDegisikligi.create({ data: veri });
  return { ...zenginlestir(satir), yeni: true };
}

/**
 * Uygulama kapısı: bu satır ŞU AN uygulanabilir mi.
 *
 * ⚠️⚠️ İKİ AYRI KAPI, İKİ AYRI SEBEP:
 *      · İnsan onayı: kademe 2 yanlışsa SAYFA ÇALIŞMAZ. Bu karar dış dünyaya
 *        çıkan bir işlem ve açık insan yetkisi istiyor.
 *      · Kanal gücü: değişiklik doğru olabilir ama kanal o bölgeye yazamıyor.
 *        Bu bir ARIZA DEĞİL, bir sınır; BASARISIZ yazmak müşteriye "sitenizde
 *        bir şey bozuldu" dedirtir ve gerçek çözümü (kanal değiştirmek) gizler.
 *
 * ⚠️ Onay kapısı DURUMA DEĞİL `onaylayanId`YE bakıyor. Durum ileride başka bir
 *    yoldan (toplu işlem, göç betiği) ONAYLI yazılabilir; onaylayan kişi
 *    kimliği ise ancak bilerek yazılır.
 */
function uygulamaKapisi(satir, govdeAcik = null) {
  const politika = politikaCoz(satir);
  if (politika.insanOnayi && !satir.onaylayanId) {
    return {
      gecti: false,
      kod: 'INSAN_ONAYI_YOK',
      durum: 409,
      sebep: 'Bu değişiklik sayfanın çalışmasını etkileyebilir; önce bir kişinin onaylaması gerekiyor.',
    };
  }
  const kanal = kanalDurumu(satir, govdeAcik);
  if (!kanal.uygulanabilir) {
    /* ⚠️⚠️ "BİLMİYORUZ" DA UYGULAMAYI DURDURUYOR ve ayrı kodla dönüyor.
       Bilinmeyeni "yazabilir" saymak, hiç uygulanmamış bir değişikliği
       uygulandı diye deftere yazmak olurdu; tam tersini yapıp BASARISIZ yazmak
       ise olmayan bir arıza uydururdu. Doğru cevap "duruyor, sebebi bu". */
    return {
      gecti: false,
      kod: kanal.bilinmiyor ? 'KANAL_BILINMIYOR' : 'KANAL_YAZAMIYOR',
      durum: 409,
      sebep: kanal.sebep,
    };
  }
  return { gecti: true, kod: null, durum: 200, sebep: null };
}

/**
 * Durum makinesi.
 *
 * @param {object} p
 * @param {string} p.tenantId
 * @param {string} p.degisiklikId
 * @param {string} p.yeniDurum
 * @param {string|null} [p.kullaniciId] ONAYLI için zorunlu.
 * @param {string|null} [p.hataMesaji] BASARISIZ için zorunlu, REDDEDILDI'de gerekçe.
 * @param {boolean|null} [p.govdeAcik] Koşullu kanalda müşterinin gövde ayarı;
 *        verilmezse "bilinmiyor" ve uygulama durur.
 */
export async function durumGecir({
  tenantId, degisiklikId, yeniDurum, kullaniciId = null, hataMesaji = null,
  govdeAcik = null, db = prisma,
} = {}) {
  if (!(typeof yeniDurum === 'string' && Object.hasOwn(DURUM, yeniDurum))) {
    throw new AppError(`Tanınmayan durum: ${yeniDurum}`, 400);
  }
  const satir = await satirGetir({ tenantId, degisiklikId, db });

  /* ⚠️⚠️ GERİ ALMA BU KAPIDAN GEÇMİYOR. `durumGecir(..., 'GERI_ALINDI')`
     serbest bırakılsaydı `oncesi` denetimi atlanır ve önceki hâli olmayan bir
     satır "geri alındı" damgası yerdi; yani hiçbir şey yapmadan başarı. */
  if (yeniDurum === DURUM.GERI_ALINDI) {
    throw new AppError(
      'Geri alma bu yoldan yapılamaz; geri alma kendi denetiminden geçmek zorunda.',
      409,
      { kod: 'GERI_ALMA_AYRI_KAPI' },
    );
  }

  const izinli = GECISLER[satir.durum] || [];
  if (!izinli.includes(yeniDurum)) {
    throw new AppError(
      `Bu geçiş yapılamaz: ${satir.durum} -> ${yeniDurum}`,
      409,
      { kod: 'IZINSIZ_GECIS', mevcut: satir.durum, izinli },
    );
  }

  const veri = { durum: yeniDurum };

  if (yeniDurum === DURUM.ONAYLI) {
    /* ⚠️ Onaylayan kim olduğu yazılmadan onay kaydedilmiyor: kademe 2 kapısı
       tam da bu alana bakıyor ve "birisi onayladı" bir hesap sorulabilirlik
       kaydı değildir. */
    if (!kullaniciId) throw new AppError('Onaylayan kişi belirtilmeden onay kaydedilemez.', 400, { kod: 'ONAYLAYAN_YOK' });
    veri.onaylayanId = kullaniciId;
  }

  if (yeniDurum === DURUM.UYGULANDI) {
    const kapi = uygulamaKapisi(satir, govdeAcik);
    if (!kapi.gecti) {
      /* ⚠️ SEBEP SATIRA YAZILIYOR, SONRA FIRLATILIYOR. Yazım idempotent (aynı
         sebep, aynı satır), yani kuyruk işi yeniden denerse ikinci bir yan etki
         üretmiyor. Sessizce fırlatsaydık kullanıcı panelde hiçbir açıklama
         görmezdi ve arıza yanlış katmanda aranırdı. */
      await db.sayfaDegisikligi.updateMany({
        where: { id: satir.id, tenantId, durum: satir.durum },
        data: { hataMesaji: metin(kapi.sebep) },
      });
      throw new AppError(kapi.sebep, kapi.durum, { kod: kapi.kod });
    }
    veri.uygulananAn = new Date();
    /* Başarılı yazım, önceki engel notunu geçersiz kılıyor. */
    veri.hataMesaji = null;
  }

  if (yeniDurum === DURUM.REDDEDILDI) {
    /* ⚠️⚠️ REDDEDEN AYRI KOLONA YAZILIYOR, `onaylayanId`ye DEĞİL. Kademe 2
       kapısı `onaylayanId`ye bakıyor; reddeden kişiyi oraya yazmak,
       reddedilmiş bir satırı "onaylayanı var" gösterirdi ve ileride açılan
       bir geçişte kapı yanlış tarafa düşerdi. Bu ayrım bugüne kadar
       "reddedeni hiç yazma" diye çözülüyordu, yani soru cevapsızdı. */
    if (kullaniciId) veri.reddedenId = kullaniciId;
  }

  if (yeniDurum === DURUM.DOGRULANDI) {
    /* ⚠️⚠️ BU MODÜL DOĞRULAMA YAPMIYOR, damgayı vuruyor. Hangi ölçümün
       yapılması gerektiği `POLITIKA[kademe].canliDogrulama` alanında yazılı
       ("etiket yerinde" mi, "sayfa hâlâ çalışıyor" mu) ve okuma yüzeyinde
       çağırana veriliyor. Damgayı burada ölçüm yapmadan atmak, ölçümü yapan
       katmanın sorumluluğunu gizlemek olurdu; o yüzden sınır açıkça yazılı. */
    veri.dogrulananAn = new Date();
  }

  if (yeniDurum === DURUM.BASARISIZ) {
    /* ⚠️⚠️ SEBEPSİZ BASARISIZ KABUL EDİLMİYOR. Bu depoda dış servis hatasının
       koda yazılmaması bir kez pahalıya patladı (iyzico hata kodu hiçbir yere
       yazılmadığı için arıza günlerce yanlış katmanda arandı). Kanal ne dediyse
       o yazılsın. */
    if (!String(hataMesaji ?? '').trim()) {
      throw new AppError('Başarısız kaydı sebep yazılmadan açılamaz.', 400, { kod: 'SEBEP_YOK' });
    }
    veri.hataMesaji = metin(hataMesaji);
  }

  if (yeniDurum === DURUM.REDDEDILDI && String(hataMesaji ?? '').trim()) {
    /* ⚠️ Reddedeni `onaylayanId`ye YAZMIYORUZ: reddedilmiş bir satır
       "onaylayanı var" görünürse, kademe 2 kapısı ileride açılan bir geçişte
       yanlış tarafa düşer. Reddeden kişiyi ayrı tutmak için ayrı bir kolon
       gerekirdi; bu turda açılmadı (bilinen eksik). */
    veri.hataMesaji = metin(hataMesaji);
  }

  /* ⚠️ Koşullu yazım: beklenen ESKİ durum `where`de. İki istek aynı anda
     gelirse ikincisi 0 satır günceller ve yarışı sessizce kazanmaz. */
  const { count } = await db.sayfaDegisikligi.updateMany({
    where: { id: satir.id, tenantId, durum: satir.durum },
    data: veri,
  });
  if (!count) {
    throw new AppError('Değişikliğin durumu bu arada değişmiş olabilir.', 409, { kod: 'YARIS' });
  }

  return zenginlestir(
    await db.sayfaDegisikligi.findFirst({ where: { id: satir.id, tenantId } }),
    govdeAcik,
  );
}

/** Toplu çağrılarda kimlik listesini doğrular. */
function idListesi(idler) {
  const liste = [...new Set((Array.isArray(idler) ? idler : []).filter(Boolean).map(String))];
  if (!liste.length) throw new AppError('İşlenecek değişiklik seçilmedi.', 400, { kod: 'LISTE_BOS' });
  if (liste.length > EN_FAZLA_TOPLU) {
    throw new AppError(
      `Tek seferde en fazla ${EN_FAZLA_TOPLU} değişiklik işlenebilir.`,
      400,
      { kod: 'LISTE_UZUN' },
    );
  }
  return liste;
}

/**
 * TOPLU ONAY.
 *
 * ⚠️⚠️ TOPLU ONAY VAR AMA TOPLU UYGULAMA YOK, VE BU ÇELİŞKİ DEĞİL. Onay
 *    siteye dokunmuyor; uygulama dokunuyor. Kırk onaylı kademe 2 değişikliği
 *    bile TEK TEK uygulanıyor, çünkü sayfa bozulduğunda suçluyu bulmayı
 *    sağlayan şey uygulamanın tekilliği, onayın tekilliği değil.
 *    Alternatif (kademe 2'yi toplu onaydan da çıkarmak) bu fonksiyonu işlevsiz
 *    bırakırdı: kademe 0 ve 1 zaten onay istemiyor, yani onaylanacak tek şey
 *    kademe 2.
 *
 * ⚠️ Onay her satıra AYRI yazılıyor (`onaylayanId`), yani hesap sorulabilirlik
 *    toplu işlemde de satır düzeyinde kalıyor.
 *
 * ⚠️ Atlanan satır SESSİZ GEÇMİYOR, sebebiyle dönüyor: "kırkını onayladım"
 *    diyen bir yanıt, on ikisi zaten reddedilmişken yanlış olurdu.
 */
export async function topluOnayla({ tenantId, idler, kullaniciId, db = prisma } = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  if (!kullaniciId) throw new AppError('Onaylayan kişi belirtilmeden onay kaydedilemez.', 400, { kod: 'ONAYLAYAN_YOK' });
  const liste = idListesi(idler);

  const onaylanan = [];
  const atlanan = [];
  for (const id of liste) {
    try {
      const satir = await durumGecir({
        tenantId, degisiklikId: id, yeniDurum: DURUM.ONAYLI, kullaniciId, db,
      });
      onaylanan.push(satir.id);
    } catch (hata) {
      atlanan.push({ id, sebep: hata.message, kod: hata.details?.kod || null });
    }
  }
  return { onaylanan, atlanan, istenen: liste.length };
}

/**
 * TOPLU UYGULAMA, yalnız kademe 0.
 *
 * ⚠️⚠️ KADEME 0 DIŞINDA TOPLU UYGULAMA YOK (`POLITIKA[x].topluUygulanabilir`).
 *    Sebep somut: kırk değişiklik tek seferde basılıp sayfa bozulduğunda
 *    hangisinin bozduğunu bulmak imkânsızlaşır ve tek tek geri alma özelliği
 *    kâğıt üstünde kalır. Kademe 0 tanımı gereği var olan hiçbir şeyi
 *    değiştirmiyor, yani toplu basıldığında da sayfayı bozamaz.
 *
 * ⚠️⚠️ UYGUN OLMAYAN SATIR VARSA HİÇBİRİ UYGULANMIYOR (yan etkiden ÖNCE
 *    denetim). Alternatif "uygunları uygula, ötekileri atla" idi ve daha kötü:
 *    kullanıcı kırk değişikliği uyguladığını sanırken on ikisi yerinde durur,
 *    üstelik atlananların yarısı tam da elle uygulanması gereken riskli olanlar
 *    olurdu.
 *
 * ⚠️ Uygulama döngüsünde tek satır patlarsa FIRLATILMIYOR, rapora yazılıyor:
 *    burası yan etkiden sonrası ve fırlatmak, yeniden denenen bir kuyruk işinde
 *    baştaki satırları ikinci kez işlemeye çalışırdı. Durum kapısı zaten ikinci
 *    denemede aynı satırı geçirmiyor (idempotent).
 */
export async function topluUygula({ tenantId, idler, govdeAcik = null, db = prisma } = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  const liste = idListesi(idler);

  const satirlar = await db.sayfaDegisikligi.findMany({
    where: { tenantId, id: { in: liste } },
  });

  const bulunanIdler = new Set(satirlar.map((s) => s.id));
  const eksik = liste.filter((id) => !bulunanIdler.has(id));
  if (eksik.length) {
    /* ⚠️ Başka kiracının satırı da burada "bulunamadı" olur ve bu doğru:
       varlığını doğrulamak bile bilgi sızdırırdı. */
    throw new AppError('Seçilen değişikliklerden bazıları bulunamadı.', 404, { kod: 'BULUNAMADI', idler: eksik });
  }

  const riskli = satirlar.filter((s) => !POLITIKA[kademeCoz(s)].topluUygulanabilir);
  if (riskli.length) {
    throw new AppError(
      'Seçilenlerin arasında toplu uygulanamayacak değişiklikler var; bunlar tek tek uygulanmalı.',
      409,
      { kod: 'TOPLU_UYGULANAMAZ', idler: riskli.map((s) => s.id) },
    );
  }

  /* ⚠️⚠️ DURUM VE ONAY KAPILARI DA YAN ETKİDEN ÖNCE (09-06 denetim bulgusu).
     Eskiden yalnız kademe kapısı döngünün dışındaydı; durum makinesi, insan
     onayı ve kanal kapıları döngünün İÇİNDE denetleniyordu, yani ilk satırlar
     zaten uygulanmış oluyordu. Ölçüldü: üç kademe 0 satırından ortadaki
     `REDDEDILDI` (terminal) iken sonuç `uygulanan: 2, atlanan: 1` idi ve
     fonksiyonun kendi başlığı "uygun olmayan tek satır varsa HİÇBİRİ
     uygulanmaz" diyordu. İddia ile davranış ayrışıyordu.
     ⚠️ Bu bir ÖN DENETİM, kilit değil: iki eşzamanlı çağrı hâlâ araya
        girebilir ve o durumda `durumGecir`in koşullu yazımı tutuyor. Ama tek
        çağrının kendi içinde tutarsız kalması artık mümkün değil. */
  const uygunsuz = [];
  for (const s of satirlar) {
    /* ⚠️⚠️ ZATEN UYGULANMIŞ SATIR "UYGUNSUZ" DEĞİL, İDEMPOTANS. Kuyruk işleri
       yeniden deneniyor ve ikinci deneme fırlatırsa iş kalıcı olarak
       başarısız olur; oysa istenen sonuç zaten sağlanmış. O satırlar
       aşağıdaki döngüde `atlanan` olarak raporlanıyor. */
    if (UYGULANMIS_DURUMLAR.includes(s.durum)) continue;
    if (!(GECISLER[s.durum] || []).includes(DURUM.UYGULANDI)) {
      uygunsuz.push({ id: s.id, kod: 'IZINSIZ_GECIS', sebep: `Durumu "${s.durum}" olan satır uygulanamaz.` });
      continue;
    }
    const kapi = uygulamaKapisi(s, govdeAcik);
    if (!kapi.gecti) uygunsuz.push({ id: s.id, kod: kapi.kod, sebep: kapi.sebep });
  }
  if (uygunsuz.length) {
    throw new AppError(
      'Seçilenlerin arasında şu anda uygulanamayacak değişiklikler var; hiçbiri uygulanmadı.',
      409,
      { kod: 'TOPLU_UYGUN_DEGIL', ayrinti: uygunsuz },
    );
  }

  const uygulanan = [];
  const atlanan = [];
  for (const s of satirlar) {
    try {
      const guncel = await durumGecir({
        tenantId, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, govdeAcik, db,
      });
      uygulanan.push(guncel.id);
    } catch (hata) {
      atlanan.push({ id: s.id, sebep: hata.message, kod: hata.details?.kod || null });
    }
  }
  return { uygulanan, atlanan, istenen: liste.length };
}

/**
 * Geri alma planı: kapıları denetler, geri yazılacak içeriği verir, DURUMA
 * DOKUNMAZ.
 *
 * ⚠️⚠️ AYRI DURUYOR ÇÜNKÜ DOĞRU SIRA "ÖNCE YAZ, SONRA DEFTERE İŞLE". Bu modül
 *    siteye yazmıyor; kanal katmanı önce eski içeriği geri koyar, sonra
 *    `geriAl()` çağırır. Tersi sırada, kanal yazımı patlarsa defterde "geri
 *    alındı" yazan ama sitede duran bir değişiklik kalırdı ve GERI_ALINDI
 *    terminal olduğu için düzeltilemezdi.
 */
export async function geriAlmaPlani({ tenantId, degisiklikId, govdeAcik = null, db = prisma } = {}) {
  const satir = await satirGetir({ tenantId, degisiklikId, db });
  const karar = geriAlinabilirMi(satir);
  const kanal = kanalDurumu(satir, govdeAcik);
  return {
    ...karar,
    degisiklikId: satir.id,
    sayfaUrl: satir.sayfaUrl,
    hedef: satir.hedef,
    secici: satir.secici,
    kanal: satir.kanal,
    kanalYazabilir: kanal.uygulanabilir,
    kanalBilinmiyor: kanal.bilinmiyor === true,
    kanalSebebi: kanal.sebep,
    /* Kanalın sayfaya geri yazacağı içerik. Geri alınamayan satırda null. */
    geriYazilacak: karar.geriAlinabilir ? satir.oncesi : null,
    /* Bugün sayfada duran hâl; kanal bunu arayıp değiştiriyor. */
    suAndaki: satir.sonrasi,
  };
}

/**
 * TEK BİR değişikliği geri alınmış olarak deftere işler.
 *
 * ⚠️⚠️ TOPLU GERİ ALMA BİLEREK YOK. "Hepsini geri al" düğmesi, bozulan sayfayı
 *    düzeltirken hangi değişikliğin bozduğu bilgisini de siler; bir sonraki
 *    turda aynı kırk değişiklik yeniden önerilir ve aynı arıza tekrarlanır.
 *
 * ⚠️⚠️ `oncesi` BOŞ OLAN SATIR GERİ ALINMIYOR ve bu açıkça söyleniyor
 *    (`geriAlinabilirMi`). Sessizce başarı dönmek, kullanıcıya sitesinin eski
 *    hâline döndüğünü söylemek olurdu.
 */
export async function geriAl({
  tenantId, degisiklikId, kullaniciId = null, govdeAcik = null, db = prisma,
} = {}) {
  const plan = await geriAlmaPlani({ tenantId, degisiklikId, govdeAcik, db });
  if (!plan.geriAlinabilir) {
    throw new AppError(plan.sebep, 409, { kod: 'GERI_ALINAMAZ' });
  }

  const { count } = await db.sayfaDegisikligi.updateMany({
    where: {
      id: degisiklikId,
      tenantId,
      /* ⚠️ Yalnız uygulanmış satır geri alınabilir; koşul `where`de olduğu için
         araya giren bir başka geçiş bu yazımı sessizce ezmiyor. */
      durum: { in: UYGULANMIS_DURUMLAR },
    },
    data: {
      durum: DURUM.GERI_ALINDI,
      geriAlinanAn: new Date(),
      /* ⚠️ Geri alan da AYRI kolonda: "bu değişikliği kim geri aldı" sorusu
         bugüne kadar cevapsızdı ve `hataMesaji` sebep taşıyor, kimlik değil. */
      ...(kullaniciId ? { geriAlanId: kullaniciId } : {}),
      /* ⚠️ Kimin geri aldığı `hataMesaji`ye YAZILMIYOR: o alan sebep taşıyor,
         kimlik değil. Geri alanı tutmak için ayrı kolon gerekirdi (bilinen
         eksik); `kullaniciId` bugün yalnız çağıranın kaydı için alınıyor. */
      hataMesaji: kullaniciId ? metin(`Geri alındı (${kullaniciId}).`) : null,
    },
  });
  if (!count) {
    throw new AppError('Değişikliğin durumu bu arada değişmiş olabilir.', 409, { kod: 'YARIS' });
  }

  const satir = await db.sayfaDegisikligi.findFirst({ where: { id: degisiklikId, tenantId } });
  return {
    ...zenginlestir(satir, govdeAcik),
    /* Kanal katmanı sayfaya bunu geri yazar (ya da zaten yazdı). */
    geriYazilacak: plan.geriYazilacak,
  };
}

/**
 * Bir sayfanın değişiklik geçmişi (en yeniden eskiye).
 *
 * ⚠️ Geri alınamayan satırlar GİZLENMİYOR, işaretleniyor: sayfada duran ama
 *    geri alınamayan bir değişikliği listeden düşürmek, onu görünmez yapardı.
 */
export async function sayfaDegisiklikleri({ tenantId, sayfaUrl, govdeAcik = null, db = prisma } = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);
  if (typeof sayfaUrl !== 'string' || !sayfaUrl.trim()) {
    throw new AppError('Sayfa adresi zorunlu.', 400);
  }
  /* ⚠️⚠️ HEM ANAHTAR HEM HAM ADRES ARANIYOR. Yalnız anahtarla aramak, bu
     kolondan önce yazılmış satırları (anahtarı `null`) görünmez yapardı; yalnız
     ham adresle aramak ise düzeltilen sessiz-sıfır hatasının kendisiydi. */
  const anahtar = canonicalUrlKey(sayfaUrl.trim());
  const satirlar = await db.sayfaDegisikligi.findMany({
    where: {
      tenantId,
      OR: [
        { sayfaUrl: sayfaUrl.trim() },
        ...(anahtar ? [{ sayfaUrlKey: anahtar }] : []),
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: LISTE_TAVANI,
  });
  return satirlar.map((s) => zenginlestir(s, govdeAcik));
}

/**
 * Kiracının değişiklik özeti (panel kartı).
 *
 * ⚠️⚠️ "UYGULANDI" İLE "DOGRULANDI" AYRI SAYILIYOR. İkisini toplayıp tek sayı
 *    göstermek, ölçülmemiş bir yazımı ölçülmüş gibi sunmak olurdu; bu depoda
 *    aynı hata daha önce yayın tarafında bulundu ve düzeltildi.
 *
 * ⚠️ Geri alınamayan uygulanmış değişiklikler AYRI sayılıyor ve cümlesi de
 *    dönüyor: bu sayı sıfır değilse ürünün "her değişiklik geri alınabilir"
 *    vaadi o satırlar için geçerli değil ve bunu kullanıcının bilmesi gerekiyor.
 */
export async function ozet({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);

  const [durumGruplari, kademeGruplari, toplam, geriAlinamayan] = await Promise.all([
    db.sayfaDegisikligi.groupBy({ by: ['durum'], where: { tenantId }, _count: { _all: true } }),
    db.sayfaDegisikligi.groupBy({ by: ['kademe'], where: { tenantId }, _count: { _all: true } }),
    db.sayfaDegisikligi.count({ where: { tenantId } }),
    db.sayfaDegisikligi.count({
      where: {
        tenantId,
        durum: { in: UYGULANMIS_DURUMLAR },
        /* ⚠️ `degisiklikYaz` yalnız boşluktan oluşan metni null'a çeviriyor,
           yani bu iki koşul "boş" tanımının tamamını kapsıyor. */
        OR: [{ oncesi: null }, { oncesi: '' }],
      },
    }),
  ]);

  const durumlar = Object.fromEntries(Object.values(DURUM).map((d) => [d, 0]));
  for (const g of durumGruplari) durumlar[g.durum] = g._count?._all ?? 0;

  /* ⚠️ Onay bekleyenleri saymak için satırların KADEMESİNE bakmak gerekiyor;
     durum grupları bunu vermiyor. Yalnız `ONERILDI` satırları okunuyor ve
     tavan uygulanıyor: özet sorgusu bütün defteri belleğe almasın. */
  const onerilenler = await db.sayfaDegisikligi.findMany({
    where: { tenantId, durum: DURUM.ONERILDI },
    select: { tur: true, kademe: true },
    take: 5000,
  });
  const onayBekleyenSayisi = onerilenler.filter((s) => POLITIKA[kademeCoz(s)].insanOnayi).length;

  const kademeler = Object.fromEntries(Object.values(KADEME).map((k) => [k, 0]));
  for (const g of kademeGruplari) kademeler[g.kademe] = g._count?._all ?? 0;

  return {
    toplam,
    durumlar,
    kademeler,
    /* ⚠️⚠️ ONAY BEKLEYEN = KARAR VERİLMEMİŞ **VE İNSAN ONAYI İSTEYEN**
       (09-06 denetim bulgusu). Eskiden `ONERILDI` durumundaki HER satır
       sayılıyordu; ölçüldü: bir `PRECONNECT` (kademe 0) ve bir `GORSEL_LAZY`
       (kademe 1) yazıldığında panel "2 onay bekliyor" gösteriyor ve
       tıklanacak bir şey bulunmuyordu. Alanın kendi yorumu zaten "insan onayı
       isteyen" diyordu; davranış onunla ayrışmıştı.
       ⚠️ Kademe `kademeCoz` ile çözülüyor (tür ile kolonun BÜYÜĞÜ), ham kolon
          değil: ne sözlük ne kolon tek başına kapıyı gevşetebilsin. */
    onayBekleyen: onayBekleyenSayisi,
    /* ⚠️ Onay istemeyen ama henüz uygulanmamış satırlar AYRI: onlar da bir iş,
       ama "onay" değil "uygulama" bekliyorlar. */
    uygulamaBekleyen: durumlar[DURUM.ONERILDI] - onayBekleyenSayisi + durumlar[DURUM.ONAYLI],
    /* Yazıldı ama canlıda ölçülmedi. */
    dogrulamaBekleyen: durumlar[DURUM.UYGULANDI],
    geriAlinamayan,
    geriAlinamayanNotu: geriAlinamayan
      ? `${geriAlinamayan} değişikliğin önceki hâli kaydedilmediği için otomatik geri alınamıyor; `
        + 'bunları elle geri koymanız gerekir.'
      : null,
    /* ⚠️ Ürünün kendi sınırı özette de yazılı: bu sayılar defterin söyledikleri,
       sayfanın canlı hâlinin ölçümü değil. */
    not: 'Bu sayılar yapılan değişikliklerin kaydından geliyor; sayfanın canlı hâli ayrıca ölçülür.',
  };
}

export default {
  DURUM,
  GECISLER,
  HEDEFLER,
  EN_FAZLA_TOPLU,
  EN_FAZLA_METIN,
  geriAlinabilirMi,
  degisiklikYaz,
  durumGecir,
  topluOnayla,
  topluUygula,
  geriAlmaPlani,
  geriAl,
  sayfaDegisiklikleri,
  ozet,
};
