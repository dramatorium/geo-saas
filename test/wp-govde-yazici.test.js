/**
 * WORDPRESS GÖVDE YAZICI nöbetçileri.
 *
 * ⚠️⚠️ EN BÜYÜK RİSK BU DOSYADA: `ob_start` geri çağrısı patlarsa WordPress
 *    HİÇBİR ŞEY basmaz ve ziyaretçi BEYAZ SAYFA görür. "Değişikliği
 *    uygulayamadık" kabul edilebilir, "sayfa açılmıyor" değil.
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
const kaynak = () => readFileSync(YAZICI, 'utf8');
/** Yorumları boşaltır: nöbetçi kendi açıklamasına takılmasın. */
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

test('PHP sözdizimi geçerli', () => {
  const cikti = execFileSync('php', ['-l', YAZICI], { encoding: 'utf8' });
  assert.match(cikti, /No syntax errors/);
});

/* ───────────────── beyaz sayfa riski ───────────────── */

test('⚠️⚠️ TAMPON GERİ ÇAĞRISI HER YOLDA BİR DİZE DÖNDÜRÜYOR', () => {
  /* `null` ya da boş dönmek ziyaretçiye beyaz sayfa gösterir. */
  const kod = yorumsuz(kaynak());
  const bas = kod.indexOf('function okami_govde_donustur(');
  const son = kod.indexOf('function ', bas + 10);
  const govde = kod.slice(bas, son === -1 ? undefined : son);

  assert.ok(bas > -1, 'dönüştürücü bulunamadı');
  /* Her `return` bir değer döndürmeli; çıplak `return;` beyaz sayfa demek. */
  assert.ok(!/\breturn\s*;/.test(govde), 'değersiz return var; tampon boş basılır');
  assert.match(govde, /catch\s*\(\s*Throwable/, 'hata yakalanmıyor; geri çağrı patlarsa beyaz sayfa');
});

test('⚠️⚠️ HATA DURUMUNDA ORİJİNAL TAMPON GERİ VERİLİYOR', () => {
  const kod = yorumsuz(kaynak());
  const bas = kod.indexOf('catch (Throwable');
  const blok = kod.slice(bas, bas + 200);
  assert.match(blok, /return \$tampon;/, 'hata sonrası orijinal çıktı geri verilmiyor');
});

test('⚠️⚠️ AKLA YATKINLIK KAPISI VAR (bozuk sayfa basılmıyor)', () => {
  /* Yalnız ekleme ve öznitelik değişikliği yapıyoruz; belge kısaldıysa bir
     eşleşme yanlış yeri vurmuş demektir. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /strlen\(\$html\) < strlen\(\$tampon\) \* 0\.9/, 'uzunluk kapısı yok');
  assert.match(kod, /<\/body>/, 'kapanış etiketi kontrolü yok');
  const bas = kod.indexOf('$bozuldu');
  assert.match(kod.slice(bas, bas + 300), /return \$tampon;/, 'bozulma tespitinde orijinal geri verilmiyor');
});

/* ───────────────── ne tamponlanır ───────────────── */

test('⚠️⚠️ HTML OLMAYAN YANIT TAMPONLANMIYOR', () => {
  const kod = yorumsuz(kaynak());
  for (const kontrol of ['is_admin()', 'wp_doing_ajax()', 'REST_REQUEST', 'XMLRPC_REQUEST', 'is_feed()', 'is_robots()']) {
    assert.ok(kod.includes(kontrol), `${kontrol} kontrolü yok; HTML olmayan yanıt tamponlanır`);
  }
});

test('⚠️ YALNIZ GET tamponlanıyor', () => {
  /* POST yanıtı bir form gönderimi olabilir ve tamponlamak yönlendirmeyi bozar. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /REQUEST_METHOD/, 'istek yöntemi kontrol edilmiyor');
  assert.match(kod, /\$yontem !== 'GET'/, 'GET dışı istekler tamponlanıyor');
});

test('⚠️ HTML işareti taşımayan tampon değiştirilmiyor', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /stripos\(\$tampon, '<html'\) === false && stripos\(\$tampon, '<body'\) === false/,
    'JSON ya da düz metin yanıta gövde değişikliği uygulanabilir');
});

/* ───────────────── varsayılan kapalı ───────────────── */

test('⚠️⚠️ GÖVDE YAZIMI VARSAYILAN KAPALI', () => {
  /* Tüm belgeyi tamponlamak gerçek bir maliyet ve gerçek bir risk. */
  const ana = readFileSync(ANA, 'utf8');
  assert.match(ana, /'apply_body'\s*=>\s*'0'/, 'gövde yazımı varsayılan açık');
});

test('⚠️ üç koşul birden aranıyor (etkin + bayrak + tamponlanabilir)', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /geo_saas_is_active\(\)/, 'eklenti etkinlik kontrolü yok');
  assert.match(kod, /apply_body/, 'gövde bayrağı okunmuyor');
  assert.match(kod, /okami_govde_yazimi_acik\(\) \|\| !okami_govde_tamponlanabilir\(\)/,
    'iki kapı birlikte uygulanmıyor');
});

/* ───────────────── ikinci dönüştürücü yok ───────────────── */

test('⚠️⚠️ EKLENTİDE HTML DÖNÜŞTÜRÜCÜ YOK (tek uygulama sunucuda)', () => {
  /* PHP'de bir dönüştürücü yazmak, iki uygulamanın zamanla ayrışması ve
     müşterinin sayfasının sunucunun sandığından farklı görünmesi demekti. */
  const kod = yorumsuz(kaynak());
  for (const yasak of ['DOMDocument', 'preg_replace', 'preg_match', 'simplexml', 'DOMXPath']) {
    assert.ok(!kod.includes(yasak), `eklentide ikinci bir dönüştürücü var: ${yasak}`);
  }
  assert.match(kod, /substr_replace/, 'tam metin eşleşmeli değiştirme kullanılmıyor');
});

test('⚠️⚠️ TAM METİN EŞLEŞMESİ, DESEN DEĞİL', () => {
  /* "Benzerini bul" yaklaşımı, müşterinin sonradan değiştirdiği bir yeri
     sessizce ezerdi. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /strpos\(\$html, \$oncesi\)/, 'değişiklik tam metinle aranmıyor');
  assert.match(kod, /\$konum === false/, 'eşleşmeyen değişiklik yine de uygulanıyor');
});

test('⚠️ YALNIZ İLK EŞLEŞME değiştiriliyor', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /substr_replace\(\$html, \$sonrasi, \$konum, strlen\(\$oncesi\)\)/,
    'tüm eşleşmeler değiştiriliyor; sunucunun kastetmediği sonuç');
  assert.ok(!/str_replace\(\$oncesi/.test(kod), 'str_replace tüm eşleşmeleri değiştirir');
});

test('⚠️⚠️ İDEMPOTANS: zaten uygulanmış değişiklik tekrar uygulanmıyor', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /strpos\(\$html, \$sonrasi\) !== false/, 'sayfa iki kez geçerse aynı ekleme iki kez yapılır');
});

/* ───────────────── ağ ve önbellek ───────────────── */

test('⚠️⚠️ SUNUCUYA ULAŞILAMIYORSA HİÇBİR ŞEY UYGULANMIYOR', () => {
  /* Bayat bir listeyi körü körüne uygulamaktansa hiç uygulamamak doğru taraf. */
  const kod = yorumsuz(kaynak());
  const bas = kod.indexOf('is_wp_error($yanit)');
  const blok = kod.slice(bas, bas + 300);
  assert.match(blok, /return array\(\);/, 'hata durumunda boş liste dönmüyor');
});

test('⚠️ istek zaman aşımlı (müşterinin sitesi bizim gecikmemize bağlanmasın)', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /'timeout'\s*=>\s*\d+/, 'zaman aşımı yok');
});

test('⚠️⚠️ AYAR DEĞİŞİNCE BÜTÜN SAYFALARIN ÖNBELLEĞİ DÜŞÜYOR', () => {
  /* Önbellek sayfa başına tutuluyor. Tek bir `delete_transient` yalnız bir
     sayfayı temizler; müşteri gövde yazımını kapattığında geri kalan her sayfa
     eski listeyi uygulamaya devam ederdi, yani kapattığını sandığı şey
     çalışmayı sürdürürdü. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /update_option_' \. GEO_SAAS_OPTION/, 'ayar değişimi dinlenmiyor');
  assert.match(kod, /update_option\(OKAMI_GOVDE_NESIL, \$nesil \+ 1/, 'nesil artırılmıyor');
  assert.ok(!/delete_transient\(/.test(kod),
    'tek anahtar siliniyor; sayfa başına önbellekte bu geri kalan sayfaları temizlemez');
});

/* ───────────────── sayfa kapsamı ───────────────── */

test('⚠️⚠️ DEĞİŞİKLİKLER SAYFA BAŞINA ÇEKİLİYOR (site geneli değil)', () => {
  /* Site geneli tek liste çekip her sayfaya uygulamak, ana sayfada ölçülmüş
     bir değişikliği hiç bakmadığımız bir ürün sayfasına da basmak demekti;
     ortak başlık/altbilgi işaretlemesi tam metin eşleşmesinden GEÇER. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /function okami_govde_degisiklikleri\(\$url\)/, 'liste sayfa almıyor');
  assert.match(kod, /add_query_arg\('sayfa'/, 'sunucuya hangi sayfada olduğumuz söylenmiyor');
  assert.match(kod, /okami_govde_degisiklikleri\(okami_govde_gecerli_url\(\)\)/,
    'dönüştürücü sayfa adresini geçirmiyor');
});

test('⚠️⚠️ ÖNBELLEK ANAHTARI SAYFAYA GÖRE AYRIŞIYOR', () => {
  const kod = yorumsuz(kaynak());
  assert.match(kod, /md5\(\(string\) \$url\)/, 'anahtar sayfaya göre ayrışmıyor');
  assert.match(kod, /OKAMI_GOVDE_CACHE_ONEK \. \$nesil/, 'anahtar nesil taşımıyor');
});

test('⚠️ sorgu dizesi önbelleği parçalamıyor', () => {
  /* `?utm_source=...` aynı sayfanın kopyası; her biri için ayrı girdi açmak
     önbelleği anlamsızca şişirirdi. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /strtok\(\(string\) \$yol, '\?'\)/, 'sorgu dizesi atılmıyor');
});

test('⚠️⚠️ KİMLİK BAŞLIĞI `x-edge-key` (sessiz 401 tuzağı)', () => {
  /* Sunucudaki `assertEdgeAccess` bunu okuyor ve eklentinin diğer bütün
     uçları bunu gönderiyor. Başka bir ad her isteği 401'e düşürürdü ve hata
     yolu boş liste döndürdüğü için sayfa "değişiklik yok" gibi görünürdü:
     kimse yanlış bir şey olduğunu fark etmezdi. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /'x-edge-key' => \$s\['api_key'\]/, 'edge anahtarı gönderilmiyor');
  assert.ok(!/X-Api-Key/i.test(kod), 'sunucunun okumadığı bir başlık gönderiliyor');
});

test('⚠️ eklentinin tamamı aynı kimlik başlığını kullanıyor', () => {
  /* İki farklı başlık adı, birinin sessizce çalışmaması demek. */
  const ana = readFileSync(ANA, 'utf8');
  assert.ok(ana.includes("'x-edge-key'"), 'ana eklenti başka bir başlık kullanıyor');
});

/* ───────────────── paket bütünlüğü ───────────────── */

test('⚠️ yazıcı ana dosyadan yükleniyor (ölü dosya değil)', () => {
  const ana = readFileSync(ANA, 'utf8');
  assert.match(ana, /require_once plugin_dir_path\(__FILE__\) \. 'includes\/govde-yazici\.php'/,
    'gövde yazıcı hiç yüklenmiyor');
});
