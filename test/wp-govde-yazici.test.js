/**
 * WORDPRESS GÖVDE YAZICI nöbetçileri.
 *
 * ⚠️⚠️ EN BÜYÜK RİSK BU DOSYADA: `ob_start` geri çağrısı patlarsa WordPress
 *    HİÇBİR ŞEY basmaz ve ziyaretçi BEYAZ SAYFA görür. "Değişikliği
 *    uygulayamadık" kabul edilebilir, "sayfa açılmıyor" değil.
 *
 * ⚠️⚠️ BU DOSYA BİR KEZ BAŞTAN YAZILDI (2026-09-06). Önceki hâli iddiaları
 *    DOSYANIN TAMAMINDA arıyordu ve bir denetim ölçümü, davranış değiştiren
 *    16 mutasyonun 16'sının da yeşil geçtiğini gösterdi. Daha kötüsü: geniş
 *    süit koşturulunca hepsi kırmızıya dönüyordu ama TEK SEBEPLE, dağıtılan
 *    ZIP'in kaynakla bayt-birebir aynı olmasını isteyen ayrı bir nöbetçi
 *    yüzünden. O nöbetçi bir YAPI TAZELİĞİ testi; doğruluk hakkında sıfır
 *    bilgi taşıyor (bir yoruma boşluk eklemek bile kırmızıya döndürüyor).
 *    Yani "mutasyonlar yakalandı" ölçümü yanlış şeyi ölçüyordu.
 *
 *    Alınan ders ve bu dosyanın kuralı: HER İDDİA BİR FONKSİYON GÖVDESİNE
 *    DARALTILIR ve aranan dizenin DEĞERİNE bağlanır. "Dosyada şu kelime
 *    geçiyor" bir nöbetçi değildir.
 *
 * ⚠️⚠️ İKİNCİ DÖNÜŞTÜRÜCÜ YOK: HTML dönüşümünün tek uygulaması sunucuda
 *    (cheerio). Eklenti yalnız tam metin eşleşmeli değişiklikleri uyguluyor.
 *    PHP'de bir dönüştürücü yazmak, iki uygulamanın zamanla ayrışması ve
 *    müşterinin sayfasının sunucunun sandığından farklı görünmesi demekti.
 *
 * ⚠️ PHP KODU ÇALIŞTIRILMIYOR (WordPress yok); iddialar kaynak üzerinden
 *    kilitleniyor. Aynı yaklaşım `test/studio-arayuz-wp.test.js`te de var.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YAZICI = path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php');
const ANA = path.join(KOK, 'wp-plugin/geo-saas-injector/geo-saas-injector.php');

/** Yorumları boşaltır: nöbetçi kendi açıklamasına takılmasın. */
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

const kaynak = () => yorumsuz(readFileSync(YAZICI, 'utf8'));
const anaKaynak = () => yorumsuz(readFileSync(ANA, 'utf8'));

/**
 * Bir PHP fonksiyonunun GÖVDESİNİ verir.
 *
 * ⚠️⚠️ NÖBETÇİNİN OMURGASI BU. Dosyanın tamamında arama yapmak, aranan dizenin
 *    başka bir fonksiyonda ya da bir yorumda bulunmasıyla yeşil kalmak demek.
 *    Süslü parantez sayılıyor, yani gövde gerçekten fonksiyonun kendisi.
 */
function govde(ad, kod = kaynak()) {
  const bas = kod.indexOf(`function ${ad}(`);
  assert.notEqual(bas, -1, `fonksiyon bulunamadı: ${ad}`);
  const acilis = kod.indexOf('{', bas);
  assert.notEqual(acilis, -1, `gövde bulunamadı: ${ad}`);
  let derinlik = 0;
  for (let i = acilis; i < kod.length; i += 1) {
    if (kod[i] === '{') derinlik += 1;
    else if (kod[i] === '}') {
      derinlik -= 1;
      if (derinlik === 0) return kod.slice(acilis, i + 1);
    }
  }
  throw new Error(`kapanmayan gövde: ${ad}`);
}

/** `add_action('X', function () { ... })` gövdesi. */
function kanca(ipucu) {
  const kod = kaynak();
  const bas = kod.indexOf(ipucu);
  assert.notEqual(bas, -1, `kanca bulunamadı: ${ipucu}`);
  const acilis = kod.indexOf('{', bas);
  let derinlik = 0;
  for (let i = acilis; i < kod.length; i += 1) {
    if (kod[i] === '{') derinlik += 1;
    else if (kod[i] === '}') {
      derinlik -= 1;
      if (derinlik === 0) return kod.slice(acilis, i + 1);
    }
  }
  throw new Error(`kapanmayan kanca: ${ipucu}`);
}

test('PHP sözdizimi geçerli', () => {
  for (const dosya of [YAZICI, ANA]) {
    assert.match(execFileSync('php', ['-l', dosya], { encoding: 'utf8' }), /No syntax errors/);
  }
});

test('nöbetçi kendi düzeneğini doğruluyor (gövde ayıklama çalışıyor)', () => {
  /* ⚠️ Ayıklama bozulursa her iddia boş dizede arama yapar ve nöbetçi SESSİZCE
     her şeye yeşil der. Bu test onu engelliyor. */
  const g = govde('okami_govde_degisiklik_uygula');
  assert.ok(g.length > 200, `gövde çok kısa (${g.length}); ayıklama bozulmuş`);
  assert.ok(g.includes('substr_replace'), 'gövde yanlış fonksiyondan geliyor');
  assert.ok(!g.includes('function okami_govde_donustur'), 'gövde komşu fonksiyona taşmış');
  assert.throws(() => govde('boyle_bir_fonksiyon_yok'));
});

/* ───────────────── beyaz sayfa riski ───────────────── */

test('⚠️⚠️ TAMPON GERİ ÇAĞRISI HER YOLDA BİR DİZE DÖNDÜRÜYOR', () => {
  const g = govde('okami_govde_donustur');
  /* Çıplak `return;` boş tampon basar, yani beyaz sayfa. */
  assert.ok(!/\breturn\s*;/.test(g), 'değersiz return var; tampon boş basılır');
  /* Boş dize döndüren tek meşru yol: girdinin kendisi zaten dize değil. */
  const bosDonusler = [...g.matchAll(/return\s+''\s*;/g)];
  assert.equal(bosDonusler.length, 0, 'geri çağrı boş dize döndürüyor; beyaz sayfa');
  assert.match(g, /catch\s*\(\s*Throwable/, 'hata yakalanmıyor');
});

test('⚠️⚠️ HATA DURUMUNDA ORİJİNAL TAMPON GERİ VERİLİYOR', () => {
  const g = govde('okami_govde_donustur');
  const bas = g.indexOf('catch (Throwable');
  assert.notEqual(bas, -1);
  const blok = g.slice(bas, g.indexOf('}', g.indexOf('{', bas)) + 1);
  assert.match(blok, /return \$tampon;/, 'hata sonrası orijinal çıktı geri verilmiyor');
});

test('⚠️⚠️ AKLA YATKINLIK KAPISI GERÇEKTEN KARAR VERİYOR', () => {
  /* ⚠️ Eski nöbetçi ifadenin dosyada BULUNDUĞUNU arıyordu; `$bozuldu = false;`
     yazıp ifadeyi başka bir değişkene almak testi geçiyordu. Şimdi `$bozuldu`
     ATAMASININ ifadeyi taşıdığı ve bir `if` ile okunduğu sınanıyor. */
  const g = govde('okami_govde_donustur');
  const atama = g.match(/\$bozuldu\s*=\s*([\s\S]*?);/);
  assert.ok(atama, '`$bozuldu` ataması yok');
  assert.match(atama[1], /strlen\(\$html\) < strlen\(\$tampon\) \* 0\.9/, 'uzunluk kapısı atamada değil');
  assert.match(atama[1], /<\/body>/, 'kapanış etiketi kontrolü atamada değil');
  /* İki taraf doğru sırada: kısalan `$html`, kaynak `$tampon`. */
  assert.match(atama[1], /stripos\(\$tampon, '<\/body>'\) !== false/, 'kaynakta `</body>` aranmıyor');
  assert.match(atama[1], /stripos\(\$html, '<\/body>'\) === false/, 'sonuçta `</body>` kaybı aranmıyor');
  assert.match(g, /if \(\$bozuldu\) \{\s*return \$tampon;/, '`$bozuldu` okunmuyor ya da orijinal dönmüyor');
});

test('⚠️⚠️ DEĞİŞİKLİK YOKKEN DE ORİJİNAL TAMPON DÖNÜYOR (boş dize değil)', () => {
  const g = govde('okami_govde_donustur');
  for (const desen of [/if \(empty\(\$degisiklikler\)\) \{\s*return \$tampon;/,
    /if \(empty\(\$uygulanan\)\) \{\s*return \$tampon;/]) {
    assert.match(g, desen, 'erken çıkış orijinal tamponu döndürmüyor; beyaz sayfa');
  }
});

test('⚠️⚠️ BELLEK KAPISI `try` BLOĞUNDAN ÖNCE ÇALIŞIYOR', () => {
  /* `catch (Throwable)` bellek tükenmesini YAKALAMIYOR (ölçüldü: ziyaretçiye
     0 bayt). Tek çare hataya hiç düşmemek, yani kapının `try`dan önce olması. */
  const g = govde('okami_govde_donustur');
  const kapi = g.indexOf('okami_govde_bellek_yeterli');
  const tryBas = g.indexOf('try {');
  assert.ok(kapi !== -1, 'bellek kapısı yok');
  assert.ok(kapi < tryBas, 'bellek kapısı `try` içinde; ölümcül hatayı engellemiyor');
  assert.match(g.slice(kapi, kapi + 120), /return \$tampon;/, 'kapı geçilmeyince orijinal dönmüyor');
});

test('⚠️ bellek kapısı gerçekten sınırı okuyor ve belge boyutunu sınırlıyor', () => {
  const g = govde('okami_govde_bellek_yeterli');
  assert.match(g, /\$uzunluk > OKAMI_GOVDE_EN_BUYUK_BELGE/, 'belge boyutu tavanı uygulanmıyor');
  assert.match(g, /ini_get\('memory_limit'\)/, 'bellek sınırı okunmuyor');
  assert.match(g, /memory_get_usage\(true\)/, 'mevcut kullanım hesaba katılmıyor');
  assert.match(g, /\$uzunluk \* 3/, 'tepe kullanım (üç kopya) hesaba katılmıyor');
});

test('⚠️⚠️ PARÇALI TAMPON DÖNÜŞTÜRÜLMÜYOR (erken flush)', () => {
  /* Ölçüldü: erken `flush()` varsa geri çağrı parça parça çalışıyor, imza
     belgenin ORTASINA düşüyor ve alt yarıya hiçbir değişiklik uygulanmıyor. */
  const g = govde('okami_govde_donustur');
  assert.match(g, /\$asama !== null && !\(\$asama & PHP_OUTPUT_HANDLER_FINAL\)/,
    'aşama bilgisi okunmuyor; parçalı akışta yarım sayfa işleniyor');
  /* `ob_start(...)` bir blok açmıyor, o yüzden gövde ayıklama değil satır
     eşleşmesi kullanılıyor; bayrakların AYNI çağrıda olduğu sınanıyor. */
  assert.match(kaynak(),
    /ob_start\('okami_govde_donustur', 0, PHP_OUTPUT_HANDLER_STDFLAGS & ~PHP_OUTPUT_HANDLER_FLUSHABLE\)/,
    'parçalı akış kapatılmamış');
});

/* ───────────────── ne tamponlanır ───────────────── */

test('⚠️⚠️ HTML OLMAYAN YANIT TAMPONLANMIYOR ve her kontrol KARAR VERİYOR', () => {
  /* ⚠️ Eski nöbetçi yalnız kontrolün ADININ geçtiğine bakıyordu; `||`yi `&&`
     yapan mutasyon (yani "hepsi birden doğruysa engelle") kaçıyordu. */
  const g = govde('okami_govde_tamponlanabilir');
  assert.match(g, /if \(is_admin\(\) \|\| wp_doing_ajax\(\) \|\| wp_doing_cron\(\)\) \{\s*return false;/,
    'yönetim/ajax/cron kontrolü tek koşula bağlanmış (`&&`) ya da karar vermiyor');
  for (const kontrol of ['REST_REQUEST', 'XMLRPC_REQUEST', 'is_feed()', 'is_robots()']) {
    assert.ok(g.includes(kontrol), `${kontrol} kontrolü yok`);
  }
  /* Her kontrol bir `return false;` ile bitmiş olmalı. */
  assert.ok((g.match(/return false;/g) || []).length >= 6, 'kontroller karar vermiyor');
});

test('⚠️⚠️ 404 VE EK DOSYA SAYFALARI TAMPONLANMIYOR', () => {
  /* Aksi hâlde kimliksiz bir betik `site.com/<rastgele>` çağırarak sınırsız
     transient (wp_options satırı) açtırıp her istekte bizim uca çağrı
     yaptırabiliyordu; hem müşterinin sitesinde hem bizde yükseltici. */
  const g = govde('okami_govde_tamponlanabilir');
  assert.match(g, /is_404\(\)\) \{\s*return false;/, '404 sayfaları tamponlanıyor');
  assert.match(g, /is_attachment\(\)\) \{\s*return false;/, 'ek dosya sayfaları tamponlanıyor');
});

test('⚠️ YALNIZ GET tamponlanıyor', () => {
  const g = govde('okami_govde_tamponlanabilir');
  assert.match(g, /\$yontem !== 'GET'\) \{\s*return false;/, 'GET dışı istekler tamponlanıyor');
});

test('⚠️ HTML işareti taşımayan tampon değiştirilmiyor', () => {
  const g = govde('okami_govde_donustur');
  assert.match(g, /stripos\(\$tampon, '<html'\) === false && stripos\(\$tampon, '<body'\) === false\) \{\s*return \$tampon;/,
    'JSON ya da düz metin yanıta gövde değişikliği uygulanabilir');
});

/* ───────────────── varsayılan kapalı, AMA açılabilir ───────────────── */

test('⚠️⚠️ GÖVDE YAZIMI VARSAYILAN KAPALI', () => {
  assert.match(anaKaynak(), /'apply_body'\s*=>\s*'0',/, 'gövde yazımı varsayılan açık');
});

test('⚠️⚠️ `apply_body` AÇILABİLİYOR (varsayılanı olan ama yazanı olmayan ayar)', () => {
  /* ⚠️⚠️ BU NÖBETÇİ BİR BULGUDAN DOĞDU. Alanın varsayılanı ve okuyanı vardı,
     YAZANI YOKTU: ayar dizisi her kaydetmede sıfırdan kuruluyor ve
     `update_option` tümünü değiştiriyor, yani müşteri değeri elle `1` yapsa
     bile ilk "Kaydet" onu geri siliyordu. Gövde yazıcısının tamamı, edge ucu
     ve bütün nöbetçiler hiç çalışmayan bir yola bağlıydı. */
  const ana = anaKaynak();
  assert.match(ana, /'apply_body'\s*=>\s*isset\(\$_POST\['apply_body'\]\) \? '1' : '0',/,
    'kaydetme yolu `apply_body` yazmıyor; ayar her kayıtta sıfırlanır');
  assert.match(ana, /name="apply_body"/, 'ayar ekranında `apply_body` alanı yok; açılamıyor');
  assert.match(ana, /checked\(\$s\['apply_body'\], '1'\)/, 'onay kutusu mevcut değeri göstermiyor');
});

test('⚠️ üç koşul birden aranıyor ve ters çevrilmemiş', () => {
  const g = govde('okami_govde_yazimi_acik');
  assert.match(g, /geo_saas_is_active\(\)/, 'eklenti etkinlik kontrolü yok');
  assert.match(g, /\$s\['apply_body'\] === '1'/, 'gövde bayrağı okunmuyor');
  const kanc = kanca("add_action('template_redirect'");
  assert.match(kanc, /if \(!okami_govde_yazimi_acik\(\) \|\| !okami_govde_tamponlanabilir\(\)\)/,
    'kapı ters çevrilmiş ya da iki koşul birlikte uygulanmıyor');
  assert.match(kanc, /\{\s*return;\s*\}/, 'kapı geçilmeyince tamponlama yine başlıyor');
});

/* ───────────────── ikinci dönüştürücü yok ───────────────── */

test('⚠️⚠️ EKLENTİDE HTML DÖNÜŞTÜRÜCÜ YOK (tek uygulama sunucuda)', () => {
  const kod = kaynak();
  for (const yasak of ['DOMDocument', 'preg_replace', 'preg_match', 'simplexml', 'DOMXPath']) {
    assert.ok(!kod.includes(yasak), `eklentide ikinci bir dönüştürücü var: ${yasak}`);
  }
});

test('⚠️⚠️ TAM METİN EŞLEŞMESİ, DESEN DEĞİL ve eşleşmeyen UYGULANMIYOR', () => {
  /* ⚠️ Eski nöbetçi `$konum === false` dizesini arıyordu; `{ $konum = 0; }`
     yapan mutasyon (yani eşleşmeyeni belgenin başına yazan) kaçıyordu. */
  const g = govde('okami_govde_degisiklik_uygula');
  assert.match(g, /\$konum = strpos\(\$html, \$oncesi\);/, 'değişiklik tam metinle aranmıyor');
  assert.match(g, /if \(\$konum === false\) \{\s*return array\('html' => \$html, 'uygulandi' => false/,
    'eşleşmeyen değişiklik yine de uygulanıyor');
});

test('⚠️ YALNIZ İLK EŞLEŞME değiştiriliyor', () => {
  const g = govde('okami_govde_degisiklik_uygula');
  assert.match(g, /substr_replace\(\$html, \$sonrasi, \$konum, strlen\(\$oncesi\)\)/,
    'tüm eşleşmeler değiştiriliyor; sunucunun kastetmediği sonuç');
  /* ⚠️ `\b` şart: `substr_replace(` dizesi `str_replace(` içeriyor ve sınırsız
     arama kendi doğru kodumuzu ihlal sanıyordu. */
  assert.ok(!/\bstr_replace\(/.test(g), 'str_replace tüm eşleşmeleri değiştirir');
});

test('⚠️⚠️ İDEMPOTANS: zaten uygulanmış değişiklik tekrar uygulanmıyor', () => {
  const g = govde('okami_govde_degisiklik_uygula');
  assert.match(g, /if \(strpos\(\$html, \$sonrasi\) !== false\) \{\s*return array\('html' => \$html, 'uygulandi' => false/,
    'sayfa iki kez geçerse aynı ekleme iki kez yapılır');
});

test('⚠️ eksik alanlı değişiklik uygulanmıyor', () => {
  const g = govde('okami_govde_degisiklik_uygula');
  assert.match(g, /if \(\$oncesi === '' \|\| \$sonrasi === ''\) \{\s*return array\('html' => \$html, 'uygulandi' => false/,
    'eksik alanlı satır uygulanıyor');
});

/* ───────────────── ağ ve önbellek ───────────────── */

test('⚠️⚠️ SUNUCUYA ULAŞILAMIYORSA HİÇBİR ŞEY UYGULANMIYOR', () => {
  const g = govde('okami_govde_degisiklikleri');
  assert.match(g, /if \(is_wp_error\(\$yanit\) \|\| \(int\) wp_remote_retrieve_response_code\(\$yanit\) !== 200\)/,
    'hata ve durum kodu birlikte kontrol edilmiyor');
  const bas = g.indexOf('is_wp_error($yanit)');
  assert.match(g.slice(bas, bas + 320), /return array\(\);/, 'hata durumunda boş liste dönmüyor');
});

test('⚠️⚠️ ADRES GÜVENLİ KURUCUDAN GEÇİYOR ve YÖNLENDİRME TAKİP EDİLMİYOR', () => {
  /* Bu istek kiracının edge anahtarını taşıyor; anahtar o kiracının bütün
     varlıklarını okumaya yetiyor. WordPress varsayılanı beş yönlendirme
     izliyor ve başlık yönlendirme hedefine giderdi. */
  const g = govde('okami_govde_degisiklikleri');
  assert.match(g, /geo_saas_api_url\('\/api\/v1\/edge\/govde\/' \. rawurlencode\(\$s\['tenant_id'\]\)\)/,
    'adres elle birleştiriliyor; güvenli kurucu atlanmış');
  assert.match(g, /'redirection' => 0,/, 'yönlendirme takip ediliyor; anahtar sızabilir');
  assert.match(g, /'reject_unsafe_urls' => true,/, 'güvensiz adres reddedilmiyor');
  assert.match(g, /is_wp_error\(\$adres\)/, 'adres kurulamadığında istek yine atılıyor');
});

test('⚠️ istek zaman aşımlı ve tavanı makul', () => {
  const g = govde('okami_govde_degisiklikleri');
  const m = g.match(/'timeout' => (\d+),/);
  assert.ok(m, 'zaman aşımı yok');
  assert.ok(Number(m[1]) > 0 && Number(m[1]) <= 10,
    `zaman aşımı ${m[1]} sn; müşterinin sayfası bizim gecikmemize bağlanıyor`);
});

test('⚠️⚠️ AYAR DEĞİŞİNCE BÜTÜN SAYFALARIN ÖNBELLEĞİ DÜŞÜYOR', () => {
  /* Önbellek sayfa başına tutuluyor; tek `delete_transient` yalnız bir sayfayı
     temizler ve müşteri gövde yazımını kapattığında geri kalan her sayfa eski
     listeyi uygulamaya devam ederdi. */
  const kod = kaynak();
  assert.match(kod, /add_action\('update_option_' \. GEO_SAAS_OPTION, function \(\)/,
    'ayar değişimi dinlenmiyor ya da kanca adı bozulmuş');
  const kanc = kanca("add_action('update_option_' . GEO_SAAS_OPTION");
  assert.match(kanc, /update_option\(OKAMI_GOVDE_NESIL, \$nesil \+ 1/, 'nesil artırılmıyor');
  assert.ok(!/delete_transient\(/.test(kod),
    'tek anahtar siliniyor; sayfa başına önbellekte bu geri kalan sayfaları temizlemez');
});

/* ───────────────── sayfa kapsamı ───────────────── */

test('⚠️⚠️ DEĞİŞİKLİKLER SAYFA BAŞINA ÇEKİLİYOR (site geneli değil)', () => {
  /* ⚠️ Eski nöbetçi `add_query_arg('sayfa'` dizesini arıyordu; DEĞERİ
     `home_url('/')` yapan mutasyon (her sayfaya ANA SAYFANIN listesi)
     kaçıyordu. */
  const g = govde('okami_govde_degisiklikleri');
  const kod = kaynak();
  assert.match(kod, /function okami_govde_degisiklikleri\(\$url\)/, 'liste sayfa almıyor');
  assert.match(g, /add_query_arg\('sayfa', rawurlencode\(\(string\) \$url\), \$adres\)/,
    'sunucuya çağrılan sayfa değil başka bir adres bildiriliyor');
  const d = govde('okami_govde_donustur');
  assert.match(d, /okami_govde_degisiklikleri\(okami_govde_gecerli_url\(\)\)/,
    'dönüştürücü sayfa adresini geçirmiyor');
});

test('⚠️⚠️ ÖNBELLEK ANAHTARI SAYFAYA GÖRE AYRIŞIYOR', () => {
  /* ⚠️ Eski nöbetçi iki parçayı AYRI AYRI arıyordu; ikisini farklı
     değişkenlere bölen mutasyon (tek önbellek, site geneli tek liste)
     kaçıyordu. Şimdi ikisinin AYNI atamada olduğu sınanıyor. */
  const g = govde('okami_govde_degisiklikleri');
  assert.match(g, /\$anahtar = OKAMI_GOVDE_CACHE_ONEK \. \$nesil \. '_' \. md5\(\(string\) \$url\);/,
    'anahtar sayfaya ve nesle göre ayrışmıyor');
  assert.match(g, /get_transient\(\$anahtar\)/, 'önbellek o anahtarla okunmuyor');
  assert.match(g, /set_transient\(\$anahtar, \$liste/, 'önbellek o anahtarla yazılmıyor');
});

test('⚠️ sorgu dizesi önbelleği parçalamıyor', () => {
  const g = govde('okami_govde_gecerli_url');
  assert.match(g, /strtok\(\(string\) \$yol, '\?'\)/, 'sorgu dizesi atılmıyor');
});

test('⚠️⚠️ ALT DİZİN KURULUMUNDA ÇİFT ÖNEK ÜRETİLMİYOR', () => {
  /* `home_url($yol)` alt dizin kurulumunda öneki İKİ KEZ ekliyordu
     (`/blog/blog/urun/x`); sunucu tam metin eşleştirdiği için sonuç sessiz
     sıfır değişiklikti. */
  const g = govde('okami_govde_gecerli_url');
  assert.match(g, /\$wp->request/, 'WordPress`in çözdüğü yol kullanılmıyor');
  assert.match(g, /home_url\(add_query_arg\(array\(\), \$wp->request\)\)/, 'kanonik yol kurulmuyor');
  /* Yedek yolda `home_url($yol)` KULLANILMAMALI. */
  assert.ok(!/home_url\(\$yol\)/.test(g), 'ham yol `home_url` ile birleştiriliyor; çift önek');
});

/* ───────────────── eklenti ile sözleşme ───────────────── */

test('⚠️⚠️ KİMLİK BAŞLIĞI `x-edge-key` (sessiz 401 tuzağı)', () => {
  const g = govde('okami_govde_degisiklikleri');
  assert.match(g, /'x-edge-key' => \$s\['api_key'\]/, 'edge anahtarı gönderilmiyor');
  assert.ok(!/X-Api-Key/i.test(kaynak()), 'sunucunun okumadığı bir başlık gönderiliyor');
  assert.ok(anaKaynak().includes("'x-edge-key'"), 'ana eklenti başka bir başlık kullanıyor');
});

test('⚠️⚠️ ÇEKİLEN ADRES SUNUCUDAKİ ROTAYLA AYNI', () => {
  /* Eklenti var olmayan bir adrese giderse hata yolu boş liste döndürür ve
     arıza tamamen SESSİZ olur. */
  const g = govde('okami_govde_degisiklikleri');
  const m = g.match(/geo_saas_api_url\('(\/api\/v1\/edge\/([a-z]+)\/)'/);
  assert.ok(m, 'çekilen adres okunamadı');
  const rota = readFileSync(path.join(KOK, 'routes/edge.js'), 'utf8');
  assert.ok(rota.includes(`router.get('/${m[2]}/:tenantId'`), `eklenti /${m[2]} çekiyor ama böyle bir rota yok`);
  const sunucu = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  assert.match(sunucu, /app\.use\('\/api\/v1\/edge', edgeRouter\)/, 'edge router /api/v1/edge altına bağlı değil');
});

test('⚠️ yazıcı ana dosyadan GERÇEKTEN yükleniyor (ölü dosya değil)', () => {
  /* ⚠️ Eski nöbetçi ana dosyayı yorum ayıklamadan okuyordu; satırı yoruma alan
     mutasyon kaçıyordu. Testin adı tam olarak "ölü dosya değil". */
  assert.match(anaKaynak(),
    /require_once plugin_dir_path\(__FILE__\) \. 'includes\/govde-yazici\.php';/,
    'gövde yazıcı hiç yüklenmiyor');
});

test('⚠️ hata bastırma işareti kullanılmıyor', () => {
  /* `@` ile bastırılan bir hata sessiz arıza demek. */
  const kod = kaynak();
  assert.ok(!/@[a-z_]+\(/.test(kod), 'hata bastırma (`@`) kullanılmış');
});
