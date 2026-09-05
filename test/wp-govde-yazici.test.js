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

test('⚠️ ayar değişince önbellek düşüyor', () => {
  /* Yoksa müşteri gövde yazımını kapattığında değişiklikler önbellek süresince
     uygulanmaya devam ederdi. */
  const kod = yorumsuz(kaynak());
  assert.match(kod, /update_option_' \. GEO_SAAS_OPTION/, 'ayar değişimi dinlenmiyor');
  assert.match(kod, /delete_transient\(OKAMI_GOVDE_CACHE\)/, 'önbellek düşürülmüyor');
});

/* ───────────────── paket bütünlüğü ───────────────── */

test('⚠️ yazıcı ana dosyadan yükleniyor (ölü dosya değil)', () => {
  const ana = readFileSync(ANA, 'utf8');
  assert.match(ana, /require_once plugin_dir_path\(__FILE__\) \. 'includes\/govde-yazici\.php'/,
    'gövde yazıcı hiç yüklenmiyor');
});
