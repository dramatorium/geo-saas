<?php
 /**
  * Plugin Name: Okami Injector
  * Description: Sitenize AI görünürlük varlıklarını (JSON-LD schema + llms.txt) SUNUCU TARAFINDA otomatik enjekte eder. Okami hesabınıza bağlanır.
 * Version:     1.16.0
 * Author:      Okami
 * License:     GPLv2 or later
 * Text Domain: geo-saas-injector
 */

defined('ABSPATH') || exit;

define('GEO_SAAS_OPTION', 'geo_saas_settings');
define('GEO_SAAS_CACHE_TTL', 5 * MINUTE_IN_SECONDS);
/* ⚠️⚠️ SÜRÜM ÜÇ YERDE: bu sabit, yukarıdaki `Version:` başlığı ve
   `readme.txt` `Stable tag`. Üçü AYNI olmak zorunda ve bu sabit sessiz olanı:
   makbuzda `plugin.version` olarak sunucuya gidiyor ve
   `WordPressInstallation.pluginVersion` kolonuna yazılıyor.
   2026-08-19'da ayrışık ölçüldü (başlık 1.14.1, sabit 1.14.0): sunucu her
   müşterinin bir eski sürüm çalıştırdığını sanıyordu. Mevcut nöbetçi
   başlık ile readme'yi karşılaştırıyordu, üçüncü kopyayı görmüyordu. */
define('GEO_SAAS_VERSION', '1.16.0');

/* ── Okami Content Studio connector yüzeyi (1.14.0) ────────────────────────
   Sayfa seviyesinde SEO alanları, imzalı REST uçları (okami/v1/*), editör
   paneli ve çakışma tespiti.

   ⚠️ AYRI DOSYADA, BİLEREK: bu dosya zaten 2.300+ satır ve Studio yüzeyi
      BAŞKA bir güvenlik modeli kullanıyor (HMAC imzası, WordPress oturumu
      değil). İkisini aynı dosyaya karıştırmak, hangi kapının hangi isteği
      koruduğunu okunamaz hâle getirirdi.

   ⚠️ `require_once` KOŞULLU DEĞİL: dosya paketin parçası. Koşullu yüklemek,
      eksik dosyayı sessiz bir "özellik yok" hâline çevirirdi; oysa doğru
      belirti açık bir hata. */
require_once plugin_dir_path(__FILE__) . 'includes/okami-studio.php';

/* ── Gövde yazıcı (1.16.0) ─────────────────────────────────────────────────
   ⚠️⚠️ Eklenti bugüne kadar YALNIZ `wp_head` ve başlık üzerinden yazabiliyordu;
      gövdeye dokunmak için tüm belgeyi tamponlamak şart. Ayrı dosyada, çünkü
      `ob_start` bu eklentideki EN RİSKLİ yüzey: geri çağrısı patlarsa müşteri
      beyaz sayfa görür. Gerekçeler ve savunmalar o dosyada.
   ⚠️ Varsayılan KAPALI (`apply_body`), müşteri açıkça açmadan çalışmaz. */
require_once plugin_dir_path(__FILE__) . 'includes/govde-yazici.php';

/** Sayfa/CDN cache'lerini temizlemeyi dener ve sonucu tanı paneli için saklar. */
function geo_saas_purge_page_cache() {
    $result = array(
        'attempted' => array(),
        'succeeded' => array(),
        'failed'    => array(),
        'at'        => current_time('mysql'),
    );

    try {
        if (class_exists('LiteSpeed_Cache_API') && method_exists('LiteSpeed_Cache_API', 'purge_all')) {
            $result['attempted'][] = 'LiteSpeed Cache API';
            LiteSpeed_Cache_API::purge_all();
            $result['succeeded'][] = 'LiteSpeed Cache API';
        } elseif (has_action('litespeed_purge_all')) {
            $result['attempted'][] = 'LiteSpeed Cache';
            do_action('litespeed_purge_all');
            $result['succeeded'][] = 'LiteSpeed Cache';
        }
    } catch (Throwable $e) {
        $result['failed'][] = 'LiteSpeed: ' . $e->getMessage();
    }

    try {
        if (function_exists('rocket_clean_domain')) {
            $result['attempted'][] = 'WP Rocket';
            rocket_clean_domain();
            $result['succeeded'][] = 'WP Rocket';
        }
    } catch (Throwable $e) {
        $result['failed'][] = 'WP Rocket: ' . $e->getMessage();
    }

    try {
        if (function_exists('w3tc_flush_all')) {
            $result['attempted'][] = 'W3 Total Cache';
            w3tc_flush_all();
            $result['succeeded'][] = 'W3 Total Cache';
        }
    } catch (Throwable $e) {
        $result['failed'][] = 'W3 Total Cache: ' . $e->getMessage();
    }

    try {
        if (function_exists('wp_cache_clear_cache')) {
            $result['attempted'][] = 'WP Super Cache';
            wp_cache_clear_cache();
            $result['succeeded'][] = 'WP Super Cache';
        }
    } catch (Throwable $e) {
        $result['failed'][] = 'WP Super Cache: ' . $e->getMessage();
    }

    $s = geo_saas_get_settings();
    if ($s['cloudflare_purge'] === '1' && ($s['cloudflare_zone_id'] === '' || $s['cloudflare_api_token'] === '')) {
        $result['failed'][] = 'Cloudflare: Zone ID veya API Token eksik.';
    } elseif ($s['cloudflare_purge'] === '1') {
        $result['attempted'][] = 'Cloudflare';
        try {
            $response = wp_remote_post(
                'https://api.cloudflare.com/client/v4/zones/' . rawurlencode($s['cloudflare_zone_id']) . '/purge_cache',
                array(
                    'timeout' => 10,
                    'headers' => array(
                        'Authorization' => 'Bearer ' . $s['cloudflare_api_token'],
                        'Content-Type'  => 'application/json',
                    ),
                    'body' => wp_json_encode(array('purge_everything' => true)),
                )
            );
            if (is_wp_error($response)) {
                $result['failed'][] = 'Cloudflare: ' . $response->get_error_message();
            } else {
                $code = (int) wp_remote_retrieve_response_code($response);
                $body = json_decode((string) wp_remote_retrieve_body($response), true);
                if ($code >= 200 && $code < 300 && !empty($body['success'])) {
                    $result['succeeded'][] = 'Cloudflare';
                } else {
                    $errors = isset($body['errors']) && is_array($body['errors'])
                        ? wp_json_encode($body['errors'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                        : 'HTTP ' . $code;
                    $result['failed'][] = 'Cloudflare: ' . $errors;
                }
            }
        } catch (Throwable $e) {
            $result['failed'][] = 'Cloudflare: ' . $e->getMessage();
        }
    }

    if (empty($result['succeeded']) && empty($result['failed']) && !empty(geo_saas_detect_caches())) {
        $result['failed'][] = 'Etkin cache sistemi için desteklenen purge API bulunamadı.';
    }

    set_transient('geo_saas_last_cache_purge', $result, DAY_IN_SECONDS);
    return $result;
}

/** Ayarları (varsayılanlarla) getirir. */
function geo_saas_get_settings() {
    return wp_parse_args(get_option(GEO_SAAS_OPTION, array()), array(
        'api_base'    => 'https://www.okamihub.com',
        'tenant_id'   => '',
        'api_key'     => '',
        'enabled'     => '0',
        'biz_phone'   => '',
        'biz_email'   => '',
        'biz_street'  => '',
        'biz_city'    => '',
        'biz_region'  => '',
        'biz_postal'  => '',
        'biz_country' => '',
        'cloudflare_purge'     => '0',
        'cloudflare_zone_id'   => '',
        'cloudflare_api_token' => '',
        'apply_meta'           => '0',
        /* ⚠️ GÖVDE YAZIMI VARSAYILAN KAPALI: tüm belgeyi tamponlamak gerçek
           bir maliyet ve gerçek bir risk (bkz. includes/govde-yazici.php). */
        'apply_body'           => '0',
    ));
}

/** Yapılandırılmış + etkin mi? */
function geo_saas_is_active() {
    $s = geo_saas_get_settings();
    if ($s['enabled'] !== '1' || $s['tenant_id'] === '' || $s['api_key'] === '' || $s['api_base'] === '') {
        return false;
    }
    return !is_wp_error(Okami_Connector_Client::canonical_api_origin($s['api_base']));
}

// Connector v2: signed manifest + last-known-good cache + idempotent receipts.
require_once __DIR__ . '/includes/connector-v2/functions.php';

/**
 * Build a credential-safe API URL. Public plaintext HTTP and redirects are
 * deliberately unsupported because every edge request carries the tenant key.
 *
 * @param string $path Absolute or relative API path.
 * @return string|WP_Error
 */
function geo_saas_api_url($path) {
    $s = geo_saas_get_settings();
    $origin = Okami_Connector_Client::canonical_api_origin($s['api_base']);
    if (is_wp_error($origin)) {
        return $origin;
    }
    $request_path = '/' . ltrim((string) $path, '/');
    if (strpos($request_path, "\n") !== false || strpos($request_path, "\r") !== false) {
        return new WP_Error('geo_saas_api_path', 'Okami API istek yolu geçersiz.');
    }
    return $origin . $request_path;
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

    $s = geo_saas_get_settings();
    $url = geo_saas_api_url($path);
    if (is_wp_error($url)) {
        // Never downgrade the legacy fallback bearer to plaintext HTTP.
        set_transient($cache_key, '', MINUTE_IN_SECONDS);
        return null;
    }

    // Tenant'a özel, döndürülebilir edge anahtarı (x-edge-key).
    $res = wp_remote_get($url, array(
        'timeout'            => 5,
        'redirection'        => 0,
        'reject_unsafe_urls' => true,
        'headers'            => array('x-edge-key' => $s['api_key']),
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

/** Edge API'ye tenant-scoped JSON POST gönderir. */
function geo_saas_post($path, $payload) {
    if (!geo_saas_is_active()) {
        return new WP_Error('geo_saas_not_active', 'Okami bağlantısı etkin değil.');
    }
    $s = geo_saas_get_settings();
    $url = geo_saas_api_url($path);
    if (is_wp_error($url)) {
        return $url;
    }
    $res = wp_remote_post($url, array(
        'timeout'            => 10,
        'redirection'        => 0,
        'reject_unsafe_urls' => true,
        'headers'            => array(
            'x-edge-key'   => $s['api_key'],
            'Content-Type' => 'application/json',
        ),
        'body' => wp_json_encode($payload),
    ));
    if (is_wp_error($res)) {
        return $res;
    }
    $code = (int) wp_remote_retrieve_response_code($res);
    $body = json_decode((string) wp_remote_retrieve_body($res), true);
    if ($code < 200 || $code >= 300) {
        return new WP_Error('geo_saas_api_error', isset($body['message']) ? (string) $body['message'] : 'Okami API isteği başarısız oldu.');
    }
    return is_array($body) ? $body : array();
}

/** JSON-LD <script> bloğunu (assets endpoint) getirir. */
function geo_saas_get_jsonld() {
    if (!geo_saas_is_active()) {
        return '';
    }
    $connector_manifest = geo_saas_connector_manifest();
    $connector_asset = geo_saas_connector_asset_from_manifest($connector_manifest, 'JSON_LD');
    if (is_array($connector_asset) && isset($connector_asset['content'])) {
        return (string) $connector_asset['content'];
    }
    if (is_array($connector_manifest)) {
        // A valid v2 manifest is authoritative. An intentionally empty
        // rollback must remove the old asset, never revive the legacy cache.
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

/**
 * SEO meta etiketleri (Faz 2): edge assets payload'ından meta nesnesini getirir.
 * { title, description, og:{title,description,image} } veya null.
 */
function geo_saas_get_meta() {
    if (!geo_saas_is_active()) {
        return null;
    }
    $connector_manifest = geo_saas_connector_manifest();
    $connector_asset = geo_saas_connector_asset_from_manifest($connector_manifest, 'META_TAGS');
    if (is_array($connector_asset) && isset($connector_asset['content'])) {
        $connector_meta = json_decode((string) $connector_asset['content'], true);
        if (is_array($connector_meta)) {
            return $connector_meta;
        }
    }
    if (is_array($connector_manifest)) {
        return null;
    }
    $s    = geo_saas_get_settings();
    $body = geo_saas_fetch('/api/v1/edge/assets/' . rawurlencode($s['tenant_id']), 'geo_saas_jsonld');
    if (!$body) {
        return null;
    }
    $data = json_decode($body, true);
    return (isset($data['meta']) && is_array($data['meta'])) ? $data['meta'] : null;
}

/** llms.txt markdown içeriğini getirir. */
function geo_saas_get_llmstxt() {
    if (!geo_saas_is_active()) {
        return null;
    }
    $connector_manifest = geo_saas_connector_manifest();
    $connector_asset = geo_saas_connector_asset_from_manifest($connector_manifest, 'LLMS_TXT');
    if (is_array($connector_asset) && isset($connector_asset['content'])) {
        return (string) $connector_asset['content'];
    }
    if (is_array($connector_manifest)) {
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

/** Panelde onaylanmış ve WordPress yayını bekleyen grounded içerik taslakları. */
function geo_saas_get_content_drafts() {
    if (!geo_saas_is_active()) {
        return array();
    }
    $s    = geo_saas_get_settings();
    $body = geo_saas_fetch('/api/v1/edge/content-drafts/' . rawurlencode($s['tenant_id']), 'geo_saas_content_drafts');
    if (!$body) {
        return array();
    }
    $data = json_decode($body, true);
    return isset($data['drafts']) && is_array($data['drafts']) ? $data['drafts'] : array();
}

/** Stabil @id referansları (entity graph). */
function geo_saas_schema_ids() {
    $base = trailingslashit(home_url('/'));
    return array(
        'org'      => $base . '#organization',
        'website'  => $base . '#website',
        'business' => $base . '#business',
    );
}

/** API scriptBlock'unu @type'a göre ayrıştırır. */
function geo_saas_parse_blocks($script_block) {
    $out = array('organization' => null, 'website' => null, 'entity' => null, 'faqpage' => null);
    if (!is_string($script_block) || $script_block === '') {
        return $out;
    }
    if (!preg_match_all('#<script[^>]*application/ld\+json[^>]*>(.*?)</script>#is', $script_block, $m)) {
        return $out;
    }
    foreach ($m[1] as $json) {
        $node = json_decode(trim($json), true);
        if (!is_array($node) || !isset($node['@type'])) {
            continue;
        }
        $type = is_array($node['@type']) ? reset($node['@type']) : $node['@type'];
        $t    = strtolower((string) $type);
        if ($t === 'organization') {
            $out['organization'] = $node;
        } elseif ($t === 'website') {
            $out['website'] = $node;
        } elseif ($t === 'faqpage') {
            $out['faqpage'] = $node;
        } elseif ($out['entity'] === null) {
            $out['entity'] = $node;
        }
    }
    return $out;
}

/** Aktif SEO eklentisi / WooCommerce'in sahiplendiği (atlanacak) tipler. */
function geo_saas_seo_owned_types() {
    $owned = array();
    $seo   = geo_saas_detect_seo_plugins();
    if ($seo) {
        $owned['organization'] = true;
        $owned['website']      = true;
        $owned['article']      = true;
        $owned['faqpage']      = true;
    }
    if (class_exists('WooCommerce')) {
        $owned['product'] = true;
    }
    return $owned;
}

function geo_saas_detect_seo_plugins() {
    $plugins = array();
    if (defined('WPSEO_VERSION') || class_exists('WPSEO_Options')) {
        $plugins[] = 'Yoast SEO';
    }
    if (defined('RANK_MATH_VERSION') || class_exists('RankMath')) {
        $plugins[] = 'Rank Math';
    }
    return $plugins;
}

/** Sayfa türü: manuel override → WP koşulları → slug/başlık sezgisi. */
function geo_saas_resolve_page_type() {
    if (is_singular()) {
        $override = get_post_meta(get_queried_object_id(), '_geo_saas_schema_type', true);
        $allowed  = array('home', 'article', 'faq', 'service', 'howto', 'contact', 'product', 'none');
        if ($override && in_array($override, $allowed, true)) {
            return $override;
        }
    }
    if (is_front_page()) {
        return 'home';
    }
    if (function_exists('is_product') && is_product()) {
        return 'product';
    }
    if (is_singular('product')) {
        return 'product';
    }
    if (is_singular('post')) {
        return 'article';
    }
    if (is_page()) {
        $obj = get_queried_object();
        $raw = ($obj && isset($obj->post_name) ? $obj->post_name : '') . ' '
             . ($obj && isset($obj->post_title) ? $obj->post_title : '');
        $hay = function_exists('mb_strtolower') ? mb_strtolower($raw, 'UTF-8') : strtolower($raw);
        if (preg_match('/(iletisim|iletişim|contact|ulasim|ulaşım)/u', $hay)) {
            return 'contact';
        }
        if (preg_match('/(sss|faq|sikca|sıkça)/u', $hay)) {
            return 'faq';
        }
        if (preg_match('/(hizmet|servis|service|cozum|çözüm)/u', $hay)) {
            return 'service';
        }
        return 'page';
    }
    return 'other';
}

/** Org'u biz basmıyorsak referans için satır-içi minimal stub. */
function geo_saas_org_stub($parsed) {
    $name = (is_array($parsed['organization']) && !empty($parsed['organization']['name']))
        ? $parsed['organization']['name']
        : get_bloginfo('name');
    return array('@type' => 'Organization', 'name' => $name, 'url' => home_url('/'));
}

/** Ayardan ContactPoint — yoksa null. */
function geo_saas_build_contactpoint($s) {
    $phone = trim($s['biz_phone'] ?? '');
    $email = trim($s['biz_email'] ?? '');
    if ($phone === '' && $email === '') {
        return null;
    }
    $cp = array('@type' => 'ContactPoint', 'contactType' => 'customer service');
    if ($phone !== '') {
        $cp['telephone'] = $phone;
    }
    if ($email !== '') {
        $cp['email'] = $email;
    }
    return $cp;
}

/** Ayardan PostalAddress — yoksa null. */
function geo_saas_build_address($s) {
    $map = array(
        'streetAddress'   => trim($s['biz_street'] ?? ''),
        'addressLocality' => trim($s['biz_city'] ?? ''),
        'addressRegion'   => trim($s['biz_region'] ?? ''),
        'postalCode'      => trim($s['biz_postal'] ?? ''),
        'addressCountry'  => trim($s['biz_country'] ?? ''),
    );
    $addr = array('@type' => 'PostalAddress');
    $has  = false;
    foreach ($map as $k => $v) {
        if ($v !== '') {
            $addr[$k] = $v;
            $has      = true;
        }
    }
    return $has ? $addr : null;
}

/** Organization (API + ayar). @id + contactPoint/address. Hiç veri yoksa null. */
function geo_saas_build_org($parsed, $ids, $s) {
    $org = is_array($parsed['organization']) ? $parsed['organization'] : null;
    if ($org === null) {
        if (!geo_saas_build_contactpoint($s) && !geo_saas_build_address($s)) {
            return null;
        }
        $org = array('name' => get_bloginfo('name'), 'url' => home_url('/'));
    }
    $org['@context'] = 'https://schema.org';
    $org['@type']    = 'Organization';
    $org['@id']      = $ids['org'];
    $cp              = geo_saas_build_contactpoint($s);
    if ($cp && empty($org['contactPoint'])) {
        $org['contactPoint'] = $cp;
    }
    $addr = geo_saas_build_address($s);
    if ($addr && empty($org['address'])) {
        $org['address'] = $addr;
    }
    return $org;
}

/** Vertical entity (LocalBusiness/Service/...) — anasayfa hub. Veri yoksa null. */
function geo_saas_build_entity($parsed, $ids, $s) {
    if (!is_array($parsed['entity'])) {
        return null;
    }
    $e             = $parsed['entity'];
    $e['@context'] = 'https://schema.org';
    $e['@id']      = $ids['business'];
    $addr          = geo_saas_build_address($s);
    if ($addr && empty($e['address'])) {
        $e['address'] = $addr;
    }
    $phone = trim($s['biz_phone'] ?? '');
    if ($phone !== '' && empty($e['telephone'])) {
        $e['telephone'] = $phone;
    }
    return $e;
}

/** WebSite (API) — @id + publisher ref. Yoksa null. */
function geo_saas_build_website($parsed, $ids, $org_ref) {
    if (!is_array($parsed['website'])) {
        return null;
    }
    $w              = $parsed['website'];
    $w['@context']  = 'https://schema.org';
    $w['@id']       = $ids['website'];
    $w['publisher'] = $org_ref;
    return $w;
}

/** FAQPage (API'nin SSS düğümü). Yoksa null. */
function geo_saas_build_faq($parsed) {
    if (!is_array($parsed['faqpage'])) {
        return null;
    }
    $faq             = $parsed['faqpage'];
    $faq['@context'] = 'https://schema.org';
    return $faq;
}

/** Article — WordPress'in kendi yazı verisinden. */
function geo_saas_build_article($org_ref) {
    $post = get_queried_object();
    if (!$post || empty($post->ID)) {
        return null;
    }
    $node = array(
        '@context'         => 'https://schema.org',
        '@type'            => 'Article',
        'headline'         => wp_strip_all_tags(get_the_title($post)),
        'mainEntityOfPage' => get_permalink($post),
        'datePublished'    => get_post_time('c', true, $post),
        'dateModified'     => get_post_modified_time('c', true, $post),
        'author'           => array('@type' => 'Person', 'name' => get_the_author_meta('display_name', $post->post_author)),
        'publisher'        => $org_ref,
    );
    $excerpt = wp_strip_all_tags(get_the_excerpt($post));
    if ($excerpt !== '') {
        $node['description'] = $excerpt;
    }
    $img = get_the_post_thumbnail_url($post, 'full');
    if ($img) {
        $node['image'] = $img;
    }
    return $node;
}

/** Service — sağlayıcı = Organization. */
function geo_saas_build_service($org_ref) {
    $post = get_queried_object();
    $has  = ($post && !empty($post->ID));
    $node = array(
        '@context' => 'https://schema.org',
        '@type'    => 'Service',
        'name'     => $has ? wp_strip_all_tags(get_the_title($post)) : get_bloginfo('name'),
        'provider' => $org_ref,
        'url'      => $has ? get_permalink($post) : home_url('/'),
    );
    if ($has) {
        $desc = wp_strip_all_tags(get_the_excerpt($post));
        if ($desc !== '') {
            $node['description'] = $desc;
        }
    }
    return $node;
}

/** BreadcrumbList — sayfanın GERÇEK hiyerarşisinden (ana sayfa → atalar → mevcut). Uydurma yok. */
function geo_saas_build_breadcrumb() {
    if (!is_singular()) {
        return null;
    }
    $post = get_queried_object();
    if (!$post || empty($post->ID)) {
        return null;
    }
    $items = array(array('name' => (get_bloginfo('name') ? get_bloginfo('name') : 'Ana sayfa'), 'url' => home_url('/')));
    foreach (array_reverse(get_post_ancestors($post->ID)) as $aid) {
        $items[] = array('name' => wp_strip_all_tags(get_the_title($aid)), 'url' => get_permalink($aid));
    }
    $items[] = array('name' => wp_strip_all_tags(get_the_title($post)), 'url' => get_permalink($post));
    if (count($items) < 2) {
        return null;
    }
    $list = array();
    $pos  = 1;
    foreach ($items as $it) {
        $list[] = array('@type' => 'ListItem', 'position' => $pos, 'name' => $it['name'], 'item' => $it['url']);
        $pos++;
    }
    return array('@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $list);
}

/** HowTo — YALNIZ override 'howto' iken; adımlar içerikteki GERÇEK ilk <ol>'dan (uydurma yok). */
function geo_saas_build_howto() {
    $post = get_queried_object();
    if (!$post || empty($post->ID)) {
        return null;
    }
    $steps = array();
    if (preg_match('/<ol[^>]*>(.*?)<\/ol>/is', (string) $post->post_content, $m)
        && preg_match_all('/<li[^>]*>(.*?)<\/li>/is', $m[1], $lis)) {
        foreach ($lis[1] as $li) {
            $text = trim(wp_strip_all_tags($li));
            if ($text !== '') {
                $steps[] = array('@type' => 'HowToStep', 'text' => $text);
            }
        }
    }
    if (count($steps) < 2) {
        return null; // gerçek adım yoksa HowTo BASMA (uydurma yasağı)
    }
    return array(
        '@context' => 'https://schema.org',
        '@type'    => 'HowTo',
        'name'     => wp_strip_all_tags(get_the_title($post)),
        'step'     => $steps,
    );
}

/** Düğüm dizisini <script type="application/ld+json"> bloklarına çevirir. */
function geo_saas_emit_nodes($nodes) {
    $html = '';
    foreach ($nodes as $node) {
        if (!is_array($node) || !$node) {
            continue;
        }
        /* ⚠️⚠️ `JSON_HEX_TAG | JSON_HEX_AMP` ŞART (2026-08-22 denetim bulgusu).
           Bu satır bayraksızdı ve SUNUCUNUN KAÇIŞINI GERİ ALIYORDU: sunucu
           `escapeJsonLdForHtml` ile `<`, `>`, `&` karakterlerini `\u003c`
           biçiminde saklıyor, `geo_saas_parse_blocks` `json_decode` ile onları
           GERİ AÇIYOR ve bu satır ham basıyordu. Yani üst katmandaki koruma tam
           burada iptal oluyordu.
           Ölçüldü (PHP, birebir fonksiyonlarla): şirket adında `</script>`
           geçen bir tenant için sayfaya şu düşüyor:
             <script type="application/ld+json">
             { "name": "Acme </script><img src=x onerror=...> ... }
           Kaynak alanların hepsi kullanıcı girdisi ya da LLM çıktısı
           (`companyName`, `description`, SSS soru/cevapları, hizmet adları).
           Etkisi MÜŞTERİNİN alan adında saklı XSS: WP admin oturumu, çerezler
           ve ödeme sayfası aynı origin'de. Hem eski hem connector v2 yolu bu
           fonksiyondan geçiyor.
           ⚠️ Kardeş dosya `includes/okami-studio.php` bunu ZATEN doğru
              yapıyordu; nöbetçi test yalnız o dosyaya bakıyordu, bu dosyaya
              bakmıyordu. `JSON_UNESCAPED_SLASHES` kalabilir: `JSON_HEX_TAG`
              `<` ve `>` karakterlerini kaçırdığı için `</script>` zaten
              kırılıyor. */
        $json = wp_json_encode($node, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        if ($json === false) {
            continue;
        }
        $html .= '<script type="application/ld+json">' . "\n" . $json . "\n" . '</script>' . "\n";
    }
    return $html;
}

/** Sayfa türüne göre düğümleri seçer. */
function geo_saas_collect_nodes($type, $parsed, $ids, $owned, $s) {
    $org     = empty($owned['organization']) ? geo_saas_build_org($parsed, $ids, $s) : null;
    $org_ref = $org ? array('@id' => $ids['org']) : geo_saas_org_stub($parsed);
    $nodes   = array();

    switch ($type) {
        case 'home':
            if ($org) {
                $nodes[] = $org;
            }
            if (empty($owned['website'])) {
                $nodes[] = geo_saas_build_website($parsed, $ids, $org_ref);
            }
            $nodes[] = geo_saas_build_entity($parsed, $ids, $s);
            if (empty($owned['faqpage'])) {
                $nodes[] = geo_saas_build_faq($parsed);
            }
            break;
        case 'article':
            if ($org) {
                $nodes[] = $org;
            }
            if (empty($owned['article'])) {
                $nodes[] = geo_saas_build_article($org_ref);
            }
            break;
        case 'faq':
            if ($org) {
                $nodes[] = $org;
            }
            if (empty($owned['faqpage'])) {
                $nodes[] = geo_saas_build_faq($parsed);
            }
            break;
        case 'service':
            if ($org) {
                $nodes[] = $org;
            }
            $nodes[] = geo_saas_build_service($org_ref);
            break;
        case 'howto':
            if ($org) {
                $nodes[] = $org;
            }
            $nodes[] = geo_saas_build_howto();
            break;
        case 'contact':
            if ($org) {
                $nodes[] = $org;
            }
            break;
        case 'product':
            if ($org) {
                $nodes[] = $org;
            }
            break;
        case 'none':
            return array();
        case 'page':
        case 'other':
        default:
            if ($org) {
                $nodes[] = $org;
            }
            break;
    }
    // BreadcrumbList — ana sayfa hariç tekil sayfalarda (gerçek hiyerarşi; uymazsa null→elenir).
    if ($type !== 'home') {
        $nodes[] = geo_saas_build_breadcrumb();
    }
    return array_filter($nodes);
}

/* ── 1) Sayfa-türüne göre JSON-LD enjeksiyonu (sunucu tarafı; AI botları görür) ── */
add_action('wp_head', function () {
    if (!geo_saas_is_active()) {
        return;
    }
    $type = geo_saas_resolve_page_type();
    if ($type === 'none') {
        return;
    }

    $parsed = geo_saas_parse_blocks(geo_saas_get_jsonld());
    $ids    = geo_saas_schema_ids();
    $owned  = geo_saas_seo_owned_types();
    $s      = geo_saas_get_settings();

    $html = geo_saas_emit_nodes(geo_saas_collect_nodes($type, $parsed, $ids, $owned, $s));
    if ($html === '') {
        return;
    }

    // Güvenilir, koddan üretilen JSON-LD. Bilerek escape edilmiyor.
    echo "\n<!-- Okami: AI gorunurluk varliklari (sayfa: " . esc_html($type) . ") -->\n";
    echo $html; // phpcs:ignore
    echo '<link rel="alternate" type="text/markdown" href="' . esc_url(home_url('/llms.txt')) . '" title="llms.txt">' . "\n";
    echo "<!-- /Okami -->\n";
}, 99);

/* ── 1b) SEO meta etiketleri (Faz 2) — YALNIZ ana sayfa, opt-in ──────────────
 * Üretilen meta site-düzeyinde TEK olduğu için iç sayfalara basmak yinelenen
 * başlık/açıklama (kötü SEO) yaratır → yalnız is_front_page(). SEO eklentin
 * (Yoast/RankMath) varsa apply_meta'yı KAPALI bırak (yinelenme olmasın). */
add_filter('pre_get_document_title', function ($title) {
    if (!geo_saas_is_active() || !is_front_page()) {
        return $title;
    }
    $s = geo_saas_get_settings();
    if ($s['apply_meta'] !== '1') {
        return $title;
    }
    $meta = geo_saas_get_meta();
    return ($meta && !empty($meta['title'])) ? $meta['title'] : $title;
}, 99);

add_action('wp_head', function () {
    if (!geo_saas_is_active() || !is_front_page()) {
        return;
    }
    $s = geo_saas_get_settings();
    if ($s['apply_meta'] !== '1') {
        return;
    }
    $meta = geo_saas_get_meta();
    if (!$meta) {
        return;
    }
    echo "\n<!-- Okami: SEO meta (ana sayfa) -->\n";
    if (!empty($meta['description'])) {
        echo '<meta name="description" content="' . esc_attr($meta['description']) . '">' . "\n";
    }
    $og = (isset($meta['og']) && is_array($meta['og'])) ? $meta['og'] : array();
    if (!empty($og['title'])) {
        echo '<meta property="og:title" content="' . esc_attr($og['title']) . '">' . "\n";
    }
    if (!empty($og['description'])) {
        echo '<meta property="og:description" content="' . esc_attr($og['description']) . '">' . "\n";
    }
    if (!empty($og['image'])) {
        echo '<meta property="og:image" content="' . esc_url($og['image']) . '">' . "\n";
    }
    echo "<!-- /Okami SEO meta -->\n";
}, 1);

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

    // `init` runs before `template_redirect`; report this important crawler
    // request here before the llms.txt response exits the WordPress lifecycle.
    $llms_user_agent = isset($_SERVER['HTTP_USER_AGENT'])
        ? sanitize_text_field(wp_unslash($_SERVER['HTTP_USER_AGENT']))
        : '';
    if (function_exists('geo_saas_is_ai_crawler_ua')
        && function_exists('geo_saas_report_crawl')
        && geo_saas_is_ai_crawler_ua($llms_user_agent)) {
        geo_saas_report_crawl($llms_user_agent, $path);
    }

    $connector_manifest = geo_saas_connector_manifest();
    $md = geo_saas_get_llmstxt();
    if ($md === null || $md === '') {
        // A validated v2 tombstone is an intentional removal (404). With no
        // trusted manifest, absence means the upstream could not be reached.
        status_header(is_array($connector_manifest) ? 404 : 502);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'llms.txt not available';
        exit;
    }

    status_header(200);
    header('Content-Type: text/markdown; charset=utf-8');
    echo $md; // phpcs:ignore — ham markdown gövdesi
    exit;
}, 1);

/* ── 4) AI-kaynaklı ziyaret atfı (ChatGPT/Perplexity/Gemini… → ziyaret) ───── */
/**
 * Gelen Referer host'unu tanınan bir AI motoruna eşler. Yalnız API'yi gereksiz
 * çağırmamak için ön-kapı; motoru SUNUCU yetkili olarak belirler.
 * (services/attribution/aiReferrers.js listesiyle senkron tutun.)
 *
 * @param string $referrer Ham Referer başlığı
 * @return string|null Eşleşen host (gönderilecek), AI değilse null
 */
function geo_saas_ai_referrer_host($referrer) {
    if (!is_string($referrer) || $referrer === '') {
        return null;
    }
    $host = wp_parse_url($referrer, PHP_URL_HOST);
    if (!$host) {
        return null;
    }
    $host = strtolower($host);
    $rules = array(
        'chatgpt.com', 'chat.openai.com',
        'perplexity.ai',
        'gemini.google.com',
        'claude.ai',
        'copilot.microsoft.com',
        'chat.deepseek.com',
        'chat.mistral.ai',
        'grok.com',
        'meta.ai',
        'you.com',
        'poe.com',
    );
    foreach ($rules as $rule) {
        $suffix = '.' . $rule;
        if ($host === $rule || substr($host, -strlen($suffix)) === $suffix) {
            return $host;
        }
    }
    return null;
}

/** AI-kaynaklı ziyareti edge API'ye NON-BLOCKING raporlar (siteyi yavaşlatmaz). */
function geo_saas_report_visit($referrer_host, $path) {
    $s   = geo_saas_get_settings();
    $url = geo_saas_api_url('/api/v1/edge/visit/' . rawurlencode($s['tenant_id']));
    if (is_wp_error($url)) {
        return;
    }
    wp_remote_post($url, array(
        'blocking' => false, // fire-and-forget: yanıtı bekleme, sayfayı bloklama
        'timeout'  => 0.5,
        'redirection'        => 0,
        'reject_unsafe_urls' => true,
        'headers'  => array(
            'x-edge-key'   => $s['api_key'],
            'Content-Type' => 'application/json',
        ),
        // GİZLİLİK: yalnız yönlendiren host (tam referrer/sorgu metni değil) + path.
        'body' => wp_json_encode(array(
            'referrer' => $referrer_host,
            'path'     => $path,
        )),
    ));
}

add_action('template_redirect', function () {
    if (!geo_saas_is_active()) {
        return;
    }
    // Yalnız gerçek ön-yüz GET sayfa görüntülemeleri: admin/ajax/cron/REST/feed/robots hariç.
    if (is_admin() || wp_doing_ajax() || (defined('DOING_CRON') && DOING_CRON) || is_feed() || is_robots()) {
        return;
    }
    if (function_exists('wp_is_json_request') && wp_is_json_request()) {
        return;
    }
    $method = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string) $_SERVER['REQUEST_METHOD']) : 'GET';
    if ($method !== 'GET') {
        return;
    }
    $referrer = isset($_SERVER['HTTP_REFERER']) ? esc_url_raw(wp_unslash($_SERVER['HTTP_REFERER'])) : '';
    $host = geo_saas_ai_referrer_host($referrer);
    if (!$host) {
        return; // AI motoru değil → hiçbir şey raporlama
    }
    $path = isset($_SERVER['REQUEST_URI'])
        ? (string) wp_parse_url(esc_url_raw(wp_unslash($_SERVER['REQUEST_URI'])), PHP_URL_PATH)
        : '/';
    // A2 — AI-atıf çerezi (first-touch): sonraki dönüşümü (form/arama/satın alma) bu
    // motora bağlamak için. GİZLİLİK: yalnız motor host'u; kişisel veri yok. httponly:
    // yalnız sunucu (admin-ajax/WooCommerce) okur, JS'e açılmaz.
    if (!isset($_COOKIE['geo_ai_ref']) && !headers_sent()) {
        @setcookie('geo_ai_ref', $host, array(
            'expires'  => time() + 30 * DAY_IN_SECONDS,
            'path'     => '/',
            'secure'   => is_ssl(),
            'httponly' => true,
            'samesite' => 'Lax',
        ));
        $_COOKIE['geo_ai_ref'] = $host; // aynı istekte enqueue/thankyou da görebilsin
    }
    geo_saas_report_visit($host, $path !== '' ? $path : '/');
}, 20);

/* ── 4b) AI tarayıcı izleme (GPTBot/ClaudeBot/PerplexityBot… → tarama ölçümü) ── */
/**
 * User-Agent bilinen bir AI tarayıcısına benziyor mu? Yalnız API'yi gereksiz
 * çağırmamak için ön-kapı; botu SUNUCU yetkili olarak belirler.
 * (services/attribution/aiCrawlers.js listesiyle senkron tutun.)
 * DÜRÜSTLÜK: User-Agent taklit edilebilir — bu bir "beyan", kesin ölçüm değil.
 * Genel Googlebot/Applebot AI tarayıcısı SAYILMAZ (yanlış pozitif olmasın).
 *
 * @param string $ua Ham User-Agent başlığı
 * @return bool
 */
function geo_saas_is_ai_crawler_ua($ua) {
    if (!is_string($ua) || $ua === '') {
        return false;
    }
    $ua     = strtolower($ua);
    $tokens = array(
        'gptbot', 'oai-searchbot', 'chatgpt-user',                 // OpenAI
        'claudebot', 'claude-user', 'claude-web', 'anthropic-ai',  // Anthropic
        'perplexitybot', 'perplexity-user',                        // Perplexity
        'google-extended', 'applebot-extended',                    // robots token'ları (UA'da görünürse)
        'meta-externalagent', 'facebookbot',                       // Meta
        'bytespider', 'ccbot', 'amazonbot', 'youbot',
        'cohere-ai', 'cohere-training-data-crawler', 'diffbot',
    );
    foreach ($tokens as $token) {
        if (strpos($ua, $token) !== false) {
            return true;
        }
    }
    return false;
}

/** AI tarayıcı çekimini edge API'ye NON-BLOCKING raporlar (yanıtı yavaşlatmaz). */
function geo_saas_report_crawl($user_agent, $path) {
    $s   = geo_saas_get_settings();
    $url = geo_saas_api_url('/api/v1/edge/crawl/' . rawurlencode($s['tenant_id']));
    if (is_wp_error($url)) {
        return;
    }
    wp_remote_post($url, array(
        'blocking' => false, // fire-and-forget: yanıtı bekleme, isteği bloklama
        'timeout'  => 0.5,
        'redirection'        => 0,
        'reject_unsafe_urls' => true,
        'headers'  => array(
            'x-edge-key'   => $s['api_key'],
            'Content-Type' => 'application/json',
        ),
        // GİZLİLİK: yalnız User-Agent (bot beyanı) + çekilen path; IP/çerez/diğer başlıklar gönderilmez.
        'body' => wp_json_encode(array(
            'userAgent' => substr((string) $user_agent, 0, 300),
            'path'      => $path,
        )),
    ));
}

// Diğer tüm ön-yüz GET çekimlerini görür. /llms.txt, `init` içinde yanıt
// sonlandırılmadan hemen önce ayrıca raporlanır. robots.txt/feed bilinçli hariç
// tutulmaz; bunlar da bir AI botunun siteyi taradığına dair yararlı sinyallerdir.
add_action('template_redirect', function () {
    if (!geo_saas_is_active()) {
        return;
    }
    if (is_admin() || wp_doing_ajax() || (defined('DOING_CRON') && DOING_CRON)) {
        return;
    }
    if (function_exists('wp_is_json_request') && wp_is_json_request()) {
        return;
    }
    $method = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string) $_SERVER['REQUEST_METHOD']) : 'GET';
    if ($method !== 'GET') {
        return;
    }
    $ua = isset($_SERVER['HTTP_USER_AGENT']) ? sanitize_text_field(wp_unslash($_SERVER['HTTP_USER_AGENT'])) : '';
    if (!geo_saas_is_ai_crawler_ua($ua)) {
        return; // normal ziyaretçi/tarayıcı → hiçbir şey raporlama
    }
    $path = isset($_SERVER['REQUEST_URI'])
        ? (string) wp_parse_url(esc_url_raw(wp_unslash($_SERVER['REQUEST_URI'])), PHP_URL_PATH)
        : '/';
    geo_saas_report_crawl($ua, $path !== '' ? $path : '/');
}, 0);

/* ── 4c) AI dönüşüm izleme (A2: "GEO gelir getiriyor mu?" ölçümü) ─────────── */
/**
 * AI-atıflı bir dönüşümü edge API'ye NON-BLOCKING raporlar. Motoru SUNUCU
 * (geo_ai_ref çerezindeki host'tan) belirler. GİZLİLİK: motor + tür + (varsa)
 * değer + path; IP/kişisel veri gönderilmez. Edge anahtarı yalnız sunucuda kalır.
 */
function geo_saas_report_conversion($engine_host, $type, $value, $currency, $path) {
    $s   = geo_saas_get_settings();
    $url = geo_saas_api_url('/api/v1/edge/conversion/' . rawurlencode($s['tenant_id']));
    if (is_wp_error($url)) {
        return;
    }
    $body = array('referrer' => $engine_host, 'type' => $type, 'path' => $path);
    if ($value !== null && $value !== '') {
        $body['value'] = $value;
    }
    if ($currency) {
        $body['currency'] = $currency;
    }
    wp_remote_post($url, array(
        'blocking' => false,
        'timeout'  => 0.5,
        'redirection'        => 0,
        'reject_unsafe_urls' => true,
        'headers'  => array(
            'x-edge-key'   => $s['api_key'],
            'Content-Type' => 'application/json',
        ),
        'body' => wp_json_encode($body),
    ));
}

// WooCommerce satın alma: teşekkür sayfasında, AI-atıf çerezi varsa siparişi raporla.
add_action('woocommerce_thankyou', function ($order_id) {
    if (!geo_saas_is_active() || empty($_COOKIE['geo_ai_ref']) || !$order_id || !function_exists('wc_get_order')) {
        return;
    }
    $order = wc_get_order($order_id);
    if (!$order || $order->get_meta('_geo_saas_conv_sent')) {
        return; // tek seferlik: aynı sipariş tekrar raporlanmaz
    }
    geo_saas_report_conversion(
        sanitize_text_field(wp_unslash($_COOKIE['geo_ai_ref'])),
        'purchase',
        $order->get_total(),
        $order->get_currency(),
        '/checkout/order-received'
    );
    $order->update_meta_data('_geo_saas_conv_sent', '1');
    $order->save();
}, 20, 1);

// admin-ajax proxy: JS dönüşüm olayları (form/arama/e-posta) buraya gelir; çerezi
// SUNUCU okur ve beacon'ı sunucu-taraflı atar → edge anahtarı istemciye SIZMAZ.
function geo_saas_ajax_conversion() {
    check_ajax_referer('geo_saas_conv', 'nonce');
    if (!geo_saas_is_active() || empty($_COOKIE['geo_ai_ref'])) {
        wp_send_json_success(array('recorded' => false));
    }
    $type    = isset($_POST['type']) ? sanitize_key(wp_unslash($_POST['type'])) : 'custom';
    $allowed = array('form', 'call', 'email', 'signup', 'custom');
    if (!in_array($type, $allowed, true)) {
        $type = 'custom';
    }
    $path = isset($_POST['path'])
        ? (string) wp_parse_url(esc_url_raw(wp_unslash($_POST['path'])), PHP_URL_PATH)
        : '/';
    geo_saas_report_conversion(
        sanitize_text_field(wp_unslash($_COOKIE['geo_ai_ref'])),
        $type,
        null,
        null,
        $path !== '' ? $path : '/'
    );
    wp_send_json_success(array('recorded' => true));
}
add_action('wp_ajax_nopriv_geo_saas_conv', 'geo_saas_ajax_conversion');
add_action('wp_ajax_geo_saas_conv', 'geo_saas_ajax_conversion');

/** Dönüşüm dinleyici JS — yaygın form eklentileri + tel/mailto + opt-in form. */
function geo_saas_conversion_js() {
    return <<<'JS'
(function(){
  var c = window.GEO_SAAS_CONV || {}; if(!c.ajax) return;
  var sent = {};
  function send(type){
    if(type !== 'form' && sent[type]) return; // tel/mailto tek; form tekrarlı olabilir
    sent[type] = true;
    try {
      var fd = new FormData();
      fd.append('action','geo_saas_conv'); fd.append('nonce', c.nonce);
      fd.append('type', type); fd.append('path', location.pathname);
      if (navigator.sendBeacon) { navigator.sendBeacon(c.ajax, fd); }
      else { fetch(c.ajax, { method:'POST', body:fd, keepalive:true, credentials:'same-origin' }); }
    } catch(e){}
  }
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if(!a) return; var href = a.getAttribute('href') || '';
    if(href.indexOf('tel:') === 0) send('call');
    else if(href.indexOf('mailto:') === 0) send('email');
  }, true);
  document.addEventListener('wpcf7mailsent', function(){ send('form'); }, false);      // Contact Form 7
  document.addEventListener('gform_confirmation_loaded', function(){ send('form'); }, false); // Gravity Forms
  if(window.jQuery){ jQuery(document).on('wpformsAjaxSubmitSuccess', function(){ send('form'); }); } // WPForms
  document.addEventListener('submit', function(e){                                      // opt-in jenerik form
    var f = e.target;
    if(f && f.getAttribute && f.getAttribute('data-geo-conversion')) send(f.getAttribute('data-geo-conversion') || 'form');
  }, true);
})();
JS;
}

// Dönüşüm dinleyicisini YALNIZ AI-atıflı ziyaretçilere (çerez varsa) yükle → AI
// olmayan ziyaretçiye sıfır yük. Sadece ön-yüz.
add_action('wp_enqueue_scripts', function () {
    if (is_admin() || !geo_saas_is_active() || empty($_COOKIE['geo_ai_ref'])) {
        return;
    }
    wp_register_script('geo-saas-conv', false, array(), '1.10.0', true);
    wp_enqueue_script('geo-saas-conv');
    $data = array('ajax' => admin_url('admin-ajax.php'), 'nonce' => wp_create_nonce('geo_saas_conv'));
    wp_add_inline_script('geo-saas-conv', 'window.GEO_SAAS_CONV=' . wp_json_encode($data) . ';' . geo_saas_conversion_js());
});

/* ── 5) Admin ayar sayfası (Ayarlar > Okami) ──────────────────────────── */
add_action('admin_menu', function () {
    add_options_page('Okami', 'Okami', 'manage_options', 'geo-saas-injector', 'geo_saas_settings_page');
});

function geo_saas_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }

    if (isset($_POST['geo_saas_publish_approved_draft'])) {
        if (!isset($_POST['geo_saas_approved_draft_nonce'])
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['geo_saas_approved_draft_nonce'])), 'geo_saas_publish_approved_draft_action')) {
            echo '<div class="notice notice-error"><p>Güvenlik doğrulaması başarısız. Lütfen sayfayı yenileyip tekrar deneyin.</p></div>';
        } else {
            $draft_id = sanitize_text_field(wp_unslash($_POST['geo_saas_content_draft_id'] ?? ''));
            $result   = geo_saas_publish_approved_content_draft($draft_id);
            if (is_wp_error($result)) {
                echo '<div class="notice notice-error"><p>' . esc_html($result->get_error_message()) . '</p></div>';
            } else {
                $edit_url = get_edit_post_link($result, '');
                echo '<div class="notice notice-success"><p>Onaylı grounded içerik taslağı yayınlandı. <a href="' . esc_url($edit_url) . '">WordPress editöründe aç</a></p></div>';
                $callback_warning = get_transient('geo_saas_publish_callback_warning');
                if ($callback_warning) {
                    delete_transient('geo_saas_publish_callback_warning');
                    echo '<div class="notice notice-warning"><p>Sayfa yayınlandı ancak Okami yayın durumunu güncelleyemedi: ' . esc_html($callback_warning) . '</p></div>';
                }
            }
        }
    }

    if (isset($_POST['geo_saas_create_content_block'])) {
        if (!isset($_POST['geo_saas_content_block_nonce'])
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['geo_saas_content_block_nonce'])), 'geo_saas_create_content_block_action')) {
            echo '<div class="notice notice-error"><p>Güvenlik doğrulaması başarısız. Lütfen sayfayı yenileyip tekrar deneyin.</p></div>';
        } else {
            $block_key = sanitize_key(wp_unslash($_POST['geo_saas_content_block'] ?? ''));
            /* ⚠️ YAYIN SEÇENEĞİ YOK (2026-08-28). Bu blok işletmenin
               dolduracağı bir iskelet; doldurulmadan yayınlanırsa sayfada boş
               paragraflar ve yalnız başlıklar kalır. Yayın kararı editörde,
               içerik gerçekten yazıldıktan sonra veriliyor. */
            $result = geo_saas_create_content_block_post($block_key);
            if (is_wp_error($result)) {
                echo '<div class="notice notice-error"><p>' . esc_html($result->get_error_message()) . '</p></div>';
            } else {
                $edit_url = get_edit_post_link($result, '');
                echo '<div class="notice notice-success"><p>'
                    . esc_html('İçerik bloğu TASLAK olarak oluşturuldu (yayınlanmadı).')
                    . ' <a href="' . esc_url($edit_url) . '">WordPress editöründe aç</a></p></div>';
            }
        }
    }

    if (isset($_POST['geo_saas_save']) && check_admin_referer('geo_saas_save_action', 'geo_saas_nonce')) {
        $old_settings = geo_saas_get_settings();
        $new_settings = array(
            'api_base'    => esc_url_raw(trim(wp_unslash($_POST['api_base'] ?? ''))),
            'tenant_id'   => sanitize_text_field(wp_unslash($_POST['tenant_id'] ?? '')),
            'api_key'     => sanitize_text_field(wp_unslash($_POST['api_key'] ?? '')),
            'enabled'     => isset($_POST['enabled']) ? '1' : '0',
            'biz_phone'   => sanitize_text_field(wp_unslash($_POST['biz_phone'] ?? '')),
            'biz_email'   => sanitize_email(wp_unslash($_POST['biz_email'] ?? '')),
            'biz_street'  => sanitize_text_field(wp_unslash($_POST['biz_street'] ?? '')),
            'biz_city'    => sanitize_text_field(wp_unslash($_POST['biz_city'] ?? '')),
            'biz_region'  => sanitize_text_field(wp_unslash($_POST['biz_region'] ?? '')),
            'biz_postal'  => sanitize_text_field(wp_unslash($_POST['biz_postal'] ?? '')),
            'biz_country' => sanitize_text_field(wp_unslash($_POST['biz_country'] ?? '')),
            'cloudflare_purge'     => isset($_POST['cloudflare_purge']) ? '1' : '0',
            'cloudflare_zone_id'   => sanitize_text_field(wp_unslash($_POST['cloudflare_zone_id'] ?? '')),
            'cloudflare_api_token' => sanitize_text_field(wp_unslash($_POST['cloudflare_api_token'] ?? '')),
            'apply_meta'           => isset($_POST['apply_meta']) ? '1' : '0',
            /* ⚠️⚠️ BU SATIR OLMADAN GÖVDE YAZICISI ÜRETİMDE ÖLÜ KODDU. Alanın
               varsayılanı vardı (`'0'`), okuyanı vardı (`govde-yazici.php`),
               ama YAZANI YOKTU: bu dizi her kaydetmede SIFIRDAN kuruluyor ve
               `update_option` tüm diziyi değiştiriyor, yani müşteri değeri elle
               `1` yapsa bile ayar ekranındaki ilk "Kaydet" onu geri siliyordu.
               Depoda dokuz kez yakalanan sınıfın bir varyantı: kod pakette var,
               ama onu AÇAN yol yok. */
            'apply_body'           => isset($_POST['apply_body']) ? '1' : '0',
        );
        update_option(GEO_SAAS_OPTION, $new_settings);

        /* STUDIO BAĞLANTI ANAHTARI AYRI SEÇENEKTE TUTULUYOR.
           Ana ayar dizisine (`geo_saas_settings`) DEĞİL: o dizi destek ve hata
           ayıklama çıktılarında bütün olarak dökülüyor, bir HMAC sırrının orada
           dolaşması istenmez. `autoload=false` çünkü her istekte gerekmiyor,
           yalnız REST teslim ucunda okunuyor.
           BOŞ GÖNDERİM SİLMEZ: alan maskeli olduğundan kullanıcı başka bir ayarı
           değiştirip kaydettiğinde bu alan boş gider. Boşu "sil" saymak, ilgisiz
           bir kaydın Studio bağlantısını sessizce koparması demekti. Silme ayrı
           ve açık bir onay kutusuyla yapılıyor.
           BİÇİM AÇIKÇA DENETLENİYOR: `sanitize_text_field` bir sırrı sessizce
           budayabilir, sonuçta imza hiç tutmaz ve kullanıcı nedenini anlayamaz.
           Panel `base64url` üretiyor (43 karakter, [A-Za-z0-9_-]); uymayan değer
           sessizce kaydedilmek yerine REDDEDİLİYOR. */
        if (!empty($_POST['okami_studio_secret_clear'])) {
            delete_option(OKAMI_SECRET_OPTION);
            echo '<div class="notice notice-warning"><p><b>Studio bağlantı anahtarı silindi.</b> Studio teslimleri artık 403 ile reddedilecek.</p></div>';
        } else {
            $okami_secret_in = trim((string) wp_unslash($_POST['okami_studio_secret'] ?? ''));
            if ($okami_secret_in !== '') {
                if (!preg_match('/^[A-Za-z0-9+\/_=-]{32,128}$/', $okami_secret_in)) {
                    echo '<div class="notice notice-error"><p><b>Studio bağlantı anahtarı KAYDEDİLMEDİ.</b> Biçim tanınmadı: en az 32 karakter olmalı ve yalnız harf, rakam, <code>-</code>, <code>_</code> içermeli. Panelden kopyalarken başta veya sonda boşluk kalmadığından emin olun.</p></div>';
                } else {
                    update_option(OKAMI_SECRET_OPTION, $okami_secret_in, false);
                    echo '<div class="notice notice-success"><p><b>Studio bağlantı anahtarı kaydedildi.</b> Panelden <i>Bağlantıyı doğrula</i> ile sınayabilirsiniz.</p></div>';
                }
            }
        }
        if (geo_saas_connector_credentials_changed($old_settings, $new_settings)) {
            // A manifest/receipt is bound to one tenant + key + API origin. Never
            // carry credential-bound LKG data or queued receipts across rotation.
            geo_saas_connector_clear_cache();
        }
        // A settings save should revalidate promptly while preserving the LKG
        // when credentials themselves did not change.
        delete_transient('geo_saas_connector_manifest_checked');
        delete_transient('geo_saas_jsonld');
        delete_transient('geo_saas_llmstxt');
        delete_transient('geo_saas_coaching');
        delete_transient('geo_saas_content_drafts');
        $purge = geo_saas_purge_page_cache();
        if (!empty($purge['failed'])) {
            echo '<div class="notice notice-warning"><p><strong>Ayarlar kaydedildi ancak cache temizlenemedi; kaynak kod eski olabilir.</strong> ' . esc_html(implode(' | ', $purge['failed'])) . '</p></div>';
        } elseif (!empty($purge['succeeded'])) {
            echo '<div class="notice notice-success"><p>Ayarlar kaydedildi; cache temizlendi: ' . esc_html(implode(', ', $purge['succeeded'])) . '.</p></div>';
        } else {
            echo '<div class="notice notice-success"><p>Ayarlar kaydedildi; temizlenecek desteklenen cache sistemi tespit edilmedi.</p></div>';
        }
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
        <h1>Okami Injector</h1>
        <p>Okami hesabınızda üretilen AI görünürlük varlıklarını sitenize otomatik enjekte eder.</p>
        <form method="post">
            <?php wp_nonce_field('geo_saas_save_action', 'geo_saas_nonce'); ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row">Etkin</th>
                    <td><label><input type="checkbox" name="enabled" value="1" <?php checked($s['enabled'], '1'); ?>> Enjeksiyonu aç</label></td>
                </tr>
                <tr>
                    <th scope="row">SEO meta etiketleri</th>
                    <td>
                        <label><input type="checkbox" name="apply_meta" value="1" <?php checked($s['apply_meta'], '1'); ?>> Ana sayfada optimize başlık + meta açıklama + Open Graph uygula</label>
                        <p class="description">Yalnız <b>ana sayfada</b> uygulanır (üretilen meta site geneli içindir). <b>Yoast/Rank Math gibi bir SEO eklentin varsa KAPALI bırak</b> — yinelenen etiket oluşmasın.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Sayfa içi düzeltmeler</th>
                    <td>
                        <label><input type="checkbox" name="apply_body" value="1" <?php checked($s['apply_body'], '1'); ?>> Okami'nin ölçtüğü sayfa içi düzeltmeleri uygula</label>
                        <p class="description">
                            Bu seçenek açıkken eklenti, sayfanın <b>gövdesindeki</b> işaretlemeye de dokunabilir
                            (görsel en/boy bilgisi, geç yükleme, eksik alt metin, iç bağlantı gibi).
                            Yalnız Okami'de <b>onaylanmış</b> düzeltmeler uygulanır ve her biri panelden
                            <b>tek tek geri alınabilir</b>.
                            <br><b>Varsayılan kapalıdır.</b> Açtığında eklenti sayfanın tamamını üretim sırasında
                            işlemek zorunda kalır; bu küçük bir maliyettir ve sitenin sayfa üretimi zaten sınırdaysa
                            kapalı bırakmak daha doğrudur.
                        </p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="api_base">API Adresi</label></th>
                    <td><input type="url" name="api_base" id="api_base" class="regular-text" value="<?php echo esc_attr($s['api_base']); ?>" placeholder="https://www.okamihub.com"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="tenant_id">Tenant ID</label></th>
                    <td><input type="text" name="tenant_id" id="tenant_id" class="regular-text" value="<?php echo esc_attr($s['tenant_id']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="api_key">Edge Anahtarı</label></th>
                    <td>
                        <input type="password" name="api_key" id="api_key" class="regular-text" value="<?php echo esc_attr($s['api_key']); ?>">
                        <p class="description">Okami panelinden bu tenant için oluşturduğunuz <code>edge</code> anahtarı (<code>x-edge-key</code> olarak gönderilir).</p>
                    </td>
                </tr>
                <tr>
                    <?php
                    /* STUDIO BAĞLANTI ANAHTARI (08-17'de eklendi).
                       `includes/okami-studio.php` paylaşılan sırrı `okami_connector_secret`
                       seçeneğinden OKUYORDU ama o seçeneği YAZAN hiçbir yer, ayar
                       ekranında da karşılığı yoktu. Sonuç: `okami_shared_secret()` her
                       zaman boş dönüyor, `okami_verify_signature` 403
                       `okami_not_configured` veriyordu; Studio'nun bu siteye içerik
                       basma yolu HİÇ yapılandırılamıyordu. Kod kendi açıklamasında
                       "panelden kopyalanıp ayarlara yapıştırılıyor" diyordu, oysa
                       yapıştırılacak alan yoktu.
                       Değer EKRANA BASILMIYOR: bu bir HMAC sırrı, sayfa kaynağına
                       (ekran paylaşımı, tarayıcı uzantısı, kaynağı görüntüle) düşmemeli.
                       Edge anahtarının aksine yalnız "kayıtlı mı" bilgisi gösterilir. */
                    $okami_secret_var = strlen(okami_shared_secret()) >= 32;
                    ?>
                    <th scope="row"><label for="okami_studio_secret">Studio Bağlantı Anahtarı</label></th>
                    <td>
                        <input type="password" name="okami_studio_secret" id="okami_studio_secret" class="regular-text" value="" autocomplete="new-password"
                               placeholder="<?php echo $okami_secret_var ? esc_attr('Kayıtlı - değiştirmek için yeni anahtarı yapıştırın') : esc_attr('Okami panelinden kopyalayın'); ?>">
                        <?php if ($okami_secret_var) : ?>
                            <p><label><input type="checkbox" name="okami_studio_secret_clear" value="1"> Kayıtlı anahtarı sil (Studio teslimlerini kapat)</label></p>
                        <?php endif; ?>
                        <p class="description">
                            Okami panelinde <b>Studio &rarr; Bağlantılar</b> altında bu site için oluşturulan anahtar.
                            Studio'nun bu siteye içerik basabilmesi <b>yalnız buna</b> bağlı.
                            <?php if ($okami_secret_var) : ?>
                                <br><b style="color:#1a7f37;">Şu an kayıtlı.</b> Güvenlik gereği değeri burada gösterilmiyor; boş bırakıp kaydetmek anahtarı SİLMEZ.
                            <?php else : ?>
                                <br><b style="color:#b32d2e;">Şu an boş - Studio teslimleri <code>403</code> ile reddedilir.</b>
                            <?php endif; ?>
                        </p>
                    </td>
                </tr>
                <tr>
                    <th scope="row" colspan="2"><h2 style="margin:10px 0 0;">İşletme Bilgileri</h2><p class="description" style="font-weight:400;">Opsiyonel — ContactPoint / LocalBusiness için kullanılır. API Organization verisinde aynı alanlar varsa API verisi önceliklidir.</p></th>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_phone">Telefon</label></th>
                    <td><input type="text" name="biz_phone" id="biz_phone" class="regular-text" value="<?php echo esc_attr($s['biz_phone']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_email">E-posta</label></th>
                    <td><input type="email" name="biz_email" id="biz_email" class="regular-text" value="<?php echo esc_attr($s['biz_email']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_street">Sokak / adres</label></th>
                    <td><input type="text" name="biz_street" id="biz_street" class="regular-text" value="<?php echo esc_attr($s['biz_street']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_city">Şehir</label></th>
                    <td><input type="text" name="biz_city" id="biz_city" class="regular-text" value="<?php echo esc_attr($s['biz_city']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_region">İl / bölge</label></th>
                    <td><input type="text" name="biz_region" id="biz_region" class="regular-text" value="<?php echo esc_attr($s['biz_region']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_postal">Posta kodu</label></th>
                    <td><input type="text" name="biz_postal" id="biz_postal" class="regular-text" value="<?php echo esc_attr($s['biz_postal']); ?>"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="biz_country">Ülke</label></th>
                    <td><input type="text" name="biz_country" id="biz_country" class="regular-text" value="<?php echo esc_attr($s['biz_country']); ?>" placeholder="TR"></td>
                </tr>
                <tr>
                    <th scope="row" colspan="2"><h2 style="margin:10px 0 0;">Cloudflare Cache Purge</h2><p class="description" style="font-weight:400;">Opsiyonel. Ayarlar kaydedildiğinde Cloudflare cache temizleme API'sini çağırır. Token yalnız ilgili zone için <code>Cache Purge</code> yetkisine sahip olmalıdır.</p></th>
                </tr>
                <tr>
                    <th scope="row">Cloudflare purge</th>
                    <td><label><input type="checkbox" name="cloudflare_purge" value="1" <?php checked($s['cloudflare_purge'], '1'); ?>> Ayar kaydında Cloudflare cache'ini temizle</label></td>
                </tr>
                <tr>
                    <th scope="row"><label for="cloudflare_zone_id">Cloudflare Zone ID</label></th>
                    <td><input type="text" name="cloudflare_zone_id" id="cloudflare_zone_id" class="regular-text" value="<?php echo esc_attr($s['cloudflare_zone_id']); ?>" autocomplete="off"></td>
                </tr>
                <tr>
                    <th scope="row"><label for="cloudflare_api_token">Cloudflare API Token</label></th>
                    <td><input type="password" name="cloudflare_api_token" id="cloudflare_api_token" class="regular-text" value="<?php echo esc_attr($s['cloudflare_api_token']); ?>" autocomplete="new-password"></td>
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
        <p><strong>llms.txt:</strong> kaydettikten sonra <a href="<?php echo esc_url(home_url('/llms.txt')); ?>" target="_blank" rel="noopener"><code><?php echo esc_html(home_url('/llms.txt')); ?></code></a> adresinden sunulur. <a href="<?php echo esc_url(home_url('/llms.txt')); ?>" target="_blank" rel="noopener" class="button button-secondary" style="margin-left:6px;">llms.txt'i aç ↗</a></p>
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

function geo_saas_find_reason($reasons, $code) {
    foreach ((array) $reasons as $reason) {
        if (is_array($reason) && isset($reason['code']) && $reason['code'] === $code) {
            return $reason;
        }
    }
    return null;
}

function geo_saas_effort_label($effort) {
    if ($effort === 'high') {
        return 'Yüksek efor';
    }
    if ($effort === 'medium') {
        return 'Orta efor';
    }
    return 'Düşük efor';
}

function geo_saas_clean_content_text($value, $max = 220) {
    $text = wp_strip_all_tags((string) $value);
    $text = preg_replace('/\s+/u', ' ', $text);
    if (!is_string($text)) {
        $text = '';
    }
    $text = trim($text);
    if (function_exists('mb_substr')) {
        return mb_substr($text, 0, $max, 'UTF-8');
    }
    return substr($text, 0, $max);
}

function geo_saas_unique_list($items, $max = 6) {
    $out = array();
    foreach ((array) $items as $item) {
        $clean = geo_saas_clean_content_text($item, 180);
        $key   = function_exists('mb_strtolower') ? mb_strtolower($clean, 'UTF-8') : strtolower($clean);
        if ($clean !== '' && !isset($out[$key])) {
            $out[$key] = $clean;
        }
        if (count($out) >= $max) {
            break;
        }
    }
    return array_values($out);
}

function geo_saas_coaching_queries($coaching, $max = 6) {
    $queries = array();
    foreach ((array) ($coaching['failingQueries'] ?? array()) as $item) {
        if (is_array($item) && !empty($item['query'])) {
            $queries[] = $item['query'];
        }
    }
    foreach ((array) ($coaching['actions'] ?? array()) as $action) {
        foreach ((array) ($action['targetQueries'] ?? array()) as $query) {
            $queries[] = $query;
        }
    }
    return geo_saas_unique_list($queries, $max);
}

function geo_saas_coaching_sections($coaching, $max = 6) {
    $sections = array();
    foreach ((array) ($coaching['actions'] ?? array()) as $action) {
        foreach ((array) ($action['suggestedSections'] ?? array()) as $section) {
            $sections[] = $section;
        }
    }
    return geo_saas_unique_list($sections, $max);
}

function geo_saas_payload_tenant_name($payload) {
    $name = $payload['tenant']['name'] ?? '';
    return geo_saas_clean_content_text($name ?: get_bloginfo('name'), 120);
}

function geo_saas_payload_business_type($payload) {
    return geo_saas_clean_content_text($payload['tenant']['businessType'] ?? 'yerel hizmet', 120);
}

function geo_saas_block_heading($text) {
    return "<!-- wp:heading -->\n<h2>" . esc_html($text) . "</h2>\n<!-- /wp:heading -->\n\n";
}

function geo_saas_block_paragraph($text) {
    return "<!-- wp:paragraph -->\n<p>" . esc_html($text) . "</p>\n<!-- /wp:paragraph -->\n\n";
}

function geo_saas_block_list($items) {
    $html = "<!-- wp:list -->\n<ul>\n";
    foreach ((array) $items as $item) {
        $html .= '<li>' . esc_html($item) . "</li>\n";
    }
    $html .= "</ul>\n<!-- /wp:list -->\n\n";
    return $html;
}

function geo_saas_block_quote($text) {
    return "<!-- wp:quote -->\n<blockquote class=\"wp-block-quote\"><p>" . esc_html($text) . "</p></blockquote>\n<!-- /wp:quote -->\n\n";
}

/**
 * Editörün dolduracağı BOŞ paragraf.
 *
 * ⚠️⚠️ NEDEN BOŞ (2026-08-28 düzeltmesi). Buraya eskiden site sahibine yazılmış
 *    TALİMAT konuyordu ("gerçek Google yorumlarından kısa alıntılar ekleyin",
 *    "Uydurma yorum veya puan yazmayın") ve o metin sayfanın GÖVDESİYDİ, yani
 *    yayınlanınca ziyaretçiye ve AI tarayıcısına aynen görünüyordu. Talimat
 *    artık yönetici kartında (`guidance`) duruyor; gövdede yalnız gerçekten
 *    yayınlanabilir metin var. Boş paragraf, editörde imlecin duracağı yeri
 *    bırakıyor ve yayınlansa bile hiçbir şey İDDİA ETMİYOR.
 * ⚠️ Uydurma cümle YAZMIYORUZ: veri yoksa basma ilkesi, bu ekranda da geçerli.
 */
function geo_saas_block_empty_paragraph() {
    return "<!-- wp:paragraph -->\n<p></p>\n<!-- /wp:paragraph -->\n\n";
}

function geo_saas_content_block_specs($payload) {
    $coaching      = isset($payload['coaching']) && is_array($payload['coaching']) ? $payload['coaching'] : array();
    $queries       = geo_saas_coaching_queries($coaching, 5);
    $sections      = geo_saas_coaching_sections($coaching, 5);
    $tenant_name   = geo_saas_payload_tenant_name($payload);
    $business_type = geo_saas_payload_business_type($payload);
    $s             = geo_saas_get_settings();
    $city          = geo_saas_clean_content_text($s['biz_city'] ?: $s['biz_region'] ?: '', 80);
    $place         = $city !== '' ? $city . ' ve çevresi' : 'hizmet verdiğiniz şehir ve çevre bölgeler';
    $primary_query = !empty($queries[0]) ? $queries[0] : $business_type . ' öner';

    $faq_questions = array_slice(array_merge($queries, array(
        'Hangi bölgelere hizmet veriyorsunuz?',
        'Hizmet süreci nasıl ilerler?',
        'Neden ' . $tenant_name . ' tercih edilmeli?',
        'Fiyat ve teklif süreci nasıl belirlenir?',
    )), 0, 6);

    /* ⚠️⚠️ GÖVDE İLE TALİMAT AYRILDI (2026-08-28 düzeltmesi). Bu bloklar
       WordPress'e SAYFA olarak giriyor; gövdedeki her cümle yayınlandığında
       ziyaretçinin ve AI tarayıcısının okuduğu metin oluyor. Eskiden gövde
       site sahibine yazılmış talimat taşıyordu ("gerçek Google yorumlarından
       kısa alıntılar ekleyin", "Uydurma yorum veya puan yazmayın") ve
       "Hemen yayınla" kutusu o metni doğrudan canlıya çıkarıyordu.
       Artık: `content` = yalnız yayınlanabilir iskelet (başlık + elimizdeki
       DOĞRULANMIŞ veri), `guidance` = yöneticiye görünen, sayfaya HİÇ girmeyen
       yapılacaklar. */
    $faq_content = geo_saas_block_heading('Sık Sorulan Sorular');
    foreach ($faq_questions as $question) {
        $faq_content .= geo_saas_block_heading($question);
        // ⚠️ Cevap UYDURULMUYOR: soruyu biz ölçtük, cevabı işletme yazar.
        $faq_content .= geo_saas_block_empty_paragraph();
    }
    $faq_guidance = array(
        'Her sorunun altına kısa ve gerçek bilgiye dayalı yanıt yazın.',
        'Hizmet kapsamını, bölgeyi, süreci ve iletişim adımını açıkça belirtin.',
        'Bilmediğiniz bir fiyat veya koşul için tahmin yazmayın.',
    );

    $area_content = geo_saas_block_heading('Hizmet verdiğimiz bölgeler');
    /* ⚠️ ŞEHİR YOKSA BÖLGE CÜMLESİ HİÇ KURULMUYOR. `$place`in yedeği
       "hizmet verdiğiniz şehir ve çevre bölgeler", yani SİTE SAHİBİNE hitap
       eden bir talimat; sayfada yayınlanınca ziyaretçiye saçma görünürdü.
       Yedek metin kart açıklamasına (guidance) taşındı. */
    $area_content .= $city !== ''
        ? geo_saas_block_paragraph($tenant_name . ', ' . $business_type . ' ihtiyacı olan müşterilere ' . $place . ' için destek verir.')
        : geo_saas_block_paragraph($tenant_name . ', ' . $business_type . ' ihtiyacı olan müşterilere destek verir.');
    if ($city !== '') {
        // ⚠️ Liste YALNIZ elimizde gerçek şehir varsa basılıyor; yoksa hiç
        //    basılmıyor (eskiden "şehir/ilçe adını ekleyin" diye bir talimat
        //    madde olarak yayına çıkıyordu).
        $area_content .= geo_saas_block_list(array('Ana hizmet bölgesi: ' . $city));
    }
    $area_content .= geo_saas_block_empty_paragraph();
    $area_guidance = array(
        'Gerçek mahalle, ilçe ve yakın bölge adlarını listeye ekleyin.',
        'Acil talep ve randevu sürecinizi bir cümleyle anlatın.',
        'Hizmet vermediğiniz bölgeleri listeye yazmayın.',
    );

    $why_content = geo_saas_block_heading('Neden bizi seçmelisiniz?');
    $why_content .= geo_saas_block_list(array(
        'Yerel hizmet odağı ve hızlı iletişim',
        'Net hizmet kapsamı ve şeffaf süreç',
        'Doğrulanabilir işletme profilleri ve iletişim bilgileri',
    ));
    $why_content .= geo_saas_block_empty_paragraph();
    $why_guidance = array(
        'Maddeleri kendi gerçek çalışma biçiminize göre düzeltin veya silin.',
        'Doğrulayamadığınız bir üstünlük iddiasını bırakmayın.',
        'Varsa gerçek müşteri sonucu, örnek iş veya referans ekleyin.',
    );

    /* ⚠️ GÜVEN BLOĞUNUN GÖVDESİ NEREDEYSE BOŞ, BİLEREK. Bu bloğun tüm içeriği
       (yorum, puan, referans) DOĞRULANABİLİR VERİ gerektiriyor ve o veri
       bizde yok. Eskiden yerine talimat ve boş bir alıntı kutusu basılıyordu;
       yayınlanınca sayfada "Buraya gerçek müşteri yorumu ekleyin" yazıyordu. */
    $trust_content = geo_saas_block_heading('Müşteri yorumları ve güven sinyalleri');
    $trust_content .= geo_saas_block_empty_paragraph();
    $trust_guidance = array(
        'Gerçek Google yorumlarından kısa alıntı, toplam puan ve yorum sayısı ekleyin.',
        'Google Business Profile ve sektör profil bağlantılarınızı verin.',
        'İşletme adresi, telefon ve e-postayı yazın.',
        'Uydurma yorum veya puan yazmayın; doğrulanamayan hiçbir sayıyı yayınlamayın.',
    );

    $local_content = geo_saas_block_heading('Yerel hizmet açıklaması');
    $local_content .= geo_saas_block_empty_paragraph();
    if (!empty($sections)) {
        // ⚠️ Alt başlıklar ölçümden geliyor (koçluk `suggestedSections`);
        //    uydurma değil, bu yüzden gövdede kalabilir.
        foreach (array_slice($sections, 0, 3) as $section) {
            $local_content .= geo_saas_block_heading($section);
            $local_content .= geo_saas_block_empty_paragraph();
        }
    }
    $local_guidance = array(
        '"' . $primary_query . '" arayan kullanıcının sorusunu ilk paragrafta yanıtlayın.',
        'Hizmet kapsamı, kime uygun olduğu ve hizmet verilen bölgeleri yazın.',
        'Süreç, güven sinyali ve iletişim çağrısı aynı sayfada bulunsun.',
    );

    return array(
        array(
            'key'         => 'faq',
            'title'       => 'AI önerili FAQ bloğu',
            'description' => 'Zayıf sorgulardan ve satın alma niyetlerinden SSS taslağı oluşturur.',
            'preview'     => array_slice($faq_questions, 0, 4),
            'content'     => $faq_content,
            'guidance'    => $faq_guidance,
        ),
        array(
            'key'         => 'service_area',
            'title'       => 'Hizmet bölgesi metni',
            'description' => 'Şehir/ilçe odağını ve yerel hizmet kapsamını açıklayan taslak blok.',
            'preview'     => array('Hizmet verdiğimiz bölgeler', $place),
            'content'     => $area_content,
            'guidance'    => $area_guidance,
        ),
        array(
            'key'         => 'why_us',
            'title'       => 'Neden bizi seçmelisiniz?',
            'description' => 'AI cevaplarında kullanılabilecek güven ve tercih gerekçelerini yapılandırır.',
            'preview'     => array('Yerel hizmet odağı', 'Net süreç', 'Doğrulanabilir sonuçlar'),
            'content'     => $why_content,
            'guidance'    => $why_guidance,
        ),
        array(
            'key'         => 'trust',
            'title'       => 'Yorum / güven sinyali bloğu',
            'description' => 'Google yorumları, profil linkleri ve referansları eklemek için güvenli taslak.',
            'preview'     => array('Google Business Profile', 'Gerçek müşteri yorumu', 'İletişim bilgileri'),
            'content'     => $trust_content,
            'guidance'    => $trust_guidance,
        ),
        array(
            'key'         => 'local_service',
            'title'       => 'Yerel hizmet açıklaması',
            'description' => 'Zayıf sorguya yanıt veren yerel hizmet açıklaması taslağı.',
            'preview'     => array_slice(array_merge(array($primary_query), $sections), 0, 4),
            'content'     => $local_content,
            'guidance'    => $local_guidance,
        ),
    );
}

/**
 * İçerik bloğunu WordPress'e TASLAK olarak ekler.
 *
 * ⚠️⚠️ DURUM PARAMETRESİ KALDIRILDI (2026-08-28), yalnız `draft` üretiliyor.
 *    Eskiden imza `($block_key, $status = 'draft')` idi ve ayar ekranındaki
 *    "Hemen yayınla (opsiyonel)" kutusu `publish` geçiyordu; yani şablon metni
 *    tek tıkla canlıya çıkabiliyordu. Kartın KENDİ açıklaması o sırada
 *    "WordPress'e TASLAK sayfa olarak ekleyin" diyordu: metin ile kod
 *    ayrışmıştı. Parametreyi "varsayılanı draft" bırakmak yetmez, çünkü hatayı
 *    yapan şey varsayılan değil ÇAĞIRAN taraftı; yayın yolu imzadan silindi.
 * ⚠️ ONAYLI GROUNDED TASLAK YOLU AYRI VE DOKUNULMADI
 *    (`geo_saas_publish_approved_content_draft`): orada yayınlanan içerik
 *    panelde onaylanmış, gerçek site metnine dayanan üretimdir; buradaki ise
 *    işletmenin doldurması gereken iskelet.
 */
function geo_saas_create_content_block_post($block_key) {
    if (!current_user_can('edit_pages')) {
        return new WP_Error('geo_saas_no_permission', 'WordPress sayfası oluşturma yetkiniz yok.');
    }
    $status = 'draft';

    $payload = geo_saas_get_coaching();
    if (!$payload || empty($payload['coaching']) || !is_array($payload['coaching'])) {
        return new WP_Error('geo_saas_no_coaching', 'İçerik bloğu için Copilot verisi alınamadı. Önce atıf taramasının tamamlandığından emin olun.');
    }

    $selected = null;
    foreach (geo_saas_content_block_specs($payload) as $spec) {
        if ($spec['key'] === $block_key) {
            $selected = $spec;
            break;
        }
    }
    if (!$selected) {
        return new WP_Error('geo_saas_unknown_block', 'Geçersiz içerik bloğu seçildi.');
    }

    $post_id = wp_insert_post(array(
        'post_type'    => 'page',
        'post_status'  => $status,
        'post_title'   => $selected['title'],
        'post_content' => $selected['content'],
        'post_author'  => get_current_user_id(),
        'meta_input'   => array(
            '_geo_saas_content_block' => $selected['key'],
            '_geo_saas_generated_at'  => current_time('mysql'),
        ),
    ), true);

    return $post_id;
}

function geo_saas_publish_approved_content_draft($draft_id) {
    if (!current_user_can('publish_pages')) {
        return new WP_Error('geo_saas_no_publish_permission', 'Bu içeriği yayınlama yetkiniz yok.');
    }
    if ($draft_id === '') {
        return new WP_Error('geo_saas_missing_draft', 'İçerik taslağı seçilmedi.');
    }

    $selected = null;
    foreach (geo_saas_get_content_drafts() as $draft) {
        if (($draft['id'] ?? '') === $draft_id && ($draft['status'] ?? '') === 'APPROVED') {
            $selected = $draft;
            break;
        }
    }
    if (!$selected) {
        return new WP_Error('geo_saas_unapproved_draft', 'Bu taslak onaylı değil veya artık yayın beklemiyor.');
    }

    $existing = get_posts(array(
        'post_type'      => 'page',
        'post_status'    => 'any',
        'posts_per_page' => 1,
        'fields'         => 'ids',
        'meta_key'       => '_geo_saas_content_draft_id',
        'meta_value'     => $draft_id,
    ));
    $post_id = !empty($existing) ? (int) $existing[0] : 0;
    if (!$post_id) {
        $post_id = wp_insert_post(array(
            'post_type'    => 'page',
            'post_status'  => 'publish',
            'post_title'   => sanitize_text_field($selected['title'] ?? $selected['h2'] ?? 'Okami içerik taslağı'),
            'post_content' => wp_kses_post($selected['contentHtml'] ?? ''),
            'post_author'  => get_current_user_id(),
            'meta_input'   => array(
                '_geo_saas_content_draft_id' => $draft_id,
                '_geo_saas_target_query'     => sanitize_text_field($selected['targetQuery'] ?? ''),
                '_geo_saas_target_page'      => esc_url_raw($selected['targetPage'] ?? ''),
                '_geo_saas_generated_at'     => current_time('mysql'),
            ),
        ), true);
        if (is_wp_error($post_id)) {
            return $post_id;
        }
    }

    $s = geo_saas_get_settings();
    $callback = geo_saas_post(
        '/api/v1/edge/content-drafts/' . rawurlencode($s['tenant_id']) . '/' . rawurlencode($draft_id) . '/published',
        array('wpPostId' => (int) $post_id, 'wpUrl' => get_permalink($post_id))
    );
    if (is_wp_error($callback)) {
        set_transient('geo_saas_publish_callback_warning', $callback->get_error_message(), HOUR_IN_SECONDS);
    }
    delete_transient('geo_saas_content_drafts');
    geo_saas_purge_page_cache();
    return $post_id;
}

function geo_saas_render_approved_content_drafts($drafts) {
    ?>
    <div class="geo-saas-copilot-card geo-saas-copilot-card-wide">
        <h3>Onaylı gerçek website içerik taslakları</h3>
        <p class="geo-saas-copilot-muted">Bu içerikler Okami panelinde onaylandı ve gerçek website metnine dayandırıldı. Buton yeni bir WordPress sayfasını doğrudan yayınlar.</p>
        <?php if (empty($drafts)) : ?>
            <p class="geo-saas-copilot-muted">Yayın bekleyen onaylı taslak yok. Okami panelinde grounded taslak üretip onaylayın.</p>
        <?php else : ?>
            <div class="geo-saas-content-block-grid">
                <?php foreach (array_slice($drafts, 0, 8) as $draft) : ?>
                    <div class="geo-saas-content-block">
                        <div>
                            <span class="geo-saas-copilot-query">Hedef sorgu: <?php echo esc_html($draft['targetQuery'] ?? ''); ?></span>
                            <h4><?php echo esc_html($draft['h2'] ?? $draft['title'] ?? 'İçerik taslağı'); ?></h4>
                            <p class="geo-saas-copilot-muted"><?php echo esc_html($draft['shortAnswer'] ?? ''); ?></p>
                            <?php if (!empty($draft['targetPage'])) : ?>
                                <p><strong>Önerilen hedef sayfa:</strong> <a href="<?php echo esc_url($draft['targetPage']); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html($draft['targetPage']); ?></a></p>
                            <?php endif; ?>
                            <?php if (!empty($draft['serviceScope'])) : ?>
                                <p><strong>Hizmet kapsamı:</strong> <?php echo esc_html($draft['serviceScope']); ?></p>
                            <?php endif; ?>
                            <?php if (!empty($draft['faqItems']) && is_array($draft['faqItems'])) : ?>
                                <ul class="geo-saas-content-preview">
                                    <?php foreach (array_slice($draft['faqItems'], 0, 4) as $faq) : ?>
                                        <li><?php echo esc_html($faq['question'] ?? ''); ?></li>
                                    <?php endforeach; ?>
                                </ul>
                            <?php endif; ?>
                        </div>
                        <form method="post" class="geo-saas-content-form">
                            <input type="hidden" name="geo_saas_approved_draft_nonce" value="<?php echo esc_attr(wp_create_nonce('geo_saas_publish_approved_draft_action')); ?>">
                            <input type="hidden" name="geo_saas_content_draft_id" value="<?php echo esc_attr($draft['id'] ?? ''); ?>">
                            <button type="submit" name="geo_saas_publish_approved_draft" value="1" class="button button-primary" onclick="return confirm('Bu onaylı içerik yeni bir WordPress sayfası olarak hemen yayınlanacak. Devam edilsin mi?');">Tek tıkla yayınla</button>
                        </form>
                    </div>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
    </div>
    <?php
}

function geo_saas_render_content_block_generator($payload) {
    $blocks = geo_saas_content_block_specs($payload);
    ?>
    <div class="geo-saas-copilot-card geo-saas-copilot-card-wide">
        <h3>AI önerili içerik blokları</h3>
        <p class="geo-saas-copilot-muted">Copilot verisinden hazırlanan blokları WordPress'e <strong>taslak</strong> sayfa olarak ekleyin. Okami yalnız iskeleti (başlıklar ve ölçülen sorular) üretir; metni siz yazarsınız. Taslak siz yayınlamadan canlıya çıkmaz.</p>
        <div class="geo-saas-content-block-grid">
            <?php foreach ($blocks as $block) : ?>
                <div class="geo-saas-content-block">
                    <div>
                        <strong><?php echo esc_html($block['title']); ?></strong>
                        <p class="geo-saas-copilot-muted"><?php echo esc_html($block['description']); ?></p>
                        <?php if (!empty($block['preview'])) : ?>
                            <ul class="geo-saas-content-preview">
                                <?php foreach (array_slice((array) $block['preview'], 0, 4) as $preview) : ?>
                                    <li><?php echo esc_html($preview); ?></li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                        <?php if (!empty($block['guidance'])) : ?>
                            <?php /* ⚠️ TALİMATLAR BURADA, SAYFA GÖVDESİNDE DEĞİL: bu metin
                                     WordPress'e hiç yazılmıyor, yalnız yöneticiye görünüyor. */ ?>
                            <p class="geo-saas-copilot-muted"><strong>Taslağı doldururken:</strong></p>
                            <ul class="geo-saas-content-preview">
                                <?php foreach ((array) $block['guidance'] as $guide) : ?>
                                    <li><?php echo esc_html($guide); ?></li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                    </div>
                    <form method="post" class="geo-saas-content-form">
                        <input type="hidden" name="geo_saas_content_block_nonce" value="<?php echo esc_attr(wp_create_nonce('geo_saas_create_content_block_action')); ?>">
                        <input type="hidden" name="geo_saas_content_block" value="<?php echo esc_attr($block['key']); ?>">
                        <button type="submit" name="geo_saas_create_content_block" value="1" class="button button-primary">WordPress'e taslak ekle</button>
                    </form>
                </div>
            <?php endforeach; ?>
        </div>
    </div>
    <?php
}

function geo_saas_render_editor_tasks($failing, $actions, $reasons) {
    $first_action = !empty($actions[0]) && is_array($actions[0]) ? $actions[0] : array();
    $sections     = isset($first_action['suggestedSections']) && is_array($first_action['suggestedSections'])
        ? array_slice($first_action['suggestedSections'], 0, 4)
        : array();
    ?>
    <div class="geo-saas-copilot-card geo-saas-copilot-card-wide">
        <h3>WordPress editör yapılacakları</h3>
        <p class="geo-saas-copilot-muted">Bu maddeler canlı sayfayı otomatik değiştirmez; ilgili sayfayı WordPress editöründe açıp içerik bloğu olarak ekleyin.</p>
        <div class="geo-saas-task-grid">
            <?php if (!empty($failing)) : ?>
                <?php foreach (array_slice($failing, 0, 3) as $item) : ?>
                    <div class="geo-saas-task">
                        <span class="geo-saas-task-kicker">Zayıf sorgu</span>
                        <strong>Bu sorguda görünmüyorsun: <?php echo esc_html($item['query'] ?? ''); ?></strong>
                        <span class="geo-saas-copilot-muted">Görünürlük: %<?php echo esc_html((string) round((float) ($item['score'] ?? 0))); ?></span>
                    </div>
                <?php endforeach; ?>
            <?php endif; ?>

            <?php foreach ($sections as $section) : ?>
                <div class="geo-saas-task">
                    <span class="geo-saas-task-kicker">H2 önerisi</span>
                    <strong>Bu sayfaya şu H2'yi ekle</strong>
                    <code><?php echo esc_html($section); ?></code>
                </div>
            <?php endforeach; ?>

            <?php if (geo_saas_find_reason($reasons, 'thin_faq')) : ?>
                <div class="geo-saas-task">
                    <span class="geo-saas-task-kicker">FAQ</span>
                    <strong>FAQ eksik</strong>
                    <span class="geo-saas-copilot-muted">Fiyat, hizmet bölgesi, süre, acil talep ve güvence niyetlerini kapsayan 6-8 SSS ekleyin.</span>
                </div>
            <?php endif; ?>

            <?php if (geo_saas_find_reason($reasons, 'weak_entity')) : ?>
                <div class="geo-saas-task">
                    <span class="geo-saas-task-kicker">sameAs</span>
                    <strong>sameAs profil eksik</strong>
                    <span class="geo-saas-copilot-muted">Google Business Profile, Instagram, Facebook, LinkedIn veya sektör dizin profil linklerini sitede görünür yapın.</span>
                </div>
            <?php endif; ?>

            <?php if (geo_saas_find_reason($reasons, 'missing_reviews')) : ?>
                <div class="geo-saas-task">
                    <span class="geo-saas-task-kicker">Yorum sinyali</span>
                    <strong>Google yorum sinyali yok</strong>
                    <span class="geo-saas-copilot-muted">Google puanı/yorum sayısı bağlanınca LocalBusiness güven sinyali güçlenir.</span>
                </div>
            <?php endif; ?>

            <?php if (empty($failing) && empty($sections) && !geo_saas_find_reason($reasons, 'thin_faq') && !geo_saas_find_reason($reasons, 'weak_entity') && !geo_saas_find_reason($reasons, 'missing_reviews')) : ?>
                <div class="geo-saas-task">
                    <span class="geo-saas-task-kicker">Takip</span>
                    <strong>Belirgin açık yok</strong>
                    <span class="geo-saas-copilot-muted">Mevcut içerikleri taze tutun ve yeni tarama sonrası bu listeyi tekrar kontrol edin.</span>
                </div>
            <?php endif; ?>
        </div>
    </div>
    <?php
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
    if ((class_exists('LiteSpeed_Cache_API') && method_exists('LiteSpeed_Cache_API', 'purge_all'))
        || has_action('litespeed_purge_all')
        || defined('LSCWP_V')) {
        $caches[] = 'LiteSpeed Cache';
    }
    if (function_exists('rocket_clean_domain')) {
        $caches[] = 'WP Rocket';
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
    $s = geo_saas_get_settings();
    if ($s['cloudflare_purge'] === '1') {
        $caches[] = 'Cloudflare API';
    }
    return $caches;
}

function geo_saas_schema_type_keys($type) {
    $types = is_array($type) ? $type : array($type);
    $keys  = array();
    foreach ($types as $item) {
        $key = strtolower((string) $item);
        if ($key !== '') {
            $keys[] = $key;
        }
    }
    return $keys;
}

function geo_saas_collect_schema_nodes($node, &$nodes) {
    if (!is_array($node)) {
        return;
    }
    if (isset($node['@graph']) && is_array($node['@graph'])) {
        foreach ($node['@graph'] as $graph_node) {
            geo_saas_collect_schema_nodes($graph_node, $nodes);
        }
    }
    if (isset($node['@type'])) {
        $nodes[] = $node;
    }
}

function geo_saas_analyze_schema_html($html) {
    $out = array(
        'counts'         => array(),
        'ids'            => array(),
        'org_signatures' => array(),
        'script_count'   => 0,
    );
    if (!is_string($html) || $html === '') {
        return $out;
    }
    if (!preg_match_all('#<script[^>]*application/ld\+json[^>]*>(.*?)</script>#is', $html, $matches)) {
        return $out;
    }
    $out['script_count'] = count($matches[1]);
    foreach ($matches[1] as $json) {
        $decoded = json_decode(trim(html_entity_decode($json, ENT_QUOTES, get_bloginfo('charset'))), true);
        $nodes   = array();
        geo_saas_collect_schema_nodes($decoded, $nodes);
        foreach ($nodes as $node) {
            foreach (geo_saas_schema_type_keys($node['@type'] ?? '') as $type) {
                $out['counts'][$type] = ($out['counts'][$type] ?? 0) + 1;
            }
            if (!empty($node['@id'])) {
                $id               = (string) $node['@id'];
                $out['ids'][$id]  = ($out['ids'][$id] ?? 0) + 1;
            }
            if (in_array('organization', geo_saas_schema_type_keys($node['@type'] ?? ''), true)) {
                $out['org_signatures'][] = array(
                    'id'   => (string) ($node['@id'] ?? ''),
                    'name' => (string) ($node['name'] ?? ''),
                    'url'  => (string) ($node['url'] ?? ''),
                    'logo' => is_array($node['logo'] ?? null) ? (string) ($node['logo']['url'] ?? $node['logo']['@id'] ?? '') : (string) ($node['logo'] ?? ''),
                );
            }
        }
    }
    return $out;
}

function geo_saas_schema_duplicate_summary($analysis) {
    $watched = array(
        'organization' => 'Organization',
        'website'      => 'WebSite',
        'article'      => 'Article',
        'faqpage'      => 'FAQPage',
        'product'      => 'Product',
    );
    $dupes = array();
    foreach ($watched as $key => $label) {
        $count = (int) ($analysis['counts'][$key] ?? 0);
        if ($count > 1) {
            $dupes[] = $label . ' x' . $count;
        }
    }
    return $dupes;
}

function geo_saas_org_conflict_summary($analysis) {
    $orgs = $analysis['org_signatures'] ?? array();
    if (count($orgs) < 2) {
        return '';
    }
    $names = array();
    $urls  = array();
    $logos = array();
    $ids   = array();
    foreach ($orgs as $org) {
        if (!empty($org['name'])) {
            $names[strtolower($org['name'])] = true;
        }
        if (!empty($org['url'])) {
            $urls[strtolower($org['url'])] = true;
        }
        if (!empty($org['logo'])) {
            $logos[strtolower($org['logo'])] = true;
        }
        if (!empty($org['id'])) {
            $ids[strtolower($org['id'])] = true;
        }
    }
    $parts = array();
    if (count($ids) > 1) {
        $parts[] = '@id farklı';
    }
    if (count($names) > 1) {
        $parts[] = 'name farklı';
    }
    if (count($urls) > 1) {
        $parts[] = 'url farklı';
    }
    if (count($logos) > 1) {
        $parts[] = 'logo farklı';
    }
    return implode(', ', $parts);
}

/**
 * Kurulumu CANLI test eder; kontrol dizisi döndürür.
 * Her öğe: array('label' => ..., 'tone' => success|warning|critical, 'detail' => ...)
 */
function geo_saas_run_diagnostics() {
    $s      = geo_saas_get_settings();
    $checks = array();

    // 1) API bağlantısı
    $health_url = geo_saas_api_url('/api/health');
    $health = is_wp_error($health_url)
        ? array('code' => 0, 'body' => '', 'error' => $health_url->get_error_message())
        : geo_saas_check_remote($health_url, array('timeout' => 5, 'redirection' => 0, 'reject_unsafe_urls' => true));
    if ($health['error']) {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'critical', 'detail' => 'API adresine ulaşılamadı: ' . $health['error']);
    } elseif ($health['code'] === 200) {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'success', 'detail' => 'API erişilebilir (' . esc_html($s['api_base']) . ').');
    } else {
        $checks[] = array('label' => 'API bağlantısı', 'tone' => 'warning', 'detail' => 'Beklenmeyen yanıt (HTTP ' . $health['code'] . '). API adresini kontrol edin.');
    }

    // 2) Edge anahtarı
    $assets_url = geo_saas_api_url('/api/v1/edge/assets/' . rawurlencode($s['tenant_id']));
    $assets = is_wp_error($assets_url)
        ? array('code' => 0, 'body' => '', 'error' => $assets_url->get_error_message())
        : geo_saas_check_remote($assets_url, array(
            'timeout'            => 5,
            'redirection'        => 0,
            'reject_unsafe_urls' => true,
            'headers'            => array('x-edge-key' => $s['api_key']),
        ));
    if ($assets['error']) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Doğrulanamadı: ' . $assets['error']);
    } elseif ($assets['code'] === 200) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'success', 'detail' => 'Anahtar geçerli ve bu tenant için yetkili.');
    } elseif ($assets['code'] === 401) {
        $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Anahtar reddedildi (401) — Edge Anahtarı yanlış veya eksik.');
    } elseif ($assets['code'] === 403) {
        // 403 iki sebepten gelebilir: (1) anahtar yanlış tenant'a ait / iptal, VEYA
        // (2) plan injector'a izin vermiyor (PLAN_UPGRADE_REQUIRED). Plan ≠ anahtar:
        // yanıt gövdesindeki code'a bakıp doğru mesajı göster (yanıltıcı "anahtar geçersiz" yok).
        $body = json_decode($assets['body'], true);
        $err_code = is_array($body) ? (isset($body['code']) ? $body['code'] : '') : '';
        if ($err_code === 'PLAN_UPGRADE_REQUIRED') {
            $checks[] = array('label' => 'Plan', 'tone' => 'warning', 'detail' => 'Anahtar GEÇERLİ — ama bu workspace planı injector\'a izin vermiyor (PRO/AGENCY gerekir). Anahtarı DEĞİŞTİRMEYİN; planı yükseltin.');
        } else {
            $checks[] = array('label' => 'Edge anahtarı', 'tone' => 'critical', 'detail' => 'Anahtar bu tenant için geçersiz/iptal edilmiş (403).');
        }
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

    // 4) Kaynak kodda Okami JSON-LD var mı (public HTML)
    $home = geo_saas_check_remote(add_query_arg('geo_saas_cb', time(), home_url('/')), array('timeout' => 8));
    $api_has_jsonld = geo_saas_get_jsonld() !== '';
    if ($home['error']) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'warning', 'detail' => 'Ana sayfa okunamadı: ' . $home['error']);
    } elseif (stripos($home['body'], 'Okami') !== false) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'success', 'detail' => 'Ana sayfa kaynağında Okami JSON-LD bulundu.');
    } elseif ($api_has_jsonld) {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'critical', 'detail' => 'API\'de JSON-LD var ama sayfa kaynağında YOK — büyük olasılıkla sayfa cache eski veya tema wp_head() çağırmıyor. Cache temizleyin.');
    } else {
        $checks[] = array('label' => 'Kaynak kodda JSON-LD', 'tone' => 'warning', 'detail' => 'JSON-LD bulunamadı — "Etkin" işaretli mi ve içerik üretildi mi kontrol edin.');
    }

    $schema_analysis = geo_saas_analyze_schema_html($home['body'] ?? '');
    $dupes           = geo_saas_schema_duplicate_summary($schema_analysis);
    $org_conflicts   = geo_saas_org_conflict_summary($schema_analysis);

    // 5) Rank Math / Yoast çakışması
    $seo = geo_saas_detect_seo_plugins();
    if (empty($seo)) {
        $checks[] = array('label' => 'SEO eklentisi çakışması', 'tone' => 'success', 'detail' => 'Schema üreten başka SEO eklentisi yok.');
    } else {
        $checks[] = array('label' => 'SEO uyum modu', 'tone' => 'success', 'detail' => implode(' + ', $seo) . ' aktif: Okami Organization/WebSite/Article/FAQPage tiplerini bastırır; yalnız eksik GEO-özel alanları ve LocalBusiness/Service gibi güçlendirici düğümleri ekler.');
    }

    if (!empty($dupes)) {
        $checks[] = array('label' => 'Duplicate schema kontrolü', 'tone' => 'warning', 'detail' => 'Canlı kaynakta tekrar eden schema tipleri görüldü: ' . implode(', ', $dupes) . '. SEO uyum modu aktifse Okami sahiplenilen tipleri atlar; kalan tekrarlar tema/SEO eklentisi kaynaklı olabilir.');
    } else {
        $checks[] = array('label' => 'Duplicate schema kontrolü', 'tone' => 'success', 'detail' => 'Organization/WebSite/Article/FAQ/Product için belirgin tekrar tespit edilmedi.');
    }

    if ($org_conflicts !== '') {
        $checks[] = array('label' => 'Organization tutarlılığı', 'tone' => 'warning', 'detail' => 'Birden fazla Organization düğümünde çelişki olabilir: ' . $org_conflicts . '. Rank Math/Yoast aktifse Okami Organization basmaz; SEO eklentisindeki marka adı/logo/url ayarlarını tek kaynak olarak düzeltin.');
    } else {
        $checks[] = array('label' => 'Organization tutarlılığı', 'tone' => 'success', 'detail' => 'Çelişkili Organization name/url/logo/@id sinyali tespit edilmedi.');
    }

    // 6) Cache yüzünden eski veri
    $caches     = geo_saas_detect_caches();
    $last_purge = get_transient('geo_saas_last_cache_purge');
    if (empty($caches)) {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'success', 'detail' => 'Bilinen bir sayfa-cache eklentisi tespit edilmedi.');
    } elseif (is_array($last_purge) && !empty($last_purge['failed'])) {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'warning', 'detail' => 'Cache temizlenmedi, kaynak kod eski olabilir. Son hata: ' . implode(' | ', $last_purge['failed']));
    } elseif (is_array($last_purge) && !empty($last_purge['succeeded'])) {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'success', 'detail' => 'Aktif cache: ' . implode(', ', $caches) . '. Son purge başarılı: ' . implode(', ', $last_purge['succeeded']) . ' (' . ($last_purge['at'] ?? 'zaman bilinmiyor') . ').');
    } else {
        $checks[] = array('label' => 'Cache durumu', 'tone' => 'warning', 'detail' => 'Aktif cache: ' . implode(', ', $caches) . '. Henüz başarılı purge kaydı yok; kaynak kod eski olabilir. Ayarları kaydedip tekrar doğrulayın.');
    }

    // 7) robots.txt — AI tarayıcı erişimi (GEO için kritik)
    $robots = geo_saas_check_remote(add_query_arg('geo_saas_cb', time(), home_url('/robots.txt')), array('timeout' => 6));
    if ($robots['error'] || $robots['code'] === 0) {
        $checks[] = array('label' => 'robots.txt (AI tarayıcılar)', 'tone' => 'warning', 'detail' => 'robots.txt kontrol edilemedi: ' . ($robots['error'] ?: ('HTTP ' . $robots['code'])) . '.');
    } elseif ($robots['code'] === 404 || trim($robots['body']) === '') {
        $checks[] = array('label' => 'robots.txt (AI tarayıcılar)', 'tone' => 'success', 'detail' => 'robots.txt yok/boş — varsayılan olarak tüm AI tarayıcılarına açık.');
    } else {
        $blocked    = geo_saas_robots_blocked_agents($robots['body']);
        $blocked_ai = array();
        foreach (geo_saas_ai_bots() as $bot) {
            if (!empty($blocked[strtolower($bot)])) {
                $blocked_ai[] = $bot;
            }
        }
        $has_sitemap_line = stripos($robots['body'], 'sitemap:') !== false;
        if (!empty($blocked['*'])) {
            $checks[] = array('label' => 'robots.txt (AI tarayıcılar)', 'tone' => 'critical', 'detail' => 'robots.txt TÜM botları engelliyor (User-agent: * -> Disallow: /). AI motorları sitenizi tarayamaz; bu kuralı kaldırın.');
        } elseif (!empty($blocked_ai)) {
            $checks[] = array('label' => 'robots.txt (AI tarayıcılar)', 'tone' => 'critical', 'detail' => 'Şu AI tarayıcıları robots.txt ile engellenmiş: ' . implode(', ', $blocked_ai) . '. Bu, AI görünürlüğünü doğrudan engeller — engeli kaldırın.');
        } else {
            $checks[] = array('label' => 'robots.txt (AI tarayıcılar)', 'tone' => 'success', 'detail' => 'AI tarayıcıları için engel görülmedi.' . ($has_sitemap_line ? ' Sitemap robots.txt\'te bildirilmiş.' : ' (Sitemap robots.txt\'te bildirilmemiş — opsiyonel.)'));
        }
    }

    // 8) Sitemap — keşfedilebilirlik
    $sitemap = geo_saas_check_sitemap();
    if ($sitemap['found']) {
        $checks[] = array('label' => 'Sitemap', 'tone' => 'success', 'detail' => 'Sitemap bulundu: ' . $sitemap['url'] . ' (' . (int) $sitemap['count'] . ($sitemap['index'] ? ' alt-sitemap' : ' URL') . '). AI ve arama motorları sayfaları bu sayede daha hızlı keşfeder.');
    } else {
        $checks[] = array('label' => 'Sitemap', 'tone' => 'warning', 'detail' => 'Sitemap bulunamadı (wp-sitemap.xml / sitemap_index.xml). WP core sitemap\'ini veya bir SEO eklentisini etkinleştirin; AI/arama motorları önemli sayfaları daha hızlı keşfeder.');
    }

    return $checks;
}

/** robots.txt'te tam engel (Disallow: /) kontrolü yapılacak AI tarayıcı user-agent'ları. */
function geo_saas_ai_bots() {
    return array(
        'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web',
        'anthropic-ai', 'PerplexityBot', 'Google-Extended', 'CCBot',
        'Bytespider', 'Amazonbot', 'meta-externalagent', 'cohere-ai',
    );
}

/**
 * robots.txt gövdesini ayrıştırır; "Disallow: /" ile tamamen engellenen
 * user-agent'ların (küçük harf) haritasını döndürür. Ardışık User-agent
 * satırları tek grup sayılır (standart robots.txt davranışı).
 */
function geo_saas_robots_blocked_agents($body) {
    $blocked     = array();
    $current     = array();
    $after_agent = false;
    foreach (preg_split('/\r\n|\r|\n/', (string) $body) as $raw) {
        $line = trim(preg_replace('/\s*#.*$/', '', (string) $raw));
        if ($line === '') {
            continue;
        }
        if (stripos($line, 'user-agent:') === 0) {
            if (!$after_agent) {
                $current = array(); // yeni grup başlıyor
            }
            $current[]   = strtolower(trim(substr($line, 11)));
            $after_agent = true;
            continue;
        }
        $after_agent = false;
        if (stripos($line, 'disallow:') === 0 && trim(substr($line, 9)) === '/') {
            foreach ($current as $agent) {
                $blocked[$agent] = true;
            }
        }
    }
    return $blocked;
}

/** Sitenin sitemap'ini bulur (WP core / Yoast / Rank Math) ve girdi sayısını döndürür. */
function geo_saas_check_sitemap() {
    $candidates = array();
    if (function_exists('get_sitemap_url')) {
        $core = get_sitemap_url('index');
        if ($core) {
            $candidates[] = $core;
        }
    }
    $candidates[] = home_url('/sitemap_index.xml'); // Yoast / Rank Math
    $candidates[] = home_url('/sitemap.xml');
    $candidates[] = home_url('/wp-sitemap.xml');    // WP core

    $seen = array();
    foreach ($candidates as $url) {
        if (isset($seen[$url])) {
            continue;
        }
        $seen[$url] = true;
        $res = geo_saas_check_remote($url, array('timeout' => 6));
        if (!$res['error'] && $res['code'] === 200
            && (stripos($res['body'], '<sitemapindex') !== false
                || stripos($res['body'], '<urlset') !== false
                || stripos($res['body'], '<loc>') !== false)) {
            return array(
                'found' => true,
                'url'   => $url,
                'count' => max(substr_count($res['body'], '<loc>'), substr_count($res['body'], '<sitemap>')),
                'index' => stripos($res['body'], '<sitemapindex') !== false,
            );
        }
    }
    return array('found' => false, 'url' => '', 'count' => 0, 'index' => false);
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
        .geo-saas-copilot-card-wide { grid-column: 1 / -1; }
        .geo-saas-copilot-card h3 { margin: 0 0 8px; font-size: 14px; }
        .geo-saas-copilot-muted { color: #646970; font-size: 13px; }
        .geo-saas-copilot-list { margin: 10px 0 0; }
        .geo-saas-copilot-list li { margin-bottom: 8px; }
        .geo-saas-copilot-query { display:inline-block; margin: 4px 4px 0 0; padding: 2px 7px; border-radius: 999px; background:#e0f2fe; color:#0369a1; font-size: 11px; }
        .geo-saas-copilot-section { display:block; margin-top: 5px; padding: 5px 7px; border-radius: 4px; background:#f6f7f7; color:#3c434a; font-size: 12px; }
        .geo-saas-task-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:10px; margin-top:12px; }
        .geo-saas-task { border:1px solid #e5e7eb; border-left:4px solid #0ea5e9; border-radius:6px; padding:10px; background:#f8fafc; display:flex; flex-direction:column; gap:5px; }
        .geo-saas-task-kicker { color:#0369a1; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.02em; }
        .geo-saas-task code { white-space:normal; background:#fff; border:1px solid #e5e7eb; border-radius:4px; padding:4px 6px; }
        .geo-saas-action-meta { display:flex; flex-wrap:wrap; gap:5px; margin:6px 0; }
        .geo-saas-action-meta span { border:1px solid #dcdcde; border-radius:999px; padding:2px 7px; font-size:11px; color:#3c434a; background:#f6f7f7; }
        .geo-saas-content-block-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-top:12px; }
        .geo-saas-content-block { border:1px solid #dcdcde; border-radius:8px; padding:12px; background:#f8fafc; display:flex; flex-direction:column; justify-content:space-between; gap:10px; }
        .geo-saas-content-preview { margin:8px 0 0 18px; color:#3c434a; font-size:12px; }
        .geo-saas-content-preview li { margin-bottom:4px; }
        .geo-saas-content-form { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding-top:8px; border-top:1px solid #e5e7eb; }
    </style>
    <section class="geo-saas-copilot">
        <h2>AI Site Copilot</h2>
        <p class="geo-saas-copilot-muted">Bu panel canlı siteyi otomatik değiştirmez. Okami ölçümünüzü WordPress içinde teşhis ve içerik aksiyonlarına çevirir.</p>
    <?php

    if (!geo_saas_is_active()) {
        echo '<div class="notice notice-warning inline"><p>Copilot için önce API adresi, Tenant ID, Edge Anahtarı ve Etkin ayarı tamamlanmalıdır.</p></div></section>';
        return;
    }

    $approved_drafts  = geo_saas_get_content_drafts();
    $coaching_payload = geo_saas_get_coaching();
    if (!$coaching_payload || empty($coaching_payload['coaching']) || !is_array($coaching_payload['coaching'])) {
        echo '<div class="geo-saas-copilot-grid">';
        geo_saas_render_approved_content_drafts($approved_drafts);
        echo '</div><div class="notice notice-warning inline"><p>Copilot verisi alınamadı. API adresi, tenant ve edge anahtarını kontrol edin; ilk atıf taraması henüz bitmemiş olabilir.</p></div></section>';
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

            <?php geo_saas_render_editor_tasks($failing, $actions, $reasons); ?>

            <?php geo_saas_render_approved_content_drafts($approved_drafts); ?>

            <?php geo_saas_render_content_block_generator($coaching_payload); ?>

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
                                <div class="geo-saas-action-meta">
                                    <span><?php echo esc_html(geo_saas_effort_label($action['effort'] ?? 'low')); ?></span>
                                    <?php if (!empty($action['expectedImpact'])) : ?>
                                        <span><?php echo esc_html($action['expectedImpact']); ?></span>
                                    <?php endif; ?>
                                </div>
                                <div class="geo-saas-copilot-muted"><?php echo esc_html($action['why'] ?? ''); ?></div>
                                <div><?php echo esc_html($action['how'] ?? ''); ?></div>
                                <?php foreach (array_slice((array) ($action['targetQueries'] ?? array()), 0, 3) as $query) : ?>
                                    <span class="geo-saas-copilot-query">Hedef sorgu: <?php echo esc_html($query); ?></span>
                                <?php endforeach; ?>
                                <?php foreach (array_slice((array) ($action['suggestedSections'] ?? array()), 0, 3) as $section) : ?>
                                    <span class="geo-saas-copilot-section">H2: <?php echo esc_html($section); ?></span>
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

/* ── Sayfa-bazlı şema tipi override'ı (meta-box) ───────────────────────────── */
add_action('add_meta_boxes', function () {
    foreach (array('post', 'page') as $pt) {
        add_meta_box('geo_saas_schema_box', 'Okami Şema Tipi', 'geo_saas_schema_metabox', $pt, 'side', 'default');
    }
});

function geo_saas_schema_metabox($post) {
    wp_nonce_field('geo_saas_meta_save', 'geo_saas_meta_nonce');
    $val = get_post_meta($post->ID, '_geo_saas_schema_type', true);
    if ($val === '') {
        $val = 'auto';
    }
    $opts = array(
        'auto'    => 'Otomatik (önerilen)',
        'home'    => 'Organization / LocalBusiness',
        'article' => 'Article (blog)',
        'faq'     => 'FAQPage',
        'service' => 'Service',
        'howto'   => 'HowTo (adım adım rehber)',
        'contact' => 'ContactPoint',
        'product' => 'Product',
        'none'    => 'Hiçbiri (bu sayfada enjekte etme)',
    );
    echo '<select name="geo_saas_schema_type" style="width:100%;">';
    foreach ($opts as $k => $label) {
        echo '<option value="' . esc_attr($k) . '" ' . selected($val, $k, false) . '>' . esc_html($label) . '</option>';
    }
    echo '</select>';
    echo '<p class="description">Bu içerik için JSON-LD tipini elle seçebilirsiniz. "Otomatik" sayfa türünü kendi tahmin eder.</p>';
}

add_action('save_post', function ($post_id) {
    if (!isset($_POST['geo_saas_meta_nonce'])
        || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['geo_saas_meta_nonce'])), 'geo_saas_meta_save')) {
        return;
    }
    if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
        return;
    }
    if (!current_user_can('edit_post', $post_id)) {
        return;
    }
    $val     = isset($_POST['geo_saas_schema_type']) ? sanitize_text_field(wp_unslash($_POST['geo_saas_schema_type'])) : 'auto';
    $allowed = array('auto', 'home', 'article', 'faq', 'service', 'howto', 'contact', 'product', 'none');
    if (!in_array($val, $allowed, true)) {
        $val = 'auto';
    }
    update_post_meta($post_id, '_geo_saas_schema_type', $val);
});

/* ── Temizlik ────────────────────────────────────────────────────────────── */
register_deactivation_hook(__FILE__, function () {
    delete_transient('geo_saas_jsonld');
    delete_transient('geo_saas_llmstxt');
    delete_transient('geo_saas_coaching');
    delete_transient('geo_saas_content_drafts');
    delete_transient('geo_saas_connector_manifest_checked');
    delete_transient('geo_saas_connector_receipt_lock');
    wp_clear_scheduled_hook('geo_saas_connector_retry_receipts');
    geo_saas_purge_page_cache();
});
