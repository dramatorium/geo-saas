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
 *      gerekçe aşağıda `trHostMu` bloğunda (ilk sürüm koşulsuz uyguluyordu ve
 *      `intel.com` → `İntel` üretiyordu).
 *   2. `https://blog.acme.com` → `'Blog'` veriyordu, yani ALT ALAN ADINI marka
 *      sanıyordu. Doğrusu kamu son ekinin solundaki etiket: `'Acme'`.
 *   3. (08-14 ikinci tur, REGRESYON) 2 numaranın ilk yazımı listede olmayan her
 *      çok parçalı sonekte SONEKİ marka sanıyordu. Ölçüldü:
 *        acme.co.za → 'Co' · nhs.gov.uk → 'Gov' · acme.com.sg → 'Com'
 *        acme.sch.uk → 'Sch' · mysite.github.io → 'Github'
 *        acme.myshopify.com → 'Myshopify'
 *      Hepsinde ÖNCEKİ kod (ilk etiket) doğruyu veriyordu, yani düzeltme bazı
 *      girdilerde eskisinden kötüydü. Çözüm `markaEtiketi` içindeki genel-sonek
 *      güvenliği; kural şu: LİSTE YALNIZ İYİLEŞTİRİR, hiçbir girdide sonuç
 *      "ilk etiket" davranışından kötü olamaz.
 *
 * ⚠️ Türetilen ad yalnız rapor başlığında ve (paylaşım açıkken) lead raporunda
 *    görünür; JSON-LD Organization adına GİTMEZ. `/api/boost` companyName'i hâlâ
 *    zorunlu tutuyor, çünkü orada ad canlı siteye gömülüyor ve uydurulamaz.
 */

/* Çok parçalı kamu son ekleri (PSL'in ICANN bölümünden bir alt küme). Tam bir
   PSL değil, BİLEREK: paket bağımlılığı (public-suffix-list ~200KB + güncelleme
   yükü) tek bir rapor başlığı için fazla. Liste TR'yi tam, gerisini yaygın
   olanlarla kapsıyor.
   ⚠️ Listede OLMAYAN bir sonek burada "bilinmiyor" sayılır; o durumda güvenlik
      ağı `markaEtiketi` içindeki GENEL_IKINCI_SEVIYE kontrolü. Yani listeye
      ekleme yapmak sonucu iyileştirir, eklemeyi unutmak KÖTÜLEŞTİRMEZ. */
const COK_PARCALI_SONEKLER = new Set([
  'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr', 'av.tr', 'bel.tr', 'biz.tr',
  'dr.tr', 'gen.tr', 'info.tr', 'k12.tr', 'kep.tr', 'name.tr', 'pol.tr', 'tel.tr',
  'tsk.tr', 'tv.tr', 'web.tr', 'bbs.tr',
  'co.uk', 'org.uk', 'ac.uk', 'me.uk', 'com.au', 'net.au', 'org.au',
  'co.jp', 'com.br', 'com.mx', 'co.in', 'com.cn', 'co.nz', 'com.ua', 'co.il',
]);

/* Barındırma/site kurucu son ekleri (PSL'in "private" bölümü). Ayrı Set, çünkü
   yukarıdakiler ülke kayıt kuruluşlarının, bunlar ŞİRKETLERİN altına müşteri
   kaydettiği alan adları. Ölçüldü: bunlar olmadan `acme.myshopify.com` →
   'Myshopify', `mysite.github.io` → 'Github' çıkıyordu. Bu iki adres hedef
   kitlemiz için uzak bir ihtimal değil: kendi alan adını almamış küçük işletme
   Shopify/Wix mağazasında ya da GitHub Pages vitrininde duruyor ve raporu tam da
   o adres için istiyor.
   ⚠️ BİLİNEN SINIR: bu liste eksik kalacak (PSL private bölümü binlerce satır) ve
      buradaki eksiği GENEL_IKINCI_SEVIYE ağı KAPATMAZ, çünkü platform adı genel
      bir kategori etiketi değil. Yani listede olmayan `acme.yenibirplatform.com`
      hâlâ 'Yenibirplatform' basar. Yeni bir platform görürsen buraya ekle. */
const PLATFORM_SONEKLERI = new Set([
  'github.io', 'gitlab.io', 'netlify.app', 'vercel.app', 'pages.dev', 'workers.dev',
  'web.app', 'firebaseapp.com', 'herokuapp.com', 'myshopify.com', 'wixsite.com',
  'weebly.com', 'blogspot.com', 'wordpress.com', 'tumblr.com',
]);

/* İkinci seviyede "sonek gibi duran" genel etiketler. Hiçbir ülkede MARKA olarak
   ikinci seviyeye kaydedilmezler; kayıt kuruluşunun kategori etiketidirler
   (co.za, gov.uk, com.sg, sch.uk, ne.jp, or.kr, gob.mx …).
   ⚠️⚠️ ASIL İŞLEVİ REGRESYON AĞI: yukarıdaki listelerde olmayan bir çok parçalı
      sonekte marka etiketi bir SOLDAKİ parçadır. Bu Set olmadan `acme.co.za` →
      'Co' oluyordu (ölçüldü, 08-14). */
const GENEL_IKINCI_SEVIYE = new Set([
  'co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'sch', 'mil', 'int', 'biz',
  'info', 'name', 'nom', 'web', 'k12', 'gob', 'gouv', 'go', 'ne', 'or',
  'ind', 'firm', 'gen', 'plc', 'ltd',
]);

/** Bilinen (kamu ya da platform) iki parçalı sonek mi? */
function ikiParcaliSonekMi(sonIki) {
  return COK_PARCALI_SONEKLER.has(sonIki) || PLATFORM_SONEKLERI.has(sonIki);
}

/** Host'taki marka etiketi: kamu son ekinin hemen solundaki parça ('blog.acme.com' → 'acme'). */
function markaEtiketi(host) {
  const parcalar = host.split('.').filter(Boolean);
  if (parcalar.length <= 1) return parcalar[0] || '';

  const sonIki = parcalar.slice(-2).join('.');
  let indeks = parcalar.length - (ikiParcaliSonekMi(sonIki) ? 2 : 1) - 1;

  /* ⚠️⚠️ GERİYE YÜRÜME = "hiçbir girdide eski davranıştan kötü olma" garantisi.
     Seçilen etiket genel bir kategori etiketiyse (co/gov/com…) sonek aslında
     bizim bildiğimizden bir parça uzundur; bir sola kayıyoruz.
     `indeks > 0` koşulu bilinçli: solda parça kalmadıysa DURUYORUZ ve etiketi
     olduğu gibi döndürüyoruz, çünkü orada eski kod da aynı şeyi veriyordu
     ('co.com' → 'Co'). Yani bu döngü sonucu ya düzeltir ya aynı bırakır. */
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
       KÜRESEL, yani küresel bir markayı Türkçe yazıma zorlamak eski koda göre
       YENİ bir yanlıştı.
       Elimizdeki tek yerel sinyali kullanıyoruz: uzantı. `.tr` varsa TR yazımı.
       ⚠️ BİLİNÇLİ BEDEL: `.com` üzerindeki bir TR işletmesi ('istanbulticaret.com')
          artık 'Istanbulticaret' oluyor. Kabul edildi çünkü (a) uydurulan bu ad
          yalnız rapor başlığında, (b) çağıran companyName gönderirse bu yol hiç
          çalışmıyor (panel her zaman gönderiyor), (c) tersi hata (küresel markayı
          bozmak) sessizce her `.com` taramasında oluşuyordu. */
    const trHostMu = host === 'tr' || host.endsWith('.tr');
    const basHarf = trHostMu ? etiket.charAt(0).toLocaleUpperCase('tr') : etiket.charAt(0).toUpperCase();
    return basHarf + etiket.slice(1);
  } catch {
    return 'Site';
  }
}

export default { deriveCompanyFromUrl };
