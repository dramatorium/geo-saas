<?php
 /**
  * Plugin Name: GEO SaaS Injector
  * Description: Sitenize AI görünürlük varlıklarını (JSON-LD schema + llms.txt) SUNUCU TARAFINDA otomatik enjekte eder. GEO SaaS hesabınıza bağlanır.
 * Version:     1.3.0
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

/** AI Site Copilot verisini (teşhis + içerik aksiyonları) getirir. */
function geo_saas_get_coaching() {
    if (!geo_saas_is_active()) {
        return null;
    }
    $s    = geo_saas_get_settings();
    $body = geo_saas_fetch('/api/v1/edge/coaching/' . rawurlencode($s['tenant_id']), 'geo_saas_coaching');
    if (!$body) {
        return null;
    }
    $data = json_decode($body, true);
    return is_array($data) ? $data : null;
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
        delete_transient('geo_saas_coaching');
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
        <?php geo_saas_render_verification_panel(); ?>
        <hr>
        <?php geo_saas_render_copilot_panel(); ?>
        <hr>
        <p><strong>llms.txt:</strong> kaydettikten sonra <code><?php echo esc_html(home_url('/llms.txt')); ?></code> adresinden sunulur.</p>
    </div>
    <?php
}

function geo_saas_badge($label, $tone = 'info') {
    $colors = array(
        'critical' => array('#b91c1c', '#fee2e2', '#fecaca'),
        'warning'  => array('#92400e', '#fef3c7', '#fde68a'),
        'success'  => array('#047857', '#d1fae5', '#a7f3d0'),
        'info'     => array('#0369a1', '#e0f2fe', '#bae6fd'),
    );
    $c = $colors[$tone] ?? $colors['info'];
    return '<span style="display:inline-block;border:1px solid ' . esc_attr($c[2]) . ';background:' . esc_attr($c[1]) . ';color:' . esc_attr($c[0]) . ';border-radius:999px;padding:2px 8px;font-size:11px;font-weight:600;">' . esc_html($label) . '</span>';
}

function geo_saas_priority_tone($priority) {
    if ($priority === 'high') {
        return array('Yüksek', 'critical');
    }
    if ($priority === 'medium') {
        return array('Orta', 'warning');
    }
    return array('Düşük', 'success');
}

function geo_saas_severity_tone($severity) {
    if ($severity === 'critical') {
        return array('Kritik', 'critical');
    }
    if ($severity === 'warning') {
        return array('Uyarı', 'warning');
    }
    return array('Bilgi', 'info');
}

/* ── Kurulum Doğrulama (canlı sağlık paneli: kırmızı/sarı/yeşil) ──────────── */

/** Renkli durum noktası. */
function geo_saas_status_dot($tone) {
    $map = array('success' => '#22c55e', 'warning' => '#f59e0b', 'critical' => '#ef4444', 'info' => '#3b82f6');
    $c = isset($map[$tone]) ? $map[$tone] : $map['info'];
    return '<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:' . esc_attr($c) . ';vertical-align:middle;"></span>';
}

/** Tek bir HTTP kontrolü (hata yutar). */
function geo_saas_check_remote($url, $args = array()) {
    $args = wp_parse_args($args, array('timeout' => 5, 'redirection' => 3));
    $res  = wp_remote_get($url, $args);
    if (is_wp_error($res)) {
        return array('code' => 0, 'body' => '', 'error' => $res->get_error_message());
    }
    return array(
        'code'  => (int) wp_remote_retrieve_response_code($res),
        'body'  => (string) wp_remote_retrieve_body($res),
        'error' => '',
    );
}

/** Aktif sayfa-cache eklentilerini tespit eder. */
function geo_saas_detect_caches() {
    $caches = array();
    if (function_exists('rocket_clean_domain')) {
        $caches[] = 'WP Rocket';
    }
    if (has_action('litespeed_purge_all') || defined('LSCWP_V')) {
        $caches[] = 'LiteSpeed Cache';
    }
    if (function_exists('w3tc_flush_all')) {
        $caches[] = 'W3 Total Cache';
    }
    if (defined('WPCACHEHOME')) {
        $caches[] = 'WP Super Cache';
    }
    if (empty($caches) && defined('WP_CACHE') && WP_CACHE) {
        $caches[] = 'WP_CACHE etkin';
    }
    return $caches;
}

/**
 * Kurulumu CANLI test eder; kontrol dizisi döndürür.
 * Her öğe: array('label' => ..., 'tone' => success|warning|critical, 'detail' => ...)
 */
function geo_saas_run_diagnostics() {
    $s      = geo_saas_get_settings();
    $checks = array();

    // 1) API bağlantısı
    $health = geo_saas_check_remote(trailingslashit($s['api_base']) . 'api/health', array('timeout' => 5));
    if ($health['error']) {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'critical', 'detail' => 'API adresine ulaşılamadı: ' . $health['error']);
    } elseif ($health['code'] === 200) {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'success', 'detail' => 'API erişilebilir (' . esc_html($s['api_base']) . ').');
    } else {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'warning', 'detail' => 'Beklenmeyen yanıt (HTTP ' . $health['code'] . '). API adresini kontrol edin.');
    }

    // 2) Edge anahtarı
    $assets = geo_saas_check_remote(
        trailingslashit($s['api_base']) . 'api/v1/edge/assets/' . rawurlencode($s['tenant_id']),
        array('timeout' => 5, 'headers' => array('x-edge-key' => $s['api_key']))
    );
    if ($assets['error']) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Doğrulanamadı: ' . $assets['error']);
    } elseif ($assets['code'] === 200) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'success', 'detail' => 'Anahtar geçerli ve bu tenant için yetkili.');
    } elseif ($assets['code'] === 401) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Anahtar reddedildi (401) — Edge Anahtarı yanlış veya eksik.');
    } elseif ($assets['code'] === 403) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Anahtar bu tenant için geçersiz/iptal edilmiş (403).');
    } elseif ($assets['code'] === 404) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'warning', 'detail' => 'Tenant/varlık bulunamadı (404) — Tenant ID hatalı olabilir ya da ilk varlık üretimi henüz bitmedi.');
    } else {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'warning', 'detail' => 'Beklenmeyen yanıt (HTTP ' . $assets['code'] . ').');
    }

    // 3) /llms.txt gerçekten açılıyor mu (sitenin kendi adresinden)
    $llms_url = add_query_arg('geo_saas_cb', time(), home_url('/llms.txt'));
    $llms     = geo_saas_check_remote($llms_url, array('timeout' => 6));
    if ($llms['error']) {
        $checks[] = array('label' => '/llms.txt erişimi', 'tone' => 'critical', 'detail' => 'Açılamadı: ' . $llms['error']);
    } elseif ($llms['code'] === 200 && trim($llms['body']) !== '') {
        $checks[] = array('label' => '/llms.txt erişimi', 'tone' => 'success', 'detail' => home_url('/llms.txt') . ' yayında ve içerik dönüyor.');
    } elseif ($llms['code'] === 404) {
        $checks[] = array('label' => '/llms.txt erişimi', 'tone' => 'critical', 'detail' => '404 — eklenti etkin değil ya da kalıcı bağlantılar yeniden kaydedilmeli (Ayarlar > Kalıcı Bağlantılar > Kaydet).');
    } elseif ($llms['code'] === 502) {
        $checks[] = array('label' => '/llms.txt erişimi', 'tone' => 'critical', 'detail' => '502 — içerik API\'den gelmedi (tenant/anahtar veya henüz üretilmemiş içerik).');
    } else {
        $checks[] = array('label' => '/llms.txt erişimi', 'tone' => 'warning', 'detail' => 'Beklenmeyen yanıt (HTTP ' . $llms['code'] . ').');
    }

    // 4) Kaynak kodda GEO SaaS JSON-LD var mı (public HTML)
    $home = geo_saas_check_remote(add_query_arg('geo_saas_cb', time(), home_url('/')), array('timeout' => 8));
    $api_has_jsonld = geo_saas_get_jsonld() !== '';
    if ($home['error']) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'warning', 'detail' => 'Ana sayfa okunamadı: ' . $home['error']);
    } elseif (stripos($home['body'], 'GEO SaaS') !== false) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'success', 'detail' => 'Ana sayfa kaynağında GEO SaaS JSON-LD bulundu.');
    } elseif ($api_has_jsonld) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'critical', 'detail' => 'API\'de JSON-LD var ama sayfa kaynağında YOK — büyük olasılıkla sayfa cache eski veya tema wp_head() çağırmıyor. Cache temizleyin.');
    } else {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'warning', 'detail' => 'JSON-LD bulunamadı — "Etkin" işaretli mi ve içerik üretildi mi kontrol edin.');
    }

    // 5) Rank Math / Yoast çakışması
    $yoast    = defined('WPSEO_VERSION') || class_exists('WPSEO_Options');
    $rankmath = defined('RANK_MATH_VERSION') || class_exists('RankMath');
    $seo      = array();
    if ($yoast) {
        $seo[] = 'Yoast SEO';
    }
    if ($rankmath) {
        $seo[] = 'Rank Math';
    }
    if (empty($seo)) {
        $checks[] = array('label' => 'SEO eklentisi çakışması', 'tone' => 'success', 'detail' => 'Schema üreten başka SEO eklentisi yok.');
    } else {
        $checks[] = array('label' => 'SEO eklentisi çakışması', 'tone' => 'warning', 'detail' => implode(' + ', $seo) . ' aktif: ikisi de Organization/LocalBusiness JSON-LD üretebilir. AI motorlarına çift/çelişkili schema gitmemesi için onların schema modülünü kapatmayı değerlendirin.');
    }

    // 6) Cache yüzünden eski veri
    $caches = geo_saas_detect_caches();
    if (empty($caches)) {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'success', 'detail' => 'Bilinen bir sayfa-cache eklentisi tespit edilmedi.');
    } else {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'warning', 'detail' => 'Aktif cache: ' . implode(', ', $caches) . '. Yeni varlıklar public HTML\'e gecikmeli yansıyabilir; kaydettikten sonra cache temizleyin (eklenti otomatik denemiştir).');
    }

    return $checks;
}

/** Doğrulama panelini (durum tablosu) render eder. */
function geo_saas_render_verification_panel() {
    echo '<section class="geo-saas-verify" style="max-width:1120px;">';
    echo '<h2>Kurulum Doğrulama</h2>';
    echo '<p class="geo-saas-copilot-muted" style="color:#646970;font-size:13px;">Eklenti sadece "bağlandı" demez — aşağıdaki kontroller her açılışta canlı yapılır.</p>';

    if (!geo_saas_is_active()) {
        echo '<div class="notice notice-warning inline"><p>Doğrulama için önce API adresi, Tenant ID, Edge Anahtarı girilip "Etkin" işaretlenmeli ve kaydedilmelidir.</p></div></section>';
        return;
    }

    $checks   = geo_saas_run_diagnostics();
    $critical = 0;
    $warning  = 0;
    foreach ($checks as $c) {
        if ($c['tone'] === 'critical') {
            $critical++;
        } elseif ($c['tone'] === 'warning') {
            $warning++;
        }
    }

    if ($critical > 0) {
        echo '<div class="notice notice-error inline"><p><strong>' . (int) $critical . ' kritik sorun</strong> kurulumu engelliyor. Aşağıdaki kırmızı satırları giderin.</p></div>';
    } elseif ($warning > 0) {
        echo '<div class="notice notice-warning inline"><p>Kurulum çalışıyor ama <strong>' . (int) $warning . ' uyarı</strong> var (sarı satırlar).</p></div>';
    } else {
        echo '<div class="notice notice-success inline"><p>Tüm kontroller başarılı — kurulum sağlıklı. &#9989;</p></div>';
    }

    echo '<table class="widefat striped" style="margin-top:10px;"><tbody>';
    foreach ($checks as $c) {
        echo '<tr>'
            . '<td style="width:22px;text-align:center;">' . wp_kses_post(geo_saas_status_dot($c['tone'])) . '</td>'
            . '<td style="width:240px;font-weight:600;">' . esc_html($c['label']) . '</td>'
            . '<td>' . esc_html($c['detail']) . '</td>'
            . '</tr>';
    }
    echo '</tbody></table>';
    echo '<p class="submit"><a href="' . esc_url(admin_url('options-general.php?page=geo-saas-injector')) . '" class="button">Yeniden Doğrula</a></p>';
    echo '</section>';
}

function geo_saas_render_copilot_panel() {
    ?>
    <style>
        .geo-saas-copilot { max-width: 1120px; }
        .geo-saas-copilot-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; margin-top: 12px; }
        .geo-saas-copilot-card { background: #fff; border: 1px solid #dcdcde; border-radius: 8px; padding: 14px; }
        .geo-saas-copilot-card h3 { margin: 0 0 8px; font-size: 14px; }
        .geo-saas-copilot-muted { color: #646970; font-size: 13px; }
        .geo-saas-copilot-list { margin: 10px 0 0; }
        .geo-saas-copilot-list li { margin-bottom: 8px; }
        .geo-saas-copilot-query { display:inline-block; margin: 4px 4px 0 0; padding: 2px 7px; border-radius: 999px; background:#e0f2fe; color:#0369a1; font-size: 11px; }
        .geo-saas-copilot-section { display:block; margin-top: 5px; padding: 5px 7px; border-radius: 4px; background:#f6f7f7; color:#3c434a; font-size: 12px; }
    </style>
    <section class="geo-saas-copilot">
        <h2>AI Site Copilot</h2>
        <p class="geo-saas-copilot-muted">Bu panel canlı siteyi otomatik değiştirmez. GEO SaaS ölçümünüzü WordPress içinde teşhis ve içerik aksiyonlarına çevirir.</p>
    <?php

    if (!geo_saas_is_active()) {
        echo '<div class="notice notice-warning inline"><p>Copilot için önce API adresi, Tenant ID, Edge Anahtarı ve Etkin ayarı tamamlanmalıdır.</p></div></section>';
        return;
    }

    $coaching_payload = geo_saas_get_coaching();
    if (!$coaching_payload || empty($coaching_payload['coaching']) || !is_array($coaching_payload['coaching'])) {
        echo '<div class="notice notice-warning inline"><p>Copilot verisi alınamadı. API adresi, tenant ve edge anahtarını kontrol edin; ilk atıf taraması henüz bitmemiş olabilir.</p></div></section>';
        return;
    }

    $coaching   = $coaching_payload['coaching'];
    $diagnosis  = isset($coaching['diagnosis']) && is_array($coaching['diagnosis']) ? $coaching['diagnosis'] : array();
    $reasons    = isset($diagnosis['reasons']) && is_array($diagnosis['reasons']) ? $diagnosis['reasons'] : array();
    $actions    = isset($coaching['actions']) && is_array($coaching['actions']) ? $coaching['actions'] : array();
    $failing    = isset($coaching['failingQueries']) && is_array($coaching['failingQueries']) ? $coaching['failingQueries'] : array();
    $scan_ts    = !empty($coaching_payload['scannedAt']) ? strtotime((string) $coaching_payload['scannedAt']) : false;
    $scanned_at = $scan_ts ? date_i18n('d.m.Y H:i', $scan_ts) : 'henüz tarama yok';
    $score      = isset($coaching_payload['clientScore']) ? round((float) $coaching_payload['clientScore']) : 0;
    ?>
        <div class="geo-saas-copilot-grid">
            <div class="geo-saas-copilot-card">
                <h3><?php echo esc_html($diagnosis['title'] ?? 'Neden alıntılanmadınız?'); ?></h3>
                <p><strong>AI görünürlük:</strong> %<?php echo esc_html((string) $score); ?> · <span class="geo-saas-copilot-muted">Son tarama: <?php echo esc_html($scanned_at); ?></span></p>
                <p class="geo-saas-copilot-muted"><?php echo esc_html($diagnosis['summary'] ?? 'Ölçüm sonrası teşhis burada görünür.'); ?></p>
                <?php if (!empty($reasons)) : ?>
                    <ul class="geo-saas-copilot-list">
                        <?php foreach (array_slice($reasons, 0, 5) as $reason) : ?>
                            <?php list($label, $tone) = geo_saas_severity_tone($reason['severity'] ?? 'info'); ?>
                            <li>
                                <?php echo geo_saas_badge($label, $tone); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
                                <strong><?php echo esc_html($reason['title'] ?? 'Teşhis'); ?></strong><br>
                                <span class="geo-saas-copilot-muted"><?php echo esc_html($reason['evidence'] ?? ''); ?></span><br>
                                <span class="geo-saas-copilot-muted"><?php echo esc_html($reason['explanation'] ?? ''); ?></span>
                            </li>
                        <?php endforeach; ?>
                    </ul>
                <?php endif; ?>
                <?php if (!empty($failing)) : ?>
                    <p><strong>En zayıf sorgular</strong></p>
                    <?php foreach (array_slice($failing, 0, 5) as $item) : ?>
                        <span class="geo-saas-copilot-query"><?php echo esc_html(($item['query'] ?? '') . ' · %' . round((float) ($item['score'] ?? 0))); ?></span>
                    <?php endforeach; ?>
                <?php endif; ?>
            </div>

            <div class="geo-saas-copilot-card">
                <h3>Somut içerik aksiyonları</h3>
                <?php if (empty($actions)) : ?>
                    <p class="geo-saas-copilot-muted">Şimdilik aksiyon yok. Bir atıf taraması sonrası bu alan dolacaktır.</p>
                <?php else : ?>
                    <ol class="geo-saas-copilot-list">
                        <?php foreach (array_slice($actions, 0, 5) as $action) : ?>
                            <?php list($label, $tone) = geo_saas_priority_tone($action['priority'] ?? 'low'); ?>
                            <li>
                                <?php echo geo_saas_badge($label, $tone); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
                                <strong><?php echo esc_html($action['title'] ?? 'Aksiyon'); ?></strong>
                                <div class="geo-saas-copilot-muted"><?php echo esc_html($action['why'] ?? ''); ?></div>
                                <div><?php echo esc_html($action['how'] ?? ''); ?></div>
                                <?php foreach (array_slice((array) ($action['suggestedSections'] ?? array()), 0, 3) as $section) : ?>
                                    <span class="geo-saas-copilot-section"><?php echo esc_html($section); ?></span>
                                <?php endforeach; ?>
                            </li>
                        <?php endforeach; ?>
                    </ol>
                <?php endif; ?>
                <p class="geo-saas-copilot-muted">Sonraki güvenli adım: bu önerilerden WordPress taslak içerik blokları üretmek ve yayınlamadan önce yönetici onayına sunmak.</p>
            </div>
        </div>
    </section>
    <?php
}

/* ── Temizlik ────────────────────────────────────────────────────────────── */
register_deactivation_hook(__FILE__, function () {
    delete_transient('geo_saas_jsonld');
    delete_transient('geo_saas_llmstxt');
    delete_transient('geo_saas_coaching');
    geo_saas_purge_page_cache();
});
