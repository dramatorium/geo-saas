/**
 * `deriveCompanyFromUrl` (services/companyName.js): companyName gönderilmediğinde
 * rapor başlığına yazılan ad. 08-14 denetiminde İKİ kusur ölçüldü ve ikisi de
 * hem controller'daki hem MCP'deki kopyada vardı:
 *   1. `'istanbulticaret'.charAt(0).toUpperCase()` → 'I' (Türkçe'de 'İ' olmalı).
 *   2. `https://blog.acme.com` → 'Blog' (alt alan adı marka sanılıyordu).
 *
 * ⚠️⚠️ İKİNCİ TURDA 2 NUMARANIN DÜZELTMESİ KENDİ REGRESYONUNU ÜRETTİ: listede
 *    OLMAYAN her çok parçalı sonekte sonek marka sanılıyordu (`acme.co.za` →
 *    'Co'). `SONEK_TABLOSU` o yüzden var: her sonek ailesinden en az bir örnek.
 *
 * ⚠️⚠️ ÜÇÜNCÜ TURDA BU DOSYA SAHTE GÜVENCE VERİRKEN YAKALANDI. Burada
 *    "hiçbir girdide eski davranıştan kötü sonuç vermez" diye MUTLAK bir kural
 *    kilitliydi ve yeşil geçiyordu, çünkü tablo o kuralı kıran girdileri
 *    içermiyordu. Denetim 9 karşı örnek ölçtü (`okulum.tr.gg` → 'Tr',
 *    `musteri.azurewebsites.net` → 'Azurewebsites', `acme.nsw.edu.au` → 'Nsw' …).
 *    Şimdi:
 *      - mutlak kural KALKTI; yerine tablo İLE SINIRLI, ölçülmüş bir karşılaştırma
 *        var (aşağıdaki "tabloda ölçülen girdilerde" testi),
 *      - kuralı kıran girdiler tabloya eklendi ve düzeltildi,
 *      - düzeltilemeyenler `BILINEN_SINIRLAR` içinde TEK TEK yazılı ve o testte
 *        beklenen çıktı bilerek YANLIŞ olan çıktıdır. Yani bir daha "test yeşil,
 *        demek ki kural doğru" yanılgısı olmasın.
 *
 * ⚠️ Bu dosya AĞSIZ ve saf: fonksiyon DNS'e/DB'ye dokunmuyor.
 * ⚠️ Türetilen ad JSON-LD Organization'a GİTMEZ (`/api/boost` companyName'i hâlâ
 *    zorunlu tutuyor); etki rapor başlığıyla sınırlı, o yüzden burada tek ölçüt
 *    doğruluk, davranış değişikliği riski değil.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveCompanyFromUrl } from '../../services/companyName.js';

/* host → beklenen marka adı. "Beklenen" = kayıt edilebilir alan adının etiketi,
   yani insanın o adrese bakınca okuduğu marka. */
const SONEK_TABLOSU = [
  // Tek parçalı sonek (temel dava)
  ['acme.com', 'Acme'],
  ['blog.acme.com', 'Acme'],
  ['mail.blog.acme.com', 'Acme'],
  // Bilinen çok parçalı sonekler
  ['lagantyapi.com.tr', 'Lagantyapi'],
  ['shop.acme.com.tr', 'Acme'],
  ['ornek.co.uk', 'Ornek'],
  /* ⚠️ LİSTEDE OLMAYAN çok parçalı sonekler. Denetçinin ikinci tur ölçümü tam
     olarak bu sekiz satırdı; ilk düzeltme hepsinde soneki marka sanıyordu.
     Bunlar GENEL_IKINCI_SEVIYE ağıyla kurtuluyor (sonek genel kategori kelimesi). */
  ['acme.co.za', 'Acme'],
  ['acme.co.kr', 'Acme'],
  ['nhs.gov.uk', 'Nhs'],
  ['acme.co.at', 'Acme'],
  ['acme.com.sg', 'Acme'],
  ['acme.com.ar', 'Acme'],
  ['acme.sch.uk', 'Acme'],
  ['acme.com.vn', 'Acme'],
  /* Listede olmayan sonek + alt alan adı: burada NE eski kod ('Blog') NE de ilk
     düzeltme ('Co') doğruyu veriyordu; yalnız geriye yürüyen sürüm veriyor. */
  ['blog.acme.co.za', 'Acme'],
  /* Barındırma/site kurucu sonekleri (PSL private). Bir TR esnafının Shopify
     mağazası ya da GitHub Pages vitrini bu adreslerde oluyor. */
  ['mysite.github.io', 'Mysite'],
  ['acme.myshopify.com', 'Acme'],
  ['kucukisletme.wixsite.com', 'Kucukisletme'],
  /* ⚠️⚠️ ÜÇÜNCÜ TUR KARŞI ÖRNEKLERİ (denetim `node` ile ölçtü). Bunların HEPSİNDE
     eski "ilk etiket" davranışı doğruyu veriyordu, ikinci tur kodu ise soneki ya
     da platform adını marka sanıyordu. Sekizi bu turda düzeltildi; dokuzuncusu
     (`firma.tokyo.jp`) BILINEN_SINIRLAR'da duruyor. */
  ['okulum.tr.gg', 'Okulum'],                    // bedava TR site kurucusu; önce 'Tr'
  ['musteri.azurewebsites.net', 'Musteri'],      // önce 'Azurewebsites'
  ['kobi.onrender.com', 'Kobi'],                 // önce 'Onrender'
  ['isletme.pythonanywhere.com', 'Isletme'],     // önce 'Pythonanywhere'
  ['magaza.blogspot.com.tr', 'Magaza'],          // ÜÇ parçalı private sonek; önce 'Blogspot'
  ['acme.nsw.edu.au', 'Acme'],                   // önce 'Nsw'
  ['sirket.act.gov.au', 'Sirket'],               // önce 'Act'
  ['acme.sa.edu.au', 'Acme'],                    // önce 'Sa'
  // .au ailesinin kısa biçimleri de bozulmamalı
  ['acme.edu.au', 'Acme'],
  ['blog.acme.edu.au', 'Acme'],
  ['blog.acme.nsw.edu.au', 'Acme'],
];

/**
 * ⚠️⚠️ BURADAKİ BEKLENEN ÇIKTILAR **DOĞRU DEĞİL**, ÖLÇÜLEN ÇIKTILAR.
 * Liste tabanlı çözümün nerede yetmediğini görünür tutuyorlar; testin sahte
 * güvence vermesinin panzehiri bu blok.
 * Biri düzelirse bu test KIRILIR: o zaman satırı buradan SONEK_TABLOSU'na taşı
 * ve services/companyName.js başındaki sınır notunu güncelle.
 * [host, ölçülen çıktı, doğrusu, neden düzeltilmedi]
 */
const BILINEN_SINIRLAR = [
  ['firma.tokyo.jp', 'Tokyo', 'Firma',
    '.jp coğrafi sonekleri: 47 vilayet + yüzlerce şehir. Tek başına tokyo.jp eklemek tabloyu yeşile boyar, aileyi çözmez.'],
  ['acme.yenibirplatform.com', 'Yenibirplatform', 'Acme',
    'PSL private bölümü binlerce satır; listede olmayan barındırıcı hep yanlış çıkacak.'],
  ['blog.gen.com', 'Blog', 'Gen',
    'Genel kategori kelimesi gerçekten markaysa geriye yürüme onu atlıyor. Eski kod da Blog veriyordu, regresyon değil.'],
  ['acme.schools.nsw.edu.au', 'Schools', 'Acme',
    'Sonek eşleşmesi üç etikette duruyor; dört parçalı sonekler kapsam dışı.'],
];

test('sonek tablosu: marka etiketi doğru, sonek etiketi marka sanılmıyor', () => {
  for (const [host, beklenen] of SONEK_TABLOSU) {
    assert.equal(deriveCompanyFromUrl(`https://${host}`), beklenen, `host: ${host}`);
    // `www.` ön eki sonucu değiştirmemeli.
    assert.equal(deriveCompanyFromUrl(`https://www.${host}`), beklenen, `host: www.${host}`);
  }
});

test('BİLİNEN SINIRLAR: liste tabanlı çözümün yetmediği girdiler (çıktı bilerek yanlış)', () => {
  for (const [host, olculen, dogrusu, neden] of BILINEN_SINIRLAR) {
    assert.notEqual(olculen, dogrusu, `sınır listesinde düzelmiş satır var: ${host}`);
    assert.equal(
      deriveCompanyFromUrl(`https://${host}`),
      olculen,
      `${host}: bu satır bilinen sınırdı (doğrusu '${dogrusu}', neden: ${neden}). `
      + 'Davranış değiştiyse satırı SONEK_TABLOSU\'na taşı ve modüldeki sınır notunu güncelle.',
    );
  }
  // Aynı host iki listede birden duramaz; yoksa "sınır" etiketi kaçış kapısına döner.
  const tabloHostlari = new Set(SONEK_TABLOSU.map(([h]) => h));
  for (const [host] of BILINEN_SINIRLAR) {
    assert.ok(!tabloHostlari.has(host), `${host} hem tabloda hem sınırlarda`);
  }
});

/**
 * Eski davranışla karşılaştırma. ⚠️ KAPSAMI SINIRLI, MUTLAK DEĞİL:
 * "hiçbir girdide eskisinden kötü olamaz" cümlesi ölçülerek çürütüldü
 * (`firma.tokyo.jp` → 'Tokyo', eski kod 'Firma' veriyordu ve doğru olan oydu).
 * Bu test yalnız TABLODAKİ girdiler için konuşur ve asıl işi 9 karşı örneği
 * kilitlemek: onlar bir daha 'Tr'/'Nsw'/'Onrender'a dönerse burada düşer.
 */
test('tabloda ölçülen girdilerde eski davranıştan (ilk etiket) kötü değil', () => {
  // Yayındaki eski kod (`services/mcp/server.js` @ bfb1e36): ilk etiket + düz toUpperCase.
  const eskiDavranis = (u) => {
    try {
      const h = new URL(u).hostname.replace(/^www\./, '');
      const b = h.split('.')[0] || h;
      return b ? b.charAt(0).toUpperCase() + b.slice(1) : 'Site';
    } catch { return 'Site'; }
  };

  let eskininDogruSayisi = 0;
  for (const [host, beklenen] of SONEK_TABLOSU) {
    const url = `https://${host}`;
    if (eskiDavranis(url) !== beklenen) continue;
    eskininDogruSayisi += 1;
    assert.equal(deriveCompanyFromUrl(url), beklenen, `eski kod doğruyu veriyordu, yeni kod bozmamalı: ${host}`);
  }
  // Tablonun bu ölçüte anlamlı bir kesiti olmalı; yoksa test sessizce boşa döner.
  assert.ok(eskininDogruSayisi >= 18, `karşılaştırılan girdi sayısı: ${eskininDogruSayisi}`);

  // Ve kuralın MUTLAK OLMADIĞI burada da ölçülü dursun: sınır listesindeki
  // tokyo.jp'de eski kod doğruyu veriyor, yeni kod vermiyor.
  assert.equal(eskiDavranis('https://firma.tokyo.jp'), 'Firma');
  assert.equal(deriveCompanyFromUrl('https://firma.tokyo.jp'), 'Tokyo');
});

test('sonek eşleşmesi UZUNDAN KISAYA: blogspot.com.tr, com.tr\'den önce gelir', () => {
  /* Üç parçalı private sonek desteği bu turda eklendi. Kısa eşleşme önce
     denenirse 'com.tr' tutar ve marka 'blogspot' sanılır (ölçülen kusur). */
  assert.equal(deriveCompanyFromUrl('https://magaza.blogspot.com.tr'), 'Magaza');
  assert.equal(deriveCompanyFromUrl('https://acme.nsw.edu.au'), 'Acme');
  // Aynı ailenin iki parçalı biçimi de çalışmaya devam etmeli.
  assert.equal(deriveCompanyFromUrl('https://magaza.blogspot.com'), 'Magaza');
  assert.equal(deriveCompanyFromUrl('https://acme.edu.au'), 'Acme');
});

test('Türkçe büyük harf YALNIZ .tr host: izmirbeton.com.tr → İzmirbeton', () => {
  assert.equal(deriveCompanyFromUrl('https://www.izmirbeton.com.tr'), 'İzmirbeton');
  assert.equal(deriveCompanyFromUrl('https://istanbulticaret.com.tr'), 'İstanbulticaret');
  assert.equal(deriveCompanyFromUrl('https://izmir.gov.tr'), 'İzmir');
});

test('.tr DIŞINDA düz büyük harf: intel.com → Intel (İntel DEĞİL)', () => {
  /* ⚠️ Koşulsuz `toLocaleUpperCase('tr')` bunları 'İntel'/'İbm' yapıyordu; bu ad
     MCP `geo_audit` yüzeyine de gidiyor ve orası küresel. */
  assert.equal(deriveCompanyFromUrl('https://intel.com'), 'Intel');
  assert.equal(deriveCompanyFromUrl('https://www.ibm.com'), 'Ibm');
  /* ⚠️ BU SATIR "bilinçli bedel" DEĞİL (08-14 üçüncü tur düzeltmesi): yayındaki
     kod düz `toUpperCase()` kullanıyordu, yani `.com` üzerindeki TR işletmesi
     ZATEN 'Istanbulticaret' alıyordu. Değişen bir şey yok; `.tr` host'lar ise
     kesin iyileşti. Feda edilen bir davranış olmadığı için "bedel" demek yanlıştı. */
  assert.equal(deriveCompanyFromUrl('https://istanbulticaret.com'), 'Istanbulticaret');
});

test('sonek etiketi tek başına marka olduğunda eski davranışla aynı kalır', () => {
  /* Solda parça kalmadığında geriye yürüme DURUYOR. 'co.com' gerçek bir kayıt
     kuruluşu ve eski kod da 'Co' veriyordu; burada iyileştirme YOK, kötüleşme de yok. */
  assert.equal(deriveCompanyFromUrl('https://co.com'), 'Co');
  assert.equal(deriveCompanyFromUrl('https://gov.uk'), 'Gov');
  // Sonek listesinde olan bir adres tek başına gelirse de fırlatmaz, ilk etiketi verir.
  assert.equal(deriveCompanyFromUrl('https://blogspot.com.tr'), 'Blogspot');
});

test('çözülemeyen girdilerde nötr ad döner, FIRLATMAZ (doğrulama işi değil)', () => {
  for (const girdi of ['', 'bu bir url değil', null, undefined, 'https://93.184.216.34', 'https://[::1]/']) {
    assert.equal(deriveCompanyFromUrl(girdi), 'Site', `girdi: ${String(girdi)}`);
  }
  // IDN host punycode gelir ('xn--...'); "Xn--irket-hva" gibi çöp bir marka adı
  // basmak yerine nötr ad. Gerekçe services/companyName.js içinde.
  assert.equal(deriveCompanyFromUrl('https://şirket.com'), 'Site');
});

test('iki yüzey de AYNI kaynağı kullanıyor (kopya kural geri gelmesin)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

  for (const dosya of ['controllers/geoController.js', 'services/mcp/server.js']) {
    const kaynak = fs.readFileSync(path.join(kok, dosya), 'utf8');
    assert.match(kaynak, /companyName\.js/, `${dosya} ortak kuralı import etmeli`);
    /* ⚠️ Asıl regresyon kilidi: iki kopya 08-14'e kadar "yorumla senkron"du ve
       ikisi de aynı iki kusurla yakalandı. Yerel bir kopya geri gelirse burada
       düşsün (host'tan ad türeten satırın imzası: hostname + charAt(0)). */
    assert.doesNotMatch(kaynak, /charAt\(0\)\.toUpperCase\(\)/, `${dosya} içinde yerel kopya kalmamalı`);
  }
});

test('modül artık "hiçbir girdide kötü olamaz" diye MUTLAK bir garanti yazmıyor', async () => {
  /* ⚠️ Bu test metin denetimi, davranış denetimi değil, ve bilerek öyle: asıl
     zarar yanlış ÇIKTI değil, yanlış İDDİA idi (denetim bulgusu). Cümle geri
     gelirse bir sonraki kişi yine ona güvenip üstüne kod yazar. */
  const fs = await import('node:fs');
  const kaynak = fs.readFileSync(new URL('../../services/companyName.js', import.meta.url), 'utf8');
  assert.doesNotMatch(kaynak, /LİSTE YALNIZ İYİLEŞTİRİR/);
  assert.doesNotMatch(kaynak, /eklemeyi unutmak KÖTÜLEŞTİRMEZ/);
  // Takas dili duruyor mu (yerine geçen dürüst ifade).
  assert.match(kaynak, /TAKAS/);
});
