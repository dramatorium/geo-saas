/**
 * WORDPRESS EKLENTİSİNİ GERÇEK PHP İLE KOŞTURAN ORTAK KOŞUM.
 *
 * ⚠️⚠️ NEDEN GERÇEK PHP: bu depoda WordPress çalıştırılamıyor ve metin taraması
 *    bazı hataları YAPISI GEREĞİ göremez. Ölçülmüş iki örnek: (1) geri almanın
 *    "hangi kaynağı uyguladığı" (kod okununca doğru duruyordu, yanlış olan şey
 *    ile söz arasındaki ilişkiydi), (2) `wp_json_encode` + `update_post_meta`
 *    zincirinin ters bölüleri silmesi (iki satırın da tek başına doğru olduğu,
 *    yalnız BİRLEŞİMİN bozuk olduğu bir hata).
 *
 * ⚠️⚠️ TAKLİTLER WORDPRESS'E SADIK: `update_post_meta` yazmadan önce
 *    `wp_unslash` uyguluyor, çünkü gerçek `update_metadata()` bunu yapıyor.
 *    Sadık olmayan bir taklit, kod bozukken paketi YEŞİL gösterirdi.
 *
 * ⚠️ PHP yoksa çağıran testler ATLANIR (`phpYok`). Atlanan test yeşil sayılır;
 *    bunu bilerek kabul ediyoruz, tüm paketi bir dış araca bağımlı kılmamak
 *    için (aynı desen `test/wordpress-connector.test.js`te de var).
 *
 * ⚠️ İKİ AYRI KOŞUM VAR, BİLEREK:
 *      · `studioCalistir` yalnız `includes/okami-studio.php`yi yüklüyor
 *        (imzalı REST uçları, post meta yazımı).
 *      · `eklentiCalistir` ANA eklenti dosyasını yüklüyor (ayar ekranı,
 *        içerik blokları). Ana dosya çok daha fazla WordPress yüzeyi
 *        istiyor; Studio testlerini o yükün altına sokmanın anlamı yok.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STUDIO_PHP = path.join(ROOT, 'wp-plugin/geo-saas-injector/includes/okami-studio.php');

export const SECRET = 'test-connector-shared-secret-40-characters';
export const HASH = 'a'.repeat(64);

const phpVar = spawnSync('php', ['-v'], { encoding: 'utf8' });
export const phpYok = phpVar.status !== 0 ? 'php CLI kurulu değil' : false;

/** WordPress taklitleri + senaryolar. Çıktı tek satır JSON. */
const HARNESS = String.raw`
define('ABSPATH', __DIR__ . '/');
define('GEO_SAAS_OPTION', 'geo_saas_settings');

class WP_Error {
    public $code; public $message; public $data;
    public function __construct($code = '', $message = '', $data = null) {
        $this->code = $code; $this->message = $message; $this->data = $data;
    }
}
function is_wp_error($thing) { return $thing instanceof WP_Error; }

class WP_REST_Response {
    public $data; public $status;
    public function __construct($data = null, $status = 200) { $this->data = $data; $this->status = $status; }
}

class SahteIstek {
    private $params; private $headers;
    public function __construct($params, $headers) { $this->params = $params; $this->headers = $headers; }
    public function get_param($k) { return array_key_exists($k, $this->params) ? $this->params[$k] : null; }
    public function get_header($k) { return array_key_exists($k, $this->headers) ? $this->headers[$k] : null; }
}

class SahteWpdb {
    public $options = 'wp_options';
    public function prepare($q) { return $q; }
    public function esc_like($s) { return $s; }
    public function get_col($q) { return array(); }
}
$GLOBALS['wpdb'] = new SahteWpdb();
$GLOBALS['OPT'] = array();
$GLOBALS['META'] = array();

function add_action() {} function add_filter() {} function register_rest_route() {}
function add_meta_box() {} function wp_nonce_field() {} function check_ajax_referer() {}
function wp_send_json_error() {} function wp_send_json_success() {} function wp_enqueue_script() {}
function wp_localize_script() {} function admin_url($p = '') { return 'https://site.test/' . $p; }
function wp_create_nonce($a = '') { return 'nonce'; }
function plugin_dir_url($f = '') { return 'https://site.test/'; }
function is_plugin_active($f) { return false; }
function get_bloginfo($x = '') { return '6.8.2'; }
function wp_json_encode($v, $f = 0) { return json_encode($v, $f); }
function sanitize_text_field($v) { return trim(strip_tags((string) $v)); }
function sanitize_key($v) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $v)); }
function esc_url_raw($v) { $v = trim((string) $v); return preg_match('#^https?://#i', $v) ? $v : ''; }
function esc_attr($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function esc_html($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function esc_url($v) { return esc_url_raw($v); }
function esc_textarea($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function checked($a, $b, $c) { return ''; }
function current_user_can() { return true; }
function get_post($id) { return $id ? (object) array('ID' => $id) : null; }
function get_queried_object_id() { return 0; }
function is_singular() { return false; }
function is_front_page() { return false; }
function geo_saas_purge_page_cache() {}

function get_option($k, $d = '') { return array_key_exists($k, $GLOBALS['OPT']) ? $GLOBALS['OPT'][$k] : $d; }
function add_option($k, $v, $x = '', $a = 'yes') {
    if (array_key_exists($k, $GLOBALS['OPT'])) { return false; }
    $GLOBALS['OPT'][$k] = $v; return true;
}
function delete_option($k) { unset($GLOBALS['OPT'][$k]); return true; }
function get_post_meta($id, $k, $single = false) {
    $v = isset($GLOBALS['META'][$id][$k]) ? $GLOBALS['META'][$id][$k] : '';
    return $single ? $v : array($v);
}

/* ⚠️⚠️ BU ÜÇ TAKLİT WORDPRESS'E SADIK OLMAK ZORUNDA (2026-08-28).
   wp_slash = addslashes, wp_unslash = stripslashes ve asıl önemlisi: gerçek
   update_metadata() yazmadan ÖNCE değeri wp_unslash'ten geçiriyor. Taklit
   bunu yapmadığı sürece "JSON'un ters bölüleri siliniyor" hatası testte HİÇ
   görünmez; kod bozukken paket yeşil kalırdı. Ölçülen hata tam olarak buydu:
   wp_json_encode -> update_post_meta zinciri veritabanına u00d6z u00c7agri
   yazıyordu ve tırnak içeren bir alan JSON'u komple bozuyordu (json_decode
   null, schema bloğu müşterinin sayfasına sessizce hiç basılmıyor). */
function stripslashes_deep($v) {
    if (is_array($v)) { return array_map('stripslashes_deep', $v); }
    return is_string($v) ? stripslashes($v) : $v;
}
function wp_unslash($v) { return stripslashes_deep($v); }
function wp_slash($v) {
    if (is_array($v)) { return array_map('wp_slash', $v); }
    return is_string($v) ? addslashes($v) : $v;
}
function update_post_meta($id, $k, $v) { $GLOBALS['META'][$id][$k] = wp_unslash($v); return true; }
function delete_post_meta($id, $k) { unset($GLOBALS['META'][$id][$k]); return true; }
`;

function harness(senaryolar) {
  return `${HARNESS}
$GLOBALS['OPT']['okami_connector_secret'] = ${JSON.stringify(SECRET)};
require ${JSON.stringify(STUDIO_PHP)};

function istek_imzala($secret, $params, $nonce, $ts) {
    $canonical = implode("\\n", array(
        'v1',
        (string) $params['tenantId'],
        (string) $params['documentId'],
        (string) $params['revisionId'],
        'WORDPRESS',
        (string) $params['manifestHash'],
        (string) $ts,
        $nonce
    ));
    return hash_hmac('sha256', $canonical, $secret);
}

function calistir($fn, $params, $nonce) {
    $ts = time();
    $imza = istek_imzala($GLOBALS['OPT']['okami_connector_secret'], $params, $nonce, $ts);
    $req = new SahteIstek($params, array(
        'x-okami-timestamp' => (string) $ts,
        'x-okami-nonce'     => $nonce,
        'x-okami-signature' => $imza,
        'x-okami-hash'      => (string) $params['manifestHash'],
    ));
    $res = $fn($req);
    if (is_wp_error($res)) {
        return array('hata' => $res->code);
    }
    return array('yanit' => $res->data);
}

$CIKTI = array();
${senaryolar}
echo json_encode($CIKTI, JSON_UNESCAPED_UNICODE), "\\n";
`;
}

export function studioCalistir(senaryolar) {
  const res = spawnSync('php', ['-r', harness(senaryolar)], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const satirlar = res.stdout.trim().split('\n');
  return JSON.parse(satirlar[satirlar.length - 1]);
}

/* ═══════════ ANA EKLENTİ KOŞUMU (geo-saas-injector.php) ═══════════ */

const PLUGIN_PHP = path.join(ROOT, 'wp-plugin/geo-saas-injector/geo-saas-injector.php');

/**
 * Ana eklenti dosyasını yükleyen taklit seti.
 *
 * ⚠️ Yalnız gerçekten ÇAĞRILAN WordPress fonksiyonları taklit ediliyor. Eksik
 *    bir taklit "undefined function" ile PATLIYOR, sessizce yanlış sonuç
 *    üretmiyor; yani bu koşum yanlış yeşil veremez.
 * ⚠️ `wp_insert_post` YAZMIYOR, KAYDEDİYOR: testin sorusu "hangi durumla
 *    (draft/publish) yazılmak istendi" ve bunu yalnız çağrı argümanı söyler.
 */
const EKLENTI_TAKLITLERI = String.raw`
define('ABSPATH', __DIR__ . '/');
define('MINUTE_IN_SECONDS', 60);
define('HOUR_IN_SECONDS', 3600);
define('DAY_IN_SECONDS', 86400);

class WP_Error {
    public $code; public $message; public $data;
    public function __construct($code = '', $message = '', $data = null) {
        $this->code = $code; $this->message = $message; $this->data = $data;
    }
    public function get_error_message() { return $this->message; }
}
function is_wp_error($t) { return $t instanceof WP_Error; }

function add_action() {} function add_filter() {} function register_activation_hook() {}
function register_deactivation_hook() {} function add_shortcode() {} function register_rest_route() {}
function add_meta_box() {} function wp_nonce_field() {} function check_ajax_referer() {}
function wp_send_json_error() {} function wp_send_json_success() {} function wp_enqueue_script() {}
function wp_localize_script() {} function wp_register_script() {} function wp_add_inline_script() {}
function plugin_basename($f = '') { return 'geo-saas-injector/geo-saas-injector.php'; }
function plugin_dir_url($f = '') { return 'https://site.test/'; }
function plugin_dir_path($f = '') { return dirname($f) . '/'; }
function esc_html($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function esc_attr($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function esc_url($v) { return (string) $v; }
function esc_url_raw($v) { $v = trim((string) $v); return preg_match('#^https?://#i', $v) ? $v : ''; }
function esc_textarea($v) { return htmlspecialchars((string) $v, ENT_QUOTES); }
function checked($a, $b, $c = true) { return ''; }
function get_bloginfo($x = '') { return 'Test Isletme'; }
function wp_json_encode($v, $f = 0) { return json_encode($v, $f); }
function sanitize_text_field($v) { return trim(strip_tags((string) $v)); }
function sanitize_key($v) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $v)); }
function sanitize_email($v) { return (string) $v; }
function wp_strip_all_tags($v, $b = false) { return trim(strip_tags((string) $v)); }
function stripslashes_deep($v) {
    if (is_array($v)) { return array_map('stripslashes_deep', $v); }
    return is_string($v) ? stripslashes($v) : $v;
}
function wp_unslash($v) { return stripslashes_deep($v); }
function wp_slash($v) {
    if (is_array($v)) { return array_map('wp_slash', $v); }
    return is_string($v) ? addslashes($v) : $v;
}
function wp_parse_args($a, $d = array()) { return array_merge($d, is_array($a) ? $a : array()); }
function wp_parse_url($u, $c = -1) { return parse_url($u, $c); }
function current_user_can() { return true; }
function get_current_user_id() { return 1; }
function current_time($t = 'mysql') { return '2026-08-28 00:00:00'; }
function home_url($p = '') { return 'https://site.test' . $p; }
function site_url($p = '') { return 'https://site.test' . $p; }
function admin_url($p = '') { return 'https://site.test/wp-admin/' . $p; }
function trailingslashit($s) { return rtrim((string) $s, '/') . '/'; }
function is_admin() { return true; }
function is_plugin_active($f) { return false; }
function wp_create_nonce($a = '') { return 'nonce'; }
function get_edit_post_link($id, $c = '') { return 'https://site.test/wp-admin/post.php?post=' . $id; }

$GLOBALS['OPT'] = array();
$GLOBALS['TRANSIENT'] = array();
$GLOBALS['INSERTED'] = array();
function get_option($k, $d = '') { return array_key_exists($k, $GLOBALS['OPT']) ? $GLOBALS['OPT'][$k] : $d; }
function update_option($k, $v) { $GLOBALS['OPT'][$k] = $v; return true; }
function add_option($k, $v, $x = '', $a = 'yes') {
    if (array_key_exists($k, $GLOBALS['OPT'])) { return false; }
    $GLOBALS['OPT'][$k] = $v; return true;
}
function delete_option($k) { unset($GLOBALS['OPT'][$k]); return true; }
function get_transient($k) { return array_key_exists($k, $GLOBALS['TRANSIENT']) ? $GLOBALS['TRANSIENT'][$k] : false; }
function set_transient($k, $v, $t = 0) { $GLOBALS['TRANSIENT'][$k] = $v; return true; }
function delete_transient($k) { unset($GLOBALS['TRANSIENT'][$k]); return true; }
function wp_insert_post($args, $wp_error = false) { $GLOBALS['INSERTED'][] = $args; return count($GLOBALS['INSERTED']); }
function get_post_meta($id, $k, $s = false) { return $s ? '' : array(); }
function update_post_meta($id, $k, $v) { return true; }
function delete_post_meta($id, $k) { return true; }
`;

/**
 * Ana eklentiyi yükler, verilen PHP kodunu koşar, son satırı JSON okur.
 *
 * @param {string} kod `$CIKTI` dizisini dolduran PHP.
 */
export function eklentiCalistir(kod) {
  const program = `${EKLENTI_TAKLITLERI}
require ${JSON.stringify(PLUGIN_PHP)};
$CIKTI = array();
${kod}
echo json_encode($CIKTI, JSON_UNESCAPED_UNICODE), "\n";
`;
  const res = spawnSync('php', ['-r', program], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const satirlar = res.stdout.trim().split('\n');
  return JSON.parse(satirlar[satirlar.length - 1]);
}

/** Ayarları etkin, koçluk yükünü önbellekte kuran hazırlık kodu. */
export function eklentiKurulumu(payload) {
  return `
$GLOBALS['OPT']['geo_saas_settings'] = array(
  'api_base' => 'https://www.okamihub.com', 'tenant_id' => 't1', 'api_key' => 'k1', 'enabled' => '1',
);
$GLOBALS['TRANSIENT']['geo_saas_coaching'] = ${JSON.stringify(JSON.stringify(payload))};
`;
}
