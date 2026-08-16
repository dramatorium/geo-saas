<?php
/**
 * Okami Content Studio — WordPress connector yüzeyi.
 *
 * İKİ AYRI YÜZEY, İKİ AYRI GÜVENLİK MODELİ:
 *
 *   1. REST uçları (okami/v1/*): Okami SUNUCUSU çağırıyor. Kimlik HMAC imzasıyla
 *      doğrulanıyor (paylaşılan sır + zaman penceresi + tek kullanımlık nonce).
 *      WordPress kullanıcı oturumu YOK.
 *
 *   2. Editör paneli: SİTE YÖNETİCİSİ kullanıyor. Kimlik WordPress oturumu,
 *      yetki `edit_post`, istek bütünlüğü nonce ile.
 *
 * ⚠️⚠️ İKİSİ KARIŞTIRILAMAZ. REST ucuna nonce koymak (sunucunun nonce'u yok)
 *    ya da editör ucunu HMAC ile korumak (tarayıcıda sır tutulamaz) çalışmaz.
 *
 * ⚠️⚠️ YAZI GÖVDESİNE DOKUNULMUYOR. Bu connector YALNIZ `_okami_` önekli SEO
 *    alanlarını yazıyor. `wp_posts` içeriğinin sahibi WordPress; onu uzaktan
 *    değiştirmek, editörde açık olan bir yazıyı kullanıcının altından
 *    değiştirmek demek olurdu.
 *
 * ⚠️⚠️ BAŞKA EKLENTİNİN VERİSİNE DOKUNULMUYOR. Çakışma TESPİT ediliyor ve
 *    KENDİ çıktımız susturuluyor; onların ayarı okunmuyor, silinmiyor,
 *    değiştirilmiyor.
 *
 * @package OkamiInjector
 */

defined('ABSPATH') || exit;

/** Okami Studio alanlarının post meta önekleri. */
const OKAMI_META_PREFIX = '_okami_';

/** Paylaşılan sırrın saklandığı ayar anahtarı (okami_ ad alanı). */
const OKAMI_SECRET_OPTION = 'okami_connector_secret';

/** Kabul edilen imza zaman penceresi (saniye). */
const OKAMI_TIMESTAMP_WINDOW = 300;

/** Kullanılmış nonce'ların saklandığı transient öneki. */
const OKAMI_NONCE_PREFIX = 'okami_nonce_';

/** Bu connector sürümü (makbuzda gider). */
const OKAMI_CONNECTOR_VERSION = '2.0.0';

/**
 * Diğer SEO eklentilerinin KAMUYA AÇIK wordpress.org dizin slug'ları.
 *
 * Bunlar herkese açık kayıt bilgisidir; hiçbir ürünün iç sabiti ya da özel
 * tanımlayıcısı değil. Yalnız "başka bir SEO katmanı aktif mi" sorusunu
 * yanıtlamak için kullanılıyor.
 */
function okami_known_seo_plugins() {
    return array(
        'wordpress-seo/wp-seo.php'                   => 'wordpress-seo',
        'seo-by-rank-math/rank-math.php'             => 'seo-by-rank-math',
        'all-in-one-seo-pack/all_in_one_seo_pack.php' => 'all-in-one-seo-pack',
        'wp-seopress/seopress.php'                   => 'wp-seopress',
        'autodescription/autodescription.php'        => 'autodescription',
        'squirrly-seo/squirrly.php'                  => 'squirrly-seo',
        'slim-seo/slim-seo.php'                      => 'slim-seo',
    );
}

/**
 * Aktif olan diğer SEO eklentilerini bulur.
 *
 * ⚠️ WordPress'in KENDİ genel API'si kullanılıyor (`is_plugin_active`).
 *    Başka bir ürünün iç sabitine ya da sınıfına bakmak kırılgandır ve o
 *    ürünün sürümü değişince sessizce bozulur.
 *
 * @return array Slug listesi.
 */
function okami_detect_seo_conflicts() {
    if (!function_exists('is_plugin_active')) {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
    }
    $found = array();
    foreach (okami_known_seo_plugins() as $file => $slug) {
        if (is_plugin_active($file)) {
            $found[] = $slug;
        }
    }
    return $found;
}

/**
 * Çakışma varken hangi çıktılarımızı DURDURUYORUZ.
 *
 * ⚠️ SESSİZ DAVRANMIYORUZ: bu liste hem sağlık yanıtında hem editör panelinde
 *    kullanıcıya gösteriliyor. "Neden başlığım değişmedi" sorusunun cevabı
 *    görünür olmalı.
 */
function okami_suppressed_outputs() {
    return okami_detect_seo_conflicts() ? array('title', 'description', 'canonical', 'og', 'twitter') : array();
}

/* ═══════════════════════ İmza doğrulama ═══════════════════════ */

/** Paylaşılan sır (Okami panelinden kopyalanıp ayarlara yapıştırılıyor). */
function okami_shared_secret() {
    $settings = get_option(OKAMI_SECRET_OPTION, '');
    return is_string($settings) ? trim($settings) : '';
}

/**
 * Nonce'u ATOMİK olarak tüketir.
 *
 * ⚠️ `get_transient` + `set_transient` sırası TOCTOU'ya açık ama WordPress'te
 *    kilit ilkeli tek yol `add_option` (autoload'suz) benzeri bir "yoksa yaz"
 *    davranışı. `wp_cache_add` / `add_option` başarısızsa nonce zaten var
 *    demektir. Burada `add_option` kullanılıyor çünkü nesne önbelleği olmayan
 *    kurulumlarda da atomik.
 *
 * @param string $nonce Tek kullanımlık değer.
 * @return bool true = ilk kez görüldü.
 */
function okami_consume_nonce($nonce) {
    $key = OKAMI_NONCE_PREFIX . md5($nonce);
    // add_option: anahtar VARSA false döner (atomik "yoksa yaz").
    $fresh = add_option($key, time(), '', 'no');
    if ($fresh) {
        // Süresi geçmiş nonce'ları fırsat buldukça temizle (ucuz, sınırlı).
        okami_gc_nonces();
    }
    return (bool) $fresh;
}

/** Süresi geçmiş nonce kayıtlarını siler (en fazla 50 tanesi). */
function okami_gc_nonces() {
    global $wpdb;
    $cutoff = time() - (OKAMI_TIMESTAMP_WINDOW * 2);
    $names  = $wpdb->get_col(
        $wpdb->prepare(
            "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s AND CAST(option_value AS UNSIGNED) < %d LIMIT 50",
            $wpdb->esc_like(OKAMI_NONCE_PREFIX) . '%',
            $cutoff
        )
    );
    foreach ((array) $names as $name) {
        delete_option($name);
    }
}

/**
 * Gelen isteğin imzasını doğrular.
 *
 * ÜÇ KORUMA BİRDEN: imza (değiştirme), zaman (eskitme), nonce (tekrar oynatma).
 *
 * @param WP_REST_Request $request İstek.
 * @param string          $manifest_hash Beklenen içerik özeti.
 * @return true|WP_Error
 */
function okami_verify_signature($request, $manifest_hash) {
    $secret = okami_shared_secret();
    if ($secret === '' || strlen($secret) < 32) {
        return new WP_Error('okami_not_configured', 'Okami baglantisi yapilandirilmamis.', array('status' => 403));
    }

    $timestamp = (int) $request->get_header('x-okami-timestamp');
    $nonce     = (string) $request->get_header('x-okami-nonce');
    $signature = (string) $request->get_header('x-okami-signature');
    $hash      = (string) $request->get_header('x-okami-hash');

    if (!$timestamp || $nonce === '' || $signature === '' || $hash === '') {
        return new WP_Error('okami_missing_headers', 'Imza basliklari eksik.', array('status' => 401));
    }

    // Özet İMZADAN ÖNCE karşılaştırılıyor: imza doğru olsa bile gövde
    // beklediğimiz içerik değilse istek bizim için anlamsız.
    if (!hash_equals($manifest_hash, $hash)) {
        return new WP_Error('okami_hash_mismatch', 'Icerik ozeti eslesmedi.', array('status' => 409));
    }

    if (abs(time() - $timestamp) > OKAMI_TIMESTAMP_WINDOW) {
        return new WP_Error('okami_stale', 'Istek zaman penceresi disinda.', array('status' => 401));
    }

    $canonical = implode("\n", array(
        'v1',
        (string) $request->get_param('tenantId'),
        (string) $request->get_param('documentId'),
        (string) $request->get_param('revisionId'),
        'WORDPRESS',
        $manifest_hash,
        (string) $timestamp,
        $nonce,
    ));
    $expected = hash_hmac('sha256', $canonical, $secret);

    // hash_equals: sabit zamanlı. `===` ile karşılaştırmak, farkın kaçıncı
    // bayta kadar tuttuğunu zamanlamayla ölçmeye izin verirdi.
    if (!hash_equals($expected, $signature)) {
        return new WP_Error('okami_bad_signature', 'Imza dogrulanamadi.', array('status' => 401));
    }

    // ⚠️ NONCE EN SONDA. Önce tüketseydik, imzası geçersiz bir istek geçerli
    //    bir nonce yakardı ve saldırgan meşru istekleri düşürebilirdi.
    if (!okami_consume_nonce($nonce)) {
        return new WP_Error('okami_replay', 'Bu istek daha once islendi.', array('status' => 409));
    }

    return true;
}

/** Okami'ye dönecek imzalı makbuz. */
function okami_sign_receipt($manifest_hash) {
    $secret    = okami_shared_secret();
    $timestamp = time();
    $nonce     = bin2hex(random_bytes(16));
    $canonical = implode("\n", array('receipt-v1', $manifest_hash, (string) $timestamp, $nonce));

    return array(
        'appliedHash'      => $manifest_hash,
        'appliedAt'        => gmdate('c', $timestamp),
        'nonce'            => $nonce,
        'signature'        => hash_hmac('sha256', $canonical, $secret),
        'connectorVersion' => OKAMI_CONNECTOR_VERSION,
    );
}

/* ═══════════════════════ Canlı SEO alanları ═══════════════════════ */

/** Okami'nin yazdığı alan adları (hepsi `_okami_` önekli). */
function okami_seo_fields() {
    return array('title', 'description', 'canonical', 'robots_index', 'robots_follow',
                 'og_title', 'og_description', 'og_image', 'twitter_card', 'schema', 'llms_txt');
}

/** Bir yazının Okami SEO alanlarını okur. */
function okami_get_seo($post_id) {
    $out = array();
    foreach (okami_seo_fields() as $field) {
        $value = get_post_meta($post_id, OKAMI_META_PREFIX . $field, true);
        $out[$field] = ($value === '') ? null : $value;
    }
    return $out;
}

/**
 * Okami SEO alanlarını yazar.
 *
 * ⚠️ ÖNCEKİ HAL `_okami_last_known_good` ALTINDA SAKLANIYOR. Geri alma
 *    sunucudan gelen manifestle çalışıyor ama site yöneticisi Okami'ye
 *    erişemediğinde de elinde bir geri dönüş noktası olmalı.
 */
function okami_apply_seo($post_id, $seo, $revision_id = null, $manifest_hash = null) {
    /* ⚠️⚠️ AYNI MANİFEST İKİNCİ KEZ GELİRSE GERİ DÖNÜŞ NOKTASI KORUNUYOR
       (08-17 hata düzeltmesi). Teslim yolunda dağıtık kilit yok: aynı
       (revision, hedef) için iki eşzamanlı istek TEK dağıtım kaydı açıyor
       (iyi) ama connector'ın `apply` ucunu İKİ KEZ çağırabiliyor. Her çağrı
       `last_known_good`u güncellediği için ikinci çağrıda o değer BİRİNCİ
       çağrının yazdığı YENİ hâl oluyordu: site üstündeki geri dönüş noktası
       yok oluyor ve "geri al" kullanıcıyı kötü içeriğe geri götürüyordu.
       Aynı şey ağ tekrarlarında ve kullanıcının çift tıklamasında da olur.
       ⚠️ Sunucu tarafına kilit koymak da mümkündü ama eklentiyi idempotent
          yapmak daha dayanıklı: hangi sebeple gelirse gelsin tekrar zararsız. */
    $onceki_hash = (string) get_post_meta($post_id, OKAMI_META_PREFIX . 'applied_hash', true);
    $ayni_manifest = $manifest_hash !== null && $manifest_hash !== '' && $onceki_hash === $manifest_hash;

    if (!$ayni_manifest) {
        $previous = okami_get_seo($post_id);
        update_post_meta($post_id, OKAMI_META_PREFIX . 'last_known_good', wp_json_encode($previous));
    }

    $map = array(
        'title'         => 'title',
        'description'   => 'description',
        'canonical'     => 'canonical',
        'robotsIndex'   => 'robots_index',
        'robotsFollow'  => 'robots_follow',
        'ogTitle'       => 'og_title',
        'ogDescription' => 'og_description',
        'ogImage'       => 'og_image',
        'twitterCard'   => 'twitter_card',
        'llmsTxt'       => 'llms_txt',
    );

    foreach ($map as $incoming => $meta) {
        if (!array_key_exists($incoming, $seo)) {
            continue;
        }
        $value = $seo[$incoming];
        if ($value === null || $value === '') {
            delete_post_meta($post_id, OKAMI_META_PREFIX . $meta);
            continue;
        }
        if (is_bool($value)) {
            update_post_meta($post_id, OKAMI_META_PREFIX . $meta, $value ? '1' : '0');
            continue;
        }
        // Adres alanlarında şema denetimi: javascript: gibi şemalar asla girmemeli.
        if (in_array($meta, array('canonical', 'og_image'), true)) {
            $clean = esc_url_raw((string) $value);
            if ($clean === '') {
                continue;
            }
            update_post_meta($post_id, OKAMI_META_PREFIX . $meta, $clean);
            continue;
        }
        update_post_meta($post_id, OKAMI_META_PREFIX . $meta, sanitize_text_field((string) $value));
    }

    // Schema: JSON olarak doğrulanıp saklanıyor. Geçersizse HİÇ YAZILMIYOR.
    if (array_key_exists('schema', $seo)) {
        if ($seo['schema'] === null || $seo['schema'] === '') {
            delete_post_meta($post_id, OKAMI_META_PREFIX . 'schema');
        } else {
            $decoded = is_string($seo['schema']) ? json_decode($seo['schema'], true) : $seo['schema'];
            if (is_array($decoded)) {
                update_post_meta($post_id, OKAMI_META_PREFIX . 'schema', wp_json_encode($decoded));
            }
        }
    }

    if ($revision_id) {
        update_post_meta($post_id, OKAMI_META_PREFIX . 'revision_id', sanitize_text_field((string) $revision_id));
    }
    update_post_meta($post_id, OKAMI_META_PREFIX . 'applied_at', gmdate('c'));
    if ($manifest_hash !== null && $manifest_hash !== '') {
        update_post_meta($post_id, OKAMI_META_PREFIX . 'applied_hash', sanitize_text_field((string) $manifest_hash));
    }
}

/* ═══════════════════════ REST uçları (Okami sunucusu çağırır) ═══════════════════════ */

add_action('rest_api_init', function () {
    register_rest_route('okami/v1', '/health', array(
        'methods'             => 'GET',
        'callback'            => 'okami_rest_health',
        // ⚠️ Sağlık ucu SİTE YÖNETİCİSİ kimliğiyle çağrılıyor (application
        //    password). İmza gerektirmiyor çünkü hiçbir şey DEĞİŞTİRMİYOR.
        'permission_callback' => function () {
            return current_user_can('manage_options');
        },
    ));

    register_rest_route('okami/v1', '/apply', array(
        'methods'             => 'POST',
        'callback'            => 'okami_rest_apply',
        'permission_callback' => function () {
            return current_user_can('edit_posts');
        },
    ));

    register_rest_route('okami/v1', '/rollback', array(
        'methods'             => 'POST',
        'callback'            => 'okami_rest_rollback',
        'permission_callback' => function () {
            return current_user_can('edit_posts');
        },
    ));
});

/** Bağlantı ve çakışma durumu. */
function okami_rest_health() {
    $conflicts = okami_detect_seo_conflicts();
    return new WP_REST_Response(array(
        'ok'         => true,
        'version'    => OKAMI_CONNECTOR_VERSION,
        'configured' => okami_shared_secret() !== '',
        'conflicts'  => $conflicts,
        'suppressed' => okami_suppressed_outputs(),
        'wp'         => get_bloginfo('version'),
    ), 200);
}

/** Onaylanmış revision'ı uygular ve imzalı makbuz döner. */
function okami_rest_apply($request) {
    $post_id       = (int) $request->get_param('postId');
    $manifest_hash = (string) $request->get_param('manifestHash');
    $seo           = $request->get_param('seo');

    if (!$post_id || !get_post($post_id)) {
        return new WP_Error('okami_no_post', 'Yazi bulunamadi.', array('status' => 404));
    }
    // ⚠️ YETKİ YAZI BAZINDA da denetleniyor: rota kapısı `edit_posts` genel
    //    yetkisine bakıyor, bu satır O YAZIYA yetkiyi soruyor.
    if (!current_user_can('edit_post', $post_id)) {
        return new WP_Error('okami_forbidden', 'Bu yaziyi duzenleme yetkiniz yok.', array('status' => 403));
    }
    if (!is_array($seo)) {
        return new WP_Error('okami_bad_payload', 'Gecersiz icerik.', array('status' => 400));
    }

    $verified = okami_verify_signature($request, $manifest_hash);
    if (is_wp_error($verified)) {
        return $verified;
    }

    okami_apply_seo($post_id, $seo, $request->get_param('revisionId'), $manifest_hash);
    geo_saas_purge_page_cache();

    return new WP_REST_Response(array(
        'ok'        => true,
        'receipt'   => okami_sign_receipt($manifest_hash),
        'conflicts' => okami_detect_seo_conflicts(),
    ), 200);
}

/** Bilinen iyi hale döner. */
function okami_rest_rollback($request) {
    $post_id       = (int) $request->get_param('postId');
    $manifest_hash = (string) $request->get_param('manifestHash');

    if (!$post_id || !get_post($post_id)) {
        return new WP_Error('okami_no_post', 'Yazi bulunamadi.', array('status' => 404));
    }
    if (!current_user_can('edit_post', $post_id)) {
        return new WP_Error('okami_forbidden', 'Bu yaziyi duzenleme yetkiniz yok.', array('status' => 403));
    }

    $verified = okami_verify_signature($request, $manifest_hash);
    if (is_wp_error($verified)) {
        return $verified;
    }

    $raw = get_post_meta($post_id, OKAMI_META_PREFIX . 'last_known_good', true);
    $previous = $raw ? json_decode($raw, true) : null;
    if (!is_array($previous)) {
        return new WP_Error('okami_no_lkg', 'Geri donulecek bilinen iyi hal yok.', array('status' => 409));
    }

    foreach (okami_seo_fields() as $field) {
        $value = isset($previous[$field]) ? $previous[$field] : null;
        if ($value === null || $value === '') {
            delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
        } else {
            update_post_meta($post_id, OKAMI_META_PREFIX . $field, $value);
        }
    }
    update_post_meta($post_id, OKAMI_META_PREFIX . 'rolled_back_at', gmdate('c'));
    geo_saas_purge_page_cache();

    return new WP_REST_Response(array('ok' => true, 'receipt' => okami_sign_receipt($manifest_hash)), 200);
}

/* ═══════════════════════ Ön yüz çıktısı ═══════════════════════ */

/**
 * Okami SEO alanlarını `<head>`e basar.
 *
 * ⚠️⚠️ ÇAKIŞMA VARSA HİÇBİR ŞEY BASILMIYOR. İki title, iki canonical ya da iki
 *    açıklama, hiç basmamaktan KÖTÜDÜR: arama motoru hangisini okuyacağını
 *    kendi seçer ve sonuç öngörülemez olur. Diğer eklentinin verisine
 *    dokunmuyoruz, yalnız KENDİ çıktımızı susturuyoruz.
 */
add_action('wp_head', function () {
    if (!is_singular()) {
        return;
    }
    if (okami_detect_seo_conflicts()) {
        // Yöneticiye görünür bir iz bırak (kaynak kodda), ziyaretçiye görünmez.
        echo "\n<!-- Okami: baska bir SEO eklentisi aktif; yinelenen etiket uretilmedi. -->\n";
        return;
    }

    $post_id = get_queried_object_id();
    if (!$post_id) {
        return;
    }
    $seo = okami_get_seo($post_id);

    if (!empty($seo['description'])) {
        echo '<meta name="description" content="' . esc_attr($seo['description']) . '">' . "\n";
    }
    if (!empty($seo['canonical'])) {
        echo '<link rel="canonical" href="' . esc_url($seo['canonical']) . '">' . "\n";
    }
    if ($seo['robots_index'] !== null || $seo['robots_follow'] !== null) {
        $index  = ($seo['robots_index'] === '0') ? 'noindex' : 'index';
        $follow = ($seo['robots_follow'] === '0') ? 'nofollow' : 'follow';
        echo '<meta name="robots" content="' . esc_attr($index . ', ' . $follow) . '">' . "\n";
    }
    foreach (array('og_title' => 'og:title', 'og_description' => 'og:description') as $meta => $property) {
        if (!empty($seo[$meta])) {
            echo '<meta property="' . esc_attr($property) . '" content="' . esc_attr($seo[$meta]) . '">' . "\n";
        }
    }
    if (!empty($seo['og_image'])) {
        echo '<meta property="og:image" content="' . esc_url($seo['og_image']) . '">' . "\n";
    }
    if (!empty($seo['twitter_card'])) {
        echo '<meta name="twitter:card" content="' . esc_attr($seo['twitter_card']) . '">' . "\n";
    }
    if (!empty($seo['schema'])) {
        $decoded = json_decode($seo['schema'], true);
        if (is_array($decoded)) {
            /* ⚠️ `</script>` KIRILIYOR: kırılmazsa script etiketi erken kapanır
               ve kalan JSON sayfaya HTML olarak düşer (JSON-LD üzerinden
               XSS'in klasik yolu). `wp_json_encode` + JSON_HEX_TAG bunu
               kökten kapatıyor. */
            echo '<script type="application/ld+json">'
               . wp_json_encode($decoded, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
               . '</script>' . "\n";
        }
    }
}, 5);

/**
 * Başlığı değiştirir (yalnız çakışma yokken).
 * `pre_get_document_title` teması ne olursa olsun kazanır.
 */
add_filter('pre_get_document_title', function ($title) {
    if (!is_singular() || okami_detect_seo_conflicts()) {
        return $title;
    }
    $custom = get_post_meta(get_queried_object_id(), OKAMI_META_PREFIX . 'title', true);
    return $custom !== '' ? $custom : $title;
});

/* ═══════════════════════ Editör paneli ═══════════════════════ */

add_action('add_meta_boxes', function () {
    foreach (array('post', 'page') as $type) {
        add_meta_box(
            'okami_studio_box',
            'Okami Content Studio',
            'okami_studio_metabox',
            $type,
            'normal',
            'high'
        );
    }
});

/**
 * Editör paneli.
 *
 * ⚠️ GUTENBERG VE KLASİK EDİTÖRDE ÇALIŞIYOR. `add_meta_box` her ikisinde de
 *    render ediliyor (Gutenberg klasik meta kutularını alt bölümde gösterir).
 *    Blok editörü için ayrı bir React paneli YAZILMADI, bilerek: aynı işlevi
 *    iki kez uygulamak iki kez bakım demek ve meta kutusu her iki editörde de
 *    tek kaynaktan çalışıyor.
 *
 * ⚠️ DÜZEN HİÇBİR ÜRÜNÜN ARAYÜZÜNÜ TAKLİT ETMİYOR: WordPress'in kendi
 *    `form-table` kalıbı kullanılıyor.
 */
function okami_studio_metabox($post) {
    wp_nonce_field('okami_studio_save', 'okami_studio_nonce');
    $seo       = okami_get_seo($post->ID);
    $conflicts = okami_detect_seo_conflicts();
    $revision  = get_post_meta($post->ID, OKAMI_META_PREFIX . 'revision_id', true);
    $applied   = get_post_meta($post->ID, OKAMI_META_PREFIX . 'applied_at', true);
    $lkg       = get_post_meta($post->ID, OKAMI_META_PREFIX . 'last_known_good', true);

    if ($conflicts) {
        echo '<div class="notice notice-warning inline"><p><strong>Baska bir SEO eklentisi aktif: '
            . esc_html(implode(', ', $conflicts))
            . '</strong><br>Yinelenen etiket uretmemek icin Okami su ciktilari DURDURDU: '
            . esc_html(implode(', ', okami_suppressed_outputs()))
            . '. Diger eklentinin verisine dokunulmadi.</p></div>';
    }

    echo '<p class="description">Bu alanlar sitenizde yayimlanan SEO etiketleridir. '
        . 'Okami panelinden gelen onayli revisionlar da buraya yazilir.</p>';

    echo '<table class="form-table" role="presentation"><tbody>';

    $rows = array(
        'title'       => array('Arama basligi', 'text', 'Arama sonucunda gorunen baslik.'),
        'description' => array('Meta aciklamasi', 'textarea', 'Arama sonucundaki iki satirlik ozet.'),
        'canonical'   => array('Kanonik adres', 'url', 'Ayni icerik birden fazla adreste varsa asil olan.'),
        'og_title'    => array('Paylasim basligi', 'text', 'Sosyal medyada paylasilinca gorunen baslik.'),
        'og_description' => array('Paylasim aciklamasi', 'textarea', ''),
        'og_image'    => array('Paylasim gorseli', 'url', ''),
    );

    foreach ($rows as $field => $meta) {
        list($label, $type, $help) = $meta;
        $value = $seo[$field] === null ? '' : $seo[$field];
        $id    = 'okami_' . $field;
        echo '<tr><th scope="row"><label for="' . esc_attr($id) . '">' . esc_html($label) . '</label></th><td>';
        if ($type === 'textarea') {
            echo '<textarea id="' . esc_attr($id) . '" name="' . esc_attr($id) . '" rows="2" class="large-text">'
                . esc_textarea($value) . '</textarea>';
        } else {
            echo '<input type="' . esc_attr($type === 'url' ? 'url' : 'text') . '" id="' . esc_attr($id) . '" name="'
                . esc_attr($id) . '" value="' . esc_attr($value) . '" class="large-text">';
        }
        if ($help) {
            echo '<p class="description">' . esc_html($help) . '</p>';
        }
        echo '</td></tr>';
    }

    // Robots
    echo '<tr><th scope="row">Arama motorlari</th><td>';
    echo '<label><input type="checkbox" name="okami_robots_index" value="1" '
        . checked($seo['robots_index'] !== '0', true, false) . '> Dizine alinsin (index)</label><br>';
    echo '<label><input type="checkbox" name="okami_robots_follow" value="1" '
        . checked($seo['robots_follow'] !== '0', true, false) . '> Baglantilar izlensin (follow)</label>';
    echo '</td></tr>';

    echo '</tbody></table>';

    // Durum bloğu: revision + uygulama + geri dönüş noktası AYRI AYRI.
    echo '<h4>Okami durumu</h4><ul style="margin-left:1em; list-style:disc">';
    echo '<li>Baglanti: ' . (okami_shared_secret() !== '' ? 'yapilandirildi' : '<strong>yapilandirilmadi</strong>') . '</li>';
    echo '<li>Son uygulanan revision: ' . ($revision ? esc_html($revision) : 'yok') . '</li>';
    echo '<li>Son uygulama zamani: ' . ($applied ? esc_html($applied) : 'yok') . '</li>';
    echo '<li>Geri donus noktasi: ' . ($lkg ? 'var' : 'yok') . '</li>';
    echo '</ul>';
    echo '<p class="description">Bu alanlari burada duzenlemek Okami panelindeki revision gecmisini '
        . 'DEGISTIRMEZ; buradaki degisiklik yalnizca bu sitede gecerlidir.</p>';

    /* ── Eylemler ──────────────────────────────────────────────────────
     * ⚠️ YEREL OLAN VE OLMAYAN AYRILDI. Geri alma burada gercekten calisiyor
     *    (last-known-good sitede duruyor). Analiz, AI uretimi ve revision
     *    onayi Okami tarafinda; onlari burada taklit etmek yerine PANELE
     *    yonlendiriyoruz. Calismayan bir dugme koymak, calisiyormus gibi
     *    gorunen bir dugmeden daha durust.
     */
    $settings   = get_option(GEO_SAAS_OPTION, array());
    $tenant_id  = is_array($settings) && !empty($settings['tenant_id']) ? $settings['tenant_id'] : '';
    $panel_base = 'https://www.okamihub.com/studio';

    echo '<h4>Islemler</h4>';
    echo '<p>';
    echo '<button type="button" class="button" data-okami-action="diff">Once/sonra farkini goster</button> ';
    if ($lkg) {
        echo '<button type="button" class="button" data-okami-action="rollback">Onceki hale don</button> ';
    } else {
        echo '<button type="button" class="button" disabled title="Bu sayfa icin henuz kayitli bir onceki hal yok.">Onceki hale don</button> ';
    }
    echo '</p>';

    echo '<p class="description">Analiz calistirma, AI onerisi uretme ve revision onayi Okami panelinde yapilir. '
        . 'Bu ekranda taklit edilmiyor, cunku onaylanan icerigin kaydi tek yerde tutulmak zorunda.</p>';
    echo '<p><a class="button button-secondary" target="_blank" rel="noopener noreferrer" href="'
        . esc_url($panel_base . ($tenant_id ? '?site=' . rawurlencode($tenant_id) : ''))
        . '">Okami Studio panelini ac</a></p>';

    echo '<div id="okami-studio-sonuc" style="margin-top:8px"></div>';
}

/**
 * Editör panelini kaydeder.
 *
 * ⚠️ NONCE + YETKİ + AUTOSAVE kapıları birlikte. Üçünden biri eksikse bu
 *    handler bir CSRF yüzeyine dönüşür.
 */
add_action('save_post', function ($post_id) {
    if (!isset($_POST['okami_studio_nonce'])
        || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['okami_studio_nonce'])), 'okami_studio_save')) {
        return;
    }
    if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
        return;
    }
    if (!current_user_can('edit_post', $post_id)) {
        return;
    }

    $text_fields = array('title', 'description', 'og_title', 'og_description');
    foreach ($text_fields as $field) {
        $key = 'okami_' . $field;
        if (!isset($_POST[$key])) {
            continue;
        }
        $value = sanitize_text_field(wp_unslash($_POST[$key]));
        if ($value === '') {
            delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
        } else {
            update_post_meta($post_id, OKAMI_META_PREFIX . $field, $value);
        }
    }

    foreach (array('canonical', 'og_image') as $field) {
        $key = 'okami_' . $field;
        if (!isset($_POST[$key])) {
            continue;
        }
        $value = esc_url_raw(wp_unslash($_POST[$key]));
        if ($value === '') {
            delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
        } else {
            update_post_meta($post_id, OKAMI_META_PREFIX . $field, $value);
        }
    }

    // Onay kutuları: gönderilmemişse KAPALI demektir.
    update_post_meta($post_id, OKAMI_META_PREFIX . 'robots_index', isset($_POST['okami_robots_index']) ? '1' : '0');
    update_post_meta($post_id, OKAMI_META_PREFIX . 'robots_follow', isset($_POST['okami_robots_follow']) ? '1' : '0');

    geo_saas_purge_page_cache();
});

/* ═══════════════════════ Editör eylemleri (AJAX) ═══════════════════════
 *
 * ⚠️⚠️ BU UÇLAR SİTE YÖNETİCİSİ İÇİN, OKAMI SUNUCUSU İÇİN DEĞİL. Kimlik
 *    WordPress oturumu, yetki `edit_post`, istek bütünlüğü nonce. HMAC YOK
 *    çünkü tarayıcıda paylaşılan sır tutulamaz.
 *
 * ⚠️⚠️ EKLENTİ OKAMI'YE KENDİ ADINA KONUŞUYOR. Okami tarafı bu istekleri
 *    Application Password ile değil, sitenin `siteUrl`si üzerinden tanıyor;
 *    yani eklentinin Okami'ye giden bir yolu YOK. Bu yüzden analiz/onay/geri
 *    alma eylemleri Okami PANELİNE YÖNLENDİRME olarak sunuluyor, sahte bir
 *    "burada da yapabilirsiniz" hissi verilmiyor.
 *
 *    Uygulanan tek YEREL eylem geri almadır: last-known-good zaten sitede
 *    duruyor ve Okami'ye hiç gitmeden uygulanabilir. Bir müşteri Okami'ye
 *    erişemediğinde (abonelik bitti, ağ koptu) sayfasını eski haline
 *    döndürebilmeli; bunu Okami'ye bağımlı kılmak müşteriyi kilitlerdi.
 */

add_action('wp_ajax_okami_studio_action', 'okami_ajax_studio_action');

/** Editör panelindeki eylemleri karşılar. */
function okami_ajax_studio_action() {
    check_ajax_referer('okami_studio_action', 'nonce');

    $post_id = isset($_POST['post_id']) ? (int) $_POST['post_id'] : 0;
    $action  = isset($_POST['okami_action']) ? sanitize_key(wp_unslash($_POST['okami_action'])) : '';

    if (!$post_id || !get_post($post_id)) {
        wp_send_json_error(array('message' => 'Yazi bulunamadi.'), 404);
    }
    if (!current_user_can('edit_post', $post_id)) {
        wp_send_json_error(array('message' => 'Bu yaziyi duzenleme yetkiniz yok.'), 403);
    }

    if ($action === 'rollback') {
        $raw      = get_post_meta($post_id, OKAMI_META_PREFIX . 'last_known_good', true);
        $previous = $raw ? json_decode($raw, true) : null;
        if (!is_array($previous)) {
            wp_send_json_error(array('message' => 'Geri donulecek bilinen iyi hal yok.'), 409);
        }
        foreach (okami_seo_fields() as $field) {
            $value = isset($previous[$field]) ? $previous[$field] : null;
            if ($value === null || $value === '') {
                delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
            } else {
                update_post_meta($post_id, OKAMI_META_PREFIX . $field, $value);
            }
        }
        update_post_meta($post_id, OKAMI_META_PREFIX . 'rolled_back_at', gmdate('c'));
        geo_saas_purge_page_cache();
        wp_send_json_success(array('message' => 'Onceki hale donuldu. Sayfayi yenileyin.'));
    }

    if ($action === 'diff') {
        $raw      = get_post_meta($post_id, OKAMI_META_PREFIX . 'last_known_good', true);
        $previous = $raw ? json_decode($raw, true) : array();
        $current  = okami_get_seo($post_id);
        $changes  = array();
        foreach (okami_seo_fields() as $field) {
            $before = isset($previous[$field]) ? $previous[$field] : null;
            $after  = isset($current[$field]) ? $current[$field] : null;
            if ($before !== $after) {
                $changes[] = array(
                    'field'  => $field,
                    'before' => $before === null ? '' : (string) $before,
                    'after'  => $after === null ? '' : (string) $after,
                );
            }
        }
        wp_send_json_success(array('changes' => $changes));
    }

    wp_send_json_error(array('message' => 'Bilinmeyen islem.'), 400);
}

/** Editör panelinin betiğini yükler (yalnız yazı düzenleme ekranlarında). */
add_action('admin_enqueue_scripts', function ($hook) {
    if ($hook !== 'post.php' && $hook !== 'post-new.php') {
        return;
    }
    $post = get_post();
    if (!$post) {
        return;
    }

    // ⚠️ Ayrı .js dosyası YOK, bilerek: tek bir küçük betik için pakete dosya
    //    eklemek yerine satır içi kayıt yapılıyor. `wp_add_inline_script` bir
    //    tutamağa bağlanmak zorunda; `jquery` yerine boş bir tutamak
    //    kaydediyoruz ki jQuery bağımlılığı doğmasın.
    wp_register_script('okami-studio-editor', '', array(), OKAMI_CONNECTOR_VERSION, true);
    wp_enqueue_script('okami-studio-editor');
    wp_localize_script('okami-studio-editor', 'okamiStudio', array(
        'ajaxUrl' => admin_url('admin-ajax.php'),
        'nonce'   => wp_create_nonce('okami_studio_action'),
        'postId'  => $post->ID,
    ));
    wp_add_inline_script('okami-studio-editor', okami_editor_script());
});

/** Editör panelinin istemci betiği. */
function okami_editor_script() {
    return <<<'JS'
(function () {
  function el(id) { return document.getElementById(id); }

  function post(action) {
    var body = new URLSearchParams();
    body.set('action', 'okami_studio_action');
    body.set('okami_action', action);
    body.set('nonce', window.okamiStudio.nonce);
    body.set('post_id', window.okamiStudio.postId);
    return fetch(window.okamiStudio.ajaxUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }).then(function (r) { return r.json(); });
  }

  function yaz(html) {
    var kutu = el('okami-studio-sonuc');
    if (kutu) kutu.innerHTML = html;
  }

  function kacis(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-okami-action]') : null;
    if (!btn) return;
    e.preventDefault();
    var action = btn.getAttribute('data-okami-action');

    if (action === 'rollback') {
      if (!window.confirm('Bu sayfanin SEO alanlari onceki haline dondurulecek. Devam edilsin mi?')) return;
    }

    yaz('<p>Calisiyor...</p>');
    post(action).then(function (res) {
      if (!res || !res.success) {
        yaz('<p style="color:#b32d2e">' + kacis((res && res.data && res.data.message) || 'Islem basarisiz.') + '</p>');
        return;
      }
      if (action === 'diff') {
        var c = res.data.changes || [];
        if (!c.length) { yaz('<p>Onceki kayitli hale gore fark yok.</p>'); return; }
        var satirlar = c.map(function (x) {
          return '<tr><td><code>' + kacis(x.field) + '</code></td>'
               + '<td style="color:#b32d2e">' + kacis(x.before || '(bos)') + '</td>'
               + '<td style="color:#1a7f37">' + kacis(x.after || '(bos)') + '</td></tr>';
        }).join('');
        yaz('<table class="widefat striped"><thead><tr><th>Alan</th><th>Once</th><th>Sonra</th></tr></thead><tbody>'
          + satirlar + '</tbody></table>');
        return;
      }
      yaz('<p style="color:#1a7f37">' + kacis(res.data.message || 'Tamamlandi.') + '</p>');
    }).catch(function () {
      yaz('<p style="color:#b32d2e">Baglanti hatasi.</p>');
    });
  });
})();
JS;
}

/* Kaldırma temizliği: Okami alanları taşınabilir kalsın diye SİLİNMİYOR.
   Kullanıcı isterse dışa aktarabilir; sessizce silmek "kilitlenme yok" sözünü
   bozar. Tam temizlik `uninstall.php` işidir ve orada kullanıcı onayı vardır. */
