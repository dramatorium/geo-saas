/**
 * İşletme adını host'tan türetme (`https://www.acme.com.tr` → `Acme`).
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA: aynı kural İKİ yüzeyde birden lazım,
 *    `controllers/geoController.js` (companyName göndermeyen çağıran) ve
 *    `services/mcp/server.js` (MCP aracı `/api/audit`e istek atmadan önce).
 *    Eskiden iki kopya vardı ve İKİSİ DE AYNI İKİ KUSURU taşıyordu (08-14
 *    denetiminde ölçüldü); yani "yorumla senkron tutma" işe yaramamış.
 *    Kural artık tek yerde: saf fonksiyon, ağa/DB'ye dokunmaz, iki katman da
 *    birbirinden bağımsız çalışmayı sürdürür.
 *
 * Düzeltilen kusurlar:
 *   1. `'istanbulticaret'.charAt(0).toUpperCase()` → `'I'` veriyordu, Türkçe'de
 *      doğrusu `'İ'`. TR yerel büyük harf ŞART ama YALNIZ `.tr` host'larda;
 *      gerekçe aşağıda `trHostMu` bloğunda (ilk sürüm koşulsuzdu ve
 *      `intel.com` → `İntel` üretiyordu).
 *   2. `https://blog.acme.com` → `'Blog'` veriyordu, yani ALT ALAN ADINI marka
 *      sanıyordu. Doğrusu kamu son ekinin solundaki etiket: `'Acme'`.
 *   3. (08-14 ikinci tur, REGRESYON) 2 numaranın ilk yazımı listede olmayan her
 *      çok parçalı sonekte SONEKİ marka sanıyordu. Ölçüldü:
 *        acme.co.za → 'Co' · nhs.gov.uk → 'Gov' · acme.com.sg → 'Com'
 *        acme.sch.uk → 'Sch' · mysite.github.io → 'Github'
 *        acme.myshopify.com → 'Myshopify'
 *      Çözüm `markaEtiketi` içindeki genel-sonek güvenliği (geriye yürüme).
 *
 * ⚠️⚠️ 08-14 ÜÇÜNCÜ TUR: BU DOSYADAKİ MUTLAK GARANTİ KALDIRILDI, ÇÜNKÜ YANLIŞTI.
 *    Burada ve testte "sonek listeleri YALNIZ İYİLEŞTİRİR, hiçbir girdide sonuç
 *    eski 'ilk etiket' davranışından kötü olamaz" yazıyordu. Denetim `node` ile
 *    ölçtü, 9 karşı örnekte kural çöktü (o turdaki çıktı → eski kodun çıktısı):
 *      okulum.tr.gg 'Tr'→'Okulum' · musteri.azurewebsites.net 'Azurewebsites'→'Musteri'
 *      kobi.onrender.com 'Onrender'→'Kobi' · isletme.pythonanywhere.com 'Pythonanywhere'→'Isletme'
 *      magaza.blogspot.com.tr 'Blogspot'→'Magaza' · acme.nsw.edu.au 'Nsw'→'Acme'
 *      sirket.act.gov.au 'Act'→'Sirket' · firma.tokyo.jp 'Tokyo'→'Firma'
 *      acme.sa.edu.au 'Sa'→'Acme'
 *    Yani testin yeşil kalması tablonun bu girdileri içermemesindendi, kural
 *    doğru olduğu için değil. Bir sonraki kişinin o cümleye güvenip üstüne kod
 *    yazması asıl zarardı.
 *
 *    BÖYLE BİR GARANTİ NEDEN KURULAMAZ: üç etiketli bir host'ta `alt.marka.tld`
 *    ile `marka.bilinmeyen.sonek` birbirinden ayırt EDİLEMEZ. Sonek kümesini
 *    bilmeden birini feda etmek zorundasın:
 *      eski kod ilkini feda ediyordu   (`blog.acme.com` → 'Blog')
 *      yeni kod ikincisini feda ediyor (`okulum.tr.gg` → 'Tr' idi)
 *    Bu bir iyileştirme garantisi değil, TAKAS. Liste ne kadar genişse takas o
 *    kadar seyrek düşer; sıfırlanmaz.
 *
 *    BU TURDA YAPILAN: 9 karşı örnekten 8'i düzeltildi (üç parçalı sonek desteği
 *    + tr.gg/azurewebsites/onrender/pythonanywhere/blogspot.com.tr + .au ailesi).
 *    `firma.tokyo.jp` BİLEREK bırakıldı, gerekçe COK_PARCALI_SONEKLER notunda.
 *    Kalan sınırlar test/unit/company-name.test.js içinde tek tek listeli.
 *
 * ⚠️ `psl` (Public Suffix List) paketi ÖLÇÜLDÜ VE ALINMADI (08-14, üçüncü tur):
 *      boyut  : psl@1.15.0 732 KB + zorunlu bağımlılığı punycode 48 KB (disk)
 *      npm audit: 0 açık
 *      isabet : 9 karşı örneğin 7'sinde doğru; `okulum.tr.gg` → 'Tr' ve
 *               `sirket.act.gov.au` → 'Act' PSL verisinde de YOK (rules.js'te
 *               arandı, iki giriş de yok), yani paket alınsa bile bu ikisi için
 *               yerel istisna listesi yine gerekiyordu.
 *    Alınmama gerekçesi: (a) üretilen değer kozmetik (rapor başlığı; JSON-LD'ye
 *    gitmiyor), (b) paket eklemek `package.json` + `package-lock.json` demek ve
 *    bu depoda aynı anda başka bir vardiya çalışıyor, ikisi de ortak dosya,
 *    (c) sürüm sabitlenince PSL verisi de eskimeye başlar, bakım yükü kaybolmaz
 *    yer değiştirir. EŞİK: liste elle okunamaz hâle gelirse ya da gerçek bir
 *    müşteri listede olmayan bir platformda çıkarsa `psl`e geç. Ölçümler yukarıda,
 *    yeniden yapmaya gerek yok.
 *
 * ⚠️ Türetilen ad yalnız rapor başlığında ve (paylaşım açıkken) lead raporunda
 *    görünür; JSON-LD Organization adına GİTMEZ. `/api/boost` companyName'i hâlâ
 *    zorunlu tutuyor, çünkü orada ad canlı siteye gömülüyor ve uydurulamaz.
 */

/* Çok parçalı kamu son ekleri (PSL'in ICANN bölümünden bir alt küme). Tam bir
   PSL değil, BİLEREK (gerekçe ve ölçümler dosya başındaki `psl` notunda).
   İki VE ÜÇ parçalı girdiler bir arada durur; eşleşme `bilinenSonekUzunlugu`
   içinde UZUNDAN KISAYA denenir, yoksa `nsw.edu.au` gelirken `edu.au` eşleşir.
   ⚠️ Listede OLMAYAN bir sonek burada "bilinmiyor" sayılır ve sonuç eski
      davranıştan KÖTÜ olabilir (dosya başındaki 9 karşı örnek tam olarak buydu).
      `markaEtiketi` içindeki GENEL_IKINCI_SEVIYE ağı bunların yalnız bir kısmını
      yakalar: sonek genel bir kategori kelimesiyse ('co', 'gov') yakalar, coğrafi
      ya da idari bir adsa ('nsw', 'tokyo') YAKALAMAZ.
   ⚠️ `.jp` BİLEREK EKSİK: `firma.tokyo.jp` → 'Tokyo' hâlâ yanlış. Tek başına
      `tokyo.jp` eklemek denetimin tablosunu yeşile boyardı ama `osaka.jp`,
      `kyoto.jp` … (47 vilayet + yüzlerce şehir soneki) aynı kusuru sürdürürdü.
      Tek örneği düzeltip aileyi bırakmak, testin yine sahte güvence vermesi
      demekti; sınır olarak duruyor ve testte listeli.
   ⚠️ `.au` ailesi 4 parçaya kadar gidiyor (`schools.nsw.edu.au`); burada üç
      parçada duruluyor, dördüncü seviye eşleşmiyor. */
const COK_PARCALI_SONEKLER = new Set([
  'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr', 'av.tr', 'bel.tr', 'biz.tr',
  'dr.tr', 'gen.tr', 'info.tr', 'k12.tr', 'kep.tr', 'name.tr', 'pol.tr', 'tel.tr',
  'tsk.tr', 'tv.tr', 'web.tr', 'bbs.tr',
  'co.uk', 'org.uk', 'ac.uk', 'me.uk',
  'co.jp', 'com.br', 'com.mx', 'co.in', 'com.cn', 'co.nz', 'com.ua', 'co.il',
  /* .au: eyalet etiketleri ('nsw', 'act', 'sa') genel kategori kelimesi olmadığı
     için geriye yürüme ağına takılmıyordu; üç parçalı sonek olarak yazıldılar. */
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
  'act.edu.au', 'nsw.edu.au', 'nt.edu.au', 'qld.edu.au',
  'sa.edu.au', 'tas.edu.au', 'vic.edu.au', 'wa.edu.au',
  'act.gov.au', 'nsw.gov.au', 'nt.gov.au', 'qld.gov.au',
  'sa.gov.au', 'tas.gov.au', 'vic.gov.au', 'wa.gov.au',
]);

/* Barındırma/site kurucu son ekleri (PSL'in "private" bölümü). Ayrı Set, çünkü
   yukarıdakiler ülke kayıt kuruluşlarının, bunlar ŞİRKETLERİN altına müşteri
   kaydettiği alan adları. Ölçüldü: bunlar olmadan `acme.myshopify.com` →
   'Myshopify', `mysite.github.io` → 'Github' çıkıyordu. Bu adresler hedef
   kitlemiz için uzak ihtimal değil: kendi alan adını almamış küçük işletme
   Shopify/Wix mağazasında, GitHub Pages vitrininde ya da bedava bir TR site
   kurucusunda duruyor ve raporu tam da o adres için istiyor.
   ⚠️ BİLİNEN SINIR: bu liste eksik KALACAK (PSL private bölümü binlerce satır)
      ve buradaki eksiği GENEL_IKINCI_SEVIYE ağı KAPATMAZ, çünkü platform adı
      genel bir kategori etiketi değil. Listede olmayan `acme.yenibirplatform.com`
      hâlâ 'Yenibirplatform' basar. Yeni bir platform görürsen buraya ekle.
   ⚠️ Yanlış bir giriş ne yapar: normal bir alan adını platform sanırsak
      `blog.foo.com` → 'Blog' olur, yani eski davranışa döneriz. Zarar sınırlı,
      o yüzden şüpheli olanı eklemek yerine hiç eklememeyi tercih ettik. */
const PLATFORM_SONEKLERI = new Set([
  'github.io', 'gitlab.io', 'netlify.app', 'vercel.app', 'pages.dev', 'workers.dev',
  'web.app', 'firebaseapp.com', 'herokuapp.com', 'myshopify.com', 'wixsite.com',
  'weebly.com', 'blogspot.com', 'wordpress.com', 'tumblr.com',
  /* 08-14 üçüncü tur, denetimde ÖLÇÜLEN karşı örnekler: */
  'tr.gg',              // bedava TR site kurucusu (siteadi.tr.gg)
  'blogspot.com.tr',    // Blogspot'un TR alan adı, ÜÇ parçalı
  'azurewebsites.net',  // Azure App Service
  'onrender.com',       // Render
  'pythonanywhere.com', // PythonAnywhere
  /* Aynı sınıftan, bilgiden eklenenler (ölçülmedi, yanlışsa zararı yukarıda): */
  'azurestaticapps.net', 'fly.dev', 'up.railway.app', 'replit.app', 'glitch.me',
  'surge.sh', 'godaddysites.com',
]);

/* İkinci seviyede "sonek gibi duran" genel etiketler. Hiçbir ülkede MARKA olarak
   ikinci seviyeye kaydedilmezler; kayıt kuruluşunun kategori etiketidirler
   (co.za, gov.uk, com.sg, sch.uk, ne.jp, or.kr, gob.mx …).
   ⚠️⚠️ İŞLEVİ KISMİ REGRESYON AĞI: yukarıdaki listelerde olmayan bir çok parçalı
      sonekte marka etiketi bir SOLDAKİ parçadır. Bu Set olmadan `acme.co.za` →
      'Co' oluyordu (ölçüldü, 08-14).
   ⚠️ AĞIN DELİĞİ: yalnız KATEGORİ kelimelerini tanır. Coğrafi/idari etiketler
      ('nsw', 'act', 'tokyo') ve platform adları ('onrender') buraya giremez,
      çünkü bunlar gerçek marka da olabilir; o yüzden onlar sonek listesine
      yazılıyor, bu Set'e değil.
   ⚠️ BEDELİ: gerçekten bu kelimelerle kayıtlı bir marka varsa ona ulaşılamaz,
      `blog.gen.com` → 'Blog' (doğrusu 'Gen'). Eski kod da 'Blog' veriyordu, yani
      regresyon değil; testte sınır olarak yazılı. */
const GENEL_IKINCI_SEVIYE = new Set([
  'co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'sch', 'mil', 'int', 'biz',
  'info', 'name', 'nom', 'web', 'k12', 'gob', 'gouv', 'go', 'ne', 'or',
  'ind', 'firm', 'gen', 'plc', 'ltd',
]);

/**
 * Host'un sonundaki BİLİNEN sonek kaç etiket uzunlukta (3, 2 ya da 1)?
 * ⚠️ UZUNDAN KISAYA denenir: `magaza.blogspot.com.tr` girdisinde önce
 *    'blogspot.com.tr' denenmezse 'com.tr' eşleşir ve marka 'blogspot' sanılır
 *    (ölçüldü, denetimin karşı örneklerinden biri buydu).
 * ⚠️ Bilinmiyorsa 1 döner, yani "sonek tek etiket" VARSAYILIR. Bu varsayım
 *    doğru olmadığında sonuç eski davranıştan kötü olabilir; dosya başındaki
 *    takas notu tam olarak bunu anlatıyor.
 */
function bilinenSonekUzunlugu(parcalar) {
  for (const uzunluk of [3, 2]) {
    if (parcalar.length <= uzunluk) continue;
    const aday = parcalar.slice(-uzunluk).join('.');
    if (COK_PARCALI_SONEKLER.has(aday) || PLATFORM_SONEKLERI.has(aday)) return uzunluk;
  }
  return 1;
}

/** Host'taki marka etiketi: kamu son ekinin hemen solundaki parça ('blog.acme.com' → 'acme'). */
function markaEtiketi(host) {
  const parcalar = host.split('.').filter(Boolean);
  if (parcalar.length <= 1) return parcalar[0] || '';

  let indeks = parcalar.length - bilinenSonekUzunlugu(parcalar) - 1;

  /* Geriye yürüme: seçilen etiket genel bir kategori etiketiyse (co/gov/com…)
     sonek bizim bildiğimizden bir parça uzundur, bir sola kayıyoruz.
     ⚠️ NE YAPAR, NE YAPMAZ (08-14 üçüncü tur, iddia düzeltmesi): bu döngü sonucu
        yalnız SOLA taşır, yani eski kodun cevabına (ilk etiket) yaklaştırır;
        kendi başına hiçbir girdiyi eski koddan uzaklaştırmaz. Ama başlangıç
        indeksi yanlışsa onu KURTARMAZ: `okulum.tr.gg`'de seçilen etiket 'tr'ydi
        ve 'tr' genel kategori kelimesi olmadığı için döngü hiç dönmüyordu.
        Düzeltme listeden geldi (tr.gg), bu döngüden değil.
     `indeks > 0` koşulu bilinçli: solda parça kalmadıysa DURUYORUZ ve etiketi
     olduğu gibi döndürüyoruz ('co.com' → 'Co'), çünkü orada eski kod da aynı
     şeyi veriyordu. */
  while (indeks > 0 && GENEL_IKINCI_SEVIYE.has(parcalar[indeks])) indeks -= 1;

  return indeks >= 0 ? parcalar[indeks] : parcalar[0];
}

/**
 * İşletme adını URL'den türetir. Çözülemeyen her durumda `'Site'` döner
 * (fırlatmaz: bu fonksiyon doğrulama değil, kozmetik varsayılan üretiyor).
 * @param {string} url
 * @returns {string}
 */
export function deriveCompanyFromUrl(url) {
  try {
    const host = String(new URL(url).hostname || '').replace(/^www\./i, '').toLowerCase();
    if (!host) return 'Site';
    /* IPv4/IPv6 host: marka yok. ('93.184.216.34' → '93' gibi bir ad üretmek
       rapor başlığında çöp olurdu; nötr varsayılan daha dürüst.) */
    if (/^[\d.]+$/.test(host) || host.includes(':')) return 'Site';

    const etiket = markaEtiketi(host);
    if (!etiket) return 'Site';
    /* IDN host `URL.hostname`den punycode olarak gelir ('şirket.com' →
       'xn--irket-hva.com'). Çözmek için deprecated `node:punycode` gerekiyor
       (DEP0040 uyarısı basar); "Xn--irket-hva" gibi bir marka adı basmaktansa
       nötr ad daha doğru. Kullanıcı zaten companyName gönderebiliyor. */
    if (etiket.startsWith('xn--')) return 'Site';

    /* ⚠️⚠️ TÜRKÇE BÜYÜK HARF YALNIZ `.tr` HOST'LARDA (08-14 ikinci tur).
       ASCII bir host'ta `toLocaleUpperCase('tr')` ile düz `toUpperCase()`
       arasındaki TEK fark baştaki 'i': 'İ' mi 'I' mı.
       İlk sürüm koşulsuzdu ve ölçüldü: `intel.com` → 'İntel', `ibm.com` → 'İbm'.
       Bu ad MCP aracının (`geo_audit`) rapor başlığına da gidiyor ve o yüzey
       KÜRESEL, yani küresel bir markayı Türkçe yazıma zorlamak yeni bir yanlıştı.
       Elimizdeki tek yerel sinyali kullanıyoruz: uzantı. `.tr` varsa TR yazımı.
       ⚠️ 08-14 ÜÇÜNCÜ TUR, GEREKÇE DÜZELTMESİ: burada "bilinçli bedel:
          istanbulticaret.com artık 'Istanbulticaret' oluyor" yazıyordu. Bu
          YANLIŞTI, çünkü ölçüt olarak kendi ara sürümüm alınmıştı. Yayındaki
          kodda (`services/mcp/server.js` @ bfb1e36) düz `toUpperCase()` vardı,
          yani TR yazımı HİÇ YOKTU ve geoController host'tan ad türetmiyordu bile
          (companyName zorunluydu). Yayına göre gerçek durum:
            `.tr` host'lar   → KESİN İYİLEŞME ('İzmirbeton', önce 'Izmirbeton')
            `.com` host'lar  → DEĞİŞİKLİK YOK ('Istanbulticaret', önce de öyleydi)
          Yani burada feda edilen bir şey yok; `.com` üzerindeki TR işletmesi
          sadece iyileşmeden PAYINI ALAMIYOR. Alabilmesi için uzantı dışında bir
          yerel sinyal (dil, adres, GSC ülke) gerekir, elimizde yok. */
    const trHostMu = host === 'tr' || host.endsWith('.tr');
    const basHarf = trHostMu ? etiket.charAt(0).toLocaleUpperCase('tr') : etiket.charAt(0).toUpperCase();
    return basHarf + etiket.slice(1);
  } catch {
    return 'Site';
  }
}

export default { deriveCompanyFromUrl };
