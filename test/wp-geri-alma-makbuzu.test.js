/**
 * WordPress `okami/v1/rollback`: NE UYGULANDI, MAKBUZ NE DİYOR.
 *
 * ⚠️⚠️ NEDEN VAR (08-19'da ölçüldü). Eklenti geri alma isteğinin imzasını
 *    sunucunun `manifestHash`i üzerinden doğruluyor, sonra tamamen KENDİ
 *    `_okami_last_known_good` post meta'sından geri yüklüyor ve makbuzu yine o
 *    hash ile imzalıyordu. Yani makbuz "H manifestini uyguladım" diyordu,
 *    uygulanan şey ise sitenin yerel kopyasıydı. İki kopya ayrışabiliyor:
 *    editör paneli (`save_post`) alanları güncelliyor ama `last_known_good`u
 *    tazelemiyor; sunucu tarafı manifesti `SeoConfiguration.lastKnownGood`tan
 *    kuruyor. Makbuz bu ürünün DENETİM ARTEFAKTI, yanlış cevap veremez.
 *
 * ⚠️ TESTLER GERÇEK PHP'Yİ ÇALIŞTIRIYOR (`php -r` + WordPress fonksiyon
 *    taklitleri). Metin taraması bu hatayı yakalayamazdı: kod okununca zaten
 *    doğru duruyordu, yanlış olan ŞEY İLE SÖZ arasındaki ilişkiydi.
 *
 * ⚠️ PHP yoksa test ATLANIR (aynı desen `wordpress-connector.test.js`te de var).
 *    Atlanan test yeşil sayılır; bunu bilerek kabul ediyoruz, çünkü PHP'yi
 *    zorunlu kılmak tüm paketi bir dış araca bağımlı yapardı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyReceipt } from '../services/connectors/manifest.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_PHP = path.join(ROOT, 'wp-plugin/geo-saas-injector/includes/okami-studio.php');

const SECRET = 'test-connector-shared-secret-40-characters';
const HASH = 'a'.repeat(64);

const phpVar = spawnSync('php', ['-v'], { encoding: 'utf8' });
const phpYok = phpVar.status !== 0 ? 'php CLI kurulu değil' : false;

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
function update_post_meta($id, $k, $v) { $GLOBALS['META'][$id][$k] = $v; return true; }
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

function phpCalistir(senaryolar) {
  const res = spawnSync('php', ['-r', harness(senaryolar)], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const satirlar = res.stdout.trim().split('\n');
  return JSON.parse(satirlar[satirlar.length - 1]);
}

const MANIFEST_SEO = {
  title: 'Sunucudaki dogru baslik',
  metaDescription: 'Sunucunun sakladigi son iyi aciklama.',
  canonicalUrl: 'https://example.com/hizmet',
  robotsIndex: true,
  robotsFollow: true,
  ogTitle: null,
  ogDescription: null,
  ogImageUrl: null,
  twitterCard: null,
  schemaJson: null,
  llmsTxt: null,
};

/** Geri alma senaryosu: canlıda kötü revision, LKG'de YEREL (ayrışmış) bir hâl. */
function senaryoKurulumu() {
  return `
$GLOBALS['META'][7] = array(
    '_okami_title'           => 'KOTU REVIZYON BASLIGI',
    '_okami_og_title'        => 'KOTU OG BASLIGI',
    '_okami_description'     => 'kotu aciklama',
    '_okami_applied_hash'    => 'onceki-kotu-hash',
    '_okami_last_known_good' => json_encode(array('title' => 'YEREL KOPYADAKI BASLIK')),
);
`;
}

test('GERİ ALMA gelen manifesti uygular; makbuz kaynağı "manifest" der', { skip: phpYok }, () => {
  const cikti = phpCalistir(`${senaryoKurulumu()}
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'manifest' => array('seo' => json_decode(${JSON.stringify(JSON.stringify(MANIFEST_SEO))}, true)),
), 'nonce-manifest-1');
$CIKTI['meta'] = $GLOBALS['META'][7];
`);

  const { yanit } = cikti.sonuc;
  assert.ok(yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);

  // 1) UYGULANAN İÇERİK sunucunun manifesti, sitenin yerel kopyası DEĞİL.
  assert.equal(cikti.meta._okami_title, 'Sunucudaki dogru baslik');
  assert.notEqual(cikti.meta._okami_title, 'YEREL KOPYADAKI BASLIK');
  assert.equal(cikti.meta._okami_description, 'Sunucunun sakladigi son iyi aciklama.');

  // 2) MANİFESTTE OLMAYAN alan SİLİNİYOR (tam durum geri yükleme).
  assert.equal(cikti.meta._okami_og_title, undefined, 'kötü revision alanı canlıda kaldı');

  // 3) Makbuz ne uyguladığını söylüyor.
  assert.equal(yanit.appliedSource, 'manifest');
  assert.equal(yanit.receipt.appliedSource, 'manifest');
  assert.equal(yanit.receipt.appliedHash, HASH);

  // 4) GERİ DÖNÜŞ NOKTASI EZİLMEDİ (08-17'de ölçülmüş hata sınıfı).
  assert.equal(cikti.meta._okami_last_known_good, JSON.stringify({ title: 'YEREL KOPYADAKI BASLIK' }));
});

test('MANİFEST GELMEZSE yerel kopya uygulanır ve makbuz bunu AÇIKÇA söyler', { skip: phpYok }, () => {
  /* ⚠️ Sunucunun bugünkü geri alma gövdesi (`wordpressConnector.rollback`)
     manifesti GÖNDERMİYOR, yani canlı akış bu daldan geçiyor. Geri alma bir
     emniyet kolu; manifest yok diye reddetmek onu kırardı. Yapılan şey
     reddetmek değil, makbuzun doğruyu söylemesi. */
  const cikti = phpCalistir(`${senaryoKurulumu()}
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
), 'nonce-lkg-1');
$CIKTI['meta'] = $GLOBALS['META'][7];
`);

  const { yanit } = cikti.sonuc;
  assert.ok(yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);
  assert.equal(cikti.meta._okami_title, 'YEREL KOPYADAKI BASLIK');
  assert.equal(yanit.appliedSource, 'last_known_good');
  assert.equal(yanit.receipt.appliedSource, 'last_known_good');
  assert.notEqual(yanit.receipt.appliedSource, 'manifest', 'yerel kopya manifest gibi bildiriliyor');
  // Canlı hâl hiçbir manifeste karşılık gelmiyor: eski özet bırakılmamalı.
  assert.equal(cikti.meta._okami_applied_hash, undefined);
});

test('MAKBUZ İMZASI Node ile aynı (protokol sözleşmesi bozulmadı)', { skip: phpYok }, () => {
  const cikti = phpCalistir(`${senaryoKurulumu()}
$CIKTI['manifestli'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'manifest' => array('seo' => json_decode(${JSON.stringify(JSON.stringify(MANIFEST_SEO))}, true)),
), 'nonce-imza-1');
${senaryoKurulumu()}
$CIKTI['yerel'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
), 'nonce-imza-2');
`);

  for (const ad of ['manifestli', 'yerel']) {
    const receipt = cikti[ad].yanit.receipt;
    const sonuc = verifyReceipt({ receipt, manifestHash: HASH, secret: SECRET });
    assert.equal(sonuc.ok, true, `${ad}: makbuz Node tarafında doğrulanamadı (${sonuc.reason})`);
    assert.equal(receipt.connectorVersion, '2.1.0');
  }
});

test('İÇERİK BEYANI İMZALI (süslemeye indirgenemez) ve gerçekten uygulanan hâli özetliyor', { skip: phpYok }, () => {
  /* ⚠️ İmzasız bir alan denetim alanı değildir: yol üstünde değiştirilebilir ve
     "bunu gerçekten sizin sisteminiz mi uyguladı" sorusuna yine güvenilmez
     cevap verirdi. `contentSignature` aynı timestamp + nonce ile hesaplanıyor,
     yani beyan bu makbuza bağlı, başka makbuza taşınamaz. */
  const cikti = phpCalistir(`${senaryoKurulumu()}
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'manifest' => array('seo' => json_decode(${JSON.stringify(JSON.stringify(MANIFEST_SEO))}, true)),
), 'nonce-icerik-1');
$CIKTI['meta'] = $GLOBALS['META'][7];
`);

  const receipt = cikti.sonuc.yanit.receipt;
  const ts = Math.floor(new Date(receipt.appliedAt).getTime() / 1000);
  const beklenenImza = crypto.createHmac('sha256', SECRET).update([
    'receipt-content-v1',
    HASH,
    receipt.appliedSource,
    receipt.appliedContentHash,
    String(ts),
    receipt.nonce,
  ].join('\n')).digest('hex');
  assert.equal(receipt.contentSignature, beklenenImza, 'içerik beyanı imzalı değil');

  // Özet, PHP'nin yazdığı CANLI alanlardan yeniden üretilebilmeli.
  const alanlar = [
    'canonical', 'description', 'llms_txt', 'og_description', 'og_image', 'og_title',
    'robots_follow', 'robots_index', 'schema', 'title', 'twitter_card',
  ]; // ada göre sıralı (PHP tarafında ksort)
  const parcalar = alanlar.map((alan) => {
    const ham = cikti.meta[`_okami_${alan}`] ?? '';
    return `${alan}:${Buffer.byteLength(String(ham), 'utf8')}:${ham}`;
  });
  const beklenenOzet = crypto.createHash('sha256').update(parcalar.join('\n')).digest('hex');
  assert.equal(receipt.appliedContentHash, beklenenOzet, 'özet uygulanan içeriği tarif etmiyor');
});

test('NE MANİFEST NE YEREL KOPYA varsa geri alma REDDEDİLİR (sessiz boş içerik basılmaz)', { skip: phpYok }, () => {
  const cikti = phpCalistir(`
$GLOBALS['META'][7] = array('_okami_title' => 'KOTU REVIZYON BASLIGI');
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
), 'nonce-yok-1');
$CIKTI['meta'] = $GLOBALS['META'][7];
`);

  assert.equal(cikti.sonuc.hata, 'okami_no_lkg');
  assert.equal(cikti.meta._okami_title, 'KOTU REVIZYON BASLIGI', 'reddedilen geri alma yine de yazmış');
});

test('TAM GERİ YÜKLEMEDE reddedilen değer, ESKİ değeri canlıda bırakmaz', { skip: phpYok }, () => {
  /* ⚠️ Temizleyiciden geçemeyen bir alan (şemasız adres, bozuk schema) kısmi
     teslimde "dokunma" demek; geri almada aynı davranış kötü revision'ın
     değerini canlıda tutar ve makbuz yine "geri aldım" derdi. */
  const bozukSeo = { ...MANIFEST_SEO, canonicalUrl: 'javascript:alert(1)', schemaJson: 'bozuk-json' };
  const cikti = phpCalistir(`
$GLOBALS['META'][7] = array(
    '_okami_canonical'       => 'https://example.com/KOTU-KANONIK',
    '_okami_schema'          => '{"@type":"KotuSema"}',
    '_okami_last_known_good' => json_encode(array('title' => 'YEREL KOPYADAKI BASLIK')),
);
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 7, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'manifest' => array('seo' => json_decode(${JSON.stringify(JSON.stringify(bozukSeo))}, true)),
), 'nonce-bozuk-1');
$CIKTI['meta'] = $GLOBALS['META'][7];
`);

  assert.ok(cikti.sonuc.yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);
  assert.equal(cikti.meta._okami_canonical, undefined, 'kötü kanonik adres canlıda kaldı');
  assert.equal(cikti.meta._okami_schema, undefined, 'kötü schema canlıda kaldı');
  assert.equal(cikti.meta._okami_title, 'Sunucudaki dogru baslik');
});

test('TESLİM yolu da kaynağını bildiriyor ve alanları yazıyor (ortak yazıcı bozulmadı)', { skip: phpYok }, () => {
  const cikti = phpCalistir(`
$GLOBALS['META'][9] = array();
$CIKTI['sonuc'] = calistir('okami_rest_apply', array(
    'postId' => 9, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r9',
    'manifestHash' => ${JSON.stringify(HASH)},
    'seo' => array(
        'title' => 'Teslim edilen baslik',
        'description' => 'Teslim edilen aciklama',
        'canonical' => 'https://example.com/x',
        'ogImage' => 'javascript:alert(1)',
        'robotsIndex' => false,
        'schema' => array('@type' => 'Article')
    ),
), 'nonce-apply-1');
$CIKTI['meta'] = $GLOBALS['META'][9];
`);

  const { yanit } = cikti.sonuc;
  assert.ok(yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);
  assert.equal(yanit.appliedSource, 'manifest');
  assert.equal(cikti.meta._okami_title, 'Teslim edilen baslik');
  assert.equal(cikti.meta._okami_canonical, 'https://example.com/x');
  assert.equal(cikti.meta._okami_robots_index, '0');
  assert.equal(cikti.meta._okami_schema, '{"@type":"Article"}');
  // javascript: şeması adres alanına GİRMEMELİ (refactor bu korumayı taşımalıydı).
  assert.equal(cikti.meta._okami_og_image, undefined);
  // Teslimde geri dönüş noktası yazılır (geri almada YAZILMAZ).
  assert.equal(cikti.meta._okami_last_known_good, JSON.stringify({
    title: null, description: null, canonical: null, robots_index: null, robots_follow: null,
    og_title: null, og_description: null, og_image: null, twitter_card: null, schema: null, llms_txt: null,
  }));
  assert.equal(cikti.meta._okami_applied_hash, HASH);
});
