<?php
 /**
  * Plugin Name: GEO SaaS Injector
  * Description: Sitenize AI görünürlük varlıklarını (JSON-LD schema + llms.txt) SUNUCU TARAFINDA otomatik enjekte eder. GEO SaaS hesabınıza bağlanır.
 * Version:     1.1.2
 * Author:      GEO SaaS
 * License:     GPLv2 or later
 * Text Domain: geo-saas-injector
 */

defined('ABSPATH') || exit;

define('GEO_SAAS_OPTION', 'geo_saas_settings');
define('GEO_SAAS_CACHE_TTL', 5 * MINUTE_IN_SECONDS);

/** Sayfa cache eklentileri varsa yeni enjeksiyonun public HTML'e düşmesini hızlandırır. */
function geo_saas_purge_page_cache() {
    if (has_action('litespeed_purge_all')) {
        do_action('litespeed_purge_all');
    }
    if (function_exists('rocket_clean_domain')) {
        rocket_clean_domain();
    }
    if (function_exists('w3tc_flush_all')) {
        w3tc_flush_all();
    }
}

/** Ayarları (varsayılanlarla) getirir. */
function geo_saas_get_settings() {
    return wp_parse_args(get_option(GEO_SAAS_OPTION, array()), array(
        'api_base'  => 'https://api.geosaas.io',
        'tenant_id' => '',
        'api_key'   => '',
        'enabled'   => '0',
    ));
}

/** Yapılandırılmış + etkin mi? */
function geo_saas_is_active() {
    $s = geo_saas_get_settings();
    return $s['enabled'] === '1' && $s['tenant_id'] !== '' && $s['api_key'] !== '' && $s['api_base'] !== '';
}

/**
 * Edge API'den GET (transient cache + ZARİF hata yönetimi).
 * API kapalı/hatalıysa siteyi ASLA bozmaz; null döner.
 *
 * @param string $path      API yolu
 * @param string $cache_key transient anahtarı
 * @return string|null      Yanıt gövdesi
 */
function geo_saas_fetch($path, $cache_key) {
    $cached = get_transient($cache_key);
    if ($cached !== false) {
        return $cached === '' ? null : $cached;
    }

    $s   = geo_saas_get_settings();
    $url = trailingslashit($s['api_base']) . ltrim($path, '/');

    // Tenant'a özel edge anahtarı (x-edge-key). Çekirdek API legacy x-edge-secret
    // fallback'ini hâlâ kabul eder ama per-tenant anahtar izolasyon için doğru yoldur.
    $res = wp_remote_get($url, array(
        'timeout' => 5,
        'headers' => array('x-edge-key' => $s['api_key']),
    ));

    if (is_wp_error($res) || (int) wp_remote_retrieve_response_code($res) !== 200) {
        // Spam etmemek için kısa süreli boş cache; site bozulmaz.
        set_transient($cache_key, '', MINUTE_IN_SECONDS);
        return null;
    }

    $body = wp_remote_retrieve_body($res);
    set_transient($cache_key, $body, GEO_SAAS_CACHE_TTL);
    return $body;
}

/** JSON-LD <script> bloğunu (assets endpoint) getirir. */
function geo_saas_get_jsonld() {
    if (!geo_saas_is_active()) {
        return '';
    }
    $s    = geo_saas_get_settings();
    $body = geo_saas_fetch('/api/v1/edge/assets/' . rawurlencode($s['tenant_id']), 'geo_saas_jsonld');
    if (!$body) {
        return '';
    }
    $data = json_decode($body, true);
    return isset($data['scriptBlock']) ? $data['scriptBlock'] : '';
}

/** llms.txt markdown içeriğini getirir. */
function geo_saas_get_llmstxt() {
    if (!geo_saas_is_active()) {
        return null;
    }
    $s = geo_saas_get_settings();
    return geo_saas_fetch('/api/v1/edge/llms-txt/' . rawurlencode($s['tenant_id']), 'geo_saas_llmstxt');
}

/* ── 1) JSON-LD'yi <head>'e enjekte et (sunucu tarafı; AI botları görür) ──── */
add_action('wp_head', function () {
    $block = geo_saas_get_jsonld();
    if ($block) {
        // Güvenilir API içeriği (JSON-LD <script>). Bilerek escape edilmiyor.
        echo "\n<!-- GEO SaaS: AI gorunurluk varliklari -->\n" . $block . "\n<!-- /GEO SaaS -->\n";
        echo '<link rel="alternate" type="text/markdown" href="' . esc_url(home_url('/llms.txt')) . '" title="llms.txt">' . "\n";
    }
}, 99);

/* ── 2) /llms.txt ve /.well-known/llms.txt servisi ───────────────────────── */
add_action('init', function () {
    $path = isset($_SERVER['REQUEST_URI'])
        ? wp_parse_url(esc_url_raw(wp_unslash($_SERVER['REQUEST_URI'])), PHP_URL_PATH)
        : '';

    if ($path !== '/llms.txt' && $path !== '/.well-known/llms.txt') {
        return;
    }

    if (!geo_saas_is_active()) {
        status_header(404);
        exit;
    }

    $md = geo_saas_get_llmstxt();
    if ($md === null || $md === '') {
        status_header(502);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'llms.txt not available';
        exit;
    }

    status_header(200);
    header('Content-Type: text/markdown; charset=utf-8');
    echo $md; // phpcs:ignore — ham markdown gövdesi
    exit;
}, 1);

/* ── 3) Admin ayar sayfası (Ayarlar > GEO SaaS) ──────────────────────────── */
add_action('admin_menu', function () {
    add_options_page('GEO SaaS', 'GEO SaaS', 'manage_options', 'geo-saas-injector', 'geo_saas_settings_page');
});

function geo_saas_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }

    if (isset($_POST['geo_saas_save']) && check_admin_referer('geo_saas_save_action', 'geo_saas_nonce')) {
        update_option(GEO_SAAS_OPTION, array(
            'api_base'  => esc_url_raw(trim(wp_unslash($_POST['api_base'] ?? ''))),
            'tenant_id' => sanitize_text_field(wp_unslash($_POST['tenant_id'] ?? '')),
            'api_key'   => sanitize_text_field(wp_unslash($_POST['api_key'] ?? '')),
            'enabled'   => isset($_POST['enabled']) ? '1' : '0',
        ));
        delete_transient('geo_saas_jsonld');
        delete_transient('geo_saas_llmstxt');
        geo_saas_purge_page_cache();
        echo '<div class="notice notice-success"><p>Ayarlar kaydedildi, önbellek temizlendi.</p></div>';
    }

    $s = geo_saas_get_settings();

    // Canlı bağlantı durumu
    $status = '<span style="color:#888">Henüz test edilmedi</span>';
    if (geo_saas_is_active()) {
        delete_transient('geo_saas_jsonld');
        $block = geo_saas_get_jsonld();
        if ($block) {
            $count  = substr_count($block, 'application/ld+json');
            $status = '<span style="color:green">&#9989; Bağlı — ' . (int) $count . ' JSON-LD bloğu alınıyor</span>';
        } else {
            $status = '<span style="color:#c00">&#10060; Bağlanılamadı (API adresi / tenant / anahtar kontrol edin)</span>';
        }
    }
    ?>
    <div class="wrap">
        <h1>GEO SaaS Injector</h1>
        <p>GEO SaaS hesabınızda üretilen AI görünürlük varlıklarını sitenize otomatik enjekte eder.</p>
        <form method="post">
            <?php wp_nonce_field('geo_saas_save_action', 'geo_saas_nonce'); ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row">Etkin</th>
                    <td><label><input type="checkbox" name="enabled" value="1" <?php checked($s['enabled'], '1'); ?>> Enjeksiyonu aç</label></td>
                </tr>
                <tr>
                    <th scope="row"><label for="api_base">API Adresi</label></th>
                    <td><input type="url" name="api_base" id="api_base" class="regular-text" value="<?php echo esc_attr($s['api_base']); ?>" placeholder="https://api.geosaas.io"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="tenant_id">Tenant ID</label></th>
                    <td><input type="text" name="tenant_id" id="tenant_id" class="regular-text" value="<?php echo esc_attr($s['tenant_id']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="api_key">Edge Anahtarı</label></th>
                    <td>
                        <input type="password" name="api_key" id="api_key" class="regular-text" value="<?php echo esc_attr($s['api_key']); ?>">
                        <p class="description">GEO SaaS panelinden bu tenant için oluşturduğunuz <code>edge</code> anahtarı (<code>x-edge-key</code> olarak gönderilir).</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Bağlantı Durumu</th>
                    <td><?php echo wp_kses_post($status); ?></td>
                </tr>
            </table>
            <p class="submit"><button type="submit" name="geo_saas_save" class="button button-primary">Kaydet</button></p>
        </form>
        <hr>
        <p><strong>llms.txt:</strong> kaydettikten sonra <code><?php echo esc_html(home_url('/llms.txt')); ?></code> adresinden sunulur.</p>
    </div>
    <?php
}

/* ── Temizlik ────────────────────────────────────────────────────────────── */
register_deactivation_hook(__FILE__, function () {
    delete_transient('geo_saas_jsonld');
    delete_transient('geo_saas_llmstxt');
    geo_saas_purge_page_cache();
});
