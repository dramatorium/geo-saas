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

/**
 * Bu connector sürümü (makbuzda gider).
 *
 * ⚠️ 2.1.0'da DEĞİŞEN DAVRANIŞ: geri alma artık GELEN manifestin `seo` bloğunu
 *    uyguluyor (yerel `last_known_good` yalnız manifest gelmediğinde, çevrimdışı
 *    kurtarma olarak). Makbuz da hangi kaynağın uygulandığını söylüyor.
 *    Sunucu bu sürümü `receipt.connectorVersion` alanında kaydediyor, yani
 *    hangi sitenin manifest tabanlı geri almayı yapabildiği ÖLÇÜLEBİLİR.
 */
const OKAMI_CONNECTOR_VERSION = '2.1.0';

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

/**
 * Okami'ye dönecek imzalı makbuz.
 *
 * ⚠️⚠️ TEMEL KANONİK DİZE DEĞİŞMEDİ (`receipt-v1\n<hash>\n<ts>\n<nonce>`).
 *    Node tarafı aynı dizeyi yeniden hesaplıyor
 *    (`services/connectors/manifest.js` → `verifyReceipt`). Makbuza ALAN
 *    eklemek serbest, KANONİK DİZEYE eklemek değil: eklenseydi iki dil ayrışır
 *    ve her teslim `signature_mismatch` ile düşerdi.
 *
 * ⚠️⚠️ NE UYGULANDIĞI AYRICA VE İMZALI BİLDİRİLİYOR (08-19 düzeltmesi).
 *    `appliedHash` protokol gereği manifest özetidir; tek başına "bu içeriği
 *    gerçekten sizin sisteminiz mi uyguladı" sorusuna cevap vermez, çünkü
 *    geri alma yolunda uygulanan şey sitenin YEREL kopyası da olabiliyor.
 *    `appliedSource` hangi kaynağın uygulandığını, `appliedContentHash`
 *    işlemden SONRAKİ canlı alanların özetini söyler.
 *
 * ⚠️ İMZASIZ ALAN, DENETİM ALANI DEĞİLDİR: yol üstünde değiştirilebilir ve
 *    yine güvenilmez bir cevap verir. Bu yüzden ikinci bir imza
 *    (`contentSignature`) var ve AYNI timestamp + nonce ile hesaplanıyor,
 *    yani bu alanlar bu makbuza bağlı, başka bir makbuza taşınamaz.
 *
 * @param string      $manifest_hash        Manifest özeti (protokol alanı).
 * @param string|null $applied_source       'manifest' | 'last_known_good'
 * @param string|null $applied_content_hash İşlem sonrası canlı alan özeti.
 */
function okami_sign_receipt($manifest_hash, $applied_source = null, $applied_content_hash = null) {
    $secret    = okami_shared_secret();
    $timestamp = time();
    $nonce     = bin2hex(random_bytes(16));
    $canonical = implode("\n", array('receipt-v1', $manifest_hash, (string) $timestamp, $nonce));

    $receipt = array(
        'appliedHash'      => $manifest_hash,
        'appliedAt'        => gmdate('c', $timestamp),
        'nonce'            => $nonce,
        'signature'        => hash_hmac('sha256', $canonical, $secret),
        'connectorVersion' => OKAMI_CONNECTOR_VERSION,
    );

    if ($applied_source !== null) {
        $receipt['appliedSource']      = $applied_source;
        $receipt['appliedContentHash'] = (string) $applied_content_hash;
        $receipt['contentSignature']   = hash_hmac('sha256', implode("\n", array(
            'receipt-content-v1',
            $manifest_hash,
            $applied_source,
            (string) $applied_content_hash,
            (string) $timestamp,
            $nonce,
        )), $secret);
    }

    return $receipt;
}

/* ═══════════════════════ Canlı SEO alanları ═══════════════════════ */

/** Okami'nin yazdığı alan adları (hepsi `_okami_` önekli). */
function okami_seo_fields() {
    return array('title', 'description', 'canonical', 'robots_index', 'robots_follow',
                 'og_title', 'og_description', 'og_image', 'twitter_card', 'schema', 'llms_txt');
}

/**
 * Post meta'ya SLASH-GÜVENLİ yazar.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). `update_post_meta` -> `update_metadata`
 *    değeri `wp_unslash()`ten geçiriyor, yani gelen dizedeki TÜM ters bölüler
 *    siliniyor. `wp_json_encode` ise Türkçe karakterleri `\u00d6` biçiminde,
 *    tırnakları `\"` biçiminde kaçışlıyor. İkisi arka arkaya gelince
 *    veritabanına `u00d6z u00c7agri` yazılıyordu; bir alan değeri çift tırnak
 *    içeriyorsa JSON KOMPLE bozuluyor, `json_decode` null dönüyor ve schema
 *    bloğu müşterinin sayfasına SESSİZCE hiç basılmıyordu. Ürünün sattığı ana
 *    çıktı tam olarak o blok.
 * ⚠️ BAYRAKLAR TEK BAŞINA YETMEZ. `JSON_UNESCAPED_UNICODE |
 *    JSON_UNESCAPED_SLASHES` `\u00d6` ve `\/` üretimini durduruyor ama `\n`,
 *    `\"` ve `\\` hâlâ üretiliyor; kaydeden taraf `wp_slash` yapmak ZORUNDA.
 *    Bu, WordPress'in belgelenmiş sözleşmesi: meta API'sine SLASHED veri gider.
 * ⚠️ `wp_json_encode` başarısız olursa (geçersiz UTF-8) `false` döner; o hâlde
 *    HİÇ YAZMIYORUZ: meta API'sine `false` geçmek boş dize yazar ve "alan var
 *    ama boş" gibi üçüncü bir durum üretirdi.
 *
 * ⚠️⚠️ ÖNEK YARDIMCININ İÇİNDE, BİLEREK. Çağıran yalnız ALAN ADI veriyor
 *    ('schema', 'last_known_good'), önek burada ekleniyor. İki kazancı var:
 *    (1) bu yazma yolu `_okami_` ad alanının DIŞINA çıkamaz, yani başka bir SEO
 *    eklentisinin meta'sını ezmek yapısal olarak imkânsız; (2) mevcut nöbetçi
 *    (`test/studio-arayuz-wp.test.js` "ÇAKIŞMA: diğer eklentinin verisi
 *    SİLİNMİYOR") her `update_post_meta` çağrısının ikinci argümanında
 *    `OKAMI_META_PREFIX` arıyor, önek çağırana bırakılsaydı o nöbetçi
 *    yardımcıyı "önek dışı yazma" sanıp haklı olarak öterdi.
 *
 * @return bool Yazıldıysa true.
 */
function okami_json_meta_yaz($post_id, $alan, $value) {
    $json = wp_json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($json)) {
        return false;
    }
    update_post_meta($post_id, OKAMI_META_PREFIX . $alan, wp_slash($json));
    return true;
}

/**
 * Düz metin alanını SLASH-GÜVENLİ yazar.
 *
 * ⚠️ Aynı `wp_unslash` sözleşmesi JSON olmayan alanlar için de geçerli:
 *    içinde ters bölü geçen bir başlık (`C:\Users\...` gibi bir yol ya da
 *    kaçışlı bir tırnak) sessizce bozulurdu. `wp_slash` + `wp_unslash` çifti
 *    bu değerlerde kimlik fonksiyonudur, yani zararsız.
 */
function okami_meta_yaz($post_id, $alan, $value) {
    update_post_meta($post_id, OKAMI_META_PREFIX . $alan, wp_slash($value));
}

/**
 * Geri dönüş noktasını (last-known-good) OKUR ve GERÇEKTEN kullanılabilir mi
 * söyler.
 *
 * ⚠️⚠️ TEK OKUMA YOLU. Eskiden dört yer ayrı ayrı okuyordu ve meta kutusu ham
 *    dizeye bakıp "Geri donus noktasi: var" yazıyor, düğmeyi aktif
 *    gösteriyordu; oysa AJAX ve REST uçları `json_decode` sonucuna bakıyordu.
 *    Bozuk (slash'ları silinmiş) bir yedekte kullanıcı çalışmayan bir düğmeye
 *    basıp 409 alıyordu. Gösterge, uygulayan kodun baktığı şeye bakmalı.
 *
 * @return array|null Çözülemezse null.
 */
function okami_read_last_known_good($post_id) {
    $raw = get_post_meta($post_id, OKAMI_META_PREFIX . 'last_known_good', true);
    if (!is_string($raw) || $raw === '') {
        return null;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : null;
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
 * UYGULANAN canlı alanların özeti (makbuzda gider).
 *
 * ⚠️ JSON KULLANILMIYOR. PHP ve JS `json_encode` kaçış kuralları ayrışıyor
 *    (unicode, eğik çizgi) ve bu depoda tam bu yüzden ayrı bir kanonik-JSON
 *    uygulaması yazılmak zorunda kalındı
 *    (`includes/connector-v2/class-okami-connector-client.php`). Burada
 *    UZUNLUK ÖNEKLİ düz bir kodlama var: `alan:baytUzunlugu:degeri`. Ayırıcı
 *    belirsizliği yok (llms.txt değerinin içinde satır sonu olabilir) ve iki
 *    dilde de aynı biçimde üretilebilir (JS karşılığı `Buffer.byteLength`).
 * ⚠️ Alanlar ADA GÖRE sıralanıyor: sıra sabit olmasa aynı içerik iki farklı
 *    özet üretirdi.
 */
function okami_state_hash($post_id) {
    $seo = okami_get_seo($post_id);
    ksort($seo);
    $parcalar = array();
    foreach ($seo as $alan => $deger) {
        $ham        = ($deger === null) ? '' : (string) $deger;
        $parcalar[] = $alan . ':' . strlen($ham) . ':' . $ham;
    }
    return hash('sha256', implode("\n", $parcalar));
}

/**
 * Gelen SEO gövdesindeki alan adları → bizim iç alan adlarımız.
 *
 * ⚠️⚠️ İKİ AYRI ŞEKİL GELİYOR ve ikisi de meşru:
 *      · üst düzey `seo` bloğu (`services/connectors/wordpressConnector.js`
 *        → `buildOkamiMeta`): description / canonical / ogImage / schema
 *      · manifest içindeki `seo` bloğu (`services/studio/seoShape.js`
 *        → `normalizeSeo`): metaDescription / canonicalUrl / ogImageUrl /
 *        schemaJson
 *      Aynı alanın iki adı var; tek bir sözlük tutmak, iki ayrı yazma yolu
 *      tutmaktan güvenli (bu depoda ikiz kopyaların ayrışması ölçülmüş bir
 *      hata sınıfı).
 * ⚠️ SIRA ÖNEMLİ: ilk eşleşen alias kazanır. İkisi birden gelirse üst düzey
 *    (connector'ın gönderdiği) ad öncelikli; karar deterministik olmalı.
 */
function okami_seo_incoming_aliases() {
    return array(
        'title'          => array('title'),
        'description'    => array('description', 'metaDescription'),
        'canonical'      => array('canonical', 'canonicalUrl'),
        'robots_index'   => array('robotsIndex'),
        'robots_follow'  => array('robotsFollow'),
        'og_title'       => array('ogTitle'),
        'og_description' => array('ogDescription'),
        'og_image'       => array('ogImage', 'ogImageUrl'),
        'twitter_card'   => array('twitterCard'),
        'schema'         => array('schema', 'schemaJson'),
        'llms_txt'       => array('llmsTxt'),
    );
}

/**
 * Gelen SEO gövdesini iç alan adlarına indirger.
 *
 * ⚠️ OLMAYAN ANAHTAR EKLENMİYOR (null'a çevrilmiyor): "gönderilmedi" ile
 *    "boşalt" farklı iki niyet ve yazma tarafı bu farkı kullanıyor.
 *
 * @return array|null Dizi değilse null.
 */
function okami_normalize_incoming_seo($seo) {
    if (!is_array($seo)) {
        return null;
    }
    $out = array();
    foreach (okami_seo_incoming_aliases() as $meta => $aliases) {
        foreach ($aliases as $alias) {
            if (array_key_exists($alias, $seo)) {
                $out[$meta] = $seo[$alias];
                break;
            }
        }
    }
    return $out;
}

/**
 * Alanları post meta'ya yazar. Muhasebe (LKG, applied_hash, makbuz) YOK.
 *
 * ⚠️ TEK YAZMA YOLU: teslim de geri alma da buradan geçiyor. İki ayrı yazma
 *    yolu olsaydı temizleme kuralları (esc_url_raw, sanitize_text_field, schema
 *    doğrulaması) er ya da geç ayrışırdı.
 *
 * @param int   $post_id
 * @param array $alanlar İç adlara indirgenmiş değerler.
 * @param bool  $tam     true ise EKSİK alanlar SİLİNİR (tam durum geri yükleme).
 *                       false ise yalnız gelen alanlar değişir (kısmi teslim).
 */
function okami_write_seo_fields($post_id, $alanlar, $tam = false) {
    if (!is_array($alanlar)) {
        return;
    }

    foreach (okami_seo_fields() as $meta) {
        if (!array_key_exists($meta, $alanlar)) {
            if ($tam) {
                // Geri almada eksik alan "bu alan yoktu" demektir; bırakmak,
                // kötü revision'ın değerini canlıda tutardı.
                delete_post_meta($post_id, OKAMI_META_PREFIX . $meta);
            }
            continue;
        }

        $value = $alanlar[$meta];

        if ($meta === 'schema') {
            // Schema: JSON olarak doğrulanıp saklanıyor. Geçersizse HİÇ YAZILMIYOR.
            if ($value === null || $value === '') {
                delete_post_meta($post_id, OKAMI_META_PREFIX . 'schema');
                continue;
            }
            $decoded = is_string($value) ? json_decode($value, true) : $value;
            $yazildi = is_array($decoded)
                ? okami_json_meta_yaz($post_id, 'schema', $decoded)
                : false;
            if ($yazildi) {
                continue;
            }
            if ($tam) {
                /* ⚠️ TAM GERİ YÜKLEMEDE "yazamadım" = "eskisi kalsın" DEĞİLDİR.
                   Kısmi teslimde bozuk schema'yı yok saymak doğru (dokunma),
                   ama geri almada aynı davranış kötü revision'ın schema'sını
                   canlıda bırakırdı ve makbuz "geri aldım" derdi.
                   ⚠️ Kodlama hatası (geçersiz UTF-8) da buraya düşüyor: yarım
                      yazılmış bir schema, hiç yazılmamış olandan kötüdür. */
                delete_post_meta($post_id, OKAMI_META_PREFIX . 'schema');
            }
            continue;
        }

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
                // Aynı gerekçe schema dalındaki notta: tam geri yüklemede
                // reddedilen değer, ESKİ değerin canlıda kalması demek olamaz.
                if ($tam) {
                    delete_post_meta($post_id, OKAMI_META_PREFIX . $meta);
                }
                continue;
            }
            okami_meta_yaz($post_id, $meta, $clean);
            continue;
        }
        okami_meta_yaz($post_id, $meta, sanitize_text_field((string) $value));
    }
}

/**
 * Okami SEO alanlarını yazar.
 *
 * ⚠️ ÖNCEKİ HAL `_okami_last_known_good` ALTINDA SAKLANIYOR. Geri alma
 *    sunucudan gelen manifestle çalışıyor ama site yöneticisi Okami'ye
 *    erişemediğinde de elinde bir geri dönüş noktası olmalı.
 * ⚠️ BU CÜMLE 08-19'A KADAR YALNIZ NİYETTİ: `okami_rest_rollback` gelen
 *    manifesti hiç okumuyor, her koşulda yerel kopyayı uyguluyordu. Kod artık
 *    yorumun anlattığı şeyi yapıyor. (Bu depoda "yorum ile kodun ayrışması"
 *    ölçülmüş bir hata sınıfı; kayıt burada kalsın.)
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
        /* ⚠️⚠️ SLASH-GÜVENLİ YAZILIYOR. `wp_json_encode` + `update_post_meta`
           birleşimi ters bölüleri siliyordu (bkz. `okami_json_meta_yaz`):
           Türkçe karakterli ya da tırnak içeren tek bir alan, TÜM yedeği
           `json_decode` edilemez hâle getiriyordu. Sonuç sessizdi ve tam da
           en kötü anda görülüyordu: eklentinin ÇEVRİMDIŞI geri dönüş kolu
           (müşteri Okami'ye erişemediğinde tek çaresi) kalıcı olarak ölüydü. */
        $previous = okami_get_seo($post_id);
        okami_json_meta_yaz($post_id, 'last_known_good', $previous);
    }

    /* ⚠️ KISMİ YAZMA (`$tam = false`): teslimde gönderilmeyen alan DEĞİŞMEZ.
       Geri alma bunun tersini ister (eksik alan = "yoktu" = sil), o yüzden bu
       bayrak açıkça geçiliyor. */
    okami_write_seo_fields($post_id, okami_normalize_incoming_seo($seo), false);

    if ($revision_id) {
        okami_meta_yaz($post_id, 'revision_id', sanitize_text_field((string) $revision_id));
    }
    update_post_meta($post_id, OKAMI_META_PREFIX . 'applied_at', gmdate('c'));
    if ($manifest_hash !== null && $manifest_hash !== '') {
        okami_meta_yaz($post_id, 'applied_hash', sanitize_text_field((string) $manifest_hash));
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

    /* ⚠️ Makbuz "manifest uygulandı" DİYOR ve teslim yolunda bu doğru: yazılan
       şey isteğin kendi `seo` bloğu. Kaynak yine de AÇIKÇA yazılıyor ki geri
       alma yolundaki `last_known_good` kaynağıyla aynı makbuz şeklinde
       karşılaştırılabilsin. */
    return new WP_REST_Response(array(
        'ok'            => true,
        'appliedSource' => 'manifest',
        'receipt'       => okami_sign_receipt($manifest_hash, 'manifest', okami_state_hash($post_id)),
        'conflicts'     => okami_detect_seo_conflicts(),
    ), 200);
}

/**
 * Geri alma isteğinin taşıdığı içerik (varsa).
 *
 * ⚠️ İki yerden okunuyor çünkü sunucu gövdeyi iki şekilde kurabiliyor: üst
 *    düzey `seo` (teslimle aynı şekil) ya da `manifest.seo` (dağıtım kaydının
 *    kendi bloğu). `WP_REST_Request::get_param` İÇ İÇE BAKMAZ, o yüzden
 *    manifest ayrıca elle açılıyor (aynı tuzak 08-17'de imza alanlarında
 *    yaşandı ve tüm teslim yolunu ölü bırakmıştı).
 *
 * ⚠️ BOŞ DİZİ "içerik gelmedi" sayılıyor: boş bir blok hiçbir alanı
 *    değiştirmeden "geri aldım" makbuzu imzalatırdı. `normalizeSeo` gerçek bir
 *    boş hâli her zaman 11 alanın hepsi null olarak gönderir, yani meşru
 *    "hiçbir alan yoktu" durumu bu daldan geçmez.
 *
 * @return array|null İç adlara indirgenmiş alanlar ya da null.
 */
function okami_rollback_payload($request) {
    $ustduzey = okami_normalize_incoming_seo($request->get_param('seo'));
    if (is_array($ustduzey) && !empty($ustduzey)) {
        return $ustduzey;
    }

    $manifest = $request->get_param('manifest');
    if (is_array($manifest) && isset($manifest['seo'])) {
        $ic = okami_normalize_incoming_seo($manifest['seo']);
        if (is_array($ic) && !empty($ic)) {
            return $ic;
        }
    }

    return null;
}

/**
 * Geri alma.
 *
 * ⚠️⚠️ ÖNCE GELEN MANİFEST, SONRA YEREL KOPYA (08-19 düzeltmesi). Eskiden bu uç
 *    imzayı sunucunun `manifestHash`i üzerinden doğruluyor, sonra tamamen
 *    KENDİ `_okami_last_known_good` post meta'sından geri yüklüyor ve makbuzu
 *    yine o hash ile imzalıyordu. Yani makbuz "H manifestini uyguladım"
 *    diyordu, uygulanan şey ise sitenin yerel kopyasıydı. İki kopya
 *    ayrışabiliyor: editör paneli (`save_post`) alanları güncelliyor ama
 *    `last_known_good`u tazelemiyor, sunucu tarafı ise manifesti
 *    `SeoConfiguration.lastKnownGood`tan kuruyor. Sonuç canlıda yalan değildi
 *    (LIVE hâlâ bağımsız sayfa çekimiyle doğrulanıyor), ama makbuz bu ürünün
 *    DENETİM ARTEFAKTI ve "bunu gerçekten sizin sisteminiz mi uyguladı"
 *    sorusuna yanlış cevap veriyordu.
 *
 * ⚠️⚠️ YEREL KOPYA KALDIRILMADI, İKİNCİ SIRAYA ALINDI. Müşteri Okami'ye
 *    erişemediğinde (abonelik bitti, ağ koptu, eklenti tek başına çalışıyor)
 *    sayfasını eski hâline döndürebilmeli; o yol eklentinin en önemli emniyet
 *    kolu. Manifest gelmezse geri alma ÇALIŞMAYA DEVAM EDER, yalnız makbuz
 *    hangi kaynağın uygulandığını açıkça söyler (`appliedSource`).
 *
 * ⚠️ `last_known_good` BURADA GÜNCELLENMİYOR. Geri dönüş noktasını geri
 *    almanın kendisiyle ezmek, 08-17'de ölçülen "geri dönüş noktası
 *    kurtarılamaz şekilde kayboldu" hatasının aynısını üretirdi.
 */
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

    $gelen = okami_rollback_payload($request);

    if ($gelen !== null) {
        // Manifest yolu: TAM durum geri yükleme (eksik alan = "yoktu" = sil).
        okami_write_seo_fields($post_id, $gelen, true);
        $kaynak = 'manifest';
        /* Canlı hâl artık bu manifeste karşılık geliyor; özeti yazmak, aynı
           manifestin ikinci kez teslim edilmesinde geri dönüş noktasını koruyan
           `$ayni_manifest` kapısını doğru besliyor. */
        okami_meta_yaz($post_id, 'applied_hash', sanitize_text_field($manifest_hash));
    } else {
        $previous = okami_read_last_known_good($post_id);
        if ($previous === null) {
            return new WP_Error('okami_no_lkg', 'Geri donulecek bilinen iyi hal yok.', array('status' => 409));
        }

        /* ⚠️⚠️ GERİ YAZARKEN DE `wp_slash` (2026-08-28). Yedekten çıkan değer
           ham dizedir ve içinde ters bölü olabilir (en çok da `schema`nın
           kendisi bir JSON metni olduğu için). `update_post_meta` doğrudan
           çağrılınca `wp_unslash` o bölüleri siliyor ve GERİ ALMA, bozulmuş
           bir schema yazıyordu: emniyet kolunun kendisi içeriği bozuyordu. */
        foreach (okami_seo_fields() as $field) {
            $value = isset($previous[$field]) ? $previous[$field] : null;
            if ($value === null || $value === '') {
                delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
            } else {
                okami_meta_yaz($post_id, $field, $value);
            }
        }
        $kaynak = 'last_known_good';
        /* ⚠️ Canlı hâl artık HİÇBİR manifeste karşılık gelmiyor. Eski özeti
           bırakmak, aynı manifest ikinci kez teslim edildiğinde "zaten
           uygulanmış" sanılmasına ve geri dönüş noktasının tazelenmemesine yol
           açardı. */
        delete_post_meta($post_id, OKAMI_META_PREFIX . 'applied_hash');
    }

    update_post_meta($post_id, OKAMI_META_PREFIX . 'rolled_back_at', gmdate('c'));
    okami_meta_yaz($post_id, 'rollback_source', $kaynak);
    geo_saas_purge_page_cache();

    return new WP_REST_Response(array(
        'ok'            => true,
        'appliedSource' => $kaynak,
        'receipt'       => okami_sign_receipt($manifest_hash, $kaynak, okami_state_hash($post_id)),
    ), 200);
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
    /* ⚠️⚠️ GÖSTERGE ÇÖZÜLMÜŞ YEDEĞE BAKIYOR, HAM DİZEYE DEĞİL (2026-08-28).
       Eskiden ham meta değerine bakılıyordu: bozuk (slash'ları silinmiş) bir
       yedekte ekran "Geri donus noktasi: var" yazıp düğmeyi AKTİF gösteriyor,
       düğmeye basan kullanıcı ise `json_decode` null döndüğü için 409
       alıyordu. Gösterge, işi yapan kodun baktığı şeye bakmak zorunda. */
    $lkg       = okami_read_last_known_good($post->ID);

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
    echo '<li>Geri donus noktasi: ' . ($lkg !== null ? 'var' : 'yok') . '</li>';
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
    if ($lkg !== null) {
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

    /* ⚠️ `wp_unslash` ile OKUYUP `wp_slash` ile YAZIYORUZ. WordPress istek
       süpergloballerini slash'lı veriyor, meta API'si de yazarken bir kez daha
       unslash ediyor; ikisi arasında `wp_slash` olmazsa yöneticinin yazdığı
       ters bölü (ve kaçışlı tırnak) sessizce siliniyordu. */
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
            okami_meta_yaz($post_id, $field, $value);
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
            okami_meta_yaz($post_id, $field, $value);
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
        $previous = okami_read_last_known_good($post_id);
        if ($previous === null) {
            wp_send_json_error(array('message' => 'Geri donulecek bilinen iyi hal yok.'), 409);
        }
        // ⚠️ REST dalıyla AYNI slash sözleşmesi; iki yol ayrışırsa biri
        //    içeriği bozar, diğeri bozmaz ve sebep aylarca bulunamaz.
        foreach (okami_seo_fields() as $field) {
            $value = isset($previous[$field]) ? $previous[$field] : null;
            if ($value === null || $value === '') {
                delete_post_meta($post_id, OKAMI_META_PREFIX . $field);
            } else {
                okami_meta_yaz($post_id, $field, $value);
            }
        }
        update_post_meta($post_id, OKAMI_META_PREFIX . 'rolled_back_at', gmdate('c'));
        geo_saas_purge_page_cache();
        wp_send_json_success(array('message' => 'Onceki hale donuldu. Sayfayi yenileyin.'));
    }

    if ($action === 'diff') {
        $previous = okami_read_last_known_good($post_id);
        if ($previous === null) {
            $previous = array();
        }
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
